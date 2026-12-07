/*
 * 主角（策划案 4.3 / 4.4 / 5.x）
 * 移动加速度、跳跃（土狼时间 / 跳跃缓冲 / 松键截断）、
 * 水平 / 向上 / 空中向下 / 坐地水平四种射击方向；
 * 特殊便便弹药、近战自动切换、洁厕灵投掷、巴豆汽水 / 开塞露限时增益。
 */
BW.Player = class Player extends Phaser.Physics.Arcade.Sprite {
    constructor(scene, x, y, bullets) {
        super(scene, x, y, 'player-poses', 0);
        const cfg = BW.CONFIG.player;

        scene.add.existing(this);
        scene.physics.add.existing(this);

        this.setOrigin(0.5, cfg.footBaseline / 256);
        this.setScale(cfg.scale);
        this.setDepth(20);

        this.body.setSize(cfg.bodyWidth, cfg.bodyHeight);
        this.body.setOffset(
            (256 - cfg.bodyWidth) / 2,
            cfg.footBaseline - cfg.bodyHeight
        );
        this.body.setMaxVelocity(2000, BW.CONFIG.maxFallSpeed);
        this.body.setCollideWorldBounds(false);

        this.bullets = bullets;
        this.registry = scene.registry;
        this.weapon = BW.DATA.weapons.normal;
        this.weaponId = 'normal';
        this.specialAmmo = 0;
        this.facing = 1;
        this.aim = 'side';

        this.fireCooldown = 0;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.jumpCutDone = false;

        this.meleeNeedsRelease = false;
        this.meleeUntil = 0;
        this.throwCooldown = 0;
        this.sodaUntil = 0;
        this.laxUntil = 0;

        this.groundOneWayTime = -Infinity;
        this.invincibleUntil = 0;
        // 落地音判定：记录上一帧是否在地面与下落速度
        this._wasOnGround = false;
        this._fallVy = 0;
        // 移动速度倍率（场景转场时让主角冲出画面用）
        this.speedScale = 1;
        // 水泥泥浆减速（不致死，踩上去挪不动）
        this.slowUntil = 0;
        this.slowFactor = 1;
        this.isDead = false;
        this.isHurt = false;
        this.shootUntil = 0;

        this._syncWeaponRegistry();
    }

    update(intent, delta, time) {
        if (this.isDead || this.isHurt) return;

        const cfg = BW.CONFIG.player;
        const body = this.body;
        const dt = delta / 1000;
        const onGround = body.blocked.down || body.touching.down;

        // 从空中落地且下落速度足够时播落地音
        if (onGround) {
            if (!this._wasOnGround && this._fallVy > 260) BW.SoundMgr.play('player.land');
            this._fallVy = 0;
        } else {
            this._fallVy = Math.max(this._fallVy, body.velocity.y);
        }
        this._wasOnGround = onGround;

        this._updateHorizontal(intent, dt);

        if (onGround) {
            this.coyoteTimer = cfg.coyoteMs;
        } else {
            this.coyoteTimer = Math.max(0, this.coyoteTimer - delta);
        }

        if (intent.jumpPressed) {
            this.jumpBufferTimer = cfg.jumpBufferMs;
        } else {
            this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - delta);
        }

        this._updateJump(intent, onGround, time);
        this._updateAim(intent, onGround);
        this._syncPoseScale();
        this._updateAnimation(onGround);
        this._updateAttack(intent, delta);
        this._updateThrow(intent, delta);
        this._updateBuffs(time);

        this._updateBlink(time);
        this._checkFallOut();
    }

    _updateHorizontal(intent, dt) {
        const cfg = BW.CONFIG.player;
        const body = this.body;

        // 坐地时用挪屁股速度，与 4 帧屈膝循环的节奏匹配
        const onGround = body.blocked.down || body.touching.down;
        const slow = this.scene.time.now < this.slowUntil ? this.slowFactor : 1;
        const speed = cfg.moveSpeed * slow * this.speedScale
            * (this.aim === 'sit' && onGround ? cfg.sitMoveScale : 1);
        let targetVx = 0;
        if (intent.left && !intent.right) {
            targetVx = -speed;
            this.facing = -1;
        } else if (intent.right && !intent.left) {
            targetVx = speed;
            this.facing = 1;
        }
        this.setFlipX(this.facing < 0);

        const rate = targetVx === 0 ? cfg.decel : cfg.accel;
        const diff = targetVx - body.velocity.x;
        const maxDelta = rate * dt;
        body.setVelocityX(
            Math.abs(diff) <= maxDelta ? targetVx : body.velocity.x + Math.sign(diff) * maxDelta
        );

        // 世界左右边界（10.6：不可回头由分段墙体实现，M1 先做硬边界）
        const minX = 40;
        const maxX = BW.CONFIG.worldWidth - 40;
        if (this.x < minX) {
            this.x = minX;
            body.velocity.x = Math.max(0, body.velocity.x);
        } else if (this.x > maxX) {
            this.x = maxX;
            body.velocity.x = Math.min(0, body.velocity.x);
        }
    }

    _updateJump(intent, onGround, time) {
        const cfg = BW.CONFIG.player;
        const body = this.body;
        const onOneWay = time - this.groundOneWayTime < 100;

        // 单向平台：下 + 跳 穿落
        if (intent.jumpPressed && intent.aimDown && onOneWay) {
            this.scene.oneWayIgnoreUntil = time + cfg.dropThroughMs;
            this.jumpBufferTimer = 0;
            return;
        }

        if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
            body.setVelocityY(cfg.jumpVelocity);
            this.jumpBufferTimer = 0;
            this.coyoteTimer = 0;
            this.jumpCutDone = false;
            BW.SoundMgr.play('player.jump');
        }

        // 松键截断跳跃
        if (!intent.jumpHeld && !this.jumpCutDone && body.velocity.y < 0) {
            body.setVelocityY(body.velocity.y * cfg.jumpCutFactor);
            this.jumpCutDone = true;
        }
        if (onGround) {
            this.jumpCutDone = false;
        }
    }

    _updateAim(intent, onGround) {
        if (intent.aimUp && onGround) {
            this.aim = 'up';
        } else if (intent.aimDown && !onGround) {
            this.aim = 'down';
        } else if (intent.aimDown && onGround) {
            this.aim = 'sit';
        } else {
            this.aim = 'side';
        }
    }

    _syncPoseScale() {
        const cfg = BW.CONFIG.player;
        this.setScale(cfg.scale);
    }

    _updateAnimation(onGround) {
        const walking = Math.abs(this.body.velocity.x) > 20;
        const now = this.scene.time.now;

        // 近战挥击期间锁定挥击动作
        if (now < this.meleeUntil) {
            if (this.anims.getName() !== 'player-melee' || !this.anims.isPlaying) {
                this.play('player-melee', true);
            }
            return;
        }

        // 起跳/下落用 H3 抽出的两张空中帧；缺表时回退原静态帧
        if (!onGround) {
            if (this.scene.textures.exists('player-jump')) {
                this.anims.stop();
                this.setTexture('player-jump');
                this.setFrame(this.body.velocity.y < 0 ? 0 : 1);
            } else {
                this._staticPose(0);
            }
            return;
        }
        if (this.aim === 'sit') {
            // 坐地移动播交替屈膝挪屁股循环，静止回坐姿静态帧
            if (walking && this.scene.anims.exists('player-sit-scoot')) {
                if (this.anims.getName() !== 'player-sit-scoot' || !this.anims.isPlaying) {
                    this.play('player-sit-scoot', true);
                }
            } else {
                this._staticPose(2);
            }
            return;
        }
        if (this.aim === 'up' && !walking) {
            this._staticPose(1);
            return;
        }
        if (this._playTimed('player-shoot', this.shootUntil, now)) return;
        if (!walking) {
            if (this.scene.anims.exists('player-idle')) {
                if (this.anims.getName() !== 'player-idle' || !this.anims.isPlaying) {
                    this.play('player-idle', true);
                }
            } else {
                this._staticPose(0);
            }
            return;
        }
        if (this.anims.getName() !== 'player-walk' || !this.anims.isPlaying) {
            this.play('player-walk', true);
        }
    }

    _staticPose(frame) {
        this.anims.stop();
        this.setTexture('player-poses');
        this.setFrame(frame);
    }

    _playTimed(key, until, now) {
        if (now >= until || !this.scene.anims.exists(key)) return false;
        if (this.anims.getName() !== key || !this.anims.isPlaying) {
            this.play(key, true);
        }
        return true;
    }

    // 受击 / 倒地：一碰即死的演出，由 GameScene 控制切换与复生时机
    playHurt() {
        this.isHurt = true;
        this.setVelocity(0, 0);
        BW.SoundMgr.play('player.hurt');
        if (this.scene.anims.exists('player-hurt')) {
            this.play('player-hurt', true);
        } else {
            this._staticPose(0);
        }
    }

    playDeath() {
        this.isDead = true;
        this.isHurt = false;
        this.setVelocity(0, 0);
        BW.SoundMgr.play('player.death');
        if (this.body) this.body.enable = false;
        if (this.scene.anims.exists('player-death')) {
            this.play('player-death', true);
        } else {
            this._staticPose(0);
        }
    }

    // 近战挥击：吸盘横扫（姿势表 3 → 4）
    startMelee() {
        this.anims.stop();
        this.meleeUntil = this.scene.time.now + BW.CONFIG.melee.swingMs;
    }

    // 射键：前方有敌人时自动切换为吸盘挥击（5.2），否则远程射击
    _updateAttack(intent, delta) {
        this.fireCooldown -= delta;

        if (!intent.shootHeld) {
            this.meleeNeedsRelease = false;
            return;
        }
        if (this.fireCooldown > 0 || this.meleeNeedsRelease) return;

        const targets = this.scene.getMeleeTargets ? this.scene.getMeleeTargets() : [];
        if (targets.length > 0) {
            this.scene.performMelee(this);
            this.fireCooldown = BW.CONFIG.melee.cooldownMs;
            this.meleeNeedsRelease = true;
            return;
        }

        this._fire();
        this.fireCooldown = this._fireInterval();
    }

    _fireInterval() {
        const base = this.weapon.fireIntervalMs;
        return this.isSodaActive() ? base / BW.CONFIG.buff.sodaRateMultiplier : base;
    }

    _fire() {
        // 吸盘口位置按主形象逐帧量取（世界坐标 = 源像素 × 0.6）
        const offsets = {
            side: { dx: this.facing * 67, dy: -73, vx: this.facing, vy: 0 },
            up: { dx: this.facing * 26, dy: -118, vx: 0, vy: -1 },
            down: { dx: 0, dy: -40, vx: 0, vy: 1 },
            sit: { dx: this.facing * 57, dy: -37, vx: this.facing, vy: 0 }
        };
        const shot = offsets[this.aim] || offsets.side;

        const bullet = this.bullets.get(this.x + shot.dx, this.y + shot.dy);
        if (!bullet) return;

        const laxative = this.isLaxativeActive();
        const hasAoe = !!(this.weapon.effects && this.weapon.effects.length);
        bullet.fire(
            this.x + shot.dx,
            this.y + shot.dy,
            shot.vx,
            shot.vy,
            this.weapon,
            {
                pierce: laxative ? BW.CONFIG.buff.laxativePierce : 0,
                // 开塞露生效期间特殊便便只保留直击伤害（5.6）
                suppressAoe: laxative && hasAoe
            }
        );
        BW.SoundMgr.play(this.weaponId === 'normal' ? 'fire.normal' : 'fire.' + this.weaponId);
        BW.Effects.muzzle(
            this.x + shot.dx,
            this.y + shot.dy,
            shot.vx,
            shot.vy,
            this.weapon.burstColor
        );
        this.shootUntil = this.scene.time.now + 120;

        this._consumeAmmo();
    }

    _consumeAmmo() {
        if (this.weapon.unlimited) return;

        this.specialAmmo -= 1;
        if (this.specialAmmo <= 0) {
            this._setWeapon('normal', 0);
        } else {
            this._syncWeaponRegistry();
        }
    }

    _updateThrow(intent, delta) {
        this.throwCooldown = Math.max(0, this.throwCooldown - delta);
        if (!intent.throwPressed || this.throwCooldown > 0) return;

        const ammo = this.registry.get('cleanerAmmo') || 0;
        if (ammo <= 0) return;
        if (!this.scene.throwCleaner) return;

        // 同屏最多 3 瓶，池满时不消耗弹药
        const thrown = this.scene.throwCleaner(this);
        if (!thrown) return;

        this.registry.set('cleanerAmmo', ammo - 1);
        this.throwCooldown = BW.CONFIG.cleaner.throwCooldownMs;
        BW.SoundMgr.play('cleaner.throw');
    }

    _updateBuffs(time) {
        this.registry.set('sodaRemain', Math.max(0, this.sodaUntil - time));
        this.registry.set('laxRemain', Math.max(0, this.laxUntil - time));
    }

    isSodaActive() {
        return this.scene.time.now < this.sodaUntil;
    }

    isLaxativeActive() {
        return this.scene.time.now < this.laxUntil;
    }

    // 巴豆汽水 / 开塞露：不叠加，重复拾取只刷新时长（5.5 / 5.6）
    applyBuff(type) {
        const until = this.scene.time.now + BW.CONFIG.buff.durationMs;
        if (type === 'soda') {
            this.sodaUntil = until;
        } else if (type === 'laxative') {
            this.laxUntil = until;
        }
        BW.SoundMgr.play('pickup.buff');
    }

    /*
     * 特殊便便拾取（5.3 / 5.7）
     * 数值全部来自 weapons.json 描述符：pickupAdd / maxAmmo / ammo。
     * 同类型 +pickupAdd，不同类型取 ammo；amount 用于宝箱固定数量（仍受上限约束）。
     */
    applyWeaponPickup(type, amount) {
        const weapon = BW.DATA.weapons[type];
        if (!weapon) return;
        const cap = weapon.maxAmmo;
        const add = weapon.pickupAdd;

        if (this.weaponId === type) {
            this.specialAmmo = Math.min(cap, this.specialAmmo + (amount || add));
        } else {
            this.specialAmmo = Math.min(cap, amount || weapon.ammo || add);
        }

        this._setWeapon(type, this.specialAmmo);
        BW.SoundMgr.play('pickup.item');
    }

    _setWeapon(type, ammo) {
        this.weaponId = type;
        this.weapon = BW.DATA.weapons[type] || BW.DATA.weapons.normal;
        this.specialAmmo = ammo;
        this._syncWeaponRegistry();
    }

    _syncWeaponRegistry() {
        this.registry.set('weaponId', this.weaponId);
        this.registry.set('weaponAmmo', this.weapon.unlimited ? -1 : this.specialAmmo);
    }

    // 死亡：清空特殊便便与限时增益（5.7 / 6.3）
    resetWeapons() {
        this._setWeapon('normal', 0);
        this.sodaUntil = 0;
        this.laxUntil = 0;
        this.registry.set('sodaRemain', 0);
        this.registry.set('laxRemain', 0);
        this.throwCooldown = 0;
        this.meleeNeedsRelease = false;
    }

    // 水泥泥浆减速：刷新时长不叠加，取更慢的一档
    applySlow(factor, durationMs) {
        if (this.isDead) return;
        this.slowFactor = Math.min(this.slowFactor === 1 ? factor : this.slowFactor, factor);
        this.slowUntil = this.scene.time.now + durationMs;
    }

    _updateBlink(time) {
        if (time < this.invincibleUntil) {
            this.setAlpha(Math.floor(time / 80) % 2 === 0 ? 1 : 0.35);
        } else {
            this.setAlpha(1);
        }
    }

    _checkFallOut() {
        // 世界抬高到 1600 后，坠落判定按关卡给出的高度线，不再用世界底边
        const limit = this.scene.fallDeathY || BW.CONFIG.fallDeathY;
        if (this.y > limit) {
            this.isDead = true;
            this.scene.onPlayerFall();
        }
    }

    respawn(x, y, time) {
        this.isDead = false;
        this.isHurt = false;
        this.shootUntil = 0;
        if (!this.body.enable) this.body.enable = true;
        this.body.reset(x, y);
        this.setPosition(x, y);
        this.setVelocity(0, 0);
        this.setAlpha(1);
        this.aim = 'side';
        this.facing = 1;
        this.setFlipX(false);
        this.jumpBufferTimer = 0;
        this.coyoteTimer = 0;
        this.fireCooldown = 0;
        this.speedScale = 1;
        this._wasOnGround = false;
        this._fallVy = 0;
        this.groundOneWayTime = -Infinity;
        this.invincibleUntil = time + BW.CONFIG.player.respawnInvincibleMs;
        this.slowUntil = 0;
        this.slowFactor = 1;
        this.resetWeapons();
        this.registry.set('cleanerAmmo', BW.CONFIG.cleaner.initial);
    }
};
