/*
 * 丁字尺投掷物（策划案 7.1 建筑设计师）
 * 回旋飞行：掷出后前飞速度线性衰减，boomerangFlyMs 后调头飞回主人手中；
 * 全程旋转，碰到玩家按一碰即死结算，回到手中时通知主人解除「脱手」状态。
 */
BW.Boomerang = class Boomerang extends Phaser.Physics.Arcade.Sprite {
    constructor(scene) {
        super(scene, 0, 0, 'tsquare');
        this.owner = null;
        this._phase = 'idle';
        this._elapsed = 0;
        this._lifeMs = 0;
        this._dir = 1;
    }

    throwAt(x, y, dir, owner, targetX, targetY) {
        const cfg = BW.CONFIG.enemy;
        const def = owner.def;

        this.owner = owner;
        this._dir = dir;
        this._phase = 'out';
        this._elapsed = 0;
        this._lifeMs = 0;

        this.enableBody(true, x, y, true, true);
        this.setActive(true);
        this.setVisible(true);
        this.setDepth(24);
        this.setAngle(0);
        this.setAlpha(1);

        this.body.setAllowGravity(false);
        this.body.setSize(28, 28, true);

        // 朝目标瞄准（高平台压制需要向下掷）；无目标时水平掷出
        if (targetX != null && targetY != null) {
            const angle = Math.atan2(targetY - y, targetX - x);
            this._velX = Math.cos(angle) * def.boomerangSpeed;
            this._velY = Math.sin(angle) * def.boomerangSpeed;
        } else {
            this._velX = dir * def.boomerangSpeed;
            this._velY = 0;
        }
        this.body.setVelocity(this._velX, this._velY);
        this.body.setAngularVelocity(dir * cfg.boomerangSpinDps);
    }

    update(time, delta) {
        if (!this.active || this._phase === 'idle') return;

        const cfg = BW.CONFIG.enemy;
        const def = this.owner ? this.owner.def : null;
        if (!def) {
            this._vanish();
            return;
        }

        this._lifeMs += delta;

        if (this._phase === 'out') {
            this._elapsed += delta;
            // 出手速度线性衰减，flyMs 后调头回旋
            const ratio = Math.max(0, 1 - this._elapsed / def.boomerangFlyMs);
            this.body.setVelocity(this._velX * ratio, this._velY * ratio);
            if (this._elapsed >= def.boomerangFlyMs) {
                this._phase = 'return';
            }
        } else if (this._phase === 'return') {
            const owner = this.owner;
            // 主人已死亡 / 被回收：直接消失
            if (!owner.active || owner.isDying) {
                this._vanish();
                return;
            }
            const dist = Phaser.Math.Distance.Between(
                this.x, this.y, owner.x, owner.y - 92
            );
            if (dist <= cfg.boomerangCatchDist) {
                owner.onBoomerangCaught(this);
                this._vanish();
                return;
            }
            this.scene.physics.moveTo(this, owner.x, owner.y - 92, def.boomerangReturnSpeed);
        }

        // 兜底：超过最长存活时间直接消失（主人侧有超时恢复逻辑）
        if (this._lifeMs >= cfg.boomerangMaxLifeMs) {
            this._vanish();
        }
    }

    _vanish() {
        this._phase = 'idle';
        this.owner = null;
        this.disableBody(true, true);
    }
};
