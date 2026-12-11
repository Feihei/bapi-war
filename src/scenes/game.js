/*
 * Game：关卡主场景（M3 完整战斗循环）
 * 地形碰撞、主角移动/跳跃/四向射击、相机推进、检查点、
 * X 触发器刷兵、6 种杂兵与精英兵、木箱/特殊宝箱、掉落物、
 * 特殊便便范围效果、自动近战、洁厕灵与腐蚀液池、限时增益、HUD。
 */
BW.GameScene = class GameScene extends Phaser.Scene {
    constructor() {
        super('GameScene');
    }

    create() {
        const level = BW.DATA.level1;
        this.level = level;
        this.oneWayIgnoreUntil = 0;
        this.lastCheckpoint = level.checkpoints[0];
        this.isEnding = false;
        this.pendingRespawn = false;
        this.transition = null;
        // 敌人停火截止时间（原地复活宽限）
        this.enemyFreezeUntil = 0;
        // 段尾清场锁屏进行中：期间残敌放开索敌距离追进画面（见 Enemy._canSeePlayer）
        this.boundaryHold = false;

        // 掉落 / 破坏记录：木箱与宝箱不复活（Boss 入口补给除外）
        this.eliteDropped = new Set();
        this.destroyedCrates = new Set();
        this.destroyedChests = new Set();
        this.pools = [];
        this.bossHintShown = false;
        this.bossDefeated = false;

        this.registry.set('lives', BW.CONFIG.player.maxLives);
        this.registry.set('score', 0);
        this.registry.set('cleanerAmmo', BW.CONFIG.cleaner.initial);
        this.registry.set('weaponId', 'normal');
        this.registry.set('weaponAmmo', -1);
        this.registry.set('sodaRemain', 0);
        this.registry.set('laxRemain', 0);

        this.physics.world.setBounds(0, 0, level.worldWidth, level.worldHeight);

        // 坠落判定线：世界抬高到 1600 后不能再用世界底边
        this.fallDeathY = level.fallDeathY || BW.CONFIG.fallDeathY;
        // 机关 actor（施工电梯 / 塔吊吊钩）由场景逐帧驱动
        this.mechanismActors = [];

        this.inputMgr = new BW.InputMgr(this);
        // 程序化特效：发射器与贴图资源绑定到本场景
        BW.Effects.attach(this);

        this._createBackdrop();
        this._createPlatforms();
        this._createCheckpointMarkers();

        this.bullets = this.physics.add.group({
            classType: BW.Bullet,
            maxSize: BW.CONFIG.bullet.maxAlive,
            runChildUpdate: true
        });

        this.enemyGroup = this.physics.add.group({ runChildUpdate: true });
        this.enemyBulletGroup = this.physics.add.group({
            classType: BW.MopProjectile,
            maxSize: BW.CONFIG.enemy.mopMaxAlive,
            // 水泥浆要在自己的 update 里做落地判定
            runChildUpdate: true
        });
        this.boomerangGroup = this.physics.add.group({
            classType: BW.Boomerang,
            maxSize: 4,
            runChildUpdate: true
        });
        this.bottleGroup = this.physics.add.group({
            classType: BW.CleanerBottle,
            maxSize: BW.CONFIG.cleaner.maxBottles,
            runChildUpdate: true
        });
        this.pickupGroup = this.physics.add.group({
            classType: BW.Pickup,
            maxSize: 12
        });
        this.crateGroup = this.physics.add.staticGroup();
        // 施工电梯：静态体平台，逐帧刷新 body 位置（见 Mechanisms.elevator）
        this.movingGroup = this.physics.add.staticGroup();
        // 危险物：吊钩 / 扫描线 / 钢筋 / 水波统一放这里，碰到即死
        this.hazardGroup = this.physics.add.group({ allowGravity: false, immovable: true });
        // Boss 招式生成的临时危险物（钢筋 / 集装箱 / 水柱 / 水波），逐帧跑自己的 motion
        this.bossHazardGroup = this.physics.add.group({
            allowGravity: false,
            immovable: true,
            runChildUpdate: true
        });
        // 塔身基座：Boss 的弱点靶子，只吃子弹，不参与接触判定
        this.bossBaseGroup = this.physics.add.staticGroup();
        // 水泥泥浆：只减速不致死，踩上去挪不动
        this.puddleGroup = this.physics.add.staticGroup();
        // 水泥浆本体单独一池：它要靠地形碰撞判落地，不能和穿地形的拖把/砖块共用
        this.cementGroup = this.physics.add.group({
            classType: BW.CementBlob,
            maxSize: 10,
            runChildUpdate: true
        });

        this.player = new BW.Player(
            this,
            level.spawnX + 80,
            level.groundY,
            this.bullets
        );
        // 最近一次站稳的落脚点：死亡后在此原地复活
        this.safeRespawn = { x: this.player.x, y: this.player.y };

        // 登场演出固定物（井盖 / 门）登记表，由 mechanisms 的 manhole/door kind 填充
        this.spawnPropMap = {};
        this._bakeSpawnProps();
        this._initSpawnGroups();
        this._createLevelPickups();
        this._createCrates();
        this._createBoss();
        this._setupCollisions();
        BW.CameraMgr.setup(this, level.worldWidth, level.worldHeight);
        BW.CameraMgr.snapTo(this.player);
        // 物理 postUpdate 之后再钳制玩家，避免贴边抖动
        this.events.on(Phaser.Scenes.Events.POST_UPDATE, this._clampPlayerToView, this);

        this._setupDebugToggle();
        this.scene.launch('HudScene');

        BW.Music.attach(this);
        this._syncBgm();

        this.cameras.main.fadeIn(260, 0, 0, 0);

        // 开场登场演出：便便空降 → 砸地 → 钻出；站定后交还操作并给登场无敌
        const spawnX = this.player.x;
        const spawnY = this.player.y;
        BW.Entrance.play(this, spawnX, spawnY, () => {
            this.player.respawn(spawnX, spawnY, this.time.now);
        });

        this.events.once('shutdown', () => {
            BW.CameraMgr.unlock();
            BW.Backdrop.teardown();
            BW.Effects.detach();
            BW.Music.onSceneShutdown();
            this.scene.stop('HudScene');
        });
    }

    update(time, delta) {
        if (this.isEnding) return;

        if (this.transition) {
            // 转场期间由场景接管输入，只让主角持续向右走
            this.player.update(this.transition.intent, delta, time);
            this._advanceTransition(time);
        } else {
            this.inputMgr.update();
            this.player.update(this.inputMgr.intent, delta, time);
            this._checkSectionBoundary();
        }

        // 机关先走：电梯会把玩家一起抬起来，相机随后再跟
        this._tickMechanisms(time, delta);
        BW.CameraMgr.update(this.player, delta);

        this._updateBackdropByPlayer();
        this._syncBgm();
        this._updateCheckpoint();
        this._cleanupFallenEnemies();
        this._expirePuddles(time);
        this._updateSpawnGroups();
        this._updateBossHint();
        this._trackSafeRespawn();
    }

    // 记录最近一次站稳的落脚点，死亡后原地复活用（避免复活在半空或坑里）
    _trackSafeRespawn() {
        const p = this.player;
        if (p.isDead || p.isHurt) return;
        if (!(p.body.blocked.down || p.body.touching.down)) return;
        // 电梯载人期间（重力被机关关闭）不记录：平台是会移动的落脚点，
        // 死后电梯坠回井底，残留半空记录会让复活扫描扑空、兜底跳到远处检查点
        if (!p.body.allowGravity) return;
        this.safeRespawn.x = p.x;
        this.safeRespawn.y = p.y;
    }

    // 校验复活点：贴边处记录的落脚点可能已悬空，向后方回退找一块可站立的地面
    _resolveRespawnPoint() {
        const feet = this.safeRespawn.y;
        let x = this.safeRespawn.x;
        const probe = BW.CONFIG.player.respawnEdgeProbePx;
        for (let i = 0; i < 24; i++) {
            const hits = this.physics.overlapRect(x - 6, feet + 2, 12, 36, false, true);
            if (hits && hits.some((b) => Math.abs(b.top - feet) <= 12)) {
                // 井口贴边保护：复活点右侧 probe 内没有同高可站立面时，说明贴着
                // 井口/深坑边缘，复活后向爬塔方向走一步就会坠井（电梯攀爬段
                // 死亡循环成因），向左回退找有余量的点；右侧是井底电梯台面
                // （同高）时不回退——平台会接住乘客并载客
                const ahead = this.physics.overlapRect(x + probe - 6, feet + 2, 12, 36, false, true);
                if (ahead && ahead.some((b) => Math.abs(b.top - feet) <= 12)) {
                    return { x, y: feet };
                }
            }
            x -= 12;
        }
        // 兜底：回最近检查点
        return {
            x: this.lastCheckpoint.x + 60,
            y: this.lastCheckpoint.y != null ? this.lastCheckpoint.y : this.level.groundY
        };
    }

    // 掉进临边缺口的敌人直接移除，否则刷兵组永远清不掉，关卡会卡住
    _cleanupFallenEnemies() {
        this.enemyGroup.getChildren().forEach((enemy) => {
            if (!enemy.active || enemy.isDying) return;
            if (enemy.y <= this.fallDeathY) return;
            enemy.isDying = true;
            if (enemy.body) enemy.body.enable = false;
            enemy.destroy();
        });
    }

    _tickMechanisms(time, delta) {
        for (let i = 0; i < this.mechanismActors.length; i++) {
            const actor = this.mechanismActors[i];
            if (actor && actor.tick) actor.tick(time, delta);
        }
    }

    // 攀爬段 / Boss 场的背景切换不看转场，按玩家位置直接硬切；
    // 横向段之间的切换仍由 _checkSectionBoundary 的走出画面转场负责。
    _updateBackdropByPlayer() {
        const index = BW.Backdrop.sectionIndexAt(this.player.x);
        if (index === BW.Backdrop.current) return;
        const target = BW.Backdrop.sectionAt(index);
        if (!target || target.kind === 'horizontal') return;
        BW.Backdrop.setSection(index);
        this._syncBgm();
    }

    /*
     * 按当前关卡段落切 BGM：
     *   0 街面 / 1 结构层 → stage1 / stage2，攀爬段 → stage3，Boss 场 → boss。
     * 同一首重复调用会被 BW.Music 直接忽略；Boss 死亡后由 onBossKilled 收尾，
     * 这里只负责“段落 → 曲子”的映射。
     */
    _syncBgm() {
        // Boss 已死：胜利演出期间不再切回 Boss 曲，等 _finish 放通关号角
        if (this.bossDefeated) return;
        const section = BW.Backdrop.sectionAt(BW.Backdrop.current);
        if (!section) return;
        let key = 'bgm-stage1';
        if (section.kind === 'boss') {
            key = 'bgm-boss';
        } else if (section.kind === 'climb') {
            key = 'bgm-stage3';
        } else if (BW.Backdrop.current >= 1) {
            key = 'bgm-stage2';
        }
        BW.Music.play(key, { loop: true });
    }

    // 接近背景区间末尾时接管操作，让主角自动走出画面（Metal Slug 式换场）
    _checkSectionBoundary() {
        if (!BW.Backdrop.hasNext()) return;
        // 只有「横向 → 横向」才播走出画面转场；进入攀爬段 / Boss 场直接硬切
        if (BW.Backdrop.nextKind() !== 'horizontal') return;

        const cam = this.cameras.main;
        const halfBody = this.player.body.halfWidth;
        // 预估走出画面所需的距离：锁镜头后主角从跟随锚点走到屏幕右侧外
        const followScreenX = cam.width * BW.CONFIG.camera.anchorX;
        const exitDistance = cam.width + halfBody - followScreenX;

        const exitX = BW.Backdrop.sectionEnd() - exitDistance;
        if (this.player.x < exitX) return;

        // 段尾清场检查（Metal Slug 式：敌兵没清完不放行）：镜头锁到段尾定格位，
        // 玩家被视野右缘錧住走不进下一场景；清完后 unlockWave，下一帧即转场。
        // 锁定位按锁屏 wave 规范取判定点 - 视口宽 × anchorX（到达判定点时
        // 镜头目标与锁定位置重合，视觉无缝）；钳制后玩家最多到 sectionEnd 内侧，
        // 不会越过段边界露馅。幂等：未清完期间每帧重复 lockWave 同一位置；
        // 死亡重生不重置（残敌仍在，与原地复活自洽）。
        if (this._hasBlockingEnemies()) {
            this.boundaryHold = true;
            BW.CameraMgr.lockWave(exitX - cam.width * BW.CONFIG.camera.anchorX);
            return;
        }

        // 清场完毕放行：撤掉段尾锁（可能是本处挂的，也可能是挡路组的组锁），
        // 玩家停在画面右缘（仍过判定点），下一帧即转场
        this.boundaryHold = false;
        if (BW.CameraMgr.lockWaveX != null) BW.CameraMgr.unlockWave();

        this._startSectionTransition(BW.Backdrop.current + 1);
    }

    /*
     * 是否还有会挡路的敌兵：场上的活敌 + 等待安全刷出的挂起兵 +
     * 未被摧毁的刷兵源（压力阀「打不停」同样算未清空）。
     * 败退中的敌人（Mid-Boss 弃战）有自己的退场演出，不算挡路；
     * Boss 常驻 enemyGroup 但有独立的开战逻辑（boss 场锁相机），不算段内挡路敌兵。
     */
    _hasBlockingEnemies() {
        const activeGroup = this.spawnGroups.find((g) => g.state === 'active');
        if (activeGroup) {
            if (activeGroup.pending.length > 0) return true;
            if (activeGroup.source && !activeGroup.sourceDead) return true;
        }
        return this.enemyGroup.getChildren().some((enemy) =>
            !enemy.isBoss && enemy.active && !enemy.isDying && !enemy.retreatState);
    }

    _startSectionTransition(nextIndex) {
        this.transition = {
            nextIndex,
            phase: 'exit',
            // 兜底：万一被障碍彻底卡住，超时也强行收场，避免软锁
            deadline: this.time.now + 8000,
            intent: {
                left: false,
                right: true,
                jumpPressed: false,
                jumpHeld: false,
                shootHeld: false,
                throwPressed: false,
                aimUp: false,
                aimDown: false,
                dropPressed: false
            }
        };

        BW.CameraMgr.lock();
        // 冲出去比走过去更像“离场”，也缩短被接管的时间
        this.player.speedScale = 1.6;
        BW.SoundMgr.play('transition');
    }

    _advanceTransition(time) {
        const cam = this.cameras.main;
        const tr = this.transition;
        const body = this.player.body;

        if (tr.phase === 'exit') {
            // 自动行走碰到台阶/障碍就起跳，避免被挡在半路
            const onGround = body.blocked.down || body.touching.down;
            const blocked = body.blocked.right || body.touching.right;
            tr.intent.jumpHeld = true;
            tr.intent.jumpPressed = onGround && blocked;

            // 走到屏幕右侧边缘后淡出，主角在淡出过程中完全离开画面
            if (this.player.x + body.halfWidth >= cam.scrollX + cam.width - 60 || time > tr.deadline) {
                tr.intent.jumpHeld = false;
                tr.intent.jumpPressed = false;
                tr.phase = 'fade';
                cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this._onSectionFaded());
                cam.fadeOut(220, 0, 0, 0);
            }
            return;
        }

        if (tr.phase === 'enter' && time >= tr.until) {
            BW.CameraMgr.unlock();
            this.transition = null;
        }
    }

    // 黑场中切换背景并把镜头前跳，让主角从画面左侧重新走入
    _onSectionFaded() {
        const cam = this.cameras.main;
        const tr = this.transition;
        if (!tr) return;

        BW.Backdrop.setSection(tr.nextIndex);
        this._syncBgm();
        BW.CameraMgr.jumpTo(this.player.x - (this.player.body.halfWidth + 60));

        // 走入阶段恢复常速
        this.player.speedScale = 1;
        cam.fadeIn(220, 0, 0, 0);
        tr.phase = 'enter';
        tr.until = this.time.now + 450;
    }

    // 镜头不回头，玩家也不允许倒退出当前画面。
    // 放在 POST_UPDATE（物理 postUpdate 之后）执行：此时精灵位置已定稿且不再被逐帧位移覆盖，
    // 否则会与物理位移互相拉扯，表现为贴边抖动。
    _clampPlayerToView() {
        const body = this.player.body;
        if (!body) return;

        const minX = this.cameras.main.scrollX + body.halfWidth + 2;
        if (this.player.x < minX) {
            this.player.setX(minX);
            body.updateFromGameObject();
            if (body.velocity.x < 0) body.velocity.x = 0;
        }

        // Boss 场右边界：开战后不许跑出场地
        const arena = this.bossArena;
        if (arena && this.boss && this.boss.engaged) {
            const maxX = arena.right - body.halfWidth - 8;
            if (this.player.x > maxX) {
                this.player.setX(maxX);
                body.updateFromGameObject();
                if (body.velocity.x > 0) body.velocity.x = 0;
            }
        }

        // 锁屏 wave：镜头停住期间不许跑出画面右缘（左缘由上方 minX 统一钳制）；
        // 相机还在向 lockX 靠拢时按当前视野拦，到位后贴齐锁定右缘
        if (BW.CameraMgr.lockWaveX != null) {
            const maxX = this.cameras.main.scrollX + this.cameras.main.width
                - body.halfWidth - BW.CONFIG.camera.lockWave.playerRightGapPx;
            if (this.player.x > maxX) {
                this.player.setX(maxX);
                body.updateFromGameObject();
                if (body.velocity.x > 0) body.velocity.x = 0;
            }
        }
    }

    _createBackdrop() {
        const cam = this.cameras.main;

        // 固定天空底色（背景图缺失或未覆盖时的兜底）
        const sky = this.add.graphics().setScrollFactor(0).setDepth(-100);
        sky.fillGradientStyle(0x0e1626, 0x1c2a3d, 0x090e16, 0x121a26, 1);
        sky.fillRect(0, 0, cam.width, cam.height);

        // 分段视差背景图：区间 / 速度 / 偏移全部来自 level.backdrop
        BW.Backdrop.setup(this, this.level.backdrop);

        // 分段标识（世界坐标；横向段相机 y=880，顶层相机 y=140）
        const zones = [
            { x: 80, y: 940, label: 'S1 工地围挡与材料堆场' },
            { x: 3080, y: 940, label: 'S2 烂尾楼结构层' },
            { x: 6840, y: 1180, label: 'S3 施工电梯攀爬' },
            { x: 7280, y: 560, label: 'S4 塔吊顶层 Boss 场' }
        ];
        zones.forEach((zone) => {
            this.add.text(zone.x, zone.y, zone.label, {
                fontFamily: 'Microsoft YaHei, sans-serif',
                fontSize: '40px',
                color: '#ffffff'
            }).setAlpha(0.14).setDepth(-40);
        });

    }

    _createPlatforms() {
        this.solidGroup = this.physics.add.staticGroup();
        this.oneWayGroup = this.physics.add.staticGroup();

        // 配色与三段背景图的地表材质对应：S1 夯土 / S2 楼板 / S3 顶层屋面
        const palette = {
            street: { body: 0x4b3826, top: 0x9a7449 },
            roof: { body: 0x8a7c67, top: 0xdcd0ae },
            plaza: { body: 0x9a8a6a, top: 0xe3d6b4 },
            oneWay: { body: 0x86643a, top: 0xc9a468 }
        };

        // 地表以下的暗色垫层：临边缺口处露出，读作深渊而不是背景图的地面
        this.add.rectangle(
            this.level.worldWidth / 2,
            this.level.groundY + 150,
            this.level.worldWidth,
            300,
            0x14100c
        ).setDepth(4);

        this.level.platforms.forEach((p) => {
            const cx = p.x + p.width / 2;
            const cy = p.y + p.height / 2;
            const isOneWay = p.type === 'oneWay';
            const colors = isOneWay ? palette.oneWay : (palette[p.zone] || palette.street);

            const body = this.add.rectangle(cx, cy, p.width, p.height, colors.body)
                .setDepth(10);
            const group = isOneWay ? this.oneWayGroup : this.solidGroup;
            group.add(body);

            if (isOneWay) {
                body.body.checkCollision.down = false;
                body.body.checkCollision.left = false;
                body.body.checkCollision.right = false;
            }

            const stripHeight = isOneWay ? 6 : 10;
            this.add.rectangle(cx, p.y + stripHeight / 2, p.width, stripHeight, colors.top)
                .setDepth(11);
        });
    }

    _createCheckpointMarkers() {
        this.level.checkpoints.forEach((cp) => {
            const x = cp.x + 70;
            const y = cp.y != null ? cp.y : this.level.groundY;
            this.add.rectangle(x, y - 34, 4, 68, 0x64748b).setDepth(8);
            this.add.rectangle(x + 18, y - 62, 32, 20, 0xfbbf24)
                .setOrigin(0, 0.5).setDepth(8).setAlpha(0.8);

            this.add.text(x - 8, y - 92, cp.id.toUpperCase(), {
                fontFamily: 'Consolas, monospace',
                fontSize: '14px',
                color: '#94a3b8'
            }).setDepth(8).setAlpha(0.8).setOrigin(0, 1);
        });
    }

    // ---------- 触发器刷兵（策划案 6.4） ----------

    // 登场演出物件贴图（程序化占位；正式美术到位后同 key 替换即可）
    _bakeSpawnProps() {
        if (this.textures.exists('prop-manhole')) return;
        const g = this.make.graphics({ x: 0, y: 0, add: false });

        // 井盖：侧视扁椭圆，铸铁条纹
        g.fillStyle(0x2c333b, 1);
        g.fillEllipse(32, 12, 64, 18);
        g.fillStyle(0x4c5561, 1);
        g.fillEllipse(32, 9, 54, 11);
        g.lineStyle(2, 0x1c2127, 1);
        g.strokeEllipse(32, 12, 64, 18);
        g.lineStyle(2, 0x333b45, 1);
        g.beginPath();
        g.moveTo(16, 9);
        g.lineTo(48, 9);
        g.strokePath();
        g.generateTexture('prop-manhole', 64, 20);
        g.clear();

        /*
         * 工棚门面（场景固定建筑，关卡加载即存在）：两侧矮砖墙 + 门框 + 顶檐，
         * 门洞居中宽 110；门板单独一张贴图做开门动画，也可被打碎。
         */
        g.fillStyle(0x4b4642, 1);
        g.fillRect(0, 0, 220, 16);
        g.fillStyle(0x8a8078, 1);
        g.fillRect(0, 16, 220, 5);
        // 矮砖墙：底色 + 砖缝
        g.fillStyle(0x6e6259, 1);
        g.fillRect(0, 21, 220, 145);
        g.fillStyle(0x5d534b, 1);
        for (let wy = 21; wy < 166; wy += 18) {
            g.fillRect(0, wy, 220, 2);
            for (let wx = (wy / 18) % 2 ? 0 : 22; wx < 220; wx += 44) {
                g.fillRect(wx, wy, 2, 18);
            }
        }
        // 门框与门洞
        g.fillStyle(0x4a3826, 1);
        g.fillRect(49, 16, 122, 174);
        g.fillStyle(0x241b12, 1);
        g.fillRect(55, 22, 110, 168);
        g.generateTexture('prop-doorhouse', 220, 190);
        g.clear();

        // 门板：亮木色 + 把手
        g.fillStyle(0x6b4a2b, 1);
        g.fillRect(0, 0, 108, 168);
        g.fillStyle(0x7d5836, 1);
        g.fillRect(6, 6, 96, 156);
        g.fillStyle(0x2b2219, 1);
        g.fillRect(88, 78, 11, 16);
        g.generateTexture('prop-door-panel', 108, 168);
        g.clear();

        /*
         * 警报发电机（刷兵源压力阀目标物）：柴油发电机座 + 散热格栅 +
         * 黄黑警示条 + 排气管 + 红色警报灯罩；灯罩脉动由机关 create 的
         * alpha tween 呈现。占位程序化绘制，后续接正式美术同 key 替换。
         */
        g.fillStyle(0x111827, 1);          // 排气管
        g.fillRect(46, 0, 8, 14);
        g.fillStyle(0x7f1d1d, 1);          // 红色警报灯罩
        g.fillRect(12, 2, 12, 12);
        g.fillStyle(0xef4444, 1);
        g.fillRect(14, 4, 8, 8);
        g.fillStyle(0x4b5563, 1);          // 顶盖
        g.fillRect(2, 12, 60, 8);
        g.fillStyle(0x374151, 1);          // 机身
        g.fillRect(6, 20, 52, 62);
        g.fillStyle(0x1f2937, 1);          // 散热格栅
        for (let i = 0; i < 4; i++) g.fillRect(14, 28 + i * 9, 36, 3);
        g.fillStyle(0xf59e0b, 1);          // 黄黑警示条
        g.fillRect(6, 68, 52, 8);
        g.fillStyle(0x111827, 1);
        for (let i = 0; i < 5; i++) g.fillRect(8 + i * 11, 68, 6, 8);
        g.fillStyle(0x1f2937, 1);          // 底座
        g.fillRect(0, 76, 64, 12);
        g.generateTexture('prop-alarm', 64, 88);
        g.destroy();
    }

    _initSpawnGroups() {
        this.spawnGroups = (this.level.spawnGroups || []).map((g) => ({
            id: g.id,
            triggerX: g.triggerX,
            placements: g.enemies || [],
            // Metal Slug 式锁屏 wave：激活时相机锁到 lockScreen.lockX，清完本组放行
            lockScreen: g.lockScreen || null,
            // 刷兵源压力阀：mechId 引用 mechanisms 里的警报发电机，源摧毁才停刷
            source: g.source || null,
            sourceDead: false,
            sourceNextAt: 0,
            sourceSpawned: 0,
            state: 'pending',
            enemies: [],
            // 出生点离主角太近的敌人先挂起，等拉开距离再刷（防贴脸偷袭）
            pending: []
        }));
    }

    _updateSpawnGroups() {
        // 同时只允许一个组处于激活状态，清空后解锁下一组
        const active = this.spawnGroups.find((g) => g.state === 'active');
        if (active) {
            this._flushPendingSpawns(active);
            this._updateSourceSpawns(active);
            // 还有敌人在等安全刷出位置时不算清空，否则会提前解锁下一组；
            // 刷兵源未被摧毁时同样不算清空——压力阀必须先斩源头
            const cleared = active.pending.length === 0
                && active.enemies.every((e) => e.isDying || !e.active)
                && (!active.source || active.sourceDead);
            if (cleared) {
                active.state = 'cleared';
                if (active.lockScreen) BW.CameraMgr.unlockWave();
            }
            return;
        }

        const next = this.spawnGroups.find((g) => g.state === 'pending');
        if (!next) return;
        if (this.player.x < next.triggerX - 40) return;

        this._spawnGroup(next);
    }

    // ---------- 刷兵源压力阀（借鉴点 3） ----------

    /*
     * 源活着且组激活时按间隔持续出兵：兵走既有 _spawnPlacement 管线
     * （entry 登场演出 + 安全距离 + 入场宽限，绝不凭空出现）；
     * maxAlive 只限源刷兵同屏数，初始波不计入；alive 满时顺延，
     * 一有空位立刻补上，间隔只是出生节奏下限。源摧毁即停刷。
     */
    _updateSourceSpawns(group) {
        const src = group.source;
        if (!src || group.sourceDead) return;

        const now = this.time.now;
        if (now < group.sourceNextAt) return;

        const aliveFromSource = group.enemies.filter(
            (e) => e._fromSource && e.active && !e.isDying
        ).length;
        if (aliveFromSource >= (src.maxAlive || 1)) return;

        this._spawnSourceEnemy(group, src);
        group.sourceSpawned += 1;
        group.sourceNextAt = now + (src.intervalMs || 2400);
    }

    // 动态构造 placement（战场位/巡逻带/登场方式全部来自关卡 source 字段）并刷出
    _spawnSourceEnemy(group, src) {
        const placement = {
            type: src.enemyType,
            x: src.spawnX,
            y: src.spawnY,
            patrolLeft: src.patrolLeft,
            patrolRight: src.patrolRight,
            tuning: src.tuning,
            entry: src.entry || { kind: 'edgeRight' },
            _fromSource: true
        };
        const index = group.placements.length + group.sourceSpawned;
        this._spawnPlacement(group, placement, index);
    }

    // 警报发电机（mechanisms.alarmStation）碎裂回调：停刷，压力阀解除
    _onSpawnSourceDestroyed(mechId) {
        this.spawnGroups.forEach((g) => {
            if (g.source && g.source.mechId === mechId) g.sourceDead = true;
        });
    }

    _spawnGroup(group) {
        group.state = 'active';
        group.enemies = [];
        group.pending = [];

        // 锁屏 wave：组激活的同时镜头锁向 lockX（与到达 trigger 时的镜头目标重合，
        // 视觉上无缝停住），本组敌人全数登场演出、清完后才放行
        if (group.lockScreen) BW.CameraMgr.lockWave(group.lockScreen.lockX);

        const safeGap = BW.CONFIG.enemy.spawnSafeGapPx;
        const now = this.time.now;

        group.placements.forEach((placement, index) => {
            // entry.prop 引用井盖 / 门等场景固定机关：先解析出真实 kind，
            // 否则演出类登场会被当成“无登场”而误挂起
            const prop = placement.entry && placement.entry.prop
                ? this.spawnPropMap[placement.entry.prop]
                : null;
            const kind = prop ? prop.kind : (placement.entry && placement.entry.kind);

            // Metal Slug 式登场：从屏幕边缘跑入/飞入，出生点在视野外，
            // 玩家看得见全程进场，不走贴脸挂起
            if (kind === 'edgeRight' || kind === 'edgeLeft') {
                this._spawnEdge(group, placement, index, kind);
                return;
            }

            // 出生点距主角太近会“贴脸刷出”（试玩反馈）：推迟到拉开距离再刷，
            // 超时兜底强制刷出（带 "!" 预警）。演出类登场（爬升/井盖/开门）
            // 的进场动画本身就是预告，不再挂起
            if (!kind && Math.abs(placement.x - this.player.x) < safeGap) {
                group.pending.push({ placement, index, requestedAt: now });
                return;
            }
            this._spawnPlacement(group, placement, index);
        });
    }

    _flushPendingSpawns(group) {
        if (!group.pending.length) return;
        const cfg = BW.CONFIG.enemy;
        const now = this.time.now;

        for (let i = group.pending.length - 1; i >= 0; i--) {
            const item = group.pending[i];
            const dx = item.placement.x - this.player.x;
            // 主角继续推进，出生点前后拉开到安全距离即可；超时则强制刷出
            const safe = Math.abs(dx) >= cfg.spawnSafeGapPx;
            const force = now - item.requestedAt >= cfg.spawnForceMs;
            if (!safe && !force) continue;

            this._spawnPlacement(group, item.placement, item.index, {
                // 贴脸兜底或身后增援玩家看不到，都弹 "!" 提醒
                showAlert: !safe || dx < 0
            });
            group.pending.splice(i, 1);
        }
    }

    _spawnPlacement(group, placement, index, entryOpts) {
        const cfg = BW.CONFIG.enemy;
        // entry.prop 引用场景固定机关（井盖/门），kind 由机关数据决定；
        // 引用缺失时回退默认淡入，不阻断刷兵
        const prop = placement.entry && placement.entry.prop
            ? this.spawnPropMap[placement.entry.prop]
            : null;
        const kind = prop ? prop.kind : (placement.entry && placement.entry.kind);
        let enemy = null;

        if (kind === 'climb') {
            // 从平台边缘下方扒边爬上：先停摆 + tween 升到站台缘，
            // 然后同 edge 登场自己跑进战场位（delayMs 后接力）
            const landY = this._resolvePlacementY(placement);
            const startX = placement.entry.climbX != null ? placement.entry.climbX : placement.x;
            const walkTo = placement.entry.walkTo != null ? placement.entry.walkTo : placement.x;
            enemy = this._createEnemy(placement, { x: startX, y: landY + cfg.climbRisePx });
            if (!enemy) return;
            this._attachSpawnEnemy(group, enemy, index);
            enemy.body.setAllowGravity(false);
            const walkMs = Math.ceil(
                Math.abs(walkTo - startX) / Math.max(enemy.def.speed, 60) * 1000
            );
            enemy.beginEntry(this.time.now, {
                mode: 'edge',
                walkTo,
                delayMs: cfg.climbMs,
                ms: cfg.climbMs + walkMs + 400,
                alpha: 1
            });
            this.tweens.add({
                targets: enemy,
                y: landY,
                duration: cfg.climbMs,
                ease: 'Sine.easeOut',
                onComplete: () => {
                    // 站上台缘后恢复重力，交给 edge 行走接力
                    if (enemy.active && !enemy.isDying && !enemy.def.flying) {
                        enemy.body.setAllowGravity(true);
                    }
                }
            });
        } else if (kind === 'manhole') {
            // 井盖爬出：井盖是场景固定物（关卡加载即常驻），敌人从盖下同步升出
            const landY = prop ? prop.y : this._resolvePlacementY(placement);
            enemy = this._createEnemy(placement, {
                x: prop ? prop.x : placement.x,
                y: landY + cfg.climbRisePx
            });
            if (!enemy) return;
            this._attachSpawnEnemy(group, enemy, index);
            this._playManholeSpawn(enemy, prop || { x: placement.x, y: landY, cover: null });
        } else if (kind === 'door') {
            // 建筑门走出：门是场景固定建筑，门板可被提前炸碎（碎后空门洞直接走出）
            const landY = prop ? prop.y : this._resolvePlacementY(placement);
            enemy = this._createEnemy(placement, { x: prop ? prop.x : placement.x, y: landY });
            if (!enemy) return;
            this._attachSpawnEnemy(group, enemy, index);
            this._playDoorSpawn(enemy, prop || { x: placement.x, y: landY, frame: null, panel: null });
        } else {
            enemy = this._createEnemy(placement);
            if (!enemy) return;
            this._attachSpawnEnemy(group, enemy, index);
            // 入场宽限：淡入现身 + 短暂停摆，杜绝“凭空出现”的贴脸即死
            enemy.beginEntry(this.time.now, entryOpts);
        }
    }

    // 刷兵入组公共处理：标记、入表、入物理组
    _attachSpawnEnemy(group, enemy, index) {
        enemy.spawnGroupId = group.id;
        enemy.dropKey = group.id + '#' + index;
        group.enemies.push(enemy);
        this.enemyGroup.add(enemy);

        // Arcade Group.add 会用组默认值盖掉构造期的物理设置（Batch 2 踩过的坑），
        // 空中敌人入组后要把重力重新关掉，否则一进 alert/attack 就往下掉。
        if (enemy.def.flying && enemy.body) {
            enemy.body.setAllowGravity(false);
            enemy.body.setVelocityY(0);
        }
    }

    /*
     * 屏幕边缘登场（Metal Slug 式）：
     * edgeRight 右缘外出生跑入/飞入到战场位（主力）；
     * edgeLeft 左缘外出生冲到主角身后偷袭，到达后巡逻范围对齐到达点。
     */
    _spawnEdge(group, placement, index, kind) {
        const cfg = BW.CONFIG.enemy;
        const cam = this.cameras.main;
        const def = BW.DATA.enemies[placement.type] || {};
        const y = this._resolvePlacementY(placement);

        let spawnX;
        let walkTo;
        let rebasePatrol = false;
        if (kind === 'edgeRight') {
            spawnX = cam.scrollX + cam.width + cfg.edgeSpawnOffPx;
            // 目标点钳在视野内，避免朝屏外走
            walkTo = Math.max(
                Math.min(placement.x, spawnX - 160),
                cam.scrollX + 120
            );
        } else {
            spawnX = cam.scrollX - cfg.edgeSpawnOffPx;
            walkTo = placement.entry.walkTo != null
                ? placement.entry.walkTo
                : this.player.x - cfg.edgeLeftBackPx;
            rebasePatrol = true;
        }

        const enemy = this._createEnemy(placement, { x: spawnX, y });
        if (!enemy) return;
        this._attachSpawnEnemy(group, enemy, index);

        // 跑入时长按距离与速度给足，到达即提前结束入场；背后偷袭另给一声 telegraph
        const dist = Math.abs(walkTo - spawnX);
        const speed = Math.max(def.speed || 120, 60);
        enemy.beginEntry(this.time.now, {
            mode: 'edge',
            walkTo,
            ms: Math.ceil(dist / speed * 1000) + 600
        });
        enemy.entryRebasePatrol = rebasePatrol;
        if (rebasePatrol) BW.SoundMgr.play('enemy.telegraph');
    }

    /*
     * 井盖登场：井盖是场景固定物（mechanisms 里 manhole kind 创建，常驻贴地），
     * 敌人触发时盖子被顶开斜飞落旁（留在场上），敌人同步从地下升出再走位。
     */
    _playManholeSpawn(enemy, prop) {
        const cfg = BW.CONFIG.enemy;
        const cover = prop.cover;

        enemy.setAlpha(0);
        enemy.body.setAllowGravity(false);
        enemy.beginEntry(this.time.now, {
            mode: 'edge',
            walkTo: prop.x,
            delayMs: cfg.propInMs + cfg.manholeHoldMs,
            ms: cfg.propInMs + cfg.manholeHoldMs + cfg.climbMs + 400,
            skipFade: true,
            alpha: 0
        });
        BW.SoundMgr.play('enemy.telegraph');

        const liftAt = cfg.propInMs + cfg.manholeHoldMs;
        this.tweens.add({
            targets: enemy,
            y: enemy._entryLandY,
            alpha: 1,
            delay: liftAt,
            duration: cfg.climbMs,
            ease: 'Sine.easeOut',
            onComplete: () => {
                if (enemy.active && !enemy.isDying && !enemy.def.flying) {
                    enemy.body.setAllowGravity(true);
                }
            }
        });
        // 掀盖：斜飞落在一旁（盖子是固定物，掀开后保持开盖状态）
        if (cover && cover.active) {
            this.tweens.add({
                targets: cover,
                x: prop.x + 46,
                angle: -115,
                y: prop.y - 8,
                delay: Math.max(liftAt - 60, 0),
                duration: 320,
                ease: 'Cubic.easeOut'
            });
        }
    }

    /*
     * 门登场：门是场景固定建筑（mechanisms 里 door kind 创建，常驻可见），
     * 门板可被主角提前打碎：面板还在 → 开门演出后走出；
     * 已被炸碎 → 从空门洞直接冲出（小尘土提示）。门框始终保留。
     */
    _playDoorSpawn(enemy, prop) {
        const cfg = BW.CONFIG.enemy;
        const panel = prop.panel;
        const panelAlive = !!(panel && panel.active && !panel.broken);

        if (panelAlive) {
            // 开门板：绕左轴收窄（scaleX 压缩模拟透视），敌人同步走出
            this.tweens.add({
                targets: panel,
                scaleX: 0.12,
                delay: cfg.propInMs,
                duration: cfg.doorOpenMs,
                ease: 'Cubic.easeOut'
            });
            enemy.beginEntry(this.time.now, {
                mode: 'door',
                walkTo: prop.x - 100,
                delayMs: cfg.propInMs + cfg.doorOpenMs * 0.6,
                ms: cfg.propInMs + cfg.doorOpenMs + 1100
            });
        } else {
            // 门板已被炸碎：从空门洞直接走出（更短的前摇），门框仍在
            this._showBurst(prop.x, prop.y - 80, 30, 0x6b4a2b);
            enemy.beginEntry(this.time.now, {
                mode: 'door',
                walkTo: prop.x - 100,
                delayMs: cfg.propInMs,
                ms: cfg.propInMs + 900
            });
        }
        BW.SoundMgr.play('enemy.telegraph');
    }

    // placement 的落点 y：显式 y 优先，飞行按高度带，其余落地面
    _resolvePlacementY(placement) {
        if (placement.y != null) return placement.y;
        const def = BW.DATA.enemies[placement.type] || {};
        const bands = BW.CONFIG.enemy.heightBands || {};
        if (def.flying && def.heightBand && bands[def.heightBand] != null) {
            return this.level.groundY - bands[def.heightBand];
        }
        return this.level.groundY;
    }

    _createEnemy(placement, pos) {
        const Cls = BW.EnemyTypes.get(placement.type);
        if (!Cls) return null;

        // pos 可选覆盖出生点（屏幕边缘登场 / 登场演出的起点）
        const x = pos && pos.x != null ? pos.x : placement.x;
        const y = pos && pos.y != null ? pos.y : this._resolvePlacementY(placement);
        const enemy = new Cls(this, x, y, placement);
        // 登场演出用的最终落点（climb / manhole 的 tween 目标）
        enemy._entryLandY = this._resolvePlacementY(placement);
        // 刷兵源压力阀：标记来源，用于源兵同屏数统计（maxAlive 不含初始波）
        enemy._fromSource = !!(placement && placement._fromSource);
        return enemy;
    }

    // ---------- 场景机关（策划案 6.5，按 kind 查 BW.Mechanisms） ----------

    _createCrates() {
        (this.level.mechanisms || []).forEach((def) => {
            const mech = BW.Mechanisms.get(def.kind);
            if (!mech || !mech.create) return;
            const actor = mech.create(this, def);
            // 电梯 / 吊钩这类需要逐帧驱动的机关，统一交给场景 tick
            if (actor && typeof actor.tick === 'function') this.mechanismActors.push(actor);
        });
    }

    // ---------- Boss（策划案 7.4） ----------

    _createBoss() {
        const cfg = this.level.boss;
        if (!cfg) return;

        const Cls = BW.EnemyTypes.get(cfg.type);
        if (!Cls) {
            console.warn('[Boss] 未注册的 Boss 类型: ' + cfg.type);
            return;
        }

        this.bossArena = { left: cfg.arenaLeft, right: cfg.arenaRight };
        this.boss = new Cls(this, cfg.x, this.level.topFloorY - 180, { type: cfg.type });
        this.enemyGroup.add(this.boss);

        // 入组后重设一遍：Arcade Group 的默认值会覆盖构造期设置，Boss 会掉到地面上
        this.boss.body.setAllowGravity(false);
        this.boss.body.setImmovable(true);
        this.boss.body.setVelocity(0, 0);
        this.boss.y = this.boss.hoverY;
        this.boss.body.updateFromGameObject();

        this._createCrane(cfg);

        // 弱点基座：P1/P2 命中 ×1.5；P3 落地后失效
        this.bossBase = this.add.image(cfg.arenaLeft + 120, this.level.topFloorY - 70, 'boss-base')
            .setDepth(10);
        this.bossBaseGroup.add(this.bossBase);
        this.bossBase.weakMultiplier = 1.5;
    }

    // 塔吊塔身与起重臂：纯装饰，P3 落地时随剧情「倒向背景」
    _createCrane(cfg) {
        const floor = this.level.topFloorY;
        const towerX = cfg.arenaLeft + 120;
        const g = this.add.graphics().setDepth(8);

        g.fillStyle(0x1f2937, 1);
        g.fillRect(towerX - 18, 180, 36, floor - 180);
        g.fillStyle(0x334155, 1);
        for (let y = 200; y < floor; y += 90) g.fillRect(towerX - 26, y, 52, 8);

        // 起重臂 + 吊索
        g.fillRect(towerX - 40, 160, cfg.x - towerX + 140, 16);
        g.fillStyle(0x475569, 1);
        g.fillRect(towerX - 40, 176, cfg.x - towerX + 140, 6);
        g.lineStyle(3, 0x94a3b8, 1);
        g.lineBetween(cfg.x, 182, cfg.x, floor - 460);

        this.craneGfx = g;
    }

    // 生成一件 Boss 招式的危险物；带 warn 的先画落点阴影再砸下来
    spawnBossHazard(cfg) {
        const spawn = () => {
            const hazard = new BW.Hazard(this, cfg.x, cfg.y, cfg);
            this.bossHazardGroup.add(hazard);
            hazard.applyMotion();
            return hazard;
        };

        if (!cfg.warn) return spawn();

        const warn = this.add.rectangle(
            cfg.warn.x, cfg.warn.y, cfg.warn.width, cfg.warn.height, 0xff3b30, 0.4
        ).setDepth(15);
        this.tweens.add({
            targets: warn,
            alpha: 0.85,
            duration: 140,
            yoyo: true,
            repeat: 4,
            onComplete: () => warn.destroy()
        });
        this.time.delayedCall(cfg.warn.ms, spawn);
        return null;
    }

    clearBossHazards() {
        if (this.bossHazardGroup) this.bossHazardGroup.clear(true, true);
    }

    // ---------- 机械敌人的招式支撑 ----------

    /*
     * 机械敌人的临时危险物（扫描线 / 投下的钢筋与砖）：
     * 和 Boss 招式共用一组 —— 都是碰到即死、且重生时统一清空。
     */
    spawnEnemyHazard(cfg) {
        return this.spawnBossHazard(cfg);
    }

    // 落点阴影预警：先在地上画一圈影子，再落东西（无人机投砖 / 吊篮投钢筋）
    warnShadow(x, groundY, width, ms, onDone) {
        const shadow = this.add.ellipse(x, groundY - 8, width, 16, 0x000000, 0.38)
            .setDepth(6);
        this.tweens.add({
            targets: shadow,
            scaleX: 0.55,
            scaleY: 0.55,
            alpha: 0.7,
            duration: ms,
            ease: 'Quad.easeIn',
            onComplete: () => {
                shadow.destroy();
                if (onDone) onDone();
            }
        });
    }

    // 往下找第一个静态面（地板 / 平台顶），空中敌人投东西前用来定位落点
    surfaceYAt(x, fromY) {
        for (let y = fromY; y < fromY + 1200; y += 14) {
            const hits = this.physics.overlapRect(x - 5, y, 10, 10, false, true);
            if (hits && hits.length) return y;
        }
        return null;
    }

    // 水泥泥浆：落点留 2s 减速滩，只减速不致死
    spawnCementPool(x, y) {
        const near = this.puddleGroup.getChildren().find(
            (p) => Number.isFinite(p.expireAt) && Math.abs(p.x - x) < 72 && Math.abs(p.y - y) < 20
        );
        if (near) {
            near.expireAt = this.time.now + BW.CONFIG.enemy.puddleMs;
            near.setAlpha(0.9);
            return;
        }

        const pool = this.puddleGroup.create(x, y, 'puddle-cement');
        pool.setDepth(7).setAlpha(0.9);
        pool.body.setSize(150, 18);
        pool.body.updateFromGameObject();
        pool.expireAt = this.time.now + BW.CONFIG.enemy.puddleMs;

        this.tweens.add({
            targets: pool,
            scaleX: { from: 0.4, to: 1 },
            scaleY: { from: 0.5, to: 1 },
            duration: 160,
            ease: 'Quad.easeOut'
        });
    }

    _expirePuddles(time) {
        this.puddleGroup.getChildren().slice().forEach((pool) => {
            if (time < pool.expireAt) return;
            this.tweens.add({
                targets: pool,
                alpha: 0,
                duration: 220,
                onComplete: () => pool.destroy()
            });
            pool.expireAt = Infinity;
        });
    }

    // 坠机爆炸：只伤敌人，不伤玩家（策划案 7.2）
    enemyExplosion(x, y, radius, damage) {
        this._showBurst(x, y, radius, 0xfb923c);
        this.cameras.main.shake(180, 0.006);
        if (BW.SoundMgr && BW.SoundMgr.play) BW.SoundMgr.play('explode.drone');

        this.enemyGroup.getChildren().slice().forEach((enemy) => {
            if (!enemy.active || enemy.isDying || enemy === this.boss) return;
            const dist = Phaser.Math.Distance.Between(x, y, enemy.x, enemy.y - 30);
            if (dist > radius) return;
            enemy.hit(damage, x, { impactY: y, source: 'droneCrash' });
        });
    }

    onBossDamaged(boss, amount, weak) {
        if (!weak) return;
        const popup = this.add.text(boss.x, boss.body.top - 10, '弱点 -' + Math.round(amount), {
            fontFamily: 'Microsoft YaHei, sans-serif',
            fontSize: '20px',
            color: '#fde68a'
        }).setOrigin(0.5).setDepth(40);

        this.tweens.add({
            targets: popup,
            y: popup.y - 36,
            alpha: 0,
            duration: 520,
            onComplete: () => popup.destroy()
        });
    }

    // P3：厕所脱钩落地，塔吊倒向背景，弱点从基座换到水箱
    onBossLanded() {
        this.cameras.main.shake(600, 0.012);
        if (this.bossBase) this.bossBase.weakMultiplier = 1;
        if (this.craneGfx) {
            this.tweens.add({ targets: this.craneGfx, alpha: 0.18, duration: 700 });
        }
        this._showBurst(this.boss.x, this.level.topFloorY - 40, 160, 0xe2e8f0);
    }

    onBossKilled(boss) {
        // 胜利演出期间免疫一切伤害与重生，避免结算前又被扣命
        this.bossDefeated = true;
        BW.Music.stop(600);
        BW.SoundMgr.play('boss.die');
        this.addScore(boss.def.score || 3000);
        this.cameras.main.shake(700, 0.014);
        this.clearBossHazards();

        boss.setTintFill(0xffffff);
        this.tweens.add({
            targets: boss,
            alpha: 0,
            angle: -12,
            y: boss.y + 30,
            duration: 900,
            onUpdate: () => boss.body && boss.body.updateFromGameObject(),
            onComplete: () => {
                boss.destroy();
                if (this.boss === boss) this.boss = null;
            }
        });

        if (this.craneGfx) this.craneGfx.setAlpha(0.15);
        this.time.delayedCall(1500, () => this._finish(true));
    }

    // 保留方法名作为统一受击入口：子弹 / 近战 / 洁厕灵爆炸共用
    _hitCrate(mech, damage) {
        const def = BW.Mechanisms.get(mech.mechKind);
        if (def && def.onHit) def.onHit(this, mech, damage);
    }

    _forEachCheckpointMech(cp, refreshing) {
        BW.Mechanisms.ids().forEach((kind) => {
            const mech = BW.Mechanisms.get(kind);
            if (mech && mech.onCheckpoint) mech.onCheckpoint(this, cp, refreshing);
        });
    }

    // 检查点补给宝箱随 CP5 重生刷新（5.7）
    _refreshCheckpointChests() {
        this._forEachCheckpointMech(this.lastCheckpoint, true);
    }

    // ---------- 掉落物（策划案 5.7） ----------

    // 关卡静态补给（Metal Slug 式补给前置，docs/research/2026-12-09 借鉴点 5）：
    // level.pickups 摆在难度 spike 前 200~400px，属关卡设计内容，
    // 不受动态掉落 maxOnField 限制（isStatic 标记，动态掉落时重置）。
    _createLevelPickups() {
        (this.level.pickups || []).forEach((p) => {
            if (!p || !p.type || p.x == null || p.y == null) return;
            const pickup = this.pickupGroup.get();
            if (!pickup) return;
            pickup.isStatic = true;
            pickup.spawn(p.x, p.y, p.type, p.amount || 0);
        });
    }

    _spawnPickup(type, x, y, amount) {
        if (!type) return;

        // 场上最多 1 个未拾取增益（只约束动态掉落；静态补给不计入）
        const existing = this.pickupGroup.getChildren().filter((p) => p.active && !p.isStatic);
        while (existing.length >= BW.CONFIG.pickup.maxOnField) {
            existing.shift().collect();
        }

        let pickup = this.pickupGroup.get();
        if (!pickup) return;
        pickup.isStatic = false;
        pickup.spawn(x, y, type, amount);
    }

    _collectPickup(pickup) {
        if (!pickup.active) return;

        const def = BW.DATA.pickups && BW.DATA.pickups[pickup.pickupType];
        const handler = def && BW.PickupTypes.get(def.onCollect);
        if (handler) handler(this, this.player, def, pickup);

        pickup.collect();
    }

    _dropEliteLoot(enemy) {
        if (!enemy.dropKey) return;
        if (this.eliteDropped.has(enemy.dropKey)) return;
        this.eliteDropped.add(enemy.dropKey);

        const table = BW.DATA.enemies.eliteDropTable || [];
        const total = table.reduce((sum, item) => sum + item.weight, 0);
        if (total <= 0) return;

        let roll = Phaser.Math.Between(1, total);
        let picked = table[0].type;
        for (let i = 0; i < table.length; i++) {
            roll -= table[i].weight;
            if (roll <= 0) {
                picked = table[i].type;
                break;
            }
        }

        this._spawnPickup(picked, enemy.x, enemy.y - 70);
    }

    // ---------- 碰撞与伤害 ----------

    _setupCollisions() {
        this.physics.add.collider(this.player, this.solidGroup);
        this.physics.add.collider(
            this.player,
            this.oneWayGroup,
            null,
            this._oneWayProcess,
            this
        );

        this.physics.add.collider(this.enemyGroup, this.solidGroup);
        // 重型机械不走单向平台：它们只在地面推进，被 130px 高的矮平台顶住会一直原地打转
        this.physics.add.collider(
            this.enemyGroup,
            this.oneWayGroup,
            null,
            (enemy) => !(enemy.def && enemy.def.heavy),
            this
        );
        // 门板（可破坏掩体）不参与实体碰撞：只吃伤害，角色与出场的敌人可穿过；
        // 木箱 / 宝箱保持挡路不变
        const crateSolid = (a, b) => a.mechKind !== 'door' && b.mechKind !== 'door';
        this.physics.add.collider(this.player, this.crateGroup, null, crateSolid, this);
        this.physics.add.collider(this.enemyGroup, this.crateGroup, null, crateSolid, this);

        // 施工电梯：站上去由 Mechanisms.elevator 的 tick 按几何判定载人并升降
        // 载人期间（lifting）跳过玩家与平台的物理分离：平台逐帧上行时，台面左缘
        // 接缝会持续把贴边站立的玩家往回推（骑乘中被卡在台面左缘、无法走上台面
        // 躲吊钩），载人贴合完全由 tick 锚定负责；未载人时分离照常（承接跳落/站立）
        this.physics.add.collider(this.player, this.movingGroup, null, (player, platform) => {
            const actor = platform.elevatorActor;
            return !(actor && actor.lifting);
        }, this);
        this.physics.add.collider(this.enemyGroup, this.movingGroup);

        // 危险物：碰到即死；子弹可以打断吊钩（3s 后恢复摆荡）
        this.physics.add.overlap(this.player, this.hazardGroup, (player, hazard) => {
            if (hazard.active) this._onPlayerHit();
        });
        this.physics.add.overlap(this.bullets, this.hazardGroup, (bullet, hazard) => {
            if (!bullet.active || bullet._state === 'explode') return;
            const state = hazard.hookState;
            if (state) state.breakHook();
            bullet.explode();
        });

        // Boss 招式危险物：碰到即死，子弹打不掉（靠走位躲）
        this.physics.add.overlap(this.player, this.bossHazardGroup, (player, hazard) => {
            if (hazard.active) this._onPlayerHit();
        });

        // 塔身基座：命中按 ×1.5 结算到 Boss 总血
        this.physics.add.overlap(this.bullets, this.bossBaseGroup, (bullet, base) => {
            if (!bullet.active || bullet._state === 'explode') return;
            if (!this.boss || this.boss.isDying) return;
            if (!bullet.registerHit(base)) return;

            this.boss.hit(
                bullet.weapon.damage * (base.weakMultiplier || 1),
                bullet.x,
                { impactY: bullet.y, source: 'bossBase' }
            );
            BW.Effects.hitSpark(bullet.x, bullet.y, bullet.weapon.burstColor);
            bullet.explode();
        });

        const explodeBullet = (bullet) => {
            if (!bullet.active || bullet._state === 'explode') return;
            BW.Effects.hitSpark(bullet.x, bullet.y, bullet.weapon.burstColor);
            bullet.explode();
        };
        this.physics.add.collider(this.bullets, this.solidGroup, explodeBullet);
        this.physics.add.collider(this.bullets, this.oneWayGroup, explodeBullet);
        this.physics.add.collider(this.bullets, this.crateGroup, (bullet, crate) => {
            if (bullet.active && bullet._state !== 'explode') {
                this._hitCrate(crate, bullet.weapon.damage);
                BW.Effects.hitSpark(bullet.x, bullet.y, bullet.weapon.burstColor);
                bullet.explode();
            }
        });

        // 洁厕灵：落地反弹 / 撞墙反弹
        this.physics.add.collider(this.bottleGroup, this.solidGroup, (bottle) => {
            if (bottle.body.blocked.down || bottle.body.touching.down) {
                bottle.onGroundHit();
            } else {
                bottle.onWallHit();
            }
        });
        this.physics.add.collider(this.bottleGroup, this.oneWayGroup, (bottle) => {
            bottle.onGroundHit();
        });

        // 敌方拖把
        this.physics.add.collider(this.enemyBulletGroup, this.solidGroup, (mop) => {
            if (mop.active) BW.SoundMgr.play('projectile.impact');
            mop.disableBody(true, true);
        });
        this.physics.add.overlap(this.player, this.enemyBulletGroup, (player, mop) => {
            if (!mop.active) return;
            mop.disableBody(true, true);
            this._onPlayerHit();
        });

        // 回旋丁字尺（不与地形碰撞，保证一定能飞回主人手中）
        this.physics.add.overlap(this.player, this.boomerangGroup, (player, ruler) => {
            if (!ruler.active || ruler._phase === 'idle') return;
            ruler.disableBody(true, true);
            this._onPlayerHit();
        });

        this.physics.add.overlap(
            this.player,
            this.enemyGroup,
            this._onPlayerTouchEnemy,
            null,
            this
        );
        this.physics.add.overlap(
            this.bullets,
            this.enemyGroup,
            this._onBulletHitEnemy,
            null,
            this
        );
        this.physics.add.overlap(this.bottleGroup, this.enemyGroup, (bottle) => {
            if (bottle.active) bottle.explode();
        });

        // 水泥浆：落地成滩；砸到玩家算一次命中
        this.physics.add.collider(this.cementGroup, this.solidGroup, (blob) => blob.land());
        this.physics.add.collider(this.cementGroup, this.oneWayGroup, (blob) => blob.land());
        this.physics.add.overlap(this.player, this.cementGroup, (player, blob) => {
            if (!blob.active) return;
            blob.land();
            this._onPlayerHit();
        });

        // 水泥泥浆：踩上去减速（只减速，不结算伤害）
        // 判定要求脚底与滩面同一层，否则站在平台下方也会被上层平台的泥浆蹭到
        this.physics.add.overlap(this.player, this.puddleGroup, (player, pool) => {
            if (Math.abs(player.body.bottom - pool.y) > 34) return;
            this.player.applySlow(
                BW.CONFIG.enemy.puddleSlow,
                BW.CONFIG.enemy.puddleSlowMs
            );
        });
        this.physics.add.overlap(
            this.player,
            this.pickupGroup,
            (player, pickup) => this._collectPickup(pickup),
            null,
            this
        );
    }

    // Mid-boss 台词气泡（登场叫嚣/败退叫器）：世界坐标悬浮文字，短暂停留后上浮淡出
    _showTaunt(x, y, text) {
        const t = this.add.text(x, y, text, {
            fontFamily: 'Microsoft YaHei, sans-serif',
            fontSize: '22px',
            color: '#fde68a',
            stroke: '#1f2937',
            strokeThickness: 5,
            align: 'center',
            wordWrap: { width: 360 }
        }).setOrigin(0.5).setDepth(60);
        this.tweens.add({
            targets: t,
            y: y - 40,
            alpha: 0,
            delay: 1400,
            duration: 800,
            onComplete: () => t.destroy()
        });
    }

    _onPlayerTouchEnemy(player, enemy) {
        if (!enemy.active || enemy.isDying) return;
        // 入场宽限内接触不结算伤害，避免"凭空出现"贴脸即死（试玩反馈）
        if (enemy.isEntering(this.time.now)) return;
        // Mid-boss 撤退中：已脱离战斗，碰到不结算（追打逃跑者无意义）
        if (enemy.retreatState) return;
        this._onPlayerHit();
    }

    _onPlayerHit() {
        // 转场自动行走期间不可被打断
        if (this.isEnding || this.bossDefeated || this.pendingRespawn || this.transition || this.player.isDead || this.player.isHurt) return;
        if (this.time.now < this.player.invincibleUntil) return;

        const cfg = BW.CONFIG.player;
        // 一碰即死，但先播受击帧再倒地，让反馈看得见
        this.player.invincibleUntil = this.time.now + cfg.hitAnimMs + cfg.deathAnimMs;
        this.player.playHurt();
        this.time.delayedCall(cfg.hitAnimMs, () => {
            if (this.isEnding || this.pendingRespawn) return;
            this.player.playDeath();
            this._loseLife();
        });
    }

    _onBulletHitEnemy(bullet, enemy) {
        if (!bullet.active || bullet._state === 'explode') return;
        if (!enemy.active || enemy.isDying) return;
        if (!bullet.registerHit(enemy)) return;

        const weapon = bullet.weapon;
        BW.Effects.hitSpark(bullet.x, bullet.y, weapon.burstColor);
        const hit = enemy.hit(weapon.damage, bullet.x, {
            impactY: bullet.y,
            source: weapon.unlimited ? 'normal' : 'special'
        });

        if (!bullet.suppressAoe && hit !== false) {
            this._applyWeaponEffects(enemy, bullet);
        }

        // 贯穿继续飞，否则炸开回收（5.6 / 5.8）
        if (!bullet.consumePierce()) {
            bullet.explode();
        }
    }

    // 特殊便便效果执行器：按 weapon.effects 顺序查 BW.WeaponEffects handler（5.3）
    _applyWeaponEffects(hitEnemy, bullet) {
        bullet._aoeSet = null;
        (bullet.weapon.effects || []).forEach((effect) => {
            const handler = BW.WeaponEffects.get(effect.type);
            if (handler) handler(this, hitEnemy, bullet, effect);
        });
    }

    // 统一爆炸入口：转交程序化特效系统（闪光 / 冲击波环 / 火花 / 烟尘 / 碎片）
    _showBurst(x, y, radius, color) {
        BW.Effects.burst(x, y, radius, color);
    }

    // ---------- 近战吸盘（5.2） ----------

    getMeleeTargets() {
        const cfg = BW.CONFIG.melee;
        const player = this.player;
        const left = player.facing > 0 ? player.x : player.x - cfg.rangeX;
        const right = left + cfg.rangeX;
        const top = player.y - cfg.rangeTop;
        const bottom = player.y + cfg.rangeBottom;

        const intersects = (obj) => {
            const b = obj.getBounds();
            return b.right >= left && b.left <= right && b.bottom >= top && b.top <= bottom;
        };

        const targets = [];
        this.enemyGroup.getChildren().forEach((enemy) => {
            if (enemy.active && !enemy.isDying && intersects(enemy)) targets.push(enemy);
        });
        this.crateGroup.getChildren().forEach((crate) => {
            if (crate.active && intersects(crate)) targets.push(crate);
        });
        return targets;
    }

    performMelee(player) {
        const cfg = BW.CONFIG.melee;
        const facing = player.facing;
        const targets = this.getMeleeTargets();

        targets.forEach((target) => {
            if (target.def) {
                // 敌人
                const hit = target.hit(cfg.damage, player.x, {
                    source: 'melee',
                    bypassShield: false
                });
                if (hit !== false && !target.isDying) {
                    target.body.setVelocity(facing * cfg.knockback, -160);
                }
            } else {
                this._hitCrate(target, 1);
            }
        });

        // 吸盘已画在角色手里，直接播放挥击动作，不再叠加程序化吸盘
        player.startMelee();

        BW.SoundMgr.play('melee.swing');
        if (targets.length > 0) BW.SoundMgr.play('melee.hit');
        this.cameras.main.shake(60, 0.0015);
    }

    // ---------- 敌方投掷物 / 洁厕灵 ----------

    // 泛化投掷入口：kind 查表决定投掷物类，参数来自 owner.def.projectile
    spawnEnemyProjectile(kind, x, y, owner, target) {
        const Cls = BW.Projectiles.get(kind);
        if (!Cls) return null;

        const group = this[Cls.poolKey] || this.enemyBulletGroup;
        const p = group.get(0, 0);
        if (!p) return null;

        p.launch(x, y, owner, target);
        BW.SoundMgr.play('enemy.throw');
        return p;
    }

    throwCleaner(player) {
        const bottle = this.bottleGroup.get();
        if (!bottle) return false;
        bottle.throwAt(player.x + player.facing * 36, player.y - 90, player.facing);
        return true;
    }

    cleanerExplode(x, y) {
        const cfg = BW.CONFIG.cleaner;

        this.enemyGroup.getChildren().forEach((enemy) => {
            if (!enemy.active || enemy.isDying) return;
            const dist = Phaser.Math.Distance.Between(x, y, enemy.x, enemy.y - 40);
            if (dist > cfg.explodeRadius) return;

            enemy.hit(cfg.damage, x, {
                impactY: y,
                source: 'cleaner',
                bypassShield: y < enemy.y - 70
            });
            if (enemy.active && !enemy.isDying) {
                const dir = enemy.x >= x ? 1 : -1;
                enemy.body.setVelocity(dir * cfg.knockback, -220);
            }
        });

        this.crateGroup.getChildren().slice().forEach((crate) => {
            if (!crate.active) return;
            const dist = Phaser.Math.Distance.Between(x, y, crate.x, crate.y);
            if (dist <= cfg.explodeRadius + 20) this._hitCrate(crate, 99);
        });

        this._showBurst(x, y, cfg.explodeRadius, 0x22c55e);
        this.cameras.main.shake(180, 0.004);
        BW.SoundMgr.play('explode.chem');

        this._createPool(x, y);
    }

    // 腐蚀液池（5.4 / 5.8）：落在爆炸点脚下的那层地面上，多层地形也能贴住
    _createPool(x, atY) {
        const cfg = BW.CONFIG.cleaner;

        if (this.pools.length >= cfg.maxPools) {
            const oldest = this.pools.shift();
            oldest.gfx.destroy();
            oldest.timer.remove();
        }

        const y = atY != null ? atY + 6 : this.level.groundY - 14;
        const gfx = this.add.rectangle(x, y, cfg.poolRadius * 2, 28, 0x22c55e, 0.35)
            .setDepth(6)
            .setStrokeStyle(2, 0x86efac, 0.6);
        BW.SoundMgr.play('cleaner.pool');

        const timer = this.time.addEvent({
            delay: cfg.poolTickMs,
            loop: true,
            callback: () => {
                let hitAny = false;
                this.enemyGroup.getChildren().forEach((enemy) => {
                    if (!enemy.active || enemy.isDying) return;
                    if (Math.abs(enemy.x - x) > cfg.poolRadius) return;
                    if (Math.abs(enemy.y - y) > 110) return;
                    enemy.hit(cfg.poolDamage, x, {
                        impactY: y,
                        source: 'special',
                        silent: true,
                        bypassShield: true
                    });
                    hitAny = true;
                });
                if (hitAny) BW.SoundMgr.play('cleaner.pool', { gain: 0.6 });
            }
        });

        const pool = { gfx, timer };
        this.pools.push(pool);

        this.time.delayedCall(cfg.poolMs, () => {
            const index = this.pools.indexOf(pool);
            if (index >= 0) this.pools.splice(index, 1);
            gfx.destroy();
            timer.remove();
        });
    }

    _clearPools() {
        this.pools.forEach((pool) => {
            pool.gfx.destroy();
            pool.timer.remove();
        });
        this.pools = [];
    }

    _oneWayProcess(player) {
        if (this.time.now < this.oneWayIgnoreUntil) return false;
        // 只在落地/下落时记录，避免向上穿越平台时误判为站立
        if (player.body.velocity.y >= 0) {
            player.groundOneWayTime = this.time.now;
        }
        return true;
    }

    _setupDebugToggle() {
        this.input.keyboard.addCapture(Phaser.Input.Keyboard.KeyCodes.F1);
        this.input.keyboard.on('keydown-F1', () => {
            const world = this.physics.world;
            if (!world.debugGraphic) world.createDebugGraphic();
            world.drawDebug = !world.drawDebug;
            if (!world.drawDebug) world.debugGraphic.clear();
        });
    }

    _updateCheckpoint() {
        this.level.checkpoints.forEach((cp) => {
            if (this.player.x >= cp.x && cp.x > this.lastCheckpoint.x) {
                this.lastCheckpoint = cp;
                // 精英兵掉落上限按检查点重置（5.7）
                this.eliteDropped.clear();
                this._ensureCheckpointChests(cp);
                BW.SoundMgr.play('checkpoint');
            }
        });
    }

    // Boss 入口补给箱到达 CP5 时出现（不依赖重生）
    _ensureCheckpointChests(cp) {
        this._forEachCheckpointMech(cp, false);
    }

    _updateBossHint() {
        if (this.bossHintShown) return;
        if (this.player.x < this.level.boss.arenaLeft) return;
        this.bossHintShown = true;
        BW.SoundMgr.play('boss.intro');

        const hint = this.add.text(
            this.cameras.main.width / 2,
            150,
            'Boss 广场 · 塔吊吊厕所（M4 接入）',
            {
                fontFamily: 'Microsoft YaHei, sans-serif',
                fontSize: '30px',
                color: '#fde68a'
            }
        ).setOrigin(0.5).setScrollFactor(0).setDepth(50);

        this.tweens.add({
            targets: hint,
            alpha: 0,
            delay: 2200,
            duration: 700,
            onComplete: () => hint.destroy()
        });
    }

    onPlayerFall() {
        this.player.playDeath();
        this._loseLife();
    }

    // 一碰即死：扣 1 命 → 原地复活（保留场上敌人），带无敌闪烁与敌人短暂停火
    _loseLife() {
        if (this.isEnding || this.pendingRespawn) return;

        // 调试无限命（URL ?infinite=1 或配置 debug.infiniteLives）：
        // 不扣命、保持满心，照常走复活流程，永不触发 game over（供流程测试玩通全关）
        const infiniteLives = BW.CONFIG.debug.infiniteLives
            || /(?:\?|&)infinite=1(?:&|$)/.test(window.location.search);
        const lives = infiniteLives
            ? BW.CONFIG.player.maxLives
            : this.registry.get('lives') - 1;
        this.registry.set('lives', lives);

        this.cameras.main.shake(180, 0.006);

        if (lives <= 0) {
            this._finish(false);
            return;
        }

        this.pendingRespawn = true;
        this.time.delayedCall(BW.CONFIG.player.deathAnimMs, () => {
            if (this.isEnding) return;

            // Metal Slug 式：在最近站稳处原地复活，不重置敌人
            const point = this._resolveRespawnPoint();
            // 镜头先对齐复活点再播登场演出：攀爬段镜头只向上推进，死亡时镜头停在高处，
            // 不回拉的话复活点在画面下方，整段便便空降 + 复活全部看不见（死亡循环成因之一）
            BW.CameraMgr.snapTo(this.player, point.x, point.y);
            // 便便空降登场演出（与开场同一套）；演出全程敌人停火，站定后才真正复活。
            // keepBodyUntilLand：躺平的尸体保持可见到便便砸地再隐藏，与倒地表衔接成完整演出
            BW.Entrance.play(this, point.x, point.y, () => {
                if (this.isEnding) return;
                this.pendingRespawn = false;
                // 演出结束再叠加复生宽限，从交还操作那一刻起算
                this.enemyFreezeUntil = this.time.now + BW.CONFIG.player.respawnEnemyFreezeMs;
                this.player.respawn(point.x, point.y, this.time.now);
                this._refreshCheckpointChests();
            }, true);
        });
    }

    onEnemyKilled(enemy, opts) {
        opts = opts || {};
        let points = enemy.def.score || 100;

        if (opts.source === 'cleaner' || opts.source === 'special') {
            points = 150;
        }
        if (enemy.elite) {
            points = BW.CONFIG.enemy.eliteScore;
            this._dropEliteLoot(enemy);
        }

        this.addScore(points);
        BW.SoundMgr.play(enemy.def.heavy ? 'enemy.die.mech' : 'enemy.die.flesh');
        this._showScorePopup(enemy.x, enemy.y - 90, points);
    }

    showBlockPopup(x, y) {
        const text = this.add.text(x, y, '叮', {
            fontFamily: 'Microsoft YaHei, sans-serif',
            fontSize: '22px',
            color: '#93c5fd'
        }).setOrigin(0.5).setDepth(40);

        this.tweens.add({
            targets: text,
            y: y - 30,
            alpha: 0,
            duration: 400,
            onComplete: () => text.destroy()
        });
    }

    addScore(points) {
        this.registry.set('score', (this.registry.get('score') || 0) + points);
    }

    _showScorePopup(x, y, points) {
        const popup = this.add.text(x, y, '+' + points, {
            fontFamily: 'Microsoft YaHei, Segoe UI, sans-serif',
            fontSize: '20px',
            color: '#fbbf24'
        }).setOrigin(0.5).setDepth(40);

        this.tweens.add({
            targets: popup,
            y: y - 40,
            alpha: 0,
            duration: BW.CONFIG.enemy.scorePopupDurationMs,
            ease: 'Quad.easeOut',
            onComplete: () => popup.destroy()
        });
    }

    // 敌人贴脸 / 身后刷出时的 "!" 预警（配合入场宽限，给玩家反应窗口）
    showSpawnAlert(x, y) {
        const alert = this.add.text(x, y, '!', {
            fontFamily: 'Consolas, monospace',
            fontSize: '30px',
            fontStyle: 'bold',
            color: '#f87171',
            stroke: '#0f172a',
            strokeThickness: 5
        }).setOrigin(0.5).setDepth(40);

        this.tweens.add({
            targets: alert,
            y: y - 34,
            scale: 1.25,
            alpha: 0,
            duration: 850,
            ease: 'Quad.easeOut',
            onComplete: () => alert.destroy()
        });
    }

    _finish(victory) {
        if (this.isEnding) return;
        this.isEnding = true;
        if (victory) {
            BW.Music.play('bgm-clear', { loop: false, volume: 0.5, fadeMs: 400 });
        } else {
            BW.Music.stop(400);
        }
        BW.SoundMgr.play(victory ? 'victory' : 'defeat');

        const score = this.registry.get('score');
        const highScore = BW.Save.setHighScore(score);
        this.registry.set('highScore', highScore);

        this.player.setVelocity(0, 0);
        this.player.anims.stop();

        this.cameras.main.fadeOut(220, 0, 0, 0);
        this.time.delayedCall(240, () => {
            // GameScene 的 shutdown 钩子会停止 HudScene
            this.scene.start('ResultScene', { score, highScore, victory });
        });
    }
};
