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

        // 主角姿势表 5 帧（256×256）：0 待机 / 1 向上射击 / 2 坐地 / 3 近战蓄力 / 4 近战命中
        this.load.spritesheet('player-poses', 'assets/sprites/player/player-poses-sheet.png', {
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
        this.load.json('pickups', 'src/data/pickups.json');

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
            enemies: this.cache.json.get('enemies'),
            pickups: this.cache.json.get('pickups')
        };

        this._createPlaceholderTextures();

        this.anims.create({
            key: 'player-walk',
            frames: this.anims.generateFrameNumbers('player', { start: 0, end: 11 }),
            frameRate: BW.CONFIG.animation.walkFps,
            repeat: -1
        });

        // 近战吸盘挥击：蓄力帧 → 命中帧
        this.anims.create({
            key: 'player-melee',
            frames: this.anims.generateFrameNumbers('player-poses', { start: 3, end: 4 }),
            frameRate: 14,
            repeat: 0
        });

        this.scene.start('TitleScene');
    }

    // 敌人 / 道具正式美术未产出前，用程序化贴图占位（后续直接替换 textureKey 即可）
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
        g.clear();

        // 外卖骑手：黄头盔 + 橙色保温箱 + 车轮
        g.fillStyle(0x111827, 1);
        g.fillCircle(28, 108, 14);
        g.fillCircle(72, 108, 14);
        g.fillStyle(0x475569, 1);
        g.fillCircle(28, 108, 6);
        g.fillCircle(72, 108, 6);
        g.fillStyle(0xf59e0b, 1);
        g.fillRoundedRect(48, 40, 40, 40, 6);
        g.fillStyle(0xb45309, 1);
        g.fillRect(50, 58, 36, 5);
        g.fillStyle(0x2563eb, 1);
        g.fillRoundedRect(22, 44, 34, 48, 10);
        g.fillStyle(0xfacc15, 1);
        g.fillCircle(36, 34, 18);
        g.fillStyle(0x1e293b, 1);
        g.fillRect(24, 32, 26, 6);
        g.fillStyle(0xf1c27d, 1);
        g.fillCircle(36, 40, 12);
        g.fillStyle(0x0f172a, 1);
        g.fillRect(30, 38, 5, 4);
        g.fillRect(40, 38, 5, 4);
        g.fillStyle(0x1d4ed8, 1);
        g.fillRect(26, 88, 14, 18);
        g.fillRect(40, 88, 14, 18);
        g.generateTexture('enemy-delivery-rider', 96, 122);
        g.clear();

        // 保洁大妈：绿围裙 + 灰发髻 + 拖把
        g.fillStyle(0xf8fafc, 1);
        g.fillRoundedRect(26, 44, 48, 48, 10);
        g.fillStyle(0x16a34a, 1);
        g.fillRoundedRect(30, 54, 40, 40, 8);
        g.fillStyle(0xf1c27d, 1);
        g.fillCircle(50, 30, 20);
        g.fillStyle(0x94a3b8, 1);
        g.fillCircle(50, 12, 13);
        g.fillStyle(0x0f172a, 1);
        g.fillRect(40, 30, 6, 4);
        g.fillRect(56, 30, 6, 4);
        g.lineStyle(2, 0x7f1d1d, 1);
        g.lineBetween(44, 40, 58, 40);
        g.fillStyle(0x1f2937, 1);
        g.fillRect(28, 92, 16, 24);
        g.fillRect(56, 92, 16, 24);
        g.fillStyle(0x92400e, 1);
        g.fillRect(74, 16, 6, 78);
        g.fillStyle(0xf1f5f9, 1);
        g.fillRoundedRect(66, 92, 22, 26, 4);
        g.generateTexture('enemy-cleaner-lady', 96, 122);
        g.clear();

        // 保安：藏青制服 + 帽子 + 防暴盾
        g.fillStyle(0x1e3a8a, 1);
        g.fillRoundedRect(20, 44, 44, 50, 8);
        g.fillStyle(0xf1c27d, 1);
        g.fillCircle(42, 30, 18);
        g.fillStyle(0x1e293b, 1);
        g.fillRoundedRect(22, 12, 40, 12, 5);
        g.fillRect(20, 24, 44, 5);
        g.fillStyle(0x0f172a, 1);
        g.fillRect(32, 30, 6, 4);
        g.fillRect(46, 30, 6, 4);
        g.fillStyle(0x1e3a8a, 1);
        g.fillRect(24, 94, 16, 24);
        g.fillRect(46, 94, 16, 24);
        g.fillStyle(0x334155, 1);
        g.fillRoundedRect(66, 34, 30, 66, 8);
        g.lineStyle(3, 0x64748b, 1);
        g.strokeRoundedRect(66, 34, 30, 66, 8);
        g.fillStyle(0xfbbf24, 1);
        g.fillCircle(81, 68, 7);
        g.generateTexture('enemy-guard', 102, 122);
        g.clear();

        // 流浪狗：低矮四条腿
        g.fillStyle(0x92400e, 1);
        g.fillRoundedRect(18, 14, 66, 30, 14);
        g.fillCircle(82, 20, 16);
        g.fillStyle(0x78350f, 1);
        g.fillTriangle(72, 8, 82, -8, 90, 10);
        g.fillStyle(0x111827, 1);
        g.fillCircle(88, 18, 3);
        g.fillRect(26, 40, 8, 14);
        g.fillRect(46, 40, 8, 14);
        g.fillRect(64, 40, 8, 14);
        g.fillStyle(0x92400e, 1);
        g.fillRect(10, 18, 12, 6);
        g.generateTexture('enemy-stray-dog', 110, 56);
        g.clear();

        // 鸽子群：灰白身体 + 翅膀
        g.fillStyle(0xcbd5e1, 1);
        g.fillEllipse(50, 40, 62, 30);
        g.fillCircle(78, 30, 13);
        g.fillStyle(0xf59e0b, 1);
        g.fillTriangle(88, 30, 100, 34, 88, 37);
        g.fillStyle(0x94a3b8, 1);
        g.fillEllipse(40, 24, 40, 16);
        g.fillStyle(0x111827, 1);
        g.fillCircle(82, 27, 3);
        g.generateTexture('enemy-pigeon', 100, 64);
        g.clear();

        // 建筑设计师：蓝马甲 + 夹图纸 + 手持丁字尺
        g.fillStyle(0x334155, 1);
        g.fillRoundedRect(30, 86, 15, 26, 6);
        g.fillRoundedRect(51, 86, 15, 26, 6);
        g.fillStyle(0xf1c27d, 1);
        g.fillCircle(48, 28, 19);
        g.fillStyle(0x0f172a, 1);
        g.fillRoundedRect(30, 10, 36, 14, 6);
        g.fillStyle(0x1d4ed8, 1);
        g.fillRoundedRect(22, 44, 52, 46, 10);
        g.fillStyle(0xf8fafc, 1);
        g.fillRoundedRect(10, 52, 18, 24, 3);
        g.lineStyle(2, 0x94a3b8, 1);
        g.lineBetween(13, 58, 25, 58);
        g.lineBetween(13, 64, 25, 64);
        g.fillStyle(0xf1c27d, 1);
        g.fillRect(64, 54, 12, 8);
        g.fillStyle(0xe2e8f0, 1);
        g.fillRect(62, 60, 34, 6);
        g.fillRect(74, 60, 6, 26);
        g.generateTexture('enemy-architect', 96, 116);
        g.clear();

        // 丁字尺投掷物（128×128，投掷时旋转）
        g.fillStyle(0xf8fafc, 1);
        g.fillRoundedRect(20, 52, 88, 16, 4);
        g.fillRoundedRect(56, 68, 16, 44, 4);
        g.lineStyle(3, 0x64748b, 1);
        g.strokeRoundedRect(20, 52, 88, 16, 4);
        g.strokeRoundedRect(56, 68, 16, 44, 4);
        g.generateTexture('tsquare', 128, 128);
        g.clear();

        // 拖把（保洁大妈投掷物）
        g.fillStyle(0x92400e, 1);
        g.fillRect(12, 2, 5, 24);
        g.fillStyle(0xf1f5f9, 1);
        g.fillRoundedRect(2, 22, 26, 16, 4);
        g.generateTexture('enemy-mop', 30, 40);
        g.clear();

        // 洁厕灵瓶
        g.fillStyle(0x15803d, 1);
        g.fillRoundedRect(8, 12, 16, 28, 5);
        g.fillStyle(0x22c55e, 1);
        g.fillRect(12, 18, 8, 14);
        g.fillStyle(0xf8fafc, 1);
        g.fillRect(12, 4, 8, 9);
        g.fillStyle(0x0ea5e9, 1);
        g.fillRect(10, 0, 12, 5);
        g.generateTexture('cleaner-bottle', 32, 44);
        g.clear();

        // 普通木箱
        g.fillStyle(0x78350f, 1);
        g.fillRect(0, 0, 64, 64);
        g.lineStyle(4, 0x92400e, 1);
        g.strokeRect(2, 2, 60, 60);
        g.lineStyle(4, 0xa16207, 1);
        g.lineBetween(4, 4, 60, 60);
        g.lineBetween(60, 4, 4, 60);
        g.generateTexture('crate', 64, 64);
        g.clear();

        // 特殊宝箱：金色 + 锁
        g.fillStyle(0xb45309, 1);
        g.fillRoundedRect(0, 8, 64, 56, 6);
        g.fillStyle(0xfbbf24, 1);
        g.fillRoundedRect(4, 12, 56, 20, 4);
        g.fillStyle(0x78350f, 1);
        g.fillRect(26, 30, 12, 12);
        g.fillStyle(0xfde68a, 1);
        g.fillCircle(32, 36, 4);
        g.lineStyle(3, 0xfde68a, 1);
        g.strokeRoundedRect(2, 10, 60, 52, 6);
        g.generateTexture('chest', 64, 64);
        g.clear();

        // 掉落物图标（10 种：红/蓝/绿/金便、巴豆汽水、开塞露、洁厕灵补给）
        this._iconTexture('icon-red', 0xef4444, '#fde68a', '火');
        this._iconTexture('icon-blue', 0x38bdf8, '#0c4a6e', '冰');
        this._iconTexture('icon-green', 0x22c55e, '#052e16', '腐');
        this._iconTexture('icon-gold', 0xfacc15, '#7c2d12', '金');
        this._iconTexture('icon-soda', 0xf97316, '#fff7ed', '汽');
        this._iconTexture('icon-laxative', 0xa855f7, '#faf5ff', '通');
        this._iconTexture('icon-cleaner', 0x16a34a, '#f0fdf4', '+3');

        g.destroy();
    }

    _iconTexture(key, fill, textColor, label) {
        if (this.textures.exists(key)) return;
        const tex = this.textures.createCanvas(key, 48, 48);
        const ctx = tex.getContext();
        ctx.clearRect(0, 0, 48, 48);
        ctx.fillStyle = 'rgba(15,23,42,0.35)';
        ctx.beginPath();
        ctx.arc(24, 26, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#' + fill.toString(16).padStart(6, '0');
        ctx.beginPath();
        ctx.arc(24, 24, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(248,250,252,0.9)';
        ctx.stroke();
        ctx.fillStyle = textColor;
        ctx.font = 'bold 20px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, 24, 25);
        tex.refresh();
    }
};
