/*
 * Boss 招式通用危险物（策划案 7.4 / 6.5）
 * 统一放进 scene.bossHazardGroup，和玩家重叠即死（走 GameScene 的统一回调）。
 * 运动方式由 cfg.motion.type 决定：
 *   fall      重力下落，到 stopY 停住并短暂停留（钢筋 / 集装箱 / 卷纸）
 *   sweep     水平匀速扫过（吊钩横扫）
 *   pendulum  左右余弦摆动，y 固定（摆锤）
 *   linear    给初速后交给物理（水柱 / 水波）
 * 出生点与寿命由 cfg 给出，到期自动销毁。
 */
BW.Hazard = class Hazard extends Phaser.Physics.Arcade.Image {
    constructor(scene, x, y, cfg) {
        super(scene, x, y, cfg.texture);
        this.cfg = cfg;

        scene.add.existing(this);
        scene.physics.add.existing(this);

        this.setDepth(cfg.depth != null ? cfg.depth : 17);
        if (cfg.scale) this.setScale(cfg.scale);

        this.body.setAllowGravity(false);
        this.body.setImmovable(true);
        if (cfg.bodyWidth && cfg.bodyHeight) {
            this.body.setSize(cfg.bodyWidth, cfg.bodyHeight);
            this.body.setOffset(
                (this.width - cfg.bodyWidth) / 2,
                (this.height - cfg.bodyHeight) / 2
            );
        }

        this.bornAt = scene.time.now;
        this.expireAt = this.bornAt + (cfg.lifeMs || 3000);
        this.motion = cfg.motion || { type: 'static' };
        this.startX = x;
        this.startY = y;
        this.landedAt = 0;
    }

    /*
     * 入组之后再给初速：Arcade Group.add 会用组默认值（速度 0）覆盖构造期设置，
     * 所以 spawnBossHazard 在 add 之后调用本方法。
     */
    applyMotion() {
        const m = this.motion;
        if (m.type === 'sweep' || m.type === 'wave') {
            this.body.setVelocityX((m.speed || 300) * (m.dir || 1));
        } else if (m.vx || m.vy) {
            this.body.setVelocity(m.vx || 0, m.vy || 0);
        }
    }

    update(time) {
        if (!this.active) return;
        const m = this.motion;

        if (m.type === 'pendulum') {
            const period = (m.periodMs || 2200) / 1000;
            const t = (time - this.bornAt) / 1000;
            this.x = this.startX + Math.sin((t / period) * Math.PI * 2) * (m.range || 240);
            this.body.updateFromGameObject();
        } else if (m.type === 'sweep' || m.type === 'wave') {
            this.body.setVelocityX((m.speed || 300) * (m.dir || 1));
        } else if (m.type === 'fall' && !this.landedAt && m.stopY != null && this.y >= m.stopY) {
            this.landedAt = time;
            this.body.setVelocity(0, 0);
            this.y = m.stopY;
            this.body.updateFromGameObject();
            if (m.shake) this.scene.cameras.main.shake(160, 0.005);
            this.expireAt = Math.min(this.expireAt, time + (m.landMs || 240));
        }

        if (time >= this.expireAt) this.destroy();
    }
};
