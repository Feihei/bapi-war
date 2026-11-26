/*
 * 掉落物（策划案 5.7）
 * 增益以悬浮图标显示，不自动吸附，需要玩家主动碰触拾取。
 * 同屏最多 1 个未拾取增益由 Game 控制。
 */
BW.Pickup = class Pickup extends Phaser.Physics.Arcade.Sprite {
    constructor(scene) {
        super(scene, 0, 0, 'icon-red');
        this.pickupType = 'red';
        this.amount = 0;
        this.baseY = 0;
    }

    spawn(x, y, type, amount) {
        const icons = {
            red: 'icon-red',
            blue: 'icon-blue',
            green: 'icon-green',
            gold: 'icon-gold',
            soda: 'icon-soda',
            laxative: 'icon-laxative',
            cleanerRefill: 'icon-cleaner'
        };

        this.pickupType = type;
        this.amount = amount || 0;
        this.baseY = y;

        this.setTexture(icons[type] || 'icon-red');
        this.enableBody(true, x, y, true, true);
        this.setActive(true);
        this.setVisible(true);
        this.setDepth(22);
        this.setScale(1);
        this.body.setAllowGravity(false);
        this.body.setSize(BW.CONFIG.pickup.size, BW.CONFIG.pickup.size, true);

        this.scene.tweens.killTweensOf(this);
        this.y = y;
        this.scene.tweens.add({
            targets: this,
            y: y - BW.CONFIG.pickup.floatAmplitude,
            duration: BW.CONFIG.pickup.floatMs,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
        });
    }

    collect() {
        this.scene.tweens.killTweensOf(this);
        this.disableBody(true, true);
    }
};
