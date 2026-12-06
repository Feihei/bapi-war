/*
 * 音频管理（策划案 9.6）
 * 优先走 BW.Sfx 程序化合成；合成器不可用时回退到旧音频文件，文件缺失则静默跳过。
 */
BW.SoundMgr = {
    game: null,
    muted: false,

    init(game) {
        this.game = game;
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
