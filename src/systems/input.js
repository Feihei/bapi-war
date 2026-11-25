/*
 * 输入管理（策划案 4.1 / 4.2）
 * 对外只暴露统一意图，逻辑层不判断输入来源。
 * 当前实现键盘适配器；触屏适配器在 M4 接入，产出同一结构。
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
    }

    update() {
        const keys = this.keys;
        const intent = this.intent;

        intent.left = keys.left.isDown || keys.a.isDown;
        intent.right = keys.right.isDown || keys.d.isDown;
        intent.aimUp = keys.up.isDown || keys.w.isDown;
        intent.aimDown = keys.down.isDown || keys.s.isDown;

        const jumpHeld = keys.jump.isDown;
        intent.jumpPressed = jumpHeld && !this._jumpWasDown;
        intent.jumpHeld = jumpHeld;
        this._jumpWasDown = jumpHeld;

        intent.shootHeld = keys.shoot.isDown;
        intent.throwPressed = Phaser.Input.Keyboard.JustDown(keys.throw);
        intent.dropPressed = intent.jumpPressed && intent.aimDown;
    }
};
