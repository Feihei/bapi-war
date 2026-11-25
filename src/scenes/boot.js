/*
 * Boot：初始化全局状态，注册场景由 main.js 完成。
 */
BW.BootScene = class BootScene extends Phaser.Scene {
    constructor() {
        super('BootScene');
    }

    create() {
        BW.SoundMgr.init(this.game);

        this.registry.set('highScore', BW.Save.getHighScore());
        this.registry.set('lives', BW.CONFIG.player.maxLives);
        this.registry.set('score', 0);
        this.registry.set('cleanerAmmo', 10);

        this.scene.start('PreloadScene');
    }
};
