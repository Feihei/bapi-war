/*
 * 视差背景（策划案 9.1 / 10.7）
 *
 * 两级结构：section（场景段）× layers（近远景层）。
 *   - section：关卡的一段世界区间 [fromX, toX]，同一时间只显示一段（硬切，由 GameScene 转场驱动）。
 *   - layer：段内的一层贴图，各自带 scrollFactor，镜头推进时按比例位移 → 产生景深视差。
 *
 * 层宽约束（关键）：镜头在段内走 span 时，某层图必须遮住视口，
 *   需要 imgW >= camW + scrollFactor * span
 * 图不够宽时自动下调该层速度（宁可视差弱也不露底）；确实需要强视差就换更宽的图，
 * 或用 "tile": true 让一张横向可平铺的条带重复铺满整段。
 *
 * 数据来自 level JSON 的 backdrop 段，逻辑层不认识具体贴图。
 *
 * 数据格式（新，推荐）：
 *   "backdrop": {
 *     "dim": { "top": 0.06, "bottom": 0.3 },
 *     "sections": [{
 *       "fromX": 0, "toX": 3200,
 *       "layers": [
 *         { "texture": "bg-site-sky",  "scrollFactor": 0.08, "y": 0,    "depth": -95 },
 *         { "texture": "bg-site-far",  "scrollFactor": 0.22, "y": 40,   "depth": -90 },
 *         { "texture": "bg-site-mid",  "scrollFactor": 0.45, "y": 90,   "depth": -85, "alpha": 1 },
 *         { "texture": "bg-site-near", "scrollFactor": 0.75, "y": 260,  "depth": 25, "tile": true }
 *       ]
 *     }]
 *   }
 * 兼容旧格式：顶层的 "layers": [{texture, fromX, toX, ...}] 视为「一图一段」，每段仅一层。
 *
 * 层字段：
 *   texture       贴图 key（必需）
 *   scrollFactor  视差系数，0=钉死在屏幕上，1=与世界同速（默认 0.2）
 *   y             贴图左上角的世界 Y（默认 0）
 *   depth         渲染层级；留空按数组顺序 -90 + i（负值在角色后，正值在角色前）
 *   scale         缩放（默认 1）
 *   alpha         透明度（默认 1），用于叠雾 / 半透前景
 *   tint          染色（可选）
 *   tile          true = 横向平铺（TileSprite），用于近景窄条带；此时 scale 走 tileScale
 *   align         "center"（默认，图在段内居中，两侧各留一半余量）| "left"（左边缘贴段首）
 *   mask          把这一层裁成渐变/条带（坐标是屏幕坐标 0..camH，镜头不上下动所以是稳定的）：
 *                   { "mode": "fade", "from": 120, "to": 560 }
 *                       from 以上全透明、to 以下全不透明，中间线性过渡。
 *                       适合「天空打底」的场景（工地 / 塔顶）：中景顶部渐隐，露出远景天空。
 *                   { "mode": "band", "top": 380, "bottom": 720, "feather": 60 }
 *                       只保留 top..bottom 这条横带，两侧 feather 像素羽化。
 *                       适合「上下压边」的场景（烂尾楼结构层）：上梁 + 地板两条前景，
 *                       中间留出视线，硬边藏在构件轮廓里。
 *                 遮罩用 BitmapMask（屏幕空间），不影响层本身的横向视差。
 */
BW.Backdrop = {
    scene: null,
    sections: [],
    current: 0,
    dimGfx: null,
    masks: [],
    _maskSeq: 0,

    setup(scene, def) {
        this.teardown();
        if (!def) return;

        this.scene = scene;

        // 压暗层：背景图越靠近地面越暗，拉开角色 / 敌人与背景的明度差
        if (def.dim) {
            const cam0 = scene.cameras.main;
            this.dimGfx = scene.add.graphics().setScrollFactor(0).setDepth(-70);
            this.dimGfx.fillGradientStyle(
                0x000000, 0x000000, 0x000000, 0x000000,
                def.dim.top || 0, def.dim.top || 0, def.dim.bottom || 0, def.dim.bottom || 0
            );
            this.dimGfx.fillRect(0, 0, cam0.width, cam0.height);
        }

        const cam = scene.cameras.main;
        const camW = cam.width;
        const worldWidth = scene.level ? scene.level.worldWidth : BW.CONFIG.worldWidth;
        const maxScroll = Math.max(0, worldWidth - camW);

        const sections = this._normalize(def);
        if (!sections.length) return;

        sections.forEach((section) => {
            // 镜头稳定后目标 = 角色中心，故世界 x 对应 scrollX = x - camW/2
            const sFrom = Phaser.Math.Clamp(section.fromX - camW / 2, 0, maxScroll);
            const sTo = Phaser.Math.Clamp(section.toX - camW / 2, 0, maxScroll);
            const span = Math.max(0, sTo - sFrom);

            const objs = [];
            (section.layers || []).forEach((layer, i) => {
                const obj = this._createLayer(scene, layer, i, sFrom, sTo, span, camW, cam.height);
                if (obj) objs.push(obj);
            });

            this.sections.push({
                fromX: section.fromX,
                toX: section.toX,
                // 段型决定转场方式：horizontal 走 Metal Slug 走出画面，climb/boss 直接硬切
                kind: section.kind || 'horizontal',
                objs
            });
        });

        this.setSection(this._sectionAt(scene.player ? scene.player.x : 0));
    },

    // 一层贴图：按 scrollFactor 与段跨度定位，保证整段都被遮住
    _createLayer(scene, layer, index, sFrom, sTo, span, camW, camH) {
        if (!scene.textures.exists(layer.texture)) {
            console.warn('[Backdrop] missing texture: ' + layer.texture);
            return null;
        }

        const frame = scene.textures.get(layer.texture).getSourceImage();
        const scale = layer.scale || 1;
        const imgW = frame.width * scale;
        const imgH = frame.height * scale;

        const depth = layer.depth != null ? layer.depth : -90 + index;
        const alpha = layer.alpha != null ? layer.alpha : 1;
        let factor = layer.scrollFactor != null ? layer.scrollFactor : 0.2;
        // 纵向视差：攀爬段需要相机上下移动，默认与横向同速保持旧行为
        const factorY = layer.scrollFactorY != null ? layer.scrollFactorY : factor;

        // 竖版通屏图（攀爬段井道）：x 钉在屏幕上居中，y 按世界坐标走，
        // 相机上下移动时看到的本来就是同一张图的不同部位，不存在横向接缝。
        if (layer.align === 'screen') {
            const obj = scene.add.image(
                (camW - imgW) / 2,
                layer.y || 0,
                layer.texture
            ).setOrigin(0, 0).setScale(scale);
            obj.setScrollFactor(0, factorY).setDepth(depth).setAlpha(alpha);
            if (layer.tint != null) obj.setTint(layer.tint);
            return obj;
        }

        // 遮满视口所需的图宽
        const need = camW + factor * span;
        let obj;

        if (layer.tile) {
            // 平铺：贴图横向重复，宽度按需生成，不存在"图不够长"的问题
            const w = Math.max(need, imgW) + 8;
            obj = scene.add.tileSprite(0, 0, w, imgH, layer.texture)
                .setOrigin(0, 0)
                .setTileScale(scale, scale);
            obj.x = sFrom * factor;
            obj.y = layer.y || 0;
        } else {
            // 图宽不足时自动降速，宁可视差弱也不露底
            if (imgW < need) {
                factor = Math.max(0, (imgW - camW) / Math.max(1, span));
            }
            obj = scene.add.image(0, 0, layer.texture)
                .setOrigin(0, 0)
                .setScale(scale);
            // center：段中点时图在视口内居中（两侧余量各占一半）；left：左边缘贴段首
            const extra = imgW - camW - factor * span;
            obj.x = sFrom * factor - (layer.align === 'left' ? 0 : extra / 2);
            obj.y = layer.y || 0;
        }

        obj.setScrollFactor(factor, factorY)
            .setDepth(depth)
            .setAlpha(alpha);
        if (layer.tint != null) obj.setTint(layer.tint);
        if (layer.mask) this._applyMask(scene, obj, layer.mask, camW, camH);

        return obj;
    },

    // 屏幕空间遮罩：把层裁成垂直渐变或横带，避免不透明远景上出现硬边
    _applyMask(scene, obj, cfg, camW, camH) {
        const mode = cfg.mode || 'fade';
        const key = '__bgmask_' + (this._maskSeq += 1);
        const tex = scene.textures.createCanvas(key, 8, camH);
        if (!tex) return;
        const ctx = tex.getContext();

        const feather = Math.max(0, cfg.feather || 0);
        // alpha(y)：fade 用 from..to 过渡；band 在 top..bottom 之间为 1，两侧按 feather 羽化
        const alphaAt = (y) => {
            if (mode === 'band') {
                const top = cfg.top != null ? cfg.top : 0;
                const bottom = cfg.bottom != null ? cfg.bottom : camH;
                if (y < top) return feather ? Phaser.Math.Clamp((y - (top - feather)) / feather, 0, 1) : 0;
                if (y > bottom) return feather ? Phaser.Math.Clamp(1 - (y - bottom) / feather, 0, 1) : 0;
                return 1;
            }
            const from = cfg.from != null ? cfg.from : 0;
            const to = cfg.to != null ? cfg.to : camH;
            return Phaser.Math.Clamp((y - from) / Math.max(1, to - from), 0, 1);
        };

        for (let y = 0; y < camH; y++) {
            const a = alphaAt(y + 0.5);
            ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
            ctx.fillRect(0, y, 8, 1);
        }
        tex.refresh();

        const maskImg = scene.make.image({ x: 0, y: 0, key, add: false });
        maskImg.setOrigin(0, 0).setScrollFactor(0).setDisplaySize(camW, camH).setVisible(false);
        obj.setMask(new Phaser.Display.Masks.BitmapMask(scene, maskImg));
        this.masks.push(maskImg);
    },

    // 新格式 sections / 旧格式一图一段，统一成 sections[]
    _normalize(def) {
        if (def.sections && def.sections.length) return def.sections;
        if (def.layers && def.layers.length) {
            return def.layers.map((l) => ({ fromX: l.fromX, toX: l.toX, layers: [l] }));
        }
        return [];
    },

    _sectionAt(x) {
        for (let i = 0; i < this.sections.length; i++) {
            if (x < this.sections[i].toX) return i;
        }
        return Math.max(0, this.sections.length - 1);
    },

    sectionIndexAt(x) {
        return this._sectionAt(x);
    },

    sectionAt(index) {
        return this.sections[index] || null;
    },

    // 下一段的段型：horizontal 才播走出画面转场，climb/boss 直接硬切
    nextKind() {
        const next = this.sections[this.current + 1];
        return next ? next.kind : null;
    },

    // 硬切到指定区间：只显示该区间对应的所有层
    setSection(index) {
        if (!this.sections.length) return;

        this.current = Phaser.Math.Clamp(index, 0, this.sections.length - 1);
        this.sections.forEach((section, i) => {
            const on = i === this.current;
            section.objs.forEach((obj) => obj.setVisible(on));
        });
    },

    // 按世界坐标同步区间（重生回退到更早的检查点时用）
    syncTo(x) {
        this.setSection(this._sectionAt(x));
    },

    // 当前区间结束位置，用于触发场景转场
    sectionEnd() {
        const section = this.sections[this.current];
        return section ? section.toX : Infinity;
    },

    hasNext() {
        return this.current + 1 < this.sections.length;
    },

    teardown() {
        if (this.dimGfx) {
            this.dimGfx.destroy();
            this.dimGfx = null;
        }
        this.sections.forEach((section) => {
            section.objs.forEach((obj) => obj.destroy());
        });
        // 遮罩图与它生成的渐变贴图都不在显示列表里，得自己收拾
        this.masks.forEach((maskImg) => {
            const key = maskImg.texture && maskImg.texture.key;
            maskImg.destroy();
            if (key && this.scene && this.scene.textures.exists(key)) this.scene.textures.remove(key);
        });
        this.masks = [];
        this.scene = null;
        this.sections = [];
        this.current = 0;
    }
};
