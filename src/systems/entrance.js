/*
 * 胖子便便空降登场演出（开场 + 每次原地复活共用）。
 * 顺序：便便从画面上方坠落 → 砸地（镜头震动 + 尘土 + 音效）→ 胖子从便便里钻出 → 站定交还操作。
 * 演出期间：敌人全程停火（enemyFreezeUntil 覆盖整段），主角本体隐藏并冻结输入/物理，
 * 由独立演出精灵顶替；结束时恢复本体可见，再回调调用方做 respawn / 交还控制。
 */
BW.Entrance = {
    // x/y 为落点（脚底），onArrive 在站定、演出精灵销毁后调用；
    // keepBodyUntilLand：复生场景用——躺平的尸体保持可见到便便砸地那一刻再隐藏（开场不传，本体始终隐藏）
    play(scene, x, y, onArrive, keepBodyUntilLand) {
        const cfg = BW.CONFIG.player.entrance;
        const now = scene.time.now;
        const emergeMs = Math.round(cfg.emergeFrames / cfg.emergeFps * 1000);
        const totalMs = cfg.dropMs + cfg.shakeMs + emergeMs + cfg.holdMs;

        // 坠落瞬间即冻结敌人，覆盖整段演出；结束点再叠加调用方的复生宽限
        scene.enemyFreezeUntil = Math.max(
            scene.enemyFreezeUntil,
            now + totalMs + cfg.freezePadMs
        );

        const player = scene.player;
        // isHurt 是主角 update 的冻结开关：锁输入、免碰撞；本体隐藏，交给演出精灵
        player.isHurt = true;
        player.setVelocity(0, 0);
        if (player.body) player.body.enable = false;
        if (player.anims) player.anims.stop();
        if (!keepBodyUntilLand) player.setVisible(false);

        // 演出精灵与主角同规格（256 帧、脚底基线、显示缩放）
        const fx = scene.add.sprite(x, y - cfg.dropHeightPx, 'player-emerge', 0);
        fx.setOrigin(0.5, BW.CONFIG.player.footBaseline / 256);
        fx.setScale(BW.CONFIG.player.scale);
        fx.setDepth(player.depth + 1);

        // 1) 便便坠落（越掉越快）
        scene.tweens.add({
            targets: fx,
            y,
            duration: cfg.dropMs,
            ease: cfg.dropEase,
            onComplete: () => {
                // 2) 砸地：震动 + 尘土 + 音效
                scene.cameras.main.shake(cfg.shakeMs, cfg.shakeIntensity);
                BW.Effects.burst(x, y - 24, cfg.burstRadius, 0x7c4a1e);
                BW.SoundMgr.play('bump');
                // 尸体保持到砸地为止（复生场景），砸地即隐藏本体，交给钻出演出精灵
                if (keepBodyUntilLand) player.setVisible(false);

                // 3) 钻出（便便堆 → 露头 → 半身 → 站定）
                fx.play('player-emerge', true);
                // 4) 站定停顿后交还操作：恢复本体可见，回调里 respawn
                scene.time.delayedCall(emergeMs + cfg.holdMs, () => {
                    fx.destroy();
                    player.setVisible(true);
                    if (onArrive) onArrive();
                });
            }
        });

        return totalMs;
    }
};
