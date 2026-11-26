/*
 * 追债人（策划案 7.1）
 * 地面巡逻 → 发现玩家进入 alert → 加速冲撞 → 撞墙/巡逻边界硬直 → 冷却。
 * 数值见 src/data/enemies.json 的 debtCollector，行为复用通用状态机。
 */
BW.DebtCollector = class DebtCollector extends BW.Enemy {
    constructor(scene, x, y, placement) {
        super(scene, x, y, 'debtCollector', placement);
    }
};

BW.EnemyTypes.add('debtCollector', BW.DebtCollector);
