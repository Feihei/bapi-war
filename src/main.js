/*
 * 启动入口：Phaser 3 零构建，1280×720 FIT + CENTER_BOTH。
 */
window.addEventListener('load', () => {
    // eslint-disable-next-line no-new
    window.game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: 'game-container',
        width: BW.CONFIG.width,
        height: BW.CONFIG.height,
        backgroundColor: '#0b1220',
        // Phaser 3.80 默认开启顶点像素取整；低速视差层每帧位移不足 1px 会被整像素跳步，
        // 表现为背景滚动一顿一顿。关闭后按亚像素绘制，滚动连续平滑。
        render: {
            roundPixels: false
        },
        scale: {
            mode: Phaser.Scale.FIT,
            autoCenter: Phaser.Scale.CENTER_BOTH
        },
        physics: {
            default: 'arcade',
            arcade: {
                gravity: { y: BW.CONFIG.gravityY },
                debug: BW.CONFIG.debug.collisionBoxes
            }
        },
        scene: [
            BW.BootScene,
            BW.PreloadScene,
            BW.TitleScene,
            BW.GameScene,
            BW.HudScene,
            BW.ResultScene
        ]
    });
});
