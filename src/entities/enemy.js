/*
 * 敌人通用状态机（策划案 7.1）
 * idle → alert(警戒) → attack(攻击) → cooldown(冷却) → hurt(受击/硬直) → death
 * 血量、速度、射程、冷却全部来自 src/data/enemies.json。
 * 新敌人优先继承本类并覆写 _updateIdle / _startAttack / _updateAttack。
 */
BW.Enemy = class Enemy extends Phaser.Physics.Arcade.Sprite {
    constructor(scene, x, y, typeKey, placement) {
        const def = BW.DATA.enemies[typeKey];
        super(scene, x, y, def.textureKey, 0);

        this.typeKey = typeKey;
        this.def = def;
        this.hp = def.hp;
        this.maxHp = def.hp;
        this.isDying = false;

        this.state = 'idle';
        this.stateTime = 0;
        this.stateDuration = 0;

        this.facing = -1;
        this.patrolLeft = (placement && placement.patrolLeft != null)
            ? placement.patrolLeft
            : x - 160;
        this.patrolRight = (placement && placement.patrolRight != null)
            ? placement.patrolRight
            : x + 160;

        scene.add.existing(this);
        scene.physics.add.existing(this);

        this.setOrigin(0.5, 1);
        this.setScale(def.displayScale || 1);
        this.setDepth(18);
        this.setFlipX(true);

        const frameWidth = this.frame.width;
        const frameHeight = this.frame.height;
        this.body.setSize(def.bodyWidth, def.bodyHeight);
        this.body.setOffset(
            (frameWidth - def.bodyWidth) / 2,
            frameHeight - def.bodyHeight
        );
        this.body.setMaxVelocity(2000, BW.CONFIG.maxFallSpeed);
        this.body.setCollideWorldBounds(false);
    }

    update(time, delta) {
        if (this.isDying) return;

        this.stateTime += delta;

        switch (this.state) {
            case 'idle':
                this._updateIdle(delta);
                break;

            case 'alert':
                this.body.setVelocityX(0);
                this._faceTarget();
                if (this.stateTime >= this.stateDuration) {
                    this._startAttack();
                }
                break;

            case 'attack':
                this._updateAttack();
                break;

            case 'cooldown':
                this.body.setVelocityX(0);
                if (this.stateTime >= this.stateDuration) {
                    this._setState('idle');
                }
                break;

            case 'hurt':
                if (this.stateTime >= this.stateDuration) {
                    this.clearTint();
                    this._setState('cooldown', this.def.attackCooldownMs);
                }
                break;

            default:
                break;
        }
    }

    _setState(state, duration) {
        this.state = state;
        this.stateTime = 0;
        this.stateDuration = duration || 0;
        this.body.setVelocityX(0);
        if (state !== 'hurt') {
            this.clearTint();
        }
    }

    _updateIdle() {
        if (this._canSeePlayer()) {
            this._faceTarget();
            this._setState('alert', this.def.alertMs);
            this.setTint(0xffb4b4);
            return;
        }

        this.body.setVelocityX(this.facing * this.def.speed);

        const hitPatrolBound =
            (this.facing < 0 && this.x <= this.patrolLeft) ||
            (this.facing > 0 && this.x >= this.patrolRight);
        const hitWall =
            (this.facing < 0 && this.body.blocked.left) ||
            (this.facing > 0 && this.body.blocked.right);

        if (hitPatrolBound || hitWall) {
            this._turn();
        }
    }

    _startAttack() {
        this.clearTint();
        this._setState('attack');
        this.body.setVelocityX(this.facing * this.def.chargeSpeed);
    }

    _updateAttack() {
        this.body.setVelocityX(this.facing * this.def.chargeSpeed);

        const hitPatrolBound =
            (this.facing < 0 && this.x <= this.patrolLeft) ||
            (this.facing > 0 && this.x >= this.patrolRight);
        const hitWall =
            (this.facing < 0 && this.body.blocked.left) ||
            (this.facing > 0 && this.body.blocked.right);

        // 策划案 7.1：撞墙后硬直 0.6s
        if (hitPatrolBound || hitWall) {
            this._setState('hurt', this.def.wallStunMs);
            this.setTint(0x94a3b8);
            this.body.setVelocityX(-this.facing * BW.CONFIG.enemy.wallStunBounce);
        }
    }

    _canSeePlayer() {
        const player = this.scene.player;
        if (!player || player.isDead) return false;

        const dx = player.x - this.x;
        const dy = player.y - this.y;
        return Math.abs(dx) <= this.def.detectRange &&
            Math.abs(dy) <= BW.CONFIG.enemy.detectRangeY;
    }

    _faceTarget() {
        const player = this.scene.player;
        if (!player) return;
        this._face(player.x >= this.x ? 1 : -1);
    }

    _face(direction) {
        this.facing = direction;
        this.setFlipX(direction < 0);
    }

    _turn() {
        this._face(-this.facing);
    }

    // 受到玩家子弹伤害；fromX 用于决定击退方向
    hit(damage, fromX) {
        if (this.isDying || !this.active) return;

        this.hp -= damage;
        if (this.hp <= 0) {
            this._die();
            return;
        }

        this._setState('hurt', this.def.hurtMs || 250);
        const direction = this.x >= fromX ? 1 : -1;
        this.body.setVelocity(
            direction * BW.CONFIG.enemy.knockbackX,
            BW.CONFIG.enemy.knockbackY
        );

        this.setTintFill(0xffffff);
        this.scene.time.delayedCall(80, () => {
            if (this.active && !this.isDying) {
                this.clearTint();
            }
        });
    }

    _die() {
        this.isDying = true;
        this.state = 'death';
        this.setTintFill(0xffffff);

        if (this.body) {
            this.body.enable = false;
        }
        this.setVelocity(0, 0);

        this.scene.onEnemyKilled(this);

        this.scene.tweens.add({
            targets: this,
            alpha: 0,
            y: this.y - 24,
            angle: this.facing * 20,
            duration: BW.CONFIG.enemy.deathDurationMs,
            ease: 'Quad.easeOut',
            onComplete: () => this.destroy()
        });
    }
};
