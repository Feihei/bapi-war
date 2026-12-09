/*
 * Title：封面、操作说明、最高分、开始入口。
 */
BW.TitleScene = class TitleScene extends Phaser.Scene {
    constructor() {
        super('TitleScene');
    }

    create() {
        const width = this.scale.width;
        const height = this.scale.height;
        this.started = false;
        // 从结算页返回时收掉残留 BGM / 通关号角
        BW.Music.stop(300);

        // 背景渐变
        const bg = this.add.graphics().setDepth(-100);
        bg.fillGradientStyle(0x0f172a, 0x1e293b, 0x0a1018, 0x111827, 1);
        bg.fillRect(0, 0, width, height);

        // 远处月亮与楼群
        this.add.circle(1110, 140, 120, 0xfbbf24, 0.08);
        this._drawSkyline(width);

        // 地面
        this.add.rectangle(0, 640, width, 80, 0x0c131d).setOrigin(0, 0);
        this.add.rectangle(0, 640, width, 3, 0x2a3a4d).setOrigin(0, 0);

        // 吉祥物：便便 + 主角
        this.add.image(180, 596, 'bullet', 0).setScale(2.2).setAngle(-8).setDepth(5);
        const hero = this.add.sprite(1130, 648, 'player').setOrigin(0.5, BW.CONFIG.player.footBaseline / 256);
        hero.setScale(1).setDepth(5);
        hero.play('player-walk');

        // 标题
        const title = this.add.text(width / 2, 160, 'BAPI WAR', {
            fontFamily: 'Arial Black, Microsoft YaHei, sans-serif',
            fontSize: '112px',
            color: '#fbbf24',
            stroke: '#3b2a07',
            strokeThickness: 10
        }).setOrigin(0.5);
        title.setShadow(0, 10, 'rgba(0,0,0,0.55)', 0, true, true);

        this.add.text(width / 2, 266, '胖子开战 · 横版射击闯关', {
            fontFamily: 'Microsoft YaHei, Segoe UI, sans-serif',
            fontSize: '28px',
            color: '#cbd5e1'
        }).setOrigin(0.5);

        const best = this.registry.get('highScore') || 0;
        this.add.text(width - 32, 28, '最高分 ' + best, {
            fontFamily: 'Microsoft YaHei, Segoe UI, sans-serif',
            fontSize: '22px',
            color: '#94a3b8'
        }).setOrigin(1, 0);

        // 操作说明
        this.add.rectangle(width / 2, 486, 820, 190, 0x000000, 0.35)
            .setStrokeStyle(2, 0x334155);
        this.add.text(width / 2 - 380, 410,
            '移动    A / D   或   ← / →                跳跃    空格\n' +
            '射击    J（按住连射）                        瞄准    W / ↑ 向上 · S / ↓ 坐地\n' +
            '空中瞄准    S / ↓ + 射击 → 向下        单向平台    S / ↓ + 空格 穿落\n' +
            '调试    F1 显示碰撞箱',
            {
                fontFamily: 'Consolas, Microsoft YaHei, monospace',
                fontSize: '20px',
                color: '#dbe4f0',
                lineSpacing: 14
            });

        // 开始提示
        const startTip = this.add.text(width / 2, 618, '按 空格 / 回车 开始 · 或点击屏幕', {
            fontFamily: 'Microsoft YaHei, Segoe UI, sans-serif',
            fontSize: '26px',
            color: '#f8fafc'
        }).setOrigin(0.5);

        this.tweens.add({
            targets: startTip,
            alpha: 0.35,
            duration: 700,
            yoyo: true,
            repeat: -1
        });

        this.add.text(width - 24, height - 22, 'M1 游戏骨架', {
            fontFamily: 'Consolas, monospace',
            fontSize: '16px',
            color: '#475569'
        }).setOrigin(1, 1);

        const start = () => {
            if (this.started) return;
            this.started = true;
            BW.SoundMgr.play('ui.confirm');
            this.cameras.main.fadeOut(220, 0, 0, 0);
            this.time.delayedCall(230, () => this.scene.start('GameScene'));
        };

        this.input.keyboard.once('keydown-SPACE', start);
        this.input.keyboard.once('keydown-ENTER', start);
        this.input.once('pointerdown', start);

        this.cameras.main.fadeIn(260, 0, 0, 0);
    }

    _drawSkyline(width) {
        const g = this.add.graphics().setDepth(-50);
        const base = 642;
        const colors = [0x162132, 0x1a2739, 0x131e2c];
        let x = -40;
        let i = 0;
        while (x < width + 60) {
            const w = 70 + (i * 37) % 90;
            const h = 120 + (i * 53) % 220;
            g.fillStyle(colors[i % colors.length], 1);
            g.fillRect(x, base - h, w, h);
            // 窗户灯光
            g.fillStyle(0xfbbf24, 0.18);
            for (let wy = base - h + 18; wy < base - 18; wy += 26) {
                for (let wx = x + 14; wx < x + w - 14; wx += 24) {
                    if ((wx + wy + i) % 3 === 0) g.fillRect(wx, wy, 8, 12);
                }
            }
            x += w + 14;
            i++;
        }
    }
};
