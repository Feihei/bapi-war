/*
 * 掉落物拾取行为（数据驱动与可扩展性设计 4.4）
 * pickups.json 的 onCollect 指向这里的 handler，Game 只按 def.onCollect 查表。
 * handler 签名：(scene, player, def, pickup)，def 为该类型的描述符。
 */
BW.PickupTypes.add('weapon', (scene, player, def, pickup) => {
    player.applyWeaponPickup(pickup.pickupType, pickup.amount);
    scene.addScore(def.score);
});

BW.PickupTypes.add('buff', (scene, player, def) => {
    player.applyBuff(def.buff);
    scene.addScore(def.score);
});

// 洁厕灵补给：未满则补充，已满则折算分数
BW.PickupTypes.add('cleaner', (scene, player, def) => {
    const ammo = scene.registry.get('cleanerAmmo') || 0;
    if (ammo >= BW.CONFIG.cleaner.max) {
        scene.addScore(def.score);
    } else {
        scene.registry.set(
            'cleanerAmmo',
            Math.min(BW.CONFIG.cleaner.max, ammo + BW.CONFIG.cleaner.refill)
        );
        BW.SoundMgr.play('cleaner.refill');
    }
});
