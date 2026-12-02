/*
 * Preload：加载图片 / 精灵表 / JSON / 音频，显示进度条。
 * 数据文件统一挂到 BW.DATA，供逻辑层读取。
 */

// 敌人动作表：[textureKey, 文件名, 走路帧数, 攻击帧数, 走路 fps, 攻击 fps]
// 站立图由 make_sprites.ps1 生成；动作表由 build_anim_sheet.ps1 从 Pika H3 视频抽帧生成
const ENEMY_ART = [
    ['enemy-debt-collector', 'debt-collector', 8, 6, 8, 10],
    ['enemy-delivery-rider', 'delivery-rider', 8, 6, 8, 10],
    ['enemy-cleaner-lady', 'cleaner-lady', 8, 6, 8, 10],
    ['enemy-guard', 'guard', 8, 6, 8, 10],
    ['enemy-architect', 'architect', 8, 6, 8, 10],
    ['enemy-stray-dog', 'stray-dog', 6, 6, 12, 12]
];

/*
 * 工人 6 变体（Batch 3）：共用一套骨架，只换安全帽与工装色。
 * 正式美术到位后把下面 6 行并入 ENEMY_ART 即可 —— key 与占位贴图一致，
 * _createWorkerTextures 里的 put 逻辑会自动让位，代码侧不用改：
 *
 *   ['enemy-worker-shovel',   'worker-shovel',   8, 6, 8, 10],
 *   ['enemy-worker-brick',    'worker-brick',    8, 6, 8, 10],
 *   ['enemy-worker-drill',    'worker-drill',    8, 6, 8, 10],
 *   ['enemy-worker-cart',     'worker-cart',     8, 6, 8, 10],
 *   ['enemy-worker-scaffold', 'worker-scaffold', 8, 6, 8, 10],
 *   ['enemy-worker-weld',     'worker-weld',     8, 6, 8, 10]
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

        // 主角动作帧（Pika H3 首尾帧视频抽帧，256×256 透明底、脚底基线 y=250）
        const playerActions = [
            ['player-idle', 'player-idle-2-sheet.png'],
            ['player-jump', 'player-jump-2-sheet.png'],
            ['player-shoot', 'player-shoot-2-sheet.png'],
            ['player-hurt', 'player-hurt-2-sheet.png'],
            ['player-death', 'player-death-3-sheet.png'],
            ['player-sit-scoot', 'player-sit-scoot-4-sheet.png']
        ];
        playerActions.forEach(([key, file]) => {
            this.load.spritesheet(key, `assets/sprites/player/${file}`, {
                frameWidth: 256,
                frameHeight: 256
            });
        });

        // 便便弹 5 帧（128×128）
        this.load.spritesheet('bullet', 'assets/sprites/bullets/bullet-loop-sheet.png', {
            frameWidth: 128,
            frameHeight: 128
        });

        // 视差背景整幅图（2592×1072 不透明；区间 / 视差速度 / 纵向偏移见 level1.json 的 backdrop）
        this.load.image('bg-site-far', 'assets/bg/site/site-far-v3.png');
        this.load.image('bg-site-mid', 'assets/bg/site/site-mid-v3.png');
        this.load.image('bg-structure-mid', 'assets/bg/structure/structure-mid-v3.png');
        this.load.image('bg-top-mid', 'assets/bg/top/top-mid-v4.png');

        // 敌人与道具正式美术（256×256 透明底、脚底基线 y=250；道具沿用占位贴图的原始帧尺寸）
        // 敌人：站立图 + 走路 / 攻击两张 H3 视频抽帧动作表
        ENEMY_ART.forEach(([key, file, walkCount, attackCount]) => {
            this.load.image(key, `assets/sprites/enemies/${file}-idle.png`);
            this.load.spritesheet(key + '-walk-sheet', `assets/sprites/enemies/${file}-walk-${walkCount}-sheet.png`, {
                frameWidth: 256,
                frameHeight: 256
            });
            this.load.spritesheet(key + '-attack-sheet', `assets/sprites/enemies/${file}-attack-${attackCount}-sheet.png`, {
                frameWidth: 256,
                frameHeight: 256
            });
        });

        const propArt = [
            ['enemy-mop', 'enemy-mop'],
            ['tsquare', 'tsquare'],
            ['crate', 'crate'],
            ['chest', 'chest'],
            ['cleaner-bottle', 'cleaner-bottle']
        ];
        propArt.forEach(([key, file]) => {
            this.load.image(key, `assets/sprites/props/${file}.png`);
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
        this._createStageTextures();
        this._createWorkerTextures();

        // 跑步循环：源视频前 6 帧是同一姿势的静止段（逐帧差分几乎为 0），
        // 直接 0~11 循环会让角色每轮有一半时间“定住”，因此只取 6~11 的运动帧。
        this.anims.create({
            key: 'player-walk',
            frames: this.anims.generateFrameNumbers('player', { start: 6, end: 11 }),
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

        // H3 动作表缺图时跳过，逻辑层会回退到 player-poses 静态帧
        const mkAnim = (key, texture, start, end, fps, repeat) => {
            if (!this.textures.exists(texture) || this.anims.exists(key)) return;
            this.anims.create({
                key,
                frames: this.anims.generateFrameNumbers(texture, { start, end }),
                frameRate: fps,
                repeat
            });
        };
        mkAnim('player-idle', 'player-idle', 0, 1, BW.CONFIG.animation.idleFps, -1);
        mkAnim('player-jump', 'player-jump', 0, 1, BW.CONFIG.animation.jumpFps, 0);
        mkAnim('player-shoot', 'player-shoot', 0, 1, BW.CONFIG.animation.shootFps, 0);
        mkAnim('player-hurt', 'player-hurt', 0, 1, BW.CONFIG.animation.hurtFps, 0);
        mkAnim('player-death', 'player-death', 0, 2, BW.CONFIG.animation.deathFps, 0);
        mkAnim('player-sit-scoot', 'player-sit-scoot', 0, 3, BW.CONFIG.animation.sitScootFps, -1);

        // 敌人动作：走路 / 攻击均为 H3 视频抽帧循环（同一主图、同一缩放比例）
        ENEMY_ART.forEach(([key, file, walkCount, attackCount, walkFps, attackFps]) => {
            this.anims.create({
                key: key + '-walk',
                frames: this.anims.generateFrameNumbers(key + '-walk-sheet', { start: 0, end: walkCount - 1 }),
                frameRate: walkFps,
                repeat: -1
            });
            this.anims.create({
                key: key + '-attack',
                frames: this.anims.generateFrameNumbers(key + '-attack-sheet', { start: 0, end: attackCount - 1 }),
                frameRate: attackFps,
                repeat: -1
            });
        });

        this.scene.start('TitleScene');
    }

    // 敌人 / 道具正式美术未产出前，用程序化贴图占位（后续直接替换 textureKey 即可）
    _createPlaceholderTextures() {
        const g = this.make.graphics({ x: 0, y: 0, add: false });
        // 正式美术已加载时跳过对应占位贴图（贴图 key 由 load.image 优先占用）
        const put = (key, w, h) => {
            if (!this.textures.exists(key)) g.generateTexture(key, w, h);
        };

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

        put('enemy-debt-collector', 96, 116);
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
        put('enemy-delivery-rider', 96, 122);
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
        put('enemy-cleaner-lady', 96, 122);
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
        put('enemy-guard', 102, 122);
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
        put('enemy-stray-dog', 110, 56);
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
        put('enemy-architect', 96, 116);
        g.clear();

        // 丁字尺投掷物（128×128，投掷时旋转）
        g.fillStyle(0xf8fafc, 1);
        g.fillRoundedRect(20, 52, 88, 16, 4);
        g.fillRoundedRect(56, 68, 16, 44, 4);
        g.lineStyle(3, 0x64748b, 1);
        g.strokeRoundedRect(20, 52, 88, 16, 4);
        g.strokeRoundedRect(56, 68, 16, 44, 4);
        put('tsquare', 128, 128);
        g.clear();

        // 拖把（保洁大妈投掷物）
        g.fillStyle(0x92400e, 1);
        g.fillRect(12, 2, 5, 24);
        g.fillStyle(0xf1f5f9, 1);
        g.fillRoundedRect(2, 22, 26, 16, 4);
        put('enemy-mop', 30, 40);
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
        put('cleaner-bottle', 32, 44);
        g.clear();

        // 普通木箱
        g.fillStyle(0x78350f, 1);
        g.fillRect(0, 0, 64, 64);
        g.lineStyle(4, 0x92400e, 1);
        g.strokeRect(2, 2, 60, 60);
        g.lineStyle(4, 0xa16207, 1);
        g.lineBetween(4, 4, 60, 60);
        g.lineBetween(60, 4, 4, 60);
        put('crate', 64, 64);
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
        put('chest', 64, 64);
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

    /*
     * 工人 6 变体的占位（Batch 3）：
     * - enemy-worker-<kind>：256×256 共用骨架，只差工装色，物理体 150×210
     * - worker-hat：安全帽挂件，白色底图 + 运行时 tint（variant.hat 换色）
     * - enemy-brick：瓦工抛出的砖
     * 正式美术到位后只要同 key 的图被 load 进来，下面 generateTexture 自动跳过。
     */
    _createWorkerTextures() {
        const g = this.make.graphics({ x: 0, y: 0, add: false });

        // 工装色取自 enemies.json 的 variant.outfit（唯一数据源），这里只管画
        const WORKERS = Object.keys(BW.DATA.enemies)
            .map((k) => BW.DATA.enemies[k])
            .filter((d) => d.textureKey && d.textureKey.indexOf('enemy-worker-') === 0)
            .map((d) => [d.textureKey, Number(d.variant && d.variant.outfit) || 0x334155]);

        WORKERS.forEach(([key, outfit]) => {
            if (this.textures.exists(key)) return;

            // 靴
            g.fillStyle(0x0f172a, 1);
            g.fillRoundedRect(74, 236, 44, 18, 6);
            g.fillRoundedRect(138, 236, 44, 18, 6);
            // 裤腿
            g.fillStyle(0x334155, 1);
            g.fillRect(82, 176, 38, 64);
            g.fillRect(136, 176, 38, 64);
            // 反光工装
            g.fillStyle(outfit, 1);
            g.fillRoundedRect(86, 96, 84, 86, 10);
            // 反光条
            g.fillStyle(0xf8fafc, 0.9);
            g.fillRect(90, 138, 76, 10);
            g.fillRect(90, 158, 76, 6);
            // 手臂
            g.fillStyle(outfit, 1);
            g.fillRoundedRect(64, 104, 26, 62, 8);
            g.fillRoundedRect(166, 104, 26, 62, 8);
            // 手
            g.fillStyle(0xe8b98f, 1);
            g.fillCircle(77, 172, 13);
            g.fillCircle(179, 172, 13);
            // 脖子 / 头
            g.fillStyle(0xe8b98f, 1);
            g.fillRect(116, 84, 24, 16);
            g.fillCircle(128, 68, 26);
            // 面部阴影（朝向读得出来）
            g.fillStyle(0x0f172a, 0.55);
            g.fillRect(140, 60, 8, 12);

            g.generateTexture(key, 256, 256);
            g.clear();
        });

        /*
         * 安全帽：每个带 variant.hat 的敌人各生成一张「已上色」的贴图。
         * Canvas 渲染器不支持 setTint，靠 tint 换色在降级情况下会全部变白，
         * 所以把颜色烘进贴图；正式美术到位时按变体给 hatTexture 即可，
         * 同 key 的图被 load 进来时这里的生成会自动跳过。
         */
        Object.keys(BW.DATA.enemies).forEach((key) => {
            const v = BW.DATA.enemies[key].variant;
            if (!v || !v.hat || v.hatTexture) return;

            const texKey = 'worker-hat-' + key;
            if (this.textures.exists(texKey)) return;

            const color = typeof v.hat === 'string' ? Number(v.hat) : v.hat;
            const c = Phaser.Display.Color.IntegerToColor(color);
            const shade = Phaser.Display.Color.GetColor(
                Math.floor(c.red * 0.68), Math.floor(c.green * 0.68), Math.floor(c.blue * 0.68)
            );

            // 帽壳（上半圆）+ 帽檐
            g.fillStyle(color, 1);
            g.beginPath();
            g.arc(36, 26, 20, Math.PI, Math.PI * 2);
            g.fillPath();
            g.fillRoundedRect(20, 21, 32, 6, 3);
            g.fillRoundedRect(6, 26, 60, 8, 4);
            // 檐下阴影 + 帽壳高光
            g.fillStyle(shade, 1);
            g.fillRoundedRect(6, 30, 60, 4, 2);
            g.fillStyle(0xffffff, 0.4);
            g.fillRect(24, 12, 6, 11);
            g.fillStyle(0xffffff, 0.22);
            g.fillRect(32, 10, 4, 13);

            g.generateTexture(texKey, 72, 36);
            g.clear();
        });

        if (!this.textures.exists('enemy-brick')) {
            g.fillStyle(0x9a3412, 1);
            g.fillRoundedRect(0, 0, 28, 20, 3);
            g.fillStyle(0xb45309, 1);
            g.fillRect(3, 3, 22, 6);
            g.lineStyle(1, 0x7c2d12, 1);
            g.strokeRect(0.5, 0.5, 27, 19);
            g.generateTexture('enemy-brick', 28, 20);
            g.clear();
        }

        g.destroy();
    }

    /*
     * 关卡新增环境素材的占位（正式美术到位后改成 load.image 即可，put 逻辑会自动让位）：
     * - bg-shaft：攀爬段通屏竖图，1280×1600，中间 400px 是电梯井
     * - hazard-hook：塔吊吊钩头部
     */
    _createStageTextures() {
        const g = this.make.graphics({ x: 0, y: 0, add: false });

        if (!this.textures.exists('bg-shaft')) {
            const W = 1280;
            const H = 1600;
            // 两侧楼体
            g.fillStyle(0x0d1420, 1);
            g.fillRect(0, 0, W, H);
            g.fillStyle(0x172031, 1);
            g.fillRect(0, 0, 430, H);
            g.fillRect(850, 0, 430, H);

            // 井道内部
            g.fillStyle(0x1f2937, 1);
            g.fillRect(430, 0, 420, H);

            // 导轨
            g.fillStyle(0x475569, 1);
            g.fillRect(430, 0, 12, H);
            g.fillRect(838, 0, 12, H);

            // 脚手架横杆 + 安全网
            for (let y = 40; y < H; y += 120) {
                g.fillStyle(0x334155, 1);
                g.fillRect(430, y, 420, 8);
                g.fillStyle(0x94a3b8, 0.16);
                g.fillRect(442, y + 8, 396, 46);
            }

            // 两侧楼体窗洞
            g.fillStyle(0x080d16, 1);
            for (let y = 60; y < H; y += 160) {
                for (let x = 60; x < 400; x += 110) g.fillRect(x, y, 70, 100);
                for (let x = 880; x < 1220; x += 110) g.fillRect(x, y, 70, 100);
            }

            g.generateTexture('bg-shaft', W, H);
            g.clear();
        }

        if (!this.textures.exists('hazard-hook')) {
            // 吊钩：挂钩 + 钩身，48×48，判定圆在中心
            g.lineStyle(7, 0xcbd5e1, 1);
            g.beginPath();
            g.arc(24, 22, 13, Math.PI * 0.95, Math.PI * 2.1);
            g.strokePath();
            g.fillStyle(0xe2e8f0, 1);
            g.fillRect(20, 0, 8, 12);
            g.fillStyle(0x64748b, 1);
            g.fillCircle(32, 12, 4);
            g.generateTexture('hazard-hook', 48, 48);
            g.clear();
        }

        // Boss：塔吊吊厕所（300×340，身体 240×280，脚底对齐）
        if (!this.textures.exists('boss-toilet')) {
            // 水箱
            g.fillStyle(0xdbeafe, 1);
            g.fillRoundedRect(50, 14, 200, 92, 10);
            g.fillStyle(0xbfdbfe, 1);
            g.fillRoundedRect(40, 0, 220, 26, 8);
            // 便池
            g.fillStyle(0xf8fafc, 1);
            g.fillRoundedRect(30, 100, 240, 150, 26);
            g.fillStyle(0xe2e8f0, 1);
            g.fillRoundedRect(48, 248, 204, 40, 12);
            // 底座
            g.fillStyle(0x94a3b8, 1);
            g.fillRoundedRect(70, 286, 160, 50, 8);
            // 高光与描边
            g.lineStyle(6, 0xcbd5e1, 1);
            g.strokeRoundedRect(30, 100, 240, 150, 26);
            g.fillStyle(0xffffff, 0.7);
            g.fillRoundedRect(58, 118, 40, 110, 12);
            g.generateTexture('boss-toilet', 300, 340);
            g.clear();
        }

        // 塔身基座（弱点靶子）
        if (!this.textures.exists('boss-base')) {
            g.fillStyle(0x44403c, 1);
            g.fillRect(0, 20, 160, 120);
            g.fillStyle(0x78716c, 1);
            g.fillRect(0, 0, 160, 24);
            g.fillStyle(0xfbbf24, 1);
            for (let i = 0; i < 5; i++) g.fillRect(10 + i * 32, 96, 18, 26);
            g.lineStyle(4, 0x1c1917, 1);
            g.strokeRect(2, 22, 156, 116);
            g.generateTexture('boss-base', 160, 140);
            g.clear();
        }

        // 钢筋
        if (!this.textures.exists('hazard-rebar')) {
            g.fillStyle(0x94a3b8, 1);
            g.fillRect(6, 0, 12, 96);
            g.fillStyle(0xcbd5e1, 1);
            g.fillRect(8, 4, 4, 88);
            g.fillStyle(0x64748b, 1);
            g.fillRect(2, 88, 20, 8);
            g.generateTexture('hazard-rebar', 24, 96);
            g.clear();
        }

        // 集装箱
        if (!this.textures.exists('hazard-container')) {
            g.fillStyle(0x2563eb, 1);
            g.fillRect(0, 0, 200, 140);
            g.fillStyle(0x1d4ed8, 1);
            for (let x = 12; x < 200; x += 26) g.fillRect(x, 8, 10, 124);
            g.fillStyle(0x93c5fd, 1);
            g.fillRect(0, 0, 200, 12);
            g.fillRect(0, 128, 200, 12);
            g.lineStyle(6, 0x0f172a, 1);
            g.strokeRect(3, 3, 194, 134);
            g.generateTexture('hazard-container', 200, 140);
            g.clear();
        }

        // 卷纸
        if (!this.textures.exists('hazard-paper')) {
            g.fillStyle(0xf8fafc, 1);
            g.fillCircle(24, 24, 20);
            g.fillStyle(0xe2e8f0, 1);
            g.fillCircle(24, 24, 8);
            g.fillStyle(0xf1f5f9, 1);
            g.fillRect(24, 20, 20, 8);
            g.generateTexture('hazard-paper', 48, 48);
            g.clear();
        }

        // 水柱
        if (!this.textures.exists('hazard-water')) {
            g.fillStyle(0x38bdf8, 1);
            g.fillCircle(14, 14, 13);
            g.fillStyle(0x0ea5e9, 1);
            g.fillCircle(10, 10, 6);
            g.generateTexture('hazard-water', 28, 28);
            g.clear();
        }

        // 贴地水波
        if (!this.textures.exists('hazard-wave')) {
            g.fillStyle(0x22d3ee, 1);
            g.fillRoundedRect(0, 10, 48, 30, 14);
            g.fillStyle(0x67e8f9, 1);
            g.fillRoundedRect(6, 2, 18, 16, 8);
            g.generateTexture('hazard-wave', 48, 40);
            g.clear();
        }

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
