/*
 * 相机管理（策划案 6.1 / 10.6）
 * 横向 lerp 跟随、300 死区、向右推进不回头、纵向固定。
 */
BW.CameraMgr = {
    scene: null,
    worldWidth: BW.CONFIG.worldWidth,
    worldHeight: BW.CONFIG.worldHeight,
    locked: false,

    setup(scene, worldWidth, worldHeight) {
        this.scene = scene;
        this.worldWidth = worldWidth;
        this.worldHeight = worldHeight;
        this.locked = false;

        const cam = scene.cameras.main;
        cam.setBounds(0, 0, worldWidth, worldHeight);
        cam.scrollX = 0;
        cam.scrollY = 0;
    },

    // 场景转场期间锁住镜头，让主角自己走出/走进画面
    lock() {
        this.locked = true;
    },

    unlock() {
        this.locked = false;
    },

    update(player, delta) {
        const cam = this.scene.cameras.main;
        cam.scrollY = 0;
        if (this.locked) return;

        const cfg = BW.CONFIG.camera;
        const halfW = cam.width / 2;
        const maxScroll = Math.max(0, this.worldWidth - cam.width);

        // 目标点保留半个死区作为前视偏移；下限取当前 scrollX，保证镜头只向右推进不回头。
        // 注意不能用“玩家越过死区才更新”的写法：那样每帧要么不动、要么一次补 18px，
        // 背景会呈现 4~5 帧一顿的跳步。
        const target = Phaser.Math.Clamp(player.x - halfW - cfg.deadzoneX / 2, cam.scrollX, maxScroll);
        // 帧率无关的 lerp
        const t = 1 - Math.pow(1 - cfg.lerp, delta / 16.6667);
        cam.scrollX = Phaser.Math.Linear(cam.scrollX, target, t);
    },

    // 转场时直接跳到新位置（黑场期间执行，玩家看不到跳变）
    jumpTo(scrollX) {
        const cam = this.scene.cameras.main;
        const maxScroll = Math.max(0, this.worldWidth - cam.width);
        cam.scrollX = Phaser.Math.Clamp(scrollX, 0, maxScroll);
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
