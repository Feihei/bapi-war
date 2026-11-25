/*
 * HudScene：常驻 UI（策划案 8.3）
 * 与 GameScene 并行运行，不受世界相机滚动影响。
 * 当前显示：命数、当前武器、洁厕灵余量、分数；Boss 血条在 M4 接入。
 */
BW.HudScene = class HudScene extends Phaser.Scene {
    constructor() {
        super('HudScene');
    }

    create() {
        const textStyle = {
            fontFamily: 'Microsoft YaHei, Segoe UI, sans-serif',
            fontSize: '22px',
            color: '#e5e7eb'
        };

        this.livesText = this.add.text(24, 18, '', {
            ...textStyle,
            fontSize: '26px',
            color: '#f87171'
        });

        this.weaponText = this.add.text(24, 54, '', textStyle);
        this.cleanerText = this.add.text(24, 86, '', textStyle);

        this.scoreText = this.add.text(this.scale.width - 24, 18, '', {
            ...textStyle,
            fontSize: '26px',
            color: '#fbbf24'
        }).setOrigin(1, 0);

        this.add.text(20, this.scale.height - 16, 'F1 碰撞箱 · M1 骨架', {
            fontFamily: 'Consolas, monospace',
            fontSize: '16px',
            color: '#64748b'
        }).setOrigin(0, 1);

        this.refresh();
    }

    update() {
        this.refresh();
    }

    refresh() {
        const maxLives = BW.CONFIG.player.maxLives;
        const lives = Phaser.Math.Clamp(this.registry.get('lives') || 0, 0, maxLives);
        this.livesText.setText('♥'.repeat(lives) + '♡'.repeat(maxLives - lives));

        this.weaponText.setText('便便枪   ∞');

        const cleanerAmmo = this.registry.get('cleanerAmmo') || 0;
        this.cleanerText.setText('洁厕灵   ' + cleanerAmmo + '/20');

        this.scoreText.setText('分数  ' + (this.registry.get('score') || 0));
    }
};
