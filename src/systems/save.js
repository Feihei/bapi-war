/*
 * 本地存档：最高分持久化（策划案 8.1 / 10.2）
 * localStorage 不可用时静默降级，不阻塞游戏。
 */
BW.Save = {
    getHighScore() {
        try {
            return parseInt(localStorage.getItem(BW.CONFIG.saveKeys.highScore), 10) || 0;
        } catch (e) {
            return 0;
        }
    },

    setHighScore(score) {
        try {
            const best = Math.max(score, this.getHighScore());
            localStorage.setItem(BW.CONFIG.saveKeys.highScore, String(best));
            return best;
        } catch (e) {
            return score;
        }
    }
};
