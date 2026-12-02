/*
 * Boss 招式注册表（策划案 7.4）
 * 键 = enemies.json 里 toiletKing.phases[].attacks[].type。
 * 每个 handler 签名 (scene, boss, cfg)，参数全部来自 JSON。
 * 新增一个招式 = JSON 加一条 + 这里加一个 handler（约 10~20 行）。
 */
BW.BossAttacks = BW.createRegistry('bossAttacks');

// 地面基准线（顶层楼板）
function floorY(scene) {
    return scene.level.topFloorY;
}

// 把落点夹在 Boss 场地内，别打到场外
function clampX(scene, x, pad) {
    const arena = scene.bossArena;
    const p = pad || 60;
    if (!arena) return x;
    return Phaser.Math.Clamp(x, arena.left + p, arena.right - p);
}

// P1 吊钩横扫：从 Boss 一侧贴着地面上方扫过来，需要跳过或蹲在低矮掩体后
BW.BossAttacks.add('hookSweep', (scene, boss, cfg) => {
    const player = scene.player;
    const dir = player && player.x < boss.x ? -1 : 1;
    const startX = dir < 0 ? scene.bossArena.right - 80 : scene.bossArena.left + 80;
    scene.spawnBossHazard({
        texture: 'hazard-hook',
        scale: 1.5,
        x: startX,
        y: floorY(scene) - 65,
        bodyWidth: 100,
        bodyHeight: 90,
        motion: { type: 'sweep', speed: cfg.speed || 520, dir },
        lifeMs: cfg.lifeMs || 3600
    });
});

// 钢筋雨 / 卷纸雨：先在落点画 0.8s 阴影预警，再从画面上方砸下来
function rainAttack(texture, bodyW, bodyH, fallSpeed, shake) {
    return (scene, boss, cfg) => {
        const count = cfg.count || 3;
        const baseX = scene.player ? scene.player.x : boss.x;
        for (let i = 0; i < count; i++) {
            const offset = (i - (count - 1) / 2) * (cfg.spread || 170);
            const x = clampX(scene, baseX + offset);
            scene.spawnBossHazard({
                texture,
                x,
                y: floorY(scene) - 520,
                bodyWidth: bodyW,
                bodyHeight: bodyH,
                warn: { x, y: floorY(scene) - 8, width: bodyW + 26, height: 14, ms: cfg.warnMs || 800 },
                motion: {
                    type: 'fall',
                    vy: fallSpeed,
                    stopY: floorY(scene) - bodyH / 2,
                    landMs: 220,
                    shake
                },
                lifeMs: 4000
            });
        }
    };
}

BW.BossAttacks.add('rebarRain', rainAttack('hazard-rebar', 22, 96, 900, false));
BW.BossAttacks.add('paperRain', rainAttack('hazard-paper', 48, 48, 760, false));

// 集装箱砸地：单发大体积，落点 200px 范围
BW.BossAttacks.add('containerSlam', (scene, boss, cfg) => {
    const x = clampX(scene, scene.player ? scene.player.x : boss.x, 140);
    scene.spawnBossHazard({
        texture: 'hazard-container',
        x,
        y: floorY(scene) - 560,
        bodyWidth: 180,
        bodyHeight: 130,
        warn: { x, y: floorY(scene) - 8, width: 200, height: 16, ms: cfg.warnMs || 800 },
        motion: { type: 'fall', vy: 760, stopY: floorY(scene) - 66, landMs: 320, shake: true },
        lifeMs: 4200
    });
});

// P2 摆锤：集装箱贴着地面左右摆，跳过去或缩在掩体后
BW.BossAttacks.add('pendulum', (scene, boss, cfg) => {
    scene.spawnBossHazard({
        texture: 'hazard-container',
        x: boss.x,
        y: floorY(scene) - 130,
        bodyWidth: 170,
        bodyHeight: 120,
        motion: { type: 'pendulum', range: cfg.range || 300, periodMs: cfg.periodMs || 2400 },
        lifeMs: cfg.lifeMs || 2800
    });
    scene.cameras.main.shake(120, 0.002);
});

// P3 三向水柱：从厕所口朝玩家方向扇形喷三发
BW.BossAttacks.add('waterJet', (scene, boss, cfg) => {
    const player = scene.player;
    if (!player) return;
    const originX = boss.x + (player.x < boss.x ? -110 : 110);
    const originY = boss.y - 130;
    const baseAngle = Math.atan2(player.y - 60 - originY, player.x - originX);
    const speed = cfg.speed || 420;
    const spread = Phaser.Math.DegToRad(cfg.spreadDeg || 20);

    [-1, 0, 1].forEach((slot) => {
        const angle = baseAngle + slot * spread;
        scene.spawnBossHazard({
            texture: 'hazard-water',
            x: originX,
            y: originY,
            bodyWidth: 26,
            bodyHeight: 26,
            motion: { type: 'linear', vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed },
            lifeMs: cfg.lifeMs || 1600
        });
    });
});

// P3 贴地水波：高 40，跳过去
BW.BossAttacks.add('groundWave', (scene, boss, cfg) => {
    const player = scene.player;
    const dir = player && player.x < boss.x ? -1 : 1;
    scene.spawnBossHazard({
        texture: 'hazard-wave',
        x: boss.x + dir * 120,
        y: floorY(scene) - 22,
        bodyWidth: 46,
        bodyHeight: 40,
        motion: { type: 'wave', speed: cfg.speed || 300, dir },
        lifeMs: cfg.lifeMs || 2400
    });
});

// P3 横向冲撞：0.8s 预警后 Boss 本体滑向玩家，撞完滑回位
BW.BossAttacks.add('charge', (scene, boss, cfg) => {
    const player = scene.player;
    if (!player || boss.isDying) return;
    const dir = player.x < boss.x ? -1 : 1;
    const fromX = boss.x;

    boss.setTint(0xffb4b4);
    scene.time.delayedCall(cfg.warnMs || 800, () => {
        if (!boss.active || boss.isDying) return;
        boss.clearTint();
        boss.body.setVelocityX(dir * (cfg.speed || 720));
        scene.cameras.main.shake(120, 0.003);

        scene.time.delayedCall(420, () => {
            if (!boss.active || boss.isDying) return;
            boss.body.setVelocityX(0);
            scene.tweens.add({
                targets: boss,
                x: fromX,
                duration: 700,
                ease: 'Quad.easeOut',
                onUpdate: () => boss.body.updateFromGameObject()
            });
        });
    });
});
