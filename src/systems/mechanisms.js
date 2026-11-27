/*
 * 场景机关：木箱 / 宝箱等可破坏物（数据驱动与可扩展性设计 4.5）
 * 每个 kind 提供 create(scene, def) / onHit(scene, mech, damage) 两钩子，
 * 可选 onCheckpoint(scene, cp, refreshing) 承接检查点关联。
 * Game 场景只按 kind 查表，新增机关 = 新增定义 + level1.json 一条。
 */

// 公共受击流程：扣血 → 未碎闪白 → 碎裂交给各 kind 的 onBreak
function damageMechanism(scene, mech, damage, onBreak) {
    if (!mech.active || mech.broken) return;

    mech.hp -= damage;
    if (mech.hp > 0) {
        mech.setTintFill(0xffffff);
        scene.time.delayedCall(60, () => {
            if (mech.active) mech.clearTint();
        });
        return;
    }

    mech.broken = true;
    onBreak();
    BW.SoundMgr.play('explode');
    mech.destroy();
}

function spawnMechanism(scene, def, texture, kind) {
    const image = scene.add.image(def.x, def.y, texture)
        .setDepth(12)
        .setScale(1.5);
    scene.crateGroup.add(image);

    image.mechDef = def;
    image.mechKind = kind;
    image.crateData = def; // 兼容旧字段名
    image.isChest = kind === 'chest';
    image.hp = def.hp || 1;
    return image;
}

function createCrate(scene, def) {
    if (scene.destroyedCrates.has(def.id)) return null;
    return spawnMechanism(scene, def, 'crate', 'crate');
}

function createChest(scene, def, atCp) {
    if (scene.destroyedChests.has(def.id)) return null;
    const cp = atCp || scene.lastCheckpoint;
    if (def.checkpoint && def.checkpoint !== cp.id) return null;

    const image = spawnMechanism(scene, def, 'chest', 'chest');
    scene.tweens.add({
        targets: image,
        alpha: { from: 1, to: 0.72 },
        duration: 900,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
    });
    return image;
}

BW.Mechanisms.add('crate', {
    create: createCrate,
    onHit(scene, mech, damage) {
        damageMechanism(scene, mech, damage, () => {
            const def = mech.mechDef;
            scene.destroyedCrates.add(def.id);
            scene.addScore(BW.CONFIG.crate.score);
            scene._showScorePopup(mech.x, mech.y - 40, BW.CONFIG.crate.score);
            scene._showBurst(mech.x, mech.y, 46, 0x92400e);
        });
    }
});

BW.Mechanisms.add('chest', {
    create: createChest,
    onHit(scene, mech, damage) {
        damageMechanism(scene, mech, damage, () => {
            const def = mech.mechDef;
            scene.destroyedChests.add(def.id);
            scene.addScore(BW.CONFIG.crate.chestScore);
            scene._showScorePopup(mech.x, mech.y - 40, BW.CONFIG.crate.chestScore);
            scene._spawnPickup(def.content, mech.x, mech.y - 30, def.contentAmount);
            scene._showBurst(mech.x, mech.y, 60, 0xfbbf24);
        });
    },
    // 检查点关联：首现（refreshing=false）与死亡重生（true）统一收口
    onCheckpoint(scene, cp, refreshing) {
        (scene.level.mechanisms || []).forEach((def) => {
            if (def.kind !== 'chest' || def.checkpoint !== cp.id) return;

            if (refreshing) {
                if (!scene.destroyedChests.has(def.id)) return;
                scene.destroyedChests.delete(def.id);
                createChest(scene, def, cp);
            } else {
                if (scene.destroyedChests.has(def.id)) return;
                const exists = scene.crateGroup.getChildren().some(
                    (img) => img.active && img.mechDef && img.mechDef.id === def.id
                );
                if (!exists) createChest(scene, def, cp);
            }
        });
    }
});
