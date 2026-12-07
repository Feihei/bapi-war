/*
 * 程序化特效系统（BW.Effects）
 *
 * 分层策略：高频、参数化的打击反馈全部走程序化，零外部资源；
 * 低频标志性大爆炸预留素材入口（fx-explosion-big），美术产出后叠加在程序化层之上。
 *
 * 实现要点：
 * - 贴图在 attach 时用 CanvasTexture 预烘焙（火花 / 光晕 / 冲击波环 / 碎片 / 烟团）；
 * - 火花、碎片、光环按爆点颜色各烘一张，绕开 Canvas 渲染器不支持 setTint 的限制；
 * - 发射器按「类型 + 颜色」懒创建并复用，burst 只触发一次 explode，不新建渲染对象；
 * - 场景 shutdown 时调用 detach 释放发射器，避免跨场景持有失效引用。
 */
BW.Effects = {
    scene: null,
    _emitters: {},

    // 绑定到当前战斗场景；同一场景重复调用无副作用
    attach(scene) {
        if (this.scene === scene) return;
        this.detach();
        this.scene = scene;
        // 烟团与颜色无关，提前烘好，避免首次爆炸时才创建贴图
        this._bakeSmoke();
    },

    detach() {
        Object.keys(this._emitters).forEach((key) => {
            const emitter = this._emitters[key];
            if (emitter && emitter.destroy) emitter.destroy();
        });
        this._emitters = {};
        this.scene = null;
    },

    /*
     * 半径爆炸：核心闪光 + 冲击波环 + 火花 + 烟尘 + 碎片。
     * radius 决定整体尺度，color 取武器配置的 burstColor。
     */
    burst(x, y, radius, color) {
        const scene = this.scene;
        if (!scene) return;

        const hex = this._hex(color == null ? 0xfbbf24 : color);
        const sparkN = Math.min(26, Math.round(8 + radius * 0.12));
        const smokeN = Math.min(10, Math.round(3 + radius * 0.04));
        const debrisN = Math.min(14, Math.round(5 + radius * 0.06));

        // 核心闪光：短促高亮，撑住"爆开"的瞬间
        const glow = scene.add.image(x, y, this._bakeGlow(hex))
            .setDepth(36)
            .setAlpha(0.9)
            .setScale(radius / 64);
        scene.tweens.add({
            targets: glow,
            alpha: 0,
            scale: (radius / 64) * 1.5,
            duration: 170,
            ease: 'Quad.easeOut',
            onComplete: () => glow.destroy()
        });

        // 冲击波环：从爆点向外扩张到 radius（贴图环半径 54px）
        const ring = scene.add.image(x, y, this._bakeRing(hex))
            .setDepth(36)
            .setAlpha(0.85)
            .setScale((radius / 54) * 0.35);
        scene.tweens.add({
            targets: ring,
            scale: radius / 54,
            alpha: 0,
            duration: 260,
            ease: 'Cubic.easeOut',
            onComplete: () => ring.destroy()
        });

        // 发射器固定在世界原点，粒子坐标直接传世界值。
        // 不能用 emitter.setPosition 定位：那会连同已存活粒子一起被拖到新位置。
        this._emitter('spark', hex).explode(sparkN, x, y);
        this._emitter('smoke', '').explode(smokeN, x, y);
        this._emitter('debris', hex).explode(debrisN, x, y);

        this._signature(x, y, radius);
    },

    // 命中火花：子弹打中敌人 / 箱子 / 墙体时的一瞬间反馈
    hitSpark(x, y, color) {
        const scene = this.scene;
        if (!scene) return;

        const hex = this._hex(color == null ? 0xfde68a : color);
        this._emitter('spark', hex).explode(6, x, y);

        // 小闪光让命中点在复杂背景上也能看清
        const glow = scene.add.image(x, y, this._bakeGlow(hex))
            .setDepth(33)
            .setAlpha(0.85)
            .setScale(0.3);
        scene.tweens.add({
            targets: glow,
            alpha: 0,
            scale: 0.55,
            duration: 110,
            ease: 'Quad.easeOut',
            onComplete: () => glow.destroy()
        });
    },

    // 枪口焰：短促高亮 + 少量火星，(vx, vy) 决定火舌朝向
    muzzle(x, y, vx, vy, color) {
        const scene = this.scene;
        if (!scene) return;

        const hex = this._hex(color == null ? 0xfde68a : color);
        const flash = scene.add.image(x, y, this._bakeMuzzle(hex))
            .setDepth(31)
            .setOrigin(0.08, 0.5)
            .setRotation(Math.atan2(vy, vx))
            .setAlpha(0.95)
            .setScale(Phaser.Math.FloatBetween(0.85, 1.05));
        scene.tweens.add({
            targets: flash,
            alpha: 0,
            scaleX: flash.scaleX * 1.35,
            duration: 90,
            ease: 'Quad.easeOut',
            onComplete: () => flash.destroy()
        });

        this._emitter('spark', hex).explode(3, x, y);
    },

    // ---------- 发射器 ----------

    _emitter(kind, hex) {
        const key = kind + '-' + (hex || 'neutral');
        if (this._emitters[key]) return this._emitters[key];

        const scene = this.scene;
        let textureKey;
        let config;

        if (kind === 'spark') {
            textureKey = this._bakeSpark(hex);
            config = {
                lifespan: { min: 160, max: 340 },
                speed: { min: 120, max: 320 },
                angle: { min: 0, max: 360 },
                gravityY: 800,
                scale: { start: 0.85, end: 0 },
                alpha: { start: 1, end: 0.15 },
                blendMode: 'ADD',
                emitting: false
            };
        } else if (kind === 'smoke') {
            textureKey = this._bakeSmoke();
            config = {
                lifespan: { min: 420, max: 760 },
                speed: { min: 15, max: 75 },
                angle: { min: 0, max: 360 },
                gravityY: -60,
                scale: { start: 0.5, end: 1.7 },
                alpha: { start: 0.5, end: 0 },
                rotate: { min: -25, max: 25 },
                emitting: false
            };
        } else {
            textureKey = this._bakeDebris(hex);
            config = {
                lifespan: { min: 420, max: 680 },
                speed: { min: 140, max: 300 },
                // 碎片主要向上抛，落地翻几下消失
                angle: { min: 200, max: 340 },
                gravityY: 1100,
                scale: { start: 1, end: 0.5 },
                rotate: { min: -180, max: 180 },
                alpha: { start: 1, end: 0.2 },
                emitting: false
            };
        }

        const emitter = scene.add.particles(0, 0, textureKey, config).setDepth(36);
        this._emitters[key] = emitter;
        return emitter;
    },

    /*
     * 签名大爆炸素材（低频演出）：
     * 贴图 fx-explosion-big 存在时叠在程序化层之上；有同名动画则播放动画。
     * 美术产出后按固定 key 放入，本文件无需改动。
     */
    _signature(x, y, radius) {
        const scene = this.scene;
        const key = 'fx-explosion-big';
        if (radius < 110 || !scene.textures.exists(key)) return;

        const spr = scene.anims.exists(key)
            ? scene.add.sprite(x, y, key).play(key)
            : scene.add.image(x, y, key);
        spr.setDepth(37).setScale((radius * 2) / spr.width);
        scene.tweens.add({
            targets: spr,
            alpha: 0,
            duration: 420,
            ease: 'Quad.easeOut',
            onComplete: () => spr.destroy()
        });
    },

    // ---------- 贴图预烘焙 ----------

    _hex(color) {
        return (color >>> 0).toString(16).padStart(6, '0');
    },

    _bakeSpark(hex) {
        const key = 'fx-spark-' + hex;
        if (this.scene.textures.exists(key)) return key;

        const size = 16;
        const r = size / 2;
        const tex = this.scene.textures.createCanvas(key, size, size);
        const ctx = tex.getContext();
        const grad = ctx.createRadialGradient(r, r, 0, r, r, r);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.35, '#' + hex);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);
        tex.refresh();
        return key;
    },

    _bakeGlow(hex) {
        const key = 'fx-glow-' + hex;
        if (this.scene.textures.exists(key)) return key;

        const size = 128;
        const r = size / 2;
        const tex = this.scene.textures.createCanvas(key, size, size);
        const ctx = tex.getContext();
        const grad = ctx.createRadialGradient(r, r, 0, r, r, r);
        grad.addColorStop(0, 'rgba(255,255,255,0.95)');
        grad.addColorStop(0.3, '#' + hex);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);
        tex.refresh();
        return key;
    },

    // 枪口焰贴图：左侧白热核心 + 向右收束的火舌，配合 origin(0.08, 0.5) 旋转
    _bakeMuzzle(hex) {
        const key = 'fx-muzzle-' + hex;
        if (this.scene.textures.exists(key)) return key;

        const w = 64;
        const h = 32;
        const tex = this.scene.textures.createCanvas(key, w, h);
        const ctx = tex.getContext();

        // 先画前向火舌
        const flame = ctx.createLinearGradient(10, 0, 63, 0);
        flame.addColorStop(0, '#' + hex);
        flame.addColorStop(0.55, 'rgba(255,255,255,0.85)');
        flame.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = flame;
        ctx.beginPath();
        ctx.moveTo(10, 7);
        ctx.lineTo(63, 16);
        ctx.lineTo(10, 25);
        ctx.closePath();
        ctx.fill();

        // 白热核心盖在火舌之上，避免被火舌的实色盖掉
        const core = ctx.createRadialGradient(13, 16, 1, 13, 16, 13);
        core.addColorStop(0, 'rgba(255,255,255,0.98)');
        core.addColorStop(0.45, '#' + hex);
        core.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = core;
        ctx.beginPath();
        ctx.arc(13, 16, 13, 0, Math.PI * 2);
        ctx.fill();

        tex.refresh();
        return key;
    },

    _bakeRing(hex) {
        const key = 'fx-ring-' + hex;
        if (this.scene.textures.exists(key)) return key;

        const size = 128;
        const c = size / 2;
        const tex = this.scene.textures.createCanvas(key, size, size);
        const ctx = tex.getContext();

        // 外圈柔光 + 内圈实线，避免纯色描边显得单薄
        ctx.strokeStyle = '#' + hex;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.arc(c, c, 54, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = 0.95;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(c, c, 54, 0, Math.PI * 2);
        ctx.stroke();

        tex.refresh();
        return key;
    },

    _bakeDebris(hex) {
        const key = 'fx-debris-' + hex;
        if (this.scene.textures.exists(key)) return key;

        const size = 10;
        const tex = this.scene.textures.createCanvas(key, size, size);
        const ctx = tex.getContext();
        ctx.fillStyle = '#' + hex;
        ctx.beginPath();
        ctx.moveTo(1, 2);
        ctx.lineTo(9, 1);
        ctx.lineTo(8, 9);
        ctx.lineTo(2, 7);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(15,23,42,0.9)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        tex.refresh();
        return key;
    },

    _bakeSmoke() {
        const key = 'fx-smoke';
        if (this.scene.textures.exists(key)) return key;

        const size = 64;
        const r = size / 2;
        const tex = this.scene.textures.createCanvas(key, size, size);
        const ctx = tex.getContext();
        const grad = ctx.createRadialGradient(r, r, 0, r, r, r);
        grad.addColorStop(0, 'rgba(226,232,240,0.55)');
        grad.addColorStop(0.45, 'rgba(148,163,184,0.32)');
        grad.addColorStop(1, 'rgba(100,116,139,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);
        tex.refresh();
        return key;
    }
};
