/*
 * 玩家子弹（策划案 5.1 / 5.8）
 * 复用便便弹精灵表：帧 0 发射 → 帧 1 飞行 → 帧 2~4 炸开。
 * 对象池由 Game 场景的 Arcade Group 管理，上限见 CONFIG.bullet.maxAlive。
 */
BW.Bullet = class Bullet extends Phaser.Physics.Arcade.Sprite {
    constructor(scene) {
        super(scene, 0, 0, BW.CONFIG.bullet.sheetKey, 0);
        this._state = 'idle';
        this._stateTime = 0;
        this._elapsed = 0;
        this.weapon = null;
        this.pierceLeft = 0;
        this.suppressAoe = false;
        this._hitIds = [];
    }

    fire(x, y, dirX, dirY, weapon, opts) {
        const cfg = BW.CONFIG.bullet;
        opts = opts || {};

        this.weapon = weapon;
        this.enableBody(true, x, y, true, true);
        this.setActive(true);
        this.setVisible(true);
        this.setAlpha(1);
        this.setScale(cfg.scale);
        this.setDepth(30);
        // 水平射击用翻转，垂直射击用旋转，避免朝向错误的倒置贴图
        if (Math.abs(dirX) > 0.5) {
            this.setRotation(0);
            this.setFlipX(dirX < 0);
        } else {
            this.setRotation(dirY < 0 ? -Math.PI / 2 : Math.PI / 2);
            this.setFlipX(false);
        }
        this.setFrame(0);
        this._applySkin(weapon);

        this._state = 'spawn';
        this._stateTime = 0;
        this._elapsed = 0;
        this.pierceLeft = opts.pierce || 0;
        this.suppressAoe = !!opts.suppressAoe;
        this._hitIds = [];

        this.body.setAllowGravity(false);
        this.body.setSize(cfg.bodySize, cfg.bodySize, true);
        this.body.setVelocity(dirX * weapon.bulletSpeed, dirY * weapon.bulletSpeed);
    }

    // 特殊便便靠 tint / scale 区分（策划案 5.3）
    _applySkin(weapon) {
        const skins = {
            red: { tint: 0xff7a45, scale: 0.62 },
            blue: { tint: 0x7dd3fc, scale: 0.55 },
            green: { tint: 0x86efac, scale: 0.58 },
            gold: { tint: 0xffe066, scale: 0.72 }
        };
        const skin = skins[weapon.id];
        if (!skin) {
            this.clearTint();
            return;
        }
        this.setTint(skin.tint);
        this.setScale(skin.scale);
    }

    // 贯穿：同一发子弹最多命中 3 个敌人，且不重复命中同一个
    registerHit(enemy) {
        if (this._hitIds.indexOf(enemy) >= 0) return false;
        this._hitIds.push(enemy);
        return true;
    }

    consumePierce() {
        if (this.pierceLeft <= 0) return false;
        this.pierceLeft -= 1;
        return this.pierceLeft > 0;
    }

    explode() {
        if (!this.active || this._state === 'explode') return;
        const cfg = BW.CONFIG.bullet;

        this._state = 'explode';
        this._stateTime = 0;
        this.clearTint();
        this.setFrame(cfg.explodeStartFrame);
        this.setRotation(0);
        if (this.body) {
            this.body.stop();
            this.body.enable = false;
        }
    }

    update(time, delta) {
        if (!this.active) return;
        const cfg = BW.CONFIG.bullet;

        if (this._state === 'spawn') {
            this._stateTime += delta;
            if (this._stateTime >= cfg.spawnFrameMs) {
                this._state = 'fly';
                this.setFrame(1);
            }
            return;
        }

        if (this._state === 'fly') {
            this._elapsed += delta;
            const cam = this.scene.cameras.main;
            const margin = cfg.offscreenMargin;
            const outOfView =
                this.x < cam.scrollX - margin ||
                this.x > cam.scrollX + cam.width + margin ||
                this.y < -margin ||
                this.y > BW.CONFIG.worldHeight + margin;

            if (this._elapsed >= this.weapon.lifeMs || outOfView) {
                this.explode();
            }
            return;
        }

        if (this._state === 'explode') {
            this._stateTime += delta;
            const frameDuration = 1000 / cfg.explodeFps;
            const step = Math.min(Math.floor(this._stateTime / frameDuration), 2);
            this.setFrame(cfg.explodeStartFrame + step);

            if (this._stateTime >= frameDuration * 3) {
                this._state = 'idle';
                this.disableBody(true, true);
            }
        }
    }
};
