/*
 * Result：结算（策划案 8.1 / 8.2）
 * 分数、评级、最高分、重开与返回标题。
 */
BW.ResultScene = class ResultScene extends Phaser.Scene {
    constructor() {
        super('ResultScene');
    }

    create(data) {
        const score = (data && data.score) || 0;
        const highScore = (data && data.highScore) || 0;
        const victory = !!(data && data.victory);
        const width = this.scale.width;
        const height = this.scale.height;

        const bg = this.add.graphics();
        bg.fillGradientStyle(0x0f172a, 0x1e293b, 0x0a1018, 0x111827, 1);
        bg.fillRect(0, 0, width, height);

        this.add.rectangle(width / 2, height / 2, 640, 460, 0x000000, 0.35)
            .setStrokeStyle(2, 0x334155);

        this.add.text(width / 2, 168, victory ? '任务完成' : '闯关失败', {
            fontFamily: 'Arial Black, Microsoft YaHei, sans-serif',
            fontSize: '56px',
            color: victory ? '#fbbf24' : '#f87171'
        }).setOrigin(0.5);

        const rating = this._calcRating(score);
        this.add.circle(width / 2, 300, 74, 0x111827)
            .setStrokeStyle(4, 0xfbbf24);
        this.add.text(width / 2, 300, rating, {
            fontFamily: 'Arial Black, Microsoft YaHei, sans-serif',
            fontSize: '72px',
            color: '#fbbf24'
        }).setOrigin(0.5);

        const rowStyle = {
            fontFamily: 'Microsoft YaHei, Segoe UI, sans-serif',
            fontSize: '24px',
            color: '#cbd5e1'
        };
        this.add.text(width / 2 - 200, 406, '得分', rowStyle);
        this.add.text(width / 2 + 200, 406, String(score), rowStyle)
            .setOrigin(1, 0);
        this.add.text(width / 2 - 200, 448, '最高分', rowStyle);
        this.add.text(width / 2 + 200, 448, String(highScore), rowStyle)
            .setOrigin(1, 0);

        this.add.text(width / 2, 524, '空格 / 回车  再来一次    ·    Esc  返回标题', {
            fontFamily: 'Microsoft YaHei, Segoe UI, sans-serif',
            fontSize: '20px',
            color: '#94a3b8'
        }).setOrigin(0.5);

        this._button(width / 2 - 150, 610, '再来一次', () => this._restart());
        this._button(width / 2 + 150, 610, '返回标题', () => this._toTitle());

        this.input.keyboard.once('keydown-SPACE', () => this._restart());
        this.input.keyboard.once('keydown-ENTER', () => this._restart());
        this.input.keyboard.once('keydown-ESC', () => this._toTitle());

        this.cameras.main.fadeIn(240, 0, 0, 0);
    }

    _calcRating(score) {
        if (score >= 8000) return 'S';
        if (score >= 6500) return 'A';
        if (score >= 5000) return 'B';
        return 'C';
    }

    _button(x, y, label, onClick) {
        const rect = this.add.rectangle(x, y, 260, 60, 0x1f2937)
            .setStrokeStyle(2, 0x475569)
            .setInteractive({ useHandCursor: true });

        this.add.text(x, y, label, {
            fontFamily: 'Microsoft YaHei, Segoe UI, sans-serif',
            fontSize: '24px',
            color: '#e5e7eb'
        }).setOrigin(0.5);

        rect.on('pointerover', () => rect.setFillStyle(0x273549));
        rect.on('pointerout', () => rect.setFillStyle(0x1f2937));
        rect.on('pointerup', onClick);
    }

    _restart() {
        BW.SoundMgr.play('ui.confirm');
        this.scene.start('GameScene');
    }

    _toTitle() {
        BW.SoundMgr.play('ui.confirm');
        this.scene.start('TitleScene');
    }
};
