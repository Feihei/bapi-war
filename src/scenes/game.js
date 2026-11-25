/*
 * Game：关卡主场景（M2 战斗）
 * 已接入：地形碰撞、主角移动/跳跃/四种射击方向、相机推进、检查点、
 * 坠落/碰敌一碰即死、敌人状态机与重置、击杀计分、HUD、碰撞箱调试。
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

        this.registry.set('lives', BW.CONFIG.player.maxLives);
        this.registry.set('score', 0);
        this.registry.set('cleanerAmmo', 10);

        this.physics.world.setBounds(0, 0, level.worldWidth, level.worldHeight);

        this.inputMgr = new BW.InputMgr(this);

        this._createBackdrop();
        this._createPlatforms();
        this._createCheckpointMarkers();

        this.bullets = this.physics.add.group({
            classType: BW.Bullet,
            maxSize: BW.CONFIG.bullet.maxAlive,
            runChildUpdate: true
        });

        this.enemyGroup = this.physics.add.group({
            runChildUpdate: true
        });

        this.player = new BW.Player(
            this,
            level.spawnX + 80,
            level.groundY,
            this.bullets
        );

        this._spawnEnemies();
        this._setupCollisions();
        BW.CameraMgr.setup(this, level.worldWidth, level.worldHeight);
        BW.CameraMgr.snapTo(this.player);

        this._setupDebugToggle();
        this.scene.launch('HudScene');

        this.cameras.main.fadeIn(260, 0, 0, 0);
        this.events.once('shutdown', () => {
            this.scene.stop('HudScene');
        });
    }

    update(time, delta) {
        if (this.isEnding) return;

        this.inputMgr.update();
        this.player.update(this.inputMgr.intent, delta, time);
        BW.CameraMgr.update(this.player, delta);

        this._updateCheckpoint();
    }

    _createBackdrop() {
        const cam = this.cameras.main;

        // 固定天空
        const sky = this.add.graphics().setScrollFactor(0).setDepth(-100);
        sky.fillGradientStyle(0x0e1626, 0x1c2a3d, 0x090e16, 0x121a26, 1);
        sky.fillRect(0, 0, cam.width, cam.height);

        // 远景楼群（视差 0.3）
        const g = this.add.graphics().setScrollFactor(0.3).setDepth(-60);
        const base = this.level.groundY - 8;
        const colors = [0x162132, 0x1a2739, 0x131e2c];
        for (let i = 0; i < 120; i++) {
            const x = i * 130 + (i * 47) % 70;
            const w = 80 + (i * 37) % 100;
            const h = 120 + (i * 61) % 240;
            g.fillStyle(colors[i % colors.length], 1);
            g.fillRect(x, base - h, w, h);
        }

        // 分段标识
        const zones = [
            { x: 80, label: 'S1 城中村街道' },
            { x: 3280, label: 'S2 菜市场屋顶' },
            { x: 6480, label: 'S3 公厕广场' }
        ];
        zones.forEach((zone) => {
            this.add.text(zone.x, 200, zone.label, {
                fontFamily: 'Microsoft YaHei, sans-serif',
                fontSize: '40px',
                color: '#ffffff'
            }).setAlpha(0.14).setDepth(-40);
        });
    }

    _createPlatforms() {
        this.solidGroup = this.physics.add.staticGroup();
        this.oneWayGroup = this.physics.add.staticGroup();

        const palette = {
            street: { body: 0x39424f, top: 0x5a6676 },
            roof: { body: 0x453729, top: 0x7b6146 },
            plaza: { body: 0x35454c, top: 0x5f7d88 },
            oneWay: { body: 0x6d5539, top: 0x9c7c53 }
        };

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
            this.add.rectangle(x, this.level.groundY - 34, 4, 68, 0x64748b).setDepth(8);
            const flag = this.add.rectangle(x + 18, this.level.groundY - 62, 32, 20, 0xfbbf24)
                .setOrigin(0, 0.5).setDepth(8).setAlpha(0.8);

            this.add.text(x - 8, this.level.groundY - 92, cp.id.toUpperCase(), {
                fontFamily: 'Consolas, monospace',
                fontSize: '14px',
                color: '#94a3b8'
            }).setDepth(8).setAlpha(0.8).setOrigin(0, 1);

            flag.setAlpha(0.85);
        });
    }

    _spawnEnemies() {
        const placements = this.level.enemyPlacements || [];
        placements.forEach((placement) => {
            let enemy = null;
            if (placement.type === 'debtCollector') {
                enemy = new BW.DebtCollector(this, placement.x, this.level.groundY, placement);
            }
            if (enemy) {
                this.enemyGroup.add(enemy);
            }
        });
    }

    // 策划案 6.3：重生后该段敌人按初始配置重置（M2 直接重置全关，触发式刷兵在 M3 接入）
    _resetEnemies() {
        this.enemyGroup.clear(true, true);
        this._spawnEnemies();
    }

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
        this.physics.add.collider(this.enemyGroup, this.oneWayGroup);

        const explodeBullet = (bullet) => {
            if (bullet.active) bullet.explode();
        };
        this.physics.add.collider(this.bullets, this.solidGroup, explodeBullet);
        this.physics.add.collider(this.bullets, this.oneWayGroup, explodeBullet);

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
    }

    _onPlayerTouchEnemy(player, enemy) {
        if (this.isEnding || this.pendingRespawn || player.isDead) return;
        if (!enemy.active || enemy.isDying) return;
        if (this.time.now < player.invincibleUntil) return;

        player.isDead = true;
        player.setVelocity(0, 0);
        this._loseLife();
    }

    _onBulletHitEnemy(bullet, enemy) {
        if (!bullet.active || bullet._state === 'explode') return;
        if (!enemy.active || enemy.isDying) return;

        enemy.hit(bullet.weapon.damage, bullet.x);
        bullet.explode();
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
            }
        });
    }

    onPlayerFall() {
        this.player.isDead = true;
        this._loseLife();
    }

    // 一碰即死：扣 1 命 → 清空该段敌人 → 回最近检查点（带 1.5s 无敌闪烁）
    _loseLife() {
        if (this.isEnding || this.pendingRespawn) return;

        const lives = this.registry.get('lives') - 1;
        this.registry.set('lives', lives);

        BW.SoundMgr.play('bump');
        this.cameras.main.shake(180, 0.006);

        if (lives <= 0) {
            this._finish(false);
            return;
        }

        this.pendingRespawn = true;
        this.time.delayedCall(BW.CONFIG.enemy.respawnDelayMs, () => {
            this.pendingRespawn = false;
            if (this.isEnding) return;

            this._resetEnemies();
            this.player.respawn(
                this.lastCheckpoint.x + 60,
                this.level.groundY,
                this.time.now
            );
            // 重生清空特殊便便，洁厕灵恢复 10 瓶（策划案 6.3）
            this.player.weapon = BW.DATA.weapons.normal;
            this.registry.set('cleanerAmmo', 10);
            BW.CameraMgr.snapTo(this.player);
        });
    }

    onEnemyKilled(enemy) {
        const points = enemy.def.score || 100;
        this.addScore(points);
        BW.SoundMgr.play('explode');
        this._showScorePopup(enemy.x, enemy.y - 90, points);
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

    _finish(victory) {
        if (this.isEnding) return;
        this.isEnding = true;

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
