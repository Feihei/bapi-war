/*
 * M3 杂兵（策划案 7.1）
 * 全部继承 BW.Enemy 通用状态机，只覆写与行为相关的钩子：
 * - 外卖骑手：高速直线横穿，不追踪
 * - 保洁大妈：站桩蓄力后投掷拖把（抛物线）
 * - 保安：慢速逼近盾击，正面子弹免伤（见 Enemy.hit）
 * - 流浪狗：低矮快速冲刺，坐地射击打不到
 * - 鸽子群：正弦飞行，周期性俯冲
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
        if (this.scene.spawnEnemyMop) {
            this.scene.spawnEnemyMop(x, y, this.facing, this.def);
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
