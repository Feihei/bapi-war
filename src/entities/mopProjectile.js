/*
 * 抛物线投掷物（策划案 7.1 保洁大妈 / Batch 3 瓦工抛砖）
 * 物理参数全部来自 owner.def.projectile；贴图与体积也在那里配，
 * 同一套类服务所有「按弧线飞出去」的投掷物（拖把、砖头……）。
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
        this.setTexture(p.textureKey || 'enemy-mop');
        this.setScale(p.scale != null ? p.scale : 1.2);
        this.setAngle(0);
        this.setAlpha(1);

        this.body.setAllowGravity(true);
        // 可选覆盖净重力；未配置时吃世界重力，与原行为一致
        if (p.gravityY != null) {
            this.body.setGravityY(p.gravityY - this.scene.physics.world.gravity.y);
        } else {
            this.body.setGravityY(0);
        }
        this.body.setSize(p.bodyWidth || 24, p.bodyHeight || 34, true);
        this.body.setVelocity(
            facing * (p.speedX || 300),
            p.speedY != null ? p.speedY : -420
        );
        // 砖头不翻滚，只有拖把这类长条物给角速度
        this.setAngularVelocity(p.spin === false ? 0 : facing * 300);

        this.scene.time.delayedCall(p.lifeMs || 3000, () => {
            if (this.active) this.disableBody(true, true);
        });
    }
};

// 自注册：poolKey 指明该投掷物使用的场景对象池
BW.Projectiles.add('lob', BW.MopProjectile);
BW.MopProjectile.poolKey = 'enemyBulletGroup';
