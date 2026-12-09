/*
 * 输入管理（策划案 4.1 / 4.2）
 * 对外只暴露统一意图，逻辑层不判断输入来源。
 * 键盘 + 触屏两套适配器产出同一结构；触屏仅在触摸设备（或 ?touch=1）创建。
 */
BW.InputMgr = class InputMgr {
    constructor(scene) {
        this.scene = scene;

        const K = Phaser.Input.Keyboard.KeyCodes;
        // 阻止方向键与空格触发页面滚动
        scene.input.keyboard.addCapture([
            K.UP, K.DOWN, K.LEFT, K.RIGHT, K.SPACE
        ]);

        this.keys = scene.input.keyboard.addKeys({
            left: K.LEFT,
            right: K.RIGHT,
            up: K.UP,
            down: K.DOWN,
            a: K.A,
            d: K.D,
            w: K.W,
            s: K.S,
            jump: K.SPACE,
            shoot: K.J,
            throw: K.K
        });

        this.intent = {
            left: false,
            right: false,
            jumpPressed: false,
            jumpHeld: false,
            shootHeld: false,
            throwPressed: false,
            aimUp: false,
            aimDown: false,
            dropPressed: false
        };

        this._jumpWasDown = false;

        this.touch = {
            left: false,
            right: false,
            up: false,
            down: false,
            jump: false,
            shoot: false,
            throwPressed: false
        };
        this._createTouchControls();
    }

    update() {
        const keys = this.keys;
        const intent = this.intent;
        const touch = this.touch;

        intent.left = keys.left.isDown || keys.a.isDown || touch.left;
        intent.right = keys.right.isDown || keys.d.isDown || touch.right;
        intent.aimUp = keys.up.isDown || keys.w.isDown || touch.up;
        intent.aimDown = keys.down.isDown || keys.s.isDown || touch.down;

        const jumpHeld = keys.jump.isDown || touch.jump;
        intent.jumpPressed = jumpHeld && !this._jumpWasDown;
        intent.jumpHeld = jumpHeld;
        this._jumpWasDown = jumpHeld;

        intent.shootHeld = keys.shoot.isDown || touch.shoot;
        intent.throwPressed = Phaser.Input.Keyboard.JustDown(keys.throw) || touch.throwPressed;
        touch.throwPressed = false;
        intent.dropPressed = intent.jumpPressed && intent.aimDown;
    }

    /*
     * 触屏按键：左下移动 / 瞄准，右下跳跃 / 射击 / 投掷。
     * 只在触摸设备创建；?touch=1 可强制打开，方便桌面无头截图验收。
     * 按钮固定在镜头上（scrollFactor 0），不随关卡滚动。
     */
    _createTouchControls() {
        const forced = /(?:\?|&)touch=1(?:&|$)/.test(window.location.search);
        if (!forced && !this.scene.sys.game.device.input.touch) {
            this.touchRoot = null;
            return;
        }

        // 至少 4 个指针：左手移动 + 右手跳跃/射击同时按
        this.scene.input.addPointer(3);

        const root = [];
        const mk = (x, y, radius, label, onDown, onUp) => {
            const btn = this.scene.add.circle(x, y, radius, 0x0f172a, 0.26)
                .setScrollFactor(0)
                .setDepth(120)
                .setStrokeStyle(3, 0xffffff, 0.32)
                .setInteractive({ useHandCursor: false });
            const text = this.scene.add.text(x, y, label, {
                fontFamily: 'Microsoft YaHei, sans-serif',
                fontSize: Math.round(radius * 0.62) + 'px',
                color: '#f8fafc'
            }).setOrigin(0.5).setScrollFactor(0).setDepth(121);

            const press = () => {
                btn.setFillStyle(0xffffff, 0.22);
                onDown();
            };
            const release = () => {
                btn.setFillStyle(0x0f172a, 0.26);
                if (onUp) onUp();
            };
            btn.on('pointerdown', press);
            btn.on('pointerup', release);
            btn.on('pointerout', release);
            btn.on('pointerupoutside', release);

            root.push(btn, text);
            return btn;
        };

        // 左下：移动与瞄准
        mk(82, 632, 46, '◀', () => { this.touch.left = true; }, () => { this.touch.left = false; });
        mk(180, 632, 46, '▶', () => { this.touch.right = true; }, () => { this.touch.right = false; });
        mk(300, 560, 32, '▲', () => { this.touch.up = true; }, () => { this.touch.up = false; });
        mk(380, 560, 32, '▼', () => { this.touch.down = true; }, () => { this.touch.down = false; });

        // 右下：跳跃 / 射击 / 投掷
        mk(1188, 626, 52, '跳', () => { this.touch.jump = true; }, () => { this.touch.jump = false; });
        mk(1078, 656, 44, '射', () => { this.touch.shoot = true; }, () => { this.touch.shoot = false; });
        mk(1180, 545, 38, '扔', () => { this.touch.throwPressed = true; });

        this.touchRoot = root;
    }
};
