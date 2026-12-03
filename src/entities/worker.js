/*
 * 工地工人（策划案 7.1 / Batch 3）
 *
 * 六个变体共用同一套骨架与状态机，差异只在 attackKind 对应的招式实现：
 *   shovel   抡锹   近战横扫，前摇 0.38s，蹲跳可躲，收招 0.52s 可惩罚
 *   brick    抛砖   抛物线投掷，前摇 0.46s，落点固定可预判
 *   drill    突刺   电钻冲刺，前摇 0.62s，撞墙后 1s 硬直是主要惩罚窗口
 *   cart     推车   冲锋，前摇 0.52s，撞墙后 0.8s 硬直
 *   scaffold 跳砸   起跳砸地，落地冲击波只打地面单位，离开落点即安全
 *   weld     焊接   站桩扇形喷射，射程短、不移动，绕后或退开即可
 *
 * 外观：本体走各自 textureKey（正式美术到位前是程序化占位）。
 * 正式美术只出 melee / ranged 两套骨架，且画里已经带黄安全帽，
 * 所以变体标识改成挂在胸口的工牌（独立 sprite、按 variant.badge 预生成上色贴图），
 * 不再叠第二顶帽子，也不整身 tint —— 受击白闪 / 精英描边不会把工牌一起染掉。
 */

// 招式高度统一按「玩家可躲」倒算：跳跃最高抬升 136px，玩家身体高约 138px。
BW.Worker = class Worker extends BW.Enemy {
    constructor(scene, x, y, typeKey, placement) {
        super(scene, x, y, typeKey, placement);
        this.attackKind = this.def.attackKind || 'shovel';
        this._phase = 'approach';
        this._struck = false;
        this._airborne = false;
        this._flame = null;
        this._flameTween = null;
        this._createBadge();
    }

    update(time, delta) {
        super.update(time, delta);
        this._syncBadge();
    }

    // ---------- 工牌挂件 ----------

    _createBadge() {
        const v = this.def.variant || {};
        if (!v.badge) return;

        // 优先用变体专属贴图（preload 按 variant.badge 上色生成），退回通用白牌
        const keys = [v.badgeTexture, 'worker-badge-' + this.typeKey, 'worker-badge'];
        const key = keys.find((k) => k && this.scene.textures.exists(k));
        if (!key) return;

        this._badge = this.scene.add.image(this.x, this.y, key)
            .setOrigin(0.5, 0.5)
            .setDepth(this.depth + 1)
            .setScale(this.scaleX * (v.badgeScale || 1));
    }

    _badgeXY() {
        const v = this.def.variant || {};
        // badgeY 是「离脚底多高」，单位世界像素；缺省按物理体高度的 62% 取胸口位置。
        // 贴图比例与 bodyHeight 不一致的敌人（拆迁队壮汉沿用旧图）才需要显式给。
        const y = this.y - (v.badgeY != null ? v.badgeY : this.def.bodyHeight * this.scaleY * 0.62);
        const x = this.x + this.facing * (v.badgeX != null ? v.badgeX : 10) * this.scaleX;
        return { x, y };
    }

    _syncBadge() {
        if (!this._badge || !this._badge.active) return;
        const pos = this._badgeXY();
        this._badge.x = pos.x;
        this._badge.y = pos.y;
        this._badge.setFlipX(this.flipX);
        this._badge.alpha = this.alpha;
        this._badge.angle = this.angle;
    }

    // ---------- 攻击框架 ----------

    _startAttack() {
        this._phase = 'approach';
        this._struck = false;
        this._airborne = false;
        this._setState('attack');
        this._applyBaseTint();
    }

    _updateAttack() {
        const handler = BW.WorkerAttacks[this.attackKind] || BW.WorkerAttacks.shovel;
        handler(this);
    }

    /*
     * 追到攻击距离。
     * 返回 true = 本帧还不能进入下一阶段（正在移动 / 追不到 / 被墙顶住），调用方直接 return；
     * 返回 false = 已到位，可以起手。
     */
    _approach(rangeX, toleranceY) {
        const player = this.scene.player;
        if (!player || player.isDead) {
            this._setState('cooldown', 500);
            return true;
        }

        const dx = player.x - this.x;
        this._face(dx >= 0 ? 1 : -1);

        const aligned = Math.abs(player.y - this.y) <= (toleranceY || 150);
        if (Math.abs(dx) <= rangeX && aligned) return false;

        // 追不到就放弃，防止玩家站在高台上时敌人无限贴墙
        if (this.stateTime > 2600) {
            this._setState('cooldown', 600);
            return true;
        }

        // 蹬上障碍的瞬间给一段水平加速，否则跳跃距离刚好小于木箱宽度，
        // 会反复「跳上去 → 滑下来 → 再跳」地抖在原地。
        const boost = this.scene.time.now < (this._vaultUntil || 0) ? 1.8 : 1;
        this._move(this.facing * (this.def.chargeSpeed || this.def.speed) * boost);

        const stuck =
            (this.facing < 0 && this.body.blocked.left) ||
            (this.facing > 0 && this.body.blocked.right);
        if (stuck) {
            // 被墙 / 木箱挡住：能翻过去就翻，翻不了就收手
            if (!this._vault()) this._setState('cooldown', 500);
            return true;
        }

        return true;
    }

    // 翻越障碍：比通用 _tryHop 跳得更高，并在空中保持一段水平加速（见 _approach）
    _vault() {
        const now = this.scene.time.now;
        if (this.def.flying) return false;
        if (now < this.hopReadyAt) return false;
        if (!(this.body.blocked.down || this.body.touching.down)) return false;

        this.hopReadyAt = now + 1200;
        this._vaultUntil = now + 900;
        this.body.setVelocityY(-820);
        return true;
    }

    // 矩形命中判定：与玩家物理体重叠就结算一次
    _strikeRect(left, top, right, bottom, color) {
        if (this._struck) return false;
        this._struck = true;

        if (this.scene._showBurst) {
            this.scene._showBurst((left + right) / 2, (top + bottom) / 2,
                Math.max(24, right - left), color || 0xfbbf24);
        }

        const player = this.scene.player;
        const body = player && player.body;
        if (!player || player.isDead || !body || !body.enable) return false;

        const overlap = !(body.right < left || body.x > right || body.bottom < top || body.y > bottom);
        if (overlap) {
            this.scene._onPlayerHit();
            return true;
        }
        return false;
    }

    _forwardRect(depthX, topOffset, bottomOffset) {
        const facing = this.facing;
        const x1 = facing > 0 ? this.x : this.x - depthX;
        const x2 = facing > 0 ? this.x + depthX : this.x;
        return [x1, this.y - topOffset, x2, this.y - bottomOffset];
    }

    // ---------- 特效 ----------

    _startFlame(width, height) {
        const x = this.x + this.facing * (width / 2 + 6);
        const y = this.y - height / 2 - 6;
        // 画在敌人之上：压在他身后会被 90px 宽的身体挡掉大半，只剩一条缝。
        // 注意 Rectangle 的构造参数 alpha 设的是 fillAlpha，整体 alpha 仍是 1，
        // 闪烁要动 alpha（0.55~1），否则乘起来会低到几乎看不见。
        this._flame = this.scene.add.rectangle(x, y, width, height, 0xfb923c, 0.4)
            .setDepth(this.depth + 1);
        this._flameTween = this.scene.tweens.add({
            targets: this._flame,
            alpha: 0.55,
            duration: 80,
            yoyo: true,
            repeat: -1
        });
        // 喷嘴火星：让「正在焊」这件事在敌人本体上也读得出来
        if (this.scene._showBurst) {
            this.scene._showBurst(this.x + this.facing * 30, this.y - 120, 54, 0xfde68a);
        }
    }

    _stopFlame() {
        if (this._flameTween) {
            this._flameTween.remove();
            this._flameTween = null;
        }
        if (this._flame) {
            this._flame.destroy();
            this._flame = null;
        }
    }

    _die(opts) {
        this._stopFlame();
        const badge = this._badge;
        this._badge = null;

        super._die(opts);

        if (badge && badge.active) {
            this.scene.tweens.add({
                targets: badge,
                alpha: 0,
                y: badge.y - 24,
                angle: this.facing * 20,
                duration: BW.CONFIG.enemy.deathDurationMs,
                ease: 'Quad.easeOut',
                onComplete: () => badge.destroy()
            });
        }
    }

    destroy(fromScene) {
        this._stopFlame();
        if (this._badge) {
            this._badge.destroy();
            this._badge = null;
        }
        super.destroy(fromScene);
    }
};

/*
 * 招式表：key = 数据里的 attackKind，handler 接收工人实例。
 * 统一约定：阶段推进看 this.stateTime，命中只结算一次（this._struck）。
 */
BW.WorkerAttacks = {
    // 冲撞：拆迁队壮汉沿用 M2 的手感 —— 立刻加速，撞墙硬直
    charge(worker) {
        worker._phase = 'charge';
        worker._applyBaseTint();
        worker._move(worker.facing * (worker.def.chargeSpeed || worker.def.speed));

        const hitWall =
            (worker.facing < 0 && (worker.body.blocked.left || worker.x <= worker.patrolLeft)) ||
            (worker.facing > 0 && (worker.body.blocked.right || worker.x >= worker.patrolRight));

        if (hitWall) {
            worker.setTint(0x94a3b8);
            worker._setState('hurt', worker.def.wallStunMs || 600);
            worker._move(-worker.facing * BW.CONFIG.enemy.wallStunBounce);
        }
    },
    // 抡锹：贴身横扫，低段判定 —— 起跳即可躲
    shovel(worker) {
        const WINDUP = 380;
        const RECOVER = 520;

        if (worker._phase === 'approach') {
            if (worker._approach(88, 80)) return;
            worker._phase = 'windup';
            worker._t0 = worker.stateTime;
            worker.body.setVelocityX(0);
            worker.setTint(0xffd166);
        }

        const t = worker.stateTime - worker._t0;

        if (worker._phase === 'windup') {
            worker.body.setVelocityX(0);
            if (t >= WINDUP) {
                worker._phase = 'strike';
                worker._applyBaseTint();
                const rect = worker._forwardRect(112, 96, 0);
                worker._strikeRect(rect[0], rect[1], rect[2], rect[3], 0xfbbf24);
            }
            return;
        }

        if (t >= WINDUP + 200) {
            worker._setState('cooldown', RECOVER);
        }
    },

    // 抛砖：抛物线，前摇有抬手动作（变色），落点可预判
    brick(worker) {
        const WINDUP = 460;
        const RECOVER = 420;

        if (worker._phase === 'approach') {
            if (worker._approach(300, 170)) return;
            worker._phase = 'windup';
            worker._t0 = worker.stateTime;
            worker.body.setVelocityX(0);
            worker.setTint(0xffd166);
            return;
        }

        worker.body.setVelocityX(0);

        if (worker._phase === 'windup' && worker.stateTime - worker._t0 >= WINDUP) {
            worker._phase = 'thrown';
            worker._applyBaseTint();

            const player = worker.scene.player;
            if (player && !player.isDead && worker.scene.spawnEnemyProjectile) {
                worker.scene.spawnEnemyProjectile(
                    worker.def.projectile.kind,
                    worker.x + worker.facing * 34,
                    worker.y - 118,
                    worker,
                    { x: player.x, y: player.y - 60 }
                );
            }
        }

        if (worker.stateTime - worker._t0 >= WINDUP + RECOVER) {
            worker._setState('cooldown', worker.def.attackCooldownMs);
        }
    },

    // 突刺：长前摇 + 高速直刺，撞墙 1s 硬直 —— 引到墙边是正解
    drill(worker) {
        const WINDUP = 620;
        const DASH = 480;

        if (worker._phase === 'approach') {
            if (worker._approach(240, 80)) return;
            worker._phase = 'windup';
            worker._t0 = worker.stateTime;
            worker.body.setVelocityX(0);
            worker.setTint(0xff8a8a);
            return;
        }

        const t = worker.stateTime - worker._t0;

        if (worker._phase === 'windup') {
            worker.body.setVelocityX(0);
            if (t >= WINDUP) {
                worker._phase = 'dash';
                worker._applyBaseTint();
                if (worker.scene.cameras) worker.scene.cameras.main.shake(90, 0.002);
                worker._move(worker.facing * (worker.def.chargeSpeed || 600));
            }
            return;
        }

        worker._move(worker.facing * (worker.def.chargeSpeed || 600));

        const hitWall =
            (worker.facing < 0 && (worker.body.blocked.left || worker.x <= worker.patrolLeft)) ||
            (worker.facing > 0 && (worker.body.blocked.right || worker.x >= worker.patrolRight));

        if (hitWall) {
            worker.setTint(0x94a3b8);
            worker._setState('hurt', worker.def.wallStunMs || 1000);
            worker._move(-worker.facing * 60);
            return;
        }

        if (t >= WINDUP + DASH) {
            worker._setState('cooldown', worker.def.attackCooldownMs);
        }
    },

    // 推车：中等速度冲锋，撞墙 0.8s 硬直
    cart(worker) {
        const WINDUP = 520;

        if (worker._phase === 'approach') {
            if (worker._approach(280, 90)) return;
            worker._phase = 'windup';
            worker._t0 = worker.stateTime;
            worker.body.setVelocityX(0);
            worker.setTint(0xffd166);
            return;
        }

        const t = worker.stateTime - worker._t0;

        if (worker._phase === 'windup') {
            worker.body.setVelocityX(0);
            if (t >= WINDUP) {
                worker._phase = 'charge';
                worker._applyBaseTint();
                worker._move(worker.facing * (worker.def.chargeSpeed || 400));
            }
            return;
        }

        worker._move(worker.facing * (worker.def.chargeSpeed || 400));

        const hitWall =
            (worker.facing < 0 && (worker.body.blocked.left || worker.x <= worker.patrolLeft)) ||
            (worker.facing > 0 && (worker.body.blocked.right || worker.x >= worker.patrolRight));

        if (hitWall) {
            worker.setTint(0x94a3b8);
            worker._setState('hurt', worker.def.wallStunMs || 800);
            worker._move(-worker.facing * 50);
        }
    },

    // 跳砸：起跳追到玩家头顶砸下，落地冲击波只打地面单位
    scaffold(worker) {
        const SQUAT = 320;
        const RECOVER = 700;

        if (worker._phase === 'approach') {
            if (worker._approach(200, 120)) return;
            worker._phase = 'squat';
            worker._t0 = worker.stateTime;
            worker.body.setVelocityX(0);
            worker.setTint(0xffd166);
            return;
        }

        const t = worker.stateTime - worker._t0;

        if (worker._phase === 'squat') {
            worker.body.setVelocityX(0);
            if (t >= SQUAT) {
                worker._phase = 'air';
                worker._airborne = true;
                worker._applyBaseTint();

                const player = worker.scene.player;
                worker._targetX = player && !player.isDead ? player.x : worker.x;
                worker.body.setVelocityY(-820);
                worker._move(worker.facing * (worker.def.chargeSpeed || 260));
            }
            return;
        }

        if (worker._phase === 'air') {
            // 空中微调朝向落点
            const dx = (worker._targetX || worker.x) - worker.x;
            worker._move(Phaser.Math.Clamp(dx * 3, -320, 320));

            if (worker._airborne && worker.body.blocked.down && t > SQUAT + 140) {
                worker._phase = 'recover';
                worker._t0 = worker.stateTime;
                worker.body.setVelocityX(0);
                worker._slam();
            }
            return;
        }

        worker.body.setVelocityX(0);
        if (worker.stateTime - worker._t0 >= RECOVER) {
            worker._setState('cooldown', worker.def.attackCooldownMs);
        }
    },

    // 焊接：站桩扇形喷射，射程短且不移动 —— 绕后 / 退开 / 等冷却
    weld(worker) {
        const WINDUP = 500;
        const SPRAY = 700;

        if (worker._phase === 'approach') {
            if (worker._approach(170, 90)) return;
            worker._phase = 'windup';
            worker._t0 = worker.stateTime;
            worker.body.setVelocityX(0);
            worker.setTint(0xffd166);
            return;
        }

        worker.body.setVelocityX(0);
        const t = worker.stateTime - worker._t0;

        if (worker._phase === 'windup') {
            if (t >= WINDUP) {
                worker._phase = 'spray';
                worker._applyBaseTint();
                worker._startFlame(150, 140);
            }
            return;
        }

        if (worker._phase === 'spray') {
            // 喷射期间允许缓慢转身，但转向有延迟感（每帧只朝玩家挪 8px 判定区）
            if (t >= WINDUP + SPRAY) {
                worker._stopFlame();
                worker._phase = 'done';
                worker._setState('cooldown', worker.def.attackCooldownMs);
                return;
            }

            const rect = worker._forwardRect(158, 150, 0);
            const player = worker.scene.player;
            const body = player && player.body;
            if (body && body.enable && !player.isDead) {
                const overlap = !(body.right < rect[0] || body.x > rect[2] ||
                    body.bottom < rect[1] || body.y > rect[3]);
                if (overlap) worker.scene._onPlayerHit();
            }
        }
    }
};

// 跳砸落地：冲击波 + 小范围震屏，只判地面单位
BW.Worker.prototype._slam = function slam() {
    const radius = this.def.slamRadius || 130;
    this.scene.cameras.main.shake(160, 0.005);
    if (this.scene._showBurst) {
        this.scene._showBurst(this.x, this.y - 16, radius, 0xcbd5e1);
    }
    if (BW.SoundMgr && BW.SoundMgr.play) BW.SoundMgr.play('bump');

    const player = this.scene.player;
    const body = player && player.body;
    if (!player || player.isDead || !body || !body.enable) return;

    // 已经在空中（跳起躲开）就不吃冲击波
    if (!(body.blocked.down || body.touching.down)) return;
    if (Math.abs(player.x - this.x) > radius) return;

    this.scene._onPlayerHit();
};

// 自注册：注册键 = enemies.json 条目键 = placement.type
const WORKER_VARIANTS = ['shovelWorker', 'brickWorker', 'drillWorker', 'cartWorker', 'scaffoldWorker', 'weldWorker'];

WORKER_VARIANTS.forEach((key) => {
    const Cls = class extends BW.Worker {
        constructor(scene, x, y, placement) {
            super(scene, x, y, key, placement);
        }
    };
    BW.EnemyTypes.add(key, Cls);
});
