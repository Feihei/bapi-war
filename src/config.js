/*
 * 全局配置（首版基准值，来自策划案 4.3 / 5.1 / 6.1 / 10.7）
 * 玩法数值集中在此与 src/data/*.json，逻辑代码不写魔法数。
 */
BW.CONFIG = {
    // 画面与世界（策划案 6.1）
    width: 1280,
    height: 720,
    // 世界 8800×1600：横向段贴底（地面 y=1400），攀爬段与 Boss 场用上方空间（顶层 y=700）
    worldWidth: 8800,
    worldHeight: 1600,
    groundY: 1400,
    topFloorY: 700,
    // 跌落到该高度以下判定坠落即死（临边缺口 / 攀爬段失手）
    fallDeathY: 1650,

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
        // 坐地挪屁股比站立慢，配合 4 帧交替屈膝循环
        sitMoveScale: 0.6,
        accel: 1800,
        decel: 2400,
        jumpVelocity: -880,
        coyoteMs: 100,
        jumpBufferMs: 100,
        jumpCutFactor: 0.45,
        maxLives: 3,
        respawnInvincibleMs: 1500,
        // 原地复活后敌人停火时长（Metal Slug 式宽限）
        respawnEnemyFreezeMs: 1200,
        dropThroughMs: 250,
        // 受击→倒地→复生的演出时长（覆盖一碰即死的反馈窗口）
        hitAnimMs: 170,
        deathAnimMs: 320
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

    // 镜头（6.1 / 10.6：横向 lerp 跟随，向右不回头）
    camera: {
        lerp: 0.12,
        // 跟随锚点：角色稳定在屏幕宽度的这个比例处（0.45 略偏左，走进左半屏就开始滚）
        anchorX: 0.45,
        rightOnly: true
    },

    // 动画帧率（9.1）
    animation: {
        walkFps: 12,
        idleFps: 6,
        jumpFps: 8,
        shootFps: 12,
        hurtFps: 8,
        deathFps: 10,
        sitScootFps: 8,
        // 敌人走动画只有「迈步 + 站立」两帧交替，太快会抽帧，压到 7
        enemyWalkFps: 7
    },

    // 敌人通用表现参数（单体数值来自 src/data/enemies.json）
    enemy: {
        detectRangeY: 160,
        knockbackX: 180,
        knockbackY: -120,
        wallStunBounce: 80,
        deathDurationMs: 380,
        scorePopupDurationMs: 650,
        respawnDelayMs: 80,
        eliteHpMultiplier: 2,
        eliteScore: 500,
        eliteTint: 0xffd166,
        // 敌方投掷物池容量（单体物理/行为参数见 enemies.json 的 projectile）
        mopMaxAlive: 20,
        // 水泥泥浆（7.2）：滞留时长与踩上去的减速强度
        puddleMs: 2000,
        puddleSlow: 0.45,
        puddleSlowMs: 260,
        // 空中机械的巡逻高度带，相对关卡地面（7.2：不追进狭窄通道）
        heightBands: { low: 200, mid: 330, high: 470 }
    },

    // 近战：厕所吸盘（5.2）
    melee: {
        rangeX: 72,
        rangeTop: 130,
        rangeBottom: 20,
        damage: 2,
        knockback: 140,
        cooldownMs: 400,
        swingMs: 120
    },

    // 特殊便便拾取（5.3 / 5.7）
    special: {
        pickupAdd: 10,
        goldPickupAdd: 2,
        maxAmmo: 30,
        goldMaxAmmo: 8
    },

    // 洁厕灵（5.4 / 5.8）
    cleaner: {
        initial: 10,
        max: 20,
        refill: 3,
        throwCooldownMs: 600,
        gravityY: 1800,
        throwSpeedX: 320,
        throwSpeedY: -420,
        bounceCount: 3,
        bounceY: -0.45,
        bounceX: 0.8,
        explodeDelayMs: 150,
        lifeMs: 2500,
        explodeRadius: 140,
        damage: 4,
        knockback: 260,
        poolRadius: 120,
        poolMs: 3000,
        poolTickMs: 500,
        poolDamage: 1,
        maxBottles: 3,
        maxPools: 3
    },

    // 限时增益（5.5 / 5.6）
    buff: {
        durationMs: 10000,
        sodaRateMultiplier: 3,
        laxativePierce: 3
    },

    // 木箱与特殊宝箱（6.5）
    crate: {
        size: 64,
        score: 50,
        chestScore: 100
    },

    // 掉落物（5.7）
    pickup: {
        maxOnField: 1,
        floatAmplitude: 8,
        floatMs: 1200,
        size: 44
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
