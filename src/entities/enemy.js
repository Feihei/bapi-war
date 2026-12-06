/*
 * 敌人通用状态机（策划案 7.1）
 * idle → alert(警戒) → attack(攻击) → cooldown(冷却) → hurt(受击/硬直) → death
 * 血量、速度、射程、冷却全部来自 src/data/enemies.json。
 * 新敌人优先继承本类并覆写 _updateIdle / _startAttack / _updateAttack。
 * 状态效果：减速（蓝冰便）与腐蚀持续伤害（绿腐蚀便）也在本类统一处理。
 *
 * enemies.json 字段约定（Batch 0 定稿，新增条目照此填写）：
 *   archetype    "humanoid" | "machine"  人形受击退可挑飞；机械不吃击退、接触即死
 *   flying       布尔，无重力（空中敌人）
 *   heightBand   "low" | "mid" | "high"  空中敌人的巡逻高度带，未给 y 时按此解析
 *   heavy        布尔，不吃击退、不被近战挑飞（机械）
 *   shieldFront  布尔，正面子弹免伤（保安）
 *   variant      { hat, prop, outfit }   工人变体的外观差异，同骨架换挂件
 *   projectile   { kind, ... }           投掷型敌人的弹道配置，kind 查 BW.Projectiles
 *   retired      布尔，保留类与美术但不参与刷兵（鸽子已退出名册）
 */
BW.Enemy = class Enemy extends Phaser.Physics.Arcade.Sprite {
    constructor(scene, x, y, typeKey, placement) {
        const def = BW.DATA.enemies[typeKey];
        super(scene, x, y, def.textureKey, 0);

        this.typeKey = typeKey;
        this.def = def;
        this.elite = !!(placement && placement.elite);
        this.hp = this.elite ? def.hp * BW.CONFIG.enemy.eliteHpMultiplier : def.hp;
        this.maxHp = this.hp;
        this.isDying = false;

        this.state = 'idle';
        this.stateTime = 0;
        this.stateDuration = 0;

        this.facing = -1;
        this.baseY = y;
        this.spawnGroupId = placement && placement.groupId;
        this.patrolLeft = (placement && placement.patrolLeft != null)
            ? placement.patrolLeft
            : x - 160;
        this.patrolRight = (placement && placement.patrolRight != null)
            ? placement.patrolRight
            : x + 160;

        // 状态效果
        this.slowUntil = 0;
        this.slowFactor = 1;
        this.dotUntil = 0;
        this.dotNextTick = 0;
        this.dotPerTick = 0;
        // 翻越障碍冷却（见 _tryHop）
        this.hopReadyAt = 0;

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

        if (def.flying) {
            this.body.setAllowGravity(false);
        }

        this._applyBaseTint();
        this._syncAnim();
    }

    update(time, delta) {
        if (this.isDying) return;

        // 主角复活宽限：短暂停火停走，给玩家喘息窗口
        if (this.scene.enemyFreezeUntil > time) {
            this._updateStatus(time);
            this.body.setVelocityX(0);
            return;
        }

        this.stateTime += delta;
        this._updateStatus(time);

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
                    this._setState('cooldown', this.def.attackCooldownMs);
                }
                break;

            default:
                break;
        }
    }

    _updateStatus(time) {
        if (this.slowUntil > 0 && time >= this.slowUntil) {
            this.slowUntil = 0;
            this.slowFactor = 1;
        }

        if (this.dotUntil > 0 && time >= this.dotUntil) {
            this.dotUntil = 0;
        } else if (this.dotUntil > 0 && time >= this.dotNextTick) {
            this.dotNextTick = time + 1000;
            this.takeDamage(this.dotPerTick, this.x, { silent: true, source: 'special' });
        }
    }

    _applyBaseTint() {
        if (this.elite) {
            this.setTint(BW.CONFIG.enemy.eliteTint);
        } else {
            this.clearTint();
        }
    }

    _setState(state, duration) {
        const wasAttack = this.state === 'attack';
        this.state = state;
        this.stateTime = 0;
        this.stateDuration = duration || 0;
        this.body.setVelocityX(0);
        if (state !== 'hurt') {
            this._applyBaseTint();
        }
        this._syncAnim();
        // 进入攻击状态的瞬间给一次起手预警音，不覆盖 Boss（Boss 不走该状态机）
        if (state === 'attack' && !wasAttack) BW.SoundMgr.play('enemy.telegraph');
    }

    /*
     * 敌人动作表：'<textureKey>-walk' / '<textureKey>-attack'（见 preload.js 的 ENEMY_ART，
     * 帧由 tools/comfy/build_anim_sheet.ps1 从 Pika H3 视频抽帧生成）。
     * 没有动画表的敌人静默跳过，保持单帧贴图。
     */
    _syncAnim() {
        const key = this.def.textureKey;
        if (!key || !this.scene.anims.exists(key + '-walk')) return;

        if (this.state === 'attack') {
            this.anims.play(key + '-attack', true);
        } else if (this.state === 'idle') {
            this.anims.play(key + '-walk', true);
        } else {
            // 动画表与站立贴图是两张图，停止后必须切回站立贴图
            this.anims.stop();
            this.setTexture(key);
            this.setFrame(0);
        }
    }

    // 减速（蓝冰便）；刷新时长不叠加
    applySlow(factor, durationMs) {
        if (this.isDying || !this.active) return;
        if (this.def.immuneSlow || this.typeKey === 'toiletKing') return;
        this.slowFactor = Math.min(this.slowFactor === 1 ? factor : this.slowFactor, factor);
        this.slowUntil = this.scene.time.now + durationMs;
    }

    // 腐蚀持续伤害；刷新时长不叠加
    applyDot(damagePerSecond, durationMs) {
        if (this.isDying || !this.active) return;
        this.dotPerTick = damagePerSecond;
        this.dotUntil = this.scene.time.now + durationMs;
        this.dotNextTick = this.scene.time.now + 1000;
    }

    _speedScale() {
        return this.scene.time.now < this.slowUntil ? this.slowFactor : 1;
    }

    _move(vx) {
        this.body.setVelocityX(vx * this._speedScale());
    }

    _updateIdle() {
        if (this._canSeePlayer()) {
            this._faceTarget();
            this._setState('alert', this.def.alertMs);
            this.setTint(0xffb4b4);
            return;
        }

        // 重型机械只走实心地面：快到临边先掉头，不追进缺口
        if (this.def.heavy && this._atLedge()) {
            this.body.setVelocityX(0);
            this._turn();
            return;
        }

        this._move(this.facing * this.def.speed);

        const hitPatrolBound =
            (this.facing < 0 && this.x <= this.patrolLeft) ||
            (this.facing > 0 && this.x >= this.patrolRight);
        const hitWall =
            (this.facing < 0 && this.body.blocked.left) ||
            (this.facing > 0 && this.body.blocked.right);

        if (hitPatrolBound) {
            this._turn();
        } else if (hitWall) {
            // 被木箱 / 宝箱等静态障碍顶住时先跳过去，跳不了再转身，避免贴墙来回卡死
            if (!this._tryHop()) this._turn();
        }
    }

    // 巡逻 / 待机时被低矮障碍挡住：起跳翻越（木箱、宝箱高约 96px）
    _tryHop() {
        if (this.def.flying || this.def.heavy) return false;
        const now = this.scene.time.now;
        if (now < this.hopReadyAt) return false;
        if (!(this.body.blocked.down || this.body.touching.down)) return false;

        this.hopReadyAt = now + 700;
        this.body.setVelocityY(-680);
        return true;
    }

    /*
     * 临边探测：朝向前方脚下那一小段里没有静态碰撞体，就认为前面是缺口。
     * 重型机械靠这个在楼层边缘掉头（策划案 7.2：不给跳跃与爬梯行为）。
     */
    _atLedge() {
        if (this.def.flying || !this.body) return false;
        const body = this.body;
        const probeX = this.x + this.facing * (body.halfWidth + 10);
        const hits = this.scene.physics.overlapRect(probeX - 5, body.bottom + 4, 10, 18, false, true);
        return !hits || hits.length === 0;
    }

    _startAttack() {
        this._applyBaseTint();
        this._setState('attack');
        this._move(this.facing * (this.def.chargeSpeed || this.def.speed));
    }

    _updateAttack() {
        this._move(this.facing * (this.def.chargeSpeed || this.def.speed));

        const hitPatrolBound =
            (this.facing < 0 && this.x <= this.patrolLeft) ||
            (this.facing > 0 && this.x >= this.patrolRight);
        const hitWall =
            (this.facing < 0 && this.body.blocked.left) ||
            (this.facing > 0 && this.body.blocked.right);

        // 策划案 7.1：撞墙后硬直 0.6s
        if (hitPatrolBound || hitWall) {
            this._setState('hurt', this.def.wallStunMs || 600);
            this.setTint(0x94a3b8);
            this._move(-this.facing * BW.CONFIG.enemy.wallStunBounce);
        }
    }

    _canSeePlayer() {
        const player = this.scene.player;
        if (!player || player.isDead) return false;

        const dx = player.x - this.x;
        const dy = player.y - this.y;
        // 纵向感知默认 160，高平台敌人（如建筑设计师）可通过 detectRangeY 加大
        return Math.abs(dx) <= this.def.detectRange &&
            Math.abs(dy) <= (this.def.detectRangeY || BW.CONFIG.enemy.detectRangeY);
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

    /*
     * 受到伤害；fromX 决定击退方向。
     * opts: { silent, bypassShield, impactY, source }
     * 返回是否真正造成伤害（盾牌挡下时为 false）。
     */
    hit(damage, fromX, opts) {
        if (this.isDying || !this.active) return false;
        opts = opts || {};

        if (this.def.shieldFront && !opts.bypassShield) {
            const fromFront = this.facing > 0 ? fromX >= this.x : fromX <= this.x;
            const fromAbove = opts.impactY != null && opts.impactY < this.y - 70;
            if (fromFront && !fromAbove) {
                this._blockHit();
                return false;
            }
        }

        return this.takeDamage(damage, fromX, opts);
    }

    takeDamage(damage, fromX, opts) {
        if (this.isDying || !this.active) return false;
        opts = opts || {};

        this.hp -= damage;
        if (this.hp <= 0) {
            this._die(opts);
            return true;
        }

        if (!opts.silent) {
            BW.SoundMgr.play(this.def.heavy ? 'enemy.hit.mech' : 'enemy.hit.flesh');
            if (this.def.heavy) {
                // 机械敌人：不吃击退、不进入受击位移，只把速度清掉做一次短暂顿挫
                this.body.setVelocityX(0);
            } else {
                this._setState('hurt', this.def.hurtMs || 250);
                const direction = this.x >= fromX ? 1 : -1;
                this.body.setVelocity(
                    direction * BW.CONFIG.enemy.knockbackX,
                    BW.CONFIG.enemy.knockbackY
                );
            }
        }

        this.setTintFill(0xffffff);
        this.scene.time.delayedCall(80, () => {
            if (this.active && !this.isDying) {
                this._applyBaseTint();
            }
        });
        return true;
    }

    // 正面被盾牌挡下：少量击退 + 提示音
    _blockHit() {
        this.setTintFill(0xffffff);
        this.scene.time.delayedCall(70, () => {
            if (this.active && !this.isDying) this._applyBaseTint();
        });
        this.body.setVelocityX(-this.facing * 40);
        BW.SoundMgr.play('shield.block');
        if (this.scene.showBlockPopup) {
            this.scene.showBlockPopup(this.x, this.y - 110);
        }
    }

    _die(opts) {
        this.isDying = true;
        this.state = 'death';
        this.setTintFill(0xffffff);
        if (this.anims) this.anims.stop();

        if (this.body) {
            this.body.enable = false;
        }
        this.setVelocity(0, 0);

        this.scene.onEnemyKilled(this, opts || {});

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
