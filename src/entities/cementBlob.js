/*
 * 水泥浆（策划案 7.2 小型搅拌机）
 * 抛物线飞出，落地或超时后在落点留下一滩减速泥浆（只减速不致死）。
 * 落地用「脚下静态体探测」而不是物理碰撞：enemyBulletGroup 里的拖把/砖头都是
 * 穿地形飞行的，给整组加碰撞会改变它们的既有手感。
 */
BW.CementBlob = class CementBlob extends Phaser.Physics.Arcade.Sprite {
    constructor(scene) {
        super(scene, 0, 0, 'enemy-cement');
        this._landed = true;
        this._expireAt = 0;
    }

    // 泛化投掷入口（由 Game.spawnEnemyProjectile 调用）
    launch(x, y, owner) {
        const p = owner.def.projectile || {};

        this.enableBody(true, x, y, true, true);
        this.setActive(true);
        this.setVisible(true);
        this.setDepth(24);
        this.setTexture(p.textureKey || 'enemy-cement');
        this.setScale(p.scale != null ? p.scale : 1);
        this.setAngle(0);
        this.setAlpha(1);

        this.body.setAllowGravity(true);
        this.body.setGravityY((p.gravityY || 1500) - this.scene.physics.world.gravity.y);
        this.body.setSize(p.bodyWidth || 34, p.bodyHeight || 30, true);
        this.body.setVelocity(
            (owner.facing || 1) * (p.speedX || 300),
            p.speedY != null ? p.speedY : -380
        );

        this._landed = false;
        this._expireAt = this.scene.time.now + (p.lifeMs || 2600);
    }

    // 落地：留一滩减速泥浆再回收（由地形碰撞回调或 update 里的接触判定触发）
    land() {
        if (!this.active || this._landed) return;
        this._landed = true;
        BW.SoundMgr.play('projectile.impact', { rate: 0.85, gain: 0.7 });
        this.scene.spawnCementPool(this.x, this.body.bottom);
        this.disableBody(true, true);
    }

    update(time) {
        if (!this.active || this._landed) return;

        if (this.body.blocked.down || this.body.touching.down) {
            this.land();
            return;
        }

        // 兜底：cam 外飞太久就直接回收，不在地上留滩
        if (time >= this._expireAt) {
            this._landed = true;
            this.disableBody(true, true);
        }
    }
};

// 自注册：poolKey 指明该投掷物使用的场景对象池
BW.Projectiles.add('cement', BW.CementBlob);
BW.CementBlob.poolKey = 'cementGroup';
