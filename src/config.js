/*
 * 全局配置（首版基准值，来自策划案 4.3 / 5.1 / 6.1 / 10.7）
 * 玩法数值集中在此与 src/data/*.json，逻辑代码不写魔法数。
 */
BW.CONFIG = {
    // 画面与世界（策划案 6.1）
    width: 1280,
    height: 720,
    worldWidth: 9000,
    worldHeight: 720,
    groundY: 600,

    // 物理
    gravityY: 1800,
    maxFallSpeed: 1200,

    // 主角（4.3 / 6.1，单帧 256×256，脚底基线 y=250，显示缩放 0.6）
    player: {
        scale: 0.6,
        footBaseline: 250,
        bodyWidth: 110,        // 源像素碰撞箱，按缩放后约 66px
        bodyHeight: 230,       // 缩放后约 138px
        moveSpeed: 260,
        accel: 1800,
        decel: 2400,
        jumpVelocity: -700,
        coyoteMs: 100,
        jumpBufferMs: 100,
        jumpCutFactor: 0.45,
        crouchScaleY: 0.72,
        maxLives: 3,
        respawnInvincibleMs: 1500,
        dropThroughMs: 250
    },

    // 子弹表现（5.1：发射帧 0 → 飞行帧 1 → 炸开帧 2~4）
    bullet: {
        sheetKey: 'bullet',
        frameWidth: 128,
        frameHeight: 128,
        scale: 0.55,
        spawnFrameMs: 50,
        explodeFps: 12,
        explodeStartFrame: 2,
        explodeEndFrame: 4,
        bodySize: 60,
        maxAlive: 120,
        offscreenMargin: 160
    },

    // 镜头（6.1 / 10.6：横向 lerp 跟随，死区 300×200，向右不回头）
    camera: {
        lerp: 0.12,
        deadzoneX: 300,
        deadzoneY: 200,
        rightOnly: true
    },

    // 动画帧率（9.1）
    animation: {
        walkFps: 12,
        idleFps: 6,
        jumpFps: 8,
        shootFps: 12
    },

    // 敌人通用表现参数（单体数值来自 src/data/enemies.json）
    enemy: {
        detectRangeY: 160,
        knockbackX: 180,
        knockbackY: -120,
        wallStunBounce: 80,
        deathDurationMs: 380,
        scorePopupDurationMs: 650,
        respawnDelayMs: 80
    },

    // 调试
    debug: {
        collisionBoxes: false
    },

    // 本地存档
    saveKeys: {
        highScore: 'bapi-war-highscore'
    }
};
