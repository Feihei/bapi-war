/*
 * 拆迁队壮汉（策划案 7.1）
 * 巡逻 → 发现玩家进入 alert → 加速冲撞 → 撞墙 / 巡逻边界硬直 → 冷却。
 * 行为复用 BW.Enemy 通用状态机，数值见 src/data/enemies.json 的 demolitionBrute。
 *
 * 美术暂沿用追债人的占位贴图（textureKey 仍是 enemy-debt-collector），
 * M5 正式美术到位时连同 textureKey 与 ENEMY_ART 一起改，避免现在就动 assets。
 */
BW.DemolitionBrute = class DemolitionBrute extends BW.Enemy {
    constructor(scene, x, y, placement) {
        super(scene, x, y, 'demolitionBrute', placement);
    }
};

BW.EnemyTypes.add('demolitionBrute', BW.DemolitionBrute);
