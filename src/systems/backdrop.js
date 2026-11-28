/*
 * 视差背景（策划案 9.1 / 10.7）
 * 每层是一张不透明整幅图，覆盖关卡的一段区间 [fromX, toX]；区间交界处按 fadePx 交叉淡入淡出。
 * 图以 scrollFactor 慢速平移，并在区间内自动居中，保证全程铺满视口且不出现拼接缝。
 * 数据来自 level JSON 的 backdrop 段，逻辑层不认识具体贴图。
 */
BW.Backdrop = {
    scene: null,
    layers: [],
    dimGfx: null,
    fadePx: 400,

    setup(scene, def) {
        this.teardown();
        if (!def || !def.layers || !def.layers.length) return;

        this.scene = scene;
        this.fadePx = def.fadePx || 400;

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
        // 镜头推进稳定后以角色为中心（CameraMgr 的目标 = player.x - 视口半宽）
        const lead = camW / 2;
        const maxScroll = Math.max(0, scene.level.worldWidth - camW);

        def.layers.forEach((layer) => {
            if (!scene.textures.exists(layer.texture)) {
                console.warn('[Backdrop] missing texture: ' + layer.texture);
                return;
            }

            const frame = scene.textures.get(layer.texture).getSourceImage();
            const scale = layer.scale || 1;
            const imgW = frame.width * scale;

            const sFrom = Phaser.Math.Clamp(layer.fromX - lead, 0, maxScroll);
            const sTo = Phaser.Math.Clamp(layer.toX - lead, 0, maxScroll);
            const span = Math.max(0, sTo - sFrom);
            // 图宽不足以铺满时自动降速，宁可视差弱也不露底
            const factor = Math.min(layer.scrollFactor || 0, (imgW - camW) / Math.max(1, span));

            const img = scene.add.image(0, 0, layer.texture)
                .setOrigin(0, 0)
                .setScale(scale)
                .setScrollFactor(factor)
                .setDepth(layer.depth != null ? layer.depth : -80);
            // 区间中点时图在视口内水平居中
            img.x = -(imgW - camW) / 2 + ((sFrom + sTo) / 2) * factor;
            img.y = layer.y || 0;

            this.layers.push({
                img,
                fromX: layer.fromX,
                toX: layer.toX,
                fadeIn: layer.fromX > 0,
                fadeOut: layer.toX < scene.level.worldWidth
            });
        });

        this.update(scene.player ? scene.player.x : 0);
    },

    update(playerX) {
        const fade = this.fadePx;
        this.layers.forEach((layer) => {
            let alpha = 1;
            if (layer.fadeIn) {
                alpha = Math.min(alpha, (playerX - (layer.fromX - fade / 2)) / fade);
            }
            if (layer.fadeOut) {
                alpha = Math.min(alpha, ((layer.toX + fade / 2) - playerX) / fade);
            }
            alpha = Phaser.Math.Clamp(alpha, 0, 1);

            const visible = alpha > 0.001;
            layer.img.setVisible(visible);
            if (visible) layer.img.setAlpha(alpha);
        });
    },

    teardown() {
        if (this.dimGfx) {
            this.dimGfx.destroy();
            this.dimGfx = null;
        }
        this.scene = null;
        this.layers = [];
    }
};
