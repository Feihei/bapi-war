/*
 * 主角（策划案 4.3 / 4.4 / 5.1）
 * 移动加速度、跳跃（土狼时间 / 跳跃缓冲 / 松键截断）、
 * 水平 / 向上 / 空中向下 / 蹲下水平四种射击方向。
 * 近战与受伤规则在 M2/M3 接入。
 */
BW.Player = class Player extends Phaser.Physics.Arcade.Sprite {
    constructor(scene, x, y, bullets) {
        super(scene, x, y, 'player', 0);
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
        this.weapon = BW.DATA.weapons.normal;
        this.facing = 1;
        this.aim = 'side';

        this.fireCooldown = 0;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.jumpCutDone = false;

        this.groundOneWayTime = -Infinity;
        this.invincibleUntil = 0;
        this.isDead = false;
    }

    update(intent, delta, time) {
        if (this.isDead) return;

        const cfg = BW.CONFIG.player;
        const body = this.body;
        const dt = delta / 1000;
        const onGround = body.blocked.down || body.touching.down;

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
        this._updateCrouchVisual();
        this._updateAnimation(onGround);

        this.fireCooldown -= delta;
        if (intent.shootHeld && this.fireCooldown <= 0) {
            this._fire();
            this.fireCooldown = this.weapon.fireIntervalMs;
        }

        this._updateBlink(time);
        this._checkFallOut();
    }

    _updateHorizontal(intent, dt) {
        const cfg = BW.CONFIG.player;
        const body = this.body;

        let targetVx = 0;
        if (intent.left && !intent.right) {
            targetVx = -cfg.moveSpeed;
            this.facing = -1;
        } else if (intent.right && !intent.left) {
            targetVx = cfg.moveSpeed;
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
            BW.SoundMgr.play('bump');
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
            this.aim = 'crouch';
        } else {
            this.aim = 'side';
        }
    }

    _updateCrouchVisual() {
        const cfg = BW.CONFIG.player;
        const scaleY = this.aim === 'crouch' ? cfg.scale * cfg.crouchScaleY : cfg.scale;
        this.setScale(cfg.scale, scaleY);
    }

    _updateAnimation(onGround) {
        const walking = Math.abs(this.body.velocity.x) > 20;

        if (!onGround) {
            this.anims.stop();
            this.setFrame(5);
            return;
        }
        if (this.aim === 'crouch' || !walking) {
            this.anims.stop();
            this.setFrame(0);
            return;
        }
        if (this.anims.getName() !== 'player-walk' || !this.anims.isPlaying) {
            this.play('player-walk', true);
        }
    }

    _fire() {
        const offsets = {
            side: { dx: this.facing * 30, dy: -96, vx: this.facing, vy: 0 },
            up: { dx: 0, dy: -145, vx: 0, vy: -1 },
            down: { dx: 0, dy: -40, vx: 0, vy: 1 },
            crouch: { dx: this.facing * 30, dy: -55, vx: this.facing, vy: 0 }
        };
        const shot = offsets[this.aim] || offsets.side;

        const bullet = this.bullets.get(this.x + shot.dx, this.y + shot.dy);
        if (!bullet) return;

        bullet.fire(
            this.x + shot.dx,
            this.y + shot.dy,
            shot.vx,
            shot.vy,
            this.weapon
        );
        BW.SoundMgr.play('fire');
    }

    _updateBlink(time) {
        if (time < this.invincibleUntil) {
            this.setAlpha(Math.floor(time / 80) % 2 === 0 ? 1 : 0.35);
        } else {
            this.setAlpha(1);
        }
    }

    _checkFallOut() {
        if (this.y > BW.CONFIG.worldHeight + 200) {
            this.isDead = true;
            this.scene.onPlayerFall();
        }
    }

    respawn(x, y, time) {
        this.isDead = false;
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
        this.groundOneWayTime = -Infinity;
        this.invincibleUntil = time + BW.CONFIG.player.respawnInvincibleMs;
    }
};
