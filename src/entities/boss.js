/*
 * Boss：塔吊吊厕所（策划案 7.4）
 *
 * 复用 BW.Enemy 的实体骨架（贴图 / 物理体 / 进 enemyGroup / 被子弹命中），
 * 但状态机整段改写：Boss 不巡逻、不冲撞，只按阶段表按时释放招式。
 *
 * 阶段与招式全部来自 enemies.json 的 toiletKing.phases：
 *   { id, untilHp, attacks: [{ type, everyMs, ...参数 }] }
 * 招式实现在 BW.BossAttacks 注册表里，按 type 查表执行。
 *
 * 弱点：P1/P2 由场景里的「塔身基座」独立判定（命中 ×1.5），
 *       P3 落地后改为命中水箱区域（body 顶部 band）×1.5。
 */

// 招式类型 → [音效 key, 播放参数]，参数用于同音色的速率 / 音量变体
const BOSS_ATTACK_SFX = {
    hookSweep: ['boss.attack.hook', null],
    rebarRain: ['boss.attack.rain', null],
    paperRain: ['boss.attack.rain', { rate: 1.15, gain: 0.8 }],
    containerSlam: ['boss.attack.slam', null],
    pendulum: ['boss.attack.slam', { rate: 0.8, gain: 0.7 }],
    waterJet: ['boss.attack.water', null],
    groundWave: ['boss.attack.wave', null],
    charge: ['boss.attack.charge', null]
};

BW.ToiletKing = class ToiletKing extends BW.Enemy {
    constructor(scene, x, y, placement) {
        super(scene, x, y, 'toiletKing', placement);

        this.isBoss = true;
        this.body.setAllowGravity(false);
        this.body.setImmovable(true);
        this.setDepth(19);

        this.maxHp = this.def.hp;
        this.hp = this.maxHp;
        this.phaseIndex = 0;
        this.phase = this.def.phases[0];
        this.nextAt = {};
        this.engaged = false;
        this.actionUntil = 0;
        this.hoverY = this.def.hoverY != null ? this.def.hoverY : y;
        this.landY = this.def.landY != null ? this.def.landY : y;

        this.y = this.hoverY;
        this.body.updateFromGameObject();

        // 正式图 16 帧待机循环；程序化占位图没有动画时保持单帧
        if (this.scene.anims.exists('boss-toilet-idle')) {
            this.play('boss-toilet-idle');
        }
    }

    update(time, delta) {
        if (this.isDying || !this.active) return;

        if (!this.engaged) {
            if (this._playerInArena()) {
                this.engaged = true;
                this._schedulePhase(time, 900);
            } else {
                return;
            }
        }

        // 主角复活宽限：招式节拍整体顺延，避免复活瞬间被糊脸
        if (this.scene.enemyFreezeUntil > time) {
            (this.phase.attacks || []).forEach((atk) => {
                if (this.nextAt[atk.type] != null) this.nextAt[atk.type] += delta;
            });
            return;
        }

        this._checkPhase(time);
        this._runAttacks(time);
    }

    _playerInArena() {
        const player = this.scene.player;
        const arena = this.scene.bossArena;
        if (!player || !arena) return false;
        return player.x > arena.left + 140;
    }

    _checkPhase(time) {
        const phases = this.def.phases;
        while (this.phaseIndex < phases.length - 1 && this.hp <= phases[this.phaseIndex].untilHp) {
            this.phaseIndex += 1;
            this._enterPhase(time);
        }
    }

    _enterPhase(time) {
        this.phase = this.def.phases[this.phaseIndex];

        // 阶段切换：白闪 + 震屏 + 清空上一阶段残留的危险物
        this.setTintFill(0xffffff);
        this.scene.time.delayedCall(140, () => {
            if (this.active && !this.isDying) this.clearTint();
        });
        this.scene.cameras.main.shake(320, 0.008);
        this.scene.clearBossHazards();
        BW.SoundMgr.play('boss.phase');

        if (this.phase.id === 'P3') {
            this.y = this.landY;
            this.body.updateFromGameObject();
            this.scene.onBossLanded(this);
        }

        this._schedulePhase(time, 700);
    }

    // 每个阶段重新排一遍招式节拍，错开 0/300/600ms，避免同时糊脸
    _schedulePhase(time, leadMs) {
        this.nextAt = {};
        (this.phase.attacks || []).forEach((atk, i) => {
            this.nextAt[atk.type] = time + (leadMs || 0) + i * 300;
        });
    }

    _runAttacks(time) {
        (this.phase.attacks || []).forEach((atk) => {
            if (time < (this.nextAt[atk.type] || 0)) return;
            this.nextAt[atk.type] = time + atk.everyMs;
            const sfx = BOSS_ATTACK_SFX[atk.type];
            if (sfx) BW.SoundMgr.play(sfx[0], sfx[1]);
            const handler = BW.BossAttacks.get(atk.type);
            if (handler) handler(this.scene, this, atk);
        });
    }

    // Boss 不吃击退也不进 hurt 状态，命中只扣血 + 闪白
    hit(damage, fromX, opts) {
        if (this.isDying || !this.active) return false;
        return this.takeDamage(damage, fromX, opts);
    }

    takeDamage(damage, fromX, opts) {
        if (this.isDying || !this.active) return false;
        opts = opts || {};

        const weak = this._weakMultiplier(opts.impactY);
        const applied = damage * weak;
        this.hp = Math.max(0, this.hp - applied);
        BW.SoundMgr.play('boss.hit', { gain: weak > 1 ? 1 : 0.65 });

        this.setTintFill(weak > 1 ? 0xffe066 : 0xffffff);
        this.scene.time.delayedCall(60, () => {
            if (this.active && !this.isDying) this.clearTint();
        });
        if (this.scene.onBossDamaged) this.scene.onBossDamaged(this, applied, weak > 1);

        if (this.hp <= 0) this._die(opts);
        return true;
    }

    // 弱点倍率：P3 命中水箱区域（body 顶部 band）时 ×1.5；P1/P2 的基座由场景单独结算
    _weakMultiplier(impactY) {
        const weak = this.def.weak && this.def.weak[this.phase.id];
        if (!weak || weak.kind !== 'tank' || impactY == null) return 1;
        const top = this.body.top;
        const rel = (impactY - top) / Math.max(1, this.body.height);
        const from = weak.bandTop != null ? weak.bandTop : 0;
        const to = weak.bandBottom != null ? weak.bandBottom : 0.4;
        return rel >= from && rel <= to ? weak.multiplier : 1;
    }

    applySlow() {
        // 免疫减速
    }

    applyDot(damagePerSecond, durationMs) {
        // 腐蚀持续伤害减半
        super.applyDot(damagePerSecond * (this.def.dotFactor || 1), durationMs);
    }

    _die(opts) {
        if (this.isDying) return;
        this.isDying = true;
        this.state = 'death';
        if (this.body) this.body.enable = false;
        this.setVelocity(0, 0);
        this.anims.stop();
        this.scene.onBossKilled(this, opts || {});
    }
};

BW.EnemyTypes.add('toiletKing', BW.ToiletKing);
