/*
 * M3 杂兵（策划案 7.1）
 * 全部继承 BW.Enemy 通用状态机，只覆写与行为相关的钩子：
 * - 外卖骑手：高速直线横穿，不追踪
 * - 保洁大妈：站桩蓄力后投掷拖把（抛物线）
 * - 保安：慢速逼近盾击，正面子弹免伤（见 Enemy.hit）
 * - 流浪狗：低矮快速冲刺，坐地射击打不到
 * - 鸽子群：正弦飞行，周期性俯冲
 * - 建筑设计师：近距离挥尺劈砍，中距离掷出回旋丁字尺，脱手期间只会后撤躲避
 */

// 外卖骑手
BW.DeliveryRider = class DeliveryRider extends BW.Enemy {
    constructor(scene, x, y, placement) {
        super(scene, x, y, 'deliveryRider', placement);
    }

    _updateIdle() {
        this._move(this.facing * this.def.speed);

        if (this._canSeePlayer()) {
            this._faceTarget();
            this._setState('alert', this.def.alertMs);
            this.setTint(0xffd0a0);
            return;
        }

        this._bounceAtEdge();
    }

    _startAttack() {
        this._applyBaseTint();
        this._setState('attack');
        this._move(this.facing * this.def.chargeSpeed);
    }

    _updateAttack() {
        this._move(this.facing * this.def.chargeSpeed);

        // 不追踪：撞到边界或墙后进入短暂冷却再横穿
        const atEdge =
            (this.facing < 0 && (this.x <= this.patrolLeft || this.body.blocked.left)) ||
            (this.facing > 0 && (this.x >= this.patrolRight || this.body.blocked.right));
        if (atEdge) {
            this._turn();
            this._setState('cooldown', 600);
        }
    }

    _bounceAtEdge() {
        const hitBound =
            (this.facing < 0 && this.x <= this.patrolLeft) ||
            (this.facing > 0 && this.x >= this.patrolRight);
        const hitWall =
            (this.facing < 0 && this.body.blocked.left) ||
            (this.facing > 0 && this.body.blocked.right);
        if (hitBound || hitWall) {
            this._turn();
        }
    }
};

// 保洁大妈
BW.CleanerLady = class CleanerLady extends BW.Enemy {
    constructor(scene, x, y, placement) {
        super(scene, x, y, 'cleanerLady', placement);
        this._thrown = false;
    }

    _updateIdle() {
        this.body.setVelocityX(0);
        if (this._canSeePlayer()) {
            this._faceTarget();
            this._setState('alert', this.def.alertMs);
            this.setTint(0xffd0a0);
        }
    }

    _startAttack() {
        this._thrown = false;
        this._setState('attack', this.def.chargeMs);
        this.setTint(0xffd166);
    }

    _updateAttack() {
        this.body.setVelocityX(0);

        // 蓄力 0.5s 后投掷一次
        if (!this._thrown && this.stateTime >= this.def.chargeMs) {
            this._thrown = true;
            this._applyBaseTint();
            this._throwMop();
        }

        if (this.stateTime >= this.def.chargeMs + 200) {
            this._setState('cooldown', this.def.attackCooldownMs);
        }
    }

    _throwMop() {
        this._faceTarget();
        const x = this.x + this.facing * 34;
        const y = this.y - 96;
        if (this.scene.spawnEnemyProjectile) {
            this.scene.spawnEnemyProjectile(this.def.projectile.kind, x, y, this);
        }
    }
};

// 保安
BW.Guard = class Guard extends BW.Enemy {
    constructor(scene, x, y, placement) {
        super(scene, x, y, 'guard', placement);
    }

    _startAttack() {
        this._applyBaseTint();
        this._setState('attack');
        this._move(this.facing * this.def.chargeSpeed);
    }

    _updateAttack() {
        const player = this.scene.player;
        if (player && !player.isDead) {
            this._face(player.x >= this.x ? 1 : -1);
            if (Math.abs(player.x - this.x) < 74) {
                this._setState('cooldown', this.def.attackCooldownMs);
                return;
            }
        }

        this._move(this.facing * this.def.chargeSpeed);

        if (this.stateTime > 2200) {
            this._setState('cooldown', this.def.attackCooldownMs);
        }
    }
};

// 流浪狗
BW.StrayDog = class StrayDog extends BW.Enemy {
    constructor(scene, x, y, placement) {
        super(scene, x, y, 'strayDog', placement);
    }

    _updateIdle() {
        this._move(this.facing * this.def.speed);

        if (this._canSeePlayer()) {
            this._faceTarget();
            this._setState('alert', this.def.alertMs);
            this.setTint(0xffd0a0);
            return;
        }

        const hitBound =
            (this.facing < 0 && this.x <= this.patrolLeft) ||
            (this.facing > 0 && this.x >= this.patrolRight);
        const hitWall =
            (this.facing < 0 && this.body.blocked.left) ||
            (this.facing > 0 && this.body.blocked.right);
        if (hitBound || hitWall) {
            this._turn();
        }
    }

    _startAttack() {
        this._applyBaseTint();
        this._setState('attack', 700);
        this._move(this.facing * this.def.chargeSpeed);
    }

    _updateAttack() {
        this._move(this.facing * this.def.chargeSpeed);
        if (this.stateTime >= this.stateDuration) {
            this._setState('cooldown', this.def.attackCooldownMs);
        }
    }
};

// 鸽子群
BW.Pigeon = class Pigeon extends BW.Enemy {
    constructor(scene, x, y, placement) {
        super(scene, x, y, 'pigeon', placement);
        this._phase = (x % 360) * Math.PI / 180;
        this._diveTargetY = y;
    }

    update(time, delta) {
        if (this.isDying) return;

        // 冷却期飞回悬停高度
        if (this.state === 'cooldown') {
            this.stateTime += delta;
            const dy = this.baseY - this.y;
            this.body.setVelocityX(0);
            this.body.setVelocityY(Math.abs(dy) < 12 ? 0 : Math.sign(dy) * 140);
            if (this.stateTime >= this.stateDuration && Math.abs(dy) < 18) {
                this._setState('idle');
            }
            return;
        }

        super.update(time, delta);
    }

    _updateIdle() {
        // 正弦悬停，同时缓慢向巡逻区中心漂移
        const t = this.scene.time.now / 1000;
        this.y = this.baseY + Math.sin(t * this.def.frequency * Math.PI * 2 + this._phase)
            * this.def.amplitudeY;

        const center = (this.patrolLeft + this.patrolRight) / 2;
        const dir = this.x < center ? 1 : -1;
        this._face(dir);
        this._move(dir * this.def.speed * 0.4);
        this.body.setVelocityY(0);

        if (this._canSeePlayer()) {
            this._setState('alert', this.def.alertMs);
            this.setTint(0xffb4b4);
        }
    }

    _startAttack() {
        this._applyBaseTint();
        this._setState('attack', 600);

        const player = this.scene.player;
        if (player) {
            this._face(player.x >= this.x ? 1 : -1);
            this._diveTargetY = player.y - 20;
            this.scene.physics.moveTo(this, player.x, this._diveTargetY, this.def.diveSpeed);
        }
    }

    _updateAttack() {
        if (this.stateTime >= this.stateDuration) {
            this._setState('cooldown', this.def.attackCooldownMs);
        }
    }

    // 俯冲需要更宽的纵向感知
    _canSeePlayer() {
        const player = this.scene.player;
        if (!player || player.isDead) return false;
        return Math.abs(player.x - this.x) <= this.def.detectRange &&
            Math.abs(player.y - this.y) <= 380;
    }
};

// 建筑设计师（策划案 7.1）
// 近距离挥尺劈砍（接触判定结算伤害），中距离掷出回旋丁字尺；
// 尺子脱手期间只会后撤躲避，丁字尺飞回手中后才能再次进攻。
BW.Architect = class Architect extends BW.Enemy {
    constructor(scene, x, y, placement) {
        super(scene, x, y, 'architect', placement);
        this._disarmed = false;
        this._activeBoomerang = null;
    }

    _startAttack() {
        this._applyBaseTint();
        const player = this.scene.player;
        const dx = player ? Math.abs(player.x - this.x) : Infinity;

        // 近距离：挥尺劈砍 → 直接逼近
        if (dx < this.def.meleeRange) {
            this._setState('attack', 2200);
            this._move(this.facing * this.def.chargeSpeed);
            return;
        }

        // 中距离：掷出丁字尺（瞄准玩家位置），进入「脱手」状态
        this._setState('attack', this.def.projectile.flyMs + 1500);
        this._disarmed = true;
        this.setTint(0xffd166);
        this._faceTarget();
        this._activeBoomerang = this.scene.spawnEnemyProjectile(
            this.def.projectile.kind,
            this.x + this.facing * 30,
            this.y - 92,
            this,
            { x: player.x, y: player.y - 60 }
        );
    }

    _updateAttack() {
        const player = this.scene.player;

        if (!player || player.isDead) {
            this.body.setVelocityX(0);
            if (this.stateTime >= 800) {
                this._endAttack();
            }
            return;
        }

        const dx = player.x - this.x;
        this._face(dx >= 0 ? 1 : -1);

        if (!this._disarmed) {
            // 挥尺模式：逼近，贴身即收手
            if (Math.abs(dx) < 64) {
                this._endAttack();
                return;
            }
            this._move(this.facing * this.def.chargeSpeed);
            if (this.stateTime >= this.stateDuration) {
                this._endAttack();
            }
            return;
        }

        // 脱手期间只会后撤躲避（撤到巡逻边界 / 墙边就停住）
        const retreatDir = dx >= 0 ? -1 : 1;
        this._move(retreatDir * this.def.retreatSpeed);
        const stuck =
            (retreatDir < 0 && (this.x <= this.patrolLeft || this.body.blocked.left)) ||
            (retreatDir > 0 && (this.x >= this.patrolRight || this.body.blocked.right));
        if (stuck) {
            this.body.setVelocityX(0);
        }

        // 兜底：丁字尺异常丢失时超时恢复进攻
        if (this.stateTime >= this.stateDuration) {
            this._endAttack();
        }
    }

    _endAttack() {
        this._disarmed = false;
        this._setState('cooldown', this.def.attackCooldownMs);
    }

    // 丁字尺飞回手中（BW.Boomerang 回调）；只认自己掷出的那一把
    onBoomerangCaught(boomerang) {
        if (boomerang !== this._activeBoomerang) return;
        this._activeBoomerang = null;
        if (this.active && !this.isDying && this.state === 'attack') {
            this._endAttack();
        }
    }
};

// 自注册：注册键 = enemies.json 条目键 = placement.type
BW.EnemyTypes.add('deliveryRider', BW.DeliveryRider);
BW.EnemyTypes.add('cleanerLady', BW.CleanerLady);
BW.EnemyTypes.add('guard', BW.Guard);
BW.EnemyTypes.add('strayDog', BW.StrayDog);
BW.EnemyTypes.add('pigeon', BW.Pigeon);
BW.EnemyTypes.add('architect', BW.Architect);
