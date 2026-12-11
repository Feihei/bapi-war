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
 *   bodyOffsetY  碰撞体相对帧底再上移的像素（无人机这类主体居中的贴图用）
 *   variant      { hat, prop, outfit }   工人变体的外观差异，同骨架换挂件
 *   tuning       { name: {...} }         调校变体集：placement.tuning 引用名，浅合并覆盖
 *                                        基础参数（projectile 等嵌套对象整体替换）；
 *                                        「教学版首现 → 标准版复现」难度曲线用
 *   projectile   { kind, ... }           投掷型敌人的弹道配置，kind 查 BW.Projectiles
 *   retired      布尔，保留类与美术但不参与刷兵（鸽子已退出名册）
 */
BW.Enemy = class Enemy extends Phaser.Physics.Arcade.Sprite {
    constructor(scene, x, y, typeKey, placement) {
        // 调校变体：placement.tuning 指向该条目 tuning.<name> 时浅合并出实例级参数，
        // 缺省用基础参数；数值只进 src/data/enemies.json，代码不写魔法数
        const base = BW.DATA.enemies[typeKey];
        const tuningPatch = (placement && placement.tuning && base.tuning)
            ? base.tuning[placement.tuning]
            : null;
        const def = tuningPatch ? Object.assign({}, base, tuningPatch) : base;
        super(scene, x, y, def.textureKey, 0);

        this.typeKey = typeKey;
        this.def = def;
        this.elite = !!(placement && placement.elite);
        this.hp = this.elite ? def.hp * BW.CONFIG.enemy.eliteHpMultiplier : def.hp;
        this.maxHp = this.hp;
        this.isDying = false;

        // Mid-boss 撤退（Allen O'Neil 式，docs/research/2026-12-09 借鉴点 6）：
        // placement.retreat = { atHpPct, spawnTaunt, taunt, skipGapPx, skipHeightPx, despawnX }
        // 残血或玩家绕后/登高脱离时败退离场，宁可跑也不许被打死，给 Boss 战留悬念
        this.retreatCfg = (placement && placement.retreat) || null;
        this.retreatState = false;

        this.state = 'idle';
        this.stateTime = 0;
        this.stateDuration = 0;

        // 入场宽限（防贴脸偷袭）：>0 且未到期时不移动/不索敌/接触不伤人，见 beginEntry
        this.enteringUntil = 0;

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

        // 精英光环：独立贴图挂在身后；随本体位置/透明度同步，死亡时一起淡出
        this.aura = null;
        if (this.elite && scene.textures.exists('elite-aura')) {
            this.aura = scene.add.image(x, y, 'elite-aura')
                .setOrigin(0.5, 0.5)
                .setDepth(17)
                .setAlpha(0.45);
        }

        const frameWidth = this.frame.width;
        const frameHeight = this.frame.height;
        this.body.setSize(def.bodyWidth, def.bodyHeight);
        // bodyOffsetY：贴图主体不在帧底时上移碰撞体（空中无人机在 192 帧里是居中的）
        this.body.setOffset(
            (frameWidth - def.bodyWidth) / 2,
            frameHeight - def.bodyHeight - (def.bodyOffsetY || 0)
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
        this._syncAura();
        if (this.isDying) return;

        // 入场（防偷袭）：演出/宽限期间不索敌、接触不伤人；
        // edge/door 模式在 delay 结束后走向目标点（跑入登场）
        if (this.enteringUntil) {
            this._updateStatus(time);
            const started = time >= this.entryStartAt;
            if ((this.entryMode === 'edge' || this.entryMode === 'door') && started) {
                const cfg = BW.CONFIG.enemy;
                const dir = this.entryWalkTo >= this.x ? 1 : -1;
                const arrived = dir > 0
                    ? this.x >= this.entryWalkTo - cfg.edgeArriveSlackPx
                    : this.x <= this.entryWalkTo + cfg.edgeArriveSlackPx;
                const blocked = dir > 0 ? this.body.blocked.right : this.body.blocked.left;
                if (arrived || blocked || time >= this.enteringUntil) {
                    this._finishEntry();
                    return;
                }
                this._face(dir);
                this._move(dir * this.def.speed);
                return;
            }
            this.body.setVelocityX(0);
            if (time >= this.enteringUntil) {
                this._finishEntry();
            }
            return;
        }

        // 主角复活宽限：短暂停火停走，给玩家喘息窗口
        if (this.scene.enemyFreezeUntil > time) {
            this._updateStatus(time);
            this.body.setVelocityX(0);
            return;
        }

        // Mid-boss 弃战判定：玩家绕后太远或登高（上电梯）脱离，放弃追击改为撤退
        if (this.retreatCfg && !this.retreatState) {
            const p = this.scene.player;
            if (p && p.active) {
                const dx = p.x - this.x;
                const dy = p.y - this.y;
                if (dx > this.retreatCfg.skipGapPx || dy < -this.retreatCfg.skipHeightPx) {
                    this._startRetreat();
                }
            }
        }
        // 撤退中：只顾狂奔，不再索敌/攻击，免疫伤害（takeDamage/_onPlayerTouchEnemy 放行）
        if (this.retreatState) {
            this._updateRetreat();
            return;
        }

        this.stateTime += delta;
        this._updateStatus(time);

        switch (this.state) {
            case 'idle':
                this._updateIdle(delta);
                break;

            case 'alert':
                this._faceTarget();
                // 段尾清场锁屏：残敌朝玩家追进画面（平时 alert 是原地警戒硬直）；
                // 撞到障碍先跳，跳不了再停下等下一个循环
                if (this.scene.boundaryHold) {
                    this._move(this.facing * this.def.speed);
                    if ((this.body.blocked.left || this.body.blocked.right) && !this._tryHop()) {
                        this.body.setVelocityX(0);
                    }
                } else {
                    this.body.setVelocityX(0);
                }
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

    // 精英光环跟随：圆环套在身体中段，死亡淡出时跟着一起透明
    _syncAura() {
        if (!this.aura) return;
        const h = this.displayHeight || 0;
        const size = Math.max(this.displayWidth || 0, h);
        this.aura.setPosition(this.x, this.y - h * 0.48);
        this.aura.setScale(Math.max(0.6, size / 256 * 1.12));
        this.aura.setAlpha(this.alpha * 0.45);
        this.aura.setVisible(this.visible && this.active);
    }

    preDestroy() {
        if (this.aura) {
            this.aura.destroy();
            this.aura = null;
        }
        super.preDestroy();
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

    isEntering(time) {
        return this.enteringUntil > 0 && time < this.enteringUntil;
    }

    /*
     * 入场（触发器刷兵防偷袭，Metal Slug 式登场）：
     * mode:
     *   fade  默认：原地淡入 + 停摆宽限
     *   edge  屏幕边缘跑入/飞入：从出生点走向 entryWalkTo，期间不索敌不伤人，
     *         被障碍顶住也提前结束入场交给 AI 处理
     *   climb 平台边缘扒边爬上 / 井盖升出：位移由场景 tween 驱动，update 停摆
     *   door  从门内走出：delayMs 等开门动画，然后同 edge 走向 walkTo
     * 期间接触主角不结算伤害（GameScene._onPlayerTouchEnemy 豁免）；子弹仍可命中。
     * opts.alpha：登场首帧透明度（climb 直接可见传 1；井盖升出前由场景控制传 0）。
     * opts.skipFade：完全交给场景控制透明度（井盖升出的 alpha 随升出 tween 变化）。
     * opts.showAlert：贴脸/身后兜底刷出时额外弹 "!" 提示。
     */
    beginEntry(time, opts) {
        opts = opts || {};
        const cfg = BW.CONFIG.enemy;
        this.entryMode = opts.mode || 'fade';
        this.entryWalkTo = opts.walkTo != null ? opts.walkTo : this.x;
        this.entryStartAt = time + (opts.delayMs || 0);
        this.enteringUntil = time + (opts.ms != null ? opts.ms : cfg.spawnEntryMs);
        this._face(opts.face != null ? opts.face : (this.entryWalkTo >= this.x ? 1 : -1));

        if (this.entryMode === 'edge' || this.entryMode === 'door') {
            // 跑入登场全程可见，不做透明淡入
            this.setAlpha(opts.alpha != null ? opts.alpha : 1);
            this._syncAnim();
        } else if (opts.skipFade) {
            // 场景自管透明度（井盖升出：alpha 随升出 tween 从 0 到 1）
            if (opts.alpha != null) this.setAlpha(opts.alpha);
        } else {
            this.setAlpha(opts.alpha != null ? opts.alpha : 0.12);
            this.scene.tweens.add({
                targets: this,
                alpha: 1,
                duration: 280,
                ease: 'Quad.easeOut'
            });
        }

        if (opts.showAlert) {
            BW.SoundMgr.play('enemy.telegraph');
            if (this.scene.showSpawnAlert) {
                this.scene.showSpawnAlert(this.x, this.y - (this.displayHeight || 120) - 26);
            }
        }
    }

    /*
     * 入场结束：统一收口。恢复重力、恢复 AI；
     * 背后偷袭（edgeLeft）冲到主角身后的，巡逻范围对齐到到达点保持原宽度。
     */
    // ---------- Mid-boss 撤退（Allen O'Neil 式败退，借鉴点 6） ----------

    _startRetreat() {
        if (this.retreatState) return;
        this.retreatState = true;
        this.state = 'retreat';
        this.stateTime = 0;
        this.body.setVelocityX(0);
        if (this.retreatCfg.taunt) {
            this.scene._showTaunt(this.x, this.y - 210, this.retreatCfg.taunt);
        }
    }

    // 朝逃跑方向狂奔：越过 despawnX 带尘土消失，不计分不掉落（组随 !active 放行）
    _updateRetreat() {
        const dir = this.retreatCfg.dir || 1;
        this._face(dir);
        this._move(dir * this.def.chargeSpeed);
        if (this.x >= this.retreatCfg.despawnX) {
            this.scene._showBurst(this.x, this.y - 60, 42, 0xbfc7d1);
            this.isDying = true;
            this.destroy();
        }
    }

    _finishEntry() {
        if (!this.enteringUntil && !this.entryMode) return;
        this.enteringUntil = 0;
        this.entryMode = null;
        this.entryStartAt = 0;
        this.body.setVelocityX(0);
        if (!this.def.flying && this.body) this.body.setAllowGravity(true);

        // Mid-boss 登场叫嚣（Allen O'Neil 式）
        if (this.retreatCfg && this.retreatCfg.spawnTaunt && !this.spawnTauntShown) {
            this.spawnTauntShown = true;
            this.scene._showTaunt(this.x, this.y - 190, this.retreatCfg.spawnTaunt);
        }

        if (this.entryRebasePatrol) {
            const half = (this.patrolRight - this.patrolLeft) / 2;
            this.patrolLeft = this.x - half;
            this.patrolRight = this.x + half;
            this.entryRebasePatrol = false;
        }
        this._setState('idle');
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

        const dy = player.y - this.y;
        // 段尾清场锁屏：残敌被甩在画面外左侧时玩家够不到（镜头不回头、
        // 玩家被左缘錧住），放开横向索敌让残敌自己追进画面，
        // 保证「敌兵没清完不放行」能完成闭环——敌人是看得见地追上来
        if (this.scene.boundaryHold) {
            return Math.abs(dy) <= (this.def.detectRangeY || BW.CONFIG.enemy.detectRangeY);
        }

        const dx = player.x - this.x;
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
        if (this.retreatState) return false;
        opts = opts || {};

        this.hp -= damage;
        // 残血撤退优先于死亡：Mid-boss 永远不败死于原地（给 Boss 战留悬念）
        if (this.retreatCfg && !this.retreatState && this.hp <= this.maxHp * this.retreatCfg.atHpPct) {
            this.hp = Math.max(1, this.hp);
            this._startRetreat();
            return false;
        }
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
        // 入场 tween（爬升 / 井盖升出）随死亡终止；注意先杀再建，不能误杀下面的尸体淡出 tween
        this.scene.tweens.killTweensOf(this);
        this.setAlpha(1);
        if (this.anims) this.anims.stop();

        if (this.body) {
            this.body.enable = false;
        }
        this.setVelocity(0, 0);

        this.scene.onEnemyKilled(this, opts || {});

        /*
         * 工人六变体共用一套骨架，死亡播两段式演出（见 preload.js / config.js）：
         * 「站立 → 捂腹 → 蜷缩 → 被裹成便便」上篇播完停在便便帧，停留片刻接
         * 「便便摊塌溶解」下篇，播完淡出销毁；与胖子从便便钻出的登场互为呼应。
         * 总时长由各动画实际帧数推导（统一用 animation.deathFps），换表不用改这里。
         * 倒地表是独立贴图，_syncAnim 不再插手（isDying 时 update 已停），Phaser 换帧会自动切贴图。
         * 其它敌人（机械 / 飞行 / 壮汉）沿用原来的白闪 + 上浮旋转淡出。
         */
        const key = this.def.textureKey;
        if (key && key.indexOf('enemy-worker-') === 0 && this.scene.anims.exists('worker-death')) {
            this.setTintFill(0xffffff);
            this.anims.play('worker-death', true);
            this.scene.time.delayedCall(BW.CONFIG.enemy.workerDeathFlashMs, () => {
                if (!this.active) return;
                this.clearTint();
            });
            const animFps = BW.CONFIG.animation.deathFps;
            const animMs = (anim) => (anim ? anim.frames.length * (1000 / animFps) : 0);
            const wrapMs = animMs(this.scene.anims.get('worker-death'));
            const dissolveAnim = this.scene.anims.exists('worker-poop-dissolve')
                ? this.scene.anims.get('worker-poop-dissolve') : null;
            const dissolveMs = animMs(dissolveAnim);
            const poopAt = wrapMs + BW.CONFIG.enemy.workerDeathHoldMs;
            if (dissolveAnim) {
                this.scene.time.delayedCall(poopAt, () => {
                    if (!this.active) return;
                    this.anims.play('worker-poop-dissolve', true);
                });
            }
            this.scene.time.delayedCall(poopAt + dissolveMs, () => {
                if (!this.active) return;
                this.scene.tweens.add({
                    targets: this,
                    alpha: 0,
                    duration: BW.CONFIG.enemy.workerDeathFadeMs,
                    ease: 'Quad.easeIn',
                    onComplete: () => this.destroy()
                });
            });
            return;
        }

        this.setTintFill(0xffffff);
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
