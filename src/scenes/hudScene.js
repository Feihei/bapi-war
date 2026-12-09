/*
 * HudScene：常驻 UI（策划案 8.3）
 * 与 GameScene 并行运行，不受世界相机滚动影响。
 * 显示：命数、当前武器与弹药、洁厕灵余量、巴豆汽水 / 开塞露倒计时环、分数。
 * Boss 血条在 M4 接入。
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

        this.livesText = this.add.text(24, 16, '', {
            ...textStyle,
            fontSize: '26px',
            color: '#f87171'
        });

        this.weaponText = this.add.text(24, 52, '', textStyle);
        this.cleanerText = this.add.text(24, 84, '', {
            ...textStyle,
            fontSize: '20px',
            color: '#86efac'
        });

        // 增益倒计时环
        this.buffGfx = this.add.graphics();
        this.buffLabels = {
            soda: this.add.text(36, 150, '汽', {
                fontFamily: 'Microsoft YaHei, sans-serif',
                fontSize: '16px',
                color: '#fed7aa'
            }).setOrigin(0.5),
            laxative: this.add.text(92, 150, '通', {
                fontFamily: 'Microsoft YaHei, sans-serif',
                fontSize: '16px',
                color: '#e9d5ff'
            }).setOrigin(0.5)
        };

        this.scoreText = this.add.text(this.scale.width - 24, 18, '', {
            ...textStyle,
            fontSize: '26px',
            color: '#fbbf24'
        }).setOrigin(1, 0);

        const touchMode = this.sys.game.device.input.touch || /(?:\?|&)touch=1(?:&|$)/.test(window.location.search);
        if (!touchMode) {
            this.add.text(20, this.scale.height - 16, 'F1 碰撞箱 · J 射击 / K 洁厕灵', {
                fontFamily: 'Consolas, monospace',
                fontSize: '16px',
                color: '#64748b'
            }).setOrigin(0, 1);
        }

        // Boss 血条（顶部居中，交战前隐藏）
        this.bossBarBg = this.add.rectangle(this.scale.width / 2, 44, 640, 24, 0x0f172a, 0.86)
            .setStrokeStyle(2, 0x475569)
            .setVisible(false);
        this.bossBarFill = this.add.rectangle(this.scale.width / 2 - 318, 44, 636, 18, 0xef4444)
            .setOrigin(0, 0.5)
            .setVisible(false);
        this.bossName = this.add.text(this.scale.width / 2, 12, '', {
            fontFamily: 'Microsoft YaHei, Segoe UI, sans-serif',
            fontSize: '18px',
            color: '#f1f5f9'
        }).setOrigin(0.5, 0).setVisible(false);

        this.refresh();
    }

    update() {
        this.refresh();
    }

    refresh() {
        const maxLives = BW.CONFIG.player.maxLives;
        const lives = Phaser.Math.Clamp(this.registry.get('lives') || 0, 0, maxLives);
        this.livesText.setText('♥'.repeat(lives) + '♡'.repeat(maxLives - lives));

        const weaponId = this.registry.get('weaponId') || 'normal';
        const ammo = this.registry.get('weaponAmmo');
        const def = BW.DATA && BW.DATA.weapons ? BW.DATA.weapons[weaponId] : null;
        const name = def ? def.name : '便便枪';
        const ammoText = weaponId === 'normal' ? '∞' : String(Math.max(0, ammo || 0));
        this.weaponText.setText(name + '   ' + ammoText);

        const cleanerAmmo = this.registry.get('cleanerAmmo') || 0;
        this.cleanerText.setText('洁厕灵   ' + cleanerAmmo + '/' + BW.CONFIG.cleaner.max);

        this.scoreText.setText('分数  ' + (this.registry.get('score') || 0));

        this._drawBuffRings();
        this._refreshBossBar();
    }

    _refreshBossBar() {
        const game = this.scene.get('GameScene');
        const boss = game && game.boss;
        const show = !!(boss && boss.active && !boss.isDying && boss.engaged);

        this.bossBarBg.setVisible(show);
        this.bossBarFill.setVisible(show);
        this.bossName.setVisible(show);
        if (!show) return;

        const ratio = Phaser.Math.Clamp(boss.hp / Math.max(1, boss.maxHp), 0, 1);
        this.bossBarFill.width = 636 * ratio;
        this.bossBarFill.setFillStyle(boss.phase.id === 'P3' ? 0xf97316 : 0xef4444);
        this.bossName.setText(boss.def.name + '  ·  ' + boss.phase.id + '  ' + Math.ceil(boss.hp) + ' / ' + boss.maxHp);
    }

    _drawBuffRings() {
        const g = this.buffGfx;
        const total = BW.CONFIG.buff.durationMs;
        const sodaRemain = this.registry.get('sodaRemain') || 0;
        const laxRemain = this.registry.get('laxRemain') || 0;

        g.clear();
        this._ring(g, 36, 128, sodaRemain, total, 0xf97316);
        this._ring(g, 92, 128, laxRemain, total, 0xa855f7);

        this.buffLabels.soda.setAlpha(sodaRemain > 0 ? 1 : 0.3);
        this.buffLabels.laxative.setAlpha(laxRemain > 0 ? 1 : 0.3);
    }

    _ring(g, cx, cy, remain, total, color) {
        g.lineStyle(4, 0x334155, 1);
        g.strokeCircle(cx, cy, 18);

        if (remain <= 0) return;

        const ratio = Phaser.Math.Clamp(remain / total, 0, 1);
        g.lineStyle(4, color, 1);
        g.beginPath();
        g.arc(cx, cy, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio, false);
        g.strokePath();
    }
};
