/*
 * 音频管理（策划案 9.6）
 * 优先走 BW.Sfx 程序化合成；合成器不可用时回退到旧音频文件，文件缺失则静默跳过。
 */
BW.SoundMgr = {
    game: null,
    muted: false,

    init(game) {
        this.game = game;
        BW.Music.game = game;
        if (BW.Sfx) BW.Sfx.init(game);
    },

    play(key, opts) {
        if (this.muted || !this.game) return;

        if (BW.Sfx && BW.Sfx.has(key)) {
            BW.Sfx.play(key, opts);
            return;
        }

        // 回退：旧素材仍存在时按原逻辑播放
        if (!this.game.cache.audio.exists(key)) return;
        this.game.sound.play(key);
    },

    setMuted(value) {
        this.muted = !!value;
        if (this.game) this.game.sound.mute = this.muted;
    }
};

/*
 * 背景音乐：按关卡段落切歌，交叉淡入淡出。
 * 音效仍走 BW.Sfx 程序化合成；这里只负责 assets/audio/bgm 下的整轨 BGM。
 * 静音统一由 game.sound.mute 控制，和 SoundMgr.setMuted 共用。
 */
BW.Music = {
    game: null,
    scene: null,
    currentKey: null,
    current: null,
    _fading: [],

    attach(scene) {
        this.scene = scene;
        this.game = scene.game;
    },

    detach() {
        this.scene = null;
    },

    play(key, opts) {
        opts = opts || {};
        if (!this.game || !key) return null;
        if (!this.game.cache.audio.exists(key)) {
            console.warn('[Music] missing audio: ' + key);
            return null;
        }
        // 循环曲只要还是当前曲就直接复用，避免音频上下文尚未就绪时重复 play()
        // 一次性曲子（通关号角）播完后允许再次触发
        if (this.currentKey === key && this.current) {
            if (this.current.isPlaying || opts.loop !== false) return this.current;
        }

        const cfg = BW.CONFIG.audio || {};
        const target = opts.volume != null ? opts.volume : (cfg.bgmVolume != null ? cfg.bgmVolume : 0.32);
        const fadeMs = opts.fadeMs != null ? opts.fadeMs : (cfg.bgmFadeMs != null ? cfg.bgmFadeMs : 700);

        const old = this.current;
        const snd = this.game.sound.add(key, {
            loop: opts.loop !== false,
            volume: 0
        });
        snd.play();
        this.current = snd;
        this.currentKey = key;
        this._fade(snd, 0, target, fadeMs);

        if (old && old !== snd) {
            const outMs = cfg.bgmCrossfadeMs != null ? cfg.bgmCrossfadeMs : 500;
            this._fadeOut(old, outMs);
        }
        return snd;
    },

    stop(fadeMs) {
        const snd = this.current;
        this.current = null;
        this.currentKey = null;
        if (!snd) return;

        const ms = fadeMs != null ? fadeMs : (BW.CONFIG.audio && BW.CONFIG.audio.bgmFadeMs) || 700;
        if (ms <= 0) {
            snd.stop();
            return;
        }
        this._fadeOut(snd, ms);
    },

    // GameScene 关闭时调用：胜利号角允许带进结算页，其余 BGM 立即收掉。
    // 交叉淡出中的旧曲子也要强制停，否则场景切换会留下一条没走完的淡出音轨。
    onSceneShutdown() {
        this._fading.forEach((snd) => {
            try { snd.stop(); } catch (e) { /* 已销毁 */ }
        });
        this._fading = [];

        if (this.currentKey === 'bgm-clear') {
            this.scene = null;
            return;
        }
        if (this.current) this.current.stop();
        this.current = null;
        this.currentKey = null;
        this.scene = null;
    },

    _fadeOut(sound, ms) {
        if (!sound) return;
        if (this._fading.indexOf(sound) < 0) this._fading.push(sound);
        this._fade(sound, sound.volume, 0, ms, () => {
            const i = this._fading.indexOf(sound);
            if (i >= 0) this._fading.splice(i, 1);
            sound.stop();
        });
    },

    _fade(sound, from, to, ms, done) {
        if (!sound) return;
        sound.setVolume(from);
        if (!this.scene || !this.scene.tweens) {
            sound.setVolume(to);
            if (done) done();
            return;
        }
        this.scene.tweens.addCounter({
            from: from,
            to: to,
            duration: Math.max(1, ms),
            onUpdate: (tw) => sound.setVolume(tw.getValue()),
            onComplete: () => {
                if (done) done();
            }
        });
    }
};
