/*
 * 程序化音效合成（P0）
 * 启动时用纯 DSP 生成 AudioBuffer，运行时只创建 BufferSource，不读任何音频文件。
 * 所有音色由「振荡器 + 噪声 + 状态变量滤波 + FM + 包络」组成，
 * 每个 key 预渲染多个变体，播放时随机取一个并叠加播放速率抖动，避免连射复读感。
 */
(function () {
    const SR = 22050;               // 音效采样率，低一档换取复古质感与内存
    const TWO_PI = Math.PI * 2;
    const PEAK = 0.9;               // 每个音色归一化后的峰值

    // ---------- 基础 DSP ----------

    // 确定性随机数，保证同一变体每次生成结果一致
    function mulberry32(seed) {
        let a = seed >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function makeOut(seconds) {
        return new Float32Array(Math.max(1, Math.ceil(SR * seconds)));
    }

    // attack 线性起音 + 幂次衰减
    function envAt(t, dur, attack, curve) {
        if (t <= 0 || t >= dur) return 0;
        const a = attack > 0 ? Math.min(1, t / attack) : 1;
        return a * Math.pow(1 - t / dur, curve);
    }

    // 单音：指数扫频，支持正弦 / 三角 / 锯齿 / 方波
    function addTone(out, opt) {
        const start = opt.start || 0;
        const dur = opt.dur;
        const f0 = opt.f0;
        const f1 = opt.f1 == null ? f0 : opt.f1;
        const gain = opt.gain == null ? 0.5 : opt.gain;
        const attack = opt.attack == null ? 0.004 : opt.attack;
        const curve = opt.curve == null ? 2 : opt.curve;
        const wave = opt.wave || 'sine';
        const i0 = Math.floor(start * SR);
        const n = Math.floor(dur * SR);
        let phase = 0;

        for (let i = 0; i < n; i++) {
            const p = i / n;
            const f = f0 * Math.pow(f1 / f0, p);
            phase += f / SR;
            phase -= Math.floor(phase);

            let v;
            if (wave === 'sine') v = Math.sin(phase * TWO_PI);
            else if (wave === 'triangle') v = 4 * Math.abs(phase - 0.5) - 1;
            else if (wave === 'saw') v = 2 * phase - 1;
            else v = phase < 0.5 ? 1 : -1;

            const idx = i0 + i;
            if (idx >= 0 && idx < out.length) {
                out[idx] += v * gain * envAt(i / SR, dur, attack, curve);
            }
        }
    }

    // 噪声：状态变量滤波器做低通 / 带通 / 高通，截止频率可扫
    function addNoise(out, opt) {
        const start = opt.start || 0;
        const dur = opt.dur;
        const gain = opt.gain == null ? 0.5 : opt.gain;
        const attack = opt.attack == null ? 0.003 : opt.attack;
        const curve = opt.curve == null ? 2 : opt.curve;
        const cut0 = opt.cut0 == null ? 2000 : opt.cut0;
        const cut1 = opt.cut1 == null ? cut0 : opt.cut1;
        const q = opt.q == null ? 1 : opt.q;
        const mode = opt.mode || 'band';
        const rand = opt.rand || Math.random;
        const i0 = Math.floor(start * SR);
        const n = Math.floor(dur * SR);

        let low = 0;
        let band = 0;
        let hpLow = 0;
        const damp = 1 / q;

        for (let i = 0; i < n; i++) {
            const p = i / n;
            const cut = Math.min(cut0 * Math.pow(cut1 / cut0, p), SR * 0.22);
            const x = rand() * 2 - 1;

            let v;
            if (mode === 'high') {
                // 一阶高通，避免 SVF 在高截止频率下失稳
                const alpha = 1 - Math.exp(-TWO_PI * cut / SR);
                hpLow += alpha * (x - hpLow);
                v = x - hpLow;
            } else {
                // Chamberlin SVF：低频 / 带通
                const f = 2 * Math.sin(Math.PI * cut / SR);
                low += f * band;
                const high = x - low - damp * band;
                band += f * high;
                v = mode === 'low' ? low : band;
            }

            const idx = i0 + i;
            if (idx >= 0 && idx < out.length) {
                out[idx] += v * gain * envAt(i / SR, dur, attack, curve);
            }
        }
    }

    // FM 金属音：载波 + 快速衰减的调制波
    function addFM(out, opt) {
        const start = opt.start || 0;
        const dur = opt.dur;
        const carrier = opt.carrier;
        const ratio = opt.ratio == null ? 1.5 : opt.ratio;
        const index = opt.index == null ? 3 : opt.index;
        const gain = opt.gain == null ? 0.5 : opt.gain;
        const curve = opt.curve == null ? 3 : opt.curve;
        const i0 = Math.floor(start * SR);
        const n = Math.floor(dur * SR);

        for (let i = 0; i < n; i++) {
            const t = i / SR;
            const mod = Math.sin(TWO_PI * carrier * ratio * t) * index * Math.exp(-t * 18);
            const v = Math.sin(TWO_PI * carrier * t + mod);
            const idx = i0 + i;
            if (idx >= 0 && idx < out.length) {
                out[idx] += v * gain * envAt(t, dur, 0.002, curve);
            }
        }
    }

    // 简易琶音，用于拾取 / 开箱
    function addArp(out, notes, step, dur, gain, wave) {
        notes.forEach((freq, i) => addTone(out, {
            start: i * step,
            dur,
            f0: freq,
            f1: freq,
            gain,
            attack: 0.004,
            curve: 2.4,
            wave: wave || 'sine'
        }));
    }

    // 峰值归一化 + 首尾短淡入淡出，避免爆音与削波
    function finalize(out, drive) {
        let peak = 0;
        for (let i = 0; i < out.length; i++) {
            let v = out[i];
            if (drive) v = Math.tanh(v * drive);
            out[i] = v;
            const a = Math.abs(v);
            if (a > peak) peak = a;
        }

        const fade = Math.min(Math.floor(SR * 0.004), Math.floor(out.length / 4));
        for (let i = 0; i < fade; i++) {
            const k = i / fade;
            out[i] *= k;
            out[out.length - 1 - i] *= k;
        }

        const norm = peak > 0.0001 ? PEAK / peak : 0;
        for (let i = 0; i < out.length; i++) out[i] *= norm;
        return out;
    }

    // ---------- 音色配方 ----------

    const RECIPES = {
        // 普通便便枪：短促「啵 + 湿噪声」
        'fire.normal': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.1);
            addNoise(out, { dur: 0.06, gain: 0.9, cut0: 2600, cut1: 700, q: 1.2, mode: 'band', rand, curve: 2.2 });
            addTone(out, { dur: 0.09, f0: 190, f1: 85, gain: 0.55, curve: 2 });
            return finalize(out);
        },

        // 红火便：低频轰鸣 + 焦裂噪声
        'fire.red': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.2);
            addNoise(out, { dur: 0.09, gain: 1.1, cut0: 1800, cut1: 350, mode: 'low', rand, curve: 1.8 });
            addTone(out, { dur: 0.06, f0: 220, f1: 90, gain: 0.45, wave: 'saw', curve: 2 });
            addTone(out, { dur: 0.16, f0: 75, f1: 42, gain: 0.7, curve: 2.4 });
            return finalize(out);
        },

        // 蓝冰便：高频玻璃泛音
        'fire.blue': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.14);
            addNoise(out, { dur: 0.05, gain: 0.8, cut0: 4200, cut1: 1600, q: 2, mode: 'band', rand, curve: 2.4 });
            addTone(out, { dur: 0.07, f0: 1500, f1: 1050, gain: 0.3, curve: 2.6 });
            addTone(out, { dur: 0.06, f0: 220, f1: 100, gain: 0.3, curve: 2.2 });
            return finalize(out);
        },

        // 绿腐蚀便：低沉双音 + 湿噪声
        'fire.green': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.16);
            addNoise(out, { dur: 0.07, gain: 0.8, cut0: 1200, cut1: 400, q: 1.6, mode: 'band', rand, curve: 2 });
            addTone(out, { dur: 0.09, f0: 260, f1: 120, gain: 0.4, wave: 'triangle', curve: 2 });
            addTone(out, { dur: 0.07, f0: 180, f1: 95, gain: 0.3, curve: 2 });
            return finalize(out);
        },

        // 金便：重型低频 + 长尾
        'fire.gold': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.28);
            addNoise(out, { dur: 0.12, gain: 1.2, cut0: 2200, cut1: 200, mode: 'low', rand, curve: 1.8 });
            addTone(out, { dur: 0.14, f0: 110, f1: 45, gain: 0.6, wave: 'saw', curve: 1.8 });
            addTone(out, { dur: 0.2, f0: 70, f1: 35, gain: 0.8, curve: 2 });
            return finalize(out);
        },

        // 近战挥击：由低到高的气流声
        'melee.swing': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.2);
            addNoise(out, { dur: 0.16, gain: 1.3, cut0: 450, cut1: 2600, q: 1.4, mode: 'band', rand, attack: 0.05, curve: 1.4 });
            addNoise(out, { dur: 0.12, gain: 0.4, cut0: 1800, cut1: 600, mode: 'band', rand, attack: 0.04, curve: 1.6 });
            return finalize(out);
        },

        // 近战命中：闷响 + 湿击
        'melee.hit': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.16);
            addTone(out, { dur: 0.13, f0: 120, f1: 48, gain: 0.9, curve: 2.2 });
            addNoise(out, { dur: 0.08, gain: 1.2, cut0: 900, cut1: 300, q: 1.4, mode: 'band', rand, curve: 2.4 });
            addTone(out, { dur: 0.05, f0: 300, f1: 150, gain: 0.25, wave: 'triangle', curve: 2 });
            return finalize(out);
        },

        // 肉身敌人中弹
        'enemy.hit.flesh': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.09);
            addNoise(out, { dur: 0.06, gain: 1.1, cut0: 900, cut1: 380, q: 1.3, mode: 'band', rand, curve: 2.6 });
            addTone(out, { dur: 0.07, f0: 250, f1: 130, gain: 0.45, curve: 2.4 });
            return finalize(out);
        },

        // 机械敌人中弹：FM 金属撞击
        'enemy.hit.mech': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.14);
            addFM(out, { dur: 0.11, carrier: 420, ratio: 1.73, index: 4.5, gain: 0.7, curve: 3 });
            addNoise(out, { dur: 0.04, gain: 0.9, cut0: 4200, cut1: 2200, q: 2, mode: 'band', rand, curve: 2.5 });
            return finalize(out);
        },

        // 肉身敌人死亡：较长溶解声
        'enemy.die.flesh': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.34);
            addNoise(out, { dur: 0.3, gain: 1.2, cut0: 1000, cut1: 220, mode: 'low', rand, curve: 1.8 });
            addTone(out, { dur: 0.26, f0: 200, f1: 55, gain: 0.6, wave: 'triangle', curve: 2 });
            addTone(out, { dur: 0.12, f0: 90, f1: 45, gain: 0.5, curve: 2 });
            return finalize(out);
        },

        // 机械敌人死亡：小爆炸 + 金属应力
        'enemy.die.mech': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.4);
            addNoise(out, { dur: 0.36, gain: 1.2, cut0: 2600, cut1: 180, mode: 'low', rand, curve: 2 });
            addFM(out, { dur: 0.2, carrier: 150, ratio: 1.4, index: 3, gain: 0.5, curve: 2.5 });
            addTone(out, { dur: 0.3, f0: 65, f1: 30, gain: 0.7, curve: 2 });
            return finalize(out, 1.4);
        },

        // 主角中弹：锯齿下滑 + 冲击噪声
        'player.hurt': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.28);
            addTone(out, { dur: 0.24, f0: 420, f1: 110, gain: 0.5, wave: 'saw', curve: 1.8 });
            addTone(out, { dur: 0.2, f0: 430, f1: 120, gain: 0.3, wave: 'saw', curve: 2 });
            addNoise(out, { dur: 0.18, gain: 0.7, cut0: 1400, cut1: 300, q: 1.2, mode: 'band', rand, curve: 2 });
            return finalize(out, 1.8);
        },

        // 主角死亡：更长的下坠嘶鸣
        'player.death': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.6);
            addTone(out, { dur: 0.55, f0: 330, f1: 55, gain: 0.55, wave: 'saw', curve: 1.4 });
            addTone(out, { dur: 0.5, f0: 280, f1: 48, gain: 0.3, wave: 'saw', curve: 1.6 });
            addNoise(out, { dur: 0.5, gain: 0.8, cut0: 1200, cut1: 120, mode: 'low', rand, curve: 1.6 });
            return finalize(out, 1.6);
        },

        // 洁厕灵爆炸：化学爆鸣 + 低频
        'explode.chem': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.55);
            addNoise(out, { dur: 0.45, gain: 1.4, cut0: 3200, cut1: 160, mode: 'low', rand, curve: 1.7 });
            addTone(out, { dur: 0.2, f0: 100, f1: 38, gain: 0.5, wave: 'saw', curve: 1.8 });
            addTone(out, { dur: 0.4, f0: 75, f1: 32, gain: 0.8, curve: 2 });
            return finalize(out, 1.5);
        },

        // 无人机坠机爆炸：噪声 + 金属共振
        'explode.drone': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.6);
            addNoise(out, { dur: 0.5, gain: 1.4, cut0: 3000, cut1: 220, mode: 'low', rand, curve: 1.8 });
            addFM(out, { dur: 0.35, carrier: 130, ratio: 2.1, index: 3.5, gain: 0.45, curve: 2.2 });
            addTone(out, { dur: 0.45, f0: 65, f1: 28, gain: 0.8, curve: 2 });
            return finalize(out, 1.6);
        },

        // 木箱碎裂：短促木裂 + 低频闷响
        'break.wood': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.28);
            addNoise(out, { dur: 0.2, gain: 1.1, cut0: 1900, cut1: 500, q: 1.2, mode: 'band', rand, curve: 1.8 });
            for (let i = 0; i < 3; i++) {
                addNoise(out, { start: i * 0.045, dur: 0.035, gain: 0.9, cut0: 3200, cut1: 1400, q: 2, mode: 'band', rand, curve: 2.6 });
            }
            addTone(out, { dur: 0.1, f0: 140, f1: 60, gain: 0.5, curve: 2 });
            return finalize(out, 1.2);
        },

        // 宝箱打开：上行琶音 + 高频闪光
        'chest.open': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.5);
            addArp(out, [523.25, 659.25, 783.99, 1046.5], 0.07, 0.16, 0.3, 'sine');
            addNoise(out, { start: 0.02, dur: 0.3, gain: 0.35, cut0: 5000, cut1: 9000, mode: 'high', rand, attack: 0.08, curve: 2 });
            return finalize(out);
        },

        // 拾取：三连上行音
        'pickup': () => {
            const out = makeOut(0.3);
            addArp(out, [1046.5, 1318.5, 1568.0], 0.05, 0.12, 0.32, 'sine');
            return finalize(out);
        },

        // 通用碰撞 / 跳跃 / 扣命提示音
        'bump': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.1);
            addTone(out, { dur: 0.08, f0: 150, f1: 65, gain: 0.7, curve: 2.2 });
            addNoise(out, { dur: 0.05, gain: 0.5, cut0: 700, cut1: 300, mode: 'low', rand, curve: 2.5 });
            return finalize(out);
        },

        // ---------- P1：移动 / 投掷 / 拾取 / 预警 ----------

        // 起跳：短促上滑
        'player.jump': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.18);
            addTone(out, { dur: 0.14, f0: 170, f1: 330, gain: 0.45, wave: 'triangle', curve: 2 });
            addNoise(out, { dur: 0.1, gain: 0.3, cut0: 600, cut1: 1400, q: 1.2, mode: 'band', rand, attack: 0.01, curve: 2 });
            return finalize(out);
        },

        // 落地：低频闷响
        'player.land': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.16);
            addTone(out, { dur: 0.12, f0: 120, f1: 50, gain: 0.7, curve: 2.2 });
            addNoise(out, { dur: 0.09, gain: 0.8, cut0: 700, cut1: 200, mode: 'low', rand, curve: 2.4 });
            return finalize(out);
        },

        // 投掷洁厕灵：短气流 + 瓶身破空
        'cleaner.throw': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.22);
            addNoise(out, { dur: 0.18, gain: 1.1, cut0: 500, cut1: 2400, q: 1.3, mode: 'band', rand, attack: 0.03, curve: 1.5 });
            addTone(out, { dur: 0.08, f0: 700, f1: 400, gain: 0.15, wave: 'triangle', curve: 2 });
            return finalize(out);
        },

        // 瓶身弹地：玻璃/塑料轻响
        'cleaner.bounce': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.14);
            addFM(out, { dur: 0.08, carrier: 1300, ratio: 2.1, index: 2.5, gain: 0.35, curve: 3 });
            addNoise(out, { dur: 0.03, gain: 0.4, cut0: 3500, cut1: 2000, mode: 'band', rand, curve: 2.5 });
            return finalize(out);
        },

        // 腐蚀池：短促气泡，低音量循环 tick
        'cleaner.pool': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.24);
            addNoise(out, { dur: 0.2, gain: 0.7, cut0: 1600, cut1: 500, q: 1.5, mode: 'band', rand, attack: 0.01, curve: 1.8 });
            addTone(out, { dur: 0.15, f0: 320, f1: 160, gain: 0.2, wave: 'triangle', curve: 2 });
            addTone(out, { start: 0.06, dur: 0.1, f0: 420, f1: 220, gain: 0.15, curve: 2.2 });
            return finalize(out);
        },

        // 特殊便便拾取
        'pickup.item': () => {
            const out = makeOut(0.32);
            addArp(out, [880, 1174.66, 1567.98], 0.045, 0.1, 0.3, 'sine');
            return finalize(out);
        },

        // 巴豆汽水 / 开塞露：更长的上行闪光
        'pickup.buff': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.4);
            addArp(out, [659.25, 880, 1046.5, 1318.51], 0.055, 0.14, 0.28, 'sine');
            addNoise(out, { start: 0.05, dur: 0.25, gain: 0.2, cut0: 6000, cut1: 9000, mode: 'high', rand, attack: 0.05, curve: 2 });
            return finalize(out);
        },

        // 洁厕灵补给
        'cleaner.refill': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.32);
            addArp(out, [783.99, 1046.5, 1318.51], 0.05, 0.12, 0.28, 'sine');
            addNoise(out, { dur: 0.2, gain: 0.3, cut0: 1500, cut1: 600, q: 1.5, mode: 'band', rand, attack: 0.02, curve: 2 });
            return finalize(out);
        },

        // 盾牌格挡：高频金属「叮」
        'shield.block': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.18);
            addFM(out, { dur: 0.12, carrier: 1500, ratio: 1.4, index: 2.2, gain: 0.5, curve: 3 });
            addNoise(out, { dur: 0.03, gain: 0.35, cut0: 5000, cut1: 3000, mode: 'high', rand, curve: 2.5 });
            return finalize(out);
        },

        // 敌人投掷出手
        'enemy.throw': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.24);
            addNoise(out, { dur: 0.2, gain: 1.0, cut0: 300, cut1: 1600, q: 1.2, mode: 'band', rand, attack: 0.02, curve: 1.5 });
            addTone(out, { dur: 0.09, f0: 180, f1: 90, gain: 0.2, curve: 2 });
            return finalize(out);
        },

        // 敌方投掷物砸地
        'projectile.impact': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.16);
            addTone(out, { dur: 0.12, f0: 160, f1: 60, gain: 0.6, curve: 2.2 });
            addNoise(out, { dur: 0.09, gain: 0.9, cut0: 750, cut1: 250, q: 1.3, mode: 'band', rand, curve: 2.4 });
            return finalize(out);
        },

        // 敌人起手预警：让玩家听出「要出招了」
        'enemy.telegraph': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.28);
            addTone(out, { dur: 0.22, f0: 180, f1: 320, gain: 0.3, wave: 'triangle', curve: 1.6 });
            addNoise(out, { dur: 0.2, gain: 0.45, cut0: 500, cut1: 1300, q: 1.3, mode: 'band', rand, attack: 0.08, curve: 1.5 });
            return finalize(out);
        },

        // ---------- P2：Boss / 场景 / UI ----------

        // Boss 受击：厚重金属
        'boss.hit': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.2);
            addFM(out, { dur: 0.14, carrier: 230, ratio: 1.9, index: 5, gain: 0.6, curve: 3 });
            addNoise(out, { dur: 0.1, gain: 0.9, cut0: 1600, cut1: 300, mode: 'low', rand, curve: 2.4 });
            addTone(out, { dur: 0.12, f0: 75, f1: 38, gain: 0.45, curve: 2.2 });
            return finalize(out);
        },

        // Boss 阶段切换：低频咆哮
        'boss.phase': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.85);
            addTone(out, { dur: 0.7, f0: 95, f1: 35, gain: 0.5, wave: 'saw', curve: 1.4 });
            addNoise(out, { dur: 0.65, gain: 1.2, cut0: 1300, cut1: 100, mode: 'low', rand, curve: 1.5 });
            addFM(out, { dur: 0.4, carrier: 65, ratio: 2.4, index: 3, gain: 0.35, curve: 2 });
            return finalize(out, 1.7);
        },

        // Boss 死亡：长爆炸 + 塌陷
        'boss.die': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(1.2);
            addNoise(out, { dur: 0.95, gain: 1.4, cut0: 3000, cut1: 80, mode: 'low', rand, curve: 1.5 });
            addTone(out, { dur: 0.8, f0: 60, f1: 24, gain: 0.9, curve: 1.8 });
            addFM(out, { dur: 0.5, carrier: 110, ratio: 1.6, index: 4, gain: 0.4, curve: 2 });
            return finalize(out, 1.6);
        },

        // 吊钩横扫
        'boss.attack.hook': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.55);
            addNoise(out, { dur: 0.45, gain: 1.2, cut0: 250, cut1: 2000, q: 1.3, mode: 'band', rand, attack: 0.05, curve: 1.2 });
            addFM(out, { dur: 0.18, carrier: 340, ratio: 2.8, index: 2.5, gain: 0.2, curve: 2.5 });
            addTone(out, { dur: 0.3, f0: 120, f1: 70, gain: 0.3, curve: 2 });
            return finalize(out);
        },

        // 钢筋 / 卷纸雨：多道下落呼啸
        'boss.attack.rain': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.5);
            [0, 0.08, 0.16].forEach((start, i) => {
                addTone(out, { start, dur: 0.28, f0: 1000 - i * 80, f1: 380, gain: 0.22, curve: 2 });
            });
            addNoise(out, { dur: 0.4, gain: 0.6, cut0: 1800, cut1: 400, q: 1.2, mode: 'band', rand, attack: 0.04, curve: 1.6 });
            return finalize(out);
        },

        // 集装箱砸地
        'boss.attack.slam': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.65);
            addNoise(out, { dur: 0.5, gain: 1.4, cut0: 2200, cut1: 100, mode: 'low', rand, curve: 1.7 });
            addTone(out, { dur: 0.42, f0: 55, f1: 26, gain: 0.9, curve: 2 });
            addFM(out, { dur: 0.25, carrier: 95, ratio: 1.5, index: 3.5, gain: 0.4, curve: 2.5 });
            return finalize(out, 1.5);
        },

        // 三向水柱
        'boss.attack.water': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.55);
            addNoise(out, { dur: 0.45, gain: 0.8, cut0: 800, cut1: 3200, q: 1.4, mode: 'band', rand, attack: 0.03, curve: 1.6 });
            addNoise(out, { dur: 0.4, gain: 0.5, cut0: 3000, cut1: 6000, mode: 'high', rand, attack: 0.05, curve: 1.8 });
            addTone(out, { dur: 0.3, f0: 420, f1: 260, gain: 0.2, curve: 1.8 });
            return finalize(out);
        },

        // 贴地水波
        'boss.attack.wave': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.55);
            addNoise(out, { dur: 0.45, gain: 1.0, cut0: 800, cut1: 200, mode: 'low', rand, curve: 1.8 });
            addTone(out, { dur: 0.4, f0: 90, f1: 50, gain: 0.5, curve: 2 });
            return finalize(out);
        },

        // 横向冲撞：引擎蓄力
        'boss.attack.charge': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.5);
            addTone(out, { dur: 0.35, f0: 70, f1: 190, gain: 0.45, wave: 'saw', curve: 1.5 });
            addNoise(out, { dur: 0.4, gain: 0.8, cut0: 350, cut1: 1400, q: 1.2, mode: 'band', rand, attack: 0.06, curve: 1.3 });
            addTone(out, { dur: 0.45, f0: 50, f1: 40, gain: 0.6, curve: 1.8 });
            return finalize(out);
        },

        // 检查点：温和提示
        'checkpoint': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.55);
            addArp(out, [523.25, 659.25, 783.99, 1046.5], 0.09, 0.2, 0.28, 'sine');
            addNoise(out, { start: 0.05, dur: 0.3, gain: 0.2, cut0: 5000, cut1: 8000, mode: 'high', rand, attack: 0.05, curve: 2 });
            return finalize(out);
        },

        // 场景转场：上行 whoosh
        'transition': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.65);
            addNoise(out, { dur: 0.55, gain: 1.2, cut0: 300, cut1: 2600, q: 1.2, mode: 'band', rand, attack: 0.12, curve: 1.1 });
            addTone(out, { dur: 0.4, f0: 140, f1: 320, gain: 0.2, wave: 'triangle', curve: 1.4 });
            return finalize(out);
        },

        // Boss 登场：两声低鸣
        'boss.intro': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(1.0);
            addTone(out, { dur: 0.5, f0: 110, f1: 55, gain: 0.5, wave: 'saw', curve: 1.5 });
            addTone(out, { start: 0.35, dur: 0.55, f0: 90, f1: 45, gain: 0.4, wave: 'saw', curve: 1.5 });
            addNoise(out, { dur: 0.8, gain: 1.0, cut0: 1200, cut1: 100, mode: 'low', rand, curve: 1.5 });
            return finalize(out, 1.5);
        },

        // UI 确认
        'ui.confirm': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(0.14);
            addTone(out, { dur: 0.08, f0: 880, f1: 1320, gain: 0.3, wave: 'square', curve: 2.2 });
            addNoise(out, { dur: 0.02, gain: 0.3, cut0: 4000, cut1: 3000, mode: 'high', rand, curve: 2.5 });
            return finalize(out);
        },

        // 胜利：上行号角 + 和弦
        'victory': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(1.0);
            addArp(out, [523.25, 659.25, 783.99, 1046.5], 0.1, 0.28, 0.3, 'sine');
            [523.25, 659.25, 783.99].forEach((freq) => {
                addTone(out, { start: 0.38, dur: 0.55, f0: freq, f1: freq, gain: 0.12, curve: 1.6 });
            });
            addNoise(out, { start: 0.1, dur: 0.6, gain: 0.15, cut0: 5000, cut1: 9000, mode: 'high', rand, attack: 0.15, curve: 2 });
            return finalize(out);
        },

        // 失败：下行收尾
        'defeat': (seed) => {
            const rand = mulberry32(seed);
            const out = makeOut(1.0);
            addArp(out, [392, 329.63, 261.63, 196], 0.12, 0.26, 0.3, 'triangle');
            addNoise(out, { dur: 0.7, gain: 0.5, cut0: 900, cut1: 120, mode: 'low', rand, attack: 0.05, curve: 1.6 });
            return finalize(out);
        }
    };

    // ---------- 混音参数：声部上限 / 最小间隔 / 音量 / 速率抖动 ----------

    const MIX = {
        'fire.normal': { max: 4, gap: 26, gain: 0.6, rate: 0.06 },
        'fire.red': { max: 4, gap: 30, gain: 0.65, rate: 0.05 },
        'fire.blue': { max: 4, gap: 30, gain: 0.55, rate: 0.05 },
        'fire.green': { max: 4, gap: 30, gain: 0.6, rate: 0.05 },
        'fire.gold': { max: 3, gap: 40, gain: 0.7, rate: 0.04 },
        'melee.swing': { max: 3, gap: 50, gain: 0.55, rate: 0.08 },
        'melee.hit': { max: 4, gap: 40, gain: 0.75, rate: 0.08 },
        'enemy.hit.flesh': { max: 8, gap: 12, gain: 0.5, rate: 0.12 },
        'enemy.hit.mech': { max: 6, gap: 12, gain: 0.55, rate: 0.1 },
        'enemy.die.flesh': { max: 6, gap: 25, gain: 0.55, rate: 0.1 },
        'enemy.die.mech': { max: 4, gap: 35, gain: 0.65, rate: 0.08 },
        'player.hurt': { max: 1, gap: 200, gain: 0.8, rate: 0.02 },
        'player.death': { max: 1, gap: 400, gain: 0.9, rate: 0 },
        'explode.chem': { max: 3, gap: 60, gain: 0.85, rate: 0.05 },
        'explode.drone': { max: 3, gap: 60, gain: 0.85, rate: 0.05 },
        'break.wood': { max: 3, gap: 35, gain: 0.7, rate: 0.08 },
        'chest.open': { max: 1, gap: 200, gain: 0.7, rate: 0.02 },
        'pickup': { max: 3, gap: 50, gain: 0.55, rate: 0.05 },
        'bump': { max: 4, gap: 45, gain: 0.5, rate: 0.08 },
        'player.jump': { max: 2, gap: 80, gain: 0.4, rate: 0.04 },
        'player.land': { max: 2, gap: 80, gain: 0.45, rate: 0.06 },
        'cleaner.throw': { max: 2, gap: 120, gain: 0.5, rate: 0.05 },
        'cleaner.bounce': { max: 3, gap: 60, gain: 0.3, rate: 0.08 },
        'cleaner.pool': { max: 2, gap: 260, gain: 0.28, rate: 0.1 },
        'pickup.item': { max: 2, gap: 80, gain: 0.45, rate: 0.03 },
        'pickup.buff': { max: 1, gap: 200, gain: 0.5, rate: 0.02 },
        'cleaner.refill': { max: 2, gap: 120, gain: 0.45, rate: 0.03 },
        'shield.block': { max: 3, gap: 60, gain: 0.5, rate: 0.08 },
        'enemy.throw': { max: 4, gap: 60, gain: 0.45, rate: 0.08 },
        'projectile.impact': { max: 4, gap: 50, gain: 0.4, rate: 0.1 },
        'enemy.telegraph': { max: 3, gap: 140, gain: 0.3, rate: 0.06 },
        'boss.hit': { max: 5, gap: 40, gain: 0.55, rate: 0.06 },
        'boss.phase': { max: 1, gap: 500, gain: 0.8, rate: 0.02 },
        'boss.die': { max: 1, gap: 800, gain: 0.9, rate: 0 },
        'boss.attack.hook': { max: 2, gap: 150, gain: 0.6, rate: 0.04 },
        'boss.attack.rain': { max: 2, gap: 150, gain: 0.5, rate: 0.04 },
        'boss.attack.slam': { max: 2, gap: 150, gain: 0.7, rate: 0.04 },
        'boss.attack.water': { max: 2, gap: 150, gain: 0.5, rate: 0.04 },
        'boss.attack.wave': { max: 2, gap: 150, gain: 0.55, rate: 0.04 },
        'boss.attack.charge': { max: 2, gap: 150, gain: 0.55, rate: 0.04 },
        'checkpoint': { max: 1, gap: 300, gain: 0.5, rate: 0.02 },
        'transition': { max: 1, gap: 400, gain: 0.55, rate: 0.02 },
        'boss.intro': { max: 1, gap: 800, gain: 0.7, rate: 0 },
        'ui.confirm': { max: 2, gap: 60, gain: 0.4, rate: 0.03 },
        'victory': { max: 1, gap: 800, gain: 0.7, rate: 0 },
        'defeat': { max: 1, gap: 800, gain: 0.7, rate: 0 },
        __default: { max: 6, gap: 20, gain: 0.6, rate: 0.06 }
    };

    // ---------- 播放引擎 ----------

    BW.Sfx = {
        ctx: null,
        master: null,
        buffers: {},
        states: {},
        ready: false,

        init(game) {
            if (this.ready) return;

            const sound = game && game.sound;
            const ctx = sound && sound.context;
            if (!ctx || typeof ctx.createBuffer !== 'function') return;

            this.ctx = ctx;

            // 主增益 → 压缩器 → Phaser 的静音/总音量节点（回退到 context.destination）
            this.master = ctx.createGain();
            this.master.gain.value = 0.85;

            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -18;
            comp.knee.value = 12;
            comp.ratio.value = 6;
            comp.attack.value = 0.003;
            comp.release.value = 0.15;

            this.master.connect(comp);
            comp.connect(sound.destination || ctx.destination);

            Object.keys(RECIPES).forEach((key) => {
                // 高频音多渲染一个变体，减少重复感
                const count = (key === 'fire.normal' || key === 'enemy.hit.flesh' ||
                    key === 'melee.hit' || key === 'explode.chem') ? 3 : 2;
                const list = [];

                for (let i = 0; i < count; i++) {
                    const samples = RECIPES[key](((i + 1) * 7919 + key.length * 131) >>> 0);
                    const buffer = ctx.createBuffer(1, samples.length, SR);
                    buffer.getChannelData(0).set(samples);
                    list.push(buffer);
                }

                this.buffers[key] = list;
            });

            this.ready = true;
        },

        has(key) {
            return !!(this.buffers[key] && this.buffers[key].length);
        },

        play(key, opts) {
            if (!this.ready) return false;

            const list = this.buffers[key];
            if (!list || !list.length) return false;

            // 浏览器未解锁时先恢复上下文，本次丢弃，避免恢复瞬间一堆音同时炸出来
            if (this.ctx.state === 'suspended') {
                this.ctx.resume();
                return false;
            }

            opts = opts || {};
            const mix = MIX[key] || MIX.__default;
            const state = this.states[key] || (this.states[key] = { last: -1, active: 0 });
            const now = this.ctx.currentTime;
            const gap = (mix.gap || 0) / 1000;

            if (gap > 0 && now - state.last < gap) return false;
            if (state.active >= (mix.max || 6)) return false;
            state.last = now;

            const source = this.ctx.createBufferSource();
            source.buffer = list[(Math.random() * list.length) | 0];

            const jitter = mix.rate == null ? 0.06 : mix.rate;
            const rateScale = opts.rate == null ? 1 : opts.rate;
            source.playbackRate.value = (1 + (Math.random() * 2 - 1) * jitter) * rateScale;

            const gain = this.ctx.createGain();
            gain.gain.value = (mix.gain == null ? 0.6 : mix.gain) * (opts.gain == null ? 1 : opts.gain);

            source.connect(gain);
            gain.connect(this.master);

            state.active += 1;
            source.onended = () => {
                state.active = Math.max(0, state.active - 1);
                source.disconnect();
                gain.disconnect();
            };
            source.start(now + (opts.delay || 0));
            return true;
        }
    };
})();
