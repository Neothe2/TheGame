// ================== CONFIG ==================
        class Config {
            static VIEW = { WIDTH: 800, HEIGHT: 450 };
            static WORLD = { WIDTH: 2000, HEIGHT: 1200 };
            static PHYSICS = {
                GRAVITY_RISE: 0.56, GRAVITY_APEX: 0.34, GRAVITY_FALL: 0.80, GRAVITY_FASTFALL: 1.20,
                APEX_THRESHOLD: 2.3, RUN_SPEED: 5.8, GROUND_ACCEL: 1.85, GROUND_TURN_ACCEL: 3.0,
                AIR_ACCEL: 1.05, GROUND_FRICTION: 0.74, AIR_RESISTANCE: 0.976, WALL_SLIDE_SPEED: 2.0,
                TERMINAL_VELOCITY: 16.5, FASTFALL_TERMINAL: 19.5, DASH_SPEED: 19.0, DASH_DURATION: 8,
                JUMP_POWER: -12.9, JUMP_CUTOFF: 0.50, COYOTE_FRAMES: 7, WALL_COYOTE_FRAMES: 7,
                ENTITY_REPULSION: 1.2
            };
            static PLAYER_SIZE = 24;
            static PLAYER_DIAG = Math.round(24 * Math.SQRT2); // ~34px big Railcannon beam width!
            static COLORS = {
                BG: "#060912", PLAYER: "#ffe64d", PLAYER_EYES: "#0c0f16",
                ENEMY: "#ff2d55", GRUNT: "#ff3864", DRONE: "#48e8f5",
                JUGGERNAUT: "#ff8c24", PHANTOM: "#c45aff", SKITTERER: "#ffad29",
                BOSS: "#ff2447", DASH_ACTIVE: "#48e8f5", OVERDRIVE: "#ffe64d", STEEL: "#111622"
            };
        }

        // ================== UTILS ==================
        class Utils {
            static rand(min, max) { return Math.random() * (max - min) + min; }
            static clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
            static lerp(a, b, t) { return a + (b - a) * t; }
            static damp(cur, target, lambda) { return Utils.lerp(cur, target, 1 - Math.exp(-lambda)); }
            static dist(x1, y1, x2, y2) { return Math.hypot(x2 - x1, y2 - y1); }
            static getAngle(x1, y1, x2, y2) { return Math.atan2(y2 - y1, x2 - x1); }
            static angleDiff(a, b) {
                let d = b - a;
                while (d < -Math.PI) d += Math.PI * 2;
                while (d > Math.PI) d -= Math.PI * 2;
                return d;
            }
            static lerpAngle(a, b, t) { return a + Utils.angleDiff(a, b) * t; }
            static checkAABB(r1, r2) {
                return r1.x < r2.x + r2.width && r1.x + r1.width > r2.x && r1.y < r2.y + r2.height && r1.y + r1.height > r2.y;
            }
            static segmentRectHit(x1, y1, x2, y2, rect) {
                const dx = x2 - x1, dy = y2 - y1;
                let t0 = 0, t1 = 1;
                const clip = (p, q) => {
                    if (Math.abs(p) < 1e-8) return q >= 0;
                    const r = q / p;
                    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
                    else { if (r < t0) return false; if (r < t1) t1 = r; }
                    return true;
                };
                if (clip(-dx, x1 - rect.x) && clip(dx, rect.x + rect.width - x1) && clip(-dy, y1 - rect.y) && clip(dy, rect.y + rect.height - y1)) {
                    return { t: t0, x: x1 + dx * t0, y: y1 + dy * t0 };
                }
                return null;
            }
            static lineIntersectsRect(p1, p2, rect) { return !!Utils.segmentRectHit(p1.x, p1.y, p2.x, p2.y, rect); }
            static raycastPlatforms(x1, y1, x2, y2, platforms) {
                let best = null;
                for (const plat of platforms) {
                    const hit = Utils.segmentRectHit(x1, y1, x2, y2, plat);
                    if (hit && (!best || hit.t < best.t)) best = hit;
                }
                return best;
            }
            static raycastWorldEdge(x1, y1, ang) {
                const dx = Math.cos(ang), dy = Math.sin(ang);
                let tMax = 2400;
                if (dx > 1e-5) tMax = Math.min(tMax, (Config.WORLD.WIDTH - x1) / dx);
                else if (dx < -1e-5) tMax = Math.min(tMax, (0 - x1) / dx);
                if (dy > 1e-5) tMax = Math.min(tMax, (Config.WORLD.HEIGHT - y1) / dy);
                else if (dy < -1e-5) tMax = Math.min(tMax, (0 - y1) / dy);
                return { x: x1 + dx * tMax, y: y1 + dy * tMax };
            }
            static findGroundBelow(x, y, maxDist, platforms) {
                let bestY = y + maxDist, found = false;
                for (const p of platforms) {
                    if (x >= p.x && x <= p.x + p.width && p.y >= y - 4 && p.y < bestY) { bestY = p.y; found = true; }
                }
                return found ? bestY : null;
            }
            static distToSegment(px, py, x1, y1, x2, y2) {
                const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
                if (l2 < 1e-6) return Math.hypot(px - x1, py - y1);
                const t = Utils.clamp(((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2, 0, 1);
                return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
            }
        }

        // ================== PROCEDURAL FOLEY & CINEMATIC AUDIO ENGINE ==================
        // Uses waveshaper analog saturation, pink/brown noise, FM metallic clangs,
        // wet-concrete diffused stereo IR reverb, and ZERO arcade MIDI beeps!
        class SoundSystem {
            constructor() {
                this.ctx = null; this.master = null; this.sfxBus = null;
                this.saturator = null; this.slowmoFilter = null; this.reverbSend = null;
                this.noiseBuffer = null; this.pinkBuffer = null; this.ambienceGain = null;
                this.enabled = true; this.initialized = false;
                this.lastHitTickTime = 0; this.lastSlashTickTime = 0;
                this.lastChargePulse = 0;
            }
            _makeSaturationCurve(amount = 3.2) {
                const n = 256, curve = new Float32Array(n);
                for (let i = 0; i < n; i++) {
                    const x = (i * 2) / n - 1;
                    curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
                }
                return curve;
            }
            init() {
                if (this.initialized) {
                    if (this.ctx && this.ctx.state === "suspended" && this.enabled) this.ctx.resume().catch(() => { });
                    return;
                }
                try {
                    const AudioCtx = window.AudioContext || window.webkitAudioContext;
                    if (!AudioCtx) return;
                    this.ctx = new AudioCtx();

                    this.slowmoFilter = this.ctx.createBiquadFilter();
                    this.slowmoFilter.type = "lowpass";
                    this.slowmoFilter.frequency.value = 16000;
                    this.slowmoFilter.Q.value = 0.65;

                    // Soft analog saturation gives grit, punch & glue (kills thin plastic oscillator sound!)
                    this.saturator = this.ctx.createWaveShaper();
                    this.saturator.curve = this._makeSaturationCurve(2.2);
                    this.saturator.oversample = "2x";

                    // Warm low-end shelf + master glue compressor
                    const warmth = this.ctx.createBiquadFilter();
                    warmth.type = "lowshelf"; warmth.frequency.value = 140; warmth.gain.value = 3.5;
                    const highCut = this.ctx.createBiquadFilter();
                    highCut.type = "highshelf"; highCut.frequency.value = 6500; highCut.gain.value = -3.0;

                    const comp = this.ctx.createDynamicsCompressor();
                    comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 5.5;
                    comp.attack.value = 0.003; comp.release.value = 0.16;

                    this.master = this.ctx.createGain();
                    this.master.gain.value = this.enabled ? 0.85 : 0.0001;
                    this.sfxBus = this.ctx.createGain();
                    this.sfxBus.gain.value = 0.92;

                    // Diffused dark wet-concrete rooftop reverb (low-passed impulse tail)
                    const irLen = Math.floor(this.ctx.sampleRate * 0.52);
                    const irBuf = this.ctx.createBuffer(2, irLen, this.ctx.sampleRate);
                    for (let ch = 0; ch < 2; ch++) {
                        const d = irBuf.getChannelData(ch);
                        let lp = 0;
                        for (let i = 0; i < irLen; i++) {
                            const env = Math.pow(1 - i / irLen, 3.8);
                            const raw = (Math.random() * 2 - 1) * env;
                            lp = lp * 0.55 + raw * 0.45;
                            d[i] = lp;
                        }
                    }
                    const conv = this.ctx.createConvolver(); conv.buffer = irBuf;
                    this.reverbSend = this.ctx.createGain(); this.reverbSend.gain.value = 0.24;

                    // White & pink-weighted noise buffers (2.0s)
                    const nLen = Math.floor(this.ctx.sampleRate * 2.0);
                    this.noiseBuffer = this.ctx.createBuffer(1, nLen, this.ctx.sampleRate);
                    this.pinkBuffer = this.ctx.createBuffer(1, nLen, this.ctx.sampleRate);
                    const wd = this.noiseBuffer.getChannelData(0), pd = this.pinkBuffer.getChannelData(0);
                    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
                    for (let i = 0; i < nLen; i++) {
                        const w = Math.random() * 2 - 1;
                        wd[i] = w;
                        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
                        b2 = 0.96900 * b2 + w * 0.1538520; b3 = 0.86650 * b3 + w * 0.3104856;
                        b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
                        pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
                        b6 = w * 0.115926;
                    }

                    this.sfxBus.connect(this.saturator);
                    this.sfxBus.connect(this.reverbSend);
                    this.reverbSend.connect(conv);
                    conv.connect(this.saturator);
                    this.saturator.connect(warmth);
                    warmth.connect(highCut);
                    highCut.connect(this.slowmoFilter);
                    this.slowmoFilter.connect(comp);
                    comp.connect(this.master);
                    this.master.connect(this.ctx.destination);

                    // Atmospheric dark city rain + deep subtle 48Hz transformer hum
                    this.ambienceGain = this.ctx.createGain();
                    this.ambienceGain.gain.value = this.enabled ? 0.055 : 0;
                    const rain = this.ctx.createBufferSource(); rain.buffer = this.pinkBuffer; rain.loop = true;
                    const rainBp = this.ctx.createBiquadFilter(); rainBp.type = "bandpass"; rainBp.frequency.value = 1150; rainBp.Q.value = 0.35;
                    rain.connect(rainBp); rainBp.connect(this.ambienceGain);
                    const hum = this.ctx.createOscillator(); hum.type = "triangle"; hum.frequency.value = 48;
                    const humG = this.ctx.createGain(); humG.gain.value = 0.14;
                    const humLp = this.ctx.createBiquadFilter(); humLp.type = "lowpass"; humLp.frequency.value = 110;
                    hum.connect(humLp); humLp.connect(humG); humG.connect(this.ambienceGain);
                    this.ambienceGain.connect(this.master);
                    rain.start(); hum.start();

                    this.initialized = true;
                } catch (e) { }
            }
            setTimeScale(ts) {
                if (!this.slowmoFilter || !this.ctx) return;
                const cutoff = ts < 0.85 ? Utils.lerp(480, 16000, Math.pow(ts, 1.35)) : 16000;
                this.slowmoFilter.frequency.setTargetAtTime(cutoff, this.ctx.currentTime, 0.032);
            }
            toggle() {
                this.enabled = !this.enabled;
                if (this.master && this.ctx) {
                    const t = this.ctx.currentTime;
                    this.master.gain.setTargetAtTime(this.enabled ? 0.85 : 0.0001, t, 0.02);
                    if (this.ambienceGain) this.ambienceGain.gain.setTargetAtTime(this.enabled ? 0.055 : 0, t, 0.05);
                    if (this.enabled && this.ctx.state === "suspended") this.ctx.resume().catch(() => { });
                }
                return this.enabled;
            }
            _ready() {
                if (!this.enabled || !this.ctx || !this.sfxBus) return false;
                if (this.ctx.state === "suspended") this.ctx.resume().catch(() => { });
                return true;
            }
            _sub(f0, f1, dur, gain, delay = 0) {
                if (!this._ready()) return;
                try {
                    const t = this.ctx.currentTime + delay;
                    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
                    o.type = "sine"; o.frequency.setValueAtTime(f0, t);
                    o.frequency.exponentialRampToValueAtTime(Math.max(18, f1), t + dur);
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.linearRampToValueAtTime(gain, t + 0.003);
                    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
                    o.connect(g); g.connect(this.sfxBus); o.start(t); o.stop(t + dur + 0.02);
                } catch (e) { }
            }
            _fmMetal(baseFreq, modRatio, modIndex, dur, gain, delay = 0) {
                if (!this._ready()) return;
                try {
                    const t = this.ctx.currentTime + delay;
                    const car = this.ctx.createOscillator(), mod = this.ctx.createOscillator();
                    const mg = this.ctx.createGain(), g = this.ctx.createGain();
                    car.type = "sine"; mod.type = "sine";
                    car.frequency.setValueAtTime(baseFreq, t);
                    mod.frequency.setValueAtTime(baseFreq * modRatio, t);
                    mg.gain.setValueAtTime(baseFreq * modIndex, t);
                    mg.gain.exponentialRampToValueAtTime(1, t + dur * 0.7);
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.linearRampToValueAtTime(gain, t + 0.002);
                    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
                    mod.connect(mg); mg.connect(car.frequency); car.connect(g); g.connect(this.sfxBus);
                    car.start(t); mod.start(t); car.stop(t + dur + 0.02); mod.stop(t + dur + 0.02);
                } catch (e) { }
            }
            _noise(dur, gain, fType, f0, f1, q = 1.0, delay = 0, usePink = true) {
                if (!this._ready() || !this.pinkBuffer) return;
                try {
                    const t = this.ctx.currentTime + delay;
                    const src = this.ctx.createBufferSource();
                    src.buffer = usePink ? this.pinkBuffer : this.noiseBuffer;
                    const f = this.ctx.createBiquadFilter(); f.type = fType;
                    f.frequency.setValueAtTime(Math.max(40, f0), t);
                    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
                    f.Q.value = q;
                    const g = this.ctx.createGain();
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.linearRampToValueAtTime(gain, t + Math.min(0.003, dur * 0.15));
                    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
                    src.connect(f); f.connect(g); g.connect(this.sfxBus);
                    src.start(t, Math.random() * 1.1, Math.min(dur + 0.05, 1.9));
                } catch (e) { }
            }

            // Crisp suppressed tactical SMG crack (zero chirpy arcade tones!)
            playUzi(isOver = false) {
                const j = 0.90 + Math.random() * 0.20, b = isOver ? 1.15 : 1.0;
                this._noise(0.028, 0.36, "highpass", 1900 * j * b, 700, 0.7, 0, false);
                this._noise(0.065, 0.32, "bandpass", 1150 * j, 360, 1.1, 0, true);
                this._sub(175 * j, 58, 0.048, 0.28);
            }
            // Heavy chesty street-cannon boom + mechanical double-click pump rack
            playShotgun(ch = 0) {
                const k = 1 + ch * 0.22;
                this._noise(0.055, 0.58 * k, "highpass", 2200, 420, 0.6, 0, false);
                this._noise(0.36, 0.62 * k, "lowpass", 1800, 140, 0.9, 0, true);
                this._sub(148 * k, 26, 0.28, 0.72);
                // Metallic bolt slide & rack
                this._noise(0.032, 0.22, "bandpass", 2600, 1200, 2.8, 0.25, false);
                this._fmMetal(480, 2.1, 0.6, 0.04, 0.06, 0.25);
                this._noise(0.038, 0.26, "bandpass", 1600, 3200, 3.0, 0.34, false);
                this._fmMetal(620, 2.3, 0.5, 0.045, 0.075, 0.34);
            }
            playChronoEnter() {
                this._sub(160, 38, 0.34, 0.44);
                this._noise(0.28, 0.24, "bandpass", 2400, 260, 1.8, 0, true);
            }
            // Rising heavy magnetic capacitor charge for Railcannon
            playRailWindup() {
                this._noise(0.55, 0.26, "bandpass", 240, 2800, 3.6, 0, true);
                this._sub(52, 138, 0.56, 0.36);
                this._fmMetal(210, 1.49, 1.4, 0.52, 0.14);
            }
            // Apocalyptic Railcannon thunderclap
            playRailFire() {
                this._noise(0.08, 0.72, "highpass", 1800, 320, 0.6, 0, false);
                this._noise(0.85, 0.66, "lowpass", 2600, 95, 1.2, 0, true);
                this._sub(210, 22, 0.52, 0.85);
                this._fmMetal(110, 3.17, 2.4, 0.42, 0.24);
                this._noise(0.45, 0.34, "bandpass", 3400, 620, 1.6, 0.04, false);
            }
            // Energy Fist charge hum & golden peak lock
            playFistChargeTick(prog) {
                if (!this._ready()) return;
                const now = this.ctx.currentTime;
                if (now - this.lastChargePulse < 0.085) return;
                this.lastChargePulse = now;
                this._sub(55 + prog * 70, 42 + prog * 58, 0.09, 0.14 + prog * 0.14);
                this._noise(0.07, 0.08 + prog * 0.12, "bandpass", 420 + prog * 2100, 280 + prog * 1600, 3.2, 0, true);
            }
            playFistReadyYellow() {
                this._fmMetal(587, 2.756, 1.2, 0.22, 0.18);
                this._sub(180, 72, 0.14, 0.34);
            }
            playFistTap() {
                this._noise(0.09, 0.34, "bandpass", 1400, 340, 1.5, 0, true);
                this._sub(145, 48, 0.09, 0.32);
            }
            // Massive golden haymaker + tearing wind gust!
            playFistPunch(hitEnemy = false) {
                this._noise(0.42, 0.58, "bandpass", 320, 2400, 1.1, 0, true);
                this._noise(0.32, 0.44, "lowpass", 1100, 140, 1.4, 0.06, true);
                this._sub(hitEnemy ? 165 : 120, 24, 0.34, hitEnemy ? 0.82 : 0.52);
                if (hitEnemy) {
                    this._noise(0.06, 0.56, "highpass", 1600, 400, 0.8, 0, false);
                    this._fmMetal(260, 2.41, 1.6, 0.18, 0.22);
                }
            }
            // Iconic Sekiro/ULTRAKILL steel-on-energy clang!
            playParry() {
                this._fmMetal(880, 2.756, 2.6, 0.48, 0.30);
                this._fmMetal(1320, 4.07, 1.8, 0.32, 0.20, 0.008);
                this._sub(195, 34, 0.22, 0.62);
                this._noise(0.05, 0.44, "highpass", 3200, 1100, 0.9, 0, false);
            }
            // Volt Katana Ult unsheathe ("SHING!")
            playBladeUltStart() {
                this._fmMetal(1120, 3.04, 2.2, 0.55, 0.24);
                this._noise(0.32, 0.42, "bandpass", 950, 4800, 2.6, 0, false);
                this._sub(160, 26, 0.45, 0.68);
            }
            playBladeUltEnd() {
                this._fmMetal(640, 2.1, 0.8, 0.16, 0.14);
                this._noise(0.11, 0.22, "bandpass", 2800, 700, 2.4, 0, false);
            }
            playKatanaSwing(heavy = false) {
                const j = 0.90 + Math.random() * 0.20;
                this._noise(heavy ? 0.20 : 0.11, heavy ? 0.34 : 0.24, "bandpass", (heavy ? 580 : 900) * j, heavy ? 2900 : 3200, 1.9, 0, true);
                if (heavy) this._sub(130, 48, 0.14, 0.22);
            }
            playKatanaHit(heavy = false) {
                const j = 0.92 + Math.random() * 0.16;
                this._noise(heavy ? 0.16 : 0.075, heavy ? 0.48 : 0.34, "bandpass", 3100 * j, 620, 1.4, 0, false);
                this._fmMetal((heavy ? 520 : 740) * j, 2.75, 1.8, heavy ? 0.22 : 0.09, heavy ? 0.2 : 0.13);
                this._sub(heavy ? 185 : 155, 34, heavy ? 0.28 : 0.11, heavy ? 0.68 : 0.36);
            }
            playOverload() {
                this._noise(0.22, 0.48, "bandpass", 4200, 480, 1.6, 0, false);
                this._fmMetal(340, 3.6, 3.2, 0.24, 0.22);
                this._sub(175, 30, 0.28, 0.56);
            }
            playShieldBreak() {
                this._noise(0.26, 0.48, "highpass", 2400, 750, 1.6, 0, false);
                this._fmMetal(1180, 2.88, 2.4, 0.22, 0.20);
                this._fmMetal(1640, 3.41, 2.0, 0.18, 0.14, 0.025);
                this._sub(150, 42, 0.18, 0.36);
            }
            playPunt() {
                this._sub(190, 44, 0.15, 0.52);
                this._noise(0.11, 0.34, "bandpass", 920, 380, 1.3, 0, true);
            }
            // Subtle crisp tactile hit tick (NOT a beep!)
            playHitConfirm(rankIdx = 0) {
                if (!this._ready()) return;
                const now = this.ctx.currentTime;
                if (now - this.lastHitTickTime < 0.036) return;
                this.lastHitTickTime = now;
                this._noise(0.022, 0.14, "bandpass", 2600 + rankIdx * 180, 1400, 2.8, 0, false);
            }
            playKillCrunch(heavy = false) {
                this._noise(heavy ? 0.28 : 0.14, heavy ? 0.48 : 0.32, "lowpass", heavy ? 1400 : 2000, 130, 1.2, 0, true);
                this._sub(heavy ? 128 : 165, 28, heavy ? 0.34 : 0.19, heavy ? 0.64 : 0.44);
                this._fmMetal(heavy ? 240 : 410, 2.2, 1.2, 0.09, 0.10);
            }
            playShieldBlock() {
                const j = 0.92 + Math.random() * 0.16;
                this._fmMetal(1040 * j, 2.7, 1.5, 0.09, 0.14);
                this._noise(0.04, 0.18, "highpass", 3200, 1800, 1.2, 0, false);
            }
            // Pure tactile movement foley (zero Mario boops!)
            playDash() {
                this._noise(0.16, 0.32, "bandpass", 480, 2200, 1.1, 0, true);
                this._sub(110, 44, 0.11, 0.20);
            }
            playJump(isWall = false) {
                this._noise(isWall ? 0.075 : 0.06, isWall ? 0.24 : 0.16, "bandpass", isWall ? 1100 : 580, isWall ? 380 : 220, 1.1, 0, true);
                this._sub(isWall ? 120 : 95, 42, 0.06, isWall ? 0.22 : 0.14);
            }
            playLand(strength = 0.5) {
                const s = Utils.clamp(strength, 0.18, 1.0);
                this._sub(92, 34, 0.08, 0.24 * s);
                this._noise(0.065, 0.20 * s, "lowpass", 520, 120, 0.9, 0, true);
            }
            // Rifle bolt/mag click
            playWeaponSwap() {
                this._noise(0.022, 0.20, "bandpass", 2800, 1500, 3.2, 0, false);
                this._fmMetal(820, 2.1, 0.6, 0.032, 0.07, 0.015);
            }
            playExplosion(intensity = 1.0) {
                const k = Utils.clamp(intensity, 0.4, 1.6);
                this._noise(0.065, 0.58 * k, "highpass", 1800, 420, 0.7, 0, false);
                this._sub(150, 22, 0.44, 0.78 * k);
                this._noise(0.68, 0.64 * k, "lowpass", 920, 48, 1.8, 0, true);
            }
            playShrineCast() {
                // Deep ritual taiko/gong sub-drop + dissonant brass swell
                this._sub(122, 24, 1.15, 0.85);
                this._fmMetal(110, 1.414, 2.8, 1.15, 0.24);
                this._fmMetal(116.5, 2.75, 1.8, 0.95, 0.14, 0.06);
                this._noise(0.75, 0.34, "lowpass", 750, 90, 1.5, 0, true);
            }
            playShrineSlash() {
                if (!this._ready()) return;
                const now = this.ctx.currentTime;
                if (now - this.lastSlashTickTime < 0.095) return;
                this.lastSlashTickTime = now;
                this._noise(0.05, 0.16, "bandpass", 3800 * (0.85 + Math.random() * 0.3), 1200, 2.4, 0, false);
            }
            playLaser() { this._noise(0.09, 0.18, "bandpass", 1400, 420, 2.0, 0, false); this._sub(240, 90, 0.08, 0.14); }
            playGruntShot() {
                const j = 0.9 + Math.random() * 0.2;
                this._noise(0.048, 0.18, "bandpass", 1250 * j, 420, 1.3, 0, true);
                this._sub(145 * j, 62, 0.045, 0.14);
            }
            playSniperCharge() { this._fmMetal(440, 1.5, 0.9, 0.22, 0.075); }
            playSniper() {
                this._noise(0.22, 0.56, "highpass", 1800, 380, 0.8, 0, false);
                this._sub(165, 32, 0.26, 0.52);
            }
            // Tight industrial relay tick (NOT a microwave beep!)
            playBeep(pitch = 1.0) {
                this._fmMetal(680 * pitch, 2.6, 0.8, 0.045, 0.11);
            }
            playHurt() {
                this._sub(135, 32, 0.22, 0.62);
                this._noise(0.14, 0.36, "lowpass", 680, 120, 1.2, 0, true);
            }
            // Subtle glassy-low cinematic swell (NO Mario coin arpeggio!)
            playPickup(isOver = false) {
                if (isOver) {
                    this._sub(110, 42, 0.45, 0.56);
                    this._fmMetal(220, 1.5, 1.4, 0.48, 0.18);
                    this._noise(0.32, 0.26, "bandpass", 520, 2800, 1.8, 0, true);
                } else {
                    this._fmMetal(520, 2.0, 0.5, 0.14, 0.09);
                    this._sub(140, 70, 0.09, 0.16);
                }
            }
            playRankUp(idx = 1) {
                const b = 165 * Math.pow(1.08, idx);
                this._sub(b * 0.5, b * 0.5, 0.24, 0.24);
                this._fmMetal(b, 1.5, 0.8, 0.30, 0.12);
                this._noise(0.18, 0.16, "bandpass", 800 + idx * 240, 2600, 2.2, 0, true);
            }
            playWaveClear() {
                this._sub(110, 55, 0.55, 0.42);
                this._fmMetal(220, 1.5, 0.7, 0.55, 0.14);
                this._fmMetal(330, 2.0, 0.5, 0.55, 0.10, 0.09);
                this._noise(0.4, 0.16, "bandpass", 620, 2200, 1.6, 0, true);
            }
            playBossRoar() {
                this._sub(82, 24, 1.05, 0.78);
                this._fmMetal(68, 1.414, 3.2, 0.95, 0.26);
                this._noise(0.85, 0.46, "lowpass", 460, 68, 2.0, 0, true);
            }
        }

        // ================== INPUT (LMB + RMB Hold/Release + Buffering) ==================
        class InputHandler {
            constructor(canvas) {
                this.keys = {}; this.pressBuffers = {}; this.wheelDelta = 0; this.hasInteracted = false;
                this.mouse = { x: 420, y: 260, hasMoved: false, down: false, rightDown: false, pressBuffer: 0, rightPressBuffer: 0, justReleased: false, rightJustReleased: false };
                this.canvas = canvas; this.bufferLife = 7;
                window.addEventListener("keydown", (e) => this._onKeyDown(e), { passive: false });
                window.addEventListener("keyup", (e) => this._onKeyUp(e));
                window.addEventListener("blur", () => { this.keys = {}; this.mouse.down = false; this.mouse.rightDown = false; });
                canvas.addEventListener("mousemove", (e) => this._onMouseMove(e));
                canvas.addEventListener("mousedown", (e) => this._onMouseDown(e));
                window.addEventListener("mouseup", (e) => this._onMouseUp(e));
                canvas.addEventListener("wheel", (e) => { e.preventDefault(); if (Math.abs(e.deltaY) > 4) this.wheelDelta += e.deltaY > 0 ? 1 : -1; }, { passive: false });
                canvas.addEventListener("contextmenu", (e) => e.preventDefault());
            }
            _norm(e) { const k = e.key.toLowerCase(); return k === " " ? "space" : k; }
            _onKeyDown(e) {
                const k = this._norm(e);
                if (k === "space" || k.startsWith("arrow")) e.preventDefault();
                if (!this.keys[k]) this.pressBuffers[k] = this.bufferLife;
                this.keys[k] = true; this.hasInteracted = true;
                if (window.gameInstance && window.gameInstance.sound) window.gameInstance.sound.init();
            }
            _onKeyUp(e) { this.keys[this._norm(e)] = false; }
            _onMouseMove(e) {
                const r = this.canvas.getBoundingClientRect();
                if (r.width > 0 && r.height > 0) {
                    this.mouse.x = (e.clientX - r.left) * (Config.VIEW.WIDTH / r.width);
                    this.mouse.y = (e.clientY - r.top) * (Config.VIEW.HEIGHT / r.height);
                    this.mouse.hasMoved = true;
                }
            }
            _onMouseDown(e) {
                this._onMouseMove(e); this.hasInteracted = true;
                if (e.button === 0) { this.mouse.down = true; this.mouse.pressBuffer = this.bufferLife; }
                else if (e.button === 2) { this.mouse.rightDown = true; this.mouse.rightPressBuffer = this.bufferLife; }
                if (window.gameInstance && window.gameInstance.sound) window.gameInstance.sound.init();
            }
            _onMouseUp(e) {
                if (e.button === 0) { if (this.mouse.down) this.mouse.justReleased = true; this.mouse.down = false; }
                else if (e.button === 2) { if (this.mouse.rightDown) this.mouse.rightJustReleased = true; this.mouse.rightDown = false; }
            }
            isDown(k) { return !!this.keys[k]; }
            anyDown(ks) { return ks.some((k) => !!this.keys[k]); }
            isPressed(k) { return (this.pressBuffers[k] || 0) > 0; }
            consumePress(k) { if ((this.pressBuffers[k] || 0) > 0) { this.pressBuffers[k] = 0; return true; } return false; }
            consumeAnyPress(ks) { let hit = false; for (const k of ks) { if ((this.pressBuffers[k] || 0) > 0) { this.pressBuffers[k] = 0; hit = true; } } return hit; }
            isMousePressed() { return this.mouse.pressBuffer > 0; }
            consumeMousePress() { if (this.mouse.pressBuffer > 0) { this.mouse.pressBuffer = 0; return true; } return false; }
            consumeRightPress() { if (this.mouse.rightPressBuffer > 0) { this.mouse.rightPressBuffer = 0; return true; } return false; }
            consumeMouseRelease() { if (this.mouse.justReleased) { this.mouse.justReleased = false; return true; } return false; }
            consumeRightRelease() { if (this.mouse.rightJustReleased) { this.mouse.rightJustReleased = false; return true; } return false; }
            consumeWheel() { const d = this.wheelDelta; this.wheelDelta = 0; return d; }
            tickFrame(inHitstop = false) {
                if (inHitstop) return;
                for (const k in this.pressBuffers) { if (--this.pressBuffers[k] <= 0) delete this.pressBuffers[k]; }
                if (this.mouse.pressBuffer > 0) this.mouse.pressBuffer--;
                if (this.mouse.rightPressBuffer > 0) this.mouse.rightPressBuffer--;
                this.mouse.justReleased = false; this.mouse.rightJustReleased = false;
                this.wheelDelta = 0;
            }
            clearAllBuffers() {
                this.pressBuffers = {}; this.mouse.pressBuffer = 0; this.mouse.rightPressBuffer = 0;
                this.mouse.justReleased = false; this.mouse.rightJustReleased = false; this.wheelDelta = 0;
            }
        }

        // ================== PHYSICS SYSTEM ==================
        class PhysicsSystem {
            constructor(level) { this.level = level; }
            applyGravity(entity, isFastFall = false, ts = 1.0) {
                const p = Config.PHYSICS;
                let g = p.GRAVITY_RISE, maxV = p.TERMINAL_VELOCITY;
                if (entity instanceof Player && !entity.onGround) {
                    if (isFastFall && entity.dy >= -1) { g = p.GRAVITY_FASTFALL; maxV = p.FASTFALL_TERMINAL; }
                    else if (Math.abs(entity.dy) < p.APEX_THRESHOLD) g = p.GRAVITY_APEX;
                    else if (entity.dy > 0) g = p.GRAVITY_FALL;
                }
                entity.dy = Math.min(maxV, entity.dy + g * ts);
            }
            applyFriction(entity, ts = 1.0) {
                const f = entity.onGround ? Config.PHYSICS.GROUND_FRICTION : Config.PHYSICS.AIR_RESISTANCE;
                entity.dx *= Math.pow(f, ts);
                if (Math.abs(entity.dx) < 0.08) entity.dx = 0;
            }
            resolveCollisions(entity, ts = 1.0) {
                const plats = this.level.platforms;
                if (entity.onWall && entity.dy > Config.PHYSICS.WALL_SLIDE_SPEED && !entity.onGround && entity instanceof Player) entity.dy = Config.PHYSICS.WALL_SLIDE_SPEED;
                let nextX = entity.x + entity.dx * ts, nextY = entity.y + entity.dy * ts;
                entity.onGround = false; entity.onWall = false;
                for (const plat of plats) {
                    if (Utils.checkAABB({ x: nextX, y: entity.y, width: entity.width, height: entity.height }, plat)) {
                        if (entity.dx > 0) { nextX = plat.x - entity.width; entity.onWall = "right"; }
                        else if (entity.dx < 0) { nextX = plat.x + plat.width; entity.onWall = "left"; }
                        entity.dx = 0;
                    }
                }
                for (const plat of plats) {
                    if (Utils.checkAABB({ x: nextX, y: nextY, width: entity.width, height: entity.height }, plat)) {
                        if (entity.dy > 0) { nextY = plat.y - entity.height; entity.onGround = true; }
                        else if (entity.dy < 0) { nextY = plat.y + plat.height; }
                        entity.dy = 0;
                    }
                }
                entity.x = Utils.clamp(nextX, 0, Config.WORLD.WIDTH - entity.width);
                entity.y = nextY;
                if (!entity.onGround && !entity.onWall) {
                    const pad = 2.2;
                    for (const plat of plats) {
                        if (entity.y + entity.height <= plat.y + 4 || entity.y >= plat.y + plat.height - 4) continue;
                        if (Math.abs(entity.x + entity.width - plat.x) <= pad) { entity.onWall = "right"; break; }
                        if (Math.abs(entity.x - (plat.x + plat.width)) <= pad) { entity.onWall = "left"; break; }
                    }
                }
            }
            resolveEntitySeparation(entities, ts = 1.0) {
                for (let i = 0; i < entities.length; i++) {
                    const e1 = entities[i]; if (e1.isDead || e1.spawnDelay > 0) continue;
                    for (let j = i + 1; j < entities.length; j++) {
                        const e2 = entities[j]; if (e2.isDead || e2.spawnDelay > 0) continue;
                        if (Utils.checkAABB(e1, e2)) {
                            const dx = (e1.x + e1.width / 2) - (e2.x + e2.width / 2), dy = (e1.y + e1.height / 2) - (e2.y + e2.height / 2);
                            let d = Math.hypot(dx, dy); if (d < 0.01) d = 1;
                            const nx = (dx / d) || 1, ny = dy / d, force = Config.PHYSICS.ENTITY_REPULSION * ts;
                            const m1 = e1.typeName === "boss" ? 0.15 : (e1.typeName === "juggernaut" ? 0.35 : 1.0);
                            const m2 = e2.typeName === "boss" ? 0.15 : (e2.typeName === "juggernaut" ? 0.35 : 1.0);
                            e1.dx += nx * force * m1; e1.dy += ny * force * 0.35 * m1;
                            e2.dx -= nx * force * m2; e2.dy -= ny * force * 0.35 * m2;
                        }
                    }
                }
            }
        }

        // ================== CAMERA ==================
        class Camera {
            constructor() { this.x = 0; this.y = 650; this.trauma = 0; this.kickX = 0; this.kickY = 0; this.zoom = 1.0; this.shakeX = 0; this.shakeY = 0; this.shakeRot = 0; this.time = 0; }
            shake(amount) { const a = Utils.clamp(amount / 18, 0.08, 1.0); this.trauma = Math.min(1.0, Math.max(this.trauma, a * 0.92) + a * 0.18); }
            kick(vx, vy) { this.kickX = Utils.clamp(this.kickX + vx, -26, 26); this.kickY = Utils.clamp(this.kickY + vy, -22, 22); }
            punchZoom(a) { this.zoom = Math.max(this.zoom, 1.0 + a); }
            snapTo(t, vw, vh) {
                this.x = Utils.clamp(t.x + t.width / 2 - vw / 2, 0, Config.WORLD.WIDTH - vw);
                this.y = Utils.clamp(t.y + t.height / 2 - vh / 2, 0, Config.WORLD.HEIGHT - vh);
                this.trauma = 0; this.kickX = 0; this.kickY = 0; this.zoom = 1.0;
            }
            update(target, mouse, vw, vh, inHitstop = false, chronoActive = false) {
                this.time++;
                let lx = 0, ly = 0;
                if (mouse && mouse.hasMoved) {
                    lx = ((mouse.x - vw / 2) / (vw / 2)) * (chronoActive ? 80 : 58);
                    ly = ((mouse.y - vh / 2) / (vh / 2)) * (chronoActive ? 48 : 34);
                }
                lx += Utils.clamp(target.dx * 4.8, -36, 36);
                ly += Utils.clamp(target.dy * 2.0, -20, 20);
                const dx = Utils.clamp(target.x + target.width / 2 + lx - vw / 2, 0, Config.WORLD.WIDTH - vw);
                const dy = Utils.clamp(target.y + target.height / 2 + ly - vh / 2, 0, Config.WORLD.HEIGHT - vh);
                if (!inHitstop) { this.x = Utils.damp(this.x, dx, 0.13); this.y = Utils.damp(this.y, dy, 0.12); }
                this.kickX = Utils.damp(this.kickX, 0, 0.22); this.kickY = Utils.damp(this.kickY, 0, 0.22);
                this.zoom = Utils.damp(this.zoom, chronoActive ? 1.045 : 1.0, inHitstop ? 0.06 : 0.15);
                if (this.trauma > 0) {
                    const mag = this.trauma * this.trauma, s = inHitstop ? 0.45 : 1.0;
                    this.shakeX = (Math.sin(this.time * 1.91) * 0.6 + Utils.rand(-0.55, 0.55)) * 13 * mag * s;
                    this.shakeY = (Math.cos(this.time * 2.37) * 0.6 + Utils.rand(-0.55, 0.55)) * 10 * mag * s;
                    this.shakeRot = Math.sin(this.time * 1.73) * 0.012 * mag * s;
                    this.trauma = Math.max(0, this.trauma - (inHitstop ? 0.015 : 0.045));
                } else { this.shakeX = 0; this.shakeY = 0; this.shakeRot = 0; }
            }
            get renderX() { return this.x + this.kickX + this.shakeX; }
            get renderY() { return this.y + this.kickY + this.shakeY; }
        }

        // ================== PARTICLES & EFFECTS ==================
        class Particle {
            constructor(x, y, type, color, opts = {}) {
                this.x = x; this.y = y; this.prevX = x; this.prevY = y;
                this.type = type; this.color = color; this.life = 1.0;
                this.size = opts.size || 3; this.dx = opts.dx || 0; this.dy = opts.dy || 0;
                this.decay = opts.decay || 0.05; this.angle = opts.angle !== undefined ? opts.angle : Utils.rand(0, Math.PI * 2);
                this.rotSpeed = opts.rotSpeed || 0; this.gravity = opts.gravity || 0;
                this.drag = opts.drag !== undefined ? opts.drag : 1.0;
                this.radius = opts.radius || 4; this.maxRadius = opts.maxRadius || 60;
                this.scaleX = opts.scaleX || 1; this.scaleY = opts.scaleY || 1;
                this.width = opts.width || 24; this.height = opts.height || 24; this.bounce = !!opts.bounce;
            }
            update(ctxObj, ts = 1.0) {
                this.prevX = this.x; this.prevY = this.y;
                if (this.type === "shockwave") { this.radius = Utils.lerp(this.radius, this.maxRadius, 0.24 * ts); this.life -= this.decay * ts; return; }
                this.dy += this.gravity * ts; this.dx *= Math.pow(this.drag, ts);
                if (this.type === "smoke") { this.dy *= Math.pow(0.96, ts); this.size += 0.36 * ts; }
                this.x += this.dx * ts; this.y += this.dy * ts;
                this.angle += this.rotSpeed * ts; this.life -= this.decay * ts;
                if (this.bounce && ctxObj && ctxObj.level && this.life > 0.1) {
                    for (const p of ctxObj.level.platforms) {
                        if (this.x >= p.x && this.x <= p.x + p.width && this.y >= p.y && this.y <= p.y + p.height) {
                            if (this.prevY <= p.y + 4) { this.y = p.y - 1; this.dy = -Math.abs(this.dy) * 0.42; this.dx *= 0.65; }
                            else if (this.prevY >= p.y + p.height - 4) { this.y = p.y + p.height + 1; this.dy = Math.abs(this.dy) * 0.42; }
                            else { this.x = this.prevX; this.dx = -this.dx * 0.45; }
                            break;
                        }
                    }
                }
            }
            draw(ctx, isHitstop = false) {
                const a = Math.max(0, this.life); if (a <= 0.01) return;
                ctx.save();
                if (this.type === "shockwave") {
                    ctx.globalAlpha = a; ctx.strokeStyle = isHitstop ? "#ffffff" : this.color;
                    ctx.lineWidth = Math.max(0.8, 4.5 * a); ctx.beginPath(); ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2); ctx.stroke();
                } else if (this.type === "gust") {
                    ctx.translate(this.x, this.y); ctx.rotate(this.angle); ctx.globalAlpha = a * 0.72;
                    ctx.strokeStyle = isHitstop ? "#fff" : this.color; ctx.lineWidth = Math.max(1, 3.2 * a);
                    ctx.beginPath(); ctx.moveTo(-this.size, 0); ctx.lineTo(this.size, 0); ctx.stroke();
                } else if (this.type === "spark") {
                    const spd = Math.hypot(this.dx, this.dy), ang = spd > 0.1 ? Math.atan2(this.dy, this.dx) : this.angle;
                    const len = Math.max(this.size * 1.4, spd * 1.7 + 2);
                    ctx.translate(this.x, this.y); ctx.rotate(ang); ctx.globalAlpha = a;
                    ctx.fillStyle = isHitstop ? "#ffffff" : this.color; ctx.fillRect(-len * 0.6, -this.size * 0.34, len, this.size * 0.68);
                    ctx.fillStyle = "#ffffff"; ctx.fillRect(-len * 0.25, -this.size * 0.16, len * 0.55, this.size * 0.32);
                } else if (this.type === "shard") {
                    ctx.translate(this.x, this.y); ctx.rotate(this.angle); ctx.globalAlpha = a;
                    ctx.fillStyle = isHitstop ? "#000" : this.color;
                    ctx.beginPath(); ctx.moveTo(-this.size, -this.size * 0.5); ctx.lineTo(this.size * 1.1, 0); ctx.lineTo(-this.size * 0.4, this.size * 0.75); ctx.closePath(); ctx.fill();
                    if (isHitstop) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 1; ctx.stroke(); }
                } else if (this.type === "smoke") {
                    ctx.globalAlpha = a * 0.3; ctx.fillStyle = isHitstop ? "#151820" : this.color;
                    ctx.beginPath(); ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2); ctx.fill();
                } else if (this.type === "dust") {
                    ctx.globalAlpha = a * 0.55; ctx.fillStyle = this.color;
                    ctx.beginPath(); ctx.arc(this.x, this.y, this.size * (0.6 + (1 - a) * 0.7), 0, Math.PI * 2); ctx.fill();
                } else if (this.type === "slash") {
                    ctx.translate(this.x, this.y); ctx.rotate(this.angle); ctx.globalAlpha = a;
                    ctx.fillStyle = isHitstop ? "#ffffff" : this.color;
                    const half = this.size * 0.5 * (0.8 + (1 - a) * 0.35), w = Math.max(0.8, 2.8 * a);
                    ctx.beginPath(); ctx.moveTo(-half, 0); ctx.lineTo(0, -w); ctx.lineTo(half, 0); ctx.lineTo(0, w); ctx.closePath(); ctx.fill();
                } else if (this.type === "ghost") {
                    ctx.translate(this.x, this.y + this.height * 0.5); ctx.rotate(this.angle); ctx.scale(this.scaleX, this.scaleY);
                    ctx.globalAlpha = a * 0.42; ctx.fillStyle = isHitstop ? "#000" : this.color;
                    ctx.fillRect(-this.width / 2, -this.height, this.width, this.height);
                } else if (this.type === "muzzle") {
                    ctx.translate(this.x, this.y); ctx.rotate(this.angle); ctx.globalAlpha = a;
                    ctx.fillStyle = this.color;
                    ctx.beginPath(); ctx.moveTo(this.size * 1.9, 0); ctx.lineTo(0, -this.size * 0.55); ctx.lineTo(-this.size * 0.3, 0); ctx.lineTo(0, this.size * 0.55); ctx.closePath(); ctx.fill();
                    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, this.size * 0.45, 0, Math.PI * 2); ctx.fill();
                } else {
                    ctx.globalAlpha = a * 0.72; ctx.fillStyle = this.color;
                    ctx.fillRect(this.x - this.size / 2, this.y - this.size / 2, this.size, this.size);
                }
                ctx.restore();
            }
        }

        class ShellCasing {
            constructor(x, y, ang, isShot = false) {
                this.x = x; this.y = y; this.prevY = y;
                const back = Math.cos(ang) >= 0 ? -1 : 1;
                const ea = ang + back * Utils.rand(1.15, 1.65), spd = Utils.rand(isShot ? 3.5 : 2.6, isShot ? 5.6 : 4.5);
                this.dx = Math.cos(ea) * spd; this.dy = Math.sin(ea) * spd - Utils.rand(1.8, 3.2);
                this.rotation = Math.random() * Math.PI * 2; this.rotSpeed = Utils.rand(-0.36, 0.36);
                this.life = 1.0; this.decay = isShot ? 0.008 : 0.011; this.bounces = 3; this.isShot = isShot; this.settled = false;
            }
            update(ctxObj, ts = 1.0) {
                this.life -= this.decay * ts; if (this.settled) return;
                this.prevY = this.y; this.dy += 0.34 * ts; this.x += this.dx * ts; this.y += this.dy * ts; this.rotation += this.rotSpeed * ts;
                if (ctxObj && ctxObj.level) {
                    for (const p of ctxObj.level.platforms) {
                        if (this.x >= p.x && this.x <= p.x + p.width && this.y >= p.y && this.y <= p.y + p.height) {
                            if (this.bounces > 0) {
                                if (this.prevY <= p.y + 4) { this.y = p.y - 1; this.dy = -Math.abs(this.dy) * 0.42; this.dx *= 0.68; this.rotSpeed *= 0.62; }
                                else this.dx = -this.dx * 0.4;
                                this.bounces--;
                            } else { this.y = p.y - 1; this.dx = 0; this.dy = 0; this.rotation = 0; this.settled = true; }
                            break;
                        }
                    }
                }
            }
            draw(ctx) {
                ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(this.rotation); ctx.globalAlpha = Math.min(1, this.life * 2.2);
                if (this.isShot) { ctx.fillStyle = "#ff3b5c"; ctx.fillRect(-3.5, -1.5, 5, 3); ctx.fillStyle = "#ffe066"; ctx.fillRect(1.5, -1.5, 2, 3); }
                else { ctx.fillStyle = "#f2c94c"; ctx.fillRect(-2.2, -1, 4.4, 2); }
                ctx.restore();
            }
        }

        class FloatText {
            constructor(x, y, text, color, size = 11) {
                this.x = x; this.y = y; this.text = text; this.color = color; this.size = size;
                this.life = 1.0; this.decay = 0.024; this.dy = -1.4; this.dx = Utils.rand(-0.4, 0.4); this.pop = 1.55;
            }
            update() { this.x += this.dx; this.y += this.dy; this.dy *= 0.93; this.dx *= 0.93; this.pop = Utils.lerp(this.pop, 1.0, 0.25); this.life -= this.decay; }
            draw(ctx) {
                ctx.save(); ctx.translate(this.x, this.y); ctx.scale(this.pop, this.pop); ctx.globalAlpha = Math.min(1, Math.max(0, this.life * 1.4));
                ctx.font = `900 italic ${this.size}px "Bahnschrift", "DIN Alternate", "Segoe UI", sans-serif`;
                ctx.textAlign = "center"; ctx.lineWidth = 3.2; ctx.strokeStyle = "rgba(0,0,0,0.88)";
                ctx.strokeText(this.text, 0, 0); ctx.fillStyle = this.color; ctx.fillText(this.text, 0, 0);
                ctx.restore();
            }
        }

        class ParticleSystem {
            constructor() { this.particles = []; this.casings = []; this.floatTexts = []; this.decals = []; this.beams = []; this.arcs = []; this.maxParticles = 420; }
            reset() { this.particles = []; this.casings = []; this.floatTexts = []; this.decals = []; this.beams = []; this.arcs = []; }
            _push(p) { if (this.particles.length >= this.maxParticles) this.particles.shift(); this.particles.push(p); }
            update(ctxObj, inHitstop = false, ts = 1.0) {
                for (let i = this.particles.length - 1; i >= 0; i--) {
                    if (inHitstop && this.particles[i].type !== "shockwave" && this.particles[i].type !== "slash") continue;
                    this.particles[i].update(ctxObj, inHitstop ? 0.5 : ts);
                    if (this.particles[i].life <= 0) this.particles.splice(i, 1);
                }
                if (!inHitstop) {
                    for (let i = this.casings.length - 1; i >= 0; i--) { this.casings[i].update(ctxObj, ts); if (this.casings[i].life <= 0) this.casings.splice(i, 1); }
                    for (let i = this.decals.length - 1; i >= 0; i--) { this.decals[i].life -= 0.004 * ts; if (this.decals[i].life <= 0) this.decals.splice(i, 1); }
                    for (let i = this.beams.length - 1; i >= 0; i--) { this.beams[i].life -= this.beams[i].decay * Math.max(0.35, ts); if (this.beams[i].life <= 0) this.beams.splice(i, 1); }
                    for (let i = this.arcs.length - 1; i >= 0; i--) { this.arcs[i].life -= this.arcs[i].decay * Math.max(0.45, ts); if (this.arcs[i].life <= 0) this.arcs.splice(i, 1); }
                }
                for (let i = this.floatTexts.length - 1; i >= 0; i--) { this.floatTexts[i].update(); if (this.floatTexts[i].life <= 0) this.floatTexts.splice(i, 1); }
            }
            drawDecals(ctx) { for (const d of this.decals) { ctx.save(); ctx.globalAlpha = Math.max(0, d.life * 0.42); ctx.fillStyle = d.color; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill(); ctx.restore(); } }
            draw(ctx, isHitstop = false) {
                if (!isHitstop) {
                    for (const b of this.beams) {
                        ctx.save(); ctx.globalAlpha = Math.max(0, b.life);
                        ctx.strokeStyle = b.color; ctx.lineWidth = b.width * b.life;
                        ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
                        ctx.strokeStyle = "#fff"; ctx.lineWidth = Math.max(0.6, b.width * 0.36 * b.life); ctx.stroke();
                        ctx.restore();
                    }
                    for (const a of this.arcs) {
                        ctx.save(); ctx.globalAlpha = Math.max(0, a.life);
                        ctx.strokeStyle = a.color; ctx.lineWidth = 3.2 * a.life;
                        ctx.beginPath(); a.pts.forEach((pt, i) => i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)); ctx.stroke();
                        ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.4 * a.life; ctx.stroke();
                        ctx.restore();
                    }
                    for (const c of this.casings) c.draw(ctx);
                }
                for (const p of this.particles) p.draw(ctx, isHitstop);
                if (!isHitstop) for (const ft of this.floatTexts) ft.draw(ctx);
            }
            emitDust(x, y, count = 5, dirX = 0) { for (let i = 0; i < count; i++) this._push(new Particle(x + Utils.rand(-4, 4), y + Utils.rand(-2, 2), "dust", "#8fa4be", { dx: dirX * Utils.rand(0.4, 2) + Utils.rand(-1.2, 1.2), dy: -Utils.rand(0.3, 1.8), size: Utils.rand(2.2, 4.5), decay: Utils.rand(0.04, 0.065), drag: 0.92 })); }
            emitExplosion(x, y, color, count = 12, spdScale = 1) { for (let i = 0; i < count; i++) { const a = Utils.rand(0, Math.PI * 2), s = Utils.rand(2.2, 7.2) * spdScale; this._push(new Particle(x, y, "spark", color, { dx: Math.cos(a) * s, dy: Math.sin(a) * s - 0.5, size: Utils.rand(2, 3.8), decay: Utils.rand(0.045, 0.075), gravity: 0.16, drag: 0.94, bounce: true })); } }
            emitDirectionalSparks(x, y, angle, color, count = 8, spread = 0.65, speed = 7) { for (let i = 0; i < count; i++) { const a = angle + Utils.rand(-spread, spread), s = Utils.rand(speed * 0.45, speed * 1.25); this._push(new Particle(x, y, "spark", color, { dx: Math.cos(a) * s, dy: Math.sin(a) * s, size: Utils.rand(2, 3.6), decay: Utils.rand(0.05, 0.09), gravity: 0.14, drag: 0.93, bounce: true })); } }
            emitGustStreaks(x, y, angle, color = "#e4f6ff", count = 16) {
                for (let i = 0; i < count; i++) {
                    const a = angle + Utils.rand(-0.56, 0.56), s = Utils.rand(10, 22), dist0 = Utils.rand(16, 65);
                    this._push(new Particle(x + Math.cos(a) * dist0, y + Math.sin(a) * dist0, "gust", i % 3 === 0 ? "#ffe64d" : color, { angle: a, dx: Math.cos(a) * s, dy: Math.sin(a) * s, size: Utils.rand(14, 34), decay: Utils.rand(0.06, 0.10), drag: 0.92 }));
                }
            }
            emitShards(x, y, color, count = 8, bdx = 0, bdy = 0) { for (let i = 0; i < count; i++) { const a = Utils.rand(0, Math.PI * 2), s = Utils.rand(2.5, 6.8); this._push(new Particle(x + Utils.rand(-5, 5), y + Utils.rand(-5, 5), "shard", i % 3 === 0 ? "#1a1f2d" : color, { dx: Math.cos(a) * s + bdx * 0.35, dy: Math.sin(a) * s - 2.6 + bdy * 0.25, size: Utils.rand(3.5, 7.2), decay: Utils.rand(0.018, 0.032), rotSpeed: Utils.rand(-0.28, 0.28), gravity: 0.26, drag: 0.985, bounce: true })); } }
            emitSmoke(x, y, color = "#657184", count = 4, spread = 1.6) { for (let i = 0; i < count; i++) this._push(new Particle(x + Utils.rand(-4, 4), y + Utils.rand(-4, 4), "smoke", color, { dx: Utils.rand(-spread, spread), dy: Utils.rand(-spread * 1.1, -0.2), size: Utils.rand(4, 9), decay: Utils.rand(0.022, 0.038) })); }
            emitMuzzle(x, y, angle, color = "#ffe8a0", size = 10) { this._push(new Particle(x, y, "muzzle", color, { angle, size, decay: 0.28 })); }
            emitGhost(e, color, angle = 0) { this._push(new Particle(e.x + e.width / 2, e.y + e.height / 2, "ghost", color, { width: e.width, height: e.height, scaleX: e.scaleX, scaleY: e.scaleY, angle, decay: 0.11 })); }
            emitSlash(x, y, color, size = 50, angle = null) { this._push(new Particle(x, y, "slash", color, { size, angle: angle !== null ? angle : Utils.rand(0, Math.PI * 2), decay: 0.14 })); }
            emitShellCasing(x, y, angle, isShot = false) { if (this.casings.length > 70) this.casings.shift(); this.casings.push(new ShellCasing(x, y, angle, isShot)); }
            emitShockwave(x, y, maxR, color, decay = 0.065) { this._push(new Particle(x, y, "shockwave", color, { radius: Math.max(4, maxR * 0.1), maxRadius: maxR, decay })); }
            emitDecal(x, y, r = 4, color = "#000") { if (this.decals.length > 48) this.decals.shift(); this.decals.push({ x, y, r, color, life: 1.0 }); }
            emitBeam(x1, y1, x2, y2, color, width = 4, decay = 0.055) { this.beams.push({ x1, y1, x2, y2, color, width, life: 1.0, decay }); }
            emitArc(x1, y1, x2, y2, color = "#48e8f5", decay = 0.08) {
                const segs = 7, pts = [];
                for (let i = 0; i <= segs; i++) { const t = i / segs, j = (i === 0 || i === segs) ? 0 : 12; pts.push({ x: Utils.lerp(x1, x2, t) + Utils.rand(-j, j), y: Utils.lerp(y1, y2, t) + Utils.rand(-j, j) }); }
                this.arcs.push({ pts, color, life: 1.0, decay });
            }
            emitFloatText(x, y, text, color, size = 11) { if (this.floatTexts.length > 26) this.floatTexts.shift(); this.floatTexts.push(new FloatText(x, y, text, color, size)); }
        }

        // ================== UI MANAGER ==================
        class UIManager {
            constructor() {
                this.uiLayer = document.getElementById("ui-layer");
                this.hpFill = document.getElementById("hp-fill"); this.hpDrain = document.getElementById("hp-drain"); this.hpVal = document.getElementById("hp-val");
                this.jumpsContainer = document.getElementById("jumps-container"); this.dashesContainer = document.getElementById("dashes-container");
                this.chronoRow = document.getElementById("chrono-row"); this.chronoFill = document.getElementById("chrono-fill");
                this.bladeUltBadge = document.getElementById("blade-ult-badge"); this.bladeUltFill = document.getElementById("blade-ult-fill");
                this.weaponNameEl = document.getElementById("weapon-name");
                this.enemyCountVal = document.getElementById("enemy-count-val"); this.waveVal = document.getElementById("wave-val"); this.scoreVal = document.getElementById("score-val");
                this.slots = [0, 1, 2].map((i) => document.getElementById(`slot-${i}`));
                this.slotBars = [0, 1, 2].map((i) => document.getElementById(`slot-bar-${i}`));
                this.freshDots = [0, 1, 2].map((i) => document.getElementById(`fresh-${i}`));
                this.slotFist = document.getElementById("slot-fist"); this.fistCdFill = document.getElementById("fist-cd-fill");
                this.slotBlade = document.getElementById("slot-blade"); this.bladeCdFill = document.getElementById("blade-cd-fill");
                this.slotShrine = document.getElementById("slot-shrine"); this.shrineCdFill = document.getElementById("shrine-cd-fill");
                this.styleBadge = document.getElementById("style-badge"); this.styleTitle = document.getElementById("style-title");
                this.styleFill = document.getElementById("style-fill"); this.freshPill = document.getElementById("fresh-pill");
                this.overdriveBadge = document.getElementById("overdrive-badge"); this.odFill = document.getElementById("od-fill");
                this.bossHud = document.getElementById("boss-hud"); this.bossPhaseLbl = document.getElementById("boss-phase-lbl");
                this.bossHpFill = document.getElementById("boss-hp-fill"); this.bossHpDrain = document.getElementById("boss-hp-drain");
                this.waveBanner = document.getElementById("wave-banner"); this.waveTitle = document.getElementById("wave-title"); this.waveSub = document.getElementById("wave-sub");
                this.gameoverOverlay = document.getElementById("gameover-overlay");
                this.goWaveVal = document.getElementById("go-wave-val"); this.goKillsVal = document.getElementById("go-kills-val");
                this.goRankVal = document.getElementById("go-rank-val"); this.goScoreVal = document.getElementById("go-score-val");
                this.rebootBtn = document.getElementById("reboot-btn"); this.audioToggle = document.getElementById("audio-toggle");
                this.controlsHint = document.getElementById("controls-hint");
                this.jumpPips = []; this.dashPips = []; this.hpDrainPct = 100; this.bossDrainPct = 100;
                this.styleBumpTimer = 0; this.styleRankUpTimer = 0; this._waveTimer = null;
                if (this.rebootBtn) this.rebootBtn.addEventListener("click", () => { if (window.gameInstance) window.gameInstance.reset(); });
                if (this.audioToggle) this.audioToggle.addEventListener("click", () => { if (window.gameInstance) window.gameInstance.toggleAudio(); });
            }
            init(maxJumps) {
                this._createPips(this.jumpsContainer, this.jumpPips, maxJumps);
                this._createDashPips(this.dashesContainer, this.dashPips);
                this.hpDrainPct = 100; this.bossDrainPct = 100; this.hideGameOver();
                if (this.bossHud) this.bossHud.classList.remove("active");
                if (this.waveBanner) { clearTimeout(this._waveTimer); this.waveBanner.classList.remove("show", "clear"); }
            }
            bumpStyle(isRankUp = false) { if (isRankUp) this.styleRankUpTimer = 18; else this.styleBumpTimer = 8; }
            showWaveBanner(title, sub, isClear = false) {
                if (!this.waveBanner) return;
                this.waveTitle.textContent = title; this.waveSub.textContent = sub;
                this.waveBanner.classList.toggle("clear", isClear); this.waveBanner.classList.add("show");
                clearTimeout(this._waveTimer);
                this._waveTimer = setTimeout(() => this.waveBanner.classList.remove("show"), 1450);
            }
            showGameOver(stats) {
                this.goWaveVal.textContent = stats.wave || 1; this.goKillsVal.textContent = stats.kills || 0;
                this.goRankVal.textContent = stats.rank || "D"; this.goRankVal.style.color = stats.rankColor || "#ff2d55";
                this.goScoreVal.textContent = (stats.score || 0).toLocaleString();
                this.gameoverOverlay.classList.add("active");
            }
            hideGameOver() { if (this.gameoverOverlay) this.gameoverOverlay.classList.remove("active"); }
            _createPips(c, arr, n) { c.innerHTML = ""; arr.length = 0; for (let i = 0; i < n; i++) { const p = document.createElement("div"); p.className = "pip"; c.appendChild(p); arr.push(p); } }
            _createDashPips(c, arr) {
                c.innerHTML = ""; arr.length = 0;
                const p0 = document.createElement("div"); p0.className = "pip"; c.appendChild(p0); arr.push(p0);
                const p1 = document.createElement("div"); p1.className = "pip"; const f = document.createElement("div"); f.className = "pip-fill"; p1.appendChild(f); c.appendChild(p1); arr.push(p1);
            }
            update(player, game) {
                this.uiLayer.classList.toggle("hitstop-dim", game.hitstopFrames > 0);
                const hpPct = Utils.clamp((player.health / player.maxHealth) * 100, 0, 100);
                this.hpDrainPct = hpPct >= this.hpDrainPct ? hpPct : Utils.lerp(this.hpDrainPct, hpPct, 0.085);
                this.hpFill.style.width = `${hpPct}%`; this.hpFill.classList.toggle("low", hpPct <= 35);
                this.hpDrain.style.width = `${this.hpDrainPct}%`;
                this.hpVal.textContent = Math.ceil(Math.max(0, player.health)); this.hpVal.classList.toggle("low", hpPct <= 35);

                this.jumpPips.forEach((pip, i) => pip.classList.toggle("jump-active", i < player.wallJumps));
                if (this.dashPips[0]) this.dashPips[0].classList.toggle("dash-active", player.hasFloorDash);
                if (this.dashPips[1]) {
                    const fill = this.dashPips[1].querySelector(".pip-fill");
                    if (player.hasCooldownDash) { this.dashPips[1].classList.add("dash-active"); this.dashPips[1].classList.remove("dash-charging"); if (fill) fill.style.width = "100%"; }
                    else { this.dashPips[1].classList.remove("dash-active"); this.dashPips[1].classList.add("dash-charging"); if (fill) fill.style.width = `${Utils.clamp(1 - player.cooldownDashTimer / player.cooldownDashMax, 0, 1) * 100}%`; }
                }
                this.chronoFill.style.width = `${Utils.clamp(player.chronoEnergy / player.chronoMax, 0, 1) * 100}%`;
                this.chronoRow.classList.toggle("active", game.isChronoActive);

                const ultOn = player.bladeUlt.isActive;
                this.bladeUltBadge.classList.toggle("active", ultOn);
                if (ultOn) this.bladeUltFill.style.width = `${Utils.clamp(player.bladeUlt.timer / player.bladeUlt.duration, 0, 1) * 100}%`;

                const odOn = player.overdriveTimer > 0;
                this.overdriveBadge.classList.toggle("active", odOn);
                if (odOn) this.odFill.style.width = `${Utils.clamp(player.overdriveTimer / 360, 0, 1) * 100}%`;

                const tags = ["uzi", "shot", "rail"];
                if (this.weaponNameEl && player.currentWeapon) this.weaponNameEl.textContent = player.currentWeapon.name;
                for (let i = 0; i < 3; i++) {
                    const w = player.weapons[i], el = this.slots[i], bar = this.slotBars[i], dot = this.freshDots[i];
                    if (!el || !w) continue;
                    const active = !ultOn && player.weaponIndex === i;
                    const fVal = game.styleSystem.freshness[tags[i]];
                    el.classList.toggle("active", active);
                    el.classList.toggle("locked-out", ultOn);
                    el.classList.toggle("stale-dim", !ultOn && !active && fVal < 36);
                    el.classList.toggle("primed", w instanceof Railgun && w.windupTimer > 0);
                    if (dot) dot.style.background = fVal >= 66 ? "#4ef595" : (fVal >= 36 ? "#48e8f5" : (fVal >= 12 ? "#ff9c2a" : "#6c7a90"));
                    if (bar) {
                        let pct = 100, col = "#48e8f5";
                        if (w instanceof Uzi) { pct = active ? Math.max(15, (1 - w.heat * 0.45) * 100) : 100; col = odOn ? "#ffe64d" : "#48e8f5"; }
                        else if (w instanceof Railgun) {
                            if (w.windupTimer > 0) { pct = Utils.clamp(1 - w.windupTimer / w.windupMax, 0, 1) * 100; col = "#ffe64d"; }
                            else if (w.beamLife > 0) { pct = 100; col = "#ffffff"; }
                            else { pct = Utils.clamp(1 - w.cooldownTimer / w.cooldownTime, 0, 1) * 100; col = pct >= 99.5 ? "#72f5ff" : "#547692"; }
                        } else {
                            pct = Utils.clamp(1 - w.cooldownTimer / w.cooldownTime, 0, 1) * 100;
                            col = pct >= 99.5 ? "#48e8f5" : "#6b7d94";
                        }
                        bar.style.width = `${pct}%`; bar.style.background = col;
                    }
                }

                // RMB Fist slot
                const f = player.fist;
                if (this.slotFist && this.fistCdFill) {
                    const charged = f.state === "peak";
                    this.slotFist.classList.toggle("charged", charged);
                    this.slotFist.classList.toggle("ready", f.cooldown <= 0 && !charged);
                    if (f.state === "peak") {
                        this.fistCdFill.style.width = `${Utils.clamp(f.peakTicks / f.holdWindowMax, 0, 1) * 100}%`;
                        this.fistCdFill.style.background = f.peakTicks < 22 && Math.floor(f.peakTicks / 3) % 2 === 0 ? "#ffffff" : "#ffe64d";
                    } else if (f.state === "windup") {
                        this.fistCdFill.style.width = `${Utils.clamp(f.charge, 0, 1) * 100}%`;
                        this.fistCdFill.style.background = "#36b8ff";
                    } else {
                        this.fistCdFill.style.width = `${Utils.clamp(1 - f.cooldown / f.maxCooldown, 0, 1) * 100}%`;
                        this.fistCdFill.style.background = f.cooldown <= 0 ? "#36b8ff" : "#2f5370";
                    }
                }
                // G Blade Ultimate slot
                const bu = player.bladeUlt;
                if (this.slotBlade && this.bladeCdFill) {
                    this.slotBlade.classList.toggle("active-ult", bu.isActive);
                    this.slotBlade.classList.toggle("ready", !bu.isActive && bu.cooldown <= 0);
                    if (bu.isActive) { this.bladeCdFill.style.width = `${Utils.clamp(bu.timer / bu.duration, 0, 1) * 100}%`; this.bladeCdFill.style.background = "#fff2a6"; }
                    else { const p = Utils.clamp(1 - bu.cooldown / bu.maxCooldown, 0, 1) * 100; this.bladeCdFill.style.width = `${p}%`; this.bladeCdFill.style.background = p >= 99.5 ? "#ffe64d" : "#6b5f24"; }
                }
                // H Shrine slot
                const s = player.shrine;
                if (this.slotShrine && this.shrineCdFill) {
                    this.slotShrine.classList.toggle("active-domain", s.isActive);
                    this.slotShrine.classList.toggle("ready", !s.isActive && s.cooldown <= 0);
                    if (s.isActive) { this.shrineCdFill.style.width = `${Utils.clamp(s.timer / s.duration, 0, 1) * 100}%`; this.shrineCdFill.style.background = "#ff6b86"; }
                    else { const p = Utils.clamp(1 - s.cooldown / s.maxCooldown, 0, 1) * 100; this.shrineCdFill.style.width = `${p}%`; this.shrineCdFill.style.background = p >= 99.5 ? "#ff2d55" : "#5e3340"; }
                }

                // Style & Freshness readout
                const ss = game.styleSystem, r = ss.currentRank;
                this.enemyCountVal.textContent = game.enemies.filter((e) => !e.isDead).length;
                this.waveVal.textContent = `W${game.waveManager.currentWave}`;
                this.scoreVal.textContent = ss.score.toLocaleString();
                this.styleBadge.textContent = r.label; this.styleBadge.style.color = r.color; this.styleTitle.textContent = r.title;
                if (this.styleRankUpTimer > 0) this.styleRankUpTimer--;
                if (this.styleBumpTimer > 0) this.styleBumpTimer--;
                this.styleBadge.classList.toggle("rank-up", this.styleRankUpTimer > 0);
                this.styleBadge.classList.toggle("bump", this.styleRankUpTimer <= 0 && this.styleBumpTimer > 0);
                const next = ss.ranks[ss.rankIndex + 1];
                this.styleFill.style.width = `${next ? Utils.clamp(((ss.points - r.min) / (next.min - r.min)) * 100, 0, 100) : 100}%`;
                this.styleFill.style.backgroundColor = r.color;

                if (ultOn) {
                    this.freshPill.textContent = `BLADE ${(bu.timer / 60).toFixed(1)}s`;
                    this.freshPill.className = "ult";
                } else {
                    const af = ss.getFreshInfo(tags[player.weaponIndex]);
                    this.freshPill.textContent = af.label;
                    this.freshPill.className = af.cls;
                }

                const boss = game.enemies.find((e) => !e.isDead && e.typeName === "boss");
                if (boss) {
                    this.bossHud.classList.add("active");
                    const bp = Utils.clamp((boss.health / boss.maxHealth) * 100, 0, 100);
                    this.bossDrainPct = bp >= this.bossDrainPct ? bp : Utils.lerp(this.bossDrainPct, bp, 0.08);
                    this.bossHpFill.style.width = `${bp}%`; this.bossHpDrain.style.width = `${this.bossDrainPct}%`;
                    this.bossPhaseLbl.textContent = boss.shield > 0 ? `SHIELD ${Math.ceil(boss.shield)}` : (boss.health < boss.maxHealth * 0.5 ? "PHASE II · ENRAGED" : "PHASE I");
                } else this.bossHud.classList.remove("active");

                this.audioToggle.textContent = game.sound.enabled ? "SFX ON" : "MUTED";
                this.audioToggle.style.color = game.sound.enabled ? "#48e8f5" : "#7c899e";
                this.controlsHint.classList.toggle("dimmed", game.input.hasInteracted);
            }
        }

        // ================== RMB ENERGY FIST (Blue Tap Parry / Charged Yellow Punch + Gust!) ==================
        class EnergyFist {
            constructor(owner) {
                this.owner = owner;
                this.state = "idle"; // idle | windup | peak | punch | parry
                this.windupTicks = 0;
                this.tapThreshold = 14; // < 0.23s = tap parry!
                this.chargeMaxTicks = 56; // ~0.93s full windup
                this.holdWindowMax = 75; // ~1.25s window to choose when to release yellow punch!
                this.peakTicks = 0;
                this.actionTicks = 0;
                this.actionDuration = 14;
                this.cooldown = 0;
                this.maxCooldown = 26;
                this.angle = 0;
                this.charge = 0;
                this.isYellow = false;
                this.hitList = new Set();
                this.gustList = new Set();
                this.size = 36; // 1.5x player size (24 * 1.5 = 36!)
                this.fistPos = { x: 0, y: 0 };
            }
            reset() {
                this.state = "idle"; this.windupTicks = 0; this.peakTicks = 0;
                this.actionTicks = 0; this.cooldown = 0; this.charge = 0; this.isYellow = false;
            }
            handleInput(ctxObj) {
                const input = ctxObj.input;
                const cx = this.owner.x + 12, cy = this.owner.y + 12;
                const aimX = input.mouse.x + ctxObj.camera.renderX, aimY = input.mouse.y + ctxObj.camera.renderY;

                if (this.cooldown > 0) this.cooldown--;

                if (this.state === "idle") {
                    if (this.cooldown <= 0 && input.consumeRightPress()) {
                        this.state = "windup";
                        this.windupTicks = 0;
                        this.charge = 0;
                        this.isYellow = false;
                        this.angle = Utils.getAngle(cx, cy, aimX, aimY);
                    }
                    return;
                }

                if (this.state === "windup") {
                    this.angle = Utils.getAngle(cx, cy, aimX, aimY);
                    this.windupTicks++;
                    this.charge = Utils.clamp(this.windupTicks / this.chargeMaxTicks, 0, 1);

                    // Early release = fast blue TAP parry fist!
                    if (!input.mouse.rightDown || input.consumeRightRelease()) {
                        this._triggerParryFist(ctxObj);
                        return;
                    }
                    if (this.windupTicks > this.tapThreshold) {
                        ctxObj.game.sound.playFistChargeTick(this.charge);
                        // Subtle converging energy crackle
                        if (this.windupTicks % 4 === 0) {
                            const ba = this.angle + Math.PI;
                            const bx = cx + Math.cos(ba) * 26, by = cy + Math.sin(ba) * 26;
                            ctxObj.particles.emitDirectionalSparks(bx, by, this.angle, this.charge > 0.8 ? "#ffe64d" : "#36b8ff", 1, 1.2, 3);
                        }
                    }
                    // Turn YELLOW & let player choose when to release (auto-fires after holdWindowMax!)
                    if (this.windupTicks >= this.chargeMaxTicks) {
                        this.state = "peak";
                        this.peakTicks = this.holdWindowMax;
                        this.isYellow = true;
                        ctxObj.game.sound.playFistReadyYellow();
                        const ba = this.angle + Math.PI;
                        ctxObj.particles.emitShockwave(cx + Math.cos(ba) * 24, cy + Math.sin(ba) * 24, 56, "#ffe64d", 0.13);
                        ctxObj.camera.shake(4);
                    }
                    return;
                }

                if (this.state === "peak") {
                    this.angle = Utils.getAngle(cx, cy, aimX, aimY);
                    this.peakTicks--;
                    if (this.peakTicks % 5 === 0) {
                        const ba = this.angle + Math.PI;
                        ctxObj.particles.emitDirectionalSparks(cx + Math.cos(ba) * 34, cy + Math.sin(ba) * 34, this.angle, "#ffe64d", 1, 1.4, 3.2);
                    }
                    // Release RMB to punch immediately, or auto-punch when hold window runs out!
                    if (!input.mouse.rightDown || input.consumeRightRelease() || this.peakTicks <= 0) {
                        this._triggerChargedPunch(ctxObj);
                    }
                    return;
                }

                if (this.state === "parry") {
                    this.actionTicks--;
                    this._checkParry(ctxObj, cx, cy);
                    if (this.actionTicks <= 0) {
                        this.state = "idle"; this.isYellow = false; this.charge = 0;
                        this.cooldown = 12; this.maxCooldown = 12;
                    }
                    return;
                }

                if (this.state === "punch") {
                    this.actionTicks--;
                    this._checkChargedPunch(ctxObj, cx, cy);
                    if (this.actionTicks <= 0) {
                        this.state = "idle"; this.isYellow = false; this.charge = 0;
                        this.cooldown = 28; this.maxCooldown = 28;
                    }
                }
            }

            _triggerParryFist(ctxObj) {
                this.state = "parry";
                this.actionDuration = 12;
                this.actionTicks = 12;
                this.isYellow = false;
                this.hitList.clear();
                this.parriedCount = 0;
                ctxObj.game.sound.playFistTap();
                const cx = this.owner.x + 12, cy = this.owner.y + 12;
                this._checkParry(ctxObj, cx, cy);
            }

            _checkParry(ctxObj, cx, cy) {
                // Nearly full front semicircle logic (±1.32 rad ≈ 151°) — NOT drawn as a semicircle, drawn ONLY as the big blue energy fist!
                const parryHalfArc = 1.32;
                const parryRadius = 88;
                const aimAng = this.angle;

                for (const b of ctxObj.bulletManager.bullets) {
                    if (b.isPlayer || b.isParried) continue;
                    const d = Utils.dist(b.x, b.y, cx, cy);
                    if (d > parryRadius + b.radius) continue;
                    const bAng = Utils.getAngle(cx, cy, b.x, b.y);
                    const off = Math.abs(Utils.angleDiff(aimAng, bAng));
                    if (off > parryHalfArc) continue;

                    // Reflect back to origin, with stronger cursor aim-assist the closer bullet is to center!
                    const originAng = Math.atan2(-b.dy, -b.dx);
                    const centerProx = 1 - Utils.clamp(off / parryHalfArc, 0, 1);
                    const aimWeight = Utils.clamp(Math.pow(centerProx, 0.72) * 1.02 + 0.16 * (1 - centerProx), 0, 1);
                    let refAng = Utils.lerpAngle(originAng, aimAng, aimWeight);

                    // Subtle extra magnetism if an enemy sits near the chosen trajectory
                    if (centerProx > 0.45) {
                        let bestScore = Infinity;
                        for (const e of ctxObj.game.enemies) {
                            if (e.isDead || e.spawnDelay > 0) continue;
                            const ea = Utils.getAngle(b.x, b.y, e.x + e.width / 2, e.y + e.height / 2);
                            const ediff = Math.abs(Utils.angleDiff(refAng, ea));
                            const ed = Utils.dist(b.x, b.y, e.x + e.width / 2, e.y + e.height / 2);
                            if (ediff < 0.38 && ed * (0.45 + ediff) < bestScore) { bestScore = ed * (0.45 + ediff); refAng = ea; }
                        }
                    }

                    b.isParried = true; b.isPlayer = true; b.isMissile = false; b.target = null;
                    b.weaponTag = "parry"; b.bouncesLeft = 4; b.damage = b.isSniper ? 160 : 95; b.knockback = 14; b.life = 95;
                    b.color = "#ff2d55";
                    const spd = Math.max(23, Math.hypot(b.dx, b.dy) * 2.15);
                    b.dx = Math.cos(refAng) * spd; b.dy = Math.sin(refAng) * spd;

                    this.parriedCount++;
                    ctxObj.particles.emitShockwave(b.x, b.y, 72, "#7be4ff", 0.12);
                    ctxObj.particles.emitDirectionalSparks(b.x, b.y, refAng, "#ffffff", 9, 0.55, 10);
                    ctxObj.game.sound.playParry();
                    ctxObj.game.styleSystem.addPoints(340, "PARRY!", ctxObj, b.x, b.y - 12, "parry");
                    this.owner.heal(16, ctxObj);
                    this.owner.hasFloorDash = true;
                    this.owner.chronoEnergy = Math.min(this.owner.chronoMax, this.owner.chronoEnergy + 40);
                    ctxObj.game.triggerHitmarker(true);
                    ctxObj.camera.shake(10); ctxObj.camera.punchZoom(0.04);
                    if (this.parriedCount === 1) ctxObj.game.triggerImpact(7, b.x, b.y, refAng, "parry");
                }

                // Close tap jab also knocks/punts Skitterers or lightly tags adjacent enemies
                const fx = cx + Math.cos(aimAng) * 44, fy = cy + Math.sin(aimAng) * 44;
                for (const e of ctxObj.game.enemies) {
                    if (e.isDead || e.spawnDelay > 0 || this.hitList.has(e)) continue;
                    const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
                    if (Utils.dist(fx, fy, ex, ey) < Math.max(e.width, e.height) * 0.65 + 24) {
                        this.hitList.add(e);
                        const a = Utils.getAngle(cx, cy, ex, ey);
                        if (e.typeName === "skitterer") { e.punt(Math.cos(a) * 20, Math.sin(a) * 14 - 3, ctxObj, "fist"); continue; }
                        e.takeDamage(20, { x: cx, y: cy, angle: a, isMelee: true, weapon: "fist" });
                        e.dx += Math.cos(a) * 8; e.dy += Math.sin(a) * 4 - 2;
                        ctxObj.particles.emitDirectionalSparks(ex, ey, a, "#36b8ff", 6, 0.7, 7);
                    }
                }
            }

            _triggerChargedPunch(ctxObj) {
                this.state = "punch";
                this.actionDuration = 16;
                this.actionTicks = 16;
                this.isYellow = true;
                this.hitList.clear();
                this.gustList.clear();
                this.hitAny = false;
                const cx = this.owner.x + 12, cy = this.owner.y + 12;
                // Follow-through lunge!
                this.owner.dx = Utils.clamp(this.owner.dx + Math.cos(this.angle) * 10, -16, 16);
                this.owner.dy = Utils.clamp(this.owner.dy + Math.sin(this.angle) * 6, -12, 10);
                this.owner.scaleX = 1.32; this.owner.scaleY = 0.74;
                ctxObj.camera.shake(14); ctxObj.camera.kick(Math.cos(this.angle) * 9, Math.sin(this.angle) * 6);
                ctxObj.camera.punchZoom(0.052);
                ctxObj.particles.emitGustStreaks(cx, cy, this.angle, "#dff6ff", 22);
                ctxObj.particles.emitShockwave(cx + Math.cos(this.angle) * 40, cy + Math.sin(this.angle) * 40, 120, "#ffe64d", 0.08);
                ctxObj.game.flashAlpha = Math.max(ctxObj.game.flashAlpha, 0.16);
                ctxObj.game.flashColor = "#ffe64d";
                this._checkChargedPunch(ctxObj, cx, cy);
                ctxObj.game.sound.playFistPunch(this.hitAny);
            }

            _checkChargedPunch(ctxObj, cx, cy) {
                const punchEndX = cx + Math.cos(this.angle) * 136;
                const punchEndY = cy + Math.sin(this.angle) * 136;
                const gustRange = 260;
                const gustHalfArc = 0.58;

                // Direct heavy fist collision along punch path
                for (const e of ctxObj.game.enemies) {
                    if (e.isDead || e.spawnDelay > 0 || this.hitList.has(e)) continue;
                    const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
                    const segD = Utils.distToSegment(ex, ey, cx, cy, punchEndX, punchEndY);
                    if (segD < Math.max(e.width, e.height) * 0.65 + 26) {
                        this.hitList.add(e); this.gustList.add(e);
                        this.hitAny = true;
                        if (e.typeName === "skitterer") { e.punt(Math.cos(this.angle) * 26, Math.sin(this.angle) * 18 - 4, ctxObj, "fist"); continue; }
                        e.takeDamage(165, { x: cx, y: cy, angle: this.angle, isMelee: true, isSpin: true, isElectric: true, weapon: "fist" });
                        const kbS = e.typeName === "boss" ? 0.35 : (e.typeName === "juggernaut" ? 0.85 : 1.0);
                        e.dx = Math.cos(this.angle) * 24 * kbS;
                        e.dy = Math.sin(this.angle) * 14 * kbS - 5.5 * kbS;
                        e.staggerTimer = Math.max(e.staggerTimer, 70);
                        ctxObj.particles.emitExplosion(ex, ey, "#ffe64d", 16, 1.4);
                        ctxObj.particles.emitShockwave(ex, ey, 84, "#ffe64d", 0.09);
                        ctxObj.game.styleSystem.addPoints(320, "IMPACT!", ctxObj, ex, ey - 14, "fist");
                        ctxObj.game.triggerHitmarker(true);
                        ctxObj.game.triggerImpact(11, ex, ey, this.angle, "fist");
                    }
                }

                // Wind gust cone knocks ALL other enemies in front back heavily even if fist didn't hit!
                for (const e of ctxObj.game.enemies) {
                    if (e.isDead || e.spawnDelay > 0 || this.hitList.has(e) || this.gustList.has(e)) continue;
                    const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
                    const d = Utils.dist(cx, cy, ex, ey);
                    const off = Math.abs(Utils.angleDiff(this.angle, Utils.getAngle(cx, cy, ex, ey)));
                    if (d < gustRange && off < gustHalfArc) {
                        this.gustList.add(e);
                        const falloff = 1 - (d / gustRange) * 0.45;
                        const kbS = e.typeName === "boss" ? 0.25 : 1.0;
                        e.dx += Math.cos(this.angle) * 16.5 * falloff * kbS;
                        e.dy += (Math.sin(this.angle) * 8 - 4.0) * falloff * kbS;
                        e.staggerTimer = Math.max(e.staggerTimer, 34);
                        ctxObj.particles.emitDirectionalSparks(ex, ey, this.angle, "#dff6ff", 5, 0.45, 9);
                    }
                }

                // Wind gust also blasts incoming bullets away!
                for (const b of ctxObj.bulletManager.bullets) {
                    if (b.isPlayer) continue;
                    const d = Utils.dist(cx, cy, b.x, b.y);
                    const off = Math.abs(Utils.angleDiff(this.angle, Utils.getAngle(cx, cy, b.x, b.y)));
                    if (d < gustRange * 0.85 && off < gustHalfArc) {
                        b.isParried = true; b.isPlayer = true; b.isMissile = false; b.target = null; b.damage = 65; b.color = "#ffe64d";
                        b.dx = Math.cos(this.angle) * 20; b.dy = Math.sin(this.angle) * 20;
                    }
                }
            }

            _drawGauntlet(ctx, x, y, angle, isYellow, alpha = 1.0, scale = 1.0) {
                const s = this.size * scale; // 36px chunky 1.5x player fist!
                const half = s * 0.5;
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(angle);
                ctx.globalAlpha = alpha;
                const outer = isYellow ? "#ffe64d" : "#36b8ff";
                const mid = isYellow ? "#fff2a0" : "#8ae8ff";
                const glow = isYellow ? "rgba(255, 230, 77, 0.34)" : "rgba(54, 184, 255, 0.34)";

                // Soft translucent energy halo
                ctx.fillStyle = glow;
                ctx.fillRect(-half - 5, -half - 4, s + 12, s + 8);

                // Forearm kinetic cuff
                ctx.fillStyle = isYellow ? "rgba(255, 195, 30, 0.82)" : "rgba(24, 120, 220, 0.82)";
                ctx.fillRect(-half - 12, -half * 0.62, 14, s * 0.62);

                // Main armored energy fist body (chunky angular cyber-gauntlet!)
                ctx.fillStyle = outer;
                ctx.beginPath();
                ctx.moveTo(-half + 2, -half * 0.78);
                ctx.lineTo(half * 0.72, -half * 0.86);
                ctx.lineTo(half + 2, -half * 0.45);
                ctx.lineTo(half + 2, half * 0.45);
                ctx.lineTo(half * 0.72, half * 0.86);
                ctx.lineTo(-half + 2, half * 0.78);
                ctx.closePath();
                ctx.fill();

                // Bright white-hot energy knuckle ridges
                ctx.fillStyle = "#ffffff";
                for (let k = -1.5; k <= 1.5; k += 1) {
                    ctx.fillRect(half * 0.35, k * (s * 0.20) - 2.6, half * 0.65, 5.2);
                }

                // Thumb plate
                ctx.fillStyle = mid;
                ctx.fillRect(-half * 0.2, half * 0.42, half * 0.9, half * 0.42);

                // Inner energy core glyph lines
                ctx.strokeStyle = "#ffffff";
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(-half * 0.6, -half * 0.28); ctx.lineTo(half * 0.2, -half * 0.28);
                ctx.moveTo(-half * 0.6, half * 0.08); ctx.lineTo(half * 0.2, half * 0.08);
                ctx.stroke();

                ctx.restore();
            }

            draw(ctx, hitstop = false) {
                if (this.state === "idle") return;
                const cx = this.owner.x + 12, cy = this.owner.y + 12;

                if (this.state === "windup" || this.state === "peak") {
                    const pull = 18 + this.charge * 18;
                    const fx = cx - Math.cos(this.angle) * pull;
                    const fy = cy - Math.sin(this.angle) * pull;
                    const jAmt = this.state === "peak" ? (this.peakTicks < 22 ? 3.2 : 1.6) : (this.charge > 0.7 ? 1.2 : 0);
                    const jx = jAmt > 0 ? Utils.rand(-jAmt, jAmt) : 0;
                    const jy = jAmt > 0 ? Utils.rand(-jAmt, jAmt) : 0;
                    // Converging charge ring while blue; draining hold-window arc while yellow!
                    if (!hitstop && this.state === "peak") {
                        const rem = Utils.clamp(this.peakTicks / this.holdWindowMax, 0, 1);
                        ctx.save();
                        ctx.strokeStyle = rem < 0.3 && Math.floor(this.peakTicks / 3) % 2 === 0 ? "#ffffff" : "#ffe64d";
                        ctx.lineWidth = 2.6; ctx.globalAlpha = 0.85;
                        ctx.beginPath(); ctx.arc(fx, fy, 28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * rem); ctx.stroke();
                        ctx.restore();
                    } else if (!hitstop && this.windupTicks > this.tapThreshold) {
                        const r = Utils.lerp(42, 16, this.charge);
                        ctx.save();
                        ctx.strokeStyle = "#36b8ff";
                        ctx.lineWidth = 1.8; ctx.globalAlpha = 0.35 + this.charge * 0.55;
                        ctx.beginPath(); ctx.arc(fx, fy, r, 0, Math.PI * 2); ctx.stroke();
                        ctx.restore();
                    }
                    // Hide fist silhouette briefly while tapping (< tapThreshold) so taps feel snappy
                    if (this.windupTicks >= 4 || this.state === "peak") {
                        this._drawGauntlet(ctx, fx + jx, fy + jy, this.angle, this.isYellow, 0.92, this.state === "peak" ? 1.15 : 0.95 + this.charge * 0.14);
                    }
                    return;
                }

                if (this.state === "parry") {
                    // Pure sweeping BIG BLUE ENERGY FIST (NO drawn semicircle!)
                    const p = 1 - this.actionTicks / this.actionDuration;
                    const thrust = Math.sin(p * Math.PI) * 58 + 18;
                    // Faint fast sweep motion echo of the fist itself
                    const sweepAng = this.angle + Utils.lerp(-0.55, 0.45, Math.min(1, p * 1.4));
                    this._drawGauntlet(ctx, cx + Math.cos(sweepAng) * (thrust * 0.78), cy + Math.sin(sweepAng) * (thrust * 0.78), sweepAng, false, (1 - p) * 0.35, 0.95);
                    this._drawGauntlet(ctx, cx + Math.cos(this.angle) * thrust, cy + Math.sin(this.angle) * thrust, this.angle, false, (1 - p * 0.65), 1.0);
                    return;
                }

                if (this.state === "punch") {
                    const p = 1 - this.actionTicks / this.actionDuration;
                    const reach = p < 0.25 ? Utils.lerp(18, 128, p / 0.25) : Utils.lerp(128, 36, (p - 0.25) / 0.75);
                    const fx = cx + Math.cos(this.angle) * reach;
                    const fy = cy + Math.sin(this.angle) * reach;
                    // Motion streak behind fist
                    ctx.save(); ctx.strokeStyle = hitstop ? "#fff" : "rgba(255, 230, 77, 0.45)";
                    ctx.lineWidth = this.size * 0.72 * (1 - p * 0.6); ctx.lineCap = "round";
                    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(fx, fy); ctx.stroke(); ctx.restore();
                    // Blazing yellow energy gauntlet
                    this._drawGauntlet(ctx, fx, fy, this.angle, true, 1 - p * 0.55, p < 0.3 ? 1.2 : 1.05);
                }
            }
        }

        // ================== WEAPONS (1: ARC SMG | 2: CHRONO SHOT | 3: BIG RAILCANNON) ==================
        class Weapon {
            constructor(name, tag, cooldownTime, isAuto) { this.name = name; this.tag = tag; this.cooldownTime = cooldownTime; this.cooldownTimer = 0; this.isAuto = isAuto; }
            update(ctxObj, owner, ts = 1.0) { if (this.cooldownTimer > 0) this.cooldownTimer = Math.max(0, this.cooldownTimer - ts); }
            canAttack() { return this.cooldownTimer <= 0; }
            attack() { }
            draw() { }
        }

        class Uzi extends Weapon {
            constructor() { super("Arc SMG", "uzi", 4.5, true); this.heat = 0; this.recoil = 0; this.recoilMax = 5; }
            update(ctxObj, owner, ts = 1.0) {
                super.update(ctxObj, owner, ts);
                if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - 1.2 * Math.max(0.5, ts));
                if (this.heat > 0) this.heat = Math.max(0, this.heat - 0.025 * Math.max(0.5, ts));
            }
            attack(ctxObj, owner) {
                const isPlayer = owner instanceof Player, isOver = isPlayer && owner.overdriveTimer > 0;
                this.cooldownTimer = isOver ? 2.6 : this.cooldownTime;
                this.recoil = this.recoilMax; this.heat = Math.min(1, this.heat + 0.075);
                const cx = owner.x + owner.width / 2, cy = owner.y + owner.height / 2;
                const tx = isPlayer ? ctxObj.input.mouse.x + ctxObj.camera.renderX : ctxObj.game.player.x + 12;
                const ty = isPlayer ? ctxObj.input.mouse.y + ctxObj.camera.renderY : ctxObj.game.player.y + 12;
                let baseAng = Utils.getAngle(cx, cy, tx, ty), lockTarget = null;
                if (isPlayer) {
                    let bestScore = Infinity;
                    for (const e of ctxObj.game.enemies) {
                        if (e.isDead || e.spawnDelay > 0) continue;
                        const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
                        const ang = Utils.getAngle(cx, cy, ex, ey), diff = Math.abs(Utils.angleDiff(baseAng, ang)), d = Utils.dist(cx, cy, ex, ey);
                        if (diff < 0.34 && d < 560 && d * (0.5 + diff) < bestScore) { bestScore = d * (0.5 + diff); lockTarget = { x: ex, y: ey, entity: e }; }
                    }
                    if (lockTarget) baseAng = Utils.getAngle(cx, cy, lockTarget.x, lockTarget.y);
                }
                const spread = lockTarget ? 0.015 : (0.025 + this.heat * 0.04);
                this.fire(ctxObj, owner, baseAng + Utils.rand(-spread, spread), baseAng, lockTarget ? lockTarget.entity : null);
            }
            fire(ctxObj, owner, ang, baseAim, homingEntity = null) {
                const isPlayer = owner instanceof Player;
                const cx = owner.x + owner.width / 2, cy = owner.y + owner.height / 2;
                const mx = cx + Math.cos(baseAim) * 20, my = cy + Math.sin(baseAim) * 20;
                const spd = isPlayer ? 24 : 7.8;
                const b = new Bullet(mx, my, Math.cos(ang) * spd, Math.sin(ang) * spd, isPlayer, isPlayer);
                b.radius = isPlayer ? 3.2 : 5.2; b.damage = isPlayer ? 13 : 9;
                b.weaponTag = "uzi"; b.isElectric = isPlayer; b.homing = isPlayer ? homingEntity : null;
                b.color = isPlayer ? (owner.overdriveTimer > 0 ? "#ffe64d" : "#48e8f5") : "#ff4e78";
                if (isPlayer) b.bouncesLeft = 1;
                ctxObj.bulletManager.add(b);
                if (isPlayer) {
                    ctxObj.game.stats.shotsFired++;
                    ctxObj.game.crosshairBloom = Math.min(16, ctxObj.game.crosshairBloom + 3.0);
                    ctxObj.camera.shake(1.5); ctxObj.camera.kick(-Math.cos(baseAim) * 1.1, -Math.sin(baseAim) * 0.6);
                    ctxObj.particles.emitShellCasing(cx, cy, baseAim, false);
                    ctxObj.particles.emitMuzzle(mx, my, baseAim, "#7ef7ff", Utils.rand(8, 12));
                    ctxObj.game.sound.playUzi(owner.overdriveTimer > 0);
                }
            }
            draw(ctx, owner, tp) {
                const cx = owner.x + owner.width / 2, cy = owner.y + owner.height / 2;
                const ang = Math.atan2(tp.y - cy, tp.x - cx);
                ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang); if (Math.abs(ang) > Math.PI / 2) ctx.scale(1, -1);
                ctx.translate(12 - (this.recoil / this.recoilMax) * 4.5, 0);
                ctx.fillStyle = "#161b26"; ctx.fillRect(-1, 3, 5, 9);
                ctx.fillStyle = "#48e8f5"; ctx.fillRect(-2, 11, 7, 2);
                ctx.fillStyle = "#2b3446"; ctx.fillRect(-7, -4, 17, 7);
                ctx.fillStyle = "#4a566e"; ctx.fillRect(-7, -4, 17, 2);
                ctx.fillStyle = "#5d6c85"; ctx.fillRect(10, -2.5, 6, 3.5);
                ctx.fillStyle = (owner instanceof Player && owner.overdriveTimer > 0) ? "#ffe64d" : "#48e8f5";
                ctx.fillRect(-3, -1, 12, 2);
                ctx.restore();
            }
        }

        class Shotgun extends Weapon {
            constructor() { super("Chrono Shot", "shot", 38, false); this.recoil = 0; this.isCharging = false; this.charge = 0; }
            update(ctxObj, owner, ts = 1.0) { super.update(ctxObj, owner, ts); if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - 0.9 * Math.max(0.5, ts)); }
            cancelCharge() { this.isCharging = false; this.charge = 0; }
            handleCharge(ctxObj, owner) {
                const input = ctxObj.input;
                const wantHold = input.mouse.down && this.canAttack() && owner.chronoEnergy > 2;
                if (wantHold) {
                    if (!this.isCharging) { this.isCharging = true; this.charge = 0; ctxObj.game.sound.playChronoEnter(); }
                    this.charge = Math.min(1, this.charge + 0.042);
                    owner.chronoEnergy = Math.max(0, owner.chronoEnergy - 1.15);
                    if (owner.chronoEnergy <= 0) this._releaseBlast(ctxObj, owner);
                } else if (this.isCharging) this._releaseBlast(ctxObj, owner);
                else if (input.isMousePressed() && this.canAttack()) { input.consumeMousePress(); this.charge = 0; this._releaseBlast(ctxObj, owner); }
            }
            _releaseBlast(ctxObj, owner) {
                const ch = this.charge; this.isCharging = false; this.charge = 0;
                ctxObj.input.consumeMousePress(); ctxObj.input.consumeMouseRelease();
                this.cooldownTimer = owner.overdriveTimer > 0 ? 22 : this.cooldownTime; this.recoil = 10;
                const cx = owner.x + 12, cy = owner.y + 12;
                const baseAng = Utils.getAngle(cx, cy, ctxObj.input.mouse.x + ctxObj.camera.renderX, ctxObj.input.mouse.y + ctxObj.camera.renderY);
                const mx = cx + Math.cos(baseAng) * 26, my = cy + Math.sin(baseAng) * 26;
                const spread = Utils.lerp(0.46, 0.14, ch), count = ch > 0.45 ? 14 : 11, dmg = Math.round(Utils.lerp(13, 18, ch));
                const token = { styleAwarded: 0, maxStyle: 120 };
                for (let i = 0; i < count; i++) {
                    const a = baseAng + ((i / (count - 1)) - 0.5) * spread + Utils.rand(-0.025, 0.025);
                    const spd = Utils.rand(17, 23) + ch * 5;
                    const b = new Bullet(mx, my, Math.cos(a) * spd, Math.sin(a) * spd, true, false, 15 + ch * 9);
                    b.radius = 3.2 + ch * 0.8; b.damage = dmg; b.life = 46; b.weaponTag = "shot"; b.blastToken = token; b.isChargedShot = ch > 0.35;
                    b.color = ch > 0.5 ? "#ffe64d" : "#ffae3d"; ctxObj.bulletManager.add(b);
                }
                for (const e of ctxObj.game.enemies) {
                    if (e.typeName !== "skitterer" || e.isDead || e.spawnDelay > 0) continue;
                    const d = Utils.dist(cx, cy, e.x + 8, e.y + 8);
                    if (d < 165 && Math.abs(Utils.angleDiff(baseAng, Utils.getAngle(cx, cy, e.x + 8, e.y + 8))) < spread * 0.85 + 0.35) {
                        e.punt(Math.cos(baseAng) * 19, Math.sin(baseAng) * 16 - 3, ctxObj, "shot");
                    }
                }
                ctxObj.game.stats.shotsFired++;
                ctxObj.game.crosshairBloom = Math.min(28, ctxObj.game.crosshairBloom + 18);
                ctxObj.camera.shake(12 + ch * 7); ctxObj.camera.kick(-Math.cos(baseAng) * (10 + ch * 5), -Math.sin(baseAng) * (7 + ch * 4));
                ctxObj.camera.punchZoom(0.028 + ch * 0.032);
                ctxObj.game.sound.playShotgun(ch);
                ctxObj.game.flashAlpha = Math.max(ctxObj.game.flashAlpha, 0.14 + ch * 0.12); ctxObj.game.flashColor = ch > 0.5 ? "#ffe64d" : "#ffaa44";
                ctxObj.particles.emitMuzzle(mx, my, baseAng, ch > 0.5 ? "#fff080" : "#ffae3d", 22 + ch * 8);
                ctxObj.particles.emitDirectionalSparks(mx, my, baseAng, "#ffae3d", 15, spread * 0.9, 11);
                ctxObj.particles.emitSmoke(mx, my, "#8c96a8", 5, 2.2);
                ctxObj.particles.emitShockwave(mx, my, 42 + ch * 26, ch > 0.5 ? "#ffe64d" : "#ffae3d", 0.13);
                ctxObj.particles.emitShellCasing(cx, cy, baseAng, true);
                if (ch > 0.55) ctxObj.game.freezeFrames = Math.max(ctxObj.game.freezeFrames, 3);
                owner.dx = Utils.clamp(owner.dx - Math.cos(baseAng) * (10.5 + ch * 3), -16, 16);
                owner.dy = Utils.clamp(owner.dy - Math.sin(baseAng) * (9.8 + ch * 2.5), -15, 11);
                owner.scaleX = 1.26; owner.scaleY = 0.78;
            }
            draw(ctx, owner, tp) {
                const cx = owner.x + 12, cy = owner.y + 12, ang = Math.atan2(tp.y - cy, tp.x - cx);
                if (this.isCharging && owner instanceof Player && window.gameInstance) {
                    const spread = Utils.lerp(0.46, 0.14, this.charge), range = 290 + this.charge * 120;
                    ctx.save();
                    const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, range);
                    grad.addColorStop(0, `rgba(255,210,80,${0.14 + this.charge * 0.16})`); grad.addColorStop(1, "rgba(255,170,50,0)");
                    ctx.fillStyle = grad; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, range, ang - spread / 2, ang + spread / 2); ctx.closePath(); ctx.fill();
                    ctx.strokeStyle = this.charge > 0.55 ? "#ffe64d" : "rgba(255,200,90,0.72)"; ctx.lineWidth = 1.4;
                    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang - spread / 2) * range, cy + Math.sin(ang - spread / 2) * range);
                    ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang + spread / 2) * range, cy + Math.sin(ang + spread / 2) * range); ctx.stroke();
                    for (const e of window.gameInstance.enemies) {
                        if (e.isDead || e.spawnDelay > 0) continue;
                        const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
                        if (Utils.dist(cx, cy, ex, ey) < range && Math.abs(Utils.angleDiff(ang, Utils.getAngle(cx, cy, ex, ey))) < spread * 0.6) {
                            const r = Math.max(e.width, e.height) * 0.65 + 4;
                            ctx.strokeStyle = e.voltMarkTimer > 0 ? "#48e8f5" : "#ffe64d"; ctx.lineWidth = 2; ctx.strokeRect(ex - r, ey - r, r * 2, r * 2);
                        }
                    }
                    ctx.restore();
                }
                ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang); if (Math.abs(ang) > Math.PI / 2) ctx.scale(1, -1);
                const kick = Math.pow(this.recoil / 10, 1.4) * 9.5;
                let pump = 0; if (this.cooldownTimer > 12 && this.cooldownTimer < 26) pump = -Math.sin(((this.cooldownTimer - 12) / 14) * Math.PI) * 5.5;
                ctx.translate(13 - kick, 0);
                ctx.fillStyle = "#161a24"; ctx.fillRect(-9, -1, 8, 6);
                ctx.fillStyle = "#2f3646"; ctx.fillRect(-3, -4.5, 14, 8.5);
                ctx.fillStyle = "#626d85"; ctx.fillRect(10, -4, 15, 5.5);
                ctx.fillStyle = "#1c212c"; ctx.fillRect(11 + pump, 1.5, 9, 3.2);
                ctx.fillStyle = this.isCharging ? "#ffe64d" : (this.cooldownTimer <= 0 ? "#ffae3d" : "#6c4c24");
                ctx.fillRect(2, -2, 5 + this.charge * 3, 3);
                ctx.restore();
            }
        }

        // 3. BIG RAILCANNON — Tap to wind up + slow time + fire diagonal-wide (34px) lingering beam + 5s CD AFTER shot!
        class Railgun extends Weapon {
            constructor() {
                super("Railcannon", "rail", 300, false); // 5.0 seconds AFTER shot!
                this.recoil = 0;
                this.windupMax = 36; // ~0.6s windup
                this.windupTimer = 0;
                this.beamWidth = Config.PLAYER_DIAG; // 34px = player square diagonal!
                this.beamLife = 0;
                this.beamMaxLife = 18; // ~0.30s lingering hitbox!
                this.beamX1 = 0; this.beamY1 = 0; this.beamX2 = 0; this.beamY2 = 0; this.beamAng = 0;
                this.beamHitSet = new Set();
                this.aimAng = 0;
            }
            cancelWindup() {
                if (this.windupTimer > 0) this.windupTimer = 0;
            }
            update(ctxObj, owner, ts = 1.0) {
                if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - 0.9 * Math.max(0.5, ts));
                // Only decrement the 5s cooldown AFTER shot & lingering beam finish!
                if (this.windupTimer <= 0 && this.beamLife <= 0 && this.cooldownTimer > 0) {
                    this.cooldownTimer = Math.max(0, this.cooldownTimer - 1);
                }
                // Lingering active beam hitbox
                if (this.beamLife > 0) {
                    this.beamLife -= Math.max(0.75, ts);
                    this._damageAlongBeam(ctxObj, owner);
                    if (this.beamLife <= 0) {
                        this.beamLife = 0;
                        this.cooldownTimer = owner instanceof Player && owner.overdriveTimer > 0 ? 180 : this.cooldownTime;
                    }
                }
            }
            handleInput(ctxObj, owner) {
                const input = ctxObj.input;
                const cx = owner.x + 12, cy = owner.y + 12;
                const tx = input.mouse.x + ctxObj.camera.renderX, ty = input.mouse.y + ctxObj.camera.renderY;

                // Windup runs automatically once tapped (holding also works!)
                if (this.windupTimer > 0) {
                    this.aimAng = Utils.getAngle(cx, cy, tx, ty);
                    this.windupTimer--;
                    if (this.windupTimer <= 0) {
                        this._fireBeam(ctxObj, owner, this.aimAng);
                    }
                    return;
                }

                if (this.beamLife <= 0 && this.canAttack() && (input.isMousePressed() || input.mouse.down)) {
                    input.consumeMousePress();
                    this.windupTimer = this.windupMax;
                    this.aimAng = Utils.getAngle(cx, cy, tx, ty);
                    ctxObj.game.sound.playRailWindup();
                    ctxObj.game.sound.playChronoEnter();
                }
            }
            _fireBeam(ctxObj, owner, ang) {
                const cx = owner.x + 12, cy = owner.y + 12;
                const end = Utils.raycastWorldEdge(cx, cy, ang);
                this.beamX1 = cx + Math.cos(ang) * 18;
                this.beamY1 = cy + Math.sin(ang) * 18;
                this.beamX2 = end.x; this.beamY2 = end.y;
                this.beamAng = ang;
                this.beamLife = this.beamMaxLife;
                this.beamHitSet.clear();
                this.recoil = 14;

                ctxObj.game.sound.playRailFire();
                ctxObj.game.triggerImpact(12, cx + Math.cos(ang) * 110, cy + Math.sin(ang) * 110, ang, "rail");
                ctxObj.camera.shake(24);
                ctxObj.camera.kick(-Math.cos(ang) * 14, -Math.sin(ang) * 9);
                ctxObj.camera.punchZoom(0.075);
                ctxObj.game.flashAlpha = 0.28; ctxObj.game.flashColor = "#72f5ff";
                ctxObj.particles.emitShockwave(this.beamX1, this.beamY1, 95, "#72f5ff", 0.08);
                ctxObj.particles.emitDirectionalSparks(this.beamX1, this.beamY1, ang, "#72f5ff", 22, 0.7, 14);

                owner.dx = Utils.clamp(owner.dx - Math.cos(ang) * 13, -18, 18);
                owner.dy = Utils.clamp(owner.dy - Math.sin(ang) * 10, -15, 11);
                owner.scaleX = 1.34; owner.scaleY = 0.72;
                ctxObj.game.stats.shotsFired++;

                this._damageAlongBeam(ctxObj, owner);
            }
            _damageAlongBeam(ctxObj, owner) {
                const halfW = this.beamWidth * 0.5;
                for (const e of ctxObj.game.enemies) {
                    if (e.isDead || e.spawnDelay > 0 || this.beamHitSet.has(e)) continue;
                    const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
                    if (Utils.distToSegment(ex, ey, this.beamX1, this.beamY1, this.beamX2, this.beamY2) <= halfW + Math.max(e.width, e.height) * 0.52) {
                        this.beamHitSet.add(e);
                        e.takeDamage(230, { x: this.beamX1, y: this.beamY1, angle: this.beamAng, isRail: true, isElectric: true, weapon: "rail" });
                        const kbS = e.typeName === "boss" ? 0.3 : 1.0;
                        e.dx += Math.cos(this.beamAng) * 18 * kbS;
                        e.dy += (Math.sin(this.beamAng) * 10 - 3) * kbS;
                        ctxObj.particles.emitExplosion(ex, ey, "#72f5ff", 18, 1.4);
                        ctxObj.particles.emitShockwave(ex, ey, 72, "#72f5ff", 0.085);
                        ctxObj.game.styleSystem.addPoints(260, "OBLITERATED", ctxObj, ex, ey - 10, "rail");
                        ctxObj.game.triggerHitmarker(true);
                    }
                }
                // Vaporizes enemy bullets inside the giant beam!
                for (let i = ctxObj.bulletManager.bullets.length - 1; i >= 0; i--) {
                    const b = ctxObj.bulletManager.bullets[i];
                    if (b.isPlayer) continue;
                    if (Utils.distToSegment(b.x, b.y, this.beamX1, this.beamY1, this.beamX2, this.beamY2) <= halfW + b.radius) {
                        ctxObj.particles.emitExplosion(b.x, b.y, "#72f5ff", 3, 0.8);
                        ctxObj.bulletManager.bullets.splice(i, 1);
                    }
                }
            }
            draw(ctx, owner, tp, hitstop = false) {
                const cx = owner.x + 12, cy = owner.y + 12;

                // Windup converging diagonal rails showing exact 34px blast corridor!
                if (this.windupTimer > 0 && owner instanceof Player) {
                    const p = 1 - this.windupTimer / this.windupMax;
                    const end = Utils.raycastWorldEdge(cx, cy, this.aimAng);
                    const spreadHalf = Utils.lerp(46, this.beamWidth * 0.5, p);
                    const nx = -Math.sin(this.aimAng) * spreadHalf, ny = Math.cos(this.aimAng) * spreadHalf;
                    ctx.save();
                    ctx.fillStyle = `rgba(72, 232, 245, ${0.06 + p * 0.16})`;
                    ctx.beginPath();
                    ctx.moveTo(cx + nx, cy + ny); ctx.lineTo(end.x + nx, end.y + ny);
                    ctx.lineTo(end.x - nx, end.y - ny); ctx.lineTo(cx - nx, cy - ny);
                    ctx.closePath(); ctx.fill();
                    ctx.strokeStyle = p > 0.78 ? "#ffffff" : "#48e8f5";
                    ctx.lineWidth = p > 0.78 ? 2.2 : 1.2;
                    ctx.beginPath();
                    ctx.moveTo(cx + nx, cy + ny); ctx.lineTo(end.x + nx, end.y + ny);
                    ctx.moveTo(cx - nx, cy - ny); ctx.lineTo(end.x - nx, end.y - ny);
                    ctx.stroke();
                    // Core charging orb at muzzle
                    const mx = cx + Math.cos(this.aimAng) * 26, my = cy + Math.sin(this.aimAng) * 26;
                    ctx.fillStyle = p > 0.75 ? "#ffe64d" : "#72f5ff";
                    ctx.beginPath(); ctx.arc(mx, my, 4 + p * 11, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = "#fff";
                    ctx.beginPath(); ctx.arc(mx, my, 2 + p * 5, 0, Math.PI * 2); ctx.fill();
                    ctx.restore();
                }

                // Colossal lingering 34px-wide plasma beam!
                if (this.beamLife > 0) {
                    const a = this.beamLife / this.beamMaxLife;
                    const wCur = this.beamWidth * (0.7 + a * 0.45);
                    ctx.save();
                    ctx.lineCap = "round";
                    if (hitstop) {
                        ctx.strokeStyle = "#ffffff"; ctx.lineWidth = wCur + 14;
                        ctx.beginPath(); ctx.moveTo(this.beamX1, this.beamY1); ctx.lineTo(this.beamX2, this.beamY2); ctx.stroke();
                        ctx.strokeStyle = "#08090d"; ctx.lineWidth = wCur * 0.42; ctx.stroke();
                    } else {
                        ctx.globalAlpha = Math.min(1, a * 1.4);
                        ctx.strokeStyle = "rgba(72, 232, 245, 0.35)"; ctx.lineWidth = wCur + 22;
                        ctx.beginPath(); ctx.moveTo(this.beamX1, this.beamY1); ctx.lineTo(this.beamX2, this.beamY2); ctx.stroke();
                        ctx.strokeStyle = "#48e8f5"; ctx.lineWidth = wCur; ctx.stroke();
                        ctx.strokeStyle = "#ffffff"; ctx.lineWidth = wCur * 0.52; ctx.stroke();
                    }
                    ctx.restore();
                }

                // Railcannon chassis
                const ang = this.windupTimer > 0 ? this.aimAng : Math.atan2(tp.y - cy, tp.x - cx);
                ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang); if (Math.abs(ang) > Math.PI / 2) ctx.scale(1, -1);
                ctx.translate(10 - (this.recoil / 14) * 10, 0);
                const ready = this.cooldownTimer <= 0 || this.windupTimer > 0;
                ctx.fillStyle = "#181d2b"; ctx.fillRect(-10, -5, 18, 10);
                ctx.fillStyle = "#3e4b64"; ctx.fillRect(8, -6, 26, 3.8); ctx.fillRect(8, 2.2, 26, 3.8);
                const fillW = this.windupTimer > 0 ? 28 : 28 * Utils.clamp(1 - this.cooldownTimer / this.cooldownTime, 0, 1);
                ctx.fillStyle = this.windupTimer > 0 ? "#ffe64d" : (ready ? "#72f5ff" : "#3a5068");
                ctx.fillRect(4, -2, fillW, 4);
                ctx.restore();
            }
        }

        // ================== VOLT KATANA (Now G Ultimate — 10 full seconds!) ==================
        class VoltKatana extends Weapon {
            constructor() {
                super("Volt Katana", "blade", 10, false);
                this.comboStep = 0; this.comboTimer = 0;
                this.isSwinging = false; this.activeSwingIsSpin = false;
                this.swingTimer = 0; this.swingDuration = 10; this.hitboxRange = 96;
                this.hitList = []; this.targetAngle = 0; this.swingDir = 1; this.slashEffects = [];
                this.hasTriggeredIframe = false; this.hasParriedThisSwing = false;
            }
            update(ctxObj, owner, ts = 1.0) {
                super.update(ctxObj, owner, ts);
                if (this.comboTimer > 0) { this.comboTimer -= ts; if (this.comboTimer <= 0 && !this.isSwinging) this.comboStep = 0; }
                for (let i = this.slashEffects.length - 1; i >= 0; i--) { this.slashEffects[i].life -= Math.max(0.55, ts); if (this.slashEffects[i].life <= 0) this.slashEffects.splice(i, 1); }
                if (this.isSwinging) {
                    this.swingTimer -= Math.max(0.55, ts);
                    const p = 1 - this.swingTimer / this.swingDuration;
                    if (p >= 0.06 && p <= 0.94) this._checkCollisions(ctxObj, owner);
                    if (this.swingTimer <= 0) { this.isSwinging = false; this.activeSwingIsSpin = false; }
                }
            }
            _checkCollisions(ctxObj, owner) {
                const cx = owner.x + 12, cy = owner.y + 12;
                const isSpin = this.activeSwingIsSpin;
                const dmg = isSpin ? 72 : 38;
                const kb = isSpin ? 15 : 8;
                const aimAng = Utils.getAngle(cx, cy, ctxObj.input.mouse.x + ctxObj.camera.renderX, ctxObj.input.mouse.y + ctxObj.camera.renderY);

                // Parry bullets inside swing arc!
                for (const b of ctxObj.bulletManager.bullets) {
                    if (b.isPlayer || b.isParried) continue;
                    if (Utils.dist(b.x, b.y, cx, cy) < this.hitboxRange + 18 + b.radius) {
                        if (!isSpin && Math.abs(Utils.angleDiff(this.targetAngle, Utils.getAngle(cx, cy, b.x, b.y))) > 1.35) continue;
                        b.isParried = true; b.isPlayer = true; b.isMissile = false; b.target = null;
                        b.weaponTag = "parry"; b.bouncesLeft = 4; b.damage = b.isSniper ? 160 : 95; b.color = "#ff2d55";
                        const spd = Math.max(22, Math.hypot(b.dx, b.dy) * 2.1);
                        b.dx = Math.cos(aimAng) * spd; b.dy = Math.sin(aimAng) * spd;
                        ctxObj.particles.emitShockwave(b.x, b.y, 76, "#fff", 0.11);
                        ctxObj.game.sound.playParry();
                        ctxObj.game.styleSystem.addPoints(320, "PARRY", ctxObj, b.x, b.y - 12, "parry");
                        owner.heal(14, ctxObj); owner.hasFloorDash = true;
                        if (!this.hasParriedThisSwing) { this.hasParriedThisSwing = true; ctxObj.game.triggerImpact(6, b.x, b.y, aimAng, "parry"); }
                    }
                }

                for (const e of ctxObj.game.enemies) {
                    if (this.hitList.includes(e) || e.isDead || e.spawnDelay > 0) continue;
                    const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
                    if (Utils.dist(ex, ey, cx, cy) < this.hitboxRange + Math.max(e.width, e.height) * 0.52) {
                        if (!isSpin && Math.abs(Utils.angleDiff(this.targetAngle, Math.atan2(ey - cy, ex - cx))) >= 1.25) continue;
                        this.hitList.push(e);
                        const cutAng = Math.atan2(ey - cy, ex - cx);
                        if (isSpin && !this.hasTriggeredIframe) {
                            this.hasTriggeredIframe = true;
                            ctxObj.game.triggerImpact(13, ex, ey, cutAng, "katana");
                            owner.iframeTimer = Math.max(owner.iframeTimer, 28);
                            ctxObj.camera.shake(16); ctxObj.camera.punchZoom(0.062);
                        }
                        const staggered = e.staggerTimer > 0;
                        e.takeDamage(staggered ? Math.round(dmg * 1.9) : dmg, { x: cx, y: cy, angle: cutAng, isMelee: true, isSpin: true, weapon: "blade" });
                        if (staggered) { e.staggerTimer = 0; owner.heal(10, ctxObj); }
                        ctxObj.game.sound.playKatanaHit(isSpin || staggered);
                        ctxObj.game.triggerHitmarker(e.isDead || isSpin);
                        const kbS = e.typeName === "boss" ? 0.22 : (e.typeName === "juggernaut" ? 0.55 : 1.0);
                        e.dx = Math.cos(cutAng) * kb * kbS; e.dy = Math.sin(cutAng) * kb * kbS - 2.4 * kbS;
                        ctxObj.game.styleSystem.addPoints(isSpin ? 95 : 42, null, ctxObj, ex, ey, "blade");
                        if (!isSpin && !staggered) ctxObj.game.freezeFrames = Math.max(ctxObj.game.freezeFrames, 2);
                        ctxObj.particles.emitDirectionalSparks(ex, ey, cutAng, isSpin ? "#ffe64d" : "#48e8f5", isSpin ? 14 : 7, 0.9, 11);
                        ctxObj.particles.emitSlash(ex, ey, "#fff", isSpin ? 88 : 54, cutAng + Utils.rand(-0.4, 0.4));
                    }
                }
            }
            attack(ctxObj, owner) {
                const isSpin = this.comboStep === 2;
                this.swingDuration = isSpin ? 14 : 10;
                this.swingDir = this.comboStep === 1 ? -1 : 1;
                this.cooldownTimer = isSpin ? 22 : 10;
                this.comboTimer = 46;
                this.isSwinging = true; this.activeSwingIsSpin = isSpin;
                this.swingTimer = this.swingDuration; this.hitList = [];
                this.hasTriggeredIframe = false; this.hasParriedThisSwing = false;

                const cx = owner.x + 12, cy = owner.y + 12;
                this.targetAngle = Utils.getAngle(cx, cy, ctxObj.input.mouse.x + ctxObj.camera.renderX, ctxObj.input.mouse.y + ctxObj.camera.renderY);
                const lunge = isSpin ? 13 : 8;
                owner.dx += Math.cos(this.targetAngle) * lunge; owner.dy += Math.sin(this.targetAngle) * lunge * 0.65;
                ctxObj.game.sound.playKatanaSwing(isSpin);
                this.slashEffects.push({
                    angle: this.targetAngle, sweep: isSpin ? Math.PI * 2 : 2.5,
                    dir: this.swingDir, radius: this.hitboxRange,
                    life: isSpin ? 14 : 10, maxLife: isSpin ? 14 : 10,
                    color: isSpin ? "#ffe64d" : "#48e8f5", isSpin
                });
                this.comboStep = (this.comboStep + 1) % 3;
            }
            _drawCrescent(ctx, r, thick, s, e, col, alpha) {
                const steps = 16; ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = col; ctx.beginPath();
                for (let i = 0; i <= steps; i++) { const t = i / steps, a = Utils.lerp(s, e, t), ro = r + thick * 0.22 * Math.sin(t * Math.PI); i === 0 ? ctx.moveTo(Math.cos(a) * ro, Math.sin(a) * ro) : ctx.lineTo(Math.cos(a) * ro, Math.sin(a) * ro); }
                for (let i = steps; i >= 0; i--) { const t = i / steps, a = Utils.lerp(s, e, t), ri = r - thick * Math.pow(Math.sin(t * Math.PI), 0.75); ctx.lineTo(Math.cos(a) * ri, Math.sin(a) * ri); }
                ctx.closePath(); ctx.fill(); ctx.restore();
            }
            draw(ctx, owner, tp, hitstopActive = false) {
                const cx = owner.x + 12, cy = owner.y + 12;
                for (const ef of this.slashEffects) {
                    const p = 1 - ef.life / ef.maxLife, a = ef.life / ef.maxLife;
                    ctx.save(); ctx.translate(cx, cy); ctx.rotate(ef.angle); if (ef.dir < 0) ctx.scale(1, -1);
                    if (ef.isSpin) {
                        const rr = ef.radius * (0.86 + p * 0.2);
                        ctx.globalAlpha = a * 0.9; ctx.strokeStyle = hitstopActive ? "#fff" : ef.color; ctx.lineWidth = Math.max(1, 18 * (1 - p));
                        ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.stroke();
                        ctx.strokeStyle = hitstopActive ? "#000" : "#fff"; ctx.lineWidth = Math.max(1, 6 * (1 - p));
                        ctx.beginPath(); ctx.arc(0, 0, rr * 0.88, 0, Math.PI * 2); ctx.stroke();
                    } else {
                        const s = -ef.sweep / 2 + p * 0.3, e = ef.sweep / 2 + p * 0.12, th = 26 * (1 - p * 0.72);
                        this._drawCrescent(ctx, ef.radius, th, s, e, hitstopActive ? "#fff" : ef.color, a * 0.92);
                        this._drawCrescent(ctx, ef.radius + 1, th * 0.4, s + 0.1, e - 0.1, "#fff", a);
                    }
                    ctx.restore();
                }
                const ang = this.isSwinging
                    ? (this.activeSwingIsSpin ? this.targetAngle + Math.PI * 4 * (1 - this.swingTimer / this.swingDuration) : Utils.lerp(this.targetAngle - 1.45 * this.swingDir, this.targetAngle + 1.45 * this.swingDir, 1 - this.swingTimer / this.swingDuration))
                    : Math.atan2(tp.y - cy, tp.x - cx);
                ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang); if (!this.isSwinging && Math.abs(ang) > Math.PI / 2) ctx.scale(1, -1);
                const primed = this.comboStep === 2 && this.comboTimer > 0;
                ctx.translate(this.isSwinging ? 22 : 12, 0);
                ctx.fillStyle = "#151922"; ctx.fillRect(0, -2.5, 14, 5);
                ctx.fillStyle = primed ? "#ffe64d" : "#6b778d"; ctx.fillRect(12, -7.5, 3.5, 15);
                const bl = this.hitboxRange * 0.68;
                ctx.fillStyle = hitstopActive ? "#000" : "#dfe8f2";
                ctx.beginPath(); ctx.moveTo(15.5, -2.2); ctx.lineTo(15.5 + bl, -1.6); ctx.lineTo(15.5 + bl + 11, 0); ctx.lineTo(15.5 + bl, 2); ctx.lineTo(15.5, 2.2); ctx.closePath(); ctx.fill();
                ctx.fillStyle = hitstopActive ? "#fff" : (primed ? "#ffe64d" : "#48e8f5");
                ctx.beginPath(); ctx.moveTo(15.5, -2.2); ctx.lineTo(15.5 + bl, -1.8); ctx.lineTo(15.5 + bl + 11, 0); ctx.lineTo(15.5 + bl, -0.3); ctx.closePath(); ctx.fill();
                ctx.restore();
            }
        }

        class BladeUltimate {
            constructor(owner) {
                this.owner = owner;
                this.katana = new VoltKatana();
                this.isActive = false;
                this.timer = 0;
                this.duration = 600; // Whopping 10.0 seconds!
                this.cooldown = 0;
                this.maxCooldown = 960; // 16s base, charges faster with Style Rank!
            }
            activate(ctxObj) {
                if (this.cooldown > 0 || this.isActive) return;
                this.isActive = true;
                this.timer = this.duration;
                this.cooldown = this.maxCooldown;
                this.katana.comboStep = 0;
                this.katana.slashEffects = [];
                // Cancel any gun charge/windup cleanly
                for (const w of this.owner.weapons) {
                    if (w instanceof Shotgun) w.cancelCharge();
                    if (w instanceof Railgun) w.cancelWindup();
                }
                this.owner.currentWeapon = this.katana;
                ctxObj.game.sound.playBladeUltStart();
                ctxObj.game.triggerImpact(10, this.owner.x + 12, this.owner.y + 12, -0.35, "katana");
                ctxObj.camera.shake(14); ctxObj.camera.punchZoom(0.065);
                ctxObj.particles.emitShockwave(this.owner.x + 12, this.owner.y + 12, 130, "#ffe64d", 0.065);
                ctxObj.particles.emitFloatText(this.owner.x + 12, this.owner.y - 24, "BLADE AWAKENED", "#ffe64d", 14);
                this.owner.iframeTimer = Math.max(this.owner.iframeTimer, 24);
            }
            update(ctxObj, ts) {
                if (this.isActive) {
                    this.timer--;
                    this.katana.update(ctxObj, this.owner, ts);
                    if (this.timer <= 0) {
                        this.isActive = false;
                        this.owner.currentWeapon = this.owner.weapons[this.owner.weaponIndex];
                        ctxObj.game.sound.playBladeUltEnd();
                        ctxObj.particles.emitShockwave(this.owner.x + 12, this.owner.y + 12, 48, "#48e8f5", 0.14);
                    }
                } else if (this.cooldown > 0) {
                    const rankBonus = 1 + ctxObj.game.styleSystem.rankIndex * 0.2;
                    this.cooldown = Math.max(0, this.cooldown - rankBonus);
                }
            }
        }

        // ================== BASE ENTITIES ==================
        class Entity {
            constructor(x, y, w, h, color) {
                this.x = x; this.y = y; this.width = w; this.height = h; this.color = color;
                this.dx = 0; this.dy = 0; this.onGround = false; this.onWall = false;
                this.scaleX = 1; this.scaleY = 1; this.tilt = 0; this.facing = "right";
                this.isDashing = false; this.hitFlashTimer = 0; this.hasEyes = false;
                this.showHealthBar = false; this.currentWeapon = null; this.isDead = false;
                this.markedForDeletion = false; this.spawnDelay = 0;
            }
            updateAnimation(ts = 1.0) {
                this.scaleX = Utils.lerp(this.scaleX, 1, 0.22 * Math.max(0.4, ts));
                this.scaleY = Utils.lerp(this.scaleY, 1, 0.22 * Math.max(0.4, ts));
                this.tilt = Utils.lerp(this.tilt, 0, 0.18 * Math.max(0.4, ts));
                if (this.hitFlashTimer > 0) this.hitFlashTimer--;
            }
        }
        class Actor extends Entity {
            constructor(x, y, w, h, color, health) {
                super(x, y, w, h, color);
                this.health = health; this.maxHealth = health; this.displayHealth = health; this.wallJumps = 0;
            }
            takeDamage(amount) { if (this.isDead) return false; this.health -= amount; this.hitFlashTimer = 4; return false; }
        }

        // ================== PLAYER ==================
        class Player extends Actor {
            constructor() {
                super(100, 900, 24, 24, Config.COLORS.PLAYER, 100);
                this.hasEyes = true; this.eyeColor = Config.COLORS.PLAYER_EYES;
                this.wallJumpsMax = 3; this.wallJumps = 3; this.maxDashes = 2;
                this.hasFloorDash = true; this.hasCooldownDash = true;
                this.cooldownDashTimer = 0; this.cooldownDashMax = 66;
                this.dashFrameTimer = 0; this.dashDir = { x: 0, y: 0 };
                this.coyoteTimer = 0; this.wallCoyoteTimer = 0; this.lastWallDir = null; this.wallJumpLockTimer = 0;
                this.iframeTimer = 0; this.hurtIframeTimer = 0; this.overdriveTimer = 0;
                this.wasOnGround = false; this.prevDy = 0; this.blinkTimer = 140; this.runDustTimer = 0; this.wallSparkTimer = 0;
                this.chronoMax = 110; this.chronoEnergy = 110;
                this.scarf = []; for (let i = 0; i < 6; i++) this.scarf.push({ x: this.x + 12 - i * 4, y: this.y + 10 });
                // Starting roster: 1 ARC, 2 SHOT, 3 RAIL (Sword is G Ultimate!)
                this.weapons = [new Uzi(), new Shotgun(), new Railgun()];
                this.weaponIndex = 0; this.currentWeapon = this.weapons[0];
                this.fist = new EnergyFist(this);
                this.bladeUlt = new BladeUltimate(this);
                this.shrine = new MalevolentShrine(this);
            }
            get dashes() { return (this.hasFloorDash ? 1 : 0) + (this.hasCooldownDash ? 1 : 0); }
            heal(amount, ctxObj = null) {
                if (this.isDead || amount <= 0) return;
                const before = this.health;
                this.health = Math.min(this.maxHealth, this.health + amount);
                if (ctxObj && this.health > before + 3) ctxObj.particles.emitDirectionalSparks(this.x + 12, this.y + 12, -Math.PI / 2, "#4ef595", 4, 0.8, 4.5);
            }
            takeDamage(amount) {
                if (this.iframeTimer > 0 || this.hurtIframeTimer > 0 || this.isDashing || this.isDead) return false;
                const actual = this.overdriveTimer > 0 ? Math.round(amount * 0.55) : amount;
                super.takeDamage(actual);
                this.hurtIframeTimer = 30; this.hitFlashTimer = 6; this.scaleX = 1.3; this.scaleY = 0.74;
                const g = window.gameInstance;
                if (g) { g.sound.playHurt(); g.camera.shake(10); g.hurtFlash = Math.min(0.6, g.hurtFlash + 0.42); }
                return false;
            }
            _swapWeapon(index, ctxObj) {
                if (this.bladeUlt.isActive) return; // Locked to Volt Katana during 10s ult!
                const next = ((index % this.weapons.length) + this.weapons.length) % this.weapons.length;
                if (next === this.weaponIndex) return;
                if (this.currentWeapon instanceof Shotgun) this.currentWeapon.cancelCharge();
                if (this.currentWeapon instanceof Railgun) this.currentWeapon.cancelWindup();
                this.weaponIndex = next;
                this.currentWeapon = this.weapons[next];
                if (this.currentWeapon.cooldownTimer > 0 && !(this.currentWeapon instanceof Railgun)) {
                    this.currentWeapon.cooldownTimer = Math.min(this.currentWeapon.cooldownTimer, 4);
                }
                ctxObj.game.sound.playWeaponSwap();
                this.scaleX = 1.1; this.scaleY = 0.92;
            }
            _updateScarf(time, ts) {
                const ds = this.facing === "right" ? -1 : 1;
                this.scarf[0].x = this.x + 12 + ds * 6; this.scarf[0].y = this.y + 8;
                const segLen = this.isDashing ? 7.5 : 5.5;
                for (let i = 1; i < this.scarf.length; i++) {
                    const prev = this.scarf[i - 1], n = this.scarf[i];
                    n.x += (ds * 0.55 + Math.sin(time * 0.16 + i * 0.9) * 0.35) * ts;
                    n.y += (0.22 + Math.cos(time * 0.19 + i * 0.8) * 0.32) * ts;
                    const vx = n.x - prev.x, vy = n.y - prev.y, d = Math.hypot(vx, vy) || 0.001;
                    if (d > segLen) { n.x = prev.x + (vx / d) * segLen; n.y = prev.y + (vy / d) * segLen; }
                }
            }
            update(ctxObj, ts) {
                if (this.isDead) return;
                if (this.iframeTimer > 0) this.iframeTimer--;
                if (this.hurtIframeTimer > 0) this.hurtIframeTimer--;
                if (this.overdriveTimer > 0) this.overdriveTimer--;
                if (this.wallJumpLockTimer > 0) this.wallJumpLockTimer--;
                this.blinkTimer--; if (this.blinkTimer < -6) this.blinkTimer = Math.floor(Utils.rand(110, 220));
                if (!(this.currentWeapon instanceof Shotgun && this.currentWeapon.isCharging)) {
                    this.chronoEnergy = Math.min(this.chronoMax, this.chronoEnergy + 0.36);
                }

                this.updateAnimation(ts);
                this._handleInput(ctxObj);
                this._handlePhysics(ctxObj, ts);
                this._updateScarf(ctxObj.game.time, ts);
                this._checkWorldBounds();
                this.checkDeathAndRespawn(ctxObj);

                for (const w of this.weapons) w.update(ctxObj, this, w === this.currentWeapon ? Math.max(0.55, ts) : ts);
                this.bladeUlt.update(ctxObj, Math.max(0.6, ts));
                this.shrine.update(ctxObj, ts);

                if (!this.hasCooldownDash) {
                    this.cooldownDashTimer--;
                    if (this.cooldownDashTimer <= 0) {
                        this.hasCooldownDash = true; this.cooldownDashTimer = 0;
                        ctxObj.particles.emitShockwave(this.x + 12, this.y + 12, 26, Config.COLORS.DASH_ACTIVE, 0.14);
                    }
                }
            }
            checkDeathAndRespawn(ctxObj) {
                if (this.health <= 0 && !this.isDead) {
                    this.isDead = true; this.health = 0;
                    const cx = this.x + 12, cy = this.y + 12;
                    ctxObj.particles.emitExplosion(cx, cy, Config.COLORS.PLAYER, 28, 1.4);
                    ctxObj.particles.emitShards(cx, cy, Config.COLORS.PLAYER, 14, this.dx, this.dy);
                    ctxObj.particles.emitShockwave(cx, cy, 120, Config.COLORS.PLAYER, 0.05);
                    ctxObj.camera.shake(20); ctxObj.game.triggerImpact(10, cx, cy, 0, "death");
                    ctxObj.game.sound.playExplosion(1.3); ctxObj.game.onPlayerDeath();
                }
            }
            _handleInput(ctxObj) {
                const input = ctxObj.input;
                if (input.consumePress("g")) this.bladeUlt.activate(ctxObj);
                if (input.consumePress("h")) this.shrine.activate(ctxObj);

                if (!this.bladeUlt.isActive) {
                    if (input.consumePress("e")) this._swapWeapon(this.weaponIndex + 1, ctxObj);
                    if (input.consumePress("q")) this._swapWeapon(this.weaponIndex - 1, ctxObj);
                    const wd = input.consumeWheel(); if (wd !== 0) this._swapWeapon(this.weaponIndex + wd, ctxObj);
                    if (input.consumePress("1")) this._swapWeapon(0, ctxObj);
                    if (input.consumePress("2")) this._swapWeapon(1, ctxObj);
                    if (input.consumePress("3")) this._swapWeapon(2, ctxObj);
                } else {
                    input.consumeWheel();
                }

                // Energy Fist (RMB) always available!
                this.fist.handleInput(ctxObj);

                if (input.mouse.hasMoved && Math.abs(this.dx) < 0.6 && !this.isDashing) {
                    this.facing = (input.mouse.x + ctxObj.camera.renderX) >= this.x + 12 ? "right" : "left";
                }
                if (this.onGround) this.coyoteTimer = Config.PHYSICS.COYOTE_FRAMES; else if (this.coyoteTimer > 0) this.coyoteTimer--;
                if (this.onWall && !this.onGround) { this.wallCoyoteTimer = Config.PHYSICS.WALL_COYOTE_FRAMES; this.lastWallDir = this.onWall; } else if (this.wallCoyoteTimer > 0) this.wallCoyoteTimer--;
                if (!input.anyDown(["w", "space", "arrowup"]) && this.dy < -3.2 && !this.isDashing) this.dy *= Config.PHYSICS.JUMP_CUTOFF;
                if ((input.isPressed("shift") || input.isPressed("k")) && this.dashes > 0 && !this.isDashing) { input.consumeAnyPress(["shift", "k"]); this._startDash(ctxObj, input); }

                if (this.currentWeapon instanceof Shotgun) {
                    this.currentWeapon.handleCharge(ctxObj, this);
                } else if (this.currentWeapon instanceof Railgun) {
                    this.currentWeapon.handleInput(ctxObj, this);
                } else if (this.currentWeapon) {
                    const fire = this.currentWeapon.isAuto ? input.mouse.down : input.isMousePressed();
                    if (fire && this.currentWeapon.canAttack()) { if (!this.currentWeapon.isAuto) input.consumeMousePress(); this.currentWeapon.attack(ctxObj, this); }
                }
            }
            _startDash(ctxObj, input) {
                this.isDashing = true; this.dashFrameTimer = Config.PHYSICS.DASH_DURATION;
                if (this.hasFloorDash) this.hasFloorDash = false;
                else if (this.hasCooldownDash) { this.hasCooldownDash = false; this.cooldownDashTimer = this.cooldownDashMax; }
                let dx = 0, dy = 0;
                if (input.anyDown(["w", "arrowup"])) dy = -1; if (input.anyDown(["s", "arrowdown"])) dy = 1;
                if (input.anyDown(["a", "arrowleft"])) dx = -1; if (input.anyDown(["d", "arrowright"])) dx = 1;
                if (dx === 0 && dy === 0) dx = this.facing === "left" ? -1 : 1;
                const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
                if (dx !== 0) this.facing = dx > 0 ? "right" : "left";
                const spd = Config.PHYSICS.DASH_SPEED * (this.overdriveTimer > 0 ? 1.12 : 1.0);
                this.dashDir = { x: dx, y: dy }; this.dx = dx * spd; this.dy = dy * spd;
                this.scaleX = Math.abs(dx) >= Math.abs(dy) ? 1.48 : 0.68;
                this.scaleY = Math.abs(dx) >= Math.abs(dy) ? 0.68 : 1.48;
                const col = this.overdriveTimer > 0 ? "#ffe64d" : "#48e8f5";
                ctxObj.camera.shake(3.5); ctxObj.camera.kick(dx * 4.5, dy * 3);
                ctxObj.particles.emitShockwave(this.x + 12, this.y + 12, 36, col, 0.13);
                ctxObj.particles.emitDirectionalSparks(this.x + 12, this.y + 12, Math.atan2(-dy, -dx), col, 7, 0.55, 6);
                ctxObj.particles.emitGhost(this, col, this.tilt);
                ctxObj.game.sound.playDash();
            }
            _handlePhysics(ctxObj, ts) {
                const input = ctxObj.input;
                const jp = input.isPressed("w") || input.isPressed("space") || input.isPressed("arrowup");
                if (this.isDashing) {
                    this.dashFrameTimer -= Math.max(0.5, ts);
                    const spd = Config.PHYSICS.DASH_SPEED * (this.overdriveTimer > 0 ? 1.12 : 1.0);
                    this.dx = this.dashDir.x * spd; this.dy = this.dashDir.y * spd;
                    ctxObj.particles.emitGhost(this, this.overdriveTimer > 0 ? "#ffe64d" : "#48e8f5", this.tilt);
                    if (jp && (this.onGround || this.coyoteTimer > 0)) {
                        this.isDashing = false; this.dy = Config.PHYSICS.JUMP_POWER * 0.92;
                        this.dx = (this.dashDir.x !== 0 ? Math.sign(this.dashDir.x) : (this.facing === "right" ? 1 : -1)) * 10.2;
                        this.scaleX = 0.72; this.scaleY = 1.36; this.coyoteTimer = 0;
                        input.consumeAnyPress(["w", "space", "arrowup"]);
                        ctxObj.particles.emitDust(this.x + 12, this.y + 24, 6); ctxObj.game.sound.playJump(false);
                        ctxObj.physics.resolveCollisions(this, ts); return;
                    }
                    if (this.dashFrameTimer <= 0) { this.isDashing = false; this.dx *= 0.64; this.dy *= 0.44; }
                    ctxObj.physics.resolveCollisions(this, ts);
                    if (this.onGround && !this.isDashing) { this.hasFloorDash = true; this.wallJumps = this.wallJumpsMax; }
                    return;
                }
                const l = input.anyDown(["a", "arrowleft"]), r = input.anyDown(["d", "arrowright"]);
                const dir = (l && !r) ? -1 : ((r && !l) ? 1 : 0);
                if (dir !== 0) this.facing = dir > 0 ? "right" : "left";
                const cap = Config.PHYSICS.RUN_SPEED * (this.overdriveTimer > 0 || this.bladeUlt.isActive ? 1.25 : 1.0);
                if (this.wallJumpLockTimer <= 0) {
                    if (dir !== 0) {
                        const rev = Math.sign(this.dx) !== 0 && Math.sign(this.dx) !== dir;
                        const a = this.onGround ? (rev ? Config.PHYSICS.GROUND_TURN_ACCEL : Config.PHYSICS.GROUND_ACCEL) : Config.PHYSICS.AIR_ACCEL;
                        if (Math.abs(this.dx) > cap && Math.sign(this.dx) === dir) this.dx *= Math.pow(this.onGround ? Config.PHYSICS.GROUND_FRICTION : Config.PHYSICS.AIR_RESISTANCE, ts);
                        else { this.dx += dir * a * ts; if (Math.abs(this.dx) > cap && Math.sign(this.dx) === dir) this.dx = dir * cap; }
                    } else ctxObj.physics.applyFriction(this, ts);
                } else this.dx *= Math.pow(0.96, ts);

                this.tilt = Utils.lerp(this.tilt, Utils.clamp(this.dx * 0.022, -0.15, 0.15), 0.25);
                if (jp) {
                    if (this.coyoteTimer > 0) { this._jump(ctxObj, false); this.coyoteTimer = 0; input.consumeAnyPress(["w", "space", "arrowup"]); }
                    else if (this.wallCoyoteTimer > 0 && this.wallJumps > 0 && this.lastWallDir) { this._jump(ctxObj, true, this.lastWallDir); this.wallCoyoteTimer = 0; input.consumeAnyPress(["w", "space", "arrowup"]); }
                }
                this.wasOnGround = this.onGround; this.prevDy = this.dy;
                ctxObj.physics.applyGravity(this, input.anyDown(["s", "arrowdown"]), ts);
                ctxObj.physics.resolveCollisions(this, ts);
                if (this.onGround && !this.wasOnGround && this.prevDy > 3.5) {
                    const imp = Utils.clamp(this.prevDy / 15, 0.2, 1.0);
                    this.scaleX = 1 + imp * 0.36; this.scaleY = 1 - imp * 0.3;
                    ctxObj.particles.emitDust(this.x + 12, this.y + 24, Math.round(4 + imp * 6));
                    if (imp > 0.55) ctxObj.camera.kick(0, imp * 3.5);
                    ctxObj.game.sound.playLand(imp);
                }
                if (this.onGround && Math.abs(this.dx) > 3.2 && ++this.runDustTimer % 9 === 0) ctxObj.particles.emitDust(this.x + 12 - Math.sign(this.dx) * 8, this.y + 24, 1, -Math.sign(this.dx));
                if (this.onWall && !this.onGround && this.dy > 0.6 && ++this.wallSparkTimer % 4 === 0) ctxObj.particles.emitDust(this.onWall === "left" ? this.x : this.x + 24, this.y + 14, 1, this.onWall === "left" ? 1 : -1);
                if (this.onGround) { this.wallJumps = this.wallJumpsMax; this.hasFloorDash = true; }
                if (this.overdriveTimer > 0) { this.hasFloorDash = true; this.hasCooldownDash = true; }
            }
            _jump(ctxObj, isWall, wallDir = null) {
                if (isWall) {
                    const s = wallDir || this.onWall;
                    this.dy = Config.PHYSICS.JUMP_POWER * 1.02; this.dx = s === "left" ? 7.6 : -7.6;
                    this.wallJumps--; this.wallJumpLockTimer = 6; this.facing = s === "left" ? "right" : "left";
                    ctxObj.particles.emitDust(s === "left" ? this.x : this.x + 24, this.y + 12, 6, s === "left" ? 1 : -1);
                } else {
                    this.dy = Config.PHYSICS.JUMP_POWER;
                    ctxObj.particles.emitDust(this.x + 12, this.y + 24, 6);
                }
                this.scaleX = 0.66; this.scaleY = 1.38; ctxObj.game.sound.playJump(isWall);
            }
            _checkWorldBounds() { if (this.y > Config.WORLD.HEIGHT + 100) this.health = 0; }
        }

        // ================== PICKUPS ==================
        class HealthPacket extends Entity {
            constructor(x, y) { super(x, y, 14, 14, "#4ef595"); this.dx = Utils.rand(-2.4, 2.4); this.dy = Utils.rand(-5, -7.8); this.bounceCount = 0; this.pulse = Math.random() * 6; }
            update(ctxObj, ts) {
                this.pulse += 0.12 * ts; ctxObj.physics.applyGravity(this, false, ts); ctxObj.physics.applyFriction(this, ts);
                const wg = this.onGround; ctxObj.physics.resolveCollisions(this, ts);
                if (this.onGround && !wg && this.bounceCount < 2) { this.dy = -3.2 / (this.bounceCount + 1); this.bounceCount++; }
                const p = ctxObj.game.player;
                if (!p.isDead) {
                    const d = Utils.dist(this.x + 7, this.y + 7, p.x + 12, p.y + 12);
                    if (d < 210) { const a = Utils.getAngle(this.x + 7, this.y + 7, p.x + 12, p.y + 12), pull = (7 * (1 - d / 210) + 1.8) * ts; this.dx += Math.cos(a) * pull * 0.45; this.dy += Math.sin(a) * pull * 0.45; }
                    if (Utils.checkAABB(this, p)) { this.markedForDeletion = true; p.heal(28, ctxObj); ctxObj.game.sound.playPickup(false); ctxObj.particles.emitShockwave(this.x + 7, this.y + 7, 32, "#4ef595", 0.12); ctxObj.particles.emitFloatText(this.x + 7, this.y - 6, "+28 HP", "#4ef595", 10); }
                }
            }
            draw(ctx) {
                ctx.save(); ctx.translate(this.x + 7, this.y + 7 + Math.sin(this.pulse) * 2.5);
                ctx.fillStyle = "rgba(78,245,149,0.22)"; ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = "#111b19"; ctx.strokeStyle = "#4ef595"; ctx.lineWidth = 1.6; ctx.fillRect(-7, -7, 14, 14); ctx.strokeRect(-7, -7, 14, 14);
                ctx.fillStyle = "#4ef595"; ctx.fillRect(-1.5, -4.5, 3, 9); ctx.fillRect(-4.5, -1.5, 9, 3); ctx.restore();
            }
        }
        class OverdrivePacket extends Entity {
            constructor(x, y) { super(x, y, 14, 14, "#ffe64d"); this.dx = Utils.rand(-2.4, 2.4); this.dy = Utils.rand(-5, -8); this.bounceCount = 0; this.pulse = Math.random() * 6; }
            update(ctxObj, ts) {
                this.pulse += 0.13 * ts; ctxObj.physics.applyGravity(this, false, ts); ctxObj.physics.applyFriction(this, ts);
                const wg = this.onGround; ctxObj.physics.resolveCollisions(this, ts);
                if (this.onGround && !wg && this.bounceCount < 2) { this.dy = -3.4 / (this.bounceCount + 1); this.bounceCount++; }
                const p = ctxObj.game.player;
                if (!p.isDead) {
                    const d = Utils.dist(this.x + 7, this.y + 7, p.x + 12, p.y + 12);
                    if (d < 210) { const a = Utils.getAngle(this.x + 7, this.y + 7, p.x + 12, p.y + 12), pull = (7 * (1 - d / 210) + 1.8) * ts; this.dx += Math.cos(a) * pull * 0.45; this.dy += Math.sin(a) * pull * 0.45; }
                    if (Utils.checkAABB(this, p)) { this.markedForDeletion = true; p.overdriveTimer = 360; p.chronoEnergy = p.chronoMax; ctxObj.game.sound.playPickup(true); ctxObj.game.styleSystem.addPoints(300, "OVERDRIVE", ctxObj, this.x + 7, this.y - 10); ctxObj.particles.emitShockwave(this.x + 7, this.y + 7, 88, "#ffe64d", 0.08); ctxObj.game.flashAlpha = 0.2; ctxObj.game.flashColor = "#ffe64d"; ctxObj.camera.shake(6); ctxObj.camera.punchZoom(0.035); }
                }
            }
            draw(ctx) {
                ctx.save(); ctx.translate(this.x + 7, this.y + 7 + Math.sin(this.pulse) * 3);
                ctx.fillStyle = "rgba(255,230,77,0.2)"; ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill();
                ctx.rotate(this.pulse * 0.8); ctx.fillStyle = "#ffe64d"; ctx.fillRect(-6, -6, 12, 12); ctx.fillStyle = "#fff"; ctx.fillRect(-2.5, -2.5, 5, 5); ctx.restore();
            }
        }

        // ================== ENEMIES ==================
        class BaseEnemy extends Actor {
            constructor(x, y, w, h, color, health, typeName = "grunt") {
                super(x, y, w, h, color, health);
                this.typeName = typeName; this.hasEyes = true; this.eyeColor = "#24030c"; this.showHealthBar = true;
                this.spawnDelay = 28; this.spawnMax = 28;
                this.shootTimer = 28 + Math.random() * 24; this.moveDir = 0; this.jumpCooldown = 0;
                this.telegraphTimer = 0; this.speedMult = 0.65; this.isFlying = false; this.wasOnGround = false;
                this.voltStacks = 0; this.voltMarkTimer = 0; this.staggerTimer = 0;
                this.shield = 0; this.maxShield = 0; this.shieldBreakTimer = 0;
            }
            triggerOverload(ctxObj) {
                this.voltMarkTimer = 0; this.voltStacks = 0;
                const cx = this.x + this.width / 2, cy = this.y + this.height / 2;
                ctxObj.particles.emitShockwave(cx, cy, 120, "#48e8f5", 0.085);
                ctxObj.particles.emitExplosion(cx, cy, "#72f5ff", 16, 1.3);
                ctxObj.game.sound.playOverload();
                ctxObj.game.styleSystem.addPoints(160, "OVERLOAD!", ctxObj, cx, this.y - 12, "uzi");
                ctxObj.game.player.heal(8, ctxObj); ctxObj.camera.shake(7);
                const nearby = ctxObj.game.enemies.filter((o) => o !== this && !o.isDead && o.spawnDelay <= 0 && Utils.dist(cx, cy, o.x + o.width / 2, o.y + o.height / 2) < 220).sort((a, b) => Utils.dist(cx, cy, a.x, a.y) - Utils.dist(cx, cy, b.x, b.y)).slice(0, 3);
                for (const o of nearby) { ctxObj.particles.emitArc(cx, cy, o.x + o.width / 2, o.y + o.height / 2, "#48e8f5", 0.075); o.takeDamage(46, { x: cx, y: cy, isOverload: true, isElectric: true }); }
                super.takeDamage(48);
            }
            takeDamage(amount, hitInfo = null) {
                if (this.isDead || this.spawnDelay > 0) return false;
                const g = window.gameInstance;
                if (g && hitInfo && hitInfo.weapon) amount = Math.round(amount * g.styleSystem.getDmgMult(hitInfo.weapon));
                if (this.shield > 0 && !(hitInfo && hitInfo.isRail)) {
                    const sDmg = (hitInfo && hitInfo.isElectric) ? amount * 2.2 : amount * 0.9;
                    this.shield -= sDmg; this.hitFlashTimer = 3;
                    if (this.shield <= 0) {
                        this.shield = 0; this.staggerTimer = 180;
                        if (g) {
                            const cx = this.x + this.width / 2, cy = this.y + this.height / 2;
                            g.sound.playShieldBreak(); g.camera.shake(10);
                            g.particles.emitShards(cx, cy, "#48e8f5", 12, 0, -2);
                            g.particles.emitShockwave(cx, cy, 68, "#48e8f5", 0.09);
                            g.styleSystem.addPoints(220, "SHIELD BREAK", g.context, cx, this.y - 14, hitInfo && hitInfo.weapon);
                            g.player.chronoEnergy = Math.min(g.player.chronoMax, g.player.chronoEnergy + 30);
                        }
                    } else if (g) g.sound.playShieldBlock();
                    return false;
                }
                if (g && hitInfo && !hitInfo.isOverload) {
                    if (hitInfo.weapon === "uzi") { this.voltStacks++; if (this.voltStacks >= 2) this.voltMarkTimer = 300; }
                    else if (this.voltMarkTimer > 0 && (hitInfo.weapon === "shot" || hitInfo.weapon === "blade" || hitInfo.weapon === "rail" || hitInfo.weapon === "fist")) {
                        this.triggerOverload(g.context);
                    }
                }
                if (hitInfo && hitInfo.isChargedShot && this.typeName !== "boss") this.staggerTimer = Math.max(this.staggerTimer, 110);
                super.takeDamage(amount);
                if (hitInfo && hitInfo.angle !== undefined) this.tilt = Math.cos(hitInfo.angle) * 0.22;
                this.scaleX = 1.18; this.scaleY = 0.85;
                if (g && this.health > 0) g.sound.playHitConfirm(g.styleSystem.rankIndex);
                if (this.health <= 0) this.die(g ? g.context : null, hitInfo);
                return false;
            }
            die(ctxObj, hitInfo = null) {
                if (this.isDead) return;
                this.isDead = true; this.markedForDeletion = true; this.showHealthBar = false; this.hasEyes = false;
                const cx = this.x + this.width / 2, cy = this.y + this.height / 2;
                if (ctxObj && ctxObj.game) {
                    ctxObj.particles.emitShards(cx, cy, this.color, this.typeName === "juggernaut" ? 14 : 9, this.dx, this.dy);
                    ctxObj.particles.emitExplosion(cx, cy, this.color, 14, 1.15);
                    ctxObj.particles.emitShockwave(cx, cy, Math.max(42, this.width * 2.1), this.color, 0.09);
                    ctxObj.particles.emitSmoke(cx, cy, "#40485a", 4, 1.4);
                    this._handleDrops(ctxObj);
                    ctxObj.game.onEnemyKilled(this, ctxObj, hitInfo ? hitInfo.weapon : null);
                }
            }
            update(ctxObj, ts) {
                if (this.isDead) return;
                if (this.spawnDelay > 0) {
                    this.spawnDelay = Math.max(0, this.spawnDelay - ts);
                    if (this.spawnDelay === 0) ctxObj.particles.emitShockwave(this.x + this.width / 2, this.y + this.height / 2, 34, this.color, 0.14);
                    return;
                }
                if (this.voltMarkTimer > 0) this.voltMarkTimer -= ts;
                if (this.staggerTimer > 0) this.staggerTimer -= ts;
                if (this.shieldBreakTimer > 0) { this.shieldBreakTimer -= ts; if (this.shieldBreakTimer <= 0 && this.maxShield > 0) this.shield = this.maxShield; }
                this.displayHealth = Utils.lerp(this.displayHealth, Math.max(0, this.health), 0.12);
                if (this.staggerTimer <= 0) this._think(ctxObj, ts); else this.moveDir = 0;
                this._applyMovement(ctxObj, ts); this.updateAnimation(ts);
                if (this.currentWeapon) this.currentWeapon.update(ctxObj, this, ts);
                if (this.shootTimer > 0) this.shootTimer -= ts;
                if (this.jumpCooldown > 0) this.jumpCooldown -= ts;
                if (this.telegraphTimer > 0) this.telegraphTimer -= ts;
                this.wasOnGround = this.onGround;
                if (!this.isFlying) { ctxObj.physics.applyGravity(this, false, ts); ctxObj.physics.resolveCollisions(this, ts); }
                else {
                    this.x = Utils.clamp(this.x + this.dx * ts, 15, Config.WORLD.WIDTH - this.width - 15);
                    this.y = Utils.clamp(this.y + this.dy * ts, 15, Config.WORLD.HEIGHT - this.height - 15);
                }
            }
            _handleDrops(ctxObj) {
                const needHp = ctxObj.game.player.health < 40;
                if (Math.random() < 0.22 || (needHp && Math.random() < 0.55)) ctxObj.game.healthPackets.push(new HealthPacket(this.x + 4, this.y + 4));
                if (Math.random() < 0.14) ctxObj.game.healthPackets.push(new OverdrivePacket(this.x + 4, this.y + 4));
            }
            _hasLoS(t, plats) { return !plats.some((p) => Utils.lineIntersectsRect({ x: this.x + this.width / 2, y: this.y + this.height / 2 }, { x: t.x + t.width / 2, y: t.y + t.height / 2 }, p)); }
            _handleObstacles(ctxObj, player) {
                if (this.onWall && this.jumpCooldown <= 0) { this.dy = Config.PHYSICS.JUMP_POWER * 0.96; this.dx = this.onWall === "left" ? 4.5 : -4.5; this.jumpCooldown = 24; }
                if (player && player.y < this.y - 45 && this.onGround && this.jumpCooldown <= 0) { this.dy = Config.PHYSICS.JUMP_POWER * 1.04; this.jumpCooldown = 34; }
                if (Math.abs(this.dx) < 0.25 && this.onGround && this.moveDir !== 0 && this.jumpCooldown <= 0) { this.dy = Config.PHYSICS.JUMP_POWER * 0.76; this.jumpCooldown = 38; }
            }
            _applyMovement(ctxObj, ts) {
                if (this.isFlying) return;
                const a = this.onGround ? Config.PHYSICS.GROUND_ACCEL * 0.36 : Config.PHYSICS.AIR_ACCEL * 0.3;
                const maxS = Config.PHYSICS.RUN_SPEED * this.speedMult;
                this.dx += this.moveDir * a * ts;
                if (Math.abs(this.dx) > maxS && Math.sign(this.dx) === Math.sign(this.moveDir)) this.dx = Math.sign(this.dx) * maxS;
                ctxObj.physics.applyFriction(this, ts);
                this.tilt = Utils.lerp(this.tilt, Utils.clamp(this.dx * 0.025, -0.14, 0.14), 0.2);
            }
            _think() { }
        }

        class GruntEnemy extends BaseEnemy {
            constructor(x, y) { super(x, y, 24, 24, Config.COLORS.GRUNT, 68, "grunt"); this.currentWeapon = new Uzi(); this.burstCount = 0; this.burstTimer = 0; this.windupTimer = 0; this.speedMult = 0.58; this.stateTimer = 0; }
            _think(ctxObj, ts) {
                const p = ctxObj.game.player; if (p.isDead) return;
                const cx = this.x + 12, cy = this.y + 12, px = p.x + 12, py = p.y + 12, d = Utils.dist(cx, cy, px, py);
                if (d < 145) { this.moveDir = px < cx ? 0.95 : -0.95; if (this.onGround && Math.random() < 0.03 * ts && this.jumpCooldown <= 0) { this.dy = Config.PHYSICS.JUMP_POWER * 0.72; this.jumpCooldown = 34; } }
                else if (d > 330) { this.moveDir = px < cx ? -1 : 1; this._handleObstacles(ctxObj, p); }
                else { if ((this.stateTimer -= ts) <= 0) { this.moveDir = Math.random() > 0.5 ? 0.55 : -0.55; this.stateTimer = 42 + Math.random() * 38; } }
                if (this.windupTimer > 0) { this.windupTimer -= ts; this.telegraphTimer = this.windupTimer; if (this.windupTimer <= 0) { this.burstCount = 3; this.burstTimer = 0; } return; }
                if (this.burstCount > 0) {
                    if ((this.burstTimer -= ts) <= 0) {
                        const ang = Utils.getAngle(cx, cy, px, py) + Utils.rand(-0.04, 0.04);
                        const mx = cx + Math.cos(ang) * 18, my = cy + Math.sin(ang) * 18;
                        const b = new Bullet(mx, my, Math.cos(ang) * 8.4, Math.sin(ang) * 8.4, false, false);
                        b.damage = 14; b.radius = 5.4; b.color = "#ff4e78"; ctxObj.bulletManager.add(b);
                        ctxObj.particles.emitMuzzle(mx, my, ang, "#ff7b9a", 9);
                        this.currentWeapon.recoil = 4; ctxObj.game.sound.playGruntShot();
                        this.burstCount--; this.burstTimer = 7;
                    }
                } else if (this.shootTimer <= 0 && d < 520 && this._hasLoS(p, ctxObj.level.platforms)) { this.windupTimer = 15; this.shootTimer = 58 + Math.random() * 28; }
            }
        }

        class DroneEnemy extends BaseEnemy {
            constructor(x, y) {
                super(x, y, 22, 22, Config.COLORS.DRONE, 52, "drone");
                this.isFlying = true; this.hoverAngle = Math.random() * Math.PI * 2; this.ringAngle = 0;
                this.slowSpeed = 2.2; this.safeDistance = 210; this.chargeTimer = 0; this.maxShield = 36; this.shield = 36;
            }
            die(ctxObj, hitInfo = null) {
                if (this.isDead) return;
                if (ctxObj) {
                    const cx = this.x + 11, cy = this.y + 11;
                    ctxObj.particles.emitShockwave(cx, cy, 145, "#48e8f5", 0.08);
                    for (const o of ctxObj.game.enemies) {
                        if (o === this || o.isDead || o.spawnDelay > 0) continue;
                        if (Utils.dist(cx, cy, o.x + o.width / 2, o.y + o.height / 2) < 155) { o.voltMarkTimer = 300; o.voltStacks = 2; ctxObj.particles.emitArc(cx, cy, o.x + o.width / 2, o.y + o.height / 2, "#48e8f5", 0.09); }
                    }
                }
                super.die(ctxObj, hitInfo);
            }
            _think(ctxObj, ts) {
                const p = ctxObj.game.player; if (p.isDead) return;
                this.hoverAngle += 0.025 * ts; this.ringAngle += (this.chargeTimer > 0 ? 0.25 : 0.07) * ts;
                const cx = this.x + 11, cy = this.y + 11, px = p.x + 12, py = p.y + 12, d = Utils.dist(cx, cy, px, py);
                let tvx = 0, tvy = 0;
                if (d > this.safeDistance + 40) { const a = Math.atan2(py - 72 - cy, px - cx); tvx = Math.cos(a) * this.slowSpeed; tvy = Math.sin(a) * this.slowSpeed; }
                else if (d < this.safeDistance - 40) { const a = Math.atan2(cy - py, cx - px); tvx = Math.cos(a) * this.slowSpeed; tvy = Math.sin(a) * this.slowSpeed; }
                else { const a = Math.atan2(py - 82 + Math.sin(this.hoverAngle * 1.5) * 40 - cy, px + Math.cos(this.hoverAngle) * this.safeDistance - cx); tvx = Math.cos(a) * this.slowSpeed; tvy = Math.sin(a) * this.slowSpeed; }
                this.dx = Utils.lerp(this.dx, tvx, 0.07 * ts); this.dy = Utils.lerp(this.dy, tvy, 0.07 * ts);
                for (const plat of ctxObj.level.platforms) {
                    if (Utils.checkAABB({ x: this.x - 14, y: this.y - 14, width: 50, height: 50 }, plat)) {
                        const a = Math.atan2(cy - (plat.y + plat.height / 2), cx - (plat.x + plat.width / 2));
                        this.dx += Math.cos(a) * 0.45 * ts; this.dy += Math.sin(a) * 0.45 * ts;
                    }
                }
                const s = Math.hypot(this.dx, this.dy); if (s > this.slowSpeed) { this.dx = (this.dx / s) * this.slowSpeed; this.dy = (this.dy / s) * this.slowSpeed; }
                this.tilt = Utils.lerp(this.tilt, this.dx * 0.11, 0.14);
                if (this.chargeTimer > 0) {
                    this.chargeTimer -= ts;
                    if (this.chargeTimer <= 0) {
                        const ba = Utils.getAngle(cx, cy, px, py);
                        for (const off of [-8, 8]) {
                            const b = new Bullet(cx + Math.cos(ba + Math.PI / 2) * off, cy + Math.sin(ba + Math.PI / 2) * off, Math.cos(ba) * 7.6, Math.sin(ba) * 7.6, false, false);
                            b.isPlasma = true; b.radius = 5.8; b.damage = 15; b.color = "#48e8f5"; ctxObj.bulletManager.add(b);
                        }
                        ctxObj.particles.emitMuzzle(cx, cy, ba, "#a6fbff", 11); ctxObj.game.sound.playLaser(); this.shootTimer = 74 + Math.random() * 24;
                    }
                } else if (this.shootTimer <= 0 && d < 540 && this._hasLoS(p, ctxObj.level.platforms)) this.chargeTimer = 18;
            }
            drawCustom(ctx, rs, tp, isHitstop) {
                const cx = this.x + 11, cy = this.y + 11;
                ctx.save(); ctx.translate(cx, cy); ctx.rotate(this.tilt);
                if (this.shield > 0 && !isHitstop) { ctx.fillStyle = "rgba(72,232,245,0.12)"; ctx.strokeStyle = "rgba(72,232,245,0.72)"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, 19, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
                ctx.save(); ctx.rotate(this.ringAngle); ctx.strokeStyle = isHitstop ? "#fff" : (this.chargeTimer > 0 ? "#fff" : "#48e8f5"); ctx.lineWidth = 2;
                for (let i = 0; i < 3; i++) { const s = (Math.PI * 2 / 3) * i; ctx.beginPath(); ctx.arc(0, 0, 15, s, s + 1.0); ctx.stroke(); } ctx.restore();
                ctx.fillStyle = isHitstop ? "#000" : (this.hitFlashTimer > 0 ? "#fff" : "#0e1c2b"); ctx.strokeStyle = isHitstop ? "#fff" : "#48e8f5"; ctx.lineWidth = 1.8;
                ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(11, 0); ctx.lineTo(0, 11); ctx.lineTo(-11, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
                const ea = Math.atan2((tp ? tp.y : cy) - cy, (tp ? tp.x : cx) - cx);
                ctx.fillStyle = this.chargeTimer > 0 ? "#fff" : "#ff2d55"; ctx.beginPath(); ctx.arc(Math.cos(ea) * 3, Math.sin(ea) * 3, this.chargeTimer > 0 ? 4.8 : 3.3, 0, Math.PI * 2); ctx.fill();
                ctx.restore(); if (this.showHealthBar && !isHitstop) rs._drawHealthBar(this);
            }
        }

        class JuggernautEnemy extends BaseEnemy {
            constructor(x, y) {
                super(x, y, 36, 36, Config.COLORS.JUGGERNAUT, 210, "juggernaut");
                this.speedMult = 0.36; this.facing = "left"; this.targetFacing = "left";
                this.turnTimer = 0; this.shieldFlash = 0; this.shieldUp = true; this.shieldDownTimer = 0;
                this.chargeCooldown = 90; this.chargeWindup = 0; this.chargeTimer = 0; this.shotWindup = 0;
            }
            takeDamage(amount, hitInfo = null) {
                if (this.isDead || this.spawnDelay > 0) return false;
                const g = window.gameInstance;
                let hitFront = false, hitBack = false;
                if (hitInfo && hitInfo.angle !== undefined) {
                    const cosA = Math.cos(hitInfo.angle);
                    hitFront = (this.facing === "right" && cosA < -0.15) || (this.facing === "left" && cosA > 0.15);
                    hitBack = (this.facing === "right" && cosA > 0.15) || (this.facing === "left" && cosA < -0.15);
                }
                if (hitBack && !(hitInfo && hitInfo.isOverload)) { amount = Math.round(amount * 2.0); if (g) g.particles.emitFloatText(this.x + 18, this.y - 10, "CRIT!", "#ff4769", 10); }
                if (this.shieldUp && hitFront && !(hitInfo && hitInfo.isRail)) {
                    if (hitInfo && hitInfo.isElectric) {
                        this.shieldDownTimer = 240; this.shieldUp = false; this.staggerTimer = 140;
                        if (g) { g.sound.playShieldBreak(); g.camera.shake(10); g.particles.emitShards(this.x + 18, this.y + 18, "#48e8f5", 14, 0, -2); g.styleSystem.addPoints(260, "SHIELD BREAK", g.context, this.x + 18, this.y - 12, hitInfo.weapon); g.player.chronoEnergy = Math.min(g.player.chronoMax, g.player.chronoEnergy + 35); }
                    } else {
                        this.shieldFlash = 8;
                        if (g) { const sx = this.x + (this.facing === "right" ? 38 : -2); g.particles.emitDirectionalSparks(sx, this.y + 18, this.facing === "right" ? 0 : Math.PI, "#48e8f5", 7, 0.9, 6); g.sound.playShieldBlock(); }
                        amount = Math.max(1, Math.round(amount * 0.25));
                    }
                }
                return super.takeDamage(amount, hitInfo);
            }
            _think(ctxObj, ts) {
                if (this.shieldFlash > 0) this.shieldFlash--;
                if (this.shieldDownTimer > 0) { this.shieldDownTimer -= ts; if (this.shieldDownTimer <= 0) this.shieldUp = true; }
                const p = ctxObj.game.player; if (p.isDead) return;
                const cx = this.x + 18, cy = this.y + 18, px = p.x + 12, py = p.y + 12, d = Utils.dist(cx, cy, px, py);
                if (this.chargeWindup > 0) { this.chargeWindup -= ts; this.moveDir = 0; this.scaleX = 1.2; this.scaleY = 0.82; if (this.chargeWindup <= 0) { this.chargeTimer = 26; ctxObj.game.sound.playBossRoar(); } return; }
                if (this.chargeTimer > 0) {
                    this.chargeTimer -= ts; this.dx = (this.facing === "right" ? 1 : -1) * 11.5;
                    if (Utils.checkAABB(this, p)) p.takeDamage(24);
                    if (this.onWall) { this.chargeTimer = 0; this.staggerTimer = 75; ctxObj.camera.shake(10); }
                    return;
                }
                const desired = px < cx ? "left" : "right";
                if (desired !== this.facing) { if (this.turnTimer <= 0) { this.turnTimer = 28; this.targetFacing = desired; } this.turnTimer -= ts; this.moveDir = this.facing === "right" ? 0.16 : -0.16; if (this.turnTimer <= 0) this.facing = this.targetFacing; }
                else { this.turnTimer = 0; this.moveDir = this.facing === "left" ? -1 : 1; }
                this._handleObstacles(ctxObj, p);
                if (this.chargeCooldown > 0) this.chargeCooldown -= ts;
                if (d < 340 && Math.abs(py - cy) < 55 && this.onGround && this.chargeCooldown <= 0) { this.chargeWindup = 26; this.chargeCooldown = 190; this.telegraphTimer = 26; return; }
                if (this.shotWindup > 0) {
                    this.shotWindup -= ts;
                    if (this.shotWindup <= 0) {
                        const a = Utils.getAngle(cx, cy, px, py);
                        for (let i = -2; i <= 2; i++) { const b = new Bullet(cx + Math.cos(a) * 20, cy + Math.sin(a) * 20, Math.cos(a + i * 0.14) * 8, Math.sin(a + i * 0.14) * 8, false, false); b.damage = 14; b.radius = 5.4; b.color = "#ff8c24"; ctxObj.bulletManager.add(b); }
                        ctxObj.game.sound.playShotgun(0); ctxObj.camera.shake(3.5);
                    }
                } else if (this.shootTimer <= 0 && d < 420 && this._hasLoS(p, ctxObj.level.platforms)) { this.shotWindup = 18; this.shootTimer = 115 + Math.random() * 26; }
            }
            drawCustom(ctx, rs, tp, isHitstop) {
                const cx = this.x + 18, cy = this.y + 36;
                if (this.chargeWindup > 0 && !isHitstop) {
                    const dir = this.facing === "right" ? 1 : -1;
                    ctx.save(); ctx.fillStyle = "rgba(255,45,85,0.22)"; ctx.fillRect(dir > 0 ? cx : cx - 260, cy - 30, 260, 30);
                    ctx.strokeStyle = "#ff2d55"; ctx.lineWidth = 2; ctx.setLineDash([8, 6]); ctx.beginPath(); ctx.moveTo(cx, cy - 15); ctx.lineTo(cx + dir * 260, cy - 15); ctx.stroke(); ctx.restore();
                }
                ctx.save(); ctx.translate(cx, cy); ctx.scale(this.scaleX, this.scaleY); ctx.translate(0, -18);
                ctx.fillStyle = isHitstop ? "#000" : (this.hitFlashTimer > 0 ? "#fff" : "#1d1a1a"); ctx.strokeStyle = isHitstop ? "#fff" : "#ff8c24"; ctx.lineWidth = 1.6;
                ctx.fillRect(-18, -18, 36, 36); ctx.strokeRect(-18, -18, 36, 36);
                ctx.fillStyle = isHitstop ? "#000" : "#ff8c24"; ctx.fillRect(-21, -20, 10, 11); ctx.fillRect(11, -20, 10, 11);
                if (!isHitstop) { ctx.fillStyle = "#ff2d55"; ctx.fillRect(this.facing === "right" ? -19 : 14, -9, 5, 18); }
                ctx.fillStyle = this.shotWindup > 0 ? "#fff" : "#ffd266"; ctx.fillRect(this.facing === "right" ? 4 : -13, -6, 9, 4);
                if (this.shieldUp) {
                    const sx = this.facing === "right" ? 20 : -24;
                    ctx.fillStyle = this.shieldFlash > 0 ? "rgba(255,255,255,0.85)" : "rgba(72,232,245,0.36)";
                    ctx.strokeStyle = this.shieldFlash > 0 ? "#fff" : "#48e8f5"; ctx.lineWidth = 2.2;
                    ctx.fillRect(sx, -22, 4, 44); ctx.strokeRect(sx, -22, 4, 44);
                }
                ctx.restore(); if (this.showHealthBar && !isHitstop) rs._drawHealthBar(this);
            }
        }

        class PhantomEnemy extends BaseEnemy {
            constructor(x, y) {
                super(x, y, 20, 20, Config.COLORS.PHANTOM, 66, "phantom");
                this.teleportCooldown = 580 + Math.random() * 180; this.damageWarpCooldown = 0;
                this.speedMult = 0.38; this.safeDistance = 320; this.sniperAimTimer = 0; this.sniperAimMax = 72;
                this.lockFrames = 22; this.targetLockAngle = 0; this.laserEnd = { x, y };
            }
            takeDamage(amount, hitInfo = null) {
                const blocked = super.takeDamage(amount, hitInfo);
                if (hitInfo && (hitInfo.isRail || hitInfo.weapon === "fist")) this.sniperAimTimer = 0;
                if (!this.isDead && this.damageWarpCooldown <= 0 && (this.health < this.maxHealth * 0.4 || Math.random() < 0.14)) {
                    this.damageWarpCooldown = 310; this._teleport(window.gameInstance ? window.gameInstance.context : null);
                }
                return blocked;
            }
            _teleport(ctxObj) {
                if (!ctxObj) return;
                const p = ctxObj.game.player, px = p.x + 12, py = p.y + 12;
                const perches = [{ x: 320, y: 740 }, { x: 480, y: 740 }, { x: 850, y: 640 }, { x: 1020, y: 640 }, { x: 450, y: 940 }, { x: 760, y: 840 }, { x: 1060, y: 940 }, { x: 690, y: 340 }, { x: 1120, y: 340 }, { x: 260, y: 540 }];
                perches.sort((a, b) => Math.abs(Utils.dist(a.x, a.y, px, py) - 340) - Math.abs(Utils.dist(b.x, b.y, px, py) - 340));
                const pick = perches[Math.floor(Math.random() * 3)];
                ctxObj.particles.emitSlash(this.x + 10, this.y + 10, "#e580ff", 65, Math.PI / 2);
                this.x = pick.x + Utils.rand(-12, 12); this.y = pick.y - 20; this.dx = 0; this.dy = 0;
                ctxObj.particles.emitSlash(this.x + 10, this.y + 10, "#e580ff", 65, Math.PI / 2);
                this.teleportCooldown = 580 + Math.random() * 180; this.sniperAimTimer = 0; this.shootTimer = 36;
                ctxObj.game.sound.playLaser();
            }
            _think(ctxObj, ts) {
                const p = ctxObj.game.player; if (p.isDead) return;
                const cx = this.x + 10, cy = this.y + 10, px = p.x + 12, py = p.y + 12, d = Utils.dist(cx, cy, px, py);
                if (this.damageWarpCooldown > 0) this.damageWarpCooldown -= ts;
                if ((this.teleportCooldown -= ts) <= 0) { this._teleport(ctxObj); return; }
                if (this.sniperAimTimer <= 0) {
                    if (d > this.safeDistance + 50) { this.moveDir = px < cx ? -1 : 1; this._handleObstacles(ctxObj, p); }
                    else if (d < this.safeDistance - 60) { this.moveDir = px < cx ? 0.7 : -0.7; this._handleObstacles(ctxObj, p); }
                    else this.moveDir = 0;
                } else this.moveDir = 0;
                if (this.sniperAimTimer > 0) {
                    const prev = this.sniperAimTimer; this.sniperAimTimer -= ts;
                    if (this.sniperAimTimer > this.lockFrames) this.targetLockAngle = Utils.getAngle(cx, cy, px, py);
                    const ex = cx + Math.cos(this.targetLockAngle) * 900, ey = cy + Math.sin(this.targetLockAngle) * 900;
                    const wh = Utils.raycastPlatforms(cx, cy, ex, ey, ctxObj.level.platforms);
                    this.laserEnd = wh ? { x: wh.x, y: wh.y } : { x: ex, y: ey };
                    if (prev > this.lockFrames && this.sniperAimTimer <= this.lockFrames) ctxObj.game.sound.playSniperCharge();
                    if (this.sniperAimTimer <= 0) {
                        const beam = new Bullet(cx, cy, Math.cos(this.targetLockAngle) * 19, Math.sin(this.targetLockAngle) * 19, false, false);
                        beam.isSniper = true; beam.damage = 28; beam.radius = 6; beam.color = "#ff3be8"; ctxObj.bulletManager.add(beam);
                        ctxObj.particles.emitBeam(cx, cy, this.laserEnd.x, this.laserEnd.y, "#e048ff", 5.5, 0.055);
                        ctxObj.camera.shake(7); ctxObj.game.sound.playSniper(); this.shootTimer = 85;
                    }
                } else if (this.shootTimer <= 0 && d < 680 && this._hasLoS(p, ctxObj.level.platforms)) { this.sniperAimTimer = this.sniperAimMax; this.targetLockAngle = Utils.getAngle(cx, cy, px, py); }
            }
            drawCustom(ctx, rs, tp, isHitstop) {
                const cx = this.x + 10, cy = this.y + 10;
                if (this.sniperAimTimer > 0 && !isHitstop) {
                    const locked = this.sniperAimTimer <= this.lockFrames;
                    ctx.save(); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(this.laserEnd.x, this.laserEnd.y);
                    ctx.strokeStyle = locked ? (Math.floor(this.sniperAimTimer) % 4 < 2 ? "#fff" : "#ff45ea") : "rgba(196,90,255,0.58)";
                    ctx.lineWidth = locked ? 2.5 : 1.1; if (!locked) ctx.setLineDash([7, 6]); ctx.stroke(); ctx.restore();
                }
                ctx.save(); ctx.translate(cx, cy);
                ctx.fillStyle = isHitstop ? "#000" : (this.hitFlashTimer > 0 ? "#fff" : "#1a0826"); ctx.strokeStyle = isHitstop ? "#fff" : "#c45aff"; ctx.lineWidth = 1.6;
                ctx.fillRect(-10, -10, 20, 20); ctx.strokeRect(-10, -10, 20, 20);
                ctx.fillStyle = this.sniperAimTimer > 0 && this.sniperAimTimer <= this.lockFrames ? "#fff" : "#ff45ea";
                ctx.fillRect(-6, -1.2, 12, 2.4); ctx.fillRect(-1.2, -6, 2.4, 12); ctx.restore();
                if (this.showHealthBar && !isHitstop) rs._drawHealthBar(this);
            }
        }

        class SkittererEnemy extends BaseEnemy {
            constructor(x, y) {
                super(x, y, 16, 16, Config.COLORS.SKITTERER, 38, "skitterer");
                this.speedMult = 1.04; this.countdownTimer = 0; this.countdownMax = 54;
                this.isCountingDown = false; this.legPhase = Math.random() * 6; this.isPunted = false;
            }
            punt(vx, vy, ctxObj, tag = "shot") {
                if (this.isDead) return;
                this.isPunted = true; this.isCountingDown = true; this.countdownTimer = Math.max(this.countdownTimer, 40);
                this.dx = vx; this.dy = vy;
                ctxObj.game.sound.playPunt();
                ctxObj.particles.emitShockwave(this.x + 8, this.y + 8, 38, "#ffad29", 0.14);
                ctxObj.game.styleSystem.addPoints(180, "PUNT!", ctxObj, this.x + 8, this.y - 10, tag);
            }
            _think(ctxObj, ts) {
                const p = ctxObj.game.player; if (p.isDead) return;
                this.legPhase += (this.isCountingDown ? 0.5 : 0.34) * ts;
                if (this.isPunted) {
                    this.dx *= Math.pow(0.99, ts);
                    for (const o of ctxObj.game.enemies) {
                        if (o === this || o.isDead || o.spawnDelay > 0) continue;
                        if (Utils.dist(this.x + 8, this.y + 8, o.x + o.width / 2, o.y + o.height / 2) < Math.max(o.width, o.height) * 0.7 + 12) { this._explode(ctxObj, true); return; }
                    }
                    if (this.onWall) { this._explode(ctxObj, true); return; }
                    if ((this.countdownTimer -= ts) <= 0) this._explode(ctxObj, true);
                    return;
                }
                const cx = this.x + 8, px = p.x + 12, d = Utils.dist(cx, this.y, px, p.y);
                if (!this.isCountingDown) { this.moveDir = px < cx ? -1 : 1; this._handleObstacles(ctxObj, p); if (d < 88) { this.isCountingDown = true; this.countdownTimer = this.countdownMax; this.dx *= 0.2; } }
                else {
                    this.moveDir = 0; this.dx *= 0.6; this.countdownTimer -= ts;
                    const prog = 1 - this.countdownTimer / this.countdownMax;
                    if (Math.floor(this.countdownTimer) % (prog > 0.6 ? 5 : 9) === 0) ctxObj.game.sound.playBeep(0.9 + prog * 0.9);
                    if (this.countdownTimer <= 0) this._explode(ctxObj, false);
                }
            }
            _explode(ctxObj, isPuntKill = false) {
                if (this.isDead) return;
                this.isDead = true; this.markedForDeletion = true;
                const cx = this.x + 8, cy = this.y + 8, blastR = isPuntKill ? 210 : 155;
                ctxObj.camera.shake(isPuntKill ? 22 : 16); ctxObj.camera.punchZoom(isPuntKill ? 0.05 : 0.025);
                ctxObj.game.flashAlpha = 0.25; ctxObj.game.flashColor = isPuntKill ? "#ffe64d" : "#ff6f22";
                ctxObj.particles.emitExplosion(cx, cy, "#ffad29", 30, 1.5); ctxObj.particles.emitShards(cx, cy, "#ffad29", 10, 0, -4);
                ctxObj.particles.emitSmoke(cx, cy, "#383d4a", 7, 3); ctxObj.particles.emitShockwave(cx, cy, blastR, isPuntKill ? "#ffe64d" : "#ff6f22", 0.07);
                ctxObj.particles.emitDecal(cx, cy, 20, "#050508"); ctxObj.game.sound.playExplosion(isPuntKill ? 1.45 : 1.25);
                const p = ctxObj.game.player;
                if (!p.isDead && !isPuntKill && Utils.dist(cx, cy, p.x + 12, p.y + 12) < blastR) {
                    p.takeDamage(28); const a = Math.atan2(p.y + 12 - cy, p.x + 12 - cx); p.dx += Math.cos(a) * 14; p.dy += Math.sin(a) * 11 - 4;
                }
                let hits = 0;
                for (const o of ctxObj.game.enemies) {
                    if (o === this || o.isDead) continue;
                    if (Utils.dist(cx, cy, o.x + o.width / 2, o.y + o.height / 2) < blastR) { hits++; o.takeDamage(isPuntKill ? 190 : 120, { x: cx, y: cy, isOverload: true }); ctxObj.game.styleSystem.addPoints(isPuntKill ? 280 : 180, isPuntKill ? "STRIKE!" : "CHAIN", ctxObj, o.x + o.width / 2, o.y - 8, "punt"); }
                }
                if (isPuntKill && hits > 0) { ctxObj.game.triggerImpact(9, cx, cy, -0.35, "parry"); ctxObj.game.player.heal(Math.min(24, hits * 10), ctxObj); }
                this._handleDrops(ctxObj); ctxObj.game.onEnemyKilled(this, ctxObj, isPuntKill ? "punt" : null);
            }
            die(ctxObj) { if (!this.isDead && ctxObj) this._explode(ctxObj, this.isPunted); }
            drawCustom(ctx, rs, tp, isHitstop) {
                const cx = this.x + 8, cy = this.y + 8;
                if (this.isCountingDown && !isHitstop) {
                    const pct = 1 - this.countdownTimer / this.countdownMax, r = this.isPunted ? 210 : 155;
                    ctx.save(); ctx.fillStyle = `rgba(255,65,25,${0.05 + pct * 0.14})`; ctx.beginPath(); ctx.arc(cx, cy, r * pct, 0, Math.PI * 2); ctx.fill();
                    ctx.strokeStyle = this.isPunted ? "#ffe64d" : "rgba(255,95,30,0.45)"; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
                }
                ctx.save(); ctx.translate(cx, cy); ctx.strokeStyle = isHitstop ? "#fff" : "#ff8c24"; ctx.lineWidth = 2;
                for (let s = -1; s <= 1; s += 2) for (let k = 0; k < 2; k++) { const off = Math.sin(this.legPhase + k * Math.PI + s) * 3; ctx.beginPath(); ctx.moveTo(s * 6, -2 + k * 5); ctx.lineTo(s * 12, 5 + off); ctx.stroke(); }
                const flash = this.isPunted || (this.isCountingDown && Math.floor(this.countdownTimer) % 6 < 3);
                ctx.fillStyle = isHitstop ? "#000" : (flash ? "#fff" : (this.hitFlashTimer > 0 ? "#fff" : "#22140d"));
                ctx.strokeStyle = isHitstop ? "#fff" : "#ffad29"; ctx.lineWidth = 1.6; ctx.fillRect(-8, -8, 16, 16); ctx.strokeRect(-8, -8, 16, 16);
                ctx.fillStyle = flash ? "#ff2d55" : "#ffad29"; ctx.beginPath(); ctx.arc(0, 0, 3.6, 0, Math.PI * 2); ctx.fill();
                ctx.restore(); if (this.showHealthBar && !isHitstop) rs._drawHealthBar(this);
            }
        }

        class BossNemesis extends BaseEnemy {
            constructor(x, y) {
                super(x, y, 48, 48, Config.COLORS.BOSS, 950, "boss");
                this.speedMult = 0.5; this.phaseTimer = 0; this.hasSummonedEscort = false;
                this.laserAngle = 0; this.isStomping = false; this.showHealthBar = false;
                this.spawnDelay = 42; this.spawnMax = 42;
            }
            takeDamage(amount, hitInfo = null) {
                const blocked = super.takeDamage(amount, hitInfo);
                if (!this.isDead && this.health < this.maxHealth * 0.5 && !this.hasSummonedEscort) {
                    this.hasSummonedEscort = true; this.maxShield = 160; this.shield = 160;
                    const g = window.gameInstance;
                    if (g) {
                        g.camera.shake(18); g.camera.punchZoom(0.055); g.sound.playBossRoar();
                        g.triggerImpact(10, this.x + 24, this.y + 24, 0, "boss");
                        g.particles.emitShockwave(this.x + 24, this.y + 24, 190, "#ff2d55", 0.055);
                        g.particles.emitFloatText(this.x + 24, this.y - 24, "PHASE II SHIELD", "#48e8f5", 15);
                        g.enemies.push(new DroneEnemy(Math.max(80, this.x - 70), Math.max(80, this.y - 80)));
                        g.enemies.push(new SkittererEnemy(Math.min(Config.WORLD.WIDTH - 80, this.x + 90), this.y));
                    }
                }
                return blocked;
            }
            _think(ctxObj, ts) {
                const p = ctxObj.game.player; if (p.isDead) return;
                const cx = this.x + 24, cy = this.y + 24, px = p.x + 12, py = p.y + 12;
                this.facing = px < cx ? "left" : "right"; this.moveDir = px < cx ? -1 : 1; this._handleObstacles(ctxObj, p);
                if (this.isStomping && this.onGround && !this.wasOnGround) {
                    this.isStomping = false; this.scaleX = 1.35; this.scaleY = 0.72;
                    ctxObj.camera.shake(16); ctxObj.particles.emitShockwave(cx, this.y + 48, 150, "#ff2d55", 0.065);
                    ctxObj.particles.emitDust(cx, this.y + 48, 14); ctxObj.game.sound.playExplosion(1.1);
                    for (const sd of [-1, 1]) { const b = new Bullet(cx + sd * 20, this.y + 36, sd * 9.5, 0, false, false); b.damage = 20; b.radius = 8.5; b.color = "#ff2d55"; ctxObj.bulletManager.add(b); }
                }
                const prev = Math.floor(this.phaseTimer); this.phaseTimer += ts; const cur = Math.floor(this.phaseTimer); if (cur === prev) return;
                const enraged = this.health < this.maxHealth * 0.5, cyc = enraged ? 230 : 300, step = Math.floor((cur % cyc) / (cyc / 4));
                if (step === 0 && cur % (enraged ? 7 : 10) === 0) {
                    const a = Utils.getAngle(cx, cy, px, py) + Utils.rand(-0.14, 0.14);
                    const b = new Bullet(cx, cy, Math.cos(a) * 8.6, Math.sin(a) * 8.6, false, false); b.damage = 12; b.radius = 6.2; b.color = "#ff2d55"; ctxObj.bulletManager.add(b); ctxObj.game.sound.playGruntShot();
                } else if (step === 1 && cur % (enraged ? 54 : 78) === 0) {
                    for (const off of [-20, 0, 20]) { const m = new Bullet(cx + off, cy - 22, (off / 20) * 3.2, -6.5, false, false); m.isMissile = true; m.target = p; m.damage = 22; m.radius = 7; m.color = "#ff9c2a"; ctxObj.bulletManager.add(m); }
                    ctxObj.game.sound.playLaser(); ctxObj.camera.shake(4.5);
                } else if (step === 2) {
                    this.laserAngle += enraged ? 0.065 : 0.048;
                    if (cur % 13 === 0) { const arms = enraged ? 4 : 2; for (let i = 0; i < arms; i++) { const ca = this.laserAngle + (Math.PI * 2 / arms) * i; const b = new Bullet(cx, cy, Math.cos(ca) * 7.2, Math.sin(ca) * 7.2, false, false); b.damage = 14; b.radius = 5.8; b.color = "#ff4e78"; ctxObj.bulletManager.add(b); } }
                } else if (step === 3 && this.onGround && cur % 68 === 0) { this.dy = -13; this.dx = Utils.clamp((px - cx) * 0.025, -8, 8); this.isStomping = true; this.scaleX = 0.78; this.scaleY = 1.28; ctxObj.game.sound.playBossRoar(); }
            }
            die(ctxObj, hitInfo = null) {
                if (this.isDead) return; super.die(ctxObj, hitInfo);
                if (ctxObj) {
                    const cx = this.x + 24, cy = this.y + 24;
                    ctxObj.camera.shake(26); ctxObj.camera.punchZoom(0.085); ctxObj.game.triggerImpact(18, cx, cy, 0.35, "boss");
                    ctxObj.game.sound.playBossRoar(); ctxObj.game.sound.playExplosion(1.6);
                    ctxObj.particles.emitShockwave(cx, cy, 240, "#ff2d55", 0.045); ctxObj.particles.emitShards(cx, cy, "#ff2d55", 24, 0, -4);
                    ctxObj.game.healthPackets.push(new HealthPacket(cx - 20, cy - 10), new HealthPacket(cx + 20, cy - 10), new OverdrivePacket(cx, cy - 22));
                }
            }
            drawCustom(ctx, rs, tp, isHitstop) {
                const cx = this.x + 24, cy = this.y + 48, enraged = this.health < this.maxHealth * 0.5;
                ctx.save(); ctx.translate(cx, cy); ctx.scale(this.scaleX, this.scaleY); ctx.translate(0, -24);
                if (this.shield > 0 && !isHitstop) { ctx.fillStyle = "rgba(72,232,245,0.12)"; ctx.strokeStyle = "#48e8f5"; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
                ctx.save(); ctx.rotate(Date.now() * (enraged ? 0.004 : 0.002)); ctx.strokeStyle = isHitstop ? "#fff" : (enraged ? "rgba(255,45,85,0.72)" : "rgba(255,140,36,0.45)"); ctx.lineWidth = 2.2;
                for (let i = 0; i < 4; i++) { const a = (Math.PI / 2) * i; ctx.beginPath(); ctx.arc(0, 0, 36, a, a + 0.9); ctx.stroke(); } ctx.restore();
                ctx.fillStyle = isHitstop ? "#000" : (enraged ? "#ff2d55" : "#ff8c24"); ctx.fillRect(-30, -28, 12, 18); ctx.fillRect(18, -28, 12, 18);
                ctx.fillStyle = isHitstop ? "#000" : (this.hitFlashTimer > 0 ? "#fff" : "#150b12"); ctx.strokeStyle = isHitstop ? "#fff" : (enraged ? "#ff2d55" : "#ff6b3d"); ctx.lineWidth = 2;
                ctx.fillRect(-24, -24, 48, 48); ctx.strokeRect(-24, -24, 48, 48);
                ctx.strokeStyle = isHitstop ? "#fff" : "#f0f4fa"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-16, -24); ctx.lineTo(-24, -38); ctx.moveTo(16, -24); ctx.lineTo(24, -38); ctx.stroke();
                const ea = Math.atan2((tp ? tp.y : cy - 24) - (cy - 24), (tp ? tp.x : cx) - cx);
                ctx.fillStyle = enraged ? "#ff2d55" : "#ffe64d"; ctx.beginPath(); ctx.arc(Math.cos(ea) * 4, Math.sin(ea) * 4, enraged ? 10 : 8, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(Math.cos(ea) * 5, Math.sin(ea) * 5, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
            }
        }

        // ================== MALEVOLENT SHRINE (Now H Ultimate!) ==================
        class MalevolentShrine {
            constructor(owner) {
                this.owner = owner; this.isActive = false; this.timer = 0; this.duration = 280;
                this.maxRadius = 350; this.currentRadius = 0; this.cooldown = 0; this.maxCooldown = 860;
                this.origin = { x: 0, y: 0 }; this.groundY = 0; this.rot = 0;
            }
            activate(ctxObj) {
                if (this.cooldown > 0 || this.isActive) return;
                this.isActive = true; this.timer = this.duration; this.cooldown = this.maxCooldown; this.currentRadius = 18;
                const ox = this.owner.x + 12, oy = this.owner.y + 24;
                this.origin = { x: ox, y: oy - 12 };
                const ground = ctxObj ? Utils.findGroundBelow(ox, oy - 6, 360, ctxObj.level.platforms) : null;
                this.groundY = ground !== null ? ground : oy;
                if (ctxObj) {
                    ctxObj.game.sound.playShrineCast();
                    ctxObj.game.triggerImpact(10, ox, oy - 20, -Math.PI / 4, "shrine");
                    ctxObj.camera.shake(16); ctxObj.camera.punchZoom(0.06);
                    ctxObj.particles.emitShockwave(this.origin.x, this.origin.y, this.maxRadius, "#ff2d55", 0.045);
                }
            }
            update(ctxObj, ts) {
                const rankBonus = 1 + ctxObj.game.styleSystem.rankIndex * 0.25;
                if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - rankBonus);
                if (!this.isActive) return;
                this.timer -= Math.max(0.5, ts); this.rot += 0.012 * ts;
                this.currentRadius = (this.duration - this.timer < 18) ? Utils.lerp(this.currentRadius, this.maxRadius, 0.24) : this.maxRadius;
                if (this.timer <= 0) { this.isActive = false; return; }
                if (Math.floor(this.timer) % 4 === 0) {
                    const a = Math.random() * Math.PI * 2, rr = Math.random() * this.currentRadius * 0.85;
                    ctxObj.particles.emitSlash(this.origin.x + Math.cos(a) * rr, this.origin.y + Math.sin(a) * rr, Math.random() > 0.35 ? "#fff" : "#ff2d55", Utils.rand(35, 88));
                    for (const e of ctxObj.game.enemies) {
                        if (e.isDead || e.spawnDelay > 0) continue;
                        const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
                        if (Utils.dist(this.origin.x, this.origin.y, ex, ey) < this.currentRadius) {
                            e.takeDamage(3.4, { x: this.origin.x, y: this.origin.y, isSpin: true, weapon: "shrine" });
                            ctxObj.particles.emitSlash(ex + Utils.rand(-14, 14), ey + Utils.rand(-14, 14), "#fff", Utils.rand(38, 76));
                            ctxObj.game.sound.playShrineSlash();
                        }
                    }
                }
            }
            draw(ctx, isHitstop = false) {
                if (!this.isActive) return;
                const fade = this.timer < 30 ? this.timer / 30 : 1.0, cx = this.origin.x, cy = this.origin.y, by = this.groundY;
                ctx.save(); ctx.globalAlpha = fade;
                if (!isHitstop) {
                    const g = ctx.createRadialGradient(cx, cy, 12, cx, cy, this.currentRadius);
                    g.addColorStop(0, "rgba(255,25,60,0.24)"); g.addColorStop(0.65, "rgba(120,10,30,0.14)"); g.addColorStop(1, "rgba(255,45,85,0)");
                    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, this.currentRadius, 0, Math.PI * 2); ctx.fill();
                }
                ctx.save(); ctx.translate(cx, cy); ctx.rotate(this.rot);
                ctx.strokeStyle = isHitstop ? "#fff" : "rgba(255,45,85,0.65)"; ctx.lineWidth = 1.6; ctx.setLineDash([18, 12]);
                ctx.beginPath(); ctx.arc(0, 0, this.currentRadius, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
                ctx.save(); ctx.translate(cx, by);
                ctx.fillStyle = "#0b070c"; ctx.fillRect(-92, -16, 184, 16); ctx.fillStyle = "#190c14"; ctx.fillRect(-74, -26, 148, 10);
                ctx.fillStyle = isHitstop ? "#fff" : "#ff2d55"; ctx.fillRect(-70, -27, 140, 2);
                ctx.fillStyle = "#12080e"; ctx.fillRect(-52, -124, 104, 98);
                ctx.fillStyle = "#2b0d19"; ctx.fillRect(-58, -126, 12, 100); ctx.fillRect(46, -126, 12, 100);
                ctx.fillStyle = "#020103"; ctx.fillRect(-26, -108, 52, 82);
                ctx.fillStyle = isHitstop ? "#fff" : "#ff2d55"; ctx.beginPath(); ctx.ellipse(0, -68, 5 + Math.sin(this.rot * 8) * 1.5, 22, 0, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.ellipse(0, -68, 1.8, 14, 0, 0, Math.PI * 2); ctx.fill();
                const roof = (y, w, h) => {
                    ctx.fillStyle = "#16080f"; ctx.beginPath(); ctx.moveTo(-w, y); ctx.quadraticCurveTo(0, y - h, w, y);
                    ctx.lineTo(w * 0.78, y - h * 0.42); ctx.quadraticCurveTo(0, y - h * 1.25, -w * 0.78, y - h * 0.42); ctx.closePath(); ctx.fill();
                    ctx.strokeStyle = isHitstop ? "#fff" : "rgba(255,45,85,0.72)"; ctx.lineWidth = 1.6;
                    ctx.beginPath(); ctx.moveTo(-w, y); ctx.quadraticCurveTo(0, y - h, w, y); ctx.stroke();
                };
                roof(-122, 98, 28); roof(-146, 78, 24); roof(-168, 52, 22);
                ctx.fillStyle = "#3a0d1c"; ctx.fillRect(-3, -214, 6, 36);
                ctx.fillStyle = isHitstop ? "#fff" : "#ff2d55"; ctx.beginPath(); ctx.arc(0, -216, 5, 0, Math.PI * 2); ctx.fill();
                ctx.restore(); ctx.restore();
            }
        }

        // ================== BULLETS ==================
        class Bullet extends Entity {
            constructor(x, y, dx, dy, isPlayer, isPellet = false, knockback = 0) {
                super(x, y, 0, 0, isPlayer ? "#fff1a0" : "#ff4e78");
                this.prevX = x; this.prevY = y; this.dx = dx; this.dy = dy;
                this.isPlayer = isPlayer; this.isPellet = isPellet; this.bouncesLeft = isPellet ? 1 : 0;
                this.radius = isPlayer ? 3.2 : 5.5; this.knockback = knockback; this.isParried = false;
                this.damage = isPlayer ? 14 : 12; this.isMissile = false; this.isPlasma = false; this.isSniper = false;
                this.isElectric = false; this.isChargedShot = false; this.weaponTag = null;
                this.target = null; this.homing = null; this.life = 140; this.blastToken = null;
            }
            update(ts = 1.0) {
                this.prevX = this.x; this.prevY = this.y; this.life -= ts;
                const tgt = this.isMissile ? this.target : this.homing;
                if (tgt && !tgt.isDead) {
                    const ta = Math.atan2(tgt.y + tgt.height / 2 - this.y, tgt.x + tgt.width / 2 - this.x);
                    const ca = Math.atan2(this.dy, this.dx), na = ca + Utils.angleDiff(ca, ta) * (this.isMissile ? 0.055 : 0.14) * ts;
                    const spd = Math.hypot(this.dx, this.dy); this.dx = Math.cos(na) * spd; this.dy = Math.sin(na) * spd;
                }
                this.x += this.dx * ts; this.y += this.dy * ts;
            }
        }

        class BulletManager {
            constructor() { this.bullets = []; }
            add(b) { this.bullets.push(b); }
            update(ctxObj, ts = 1.0) {
                const plats = ctxObj.level.platforms;
                for (let i = this.bullets.length - 1; i >= 0; i--) {
                    const b = this.bullets[i]; b.update(ts);
                    if (b.isMissile && Math.random() > 0.35) ctxObj.particles.emitSmoke(b.x, b.y, "#788296", 1, 0.5);
                    if (b.life <= 0 || b.x < -10 || b.x > Config.WORLD.WIDTH + 10 || b.y < -10 || b.y > Config.WORLD.HEIGHT + 10) { this.bullets.splice(i, 1); continue; }
                    let hitPlat = null, hitRect = null;
                    for (const plat of plats) {
                        const hit = Utils.segmentRectHit(b.prevX, b.prevY, b.x, b.y, plat);
                        if (hit && (!hitPlat || hit.t < hitPlat.t)) { hitPlat = hit; hitRect = plat; }
                    }
                    if (hitPlat) {
                        if (b.isMissile) { ctxObj.particles.emitExplosion(hitPlat.x, hitPlat.y, "#ffae3d", 14, 1.1); ctxObj.particles.emitShockwave(hitPlat.x, hitPlat.y, 58, "#ff6b2b", 0.1); ctxObj.game.sound.playExplosion(0.85); this.bullets.splice(i, 1); continue; }
                        else if ((b.isPellet || b.isParried) && b.bouncesLeft > 0) {
                            const minD = Math.min(Math.abs(hitPlat.x - hitRect.x), Math.abs(hitPlat.x - (hitRect.x + hitRect.width)), Math.abs(hitPlat.y - hitRect.y), Math.abs(hitPlat.y - (hitRect.y + hitRect.height)));
                            if (minD === Math.abs(hitPlat.x - hitRect.x) || minD === Math.abs(hitPlat.x - (hitRect.x + hitRect.width))) b.dx = -b.dx; else b.dy = -b.dy;
                            b.x = hitPlat.x + Math.sign(b.dx) * 2; b.y = hitPlat.y + Math.sign(b.dy) * 2; b.bouncesLeft--;
                            ctxObj.particles.emitDirectionalSparks(hitPlat.x, hitPlat.y, Math.atan2(b.dy, b.dx), b.isParried ? "#ff2d55" : "#48e8f5", 4, 0.7, 5);
                        } else {
                            ctxObj.particles.emitDirectionalSparks(hitPlat.x, hitPlat.y, Math.atan2(-b.dy, -b.dx), "#c7d4e6", 3, 0.85, 4.5);
                            if (Math.random() > 0.45) ctxObj.particles.emitDecal(hitPlat.x, hitPlat.y, 2.6, "#030407");
                            this.bullets.splice(i, 1); continue;
                        }
                    }
                    if (b.isPlayer) {
                        let used = false;
                        for (let j = ctxObj.game.enemies.length - 1; j >= 0; j--) {
                            const e = ctxObj.game.enemies[j]; if (e.isDead || e.spawnDelay > 0) continue;
                            if (Utils.segmentRectHit(b.prevX, b.prevY, b.x, b.y, { x: e.x - b.radius, y: e.y - b.radius, width: e.width + b.radius * 2, height: e.height + b.radius * 2 })) {
                                const ang = Math.atan2(b.dy, b.dx);
                                e.takeDamage(b.damage, { x: b.prevX, y: b.prevY, angle: ang, isElectric: b.isElectric, isChargedShot: b.isChargedShot, weapon: b.weaponTag });
                                if (b.isParried) { ctxObj.game.styleSystem.addPoints(150, "REFLECT", ctxObj, b.x, b.y - 8, "parry"); ctxObj.particles.emitShockwave(b.x, b.y, 44, "#ff2d55", 0.12); }
                                else if (b.blastToken) { if (b.blastToken.styleAwarded < b.blastToken.maxStyle) { b.blastToken.styleAwarded += 18; ctxObj.game.styleSystem.addPoints(18, null, ctxObj, b.x, b.y, "shot"); } }
                                else ctxObj.game.styleSystem.addPoints(20, null, ctxObj, b.x, b.y, b.weaponTag);
                                ctxObj.game.triggerHitmarker(e.isDead || b.isParried);
                                if (b.knockback > 0) { const kbS = e.typeName === "boss" ? 0.15 : (e.typeName === "juggernaut" ? 0.45 : 1.0); e.dx += Math.cos(ang) * b.knockback * 0.4 * kbS; e.dy += (Math.sin(ang) * b.knockback * 0.35 - 1.2) * kbS; }
                                ctxObj.particles.emitDirectionalSparks(b.x, b.y, ang + Math.PI, b.isParried ? "#ff2d55" : e.color, 5, 0.85, 6);
                                used = true; break;
                            }
                        }
                        if (used) this.bullets.splice(i, 1);
                    } else {
                        const p = ctxObj.game.player;
                        if (!p.isDead && !p.isDashing) {
                            if (Utils.segmentRectHit(b.prevX, b.prevY, b.x, b.y, { x: p.x - b.radius * 0.65, y: p.y - b.radius * 0.65, width: p.width + b.radius * 1.3, height: p.height + b.radius * 1.3 })) {
                                p.takeDamage(b.damage || 14);
                                if (b.isMissile) { ctxObj.particles.emitExplosion(b.x, b.y, "#ffae3d", 18, 1.2); ctxObj.particles.emitShockwave(b.x, b.y, 68, "#ff6b2b", 0.09); ctxObj.game.sound.playExplosion(0.9); }
                                this.bullets.splice(i, 1);
                            }
                        }
                    }
                }
            }
            draw(rs, isHitstop = false) { for (const b of this.bullets) rs.drawBullet(b, isHitstop); }
        }

        // ================== LEVEL ==================
        class Level {
            constructor() {
                const w = Config.WORLD.WIDTH, h = Config.WORLD.HEIGHT;
                this.platforms = [
                    { x: -40, y: 0, width: 40, height: h }, { x: w, y: 0, width: 40, height: h },
                    { x: 0, y: -40, width: w, height: 40 }, { x: 0, y: h - 40, width: w, height: 80 },
                    { x: 0, y: 1000, width: 250, height: 20 }, { x: 250, y: 900, width: 20, height: 120 },
                    { x: 400, y: 950, width: 150, height: 20 }, { x: 700, y: 850, width: 150, height: 20 },
                    { x: 1000, y: 950, width: 150, height: 20 }, { x: 1700, y: 600, width: 20, height: 600 },
                    { x: 1850, y: 800, width: 100, height: 20 }, { x: 150, y: 750, width: 400, height: 20 },
                    { x: 800, y: 650, width: 400, height: 20 }, { x: 600, y: 500, width: 20, height: 250 },
                    { x: 1200, y: 500, width: 20, height: 250 }, { x: 200, y: 550, width: 150, height: 20 },
                    { x: 50, y: 400, width: 200, height: 20 }, { x: 650, y: 350, width: 200, height: 20 },
                    { x: 1050, y: 350, width: 200, height: 20 }, { x: 1500, y: 250, width: 400, height: 20 },
                    { x: 1400, y: 150, width: 20, height: 120 }
                ];
                this.steelPattern = null; this.lamps = []; this.buildMergedGeometry();
                for (const p of this.platforms) {
                    if (p.y <= 0 || p.x < 0 || p.x >= Config.WORLD.WIDTH) continue;
                    if (p.width >= 140 && p.height <= 24) {
                        const c = Math.max(1, Math.floor(p.width / 160));
                        for (let i = 0; i < c; i++) { const lx = p.x + ((i + 0.5) / c) * p.width; this.lamps.push({ x: lx, y: p.y + p.height, amber: (lx % 320) < 160 }); }
                    }
                }
            }
            ensurePattern(ctx) {
                if (this.steelPattern) return this.steelPattern;
                const off = document.createElement("canvas"); off.width = 40; off.height = 40;
                const o = off.getContext("2d");
                o.fillStyle = "#101622"; o.fillRect(0, 0, 40, 40);
                o.fillStyle = "rgba(255,255,255,0.018)"; for (let y = 0; y < 40; y += 4) o.fillRect(0, y, 40, 1);
                o.strokeStyle = "rgba(130,165,210,0.055)"; o.beginPath(); o.moveTo(0, 40); o.lineTo(40, 0); o.moveTo(-20, 20); o.lineTo(20, -20); o.moveTo(20, 60); o.lineTo(60, 20); o.stroke();
                o.strokeStyle = "rgba(0,0,0,0.35)"; o.strokeRect(0.5, 0.5, 39, 39);
                o.fillStyle = "rgba(160,195,235,0.08)"; o.fillRect(3, 3, 1.5, 1.5); o.fillRect(35.5, 3, 1.5, 1.5); o.fillRect(3, 35.5, 1.5, 1.5); o.fillRect(35.5, 35.5, 1.5, 1.5);
                this.steelPattern = ctx.createPattern(off, "repeat"); return this.steelPattern;
            }
            buildMergedGeometry() {
                const ps = this.platforms, xS = new Set(), yS = new Set();
                for (const p of ps) { xS.add(p.x); xS.add(p.x + p.width); yS.add(p.y); yS.add(p.y + p.height); }
                const xs = [...xS].sort((a, b) => a - b), ys = [...yS].sort((a, b) => a - b), grid = [];
                for (let ix = 0; ix < xs.length - 1; ix++) {
                    grid[ix] = []; const mx = (xs[ix] + xs[ix + 1]) / 2;
                    for (let iy = 0; iy < ys.length - 1; iy++) { const my = (ys[iy] + ys[iy + 1]) / 2; grid[ix][iy] = ps.some((p) => mx > p.x && mx < p.x + p.width && my > p.y && my < p.y + p.height); }
                }
                const solid = (ix, iy) => ix >= 0 && ix < xs.length - 1 && iy >= 0 && iy < ys.length - 1 && grid[ix][iy];
                const rT = [], rB = [], rL = [], rR = [];
                for (let iy = 0; iy < ys.length; iy++) for (let ix = 0; ix < xs.length - 1; ix++) { if (!solid(ix, iy - 1) && solid(ix, iy)) rT.push({ x1: xs[ix], x2: xs[ix + 1], y: ys[iy] }); else if (solid(ix, iy - 1) && !solid(ix, iy)) rB.push({ x1: xs[ix], x2: xs[ix + 1], y: ys[iy] }); }
                for (let ix = 0; ix < xs.length; ix++) for (let iy = 0; iy < ys.length - 1; iy++) { if (!solid(ix - 1, iy) && solid(ix, iy)) rL.push({ x: xs[ix], y1: ys[iy], y2: ys[iy + 1] }); else if (solid(ix - 1, iy) && !solid(ix, iy)) rR.push({ x: xs[ix], y1: ys[iy], y2: ys[iy + 1] }); }
                const mH = (es) => { es.sort((a, b) => a.y - b.y || a.x1 - b.x1); const o = []; for (const e of es) { const l = o[o.length - 1]; if (l && l.y === e.y && Math.abs(l.x2 - e.x1) < 0.01) l.x2 = e.x2; else o.push({ ...e }); } return o; };
                const mV = (es) => { es.sort((a, b) => a.x - b.x || a.y1 - b.y1); const o = []; for (const e of es) { const l = o[o.length - 1]; if (l && l.x === e.x && Math.abs(l.y2 - e.y1) < 0.01) l.y2 = e.y2; else o.push({ ...e }); } return o; };
                this.topEdges = mH(rT); this.bottomEdges = mH(rB); this.leftEdges = mV(rL); this.rightEdges = mV(rR);
                this.allOuterEdges = [...this.topEdges.map((e) => ({ x1: e.x1, y1: e.y, x2: e.x2, y2: e.y })), ...this.bottomEdges.map((e) => ({ x1: e.x1, y1: e.y, x2: e.x2, y2: e.y })), ...this.leftEdges.map((e) => ({ x1: e.x, y1: e.y1, x2: e.x, y2: e.y2 })), ...this.rightEdges.map((e) => ({ x1: e.x, y1: e.y1, x2: e.x, y2: e.y2 }))];
            }
        }

        // ================== BACKDROP ==================
        class CyberpunkBackdrop {
            constructor() {
                this.time = 0; this.grainPattern = null;
                this.farTowers = []; let fx = -200; while (fx < 2400) { const w = Utils.rand(55, 115), h = Utils.rand(180, 320); this.farTowers.push({ x: fx, w, h }); fx += w + Utils.rand(6, 22); }
                this.midTowers = []; let mx = -160;
                while (mx < 2400) {
                    const w = Utils.rand(36, 78), h = Utils.rand(110, 235), spireH = Math.random() > 0.45 ? Utils.rand(22, 54) : 0;
                    const wins = []; const rows = Math.floor(h / 14), cols = Math.floor((w - 10) / 10);
                    for (let r = 2; r < rows - 2; r++) { if (Math.random() < 0.35) continue; for (let c = 0; c < cols; c++) if (Math.random() < 0.24) wins.push({ rx: 5 + c * 10, ry: r * 14, col: Math.random() < 0.58 ? `rgba(255,198,122,${Utils.rand(0.1, 0.26).toFixed(2)})` : `rgba(110,210,235,${Utils.rand(0.08, 0.2).toFixed(2)})` }); }
                    this.midTowers.push({ x: mx, w, h, spireH, beaconColor: Math.random() > 0.35 ? "#ff4757" : "#ffb142", bo: Utils.rand(0, 6.28), wins });
                    mx += w + Utils.rand(10, 34);
                }
                this.flyers = [{ x: 180, y: 74, s: 0.9, d: 1, c: "rgba(72,232,245,0.45)" }, { x: 640, y: 112, s: 0.65, d: -1, c: "rgba(255,95,115,0.38)" }, { x: 420, y: 52, s: 1.15, d: 1, c: "rgba(255,200,120,0.36)" }];
                this.rain = Array.from({ length: 68 }, () => ({ x: Math.random() * 860 - 30, y: Math.random() * 480, len: Utils.rand(12, 24), speed: Utils.rand(9.5, 15.5), alpha: Utils.rand(0.11, 0.24) }));
            }
            _ensureGrain(ctx) {
                if (this.grainPattern) return this.grainPattern;
                const off = document.createElement("canvas"); off.width = 96; off.height = 96;
                const o = off.getContext("2d"), img = o.createImageData(96, 96);
                for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() > 0.5 ? 255 : 0; img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = Math.random() * 9; }
                o.putImageData(img, 0, 0); this.grainPattern = ctx.createPattern(off, "repeat"); return this.grainPattern;
            }
            update(inHitstop, ts) {
                if (inHitstop) return; this.time += ts;
                for (const f of this.flyers) { f.x += f.s * f.d * ts; if (f.d > 0 && f.x > 2100) f.x = -120; else if (f.d < 0 && f.x < -120) f.x = 2100; }
                for (const r of this.rain) { r.y += r.speed * ts; r.x -= r.speed * 0.2 * ts; if (r.y > 470) { r.y = -25; r.x = Math.random() * 920 - 40; } if (r.x < -50) r.x += 920; }
            }
            draw(ctx, cam, w, h, isHitstop, mode, shrineActive, impactData) {
                ctx.save(); ctx.shadowBlur = 0;
                const sky = ctx.createLinearGradient(0, 0, 0, h);
                if (isHitstop) {
                    const crim = mode === "shrine" || mode === "boss" || (mode === "katana" && impactData && impactData.frame <= 2);
                    const gold = mode === "fist" || mode === "parry";
                    const cyan = mode === "rail";
                    if (gold) { sky.addColorStop(0, "#fff8d6"); sky.addColorStop(1, "#e8d27d"); }
                    else if (cyan) { sky.addColorStop(0, "#e6fdff"); sky.addColorStop(1, "#99d9e6"); }
                    else if (crim) { sky.addColorStop(0, "#ffe4ea"); sky.addColorStop(1, "#e6a6b5"); }
                    else { sky.addColorStop(0, "#f2f6fa"); sky.addColorStop(1, "#b8c4d0"); }
                } else if (shrineActive) { sky.addColorStop(0, "#0b0409"); sky.addColorStop(1, "#2c0b16"); }
                else { sky.addColorStop(0, "#060912"); sky.addColorStop(0.5, "#0f1728"); sky.addColorStop(1, "#251d2d"); }
                ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);

                const mx = 605 - cam.renderX * 0.015, my = 92 - cam.renderY * 0.012;
                if (isHitstop) { ctx.fillStyle = "#0a0c12"; ctx.beginPath(); ctx.arc(mx, my, 30, 0, Math.PI * 2); ctx.fill(); }
                else {
                    const mg = ctx.createRadialGradient(mx, my, 8, mx, my, 110);
                    mg.addColorStop(0, shrineActive ? "rgba(255,65,95,0.24)" : "rgba(195,222,248,0.16)"); mg.addColorStop(1, "rgba(0,0,0,0)");
                    ctx.fillStyle = mg; ctx.fillRect(mx - 110, my - 110, 220, 220);
                    ctx.fillStyle = shrineActive ? "rgba(255,190,200,0.18)" : "rgba(218,232,248,0.16)"; ctx.beginPath(); ctx.arc(mx, my, 26, 0, Math.PI * 2); ctx.fill();
                }
                const farOx = -cam.renderX * 0.04, farY = h + 18 - cam.renderY * 0.025;
                ctx.fillStyle = isHitstop ? "rgba(35,42,54,0.24)" : (shrineActive ? "#16070d" : "#0b111e");
                for (const t of this.farTowers) { const sx = t.x + farOx; if (sx + t.w >= -10 && sx <= w + 10) ctx.fillRect(sx, farY - t.h, t.w, t.h + 40); }
                if (!isHitstop) for (const f of this.flyers) {
                    const fx = f.x - cam.renderX * 0.035, fy = f.y - cam.renderY * 0.018;
                    if (fx >= -40 && fx <= w + 40) { ctx.strokeStyle = f.c; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(fx - f.d * 18, fy); ctx.lineTo(fx, fy); ctx.stroke(); ctx.fillStyle = "#fff"; ctx.fillRect(fx - 1, fy - 0.5, 2, 1.2); }
                }
                const midOx = -cam.renderX * 0.09, midY = h + 28 - cam.renderY * 0.05;
                for (const t of this.midTowers) {
                    const sx = t.x + midOx; if (sx + t.w < -20 || sx > w + 20) continue;
                    ctx.fillStyle = isHitstop ? "#232934" : (shrineActive ? "#0f0509" : "#080c16"); ctx.fillRect(sx, midY - t.h, t.w, t.h + 50);
                    if (!isHitstop) { ctx.fillStyle = shrineActive ? "rgba(255,45,85,0.14)" : "rgba(130,175,225,0.10)"; ctx.fillRect(sx, midY - t.h, t.w, 1.5); for (const wn of t.wins) { ctx.fillStyle = wn.col; ctx.fillRect(sx + wn.rx, midY - t.h + wn.ry, 4, 2); } }
                    if (t.spireH > 0) {
                        const px = sx + t.w * 0.5, py = midY - t.h - t.spireH;
                        ctx.strokeStyle = isHitstop ? "#384150" : "#151d2f"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(px, midY - t.h); ctx.lineTo(px, py); ctx.stroke();
                        if (!isHitstop) { const p = (Math.sin(this.time * 0.055 + t.bo) + 1) * 0.5; if (p > 0.52) { ctx.fillStyle = t.beaconColor; ctx.globalAlpha = (p - 0.5) * 1.3; ctx.beginPath(); ctx.arc(px, py, 1.6, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; } }
                    }
                }
                if (!isHitstop) {
                    const haze = ctx.createLinearGradient(0, h * 0.45, 0, h); haze.addColorStop(0, "rgba(10,15,28,0)"); haze.addColorStop(1, shrineActive ? "rgba(24,5,11,0.65)" : "rgba(14,17,28,0.6)");
                    ctx.fillStyle = haze; ctx.fillRect(0, h * 0.45, w, h * 0.55);
                    ctx.strokeStyle = shrineActive ? "rgba(255,120,140,0.16)" : "rgba(180,212,240,0.16)"; ctx.lineWidth = 1;
                    for (const r of this.rain) { ctx.globalAlpha = r.alpha; ctx.beginPath(); ctx.moveTo(r.x, r.y); ctx.lineTo(r.x - r.len * 0.2, r.y + r.len); ctx.stroke(); }
                    ctx.globalAlpha = 1;
                }
                ctx.restore();
            }
            drawPostOverlay(ctx, w, h, isHitstop, hurtFlash, flashAlpha, flashColor, overdrive, chronoActive, bladeUltActive, impactData) {
                ctx.save(); ctx.shadowBlur = 0;
                if (!isHitstop) {
                    const pat = this._ensureGrain(ctx); if (pat) { ctx.fillStyle = pat; ctx.fillRect(0, 0, w, h); }
                    const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.26, w / 2, h / 2, w * 0.68);
                    vig.addColorStop(0, "rgba(0,0,0,0)"); vig.addColorStop(1, chronoActive ? "rgba(6, 22, 42, 0.58)" : "rgba(2, 4, 9, 0.52)");
                    ctx.fillStyle = vig; ctx.fillRect(0, 0, w, h);
                }
                if (chronoActive && !isHitstop) { ctx.fillStyle = "rgba(65, 190, 245, 0.08)"; ctx.fillRect(0, 0, w, h); }
                if ((overdrive || bladeUltActive) && !isHitstop) {
                    const og = ctx.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w * 0.64);
                    og.addColorStop(0, "rgba(255,230,77,0)"); og.addColorStop(1, bladeUltActive ? "rgba(255,230,77,0.12)" : "rgba(255,210,40,0.16)"); ctx.fillStyle = og; ctx.fillRect(0, 0, w, h);
                }
                if (hurtFlash > 0.01) { const hg = ctx.createRadialGradient(w / 2, h / 2, w * 0.22, w / 2, h / 2, w * 0.62); hg.addColorStop(0, "rgba(255,25,60,0)"); hg.addColorStop(1, `rgba(255,25,60,${hurtFlash.toFixed(3)})`); ctx.fillStyle = hg; ctx.fillRect(0, 0, w, h); }
                if (flashAlpha > 0.01 && !isHitstop) { ctx.fillStyle = flashColor; ctx.globalAlpha = flashAlpha; ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1; }
                if (isHitstop && impactData) {
                    const sx = impactData.screenX, sy = impactData.screenY;
                    ctx.strokeStyle = "#0a0c12"; ctx.globalAlpha = 0.24; ctx.lineWidth = 1.4;
                    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2 + impactData.frame * 0.12; ctx.beginPath(); ctx.moveTo(sx + Math.cos(a) * 75, sy + Math.sin(a) * 75); ctx.lineTo(sx + Math.cos(a) * 900, sy + Math.sin(a) * 900); ctx.stroke(); }
                    ctx.globalAlpha = 1;
                    if (impactData.frame > 2) {
                        ctx.save(); ctx.translate(sx, sy); ctx.rotate(impactData.angle);
                        const ws = Math.min(30, impactData.frame * 2.4);
                        ctx.fillStyle = impactData.mode === "parry" ? "#ff2d55" : (impactData.mode === "fist" ? "#ffe64d" : (impactData.mode === "rail" ? "#48e8f5" : "#000"));
                        ctx.fillRect(-900, -ws * 0.5, 1800, ws);
                        ctx.fillStyle = "#fff"; ctx.fillRect(-900, -ws * 0.2, 1800, ws * 0.4); ctx.restore();
                    }
                }
                ctx.restore();
            }
        }

        // ================== RENDER SYSTEM ==================
        class RenderSystem {
            constructor(ctx, camera) { this.ctx = ctx; this.camera = camera; }
            begin(vw, vh) {
                const ctx = this.ctx; ctx.save();
                ctx.translate(vw / 2, vh / 2);
                if (this.camera.shakeRot !== 0) ctx.rotate(this.camera.shakeRot);
                if (Math.abs(this.camera.zoom - 1.0) > 0.0005) ctx.scale(this.camera.zoom, this.camera.zoom);
                ctx.translate(-vw / 2 - this.camera.renderX, -vh / 2 - this.camera.renderY);
            }
            end() { this.ctx.restore(); }
            drawLevel(level, hitstop = false) {
                const ctx = this.ctx; ctx.save(); ctx.shadowBlur = 0;
                ctx.beginPath(); for (const p of level.platforms) ctx.rect(p.x, p.y, p.width, p.height);
                ctx.fillStyle = hitstop ? "#08090d" : (level.ensurePattern(ctx) || Config.COLORS.STEEL); ctx.fill();
                if (hitstop) {
                    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.6; ctx.beginPath();
                    for (const e of level.allOuterEdges) { ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); } ctx.stroke(); ctx.restore(); return;
                }
                ctx.strokeStyle = "#242e44"; ctx.lineWidth = 1.5; ctx.beginPath(); for (const e of level.bottomEdges) { ctx.moveTo(e.x1, e.y); ctx.lineTo(e.x2, e.y); } ctx.stroke();
                ctx.strokeStyle = "rgba(110,175,220,0.36)"; ctx.lineWidth = 1.8; ctx.beginPath();
                for (const e of level.leftEdges) { ctx.moveTo(e.x, e.y1); ctx.lineTo(e.x, e.y2); } for (const e of level.rightEdges) { ctx.moveTo(e.x, e.y1); ctx.lineTo(e.x, e.y2); } ctx.stroke();
                ctx.beginPath(); for (const e of level.topEdges) { if (e.y <= 0 || e.y > Config.WORLD.HEIGHT) continue; ctx.moveTo(e.x1, e.y); ctx.lineTo(e.x2, e.y); }
                ctx.strokeStyle = "rgba(72,232,245,0.16)"; ctx.lineWidth = 8; ctx.stroke();
                ctx.strokeStyle = "rgba(72,232,245,0.72)"; ctx.lineWidth = 2.6; ctx.stroke();
                ctx.strokeStyle = "rgba(220,252,255,0.9)"; ctx.lineWidth = 1; ctx.stroke();
                for (const lamp of level.lamps) {
                    ctx.fillStyle = lamp.amber ? "#ffb142" : "#48e8f5"; ctx.fillRect(lamp.x - 6, lamp.y - 1.5, 12, 2.5);
                    const lg = ctx.createLinearGradient(0, lamp.y, 0, lamp.y + 58); lg.addColorStop(0, lamp.amber ? "rgba(255,177,66,0.14)" : "rgba(72,232,245,0.13)"); lg.addColorStop(1, "rgba(0,0,0,0)");
                    ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(lamp.x - 6, lamp.y); ctx.lineTo(lamp.x + 6, lamp.y); ctx.lineTo(lamp.x + 32, lamp.y + 58); ctx.lineTo(lamp.x - 32, lamp.y + 58); ctx.closePath(); ctx.fill();
                }
                ctx.restore();
            }
            drawGroundShadow(entity, plats) {
                const ctx = this.ctx, cx = entity.x + entity.width / 2, fy = entity.y + entity.height;
                const gy = Utils.findGroundBelow(cx, fy - 2, 120, plats); if (gy === null) return;
                const t = 1 - Math.max(0, gy - fy) / 120;
                ctx.save(); ctx.globalAlpha = t * 0.45; ctx.fillStyle = "#000";
                ctx.beginPath(); ctx.ellipse(cx, gy + 1, entity.width * 0.56 * (0.45 + t * 0.55), 3.2 * t + 1, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
            }
            drawSpawnTelegraph(entity) {
                const ctx = this.ctx, cx = entity.x + entity.width / 2, cy = entity.y + entity.height / 2;
                const prog = 1 - entity.spawnDelay / entity.spawnMax, topY = cy - 280, botY = cy + entity.height * 0.5;
                ctx.save();
                const colW = Math.max(2, entity.width * (1.05 - prog * 0.65));
                const bg = ctx.createLinearGradient(0, topY, 0, botY); bg.addColorStop(0, "rgba(255,255,255,0)"); bg.addColorStop(0.55, entity.color); bg.addColorStop(1, entity.color);
                ctx.globalAlpha = 0.18 + prog * 0.36; ctx.fillStyle = bg; ctx.fillRect(cx - colW / 2, topY, colW, botY - topY);
                ctx.globalAlpha = 0.35 + prog * 0.5; ctx.fillStyle = "#fff"; ctx.fillRect(cx - 0.8, topY + 60, 1.6, botY - topY - 60);
                ctx.strokeStyle = entity.color; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(cx, cy, (entity.width + 14) * (1 - prog * 0.45), 0, Math.PI * 2); ctx.stroke();
                ctx.restore();
            }
            drawEntity(entity, tp, plats, hitstop = false) {
                if (entity.spawnDelay > 0) { if (!hitstop) this.drawSpawnTelegraph(entity); return; }
                const ctx = this.ctx; if (!hitstop) this.drawGroundShadow(entity, plats);
                ctx.save();
                if (typeof entity.drawCustom === "function") {
                    entity.drawCustom(ctx, this, tp, hitstop);
                    if (!hitstop) this._drawStatusRings(entity);
                    if (entity.telegraphTimer > 0 && !hitstop) this._drawTelegraph(entity);
                    ctx.restore(); return;
                }
                if (entity instanceof Player && !entity.isDead) this._drawScarf(entity, hitstop);
                const cx = entity.x + entity.width / 2, by = entity.y + entity.height;
                ctx.translate(cx, by); ctx.rotate(entity.tilt || 0); ctx.scale(entity.scaleX, entity.scaleY); ctx.translate(-cx, -by);
                if (entity instanceof Player && entity.hurtIframeTimer > 0 && !hitstop && Math.floor(entity.hurtIframeTimer / 2) % 2 === 0) ctx.globalAlpha = 0.6;
                if (hitstop) {
                    ctx.fillStyle = "#08090d"; ctx.fillRect(entity.x, entity.y, entity.width, entity.height);
                    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.strokeRect(entity.x, entity.y, entity.width, entity.height);
                    this._drawCornerLines(entity);
                } else {
                    const over = entity instanceof Player && (entity.overdriveTimer > 0 || entity.bladeUlt.isActive);
                    ctx.fillStyle = over ? "rgba(255,230,77,0.28)" : (entity instanceof Player ? "rgba(255,230,77,0.14)" : "rgba(255,45,85,0.16)");
                    ctx.fillRect(entity.x - 3, entity.y - 3, entity.width + 6, entity.height + 6);
                    ctx.fillStyle = entity.hitFlashTimer > 0 ? "#fff" : (entity.isDashing ? "#e8fdff" : entity.color);
                    ctx.fillRect(entity.x, entity.y, entity.width, entity.height);
                    if (entity.hitFlashTimer <= 0 && !entity.isDashing) {
                        ctx.fillStyle = "rgba(255,255,255,0.34)"; ctx.fillRect(entity.x, entity.y, entity.width, 3);
                        ctx.fillStyle = "rgba(0,0,0,0.18)"; ctx.fillRect(entity.x, entity.y + entity.height - 3, entity.width, 3);
                    }
                    ctx.strokeStyle = over ? "#fff" : "rgba(0,0,0,0.55)"; ctx.lineWidth = 1.2; ctx.strokeRect(entity.x + 0.5, entity.y + 0.5, entity.width - 1, entity.height - 1);
                }
                if (entity.hasEyes) this._drawEyes(entity, tp ? tp.x : cx, tp ? tp.y : entity.y + 8, hitstop ? "#fff" : (entity.eyeColor || "#000"));
                ctx.restore();

                ctx.save();
                if (!hitstop) this._drawStatusRings(entity);
                if (entity instanceof Player && !entity.hasCooldownDash && !hitstop) {
                    const prog = Utils.clamp(1 - entity.cooldownDashTimer / entity.cooldownDashMax, 0, 1);
                    ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fillRect(entity.x, entity.y + entity.height + 5, entity.width, 2.5);
                    ctx.fillStyle = "#48e8f5"; ctx.fillRect(entity.x, entity.y + entity.height + 5, entity.width * prog, 2.5);
                }
                if (entity.showHealthBar && !hitstop) this._drawHealthBar(entity);
                if (entity.currentWeapon && !entity.isDead) entity.currentWeapon.draw(ctx, entity, tp, hitstop);
                if (entity instanceof Player && !entity.isDead) entity.fist.draw(ctx, hitstop);
                if (entity.telegraphTimer > 0 && !hitstop) this._drawTelegraph(entity);
                ctx.restore();
            }
            _drawStatusRings(e) {
                const ctx = this.ctx, cx = e.x + e.width / 2, cy = e.y + e.height / 2;
                if (e.voltMarkTimer > 0) {
                    ctx.save(); ctx.translate(cx, cy); ctx.rotate(Date.now() * 0.008);
                    const r = Math.max(e.width, e.height) * 0.72 + 5;
                    ctx.strokeStyle = "#48e8f5"; ctx.lineWidth = 1.8; ctx.strokeRect(-r / 1.4, -r / 1.4, r * 1.4, r * 1.4); ctx.restore();
                }
                if (e.staggerTimer > 0) {
                    ctx.save(); ctx.fillStyle = Math.floor(Date.now() / 80) % 2 === 0 ? "#ffe64d" : "#fff";
                    ctx.translate(cx, e.y - 16); ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(-5, 0); ctx.lineTo(5, 0); ctx.closePath(); ctx.fill(); ctx.restore();
                }
            }
            _drawScarf(p, hitstop) {
                const ctx = this.ctx, ns = p.scarf; if (!ns || ns.length < 2) return;
                ctx.save(); ctx.strokeStyle = hitstop ? "#08090d" : (p.isDashing ? "#48e8f5" : (p.bladeUlt.isActive ? "#ffe64d" : "#ff3864"));
                ctx.lineCap = "round"; ctx.lineJoin = "round";
                for (let i = 0; i < ns.length - 1; i++) { ctx.lineWidth = Math.max(1.5, 6.2 * (1 - i / ns.length)); ctx.beginPath(); ctx.moveTo(ns[i].x, ns[i].y); ctx.lineTo(ns[i + 1].x, ns[i + 1].y); ctx.stroke(); }
                ctx.restore();
            }
            _drawCornerLines(e) {
                const ctx = this.ctx, x = e.x, y = e.y, w = e.width, h = e.height, ext = 9;
                ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.4; ctx.beginPath();
                ctx.moveTo(x - ext, y); ctx.lineTo(x + ext, y); ctx.moveTo(x, y - ext); ctx.lineTo(x, y + ext);
                ctx.moveTo(x + w - ext, y); ctx.lineTo(x + w + ext, y); ctx.moveTo(x + w, y - ext); ctx.lineTo(x + w, y + ext);
                ctx.moveTo(x - ext, y + h); ctx.lineTo(x + ext, y + h); ctx.moveTo(x, y + h - ext); ctx.lineTo(x, y + h + ext);
                ctx.moveTo(x + w - ext, y + h); ctx.lineTo(x + w + ext, y + h); ctx.moveTo(x + w, y + h - ext); ctx.lineTo(x + w, y + h + ext);
                ctx.stroke();
            }
            _drawTelegraph(e) {
                const ctx = this.ctx, cx = e.x + e.width / 2, cy = e.y + e.height / 2;
                ctx.save(); ctx.strokeStyle = "rgba(255,45,85,0.85)"; ctx.lineWidth = 1.8;
                ctx.beginPath(); ctx.arc(cx, cy, Math.max(e.width, e.height) * 0.72 + 6 + Math.sin(Date.now() * 0.035) * 3, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
            }
            _drawEyes(e, tx, ty, color) {
                const ctx = this.ctx, cx = e.x + e.width / 2, cy = e.y + e.height * 0.36;
                const d = Math.hypot(tx - cx, ty - cy) || 1, mx = ((tx - cx) / d) * 3.2, my = ((ty - cy) / d) * 2.4;
                let ew = 4, eh = 4.6;
                if (e instanceof Player) { if (e.blinkTimer < 0) eh = 1.2; else if (e.isDashing || e.overdriveTimer > 0 || e.bladeUlt.isActive) { ew = 5.2; eh = 2.8; } }
                ctx.fillStyle = color; ctx.fillRect(cx - 5.5 + mx - ew / 2, cy + my - eh / 2, ew, eh); ctx.fillRect(cx + 5.5 + mx - ew / 2, cy + my - eh / 2, ew, eh);
            }
            _drawHealthBar(e) {
                if (e.isDead || (e.health >= e.maxHealth && e.shield <= 0)) return;
                const ctx = this.ctx, hp = Utils.clamp(e.health / e.maxHealth, 0, 1);
                const dr = Utils.clamp((e.displayHealth !== undefined ? e.displayHealth : e.health) / e.maxHealth, hp, 1);
                const w = Math.max(22, e.width), bx = e.x + (e.width - w) / 2, by = e.y - 8;
                ctx.fillStyle = "rgba(5,7,12,0.8)"; ctx.fillRect(bx - 1, by - 1, w + 2, 5);
                ctx.fillStyle = "#fff"; ctx.fillRect(bx, by, w * dr, 3);
                ctx.fillStyle = e.color || "#ff2d55"; ctx.fillRect(bx, by, w * hp, 3);
                if (e.shield > 0 && e.maxShield > 0) { ctx.fillStyle = "#48e8f5"; ctx.fillRect(bx, by - 3, w * Utils.clamp(e.shield / e.maxShield, 0, 1), 2); }
            }
            drawBullet(b, hitstop = false) {
                const ctx = this.ctx; ctx.save(); const ang = Math.atan2(b.dy, b.dx), spd = Math.hypot(b.dx, b.dy);
                if (b.isParried) {
                    ctx.translate(b.x, b.y); ctx.rotate(ang); ctx.fillStyle = "rgba(255,45,85,0.35)"; ctx.fillRect(-22, -6, 28, 12);
                    ctx.fillStyle = "#ff2d55"; ctx.fillRect(-16, -3.5, 22, 7); ctx.fillStyle = "#fff"; ctx.fillRect(-10, -1.6, 14, 3.2);
                } else if (b.isMissile) {
                    ctx.translate(b.x, b.y); ctx.rotate(ang); ctx.fillStyle = "#ff6b2b"; ctx.beginPath(); ctx.moveTo(-7, -3); ctx.lineTo(-15 - Math.random() * 5, 0); ctx.lineTo(-7, 3); ctx.closePath(); ctx.fill();
                    ctx.fillStyle = "#2b303d"; ctx.fillRect(-7, -3, 14, 6); ctx.fillStyle = "#ffae3d"; ctx.fillRect(4, -2.5, 5, 5);
                } else if (b.isSniper) {
                    ctx.translate(b.x, b.y); ctx.rotate(ang); ctx.fillStyle = "#ff3be8"; ctx.fillRect(-26, -3, 38, 6); ctx.fillStyle = "#fff"; ctx.fillRect(-18, -1.4, 28, 2.8);
                } else if (b.isPlasma) {
                    ctx.fillStyle = "rgba(10,18,28,0.85)"; ctx.beginPath(); ctx.arc(b.x, b.y, b.radius + 2.2, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = "#48e8f5"; ctx.beginPath(); ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(b.x, b.y, b.radius * 0.48, 0, Math.PI * 2); ctx.fill();
                } else if (b.isPlayer) {
                    const tail = Math.min(30, Math.max(11, spd * 1.35));
                    ctx.translate(b.x, b.y); ctx.rotate(ang);
                    ctx.fillStyle = hitstop ? "#08090d" : (b.color || "#ffe64d"); ctx.globalAlpha = 0.55; ctx.fillRect(-tail, -b.radius * 0.85, tail + 2, b.radius * 1.7);
                    ctx.globalAlpha = 1; ctx.fillStyle = "#fff"; ctx.fillRect(-tail * 0.55, -b.radius * 0.42, tail * 0.65, b.radius * 0.84);
                } else {
                    ctx.fillStyle = "rgba(10,4,8,0.85)"; ctx.beginPath(); ctx.arc(b.x, b.y, b.radius + 2.2, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = b.color || "#ff2d55"; ctx.beginPath(); ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = "#fff1f4"; ctx.beginPath(); ctx.arc(b.x, b.y, b.radius * 0.46, 0, Math.PI * 2); ctx.fill();
                }
                ctx.restore();
            }
            drawOffscreenIndicators(enemies, vw, vh) {
                const ctx = this.ctx, cx = this.camera.renderX, cy = this.camera.renderY, pad = 22;
                const alive = enemies.filter((e) => !e.isDead && e.spawnDelay <= 0);
                for (const e of alive) {
                    const sx = e.x + e.width / 2 - cx, sy = e.y + e.height / 2 - cy;
                    if (sx >= 8 && sx <= vw - 8 && sy >= 8 && sy <= vh - 8) continue;
                    const a = Math.atan2(sy - vh / 2, sx - vw / 2);
                    ctx.save(); ctx.translate(Utils.clamp(sx, pad, vw - pad), Utils.clamp(sy, pad, vh - pad)); ctx.rotate(a);
                    ctx.fillStyle = e.color || "#ff4e78"; ctx.globalAlpha = alive.length <= 2 || e.typeName === "boss" ? 0.95 : 0.62;
                    ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-4, -4.5); ctx.lineTo(-2, 0); ctx.lineTo(-4, 4.5); ctx.closePath(); ctx.fill(); ctx.restore();
                }
            }
            drawCursor(mouse, player, bloom, hmTimer, hmHeavy) {
                const ctx = this.ctx, w = player ? player.currentWeapon : null;
                ctx.save(); ctx.shadowBlur = 0; ctx.translate(mouse.x, mouse.y);
                if (hmTimer > 0) {
                    const a = hmTimer / (hmHeavy ? 11 : 7), g = hmHeavy ? 5 : 4, l = hmHeavy ? 11 : 7;
                    ctx.strokeStyle = hmHeavy ? "#ffe64d" : "#fff"; ctx.lineWidth = hmHeavy ? 2.2 : 1.6; ctx.globalAlpha = Math.min(1, a * 1.4);
                    ctx.beginPath(); ctx.moveTo(-g, -g); ctx.lineTo(-g - l, -g - l); ctx.moveTo(g, -g); ctx.lineTo(g + l, -g - l);
                    ctx.moveTo(-g, g); ctx.lineTo(-g - l, g + l); ctx.moveTo(g, g); ctx.lineTo(g + l, g + l); ctx.stroke(); ctx.globalAlpha = 1;
                }
                if (w instanceof VoltKatana) {
                    const primed = w.comboStep === 2 && w.comboTimer > 0, r = primed ? 9.5 : 7;
                    ctx.rotate(Math.PI / 4); ctx.strokeStyle = primed ? "#ffe64d" : "#48e8f5"; ctx.lineWidth = primed ? 2 : 1.5; ctx.strokeRect(-r / 2, -r / 2, r, r);
                    ctx.fillStyle = "#fff"; ctx.fillRect(-1, -1, 2, 2);
                } else if (w instanceof Shotgun) {
                    const r = w.isCharging ? Utils.lerp(18, 7, w.charge) : (12 + bloom * 0.5);
                    ctx.strokeStyle = w.isCharging ? "#ffe64d" : "#ffae3d"; ctx.lineWidth = 1.9;
                    ctx.beginPath(); ctx.arc(0, 0, r, -0.65, 0.65); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, r, Math.PI - 0.65, Math.PI + 0.65); ctx.stroke();
                    if (w.isCharging && player) {
                        const chPct = Utils.clamp(player.chronoEnergy / player.chronoMax, 0, 1);
                        ctx.strokeStyle = "#48e8f5"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, r + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * chPct); ctx.stroke();
                    }
                    ctx.fillStyle = "#fff1a0"; ctx.fillRect(-1.2, -1.2, 2.4, 2.4);
                } else if (w instanceof Railgun) {
                    const ready = w.cooldownTimer <= 0 || w.windupTimer > 0;
                    const r = w.windupTimer > 0 ? Utils.lerp(15, 7, 1 - w.windupTimer / w.windupMax) : 9;
                    ctx.strokeStyle = w.windupTimer > 0 ? "#ffe64d" : (ready ? "#72f5ff" : "rgba(114,245,255,0.35)"); ctx.lineWidth = 1.8;
                    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
                    ctx.beginPath(); ctx.moveTo(-r - 5, 0); ctx.lineTo(-r + 3, 0); ctx.moveTo(r - 3, 0); ctx.lineTo(r + 5, 0); ctx.stroke();
                    ctx.fillStyle = ready ? "#fff" : "#547692"; ctx.fillRect(-1.5, -1.5, 3, 3);
                } else {
                    const gap = 4.5 + bloom * 0.4, len = 5.5;
                    ctx.strokeStyle = "rgba(0,0,0,0.7)"; ctx.lineWidth = 3;
                    ctx.beginPath(); ctx.moveTo(-gap - len, 0); ctx.lineTo(-gap, 0); ctx.moveTo(gap, 0); ctx.lineTo(gap + len, 0);
                    ctx.moveTo(0, -gap - len); ctx.lineTo(0, -gap); ctx.moveTo(0, gap); ctx.lineTo(0, gap + len); ctx.stroke();
                    ctx.strokeStyle = (player && player.overdriveTimer > 0) ? "#ffe64d" : "#eef6ff"; ctx.lineWidth = 1.4; ctx.stroke();
                    ctx.fillStyle = "#48e8f5"; ctx.fillRect(-1, -1, 2, 2);
                }
                ctx.restore();
            }
        }

        // ================== STYLE & FRESHNESS ==================
        class StyleSystem {
            constructor() {
                this.score = 0; this.points = 0; this.rankIndex = 0; this.maxRankIndex = 0; this.decayTimer = 0;
                this.freshness = { uzi: 100, shot: 100, rail: 100 };
                this.ranks = [
                    { label: "D", title: "DULL", color: "#7c899e", min: 0 },
                    { label: "C", title: "CRISP", color: "#4da6ff", min: 450 },
                    { label: "B", title: "BRUTAL", color: "#4ef595", min: 1100 },
                    { label: "A", title: "APEX", color: "#ffe64d", min: 1950 },
                    { label: "S", title: "SAVAGE", color: "#ff9c2a", min: 3000 },
                    { label: "SS", title: "SADISTIC", color: "#ff2d55", min: 4500 },
                    { label: "SSS", title: "SOVEREIGN", color: "#d580ff", min: 6500 }
                ];
            }
            get currentRank() { return this.ranks[this.rankIndex]; }
            get maxRank() { return this.ranks[this.maxRankIndex]; }
            reset() { this.score = 0; this.points = 0; this.rankIndex = 0; this.maxRankIndex = 0; this.decayTimer = 0; this.freshness = { uzi: 100, shot: 100, rail: 100 }; }
            getFreshInfo(tag) {
                const v = this.freshness[tag] !== undefined ? this.freshness[tag] : 100;
                if (v >= 66) return { mult: 1.5, dmg: 1.2, heal: 5, label: "FRESH 1.5x", cls: "" };
                if (v >= 36) return { mult: 1.0, dmg: 1.0, heal: 2, label: "USED 1.0x", cls: "used" };
                if (v >= 12) return { mult: 0.6, dmg: 0.9, heal: 0, label: "STALE 0.6x", cls: "stale" };
                return { mult: 0.25, dmg: 0.8, heal: 0, label: "DULL 0.25x", cls: "dull" };
            }
            getDmgMult(tag) { return this.getFreshInfo(tag).dmg; }
            onWeaponKill(tag) {
                if (!tag || this.freshness[tag] === undefined) return;
                for (const k in this.freshness) {
                    if (k === tag) this.freshness[k] = Math.max(0, this.freshness[k] - 24);
                    else this.freshness[k] = Math.min(100, this.freshness[k] + 34);
                }
            }
            addPoints(amount, label = null, ctxObj = null, fx = null, fy = null, weaponTag = null) {
                const fi = this.getFreshInfo(weaponTag);
                if (weaponTag && this.freshness[weaponTag] !== undefined && amount >= 20) this.freshness[weaponTag] = Math.max(0, this.freshness[weaponTag] - 2.2);
                const mult = (1 + this.rankIndex * 0.35) * fi.mult;
                this.score += Math.round(amount * mult); this.points += amount * fi.mult; this.decayTimer = 200;
                const prev = this.rankIndex;
                while (this.rankIndex < this.ranks.length - 1 && this.points >= this.ranks[this.rankIndex + 1].min) this.rankIndex++;
                if (this.rankIndex > this.maxRankIndex) this.maxRankIndex = this.rankIndex;
                const g = window.gameInstance;
                if (this.rankIndex > prev) {
                    if (g) { g.sound.playRankUp(this.rankIndex); g.ui.bumpStyle(true); }
                    if (ctxObj && ctxObj.game && ctxObj.game.player) ctxObj.particles.emitFloatText(ctxObj.game.player.x + 12, ctxObj.game.player.y - 26, `${this.currentRank.label} // ${this.currentRank.title}`, this.currentRank.color, 13);
                } else if (g && amount >= 22) g.ui.bumpStyle(false);
                if (label && ctxObj && fx !== null && fy !== null) ctxObj.particles.emitFloatText(fx, fy - 12, label, this.currentRank.color, 10);
            }
            update() {
                for (const k in this.freshness) this.freshness[k] = Math.min(100, this.freshness[k] + 0.08);
                if (this.decayTimer > 0) this.decayTimer--;
                else if (this.points > 0) { this.points = Math.max(0, this.points - 2.8); if (this.rankIndex > 0 && this.points < this.ranks[this.rankIndex].min) this.rankIndex--; }
            }
        }

        // ================== WAVE DIRECTOR ==================
        class WaveManager {
            constructor(game) {
                this.game = game; this.currentWave = 1; this.state = "inactive"; this.intermissionTimer = 0;
                this.waveConfigs = [
                    { wave: 1, title: "WAVE 1", sub: "MARK · FOCUS · FIST", enemies: [{ type: GruntEnemy, count: 4 }, { type: DroneEnemy, count: 2 }, { type: SkittererEnemy, count: 2 }] },
                    { wave: 2, title: "WAVE 2", sub: "SHIELD BREACH", enemies: [{ type: GruntEnemy, count: 3 }, { type: DroneEnemy, count: 2 }, { type: JuggernautEnemy, count: 1 }, { type: SkittererEnemy, count: 2 }] },
                    { wave: 3, title: "WAVE 3", sub: "CROSSFIRE DUEL", enemies: [{ type: GruntEnemy, count: 3 }, { type: DroneEnemy, count: 2 }, { type: PhantomEnemy, count: 2 }, { type: SkittererEnemy, count: 3 }] },
                    { wave: 4, title: "WAVE 4", sub: "FULL OVERDRIVE", enemies: [{ type: GruntEnemy, count: 4 }, { type: DroneEnemy, count: 3 }, { type: JuggernautEnemy, count: 2 }, { type: PhantomEnemy, count: 2 }, { type: SkittererEnemy, count: 4 }] },
                    { wave: 5, title: "WAVE 5", sub: "NEMESIS ENGAGED", isBoss: true, enemies: [{ type: BossNemesis, count: 1 }, { type: DroneEnemy, count: 2 }, { type: SkittererEnemy, count: 2 }] }
                ];
                this.spawnLocations = [
                    { x: 460, y: 910 }, { x: 760, y: 810 }, { x: 1050, y: 910 }, { x: 380, y: 710 },
                    { x: 960, y: 610 }, { x: 260, y: 510 }, { x: 120, y: 360 }, { x: 720, y: 310 },
                    { x: 1120, y: 310 }, { x: 600, y: 210, air: true }, { x: 980, y: 260, air: true }, { x: 340, y: 220, air: true }
                ];
            }
            reset() { this.currentWave = 1; this.state = "inactive"; this.intermissionTimer = 0; }
            startWave(n) {
                this.currentWave = n; this.state = "active"; this.intermissionTimer = 0;
                const cfg = this.waveConfigs.find((w) => w.wave === n);
                let title = `WAVE ${n}`, sub = `SECTOR ${n}`, list = [];
                if (cfg) { title = cfg.title; sub = cfg.sub; for (const it of cfg.enemies) for (let i = 0; i < it.count; i++) list.push(it.type); }
                else if (n % 5 === 0) {
                    sub = "NEMESIS RETURNS"; list.push(BossNemesis);
                    for (let i = 0; i < Math.min(5, 2 + Math.floor(n / 5)); i++) list.push(DroneEnemy);
                    list.push(JuggernautEnemy, SkittererEnemy, SkittererEnemy);
                } else {
                    for (let i = 0; i < 3 + Math.floor(n * 0.7); i++) list.push(GruntEnemy);
                    for (let i = 0; i < 2 + Math.floor(n * 0.6); i++) list.push(DroneEnemy);
                    for (let i = 0; i < 1 + Math.floor(n * 0.4); i++) list.push(JuggernautEnemy);
                    for (let i = 0; i < 1 + Math.floor(n * 0.4); i++) list.push(PhantomEnemy);
                    for (let i = 0; i < 2 + Math.floor(n * 0.5); i++) list.push(SkittererEnemy);
                }
                this.game.ui.showWaveBanner(title, sub, false);
                if ((cfg && cfg.isBoss) || n % 5 === 0) this.game.sound.playBossRoar();
                const p = this.game.player, px = p ? p.x + 12 : 100, py = p ? p.y + 12 : 900;
                const near = this.spawnLocations.filter((l) => { const d = Utils.dist(l.x, l.y, px, py); return d > 210 && d < 720; });
                const pool = (near.length >= 4 ? near : this.spawnLocations).slice().sort(() => Math.random() - 0.5);
                for (let i = 0; i < list.length; i++) {
                    const loc = pool[i % pool.length];
                    const e = new list[i](Utils.clamp(loc.x + Utils.rand(-28, 28), 80, Config.WORLD.WIDTH - 80), loc.air ? loc.y : loc.y - 10);
                    e.spawnDelay = 24 + (i % 4) * 5; e.spawnMax = e.spawnDelay;
                    if (n > 5 && e.typeName !== "boss") { const b = 1 + (n - 5) * 0.08; e.maxHealth = Math.round(e.maxHealth * b); e.health = e.maxHealth; e.displayHealth = e.maxHealth; }
                    this.game.enemies.push(e);
                }
            }
            update(ctxObj) {
                if (this.state === "inactive") { this.startWave(1); return; }
                if (this.state === "active") {
                    if (this.game.enemies.filter((e) => !e.isDead).length === 0) {
                        this.state = "intermission"; this.intermissionTimer = 90;
                        this.game.sound.playWaveClear();
                        const bonus = this.currentWave * 500;
                        this.game.styleSystem.addPoints(bonus, null, ctxObj);
                        this.game.player.heal(30, ctxObj);
                        this.game.player.chronoEnergy = this.game.player.chronoMax;
                        this.game.ui.showWaveBanner("CLEAR", `+${bonus.toLocaleString()} · +30 HP`, true);
                        const p = this.game.player, dx = Utils.clamp(p.x, 60, Config.WORLD.WIDTH - 60);
                        this.game.healthPackets.push(new OverdrivePacket(dx + 24, Math.max(100, p.y - 44)));
                    }
                } else if (this.state === "intermission" && --this.intermissionTimer <= 0) this.startWave(this.currentWave + 1);
            }
        }

        // ================== MAIN GAME ENGINE ==================
        class Game {
            constructor() {
                this.container = document.getElementById("game-container");
                this.canvas = document.getElementById("game"); this.ctx = this.canvas.getContext("2d");
                window.gameInstance = this;
                this.dpr = 1; this._handleResize(); window.addEventListener("resize", () => this._handleResize());
                this.sound = new SoundSystem(); this.input = new InputHandler(this.canvas);
                this.camera = new Camera(); this.particles = new ParticleSystem();
                this.level = new Level(); this.physics = new PhysicsSystem(this.level);
                this.renderer = new RenderSystem(this.ctx, this.camera);
                this.bulletManager = new BulletManager(); this.backdrop = new CyberpunkBackdrop();
                this.ui = new UIManager(); this.styleSystem = new StyleSystem(); this.waveManager = new WaveManager(this);
                this.time = 0; this.timeScale = 1.0; this.isChronoActive = false;
                this.freezeFrames = 0; this.hitstopFrames = 0; this.impactData = null;
                this.hurtFlash = 0; this.flashAlpha = 0; this.flashColor = "#fff";
                this.crosshairBloom = 0; this.hitmarkerTimer = 0; this.hitmarkerHeavy = false;
                this.isGameOver = false; this.stats = { kills: 0, shotsFired: 0 };
                this.fixedStepMs = 1000 / 60; this.accumulator = 0; this.lastFrameTime = performance.now();
                this.reset();
                this.loop = this.loop.bind(this); requestAnimationFrame(this.loop);
            }
            _handleResize() {
                this.dpr = Math.min(window.devicePixelRatio || 1, 2);
                this.canvas.width = Config.VIEW.WIDTH * this.dpr; this.canvas.height = Config.VIEW.HEIGHT * this.dpr;
                const pop = window.innerWidth === 800 && window.innerHeight === 450;
                if (this.container && !pop) this.container.style.transform = `scale(${Math.min(window.innerWidth / 800, window.innerHeight / 450).toFixed(4)})`;
                else if (this.container) this.container.style.transform = "";
            }
            toggleAudio() { const s = this.sound.toggle(); if (s && !this.sound.initialized) this.sound.init(); }
            triggerHitmarker(heavy = false) { this.hitmarkerTimer = heavy ? 11 : 7; this.hitmarkerHeavy = heavy; }
            triggerImpact(frames, wx, wy, ang = -0.35, mode = "katana") {
                this.hitstopFrames = Math.max(this.hitstopFrames, frames);
                this.impactData = { frame: frames, maxFrame: frames, screenX: Utils.clamp(wx - this.camera.renderX, 60, 740), screenY: Utils.clamp(wy - this.camera.renderY, 60, 390), angle: ang, mode };
            }
            onEnemyKilled(enemy, ctxObj, killWeapon = null) {
                this.stats.kills++;
                let pts = 120, label = "", heavy = false, healBase = 8;
                switch (enemy.typeName) {
                    case "grunt": pts = 130; break;
                    case "drone": pts = 200; healBase = 10; break;
                    case "juggernaut": pts = 450; label = "SHATTERED"; heavy = true; healBase = 18; ctxObj.camera.shake(12); break;
                    case "phantom": pts = 380; label = "EXORCISED"; heavy = true; healBase = 14; break;
                    case "skitterer": pts = 160; break;
                    case "boss": pts = 5000; label = "ANNIHILATED"; heavy = true; healBase = 40; ctxObj.camera.shake(26); break;
                }
                if (!this.player.onGround) { pts += 60; label = label ? `${label} AIR` : "AIR"; }
                if (killWeapon) this.styleSystem.onWeaponKill(killWeapon);
                const fi = this.styleSystem.getFreshInfo(killWeapon);
                this.player.heal(healBase + fi.heal + (killWeapon === "blade" || killWeapon === "fist" ? 4 : 0), ctxObj);
                this.player.chronoEnergy = Math.min(this.player.chronoMax, this.player.chronoEnergy + (heavy ? 50 : 28));
                this.styleSystem.addPoints(pts, label || null, ctxObj, enemy.x + enemy.width / 2, enemy.y, killWeapon);
                this.triggerHitmarker(true);
                if (enemy.typeName !== "skitterer" && enemy.typeName !== "boss") this.sound.playKillCrunch(heavy);
            }
            onPlayerDeath() {
                this.isGameOver = true;
                this.ui.showGameOver({ wave: this.waveManager.currentWave, kills: this.stats.kills, rank: this.styleSystem.maxRank.label, rankColor: this.styleSystem.maxRank.color, score: this.styleSystem.score });
            }
            reset() {
                this.isGameOver = false; this.stats.kills = 0; this.stats.shotsFired = 0;
                this.timeScale = 1.0; this.isChronoActive = false;
                this.freezeFrames = 0; this.hitstopFrames = 0; this.impactData = null;
                this.hurtFlash = 0; this.flashAlpha = 0; this.crosshairBloom = 0; this.hitmarkerTimer = 0;
                this.player = new Player(); this.enemies = [];
                this.bulletManager.bullets = []; this.healthPackets = [];
                this.particles.reset(); this.input.clearAllBuffers();
                this.camera.snapTo(this.player, 800, 450);
                this.styleSystem.reset(); this.waveManager.reset();
                this.ui.init(this.player.wallJumpsMax); this.waveManager.startWave(1);
            }
            get context() {
                return { input: this.input, camera: this.camera, particles: this.particles, level: this.level, physics: this.physics, bulletManager: this.bulletManager, game: this, sound: this.sound };
            }
            updateStep() {
                this.time++;
                if (this.input.consumePress("r")) { this.reset(); return; }
                if (this.input.consumePress("p")) this.toggleAudio();

                // Slow time on BOTH Shotgun hold (2) AND Railcannon windup (3)!
                const shotSlow = this.player && !this.player.isDead && this.player.currentWeapon instanceof Shotgun && this.player.currentWeapon.isCharging;
                const railSlow = this.player && !this.player.isDead && this.player.currentWeapon instanceof Railgun && this.player.currentWeapon.windupTimer > 0;
                this.isChronoActive = !!(shotSlow || railSlow);
                this.timeScale = Utils.lerp(this.timeScale, this.isChronoActive ? 0.22 : 1.0, 0.28);
                this.sound.setTimeScale(this.timeScale);
                const ts = this.timeScale;

                if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - 0.025);
                if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - 0.04);
                if (this.crosshairBloom > 0) this.crosshairBloom = Math.max(0, this.crosshairBloom - 1.25);
                if (this.hitmarkerTimer > 0) this.hitmarkerTimer--;

                if (this.hitstopFrames > 0) {
                    this.hitstopFrames--;
                    if (this.impactData) this.impactData.frame = this.hitstopFrames;
                    this.camera.update(this.player, this.input.mouse, 800, 450, true, this.isChronoActive);
                    this.particles.update(this.context, true, ts);
                    this.ui.update(this.player, this);
                    this.input.tickFrame(true);
                    if (this.hitstopFrames === 0) this.impactData = null;
                    return;
                }
                if (this.freezeFrames > 0) {
                    this.freezeFrames--;
                    this.camera.update(this.player, this.input.mouse, 800, 450, true, this.isChronoActive);
                    this.input.tickFrame(true);
                    return;
                }
                if (this.input.consumePress("n")) for (const e of this.enemies) e.takeDamage(99999);

                this.camera.update(this.player, this.input.mouse, 800, 450, false, this.isChronoActive);
                this.backdrop.update(false, ts);
                this.particles.update(this.context, false, ts);
                if (!this.player.isDead) this.player.update(this.context, ts);
                for (let i = this.enemies.length - 1; i >= 0; i--) { const e = this.enemies[i]; e.update(this.context, ts); if (e.markedForDeletion) this.enemies.splice(i, 1); }
                for (let i = this.healthPackets.length - 1; i >= 0; i--) { const hp = this.healthPackets[i]; hp.update(this.context, ts); if (hp.markedForDeletion) this.healthPackets.splice(i, 1); }
                this.bulletManager.update(this.context, ts);
                this.physics.resolveEntitySeparation([this.player, ...this.enemies], ts);
                this.waveManager.update(this.context);
                this.styleSystem.update();
                this.ui.update(this.player, this);
                this.input.tickFrame(false);
            }
            draw() {
                const ctx = this.ctx, w = 800, h = 450, isHitstop = this.hitstopFrames > 0;
                const mode = this.impactData ? this.impactData.mode : "katana";
                const shrineOn = this.player && this.player.shrine && this.player.shrine.isActive;
                ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
                this.backdrop.draw(ctx, this.camera, w, h, isHitstop, mode, shrineOn, this.impactData);
                this.renderer.begin(w, h);
                this.renderer.drawLevel(this.level, isHitstop);
                if (!isHitstop) this.particles.drawDecals(ctx);
                this.player.shrine.draw(ctx, isHitstop);
                const pc = { x: this.player.x + 12, y: this.player.y + 12 };
                const aimW = this.input.mouse.hasMoved ? { x: this.input.mouse.x + this.camera.renderX, y: this.input.mouse.y + this.camera.renderY } : { x: pc.x + (this.player.facing === "right" ? 120 : -120), y: pc.y };
                if (!isHitstop) for (const hp of this.healthPackets) hp.draw(ctx);
                for (const e of this.enemies) this.renderer.drawEntity(e, pc, this.level.platforms, isHitstop);
                if (!this.player.isDead) this.renderer.drawEntity(this.player, aimW, this.level.platforms, isHitstop);
                this.particles.draw(ctx, isHitstop);
                this.bulletManager.draw(this.renderer, isHitstop);
                this.renderer.end();
                this.backdrop.drawPostOverlay(ctx, w, h, isHitstop, this.hurtFlash, this.flashAlpha, this.flashColor, this.player && this.player.overdriveTimer > 0, this.isChronoActive, this.player && this.player.bladeUlt.isActive, this.impactData);
                if (!isHitstop) {
                    this.renderer.drawOffscreenIndicators(this.enemies, w, h);
                    this.renderer.drawCursor(this.input.mouse, this.player, this.crosshairBloom, this.hitmarkerTimer, this.hitmarkerHeavy);
                }
            }
            loop(now) {
                const elapsed = Math.min(50, Math.max(0, now - this.lastFrameTime));
                this.lastFrameTime = now; this.accumulator += elapsed;
                while (this.accumulator >= this.fixedStepMs) { this.updateStep(); this.accumulator -= this.fixedStepMs; }
                this.draw();
                requestAnimationFrame(this.loop);
            }
        }
        const game = new Game();

// Extension support: Popout window & Auto-focus
window.addEventListener("DOMContentLoaded", () => {
    const canvas = document.getElementById("game");
    if (canvas) canvas.focus();
    window.focus();
    const popoutBtn = document.getElementById("popout-btn");
    if (popoutBtn) {
        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.get("popout") === "true") {
            popoutBtn.style.display = "none";
        } else {
            popoutBtn.addEventListener("click", (e) => {
                e.stopPropagation();
                if (typeof chrome !== "undefined" && chrome.windows && chrome.windows.create) {
                    chrome.windows.create({ url: chrome.runtime.getURL("the_game.html?popout=true"), type: "popup", width: 820, height: 490 });
                    window.close();
                } else {
                    window.open("the_game.html?popout=true", "NeonSquareWindow", "width=820,height=490,menubar=no,toolbar=no,location=no,status=no");
                }
            });
        }
    }
});
