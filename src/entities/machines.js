/*
 * 机械敌人（策划案 7.2 / Batch 4）
 *
 * 建筑机械的缩小化版本：体型约为杂兵的 1.5~2 倍、`heavy` 不吃击退、接触即死。
 * 全部继承 BW.Enemy 的通用状态机，差异只在各自的招式与移动方式：
 *   cementMixer  小型搅拌机  缓慢推进，滚筒抛水泥浆，落地留 2s 减速泥浆（精英三连发）
 *   roadRoller   压路机      沿地面高频往返冲撞，车身装甲减伤，顶部驾驶棚是唯一弱点
 *   cameraDrone  航拍无人机  悬停在玩家上方投砖（0.6s 阴影预警），坠机爆炸只伤敌人
 *   surveyDrone  测绘无人机  悬停后放红色激光扫描线横扫地面，扫描期间机身闪烁暴露
 *   craneBasket  塔吊吊篮    高空水平往返，经过玩家上方投钢筋；被打中会中断巡逻
 *
 * 空中机械不受重力，用 heightBand 配置巡逻高度（见 GameScene._createEnemy），
 * 扫描线与钢筋属于即死判定，统一走 scene.spawnEnemyHazard（和 Boss 招式共用一组）。
 */

// ---------- 地面机械 ----------

BW.CementMixer = class CementMixer extends BW.Enemy {
    constructor(scene, x, y, placement) {
        super(scene, x, y, 'cementMixer', placement);
        this._shotsLeft = 0;
        this._nextShotAt = 0;
    }

    _startAttack() {
        // 精英改成三连发（滚筒转速更快），数据里 eliteExtraShots 控制追加发数
        this._shotsLeft = this.elite ? 1 + (this.def.eliteExtraShots || 2) : 1;
        this._nextShotAt = 0;
        this._setState('attack', 1200);
        this.setTint(0xffd166);
        this.body.setVelocityX(0);
    }

    _updateAttack() {
        this.body.setVelocityX(0);

        if (this._shotsLeft > 0 && this.stateTime >= this._nextShotAt) {
            this._spit();
            this._shotsLeft--;
            this._nextShotAt = this.stateTime + (this.elite ? 220 : 0);
        }

        // 打完最后一发后留一段收招，再进冷却
        if (this._shotsLeft <= 0 && this.stateTime >= this._nextShotAt + 420) {
            this._applyBaseTint();
            this._setState('cooldown', this.def.attackCooldownMs);
        }
    }

    _spit() {
        this._faceTarget();
        const player = this.scene.player;
        if (!player || player.isDead) return;

        const p = this.scene.spawnEnemyProjectile(
            this.def.projectile.kind,
            this.x + this.facing * 96,
            this.y - 132,
            this
        );
        if (!p || !p.body) return;

        // 精英的三连发用不同仰角散开，避免三团泥浆叠在一条线上
        if (this.elite) {
            const spread = (this._shotsLeft - 1) * -70;
            p.body.setVelocityY(p.body.velocity.y + spread);
        }
        if (this.scene.cameras) this.scene.cameras.main.shake(70, 0.0015);
    }
};

BW.RoadRoller = class RoadRoller extends BW.Enemy {
    constructor(scene, x, y, placement) {
        super(scene, x, y, 'roadRoller', placement);
    }

    _startAttack() {
        this._applyBaseTint();
        this._setState('attack');
        this._move(this.facing * (this.def.chargeSpeed || 320));
    }

    // 高频往返：撞墙 / 到边 / 快到临边就掉头，不进入长硬直
    _updateAttack() {
        this._move(this.facing * (this.def.chargeSpeed || 320));

        const hitWall =
            (this.facing < 0 && (this.body.blocked.left || this.x <= this.patrolLeft)) ||
            (this.facing > 0 && (this.body.blocked.right || this.x >= this.patrolRight));
        const atLedge = this._atLedge();

        if (hitWall || atLedge) {
            this._turn();
            this._setState('cooldown', this.def.wallStunMs || 420);
        }
    }

    /*
     * 弱点：车身装甲减伤（armorFactor），顶部驾驶棚（cabFactor）吃满。
     * impactY 由子弹 / 近战传入；没给高度时按「打在车身」处理。
     */
    hit(damage, fromX, opts) {
        opts = opts || {};
        const cabY = this.y - this.body.height * (this.def.cabHeightRatio || 0.55);
        const onCab = opts.impactY != null && opts.impactY <= cabY;
        const factor = onCab
            ? (this.def.cabFactor || 1.5)
            : (this.def.armorFactor || 0.5);
        return super.hit(damage * factor, fromX, opts);
    }
};

// ---------- 空中机械 ----------

BW.CameraDrone = class CameraDrone extends BW.Enemy {
    constructor(scene, x, y, placement) {
        super(scene, x, y, 'cameraDrone', placement);
        this._phase = (x % 300) * 0.02;
    }

    _updateIdle(delta) {
        this._hover(delta, 1.6);

        if (this._canSeePlayer()) {
            this._faceTarget();
            this._setState('alert', this.def.alertMs);
            this.setTint(0xffb4b4);
        }
    }

    // 悬停：横向缓慢贴近玩家（限制在巡逻区间），纵向正弦浮动
    _hover(delta, rate) {
        const player = this.scene.player;
        const dt = Math.min(delta, 50) / 1000;
        const targetX = player && !player.isDead
            ? Phaser.Math.Clamp(player.x, this.patrolLeft, this.patrolRight)
            : this.x;

        const dx = targetX - this.x;
        const step = Math.sign(dx) * Math.min(Math.abs(dx), this.def.speed * dt * rate);
        this.x += step;
        this._face(dx >= 0 ? 1 : -1);

        const t = this.scene.time.now / 1000;
        this.y = this.baseY + Math.sin(t * 1.7 + this._phase) * 26;
    }

    _startAttack() {
        this._setState('attack', this.def.dropWarnMs + 260);
        this._applyBaseTint();
        this.setTint(0xffd166);

        const player = this.scene.player;
        if (!player || player.isDead) return;

        const targetX = this.x + Phaser.Math.Clamp(player.x - this.x, -70, 70);
        const groundY = this.scene.surfaceYAt(targetX, this.y + 40);
        if (groundY == null) return;

        // 0.6s 阴影预警，落点固定可预判
        this.scene.warnShadow(targetX, groundY, 64, this.def.dropWarnMs, () => {
            this.scene.spawnEnemyHazard({
                texture: 'enemy-brick',
                x: targetX,
                y: groundY - 520,
                scale: 1.4,
                bodyWidth: 30,
                bodyHeight: 24,
                lifeMs: 2200,
                motion: { type: 'fall', vy: 760, stopY: groundY - 14, landMs: 220 }
            });
        });
    }

    _updateAttack() {
        if (this.stateTime >= this.stateDuration) {
            this._applyBaseTint();
            this._setState('cooldown', this.def.attackCooldownMs);
        }
    }

    // 坠机爆炸：只伤敌人，不伤玩家（策划案 7.2 明确）
    _die(opts) {
        super._die(opts);
        this.scene.enemyExplosion(this.x, this.y - 20, this.def.crashRadius || 150, this.def.crashDamage || 3);
    }
};

BW.SurveyDrone = class SurveyDrone extends BW.Enemy {
    constructor(scene, x, y, placement) {
        super(scene, x, y, 'surveyDrone', placement);
        this._phase = (x % 260) * 0.02;
        this._scanTween = null;
    }

    _updateIdle(delta) {
        this._hover(delta, 1);

        if (this._canSeePlayer()) {
            this._faceTarget();
            this._setState('alert', this.def.alertMs);
            this.setTint(0xffb4b4);
        }
    }

    _hover(delta, rate) {
        const player = this.scene.player;
        const dt = Math.min(delta, 50) / 1000;
        const targetX = player && !player.isDead
            ? Phaser.Math.Clamp(player.x, this.patrolLeft, this.patrolRight)
            : this.x;

        const dx = targetX - this.x;
        this.x += Math.sign(dx) * Math.min(Math.abs(dx), this.def.speed * dt * rate);
        this._face(dx >= 0 ? 1 : -1);

        const t = this.scene.time.now / 1000;
        this.y = this.baseY + Math.sin(t * 1.3 + this._phase) * 18;
    }

    _startAttack() {
        const warn = this.def.scanWarnMs || 520;
        this._setState('attack', warn + 400);
        this.scene.time.delayedCall(warn, () => {
            if (!this.active || this.isDying || this.state !== 'attack') return;
            this._fireScan();
        });
    }

    _fireScan() {
        const player = this.scene.player;
        const dir = player && player.x >= this.x ? 1 : -1;
        // 激光贴着玩家脚下的那一层横扫：站着自己中，跳起来能过（与吊钩横扫同一套高度）。
        // 不能按无人机脚下的地形算 —— 它会悬在平台上方，扫出来的光束会飘在半空。
        const baseY = player && !player.isDead && player.body
            ? player.body.bottom
            : (this.scene.surfaceYAt(this.x, this.y + 40) || this.scene.level.groundY);
        const beamY = baseY - 70;

        // 扫描期间机身闪烁，暴露「趁现在输出」的窗口
        this.setTint(0xff3b30);
        this._scanTween = this.scene.tweens.add({
            targets: this,
            alpha: 0.35,
            duration: 110,
            yoyo: true,
            repeat: 5,
            onComplete: () => {
                this._scanTween = null;
                if (this.active && !this.isDying) {
                    this.alpha = 1;
                    this._applyBaseTint();
                }
            }
        });

        this.scene.spawnEnemyHazard({
            texture: 'hazard-scan',
            x: this.x,
            y: beamY,
            depth: 19,
            bodyWidth: 210,
            bodyHeight: 18,
            lifeMs: this.def.scanLifeMs || 1500,
            motion: { type: 'sweep', speed: this.def.scanSpeed || 420, dir }
        });
    }

    _updateAttack() {
        if (this.stateTime >= this.stateDuration) {
            this._setState('cooldown', this.def.attackCooldownMs);
        }
    }

    _die(opts) {
        if (this._scanTween) {
            this._scanTween.remove();
            this._scanTween = null;
        }
        super._die(opts);
    }
};

BW.CraneBasket = class CraneBasket extends BW.Enemy {
    constructor(scene, x, y, placement) {
        super(scene, x, y, 'craneBasket', placement);
        this._stunUntil = 0;
        this._nextDropAt = 0;
    }

    /*
     * 吊篮不进 alert/attack 状态机：它一直在轨道上往返，只有「经过玩家上方」
     * 这个条件成立时才投钢筋（策划案 7.2 的原意），被打中则中断巡逻 0.8s。
     */
    _updateIdle() {
        if (this.scene.time.now < this._stunUntil) {
            this.body.setVelocityX(0);
            return;
        }

        this._move(this.facing * this.def.speed);

        if (this.x <= this.patrolLeft) this._face(1);
        else if (this.x >= this.patrolRight) this._face(-1);

        this._tryDropRebar();
    }

    _tryDropRebar() {
        const now = this.scene.time.now;
        if (now < this._nextDropAt) return;

        const player = this.scene.player;
        if (!player || player.isDead) return;
        if (Math.abs(player.x - this.x) > 90) return;

        this._nextDropAt = now + this.def.attackCooldownMs;

        const targetX = player.x;
        const groundY = this.scene.surfaceYAt(targetX, this.y + 60);
        if (groundY == null) return;

        this.scene.warnShadow(targetX, groundY, 70, this.def.dropWarnMs, () => {
            if (!this.active || this.isDying) return;
            this.scene.spawnEnemyHazard({
                texture: 'hazard-rebar',
                x: targetX,
                y: groundY - 520,
                bodyWidth: 24,
                bodyHeight: 90,
                lifeMs: 2200,
                motion: { type: 'fall', vy: 800, stopY: groundY - 40, landMs: 260 }
            });
            this.scene.cameras.main.shake(120, 0.003);
        });
    }

    // 被打中会中断这一轮巡逻（策划案：跳起打吊篮挂钩可打断）
    takeDamage(damage, fromX, opts) {
        const result = super.takeDamage(damage, fromX, opts);
        if (this.active && !this.isDying) this._stunUntil = this.scene.time.now + 800;
        return result;
    }
};

BW.EnemyTypes.add('cementMixer', BW.CementMixer);
BW.EnemyTypes.add('roadRoller', BW.RoadRoller);
BW.EnemyTypes.add('cameraDrone', BW.CameraDrone);
BW.EnemyTypes.add('surveyDrone', BW.SurveyDrone);
BW.EnemyTypes.add('craneBasket', BW.CraneBasket);
