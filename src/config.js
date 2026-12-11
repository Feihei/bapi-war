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
        // 复活点贴边探测：复活点右侧该距离内须有同高可站立面，否则向左回退。
        // 防复活在井口/深坑边缘（如攀爬段地面右缘 6820 前的最后落脚点），
        // 复活后向爬塔方向走一步就坠井（onPlayerFall）再回同一复活点的死循环
        respawnEdgeProbePx: 48,
        // 受击→倒地→复生的演出时长（覆盖一碰即死的反馈窗口；deathAnimMs 需 ≥ death 表帧数×deathFps 周期，5 帧 @10fps）
        hitAnimMs: 170,
        deathAnimMs: 520,
        // 便便空降登场：开场与每次原地复活都播。坠落 → 砸地震动 → 钻出站定。
        entrance: {
            dropHeightPx: 620,      // 便便从落点上方多高开始下落（超出屏幕上沿即可）
            dropMs: 420,            // 便便坠落时长
            dropEase: 'Quad.easeIn',// 坠落加速
            shakeMs: 260,           // 砸地镜头震动时长
            shakeIntensity: 0.013,  // 震动强度
            burstRadius: 64,        // 砸地尘土半径
            emergeFps: 8,           // 钻出动画帧率（4 帧表）
            emergeFrames: 4,
            holdMs: 240,            // 站定后停顿（看清演出）再交还操作
            // 停火覆盖整段坠落+震动+钻出，坠落即冻结敌人，演出结束再叠加复生宽限
            freezePadMs: 120
        }
    },

    // 施工电梯（6.5）：站人上升、离开/停稳回落，载人由 Mechanisms.elevator 锚定
    elevator: {
        // 升降中乘客水平钳位留出的台缘间隙：钳住后身体仍在台面内，
        // 防骑乘中按住方向键滑出台面缘被甩进井道；停稳（到顶/到底）不钳，
        // 保留走上 plaza / 走回地面的正常离场路径
        riderEdgeMarginPx: 6,
        // 锚定抬升量：乘客脚底比台面高 1px（重力关闭悬空无感），避免锚定与
        // 相邻同高平台（plaza / 井底地面）产生零点几 px 垂直重叠——那会让
        // SeparateX 优先水平推人，把乘客挡在台阶接缝处走不上去（浮点运气
        // 决定是否复现）；抬高后接缝处零重叠，水平行走无阻挡
        riderLiftPx: 1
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
        rightOnly: true,
        // 攀爬段下缘保底：角色脚底越出画面下缘超过该间距时，镜头向下回拉保可见。
        // 只在角色掉出画面时生效，正常骑乘（角色在画面内）不影响「只向上推进」；
        // 覆盖井口跳回井底取电梯 / 失手下坠等镜头原本不回头的场景
        climbViewBottomPadPx: 24,
        // 锁屏 wave（Metal Slug 式 scroll-and-stop，docs/research/2026-12-09）：
        // 带 lockScreen 的刷兵组激活时相机滚向组配置的 lockX 停住，清完该组放行；
        // 锁定期间玩家被钳在画面内，右缘留出该间隙（贴边可打，但不挤出演出区）。
        // 关卡里 lockX 推荐取 triggerX - width × anchorX，与到达 trigger 时镜头目标重合
        lockWave: {
            playerRightGapPx: 8
        }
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

    // 背景音乐（音效仍由 BW.Sfx 程序化合成）
    audio: {
        bgmVolume: 0.32,
        bgmFadeMs: 700,
        bgmCrossfadeMs: 500
    },

    // 敌人通用表现参数（单体数值来自 src/data/enemies.json）
    enemy: {
        detectRangeY: 160,
        knockbackX: 180,
        knockbackY: -120,
        wallStunBounce: 80,
        deathDurationMs: 380,
        // 工人死亡演出：白闪 → 5 帧裹便便表 → 便便停留 → 5 帧溶解表 → 淡出销毁；帧率统一用 animation.deathFps（机械敌人仍用上面的通用淡出）
        workerDeathFlashMs: 70,
        workerDeathHoldMs: 260,
        workerDeathFadeMs: 320,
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
        heightBands: { low: 200, mid: 330, high: 470 },
        // 触发器刷兵防偷袭（试玩反馈：敌人凭空出现造成意外死亡）：
        // 出生点距主角小于安全距离时推迟刷出，等主角推进拉开距离再进场；
        // 所有刷出敌人进入入场宽限（不移动/不索敌/接触不伤人），
        // 贴脸或背后刷出的兜底情况额外弹 "!" 预警
        spawnSafeGapPx: 420,
        spawnEntryMs: 650,
        spawnForceMs: 2200,
        // Metal Slug 式登场演出（试玩反馈第二轮：敌人要有“看得见的进场”）：
        // edgeRight/edgeLeft = 屏幕边缘跑入或飞入（右缘主力、左缘背后偷袭）；
        // climb = 从平台边缘下方扒边爬上；manhole = 从固定井盖爬出；door = 从固定建筑门走出。
        // 井盖与门是关卡 mechanisms 数据里的场景固定机关（随视口推移自然出现，不闪现）；
        // 门板可被主角子弹/爆炸提前打碎，碎后敌人从空门洞直接走出。
        // 全部登场让玩家看到敌人进场全程，配合入场宽限杜绝偷袭感；
        // 演出类（climb/manhole/door）的进场动画本身就是预告，不再走贴脸挂起
        edgeSpawnOffPx: 70,
        edgeArriveSlackPx: 16,
        edgeLeftBackPx: 100,
        climbRisePx: 150,
        climbMs: 640,
        propInMs: 180,
        manholeHoldMs: 280,
        doorOpenMs: 300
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
        chestScore: 100,
        // 可破坏门（工棚门面）的默认耐久，数据里 def.hp 可覆盖
        doorHp: 3
    },

    // 刷兵源压力阀（Metal Slug 式，docs/research/2026-12-09 借鉴点 3）：
    // 警报发电机摧毁得分；耐久/刷兵间隔/同屏上限等业务数值在关卡 source 字段
    spawnSource: {
        score: 300
    },

    // 掉落物（5.7）；maxOnField 只约束动态掉落，关卡静态补给（level.pickups）不计入
    pickup: {
        maxOnField: 1,
        floatAmplitude: 8,
        floatMs: 1200,
        size: 44
    },

    // 调试
    debug: {
        collisionBoxes: false,
        // 无限命（流程测试用）：不扣命，死亡后照常原地复活，永不 game over。
        // URL 加 ?infinite=1 亦可临时开启，无需改配置。
        infiniteLives: false
    },

    // 本地存档
    saveKeys: {
        highScore: 'bapi-war-highscore'
    }
};
