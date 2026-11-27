/*
 * 拖把投掷物（策划案 7.1 保洁大妈）
 * 抛物线飞行，lifeMs 后回收；物理参数全部来自 owner.def.projectile。
 */
BW.MopProjectile = class MopProjectile extends Phaser.Physics.Arcade.Sprite {
    constructor(scene) {
        super(scene, 0, 0, 'enemy-mop');
        this.owner = null;
    }

    // 泛化投掷入口（由 Game.spawnEnemyProjectile 调用）
    launch(x, y, owner) {
        const p = owner.def.projectile || {};
        const facing = owner.facing || 1;

        this.owner = owner;
        this.enableBody(true, x, y, true, true);
        this.setActive(true);
        this.setVisible(true);
        this.setDepth(24);
        this.setScale(1.2);
        this.setAngle(0);
        this.setAlpha(1);

        this.body.setAllowGravity(true);
        // 可选覆盖净重力；未配置时吃世界重力，与原行为一致
        if (p.gravityY != null) {
            this.body.setGravityY(p.gravityY - this.scene.physics.world.gravity.y);
        } else {
            this.body.setGravityY(0);
        }
        this.body.setSize(24, 34, true);
        this.body.setVelocity(
            facing * (p.speedX || 300),
            p.speedY != null ? p.speedY : -420
        );
        this.setAngularVelocity(facing * 300);

        this.scene.time.delayedCall(p.lifeMs || 3000, () => {
            if (this.active) this.disableBody(true, true);
        });
    }
};

// 自注册：poolKey 指明该投掷物使用的场景对象池
BW.Projectiles.add('lob', BW.MopProjectile);
BW.MopProjectile.poolKey = 'enemyBulletGroup';
