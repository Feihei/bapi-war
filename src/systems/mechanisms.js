/*
 * 场景机关：木箱 / 宝箱 / 施工电梯 / 塔吊吊钩（数据驱动与可扩展性设计 4.5）
 * 每个 kind 提供 create(scene, def) / onHit(scene, mech, damage) 两钩子，
 * 可选 onCheckpoint(scene, cp, refreshing) 承接检查点关联；
 * create 也可以返回带 tick(time, delta) / reset() 的 actor，由场景逐帧驱动。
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
    BW.SoundMgr.play(mech.isChest ? 'chest.open' : 'break.wood');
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

/*
 * 警报发电机（MS3 式刷兵源压力阀，docs/research/2026-12-09 借鉴点 3）：
 * 场景固定可破坏目标，关卡加载即常驻（玩家提前看到"源头在明处"，公平性规范）。
 * 关联刷兵组（spawnGroups[].source.mechId）激活后按间隔持续出兵，
 * 打爆发电机立刻停刷——把"刷不停"的绝望转化为"先斩源头"的目标。
 * 进 crateGroup 受击体系：子弹/洁厕灵爆炸/近战通用，受击闪白，碎裂通知场景。
 */
BW.Mechanisms.add('alarmStation', {
    create(scene, def) {
        if (scene.destroyedCrates.has(def.id)) return null;
        const station = spawnMechanism(scene, def, 'prop-alarm', 'alarmStation');
        // 警报灯脉动：静止目标但一眼可辨“它是活的威胁”
        scene.tweens.add({
            targets: station,
            alpha: { from: 1, to: 0.68 },
            duration: 420,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
        });
        return station;
    },
    onHit(scene, mech, damage) {
        damageMechanism(scene, mech, damage, () => {
            const def = mech.mechDef;
            scene.destroyedCrates.add(def.id);
            scene.addScore(BW.CONFIG.spawnSource.score);
            scene._showScorePopup(mech.x, mech.y - 60, BW.CONFIG.spawnSource.score);
            scene._showBurst(mech.x, mech.y - 20, 100, 0xef4444);
            scene._onSpawnSourceDestroyed(def.id);
        });
    }
});

/*
 * 井盖：场景固定物，关卡加载即贴地常驻（随视口推移自然出现，不闪现）。
 * 不可破坏、无物理体；敌人触发 manhole 登场时由场景掀盖演出操纵盖子。
 * 登记进 scene.spawnPropMap 供 placement.entry.prop 引用。
 */
BW.Mechanisms.add('manhole', {
    create(scene, def) {
        const cover = scene.add.image(def.x, def.y, 'prop-manhole')
            .setOrigin(0.5, 1).setDepth(16);
        cover.mechDef = def;
        cover.mechKind = 'manhole';
        scene.spawnPropMap[def.id] = { kind: 'manhole', x: def.x, y: def.y, cover, panel: null };
        // 无逐帧驱动需求
        return null;
    }
});

/*
 * 建筑门（可破坏）：工棚门面（矮墙+门框+顶檐）关卡加载即常驻，
 * 门板进 crateGroup 成为可破坏掩体——子弹 / 洁厕灵爆炸 / 近战都能打碎。
 * 门板碎裂后门框保留（空门洞），敌人照常从门内走出，只是没有开门演出。
 */
BW.Mechanisms.add('door', {
    create(scene, def) {
        const frame = scene.add.image(def.x, def.y, 'prop-doorhouse')
            .setOrigin(0.5, 1).setDepth(18);
        const panel = scene.add.image(def.x - 55, def.y, 'prop-door-panel')
            .setOrigin(0, 1).setDepth(20);
        scene.crateGroup.add(panel);
        // 先按显示尺寸定位，再把判定体收窄为门板居中窄条（门板侧视很薄，
        // 避免打到门旁空气）；注意 updateFromGameObject 会重置 body 尺寸，顺序不能反
        panel.body.updateFromGameObject();
        panel.body.setSize(26, 168, true);

        panel.mechDef = def;
        panel.mechKind = 'door';
        panel.isChest = false;
        panel.hp = def.hp || BW.CONFIG.crate.doorHp;
        scene.spawnPropMap[def.id] = { kind: 'door', x: def.x, y: def.y, frame, panel };
        return null;
    },
    onHit(scene, mech, damage) {
        damageMechanism(scene, mech, damage, () => {
            const def = mech.mechDef;
            const prop = scene.spawnPropMap[def.id];
            if (prop) prop.panel = null;
            // 开门动画用的 tween 一并清掉，避免作用于已碎门板
            scene.tweens.killTweensOf(mech);
            scene.addScore(BW.CONFIG.crate.score);
            scene._showScorePopup(mech.x, mech.y - 60, BW.CONFIG.crate.score);
            scene._showBurst(mech.x, mech.y - 70, 52, 0x6b4a2b);
        });
    }
});

/*
 * 施工电梯（策划案 6.5）：两点之间往返的移动平台。
 * 有人站上去就升到 topY，人离开后自动落回 bottomY；
 * 载人时把玩家一起平移，避免"平台上升、人被落下再弹起"的抖动。
 * 物理体用 static body（不会把玩家挤出去），位置每帧刷新到 body。
 */
BW.Mechanisms.add('elevator', {
    create(scene, def) {
        const width = def.width || 220;
        const height = def.height || 40;
        const bottomY = def.y;
        const topY = def.topY != null ? def.topY : def.y - 700;
        const speed = def.speed || 190;

        const platform = scene.add.rectangle(def.x, bottomY, width, height, 0x475569).setDepth(12);
        scene.movingGroup.add(platform);
        const topStrip = scene.add.rectangle(def.x, bottomY - height / 2 + 3, width, 6, 0xfbbf24)
            .setDepth(13);

        const actor = {
            platform,
            lifting: false,
            tick(time, delta) {
                const dt = Math.min(delta, 50) / 1000;
                const top = platform.y - height / 2;
                const player = scene.player;
                const body = player && player.body;

                // 乘客判定用几何而不是碰撞回调：静止贴合时回调不一定每帧触发，
                // 会让平台走走停停；命中后关掉重力、每帧把脚底钉在台面上，
                // 玩家与平台就没有相对位移，也就不会有穿插抖动。
                const inRange = !!(
                    body && body.enable && !player.isDead
                    && Math.abs(player.x - platform.x) <= width / 2 + body.halfWidth
                    && body.bottom >= top - 24
                    && body.bottom <= top + 26
                );
                // 主动起跳（velocity.y 明显向上）时不算乘客，否则会被钉在台面上跳不起来
                const jumping = !!body && body.velocity.y < -60;
                const onTop = inRange && !jumping;
                const lift = BW.CONFIG.elevator.riderLiftPx;

                if (onTop) {
                    actor.lifting = true;
                    body.setAllowGravity(false);
                    body.setVelocityY(0);
                    // 锚定只能写精灵坐标（body 由物理管线自己跟）：Phaser 每帧 preUpdate
                    // 会从精灵重算 body.position，直接改 body.position 下一帧就被覆盖（白钉，
                    // 空中抓取时判定差留在窗口边缘，平台每升一帧就断开 → 锯齿抖动升不走）；
                    // 而同时手写 body + 精灵会被 postUpdate 的增量回推把精灵再推一次跳变量，
                    // 照样钉住与断开逐帧交替（跳井落平台卡悬空成因）。只写精灵：下一帧
                    // position 重算即贴合台面，postUpdate 增量为 0，抓取即稳定钉住。
                    // 锚定高度抬高 riderLiftPx：锚定若与台面齐平，骑到顶后与相邻同高平台
                    // （plaza / 井底地面）会有零点几 px 的垂直重叠，SeparateX 只要水平
                    // 有重叠就先推并短路 SeparateY，乘客被水平挡在台阶接缝处走不出去
                    player.setX(body.position.x + body.halfWidth);
                    player.setY(top - lift);

                    // 升降中把乘客水平钳在台面内：骑乘中按住方向键会滑出台面缘，
                    // 被甩进井道坠死（电梯攀爬段死亡循环成因）；停稳后放开，
                    // 保留到顶走上 plaza / 到底走回地面的正常离场路径
                    const moving = Math.abs((onTop ? topY : bottomY) - platform.y) >= 0.5;
                    if (moving) {
                        const clampHalf = width / 2 - body.halfWidth - BW.CONFIG.elevator.riderEdgeMarginPx;
                        const cx = Phaser.Math.Clamp(player.x, platform.x - clampHalf, platform.x + clampHalf);
                        if (cx !== player.x) {
                            player.setX(cx);
                        }
                    }
                } else if (actor.lifting) {
                    actor.lifting = false;
                    body.setAllowGravity(true);
                }

                const target = onTop ? topY : bottomY;
                const diff = target - platform.y;
                if (Math.abs(diff) < 0.5) return;

                const step = Phaser.Math.Clamp(diff, -speed * dt, speed * dt);
                platform.y += step;
                platform.body.updateFromGameObject();
                topStrip.y += step;

                if (onTop) {
                    // 平台移动后把乘客重新钉到新台面（只写精灵，理由同上）
                    player.setY(platform.y - height / 2 - lift);
                }
            },
            reset() {
                if (actor.lifting && scene.player && scene.player.body) {
                    scene.player.body.setAllowGravity(true);
                }
                actor.lifting = false;
                platform.y = bottomY;
                platform.body.updateFromGameObject();
                topStrip.y = bottomY - height / 2 + 3;
            }
        };

        platform.elevatorActor = actor;
        return actor;
    }
});

/*
 * 塔吊吊钩（策划案 6.5 / 7.2）：从高处沿弧线摆荡的机关，碰到即死。
 * 可被子弹打断，3s 后恢复摆荡；贴图与判定都只有一个头部，钢丝只是视觉。
 * 角色：head 进 scene.hazardGroup（统一即死判定），actor 负责逐帧摆位。
 */
BW.Mechanisms.add('hook', {
    create(scene, def) {
        const pivotX = def.x;
        const pivotY = def.y;
        const length = def.length || 300;
        const amplitude = def.amplitude != null ? def.amplitude : 0.5;
        const period = def.period || 2800;
        const phase = def.phase || 0;

        const gfx = scene.add.graphics().setDepth(16);
        const head = scene.add.image(pivotX, pivotY + length, 'hazard-hook').setDepth(17);
        scene.physics.add.existing(head);
        scene.hazardGroup.add(head);
        // 入组后再设一遍物理参数：Group 的默认值可能覆盖 add 之前设置的属性
        head.body.setAllowGravity(false);
        head.body.setImmovable(true);
        head.body.setCircle(16, head.width / 2 - 16, head.height / 2 - 16);

        const state = {
            head,
            gfx,
            broken: false,
            rearmAt: 0,
            hp: def.hp || 1,
            tick(time) {
                if (this.broken) {
                    if (time < this.rearmAt) return;
                    this.broken = false;
                    head.setActive(true).setVisible(true);
                    head.body.enable = true;
                }

                // 角度从竖直方向算起，正弦摆动；头部走圆弧
                const angle = amplitude * Math.sin((time / period) * Math.PI * 2 + phase);
                const x = pivotX + Math.sin(angle) * length;
                const y = pivotY + Math.cos(angle) * length;

                head.setPosition(x, y);
                head.body.updateFromGameObject();

                gfx.clear();
                gfx.lineStyle(3, 0x94a3b8, 0.85);
                gfx.lineBetween(pivotX, pivotY, x, y);
                gfx.fillStyle(0x334155, 1);
                gfx.fillCircle(pivotX, pivotY, 6);
            },
            breakHook() {
                if (this.broken) return;
                this.broken = true;
                this.rearmAt = scene.time.now + 3000;
                this.hp = 0;
                head.setActive(false).setVisible(false);
                head.body.enable = false;
                gfx.clear();
            },
            reset() {
                this.broken = false;
                this.hp = def.hp || 1;
                head.setActive(true).setVisible(true);
                head.body.enable = true;
            }
        };

        head.hookState = state;
        return state;
    }
});
