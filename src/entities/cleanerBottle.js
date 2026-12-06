/*
 * 洁厕灵投掷物（策划案 5.4 / 5.8）
 * 抛物线飞行，落地反弹 3 次（纵向 ×-0.45，横向 ×0.8），第 3 次落地 0.15s 后爆炸；
 * 飞行超过 2.5s 强制爆炸，直接命中敌人立即爆炸。
 * 对象池由 Game 的 Arcade Group 管理，同屏最多 3 瓶。
 */
BW.CleanerBottle = class CleanerBottle extends Phaser.Physics.Arcade.Sprite {
    constructor(scene) {
        super(scene, 0, 0, 'cleaner-bottle');
        this._state = 'idle';
        this._elapsed = 0;
        this._bounces = 0;
        this._fuse = 0;
    }

    throwAt(x, y, facing) {
        const cfg = BW.CONFIG.cleaner;

        this.enableBody(true, x, y, true, true);
        this.setActive(true);
        this.setVisible(true);
        this.setDepth(24);
        this.setAngle(0);

        this._state = 'fly';
        this._elapsed = 0;
        this._bounces = 0;
        this._fuse = 0;

        this.body.setAllowGravity(true);
        this.body.setSize(30, 40, true);
        this.body.setVelocity(facing * cfg.throwSpeedX, cfg.throwSpeedY);
        this.body.setBounce(0, 0);
        this.setAngularVelocity(facing * 540);
    }

    // 落地：反弹或引信（由 Game 的 collider 调用）
    onGroundHit() {
        if (!this.active || this._state !== 'fly') return;
        const cfg = BW.CONFIG.cleaner;

        BW.SoundMgr.play('cleaner.bounce');
        this._bounces += 1;
        if (this._bounces >= cfg.bounceCount) {
            this._state = 'fuse';
            this._fuse = cfg.explodeDelayMs;
            this.body.setVelocity(this.body.velocity.x * 0.3, 0);
            return;
        }

        const vy = this.body.velocity.y;
        this.body.setVelocity(
            this.body.velocity.x * cfg.bounceX,
            -Math.abs(vy) * Math.abs(cfg.bounceY)
        );
    }

    // 撞墙只反弹不计数（避免贴墙瞬间消耗反弹次数）
    onWallHit() {
        if (!this.active || this._state !== 'fly') return;
        this.body.setVelocity(-this.body.velocity.x * 0.6, this.body.velocity.y);
    }

    update(time, delta) {
        if (!this.active) return;
        const cfg = BW.CONFIG.cleaner;

        this._elapsed += delta;

        if (this._state === 'fly' && this._elapsed >= cfg.lifeMs) {
            this.explode();
            return;
        }

        if (this._state === 'fuse') {
            this._fuse -= delta;
            if (this._fuse <= 0) {
                this.explode();
            }
        }
    }

    explode() {
        if (!this.active || this._state === 'explode') return;
        this._state = 'explode';
        if (this.scene && this.scene.cleanerExplode) {
            this.scene.cleanerExplode(this.x, this.y);
        }
        this.setAngularVelocity(0);
        this.disableBody(true, true);
        this._state = 'idle';
    }
};
