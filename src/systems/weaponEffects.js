/*
 * 武器效果 handler（数据驱动与可扩展性设计 4.2）
 * 由 game.js _applyWeaponEffects 按 effect.type 查表调用，签名 (scene, hitEnemy, bullet, effect)。
 * 迁移自原 GameScene._applyWeaponEffects 的 explode / slow / dotSplash 三段逻辑，行为一一对应。
 * 新增效果机制 = 在此加一个 handler 并自注册；新增武器 = 只改 weapons.json。
 */

// 半径爆炸：AOE 直击 + 上方加伤 + 爆炸特效 + 震屏。
// 把「命中者 + 半径内敌人」挂到 bullet._aoeSet，供后续 slow 等效果复用。
BW.WeaponEffects.add('explode', (scene, hitEnemy, bullet, effect) => {
    const weapon = bullet.weapon;
    const x = bullet.x;
    const y = bullet.y;
    const radius = effect.radius;

    // 半径内敌人（排除命中者：命中者已在 _onBulletHitEnemy 里直击过）
    const aoe = [];
    scene.enemyGroup.getChildren().forEach((enemy) => {
        if (enemy === hitEnemy || !enemy.active || enemy.isDying) return;
        const centerY = enemy.y - 40;
        if (Phaser.Math.Distance.Between(x, y, enemy.x, centerY) > radius) return;
        aoe.push(enemy);
    });

    // AOE 直击伤害，保留原有 bypassShield 判定
    aoe.forEach((enemy) => {
        enemy.hit(weapon.damage, x, {
            impactY: y,
            source: 'special',
            bypassShield: y < enemy.y - 70
        });
    });

    // 上方加伤（原 red 特判，现由 effect.bonusAboveDamage 描述）：命中者与 AOE 敌人统一处理
    const bonus = effect.bonusAboveDamage || 0;
    const hitAlive = hitEnemy && hitEnemy.active && !hitEnemy.isDying;
    if (bonus) {
        const targets = hitAlive ? aoe.concat(hitEnemy) : aoe;
        targets.forEach((enemy) => {
            if (!enemy.active || enemy.isDying) return;
            if (enemy.y - 40 >= y) return;
            enemy.takeDamage(bonus, x, { silent: true });
        });
    }

    // 效果依赖：供 slow 复用的本帧集合（命中者 + 半径内敌人）
    bullet._aoeSet = hitAlive ? aoe.concat(hitEnemy) : aoe.slice();

    scene._showBurst(x, y, radius, weapon.burstColor);
    scene.cameras.main.shake(90, 0.002);
});

// 减速：对爆炸集合（或退化到命中者）内的存活敌人施加减速。
BW.WeaponEffects.add('slow', (scene, hitEnemy, bullet, effect) => {
    const targets = bullet._aoeSet || [hitEnemy];
    targets.forEach((enemy) => {
        if (!enemy.active || enemy.isDying) return;
        enemy.applySlow(effect.factor, effect.ms);
    });
});

// 矩形腐蚀溅射：范围内直击 + 持续伤害（DoT），命中者只吃 DoT 不重复直击。
BW.WeaponEffects.add('dotSplash', (scene, hitEnemy, bullet, effect) => {
    const weapon = bullet.weapon;
    const x = bullet.x;
    const y = bullet.y;
    const halfW = effect.width / 2;
    const halfH = effect.height / 2;

    scene.enemyGroup.getChildren().forEach((enemy) => {
        if (!enemy.active || enemy.isDying) return;
        if (Math.abs(enemy.x - x) > halfW) return;
        if (Math.abs((enemy.y - 40) - y) > halfH) return;
        if (enemy !== hitEnemy) {
            enemy.hit(weapon.damage, x, { impactY: y, source: 'special' });
        }
        if (enemy.active && !enemy.isDying) {
            enemy.applyDot(effect.dps, effect.ms);
        }
    });

    scene._showBurst(x, y, halfW, weapon.burstColor);
});
