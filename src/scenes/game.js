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

        // 掉落 / 破坏记录：木箱与宝箱不复活（Boss 入口补给除外）
        this.eliteDropped = new Set();
        this.destroyedCrates = new Set();
        this.destroyedChests = new Set();
        this.pools = [];
        this.bossHintShown = false;

        this.registry.set('lives', BW.CONFIG.player.maxLives);
        this.registry.set('score', 0);
        this.registry.set('cleanerAmmo', BW.CONFIG.cleaner.initial);
        this.registry.set('weaponId', 'normal');
        this.registry.set('weaponAmmo', -1);
        this.registry.set('sodaRemain', 0);
        this.registry.set('laxRemain', 0);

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

        this.enemyGroup = this.physics.add.group({ runChildUpdate: true });
        this.enemyBulletGroup = this.physics.add.group({
            maxSize: BW.CONFIG.enemy.mopMaxAlive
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

        this.player = new BW.Player(
            this,
            level.spawnX + 80,
            level.groundY,
            this.bullets
        );

        this._initSpawnGroups();
        this._createCrates();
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
        this._updateSpawnGroups();
        this._updateBossHint();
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

        // Boss 占位（M4 接入战斗）
        const boss = this.level.boss;
        this.add.rectangle(boss.x, this.level.groundY - 130, 240, 260, 0xe2e8f0, 0.9)
            .setDepth(9).setStrokeStyle(6, 0x94a3b8);
        this.add.rectangle(boss.x, this.level.groundY - 250, 200, 90, 0xf1f5f9)
            .setDepth(9).setStrokeStyle(5, 0x94a3b8);
        this.add.text(boss.x, this.level.groundY - 300, '巨型抽水马桶（M4）', {
            fontFamily: 'Microsoft YaHei, sans-serif',
            fontSize: '26px',
            color: '#e2e8f0'
        }).setOrigin(0.5).setDepth(9).setAlpha(0.85);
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
            this.add.rectangle(x + 18, this.level.groundY - 62, 32, 20, 0xfbbf24)
                .setOrigin(0, 0.5).setDepth(8).setAlpha(0.8);

            this.add.text(x - 8, this.level.groundY - 92, cp.id.toUpperCase(), {
                fontFamily: 'Consolas, monospace',
                fontSize: '14px',
                color: '#94a3b8'
            }).setDepth(8).setAlpha(0.8).setOrigin(0, 1);
        });
    }

    // ---------- 触发器刷兵（策划案 6.4） ----------

    _initSpawnGroups() {
        this.spawnGroups = (this.level.spawnGroups || []).map((g) => ({
            id: g.id,
            triggerX: g.triggerX,
            placements: g.enemies || [],
            state: 'pending',
            enemies: []
        }));
    }

    _updateSpawnGroups() {
        // 同时只允许一个组处于激活状态，清空后解锁下一组
        const active = this.spawnGroups.find((g) => g.state === 'active');
        if (active) {
            const cleared = active.enemies.every((e) => e.isDying || !e.active);
            if (cleared) active.state = 'cleared';
            return;
        }

        const next = this.spawnGroups.find((g) => g.state === 'pending');
        if (!next) return;
        if (this.player.x < next.triggerX - 40) return;

        this._spawnGroup(next);
    }

    _spawnGroup(group) {
        group.state = 'active';
        group.enemies = [];

        group.placements.forEach((placement, index) => {
            const enemy = this._createEnemy(placement);
            if (!enemy) return;

            enemy.spawnGroupId = group.id;
            enemy.dropKey = group.id + '#' + index;
            group.enemies.push(enemy);
            this.enemyGroup.add(enemy);
        });
    }

    _createEnemy(placement) {
        const y = placement.y != null ? placement.y : this.level.groundY;
        const Cls = BW.EnemyTypes.get(placement.type);
        return Cls ? new Cls(this, placement.x, y, placement) : null;
    }

    // 重生：清空场上敌人与敌方投掷物，按检查点重置本段刷兵
    _resetEnemies() {
        this.enemyGroup.clear(true, true);
        this.enemyBulletGroup.clear(true, true);
        this.boomerangGroup.clear(true, true);
        this.bottleGroup.clear(true, true);
        this.pickupGroup.clear(true, true);
        this._clearPools();

        const cpX = this.lastCheckpoint.x;
        this.spawnGroups.forEach((g) => {
            g.enemies = [];
            g.state = g.triggerX < cpX - 200 ? 'cleared' : 'pending';
        });
    }

    // ---------- 木箱与特殊宝箱（策划案 6.5） ----------

    _createCrates() {
        (this.level.crates || []).forEach((c) => {
            if (this.destroyedCrates.has(c.id)) return;
            this._createCrate(c);
        });
        (this.level.chests || []).forEach((c) => {
            if (this.destroyedChests.has(c.id)) return;
            if (c.checkpoint && c.checkpoint !== this.lastCheckpoint.id) return;
            this._createCrate(c);
        });
    }

    _createCrate(data) {
        const isChest = data.kind !== 'crate' || data.content;
        const image = this.add.image(data.x, data.y, isChest ? 'chest' : 'crate')
            .setDepth(12)
            .setScale(1.5);
        this.crateGroup.add(image);

        image.crateData = data;
        image.isChest = isChest;
        image.hp = 1;

        if (isChest) {
            this.tweens.add({
                targets: image,
                alpha: { from: 1, to: 0.72 },
                duration: 900,
                yoyo: true,
                repeat: -1,
                ease: 'Sine.easeInOut'
            });
        }
    }

    _hitCrate(crate, damage) {
        if (!crate.active || crate.broken) return;

        crate.hp -= damage;
        if (crate.hp > 0) {
            crate.setTintFill(0xffffff);
            this.time.delayedCall(60, () => {
                if (crate.active) crate.clearTint();
            });
            return;
        }

        crate.broken = true;
        const data = crate.crateData;

        if (crate.isChest) {
            this.destroyedChests.add(data.id);
            this.addScore(BW.CONFIG.crate.chestScore);
            this._showScorePopup(crate.x, crate.y - 40, BW.CONFIG.crate.chestScore);
            this._spawnPickup(data.content, crate.x, crate.y - 30, data.contentAmount);
            this._showBurst(crate.x, crate.y, 60, 0xfbbf24);
        } else {
            this.destroyedCrates.add(data.id);
            this.addScore(BW.CONFIG.crate.score);
            this._showScorePopup(crate.x, crate.y - 40, BW.CONFIG.crate.score);
            this._showBurst(crate.x, crate.y, 46, 0x92400e);
        }

        BW.SoundMgr.play('explode');
        crate.destroy();
    }

    // 检查点补给宝箱随 CP5 重生刷新（5.7）
    _refreshCheckpointChests() {
        (this.level.chests || []).forEach((c) => {
            if (c.checkpoint !== this.lastCheckpoint.id) return;
            if (!this.destroyedChests.has(c.id)) return;
            this.destroyedChests.delete(c.id);
            this._createCrate(c);
        });
    }

    // ---------- 掉落物（策划案 5.7） ----------

    _spawnPickup(type, x, y, amount) {
        if (!type) return;

        // 场上最多 1 个未拾取增益
        const existing = this.pickupGroup.getChildren().filter((p) => p.active);
        while (existing.length >= BW.CONFIG.pickup.maxOnField) {
            existing.shift().collect();
        }

        let pickup = this.pickupGroup.get();
        if (!pickup) return;
        pickup.spawn(x, y, type, amount);
    }

    _collectPickup(pickup) {
        if (!pickup.active) return;
        const type = pickup.pickupType;
        const cfg = BW.CONFIG;

        if (type === 'red' || type === 'blue' || type === 'green' || type === 'gold') {
            this.player.applyWeaponPickup(type, pickup.amount);
            this.addScore(type === 'gold' ? 400 : 200);
        } else if (type === 'soda' || type === 'laxative') {
            this.player.applyBuff(type);
            this.addScore(200);
        } else if (type === 'cleanerRefill') {
            const ammo = this.registry.get('cleanerAmmo') || 0;
            if (ammo >= cfg.cleaner.max) {
                this.addScore(100);
            } else {
                this.registry.set('cleanerAmmo', Math.min(cfg.cleaner.max, ammo + cfg.cleaner.refill));
                BW.SoundMgr.play('pickup');
            }
        }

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
        this.physics.add.collider(this.enemyGroup, this.oneWayGroup);
        this.physics.add.collider(this.player, this.crateGroup);
        this.physics.add.collider(this.enemyGroup, this.crateGroup);

        const explodeBullet = (bullet) => {
            if (bullet.active) bullet.explode();
        };
        this.physics.add.collider(this.bullets, this.solidGroup, explodeBullet);
        this.physics.add.collider(this.bullets, this.oneWayGroup, explodeBullet);
        this.physics.add.collider(this.bullets, this.crateGroup, (bullet, crate) => {
            if (bullet.active && bullet._state !== 'explode') {
                this._hitCrate(crate, bullet.weapon.damage);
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
        this.physics.add.overlap(
            this.player,
            this.pickupGroup,
            (player, pickup) => this._collectPickup(pickup),
            null,
            this
        );
    }

    _onPlayerTouchEnemy(player, enemy) {
        if (!enemy.active || enemy.isDying) return;
        this._onPlayerHit();
    }

    _onPlayerHit() {
        if (this.isEnding || this.pendingRespawn || this.player.isDead) return;
        if (this.time.now < this.player.invincibleUntil) return;

        this.player.isDead = true;
        this.player.setVelocity(0, 0);
        this._loseLife();
    }

    _onBulletHitEnemy(bullet, enemy) {
        if (!bullet.active || bullet._state === 'explode') return;
        if (!enemy.active || enemy.isDying) return;
        if (!bullet.registerHit(enemy)) return;

        const weapon = bullet.weapon;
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

    // 特殊便便范围 / 状态效果（5.3）
    _applyWeaponEffects(hitEnemy, bullet) {
        const weapon = bullet.weapon;
        const x = bullet.x;
        const y = bullet.y;
        const enemies = this.enemyGroup.getChildren()
            .filter((e) => e.active && !e.isDying);

        if (weapon.explodeRadius) {
            const radius = weapon.explodeRadius;

            enemies.forEach((enemy) => {
                if (enemy === hitEnemy) return;
                const centerY = enemy.y - 40;
                if (Phaser.Math.Distance.Between(x, y, enemy.x, centerY) > radius) return;

                enemy.hit(weapon.damage, x, {
                    impactY: y,
                    source: 'special',
                    bypassShield: y < enemy.y - 70
                });
                // 红火便：对上方单位额外 2 点（5.3）
                if (weapon.id === 'red' && centerY < y && enemy.active && !enemy.isDying) {
                    enemy.takeDamage(2, x, { silent: true });
                }
                if (weapon.slowFactor) {
                    enemy.applySlow(weapon.slowFactor, weapon.slowMs);
                }
            });

            if (weapon.id === 'red' && hitEnemy.active && !hitEnemy.isDying && hitEnemy.y - 40 < y) {
                hitEnemy.takeDamage(2, x, { silent: true });
            }
            if (weapon.slowFactor && hitEnemy.active && !hitEnemy.isDying) {
                hitEnemy.applySlow(weapon.slowFactor, weapon.slowMs);
            }

            this._showBurst(x, y, radius, this._weaponColor(weapon.id));
            this.cameras.main.shake(90, 0.002);
        }

        if (weapon.splashWidth) {
            const halfW = weapon.splashWidth / 2;
            const halfH = weapon.splashHeight / 2;

            enemies.forEach((enemy) => {
                if (Math.abs(enemy.x - x) > halfW) return;
                if (Math.abs((enemy.y - 40) - y) > halfH) return;

                if (enemy !== hitEnemy) {
                    enemy.hit(weapon.damage, x, { impactY: y, source: 'special' });
                }
                if (enemy.active && !enemy.isDying) {
                    enemy.applyDot(weapon.dotPerSecond, weapon.dotMs);
                }
            });

            this._showBurst(x, y, halfW, 0x86efac);
        }
    }

    _weaponColor(id) {
        return {
            red: 0xff7a45,
            blue: 0x7dd3fc,
            green: 0x86efac,
            gold: 0xffe066
        }[id] || 0xfbbf24;
    }

    _showBurst(x, y, radius, color) {
        const circle = this.add.circle(x, y, Math.max(20, radius * 0.6), color, 0.45)
            .setDepth(35);
        this.tweens.add({
            targets: circle,
            radius: radius,
            alpha: 0,
            duration: 260,
            ease: 'Quad.easeOut',
            onComplete: () => circle.destroy()
        });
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

        BW.SoundMgr.play('bump');
        this.cameras.main.shake(60, 0.0015);
    }

    // ---------- 敌方投掷物 / 洁厕灵 ----------

    spawnEnemyMop(x, y, facing, def) {
        const mop = this.enemyBulletGroup.get(x, y, 'enemy-mop');
        if (!mop) return;

        mop.setActive(true);
        mop.setVisible(true);
        mop.enableBody(true, x, y, true, true);
        mop.setDepth(24);
        mop.setScale(1.2);
        mop.setAngle(0);

        mop.body.setAllowGravity(true);
        mop.body.setSize(24, 34, true);
        mop.body.setVelocity(
            facing * (def.throwSpeedX || 300),
            def.throwSpeedY || -420
        );
        mop.setAngularVelocity(facing * 300);

        this.time.delayedCall(BW.CONFIG.enemy.mopLifeMs, () => {
            if (mop.active) mop.disableBody(true, true);
        });
    }

    // 建筑设计师的回旋丁字尺（策划案 7.1）；targetX/Y 用于朝玩家瞄准
    spawnEnemyBoomerang(x, y, dir, owner, targetX, targetY) {
        const ruler = this.boomerangGroup.get(0, 0);
        if (!ruler) return null;
        ruler.throwAt(x, y, dir, owner, targetX, targetY);
        return ruler;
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
        BW.SoundMgr.play('explode');

        this._createPool(x);
    }

    // 腐蚀液池（5.4 / 5.8）
    _createPool(x) {
        const cfg = BW.CONFIG.cleaner;

        if (this.pools.length >= cfg.maxPools) {
            const oldest = this.pools.shift();
            oldest.gfx.destroy();
            oldest.timer.remove();
        }

        const y = this.level.groundY - 14;
        const gfx = this.add.rectangle(x, y, cfg.poolRadius * 2, 28, 0x22c55e, 0.35)
            .setDepth(6)
            .setStrokeStyle(2, 0x86efac, 0.6);

        const timer = this.time.addEvent({
            delay: cfg.poolTickMs,
            loop: true,
            callback: () => {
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
                });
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
            }
        });
    }

    // Boss 入口补给箱到达 CP5 时出现（不依赖重生）
    _ensureCheckpointChests(cp) {
        (this.level.chests || []).forEach((c) => {
            if (c.checkpoint !== cp.id) return;
            if (this.destroyedChests.has(c.id)) return;

            const exists = this.crateGroup.getChildren().some(
                (img) => img.active && img.crateData && img.crateData.id === c.id
            );
            if (!exists) this._createCrate(c);
        });
    }

    _updateBossHint() {
        if (this.bossHintShown) return;
        if (this.player.x < this.level.boss.arenaLeft) return;
        this.bossHintShown = true;

        const hint = this.add.text(
            this.cameras.main.width / 2,
            150,
            'Boss 广场 · 巨型抽水马桶（M4 接入）',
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
        this.player.isDead = true;
        this._loseLife();
    }

    // 一碰即死：扣 1 命 → 清空本段敌人 → 回最近检查点（带 1.5s 无敌闪烁）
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
            this._refreshCheckpointChests();
            BW.CameraMgr.snapTo(this.player);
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
        BW.SoundMgr.play('explode');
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
