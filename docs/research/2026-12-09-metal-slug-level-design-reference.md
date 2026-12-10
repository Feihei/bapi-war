# Metal Slug 关卡设计研究 · bapi-war 借鉴参考

> 日期：2026-12-09
> 状态：研究记录；已确认借鉴点全部落地：★1（锁屏 wave）、★3（刷兵源压力阀）、2（教学版敌人变体）、5（补给前置）、4（Breather 段）、6（Mid-Boss），各自小节附落地记录；剩余为候选池（二期以上）。
> 用途：关卡设计的长线参考。后续做锁屏 wave / 刷兵源时，按本文的「落地建议」小节实施；数值遵循「不写魔法数、集中到配置」约定。

---

## 一、开发者一手设计理念（Nazca / Kujo / Meeher / 九条一马）

来自开发者访谈，是整套关卡设计逻辑的源头：

1. **「卷轴停停走走」与「一路不停」交替**
   初代关卡由两人分头设计：Meeher 的关卡是 scroll-and-stop（卷一段、锁屏、清完敌人再放行），Kujo 的关卡则持续滚动不停顿。两种节奏交替编排，是系列节奏感的公认来源。

2. **限制火力，成全关卡**
   九条一马放弃魂斗罗式 8 向射击，只留上下左右 4 向。正因火力受限，才能把敌人刷新的位置和频率安排得张弛有度。手雷的弧线投掷就是补盲手段。结论：**火力越弱、越受约束，关卡设计越要也越能讲究**。

3. **敌人在登场瞬间要「活着」**
   Nazca 特意制作大量「对玩法没用」的角色动画（ Enemy 杂谈、待机小动作），让每个杂兵有自己的生命感。bapi-war 已沿这条路走（五种登场演出 + "!" 预警），方向正确，继续保持。

4. **重生时刻要 dynamic and dramatic**
   Meeher 的设计观：即便玩家死亡还剩残机，敌人配置与难度也要把重生瞬间考虑进去，让重生既紧张又戏剧化，而不是原地干等。

---

## 二、三代经典关卡设计盘点

### 2.1 Metal Slug 1（1996）：教科书级的「张弛有度」

| 设计点 | 具体做法 |
|---|---|
| **新敌人首登场永远「最低攻击性」** | 第一关的直升机 R-Shobu 投弹又慢又疏，玩家先学会应对；后续关卡同一敌人投弹更快、空窗更小。每个敌人都有「教学版 → 进阶版」的渐进曲线 |
| **补给永远放在难关之前** | 难度曲线分析显示：两个难度大 spike（直升机段、坦克段）之前都精确放置武器道具与坦克补给——即使玩家丢了坦克也不至于绝路 |
| **锁屏 wave 教学** | 直升机出现时相机锁定，必须清完才能前进，玩家无法跳过该挑战 |
| **载具 = 中点奖励，且有代价** | 战车固定在关卡中点出现当「刺激的 powerup」；但战车笨重，后期敌人会围上来往车里扔手雷；跳车瞬间有无敌帧——攻防转换深度全在这。M1~M3 中点给车、M4 开头给车考验 situational awareness、M5 免费送两台预告苦战 |
| **一关多个记忆点** | M1 落石陷阱；M2 电栏（慢慢爬过 = 安全，冲过去 = 挨打）、桥上打沉汽船（敌人会爬上来修船反击）；M3 雪山攀爬 → 中 Boss 艾伦·奥尼尔 → 按钮开门 + TNT 炸墙 → 拿战车打坦克群 → 攻城巨炮 Boss。一段关卡的「地形 → 中 Boss → 机关 → 载具段 → Boss」编排堪称范本 |
| **POW 人质驱动探索** | 救人质给道具 + 屏幕计数，鼓励玩家冒险绕路；隐藏人质放在瀑布悬崖后这类「多看一眼」的位置 |
| **横向起步、纵向展开** | 前几关敌人多沿水平面（偶有坡地）布置，后半强调双轴空间、双向夹击——复杂度渐进，不做一次性全家桶 |

### 2.2 Metal Slug 2 / X（1998 / 99）：主题化关卡与隐藏奖励

| 设计点 | 具体做法 |
|---|---|
| **主题统一到机制层面** | M2 金字塔：敌人全是木乃伊，攻击会**把玩家变成木乃伊**（机动大减），捡解药恢复——主题不只是贴图，而是玩法状态 |
| **关卡自带情绪曲线** | 金字塔关先恐怖压抑（木乃伊群），塔顶转垂直攀爬，Boss 是从沙井里追着玩家冲上塔尖的 Aeshi Nero——情绪一路推着走 |
| **Breather 段** | M3 火车关前半是木乃伊地狱后的喘息：轻松跑打杂兵；中段突然三艘炮艇 + 空袭中 Boss Keesi（还会空投坦克下来）；松→紧→松的波浪。TV Tropes 明确把它列为系列 Breather Level 代表 |
| **环境可打出道具** | X 版大量「射环境给奖励」：打红绿灯、打烟囱冒烟、刺尸体捡宝石（捡完爆炸要跑）——探索奖励藏在互动里，成本极低 |
| **中 Boss 拦路** | Keesi 在火车关中段空袭，掉血后败退而非必死，为关底 Boss 留悬念 |
| **场景转换叙事** | M5 纽约：街道战 → 地铁隧道 → 地下实验室，垂直换层 + 场景换皮就是节奏切换点 |

### 2.3 Metal Slug 3（2000）：分支路线与「压力阀」设计

| 设计点 | 具体做法 |
|---|---|
| **分支路线** | 每关 2~5 条路线（M4 金字塔关 5 条），路线难度/奖励/玩法各异，选哪条路直接决定 Boss 战前手里有什么资源 |
| **「打掉刷兵源」压力阀** | M2 名场面：两侧敌人**无限刷新**，直到打爆头顶直升机刷兵才停——把「刷不停」的绝望变成「先斩源头」的目标 |
| **变身双刃剑** | 变成行尸走肉后机动差，但免疫部分攻击——Debuff 也能是策略 |
| **背景预示危险** | 宇宙关背景的石块坠落预示即将砸落的机雷——用背景叙事给玩家反应时间 |
| **机关解法多样化** | 最终关闸门三把锁上下排列，可贴门向上射打上面两把锁，避免被左侧无限刷的敌人喷死——给「正面硬刚」之外的位置解法 |
| **反面教材：最终关超长** | M5 占全程大半时间，节奏崩坏被玩家诟病；后续作品（MS4 起）流程越做越短也被批——最后一关宁可短而烈 |

### 2.4 通用公平性原则（贯穿三代）

- 亮色子弹 vs 弱化背景（muted backdrop）：弹幕永远在视觉上可读；MS3 后期画面杂讯遮弹是公认败笔，别学。
- 敌人从画面右刷为主，需要双向/多向进攻时，相机先切 Limited Scrolling 给玩家留反应空间。
- 初代「紧张但可行（feels doable）」；三代后半「锁定必死」是走下坡的起点——**任何局面都不能设计成无解必死**。

---

## 三、bapi-war 落地建议（结合 level1.json 现状）

现状：8800px 烂尾楼盘单关、`spawnGroups`（triggerX 触发刷兵）、17 个 `mechanisms`、climb 段（6800~7200）、`camera.boss` 锁定、toiletKing Boss、5 个 checkpoints、五种登场演出 + "!" 预警 + 入场宽限均已就位。

### ★ 1. 中段加「锁屏 wave 节点」（✅ 已落地 2026-12-09）

- **做法**：在 climb 段入口前后设 1~2 处锁屏节点：玩家到达 triggerX 后相机锁定，连续刷 2~3 波敌人，清完解锁放行。这就是原作节奏感的精髓（Meeher 式 scroll-and-stop）。
- **数据落点**：给 `camera` 或 `spawnGroups` 增加 lock 字段（lockX、clearAll 才放行），纯配置层改动，符合「数值集中到配置」约定。
- **注意**：锁屏圈定区域内敌人出场必须走既有登场演出（entry）路径，锁屏 ≠ 允许凭空刷兵；锁屏宽度以玩家仍能看到两侧入场点为宜。
- **落地记录（2026-12-09）**：
  - 数据：`spawnGroups[].lockScreen = { lockX }`，g6→3324、g8→5024（取 triggerX − 1280×anchorX，与到达触发点时镜头目标重合，视觉无缝）；数值 `camera.lockWave.playerRightGapPx` 进 `config.js`。
  - 行为：组激活即锁（`CameraMgr.lockWave`），清空解锁；pending 未刷出的敌人不算清空；锁定期间玩家被视野右缘钳制（左缘沿用既有 minX 规则），镜头只向前不回拉。
  - 死亡不重置：原地复活保留场上敌人与锁屏（与「一碰即死原地复活」一致）；整关重开时 `CameraMgr.setup` 清空 `lockWaveX`。
  - 验证：headless CDP 实测 14/14 通过（g6/g8 锁定值、镜头收敛 ±4、不回拉、右缘钳制、清空放行、解锁恢复推进、g1~g9 无卡点、Boss 不误触发、0 异常 0 意外死亡）；锁屏画面截图目视确认全部登场演出可见（`.tmp/shot_g6_locked.png` / `shot_g8_locked.png`）。测试脚本 `.tmp/test_lockwave2.py`（注意：g8 触发点前有木箱 c5，正常玩法打碎通过，脚本需传送到箱后触发）。
  - 遗留提示：g8 锁屏视野（5024~6304）内含 6100~6200 屋顶缺口，属可见地形杀，波次中坠落后按最近站稳点复活、锁屏持续，不算公平性违规。

### ★ 3. 「打掉刷兵源」压力阀（✅ 已落地 2026-12-09）

- **做法**：烂尾楼顶架一台刷兵机器（水泥泵车/警报发电机之类），不炸它则脚下小兵持续出，炸掉立刻安静。把「刷不停」的绝望转化为「先斩源头」的目标。
- **公平性兼容**：刷兵源本身放在明处（登场演出可见），与「!」预警 + 650ms 入场宽限 + 安全距离推迟刷出的兜底规则不冲突——源在明处，兵有演出。
- **数据落点**：新增一种 spawnGroup 类型（sourceId / spawnUntilAlive），源实体死亡时停止触发；数值进配置。
- **落地记录（2026-12-09）**：
  - 数据：mechanisms 新增 `alarmStation` 机关（alarm-1 @6020，hp 6，g8 锁屏视野内明处、5320~6100 屋顶平台上、缺口左侧）；g8 加 `source` 字段（mechId 引用机关、enemyType cameraDrone、intervalMs 2400、maxAlive 2、spawnX/Y/patrol/entry 战场位与登场方式）。
  - 代码：`BW.Mechanisms.add('alarmStation')`——关卡加载即常驻（玩家提前看到源头，公平性规范）+ 警报灯 alpha 脉动 + 复用 crateGroup 受击体系（子弹/洁厕灵爆炸/近战通吃，受击闪白）；碎裂时 `scene._onSpawnSourceDestroyed(mechId)` 通知场景。GameScene 组驱动：`_updateSourceSpawns`（组激活且源存活时按间隔刷兵，alive 满则顺延、一有空位立刻补上）+ `_spawnSourceEnemy`（动态构造 placement 走既有 `_spawnPlacement` 管线）+ `_onSpawnSourceDestroyed`；cleared 条件增加「源未摧毁不算清空」；兵带 `_fromSource` 标记，maxAlive 只限源兵同屏数（初始波不计）。
  - 公平性：源常驻明处 + 灯脉动可辨；源兵照走 edgeRight 登场演出 + 安全距离 + 入场宽限，绝不凭空出现；maxAlive=2 压而不溺。
  - 数值：机关耐久在 mechanisms 条目（hp 6，普通弹 6 发/红便 3 发）；刷兵间隔/同屏上限/战场位在关卡 source 字段；摧毁分 300 进 `config.spawnSource.score`，无魔法数。
  - 验证：headless CDP 实测 12/12（`.tmp/test_source.py`）——常驻生成、g8 锁屏激活、源首刷 cameraDrone、持续补充且同屏 ≤2、源未摧毁时不提前 cleared、打爆后 sourceDead + +300 分 + 机关消失、清残兵后 cleared 放行且停刷稳定、Boss 不误触发、0 意外死亡 0 异常；截图目视（`shot_g8_source.png` / `shot_g8_after.png`）源头明处可见、无人机入场演出可见、无凭空刷兵。
  - 测试注意：pending 挂起的敌人会超时兕底刷出，实测需循环 kill 到 cleared（单次 kill 会漏导致串行机制卡住）；游戏内截图用 `game.renderer.snapshot`（CDP captureScreenshot 在战斗场景繁忙时偶发空响应）。

### 2. 新敌人的「教学版 → 进阶版」曲线（✅ 已落地 2026-12-09）

- **做法**：出现 ≥ 2 次的敌人，首现组用最温和参数给学习窗口，复现时回到标准参数形成关内难度曲线；只出现一次的敌人谈不上复现，不硬做。
- **落地记录（2026-12-09）**：
  - 数据模型：enemies.json 条目级 `tuning: { tutorial: {...差值} }`，placement 级 `"tuning": "tutorial"` 引用；`BW.Enemy` 构造函数浅合并出实例级 def（projectile 等嵌套对象整体替换），全部敌人类（Worker/机械/Boss）统一生效，未来「进阶版」直接加 `tuning.veteran`；数值全部在 enemies.json，代码无魔法数。
  - 曲线编排（level1）：shovelWorker g1 教学（冲锋 130→100、预警 280→420ms、冷却 1100→1700ms、索敌 420→340）→ g2 标准；strayDog / cleanerLady / architect g5 教学（狗冲锋 300→220、脏水弹 300→220、回旋镖 300→220，预警/冷却同步放宽）→ g6/g8/g9 标准复现（g6 恰为锁屏 wave spike，「g5 学 → g6 考」与原作锁屏教学同构）；cameraDrone g7 教学（坠机预警 600→1000ms、速度 120→95、坠机半径 150→110）→ g10 标准；surveyDrone g8 教学（扫描预警 520→850ms、扫描速 420→300）→ g10 标准。
  - 设计原则：教学版不动 hp、不动伤害（一碰即死制下无意义），全部投入「反应窗口」（预警时长、弹速、冷却、索敌范围）——原作 R-Shobu「投弹又慢又疏」的工地翻译。
  - 验证：headless CDP 实测 25/25 通过（`.tmp/test_tuning.py`）：逐组读实例 def 断言教学/标准参数、组推进正常、全程无敌 0 意外死亡、0 运行时异常。
  - 遗留提示：g5 一个组同时首现三个新敌（狗/保洁/设计师），编排偏挤，后续拆组或错位首现更贴原作（属关卡编排，不在本项范围）；Boss 的 placement 无 tuning 字段，不受影响。

### 5. 补给前置（✅ 已落地 2026-12-09）

- **做法**：照原作「难关之前必有补给」规律，每个难度 spike 前 200~400px 精确摆道具；道具种类对应 spike 特性，不乱发。
- **落地记录（2026-12-09）**：
  - 数据落点：level1.json 新增顶层 `pickups` 数组（type/x/y/amount），代码侧 GameScene 新增 `_createLevelPickups()` 通用入口，走既有 `_spawnPickup` 管线，无新系统。
  - 点位编排（四个 spike）：pk-g6 red×20 @3560（第一锁屏战前 340px，红火便 d2 对 3 血壮汉效率翻倍）｜pk-g8 soda @5360（第二锁屏战前 240px，射速 buff）｜pk-g10 blue×20 @6480（空中组/climb 前 340px，蓝冰减速空中靶）｜pk-boss gold×5 @7620（Boss 前 380px，金便 d4 重火力）。与宝箱发放错开（宝箱已有 blue/cleaner/gold/泻药/red 各点位）。
  - 语义澄清：`pickup.maxOnField=1` 本意是动态掉落经济（场上不堆未拾取掉落）；静态补给是关卡设计内容，用 `isStatic` 标记豁免（动态 spawn 时重置标记防池复用残留），静态物不挤掉动态掉落、反之亦然。
  - 验证：headless CDP 实测 11/11 通过（`.tmp/test_pickups.py`）：静态 ×4 生成与坐标、四次拾取（weaponId/弹药/soda 生效）、动态掉落豁免、0 意外死亡 0 异常。

### 4. Breather 段 + 射环境出道具（✅ 已落地 2026-12-09）

- **做法**：锁屏 wave / 强制战之后、下个 spike 之前留一段无战斗喘息区，填可射击环境物件：射碎纯爽得分的 crate + 藏奖励的 chest，复用既有机关管线。
- **落地记录（2026-12-09）**：
  - 区间：6200~6800（g9 战后 → g10/climb 前），天然无刷兵（g10 triggerX 6820），cp4(6700) 落在区尾，重生方便；pk-g10 blue@6480 悬浮补给居中。
  - 内容（纯 level1.json 数据，零新代码）：c6/c7 crate @6250/6315（各 50 分纯爽打）+ chest-s2c @6580 藏 cleanerRefill×2（无时限，Boss 战实用，与既有宝箱发放不重复）。
  - 设计取舍：chest 不藏 buff 类（durationMs=10000，从 breather 走到 Boss 战已过期）；不新增“桶/保温杯”贴图，crate 本身就是工地元素，零素材改动。
  - 验证：headless CDP 实测 11/11 通过（`.tmp/test_breather.py`）：区内无刷兵、crate 逐个打碎加分、chest 掉落洁厕灵拾取生效（cleanerAmmo +3）、cp4 触发、Boss 不误触发、0 意外死亡 0 异常。测试注意：6100~6200 屋顶缺口与 c6 仅距 150px，测试站位需在缺口左侧 6050 朝右射。

### 6. Mid-Boss（✅ 已落地 2026-12-09）

- **做法**：Allen O'Neil 范式——比 Boss 弱、比杂兵凶的「人脸反派」拦路，掉血到阈值就骂骂咧咧撤退（不死），给 Boss 战留悬念。原建议在 climb 段顶拦路；落地时按几何调整为 **climb 段入口前**（Boss 场紧贴 climb 出口 7200，顶处无交战空间），撤退台词改为「坐电梯去楼顶告状」，悬念不变。
- **落地记录（2026-12-09）**：
  - 编排：新组 g9b（trigger 6480，g9 清完后串行触发），拆迁队长从井盖 mh2@6650 爬出（复用 manhole 登场演出管线，公平性合规）。
  - 数值（enemies.json `tuning.midboss` + placement `elite:true`）：hp 5×2=10（g6 标准版 3 → 复现加压，与借鉴点 2 曲线同构）、冲锋 240→250、预警 300→220ms、冷却 1200→900ms、硬直 250→180ms、体型 0.6→0.72。
  - 撤退机制（placement.retreat 数据驱动，代码只写框架）：hp ≤ atHpPct → 免疫伤害 + 败退台词 + 向右狂奔越过 despawnX(7020) 带尘土消失（不计分，组随 !active 放行）；玩家绕后 skipGapPx(280) / 登高 skipHeightPx(300，跳跃顶点约 215px 不会误触发) 也触发弃战——可跳过、无软锁。
  - 验证：headless CDP 实测 16/16（`.tmp/test_midboss.py`）：井盖登场、hp10/体型/光环、登场叫嚣、阈值前继续战斗、残血撤退、撤退免疫、逃跑消失组放行、撤退不计分、g10 串行激活、Boss 不误触、0 意外死亡 0 异常；截图目视（`shot_midboss_duel.png` / `shot_midboss_retreat.png`）登场叫嚣与精英光环可见。实现教训：撤退免疫必须完整覆盖 takeDamage（首版漏了逃跑期早退，测试抓出后补上）。

### 其余候选池（按建议顺序）

6. **主题化 Debuff（远期）**：木乃伊诅咒的工地翻译——踩进水泥坑短暂变「水泥人」减速；cementBlob 逻辑可借到地形上。
7. **背景预示**：backdrop 加预告动效层（Boss 前吊灯晃动/警报灯闪），暗示下一波空投；是最便宜的「给玩家反应时间」手段。
8. **重生戏剧化**：玩家检查点复活也套用登场演出（跳出来/滚进来 + 短暂无敌），复用 entry 系统。
9. **分支路线（二期+）**：单关阶段不急；多关后每关留 1 条支线，路线难度/奖励/Boss 前资源各异。

### 优先级结论

- 第一批（纯配置层）：★1 锁屏 wave ✅ → 教学版敌人变体 ✅ → 补给前置 ✅ → Breather 段 ✅。第一批全部完成。
- 第二批（涉及新实体/新系统）：★3 刷兵源 ✅ → Mid-Boss ✅。第二批全部完成。
- 第三批（二期再看）：Debuff 地形、背景预示、重生戏剧化、分支路线。

---

## 四、来源

- 开发者访谈（关卡分工、4 向射击设计、重生观）：[shmuplations.com](https://shmuplations.com/metalslug/)、[Time Extension](https://www.timeextension.com/features/the-making-of-metal-slug-i-never-thought-that-it-would-have-sequels)
- 初代难度曲线图解（补给前置规律、锁屏与 spike 的对应）：[Game Developer](https://www.gamedeveloper.com/design/how-tough-is-your-game-creating-difficulty-graphs)
- 逐关拆解（1~3 代敌人编排、锁屏实战）：[overclockworked.neocities.org](https://overclockworked.neocities.org/mslug/missions/)
- 公平性与视觉设计分析（弹幕可读性、必死局面批评）：[Daniel Primed](https://danielprimed.com/old_site/2020/05/metal-slug-anthology-visual-splendour-and-fairness/index.html)
- 相机滚动模式拆解（MS3 实例：静态线/锁定/恒速滚动）：[ShineRight Studio](https://shinerightstudio.com/posts/camera-moving-scene-scrolling-in-metal-slug-3/)
- 国内考据（开发史、初版被砍内容、X/3 代节奏评价）：[界面新闻·触乐](https://www.jiemian.com/article/3444462.html)、[FFSKY 一命通关 MS3 攻略](http://1lifeclear.ffsky.cn/184.htm)
- 各关结构与人质/道具布局：[Arcade Quartermaster](https://www.arcadequartermaster.com/mslug1_bosses.html)、[Metal Slug Wiki (Fandom)](https://metalslug.fandom.com/)
