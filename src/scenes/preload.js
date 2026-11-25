/*
 * Preload：加载图片 / 精灵表 / JSON / 音频，显示进度条。
 * 数据文件统一挂到 BW.DATA，供逻辑层读取。
 */
BW.PreloadScene = class PreloadScene extends Phaser.Scene {
    constructor() {
        super('PreloadScene');
    }

    preload() {
        const width = this.scale.width;
        const height = this.scale.height;

        this.add.rectangle(width / 2, height / 2, 520, 180, 0x111827).setOrigin(0.5);
        const label = this.add.text(width / 2, height / 2 - 42, '加载中…', {
            fontFamily: 'Microsoft YaHei, Segoe UI, sans-serif',
            fontSize: '20px',
            color: '#e5e7eb'
        }).setOrigin(0.5);

        this.add.rectangle(width / 2, height / 2 + 10, 480, 16, 0x1f2937).setOrigin(0.5);
        const bar = this.add.rectangle(width / 2 - 238, height / 2 + 10, 0, 12, 0xfbbf24).setOrigin(0, 0.5);

        this.load.on('progress', (value) => {
            bar.width = 476 * value;
            label.setText('加载中… ' + Math.round(value * 100) + '%');
        });

        // 主角跑步循环 12 帧（256×256）
        this.load.spritesheet('player', 'assets/sprites/player/player-run-12-sheet.png', {
            frameWidth: 256,
            frameHeight: 256
        });

        // 便便弹 5 帧（128×128）
        this.load.spritesheet('bullet', 'assets/sprites/bullets/bullet-loop-sheet.png', {
            frameWidth: 128,
            frameHeight: 128
        });

        // 关卡与数值配置
        this.load.json('level1', 'src/data/level1.json');
        this.load.json('weapons', 'src/data/weapons.json');
        this.load.json('enemies', 'src/data/enemies.json');

        // 占位音效（与 bapi-run 一致，缺失时 SoundMgr 静默跳过）
        this.load.audio('fire', 'assets/audio/fire.mp3');
        this.load.audio('explode', 'assets/audio/explode.mp3');
        this.load.audio('bump', 'assets/audio/bump.mp3');
        this.load.audio('pickup', 'assets/audio/pickup.mp3');
    }

    create() {
        BW.DATA = {
            level1: this.cache.json.get('level1'),
            weapons: this.cache.json.get('weapons'),
            enemies: this.cache.json.get('enemies')
        };

        this._createPlaceholderTextures();

        this.anims.create({
            key: 'player-walk',
            frames: this.anims.generateFrameNumbers('player', { start: 0, end: 11 }),
            frameRate: BW.CONFIG.animation.walkFps,
            repeat: -1
        });

        this.scene.start('TitleScene');
    }

    // 敌人正式美术未产出前，用程序化贴图占位（后续直接替换 textureKey 即可）
    _createPlaceholderTextures() {
        const g = this.make.graphics({ x: 0, y: 0, add: false });

        // 追债人：红夹克 + 金链 + 催款单，96×116，脚底对齐
        g.fillStyle(0x1f2937, 1);
        g.fillRoundedRect(28, 86, 16, 26, 6);
        g.fillRoundedRect(52, 86, 16, 26, 6);
        g.fillStyle(0x0f172a, 1);
        g.fillRoundedRect(24, 106, 22, 10, 4);
        g.fillRoundedRect(50, 106, 22, 10, 4);

        g.fillStyle(0xb91c1c, 1);
        g.fillRoundedRect(18, 44, 60, 48, 12);
        g.fillStyle(0xf8fafc, 1);
        g.fillRoundedRect(42, 48, 12, 40, 3);
        g.lineStyle(3, 0xfbbf24, 1);
        g.beginPath();
        g.arc(48, 50, 12, Math.PI * 0.15, Math.PI * 0.85);
        g.strokePath();

        g.fillStyle(0xf1c27d, 1);
        g.fillCircle(48, 30, 20);
        g.fillStyle(0xf1c27d, 1);
        g.fillRect(60, 62, 14, 8);
        g.fillStyle(0x111827, 1);
        g.fillRoundedRect(27, 8, 42, 16, 7);
        g.fillRect(34, 26, 10, 4);
        g.fillRect(56, 26, 10, 4);
        g.fillStyle(0x7f1d1d, 1);
        g.fillRect(44, 38, 9, 3);

        g.fillStyle(0xf8fafc, 1);
        g.fillRect(66, 58, 22, 28);
        g.lineStyle(2, 0x94a3b8, 1);
        g.lineBetween(70, 66, 84, 66);
        g.lineBetween(70, 73, 84, 73);
        g.lineBetween(70, 80, 80, 80);

        g.generateTexture('enemy-debt-collector', 96, 116);
        g.destroy();
    }
};
