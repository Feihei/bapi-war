# 数据驱动与可扩展性设计（架构演进提案）

> 状态：设计稿，待实施
> 日期：2026-11-26
> 关联：[2026-11-24-bapi-war-design.md](./2026-11-24-bapi-war-design.md)（总体策划）
> 适用里程碑：M4 开始前完成核心部分，M5 收尾期完成剩余迁移

## 1. 背景与问题

M1~M3 快速铺量过程中，扩展点以**硬编码分支**的形式散落在逻辑层。当前每新增一类内容需要触碰的代码如下：

| 扩展新内容 | 现状：必须修改的位置 | 具体行为 |
|---|---|---|
| 新敌人类型 | `game.js` `_createEnemy()` 的 switch | 按 `placement.type` 分发到 `BW.DebtCollector` 等 7 个类 |
| 新武器类型 | `weapons.json` + `bullet.js` `_applySkin()` + `game.js` `_applyWeaponEffects()` / `_weaponColor()` + `player.js` `applyWeaponPickup()` | 弹药皮肤是硬编码色表；效果按 `weapon.explodeRadius` / `weapon.splashWidth` / `weapon.id === 'red'` 特判；弹药上限按 `gold` 分支 |
| 新掉落物 | `game.js` `_collectPickup()` 的 switch + `pickup.js` 类型→图标映射 | `red/blue/gold/soda/laxative/cleanerRefill` 各一个 case |
| 新场景机关 | `game.js` `_createCrate()` / `_hitCrate()` 的 kind 分支 | 目前只有 `crate` / `chest` 两种，未来吊钩、混凝土矮墙、施工电梯都要加 |
| 新敌方投掷物 | `game.js` `spawnEnemyMop()` / `spawnEnemyBoomerang()` 各写一个专用方法 | 物理参数还散落在 `CONFIG.enemy.mopXxx` / `boomerangXxx` |

问题本质：**逻辑层（Game 场景）承担了"内容目录"的职责**。内容越多，分支越长，M4 Boss、M5 美术替换会继续恶化。

## 2. 设计目标

1. **新增内容只写 JSON**（+ 必要时一个小类文件并自注册），不改 Game 场景的分支逻辑
2. 零构建、无新依赖，延续 `BW` 全局命名空间与 `index.html` script 标签加载方式
3. 现有 M1~M3 行为完全不变（纯重构，回归验证兜底）
4. 不过度抽象：只注册表化"多实例内容"，全局单例参数不动

## 3. 核心机制：通用注册表 + 自注册

新建 `src/systems/registry.js`（约 40 行）：

```js
/*
 * 通用注册表工厂。
 * 键冲突时 console.warn 并覆盖，便于热替换与调试。
 */
BW.createRegistry = function (name) {
    const map = {};
    return {
        key: name,
        add(id, def) {
            if (map[id]) console.warn('[registry:' + name + '] 覆盖已存在键: ' + id);
            map[id] = def;
        },
        get(id) { return map[id]; },
        has(id) { return !!map[id]; },
        ids() { return Object.keys(map); }
    };
};
```

**自注册约定**：index.html 的 script 标签全部先于场景启动执行，因此实体类文件在定义处直接注册：

```js
// src/entities/minions.js
BW.EnemyTypes.add('deliveryRider', BW.DeliveryRider);
```

注册表实例统一在 `registry.js` 里创建：`BW.EnemyTypes` / `BW.WeaponEffects` / `BW.Projectiles` / `BW.PickupTypes` / `BW.Mechanisms`。

## 4. 五张注册表设计

### 4.1 敌人 `BW.EnemyTypes`

- 每个敌人类的注册键 = `enemies.json` 里的条目键（也是 `placement.type`）
- `game.js` `_createEnemy()` 简化为：

```js
_createEnemy(placement) {
    const y = placement.y != null ? placement.y : this.level.groundY;
    const Cls = BW.EnemyTypes.get(placement.type);
    return Cls ? new Cls(this, placement.x, y, placement) : null;
}
```

- **M4 Boss 复用同一张表**：`BW.EnemyTypes.add('toiletKing', BW.ToiletKing)`，Boss 场配置 `"type": "toiletKing"` 直接命中

**新增一个敌人的步骤**：
1. `enemies.json` 加条目（数值：hp/speed/detectRange/attackCooldownMs…）
2. 新建类文件，`class extends BW.Enemy`，覆写 `_updateIdle` / `_startAttack` / `_updateAttack` 钩子，末尾 `BW.EnemyTypes.add('xxx', BW.Xxx)`
3. `preload.js` 加占位贴图（正式美术阶段替换 textureKey 即可）
4. `index.html` 加 script 标签；`level1.json` 刷兵组引用 `"type": "xxx"`
5. Game 场景**零改动**

### 4.2 武器效果 `BW.WeaponEffects`

`weapons.json` 每把武器扩展为完整描述符：

```json
"red": {
    "id": "red", "name": "红火便", "ammo": 20,
    "fireIntervalMs": 200, "bulletSpeed": 700, "damage": 2,
    "explodeOnHit": true, "lifeMs": 2000,
    "skin": { "tint": 0xff7a45, "scale": 0.62 },
    "burstColor": 0xff7a45,
    "pickupAdd": 10, "maxAmmo": 30,
    "effects": [
        { "type": "explode", "radius": 90, "bonusAboveDamage": 2 },
        { "type": "slow", "factor": 0.5, "ms": 3000 }
    ]
}
```

- `bullet.js _applySkin()`：读 `weapon.skin`，删除硬编码 skins 表；普通枪无 skin 则 clearTint
- `game.js _applyWeaponEffects()`：改为效果执行器，遍历 `weapon.effects`，按 `type` 查 handler：

```js
_applyWeaponEffects(hitEnemy, bullet) {
    (bullet.weapon.effects || []).forEach((effect) => {
        const handler = BW.WeaponEffects.get(effect.type);
        if (handler) handler(this, hitEnemy, bullet, effect);
    });
}
```

- 内置 handler（迁移自现有逻辑，行为一一对应）：
  - `explode`：半径 AOE + `bonusAboveDamage`（红火便对上方单位加伤，迁自 `weapon.id === 'red'` 特判）+ 爆炸特效（`burstColor`）+ 震屏
  - `slow`：对命中者与 AOE 范围内敌人 `applySlow(factor, ms)`
  - `dotSplash`：绿便矩形溅射 + `applyDot(dps, ms)`
- `_weaponColor()` 删除；`player.js applyWeaponPickup()` 读 `weapon.pickupAdd/maxAmmo`，删除 gold 分支
- 效果间依赖（如 slow 依赖 explode 的范围）由 handler 签名约定：`explode` 把本帧范围内敌人集合挂到 `bullet._aoeSet`，后续效果复用，避免重复计算

**新增一个武器 = 纯 JSON**（组合现有效果）；新机制才需要加一个 handler（约 15 行）。

### 4.3 敌方投掷物 `BW.Projectiles`

- 现有两个投掷物抽象为 kind：`lob`（拖把，抛物线+落地消失）、`boomerang`（丁字尺，回旋+回收）
- `boomerang.js` 末尾 `BW.Projectiles.add('boomerang', BW.Boomerang)`；拖把抽成轻量 `BW.MopProjectile` 同法注册
- 物理/行为参数从 `CONFIG.enemy.mopXxx / boomerangXxx` 移入 `enemies.json` 投掷型敌人的条目：

```json
"cleanerLady": {
    "...": "...",
    "projectile": { "kind": "lob", "speedX": 300, "speedY": -420, "gravityY": 1200, "lifeMs": 3000 }
}
```

- `game.js` 的 `spawnEnemyMop` / `spawnEnemyBoomerang` 合并为一个泛化入口：

```js
spawnEnemyProjectile(kind, x, y, owner, target) {
    const Cls = BW.Projectiles.get(kind);
    const p = this.enemyProjectileGroup.get(0, 0);
    if (!Cls || !p) return null;
    p.launch(x, y, owner, target);
    return p;
}
```

- 投掷型敌人子类只负责"何时投"，"投什么"全部来自 `def.projectile`

### 4.4 掉落物 `BW.PickupTypes` + pickups.json

新建 `src/data/pickups.json`（Preload 阶段随其他 JSON 加载进 `BW.DATA.pickups`）：

```json
{
    "red":           { "icon": "icon-red",     "onCollect": "weapon",  "score": 200 },
    "blue":          { "icon": "icon-blue",    "onCollect": "weapon",  "score": 200 },
    "green":         { "icon": "icon-green",   "onCollect": "weapon",  "score": 200 },
    "gold":          { "icon": "icon-gold",    "onCollect": "weapon",  "score": 400 },
    "soda":          { "icon": "icon-soda",    "onCollect": "buff",    "buff": "soda",     "score": 200 },
    "laxative":      { "icon": "icon-laxative","onCollect": "buff",    "buff": "laxative", "score": 200 },
    "cleanerRefill": { "icon": "icon-cleaner", "onCollect": "cleaner", "score": 100 }
}
```

- [pickup.js](file:///e:/play/coding/bapi-war/src/entities/pickup.js)：构造时按 `BW.DATA.pickups[type]` 取图标，删除硬编码映射
- `game.js _collectPickup()`：switch → `BW.PickupTypes.get(def.onCollect)(this, player, def)`；内置 handler：`weapon`（`applyWeaponPickup(type, amount)`）、`buff`（`applyBuff(type)`）、`cleaner`（补给 +3 或满则加分）
- 精英掉落池 `eliteDropTable` 的 `type` 直接作为 pickups.json 键，加权池与拾取行为天然打通
- 宝箱 `content` 字段同样引用 pickups.json 键

**新增一种掉落 = JSON 一行**（复用三种 onCollect 之一）；全新行为才加 handler。

### 4.5 场景机关 `BW.Mechanisms`

- 把木箱/宝箱抽成两个机制定义（create / onHit 两钩子），宝箱的"开箱掉落 + 检查点关联"逻辑一并收进 `'chest'` 定义
- `level1.json` 的 `crates` + `chests` 两个数组合并为 `mechanisms` 数组，条目加 `kind`：

```json
"mechanisms": [
    { "kind": "crate", "id": "c1", "x": 1180, "y": 552 },
    { "kind": "chest", "id": "chest-s2a", "x": 4400, "y": 332, "content": "gold", "contentAmount": 5 }
]
```

- `game.js _createCrate() / _hitCrate()` 的 kind 分支 → `BW.Mechanisms.get(kind).create(scene, def)` / `.onHit(scene, mech, damage)`
- **未来塔吊吊钩、混凝土矮墙、单向平台变体、施工电梯 = 新增机制 kind**，M4/M5 直接受益；机关可自由携带自己的物理/血量/可破坏性参数

## 5. 明确不做的事（避免过度设计）

| 不动 | 理由 |
|---|---|
| `BW.CONFIG` 全局配置 | 单例参数（重力、镜头、近战范围、洁厕灵全局规则）不是"多实例扩展点"，放 config.js 语义更清晰 |
| `BW.Enemy` 通用状态机 | 子类覆写钩子的模式本身已是良好扩展点，只加注册表不改继承结构 |
| 限时增益（汽水/开塞露） | 只有 2 种且与玩家射击路径强耦合，等出现第 3 种再抽 `BW.BuffTypes` |
| 音效/贴图 | M5 美术替换走 textureKey 约定即可，不需要注册表 |

## 6. 实施顺序建议

1. **第一步（M4 前必须）**：`registry.js` + `BW.EnemyTypes`（M4 Boss 直接受益，改动最小）
2. **第二步**：`BW.WeaponEffects` + weapons.json 描述符化（消除最多特判）
3. **第三步**：`BW.Mechanisms`（M4 吊钩机关是硬需求）
4. **第四步**：`BW.PickupTypes` + `BW.Projectiles`（体感收益小，可随 M5 一起）

每步独立可交付、独立可回归，不要求一次性完成。

## 7. 回归验证清单

每步实施后逐项验证（沿用 `window.game` 浏览器调试通道）：

- [ ] 武器：red/blue/green/gold 各强制切换射击 → 皮肤 tint/scale、爆炸色、AOE 半径、减速、DoT、对上方加伤与重构前一致
- [ ] 开塞露拾取 → 贯穿 3 目标；金便拾取上限 8、普通特殊便便上限 30
- [ ] 敌人：`BW.EnemyTypes.ids()` 列出全部键 → 逐类实例化无异常；g5 建筑设计师投尺/回收全链路
- [ ] 机关：打破木箱 +50、宝箱掉落 blue×20 并计入 `destroyedChests`
- [ ] 洁厕灵投掷 + 液池 tick 行为不变
- [ ] **扩展性冒烟**：在 enemies.json 加假条目 + 注册测试类（不改 game.js）→ 刷兵组引用后能正常上场、被击杀、掉落，验证后删除
- [ ] 全程 console 无新增报错
