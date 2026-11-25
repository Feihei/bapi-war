/*
 * 音频管理（策划案 9.6）
 * 复用 bapi-run 的音效钩子思路：文件缺失则静默跳过，音频不阻塞开发。
 */
BW.SoundMgr = {
    game: null,
    muted: false,

    init(game) {
        this.game = game;
    },

    play(key) {
        if (this.muted || !this.game) return;
        if (!this.game.cache.audio.exists(key)) return;
        this.game.sound.play(key);
    }
};
