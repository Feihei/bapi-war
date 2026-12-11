/*
 * 相机管理（策划案 6.1 / 10.6）
 *
 * 三套模式，由关卡数据 level.camera 决定切换点：
 *   horizontal  横向 lerp 跟随、y 锁死（工地 / 结构层）
 *   climb       纵向 lerp 跟随、x 在进入时定住（施工电梯攀爬段）
 *               fromX 必须 ≤ 关内电梯乘客区间左缘（elev.x - 宽/2 - 玩家半宽）：
 *               主角贴着电梯侧壁就被算作乘客抬起，fromX 太靠右会让相机停在
 *               horizontal 模式锁死 scrollY，主角被抬出画面顶部（试玩 bug）
 *               纵向默认只向上推进；主角脚底掉出画面下缘时按
 *               camera.climbViewBottomPadPx 向下回拉保可见（井口跳回井底 /
 *               失手下坠不再整段演出在画面外）
 *   boss        x 与 y 都锁死，切入时 0.4s 补间过渡（顶层 Boss 场）
 *   lockWave    锁屏 wave：横向段内锁到指定 scrollX，清完刷兵组后放行
 *               （数据来源 level.spawnGroups[].lockScreen，Metal Slug 式 scroll-and-stop）
 *               段尾清场检查复用同一机制：敌兵没清完到达段边界时锁住不放行，
 *               清完自动解锁转场（见 GameScene._checkSectionBoundary）
 *
 * 设计要点：
 * - 横向段「只向右推进不回头」，攀爬段「只向上推进不回头」由各自的钳制实现；
 *   攀爬段例外：主角掉出画面下缘时回拉保可见（见 _followY 下缘保底）。
 * - 模式切换只在跨越区间时发生一次；重生走 snapTo，不播补间。
 */
BW.CameraMgr = {
    scene: null,
    worldWidth: BW.CONFIG.worldWidth,
    worldHeight: BW.CONFIG.worldHeight,
    locked: false,
    lockWaveX: null,
    mode: 'horizontal',
    zones: null,
    frozenX: null,
    trans: null,

    setup(scene, worldWidth, worldHeight) {
        this.scene = scene;
        this.worldWidth = worldWidth;
        this.worldHeight = worldHeight;
        this.locked = false;
        this.lockWaveX = null;
        this.trans = null;
        this.frozenX = null;
        this.zones = (scene.level && scene.level.camera) || {};

        const cam = scene.cameras.main;
        cam.setBounds(0, 0, worldWidth, worldHeight);
        cam.scrollX = 0;
        this.mode = this._modeFor(scene.player ? scene.player.x : 0);
        cam.scrollY = this._restY(this.mode);
    },

    // 场景转场期间锁住镜头，让主角自己走出/走进画面
    lock() {
        this.locked = true;
    },

    unlock() {
        this.locked = false;
    },

    // 锁屏 wave：横向段内把镜头锁到指定 scrollX（只向前不回拉），
    // 刷兵组清空后 unlockWave 放行；锁屏不涉及 y（沿用横向段 restY）
    lockWave(scrollX) {
        const maxScroll = Math.max(0, this.worldWidth - this.scene.cameras.main.width);
        this.lockWaveX = Phaser.Math.Clamp(scrollX, 0, maxScroll);
    },

    unlockWave() {
        this.lockWaveX = null;
    },

    _modeFor(x) {
        const z = this.zones || {};
        if (z.boss && x >= z.boss.fromX) return 'boss';
        if (z.climb && x >= z.climb.fromX) return 'climb';
        return 'horizontal';
    },

    // 该模式下的固定 y（横向段贴底、Boss 场看顶层），攀爬段返回 null 表示跟随
    _restY(mode) {
        const z = this.zones || {};
        if (mode === 'boss' && z.boss) return z.boss.y;
        if (mode === 'horizontal' && z.horizontalY != null) return z.horizontalY;
        return 0;
    },

    _maxScrollY(cam) {
        return Math.max(0, this.worldHeight - cam.height);
    },

    update(player, delta) {
        const cam = this.scene.cameras.main;
        const mode = this._modeFor(player.x);

        if (mode !== this.mode) {
            this.mode = mode;
            this._enterMode(cam);
        }

        // 切入 Boss 场的补间优先独占镜头
        if (this.trans) {
            this._stepTransition(cam);
            return;
        }

        if (mode === 'climb') {
            this._followY(player, delta, cam);
            return;
        }

        // boss 场 x/y 都锁死，不跟随
        if (mode === 'boss') return;

        if (this.locked) return;

        const cfg = BW.CONFIG.camera;
        const maxScroll = Math.max(0, this.worldWidth - cam.width);

        // 锁屏 wave：镜头只向 lockX 靠拢（max 防意外回拉，如调试传送/重生越位），
        // 到位后停住不再跟随，玩家由 game 的视野钳制拦在画面内
        if (this.lockWaveX != null) {
            const lockTarget = Math.max(this.lockWaveX, cam.scrollX);
            const t = 1 - Math.pow(1 - cfg.lerp, delta / 16.6667);
            cam.scrollX = Phaser.Math.Linear(cam.scrollX, lockTarget, t);
            cam.scrollY = this._restY('horizontal');
            return;
        }

        // 目标点让角色停在屏幕 anchorX 处（略偏左，一走进左半屏就开始滚）；
        // 下限取当前 scrollX，保证镜头只向右推进不回头。
        // 注意不能用“玩家越过死区才更新”的写法：那样每帧要么不动、要么一次补 18px，
        // 背景会呈现 4~5 帧一顿的跳步。
        const anchor = cam.width * cfg.anchorX;
        const target = Phaser.Math.Clamp(player.x - anchor, cam.scrollX, maxScroll);
        // 帧率无关的 lerp
        const t = 1 - Math.pow(1 - cfg.lerp, delta / 16.6667);
        cam.scrollX = Phaser.Math.Linear(cam.scrollX, target, t);
        cam.scrollY = this._restY('horizontal');
    },

    // 攀爬段：x 定住，y 以玩家为锚点向上跟（锚点 0.75 让玩家偏下、看得见上方）
    _followY(player, delta, cam) {
        // 死亡/受击→复活序列期间镜头保持静止：此时本体仍停在死亡位置（比
        // 复活点高），只向上推进会把镜头拉回死亡高度，抵消复活时的 snapTo 对齐，
        // 让便便空降登场演出和复活可见性再次漂出画面（电梯攀爬段死亡循环成因之一）
        if (player.isDead || player.isHurt) return;
        const cfg = BW.CONFIG.camera;
        const climb = (this.zones && this.zones.climb) || {};
        const anchor = climb.anchorY != null ? climb.anchorY : 0.75;
        const maxScrollY = this._maxScrollY(cam);

        const target = Phaser.Math.Clamp(
            player.y - cam.height * anchor,
            0,
            maxScrollY
        );
        // 只向上推进：与横向段一致，避免上下抖动
        let targetY = Math.min(target, cam.scrollY);

        // 下缘保底：主角脚底掉出画面下缘（井口跳回井底取电梯 / 失手下坠 /
        // 复活点在镜头下方）时向下回拉，保证角色始终可见；角色在画面内时
        // 该值更小不生效，不影响只向上推进的骑乘镜头
        const minVisibleY = Phaser.Math.Clamp(
            player.y + cfg.climbViewBottomPadPx - cam.height,
            0,
            maxScrollY
        );
        if (minVisibleY > targetY) targetY = minVisibleY;

        const t = 1 - Math.pow(1 - cfg.lerp, delta / 16.6667);
        cam.scrollY = Phaser.Math.Linear(cam.scrollY, targetY, t);

        if (this.frozenX == null) this.frozenX = cam.scrollX;
        cam.scrollX = Phaser.Math.Clamp(this.frozenX, 0, Math.max(0, this.worldWidth - cam.width));
    },

    _enterMode(cam) {
        const z = this.zones || {};
        this.trans = null;

        if (this.mode === 'climb') {
            // 进入攀爬段时把 x 定在当前值，避免横向段末尾的跟随位移把人甩出画面
            this.frozenX = cam.scrollX;
            return;
        }

        if (this.mode === 'boss' && z.boss) {
            this.trans = {
                t0: this.scene.time.now,
                dur: z.boss.tweenMs || 400,
                fromX: cam.scrollX,
                fromY: cam.scrollY,
                toX: z.boss.lockX != null ? z.boss.lockX : cam.scrollX,
                toY: z.boss.y
            };
            return;
        }

        this.frozenX = null;
    },

    _stepTransition(cam) {
        const tr = this.trans;
        const k = Phaser.Math.Clamp((this.scene.time.now - tr.t0) / tr.dur, 0, 1);
        // easeInOutQuad
        const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        cam.scrollX = Phaser.Math.Linear(tr.fromX, tr.toX, e);
        cam.scrollY = Phaser.Math.Linear(tr.fromY, tr.toY, e);

        if (k >= 1) {
            this.frozenX = tr.toX;
            this.trans = null;
        }
    },

    // 转场时直接跳到新位置（黑场期间执行，玩家看不到跳变）
    jumpTo(scrollX) {
        const cam = this.scene.cameras.main;
        const maxScroll = Math.max(0, this.worldWidth - cam.width);
        cam.scrollX = Phaser.Math.Clamp(scrollX, 0, maxScroll);
        cam.scrollY = this._restY('horizontal');
        this.frozenX = null;
    },

    // 重生时把镜头对齐到角色附近，不播补间。
    // 可传复活点 (x, y)：死亡时本体仍停在倒地位置，对齐必须按复活点算，
    // 否则攀爬段死亡后镜头停在高处，复活点在画面下方整段演出看不见
    snapTo(player, x, y) {
        const px = x != null ? x : player.x;
        const py = y != null ? y : player.y;
        const cam = this.scene.cameras.main;
        const maxScroll = Math.max(0, this.worldWidth - cam.width);
        this.mode = this._modeFor(px);
        this.trans = null;

        cam.scrollX = Phaser.Math.Clamp(px - cam.width * 0.35, 0, maxScroll);
        if (this.mode === 'boss') {
            const boss = (this.zones && this.zones.boss) || {};
            this.frozenX = boss.lockX != null ? boss.lockX : cam.scrollX;
            cam.scrollX = Phaser.Math.Clamp(this.frozenX, 0, maxScroll);
            cam.scrollY = this._restY('boss');
        } else if (this.mode === 'climb') {
            const climb = (this.zones && this.zones.climb) || {};
            const anchor = climb.anchorY != null ? climb.anchorY : 0.75;
            this.frozenX = cam.scrollX;
            cam.scrollY = Phaser.Math.Clamp(
                py - cam.height * anchor,
                0,
                this._maxScrollY(cam)
            );
        } else {
            this.frozenX = null;
            cam.scrollY = this._restY(this.mode);
        }
    }
};
