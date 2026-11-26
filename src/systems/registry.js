/*
 * 通用注册表（数据驱动与可扩展性设计）
 * 键冲突时 console.warn 并覆盖，便于热替换与调试。
 * 所有实例统一在此创建；实体类在定义处自注册，Game 场景只按 type 查表。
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

// 五张注册表统一在此创建。第一步只填充 EnemyTypes，其余供后续步骤使用。
BW.EnemyTypes = BW.createRegistry('EnemyTypes');
BW.WeaponEffects = BW.createRegistry('WeaponEffects');
BW.Projectiles = BW.createRegistry('Projectiles');
BW.PickupTypes = BW.createRegistry('PickupTypes');
BW.Mechanisms = BW.createRegistry('Mechanisms');
