/*
 * 相机管理（策划案 6.1 / 10.6）
 * 横向 lerp 跟随、300 死区、向右推进不回头、纵向固定。
 */
BW.CameraMgr = {
    scene: null,
    worldWidth: BW.CONFIG.worldWidth,
    worldHeight: BW.CONFIG.worldHeight,

    setup(scene, worldWidth, worldHeight) {
        this.scene = scene;
        this.worldWidth = worldWidth;
        this.worldHeight = worldHeight;

        const cam = scene.cameras.main;
        cam.setBounds(0, 0, worldWidth, worldHeight);
        cam.scrollX = 0;
        cam.scrollY = 0;
    },

    update(player, delta) {
        const cam = this.scene.cameras.main;
        const cfg = BW.CONFIG.camera;
        const halfW = cam.width / 2;
        const deadRight = cam.scrollX + halfW + cfg.deadzoneX / 2;

        if (player.x <= deadRight) return;

        const maxScroll = Math.max(0, this.worldWidth - cam.width);
        const target = Phaser.Math.Clamp(player.x - halfW, 0, maxScroll);
        // 帧率无关的 lerp
        const t = 1 - Math.pow(1 - cfg.lerp, delta / 16.6667);
        cam.scrollX = Math.min(target, Phaser.Math.Linear(cam.scrollX, target, t));
        cam.scrollY = 0;
    },

    // 重生时把镜头对齐到角色附近，避免回到已推进区域外
    snapTo(player) {
        const cam = this.scene.cameras.main;
        const maxScroll = Math.max(0, this.worldWidth - cam.width);
        cam.scrollX = Phaser.Math.Clamp(player.x - cam.width * 0.35, 0, maxScroll);
        cam.scrollY = 0;
    }
};
