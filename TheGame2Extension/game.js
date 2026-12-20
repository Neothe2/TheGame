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

        // ================== AUDIO ENGINE (Dynamic Slow-Mo Filter + Crisp Foley) ==================
        class SoundSystem {
            constructor() {
                this.ctx = null; this.master = null; this.sfxBus = null;
                this.slowmoFilter = null; this.reverbSend = null;
                this.noiseBuffer = null; this.ambienceGain = null;
                this.enabled = true; this.initialized = false;
                this.lastHitTickTime = 0; this.lastSlashTickTime = 0;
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
                    this.slowmoFilter.frequency.value = 18000;
                    this.slowmoFilter.Q.value = 0.8;

                    const comp = this.ctx.createDynamicsCompressor();
                    comp.threshold.value = -13; comp.knee.value = 18; comp.ratio.value = 6;
                    comp.attack.value = 0.004; comp.release.value = 0.14;

                    this.master = this.ctx.createGain();
                    this.master.gain.value = this.enabled ? 0.8 : 0.0001;
                    this.sfxBus = this.ctx.createGain();

                    const irLen = Math.floor(this.ctx.sampleRate * 0.34);
                    const irBuf = this.ctx.createBuffer(2, irLen, this.ctx.sampleRate);
                    for (let ch = 0; ch < 2; ch++) {
                        const d = irBuf.getChannelData(ch);
                        for (let i = 0; i < irLen; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 3.4);
                    }
                    const conv = this.ctx.createConvolver(); conv.buffer = irBuf;
                    this.reverbSend = this.ctx.createGain(); this.reverbSend.gain.value = 0.16;

                    const nLen = Math.floor(this.ctx.sampleRate * 1.5);
                    this.noiseBuffer = this.ctx.createBuffer(1, nLen, this.ctx.sampleRate);
                    const nd = this.noiseBuffer.getChannelData(0);
                    for (let i = 0; i < nLen; i++) nd[i] = Math.random() * 2 - 1;

                    this.sfxBus.connect(this.slowmoFilter);
                    this.sfxBus.connect(this.reverbSend);
                    this.reverbSend.connect(conv);
                    conv.connect(this.slowmoFilter);
                    this.slowmoFilter.connect(comp);
                    comp.connect(this.master);
                    this.master.connect(this.ctx.destination);

                    // Ambient rain bed
                    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuffer; src.loop = true;
                    const bp = this.ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 720; bp.Q.value = 0.45;
                    this.ambienceGain = this.ctx.createGain(); this.ambienceGain.gain.value = this.enabled ? 0.02 : 0;
                    src.connect(bp); bp.connect(this.ambienceGain); this.ambienceGain.connect(this.master);
                    src.start();
                    this.initialized = true;
                } catch (e) { }
            }
            setTimeScale(ts) {
                if (!this.slowmoFilter || !this.ctx) return;
                const cutoff = ts < 0.85 ? Utils.lerp(560, 18000, Math.pow(ts, 1.4)) : 18000;
                this.slowmoFilter.frequency.setTargetAtTime(cutoff, this.ctx.currentTime, 0.03);
            }
            toggle() {
                this.enabled = !this.enabled;
                if (this.master && this.ctx) {
                    const t = this.ctx.currentTime;
                    this.master.gain.setTargetAtTime(this.enabled ? 0.8 : 0.0001, t, 0.02);
                    if (this.ambienceGain) this.ambienceGain.gain.setTargetAtTime(this.enabled ? 0.02 : 0, t, 0.05);
                    if (this.enabled && this.ctx.state === "suspended") this.ctx.resume().catch(() => { });
                }
                return this.enabled;
            }
            _ready() {
                if (!this.enabled || !this.ctx || !this.sfxBus) return false;
                if (this.ctx.state === "suspended") this.ctx.resume().catch(() => { });
                return true;
            }
            _tone(freq, endFreq, type, dur, gStart, delay = 0, gEnd = 0.0008, wet = true) {
                if (!this._ready()) return;
                try {
                    const t = this.ctx.currentTime + delay;
                    const osc = this.ctx.createOscillator(), g = this.ctx.createGain();
                    osc.type = type; osc.frequency.setValueAtTime(Math.max(20, freq), t);
                    if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.linearRampToValueAtTime(gStart, t + Math.min(0.004, dur * 0.2));
                    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gEnd), t + dur);
                    osc.connect(g); g.connect(wet ? this.sfxBus : this.master);
                    osc.start(t); osc.stop(t + dur + 0.02);
                } catch (e) { }
            }
            _noise(dur, gStart, fType, startF, endF, q = 1.0, delay = 0) {
                if (!this._ready() || !this.noiseBuffer) return;
                try {
                    const t = this.ctx.currentTime + delay;
                    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuffer;
                    const f = this.ctx.createBiquadFilter(); f.type = fType;
                    f.frequency.setValueAtTime(Math.max(40, startF), t);
                    if (endF !== startF) f.frequency.exponentialRampToValueAtTime(Math.max(40, endF), t + dur);
                    f.Q.value = q;
                    const g = this.ctx.createGain();
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.linearRampToValueAtTime(gStart, t + Math.min(0.003, dur * 0.2));
                    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
                    src.connect(f); f.connect(g); g.connect(this.sfxBus);
                    src.start(t, Math.random() * 0.5, Math.min(dur + 0.04, 1.4));
                } catch (e) { }
            }
            playUzi(isOver = false) {
                const j = 0.92 + Math.random() * 0.16, b = isOver ? 1.18 : 1.0;
                this._noise(0.042, 0.15, "bandpass", 2800 * j * b, 1100, 1.3);
                this._tone(420 * j * b, 140, "sawtooth", 0.04, 0.085);
                this._tone(1620 * j, 920, "sine", 0.024, 0.032);
            }
            playShotgun(charged = 0) {
                const p = 1 + charged * 0.28;
                this._noise(0.075, 0.44 * p, "highpass", 1700, 380, 0.7);
                this._noise(0.32, 0.38 * p, "lowpass", 2400, 160, 1.2);
                this._tone(175 * p, 30, "sine", 0.26, 0.54);
                this._tone(115, 38, "sawtooth", 0.18, 0.24);
                this._noise(0.04, 0.10, "bandpass", 2100, 1100, 2.2, 0.26);
                this._tone(520, 310, "triangle", 0.035, 0.06, 0.26);
                this._noise(0.045, 0.13, "bandpass", 1500, 2800, 2.5, 0.36);
                this._tone(380, 740, "triangle", 0.04, 0.07, 0.36);
            }
            playChronoEnter() {
                this._tone(480, 110, "sine", 0.22, 0.18, 0, 0.0008, false);
                this._noise(0.18, 0.10, "bandpass", 2200, 320, 2.2);
            }
            playRail(isCoin = false) {
                this._noise(0.24, 0.36, "highpass", 3200, 520, 0.8);
                this._tone(isCoin ? 1100 : 880, 95, "sawtooth", 0.28, 0.26);
                this._tone(190, 28, "sine", 0.36, 0.56);
                if (isCoin) this._tone(2489, 1760, "sine", 0.42, 0.22);
            }
            playCoinToss() {
                this._tone(2093, 2793, "sine", 0.16, 0.15, 0, 0.0008, false);
                this._tone(4186, 3951, "triangle", 0.12, 0.08, 0.02, 0.0008, false);
            }
            playRicoshot(chains = 1) {
                const pitch = 1 + (chains - 1) * 0.18;
                this._tone(1760 * pitch, 2637 * pitch, "sine", 0.26, 0.26);
                this._tone(1318 * pitch, 1975 * pitch, "triangle", 0.30, 0.20, 0.02);
                this._tone(220, 36, "sine", 0.22, 0.42);
                this._noise(0.1, 0.22, "highpass", 3800, 1200, 1.1);
            }
            playOverload() {
                this._noise(0.16, 0.32, "bandpass", 4400, 620, 1.4);
                this._tone(1280, 180, "sawtooth", 0.18, 0.18);
                this._tone(160, 34, "sine", 0.24, 0.44);
            }
            playShieldBreak() {
                this._noise(0.22, 0.30, "highpass", 2800, 900, 1.8);
                this._tone(1900, 520, "triangle", 0.14, 0.20);
                this._tone(2850, 740, "sine", 0.18, 0.15, 0.03);
            }
            playPunt() {
                this._tone(240, 680, "triangle", 0.12, 0.22);
                this._tone(130, 42, "sine", 0.14, 0.36);
            }
            playKatanaSwing(isSpin = false) {
                if (isSpin) {
                    this._noise(0.24, 0.24, "bandpass", 620, 2600, 1.6);
                    this._tone(520, 1180, "sawtooth", 0.15, 0.10);
                } else {
                    const j = 0.92 + Math.random() * 0.16;
                    this._noise(0.10, 0.15, "bandpass", 950 * j, 3400, 2.0);
                    this._tone(740 * j, 280, "triangle", 0.075, 0.08);
                }
            }
            playKatanaHit(heavy = false) {
                const j = 0.94 + Math.random() * 0.14;
                if (heavy) {
                    this._tone(190, 28, "sine", 0.32, 0.56);
                    this._noise(0.18, 0.36, "bandpass", 3800, 520, 1.4);
                    this._tone(1480, 420, "sawtooth", 0.14, 0.16);
                } else {
                    this._noise(0.075, 0.22, "bandpass", 3200 * j, 1000, 1.6);
                    this._tone(880 * j, 240, "sawtooth", 0.065, 0.13);
                    this._tone(150, 55, "sine", 0.09, 0.22);
                }
            }
            playParry() {
                this._tone(1568, 1520, "sine", 0.44, 0.32);
                this._tone(2349, 2290, "triangle", 0.38, 0.26);
                this._tone(3136, 3020, "sine", 0.24, 0.12);
                this._tone(180, 40, "sine", 0.20, 0.42);
            }
            playHitConfirm(rankIdx = 0) {
                if (!this._ready()) return;
                const now = this.ctx.currentTime;
                if (now - this.lastHitTickTime < 0.032) return;
                this.lastHitTickTime = now;
                const f = 980 + rankIdx * 55 + Math.random() * 75;
                this._tone(f, f * 0.72, "triangle", 0.026, 0.055, 0, 0.0008, false);
            }
            playKillCrunch(heavy = false) {
                const dur = heavy ? 0.32 : 0.17;
                this._tone(heavy ? 130 : 175, 32, "sine", dur, heavy ? 0.46 : 0.30);
                this._noise(dur * 0.7, heavy ? 0.28 : 0.18, "lowpass", heavy ? 1600 : 2200, 140, 1.5);
            }
            playShieldBlock() {
                const j = 0.94 + Math.random() * 0.12;
                this._tone(1680 * j, 1280, "square", 0.055, 0.09);
                this._tone(2420 * j, 2100, "sine", 0.09, 0.08);
            }
            playDash() {
                this._noise(0.13, 0.18, "bandpass", 550, 2600, 1.1);
                this._tone(260, 120, "sine", 0.10, 0.12);
            }
            playJump(isWall = false) {
                if (isWall) { this._noise(0.06, 0.12, "bandpass", 1400, 600, 1.2); this._tone(280, 520, "triangle", 0.08, 0.10); }
                else { this._tone(190, 410, "sine", 0.08, 0.08); }
            }
            playLand(strength = 0.5) {
                const s = Utils.clamp(strength, 0.15, 1.0);
                this._tone(105, 38, "sine", 0.07, 0.14 * s);
                this._noise(0.05, 0.08 * s, "lowpass", 650, 140, 0.8);
            }
            playWeaponSwap() {
                this._tone(780, 1080, "triangle", 0.028, 0.06, 0, 0.0008, false);
            }
            playExplosion(intensity = 1.0) {
                const k = Utils.clamp(intensity, 0.4, 1.6);
                this._noise(0.055, 0.36 * k, "highpass", 2400, 600, 0.8);
                this._tone(155, 26, "sine", 0.36, 0.50 * k);
                this._tone(88, 30, "sawtooth", 0.26, 0.22 * k);
                this._noise(0.52, 0.38 * k, "lowpass", 1100, 55, 2.4);
            }
            playShrineCast() {
                this._tone(130, 28, "sine", 0.85, 0.58);
                this._tone(65, 32, "sawtooth", 0.75, 0.26);
                this._tone(440, 434, "sine", 0.9, 0.14, 0.04);
                this._tone(466, 460, "sine", 0.8, 0.09, 0.04);
            }
            playShrineSlash() {
                if (!this._ready()) return;
                const now = this.ctx.currentTime;
                if (now - this.lastSlashTickTime < 0.09) return;
                this.lastSlashTickTime = now;
                this._noise(0.05, 0.085, "bandpass", 4200 * (0.85 + Math.random() * 0.3), 1500, 2.2);
            }
            playLaser() { this._tone(860 * (0.94 + Math.random() * 0.12), 220, "sawtooth", 0.09, 0.085); }
            playGruntShot() {
                const j = 0.9 + Math.random() * 0.2;
                this._noise(0.038, 0.075, "bandpass", 1800 * j, 700, 1.3);
                this._tone(240 * j, 110, "square", 0.035, 0.045);
            }
            playSniperCharge(p = 0.5) { const f = 520 + p * 920; this._tone(f, f * 1.06, "sine", 0.06, 0.05 + p * 0.05); }
            playSniper() { this._noise(0.18, 0.32, "bandpass", 3400, 480, 1.0); this._tone(1320, 140, "sawtooth", 0.16, 0.2); }
            playBeep(pitch = 1.0) { this._tone(960 * pitch, 960 * pitch, "sine", 0.045, 0.09); }
            playHurt() { this._tone(165, 48, "sawtooth", 0.18, 0.32); this._noise(0.12, 0.24, "lowpass", 900, 160, 1.4); }
            playPickup(isOver = false) {
                if (isOver) {
                    this._tone(220, 880, "sawtooth", 0.36, 0.16);
                    this._tone(330, 1320, "triangle", 0.36, 0.14, 0.03);
                    this._tone(110, 55, "sine", 0.32, 0.34);
                } else {
                    this._tone(523.25, 523.25, "sine", 0.08, 0.15, 0);
                    this._tone(659.25, 659.25, "sine", 0.08, 0.15, 0.05);
                    this._tone(783.99, 783.99, "sine", 0.15, 0.19, 0.10);
                }
            }
            playRankUp(idx = 1) {
                const b = 330 * Math.pow(1.09, idx);
                this._tone(b, b, "triangle", 0.12, 0.14, 0);
                this._tone(b * 1.25, b * 1.25, "triangle", 0.12, 0.14, 0.05);
                this._tone(b * 1.5, b * 1.5, "sine", 0.24, 0.20, 0.10);
            }
            playWaveClear() {
                this._tone(392, 392, "triangle", 0.15, 0.17, 0);
                this._tone(493.88, 493.88, "triangle", 0.15, 0.17, 0.09);
                this._tone(587.33, 587.33, "sine", 0.28, 0.22, 0.18);
                this._tone(783.99, 783.99, "sine", 0.36, 0.18, 0.26);
            }
            playBossRoar() {
                this._tone(72, 34, "sawtooth", 0.85, 0.28);
                this._tone(75, 35.5, "sawtooth", 0.85, 0.22);
                this._tone(110, 28, "sine", 0.9, 0.42);
                this._noise(0.75, 0.28, "lowpass", 520, 80, 2.2);
            }
        }

        // ================== INPUT (LMB hold/release + RMB Coin + Buffering) ==================
        class InputHandler {
            constructor(canvas) {
                this.keys = {}; this.pressBuffers = {}; this.wheelDelta = 0; this.hasInteracted = false;
                this.mouse = { x: 420, y: 260, hasMoved: false, down: false, pressBuffer: 0, rightBuffer: 0, justReleased: false };
                this.canvas = canvas; this.bufferLife = 7;
                window.addEventListener("keydown", (e) => this._onKeyDown(e), { passive: false });
                window.addEventListener("keyup", (e) => this._onKeyUp(e));
                window.addEventListener("blur", () => { this.keys = {}; this.mouse.down = false; });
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
                this._onMouseMove(e);
                this.hasInteracted = true;
                if (e.button === 0) { this.mouse.down = true; this.mouse.pressBuffer = this.bufferLife; }
                else if (e.button === 2) { this.mouse.rightBuffer = this.bufferLife; }
                if (window.gameInstance && window.gameInstance.sound) window.gameInstance.sound.init();
            }
            _onMouseUp(e) {
                if (e.button === 0) {
                    if (this.mouse.down) this.mouse.justReleased = true;
                    this.mouse.down = false;
                }
            }
            isDown(k) { return !!this.keys[k]; }
            anyDown(ks) { return ks.some((k) => !!this.keys[k]); }
            isPressed(k) { return (this.pressBuffers[k] || 0) > 0; }
            consumePress(k) { if ((this.pressBuffers[k] || 0) > 0) { this.pressBuffers[k] = 0; return true; } return false; }
            consumeAnyPress(ks) { let hit = false; for (const k of ks) { if ((this.pressBuffers[k] || 0) > 0) { this.pressBuffers[k] = 0; hit = true; } } return hit; }
            isMousePressed() { return this.mouse.pressBuffer > 0; }
            consumeMousePress() { if (this.mouse.pressBuffer > 0) { this.mouse.pressBuffer = 0; return true; } return false; }
            consumeRightPress() { if (this.mouse.rightBuffer > 0) { this.mouse.rightBuffer = 0; return true; } return false; }
            consumeMouseRelease() { if (this.mouse.justReleased) { this.mouse.justReleased = false; return true; } return false; }
            consumeWheel() { const d = this.wheelDelta; this.wheelDelta = 0; return d; }
            tickFrame(inHitstop = false) {
                if (inHitstop) return;
                for (const k in this.pressBuffers) {
                    if (--this.pressBuffers[k] <= 0) delete this.pressBuffers[k];
                }
                if (this.mouse.pressBuffer > 0) this.mouse.pressBuffer--;
                if (this.mouse.rightBuffer > 0) this.mouse.rightBuffer--;
                this.mouse.justReleased = false;
                this.wheelDelta = 0;
            }
            clearAllBuffers() {
                this.pressBuffers = {}; this.mouse.pressBuffer = 0; this.mouse.rightBuffer = 0;
                this.mouse.justReleased = false; this.wheelDelta = 0;
            }
        }

        // ================== PHYSICS SYSTEM (Time-Scale Aware!) ==================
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
                if (entity.onWall && entity.dy > Config.PHYSICS.WALL_SLIDE_SPEED && !entity.onGround && entity instanceof Player) {
                    entity.dy = Config.PHYSICS.WALL_SLIDE_SPEED;
                }
                let nextX = entity.x + entity.dx * ts;
                let nextY = entity.y + entity.dy * ts;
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
                            const dx = (e1.x + e1.width / 2) - (e2.x + e2.width / 2);
                            const dy = (e1.y + e1.height / 2) - (e2.y + e2.height / 2);
                            let d = Math.hypot(dx, dy); if (d < 0.01) d = 1;
                            const nx = (dx / d) || 1, ny = dy / d;
                            const force = Config.PHYSICS.ENTITY_REPULSION * ts;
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
            kick(vx, vy) { this.kickX = Utils.clamp(this.kickX + vx, -24, 24); this.kickY = Utils.clamp(this.kickY + vy, -20, 20); }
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
                    lx = ((mouse.x - vw / 2) / (vw / 2)) * (chronoActive ? 78 : 58);
                    ly = ((mouse.y - vh / 2) / (vh / 2)) * (chronoActive ? 48 : 34);
                }
                lx += Utils.clamp(target.dx * 4.8, -36, 36);
                ly += Utils.clamp(target.dy * 2.0, -20, 20);
                const dx = Utils.clamp(target.x + target.width / 2 + lx - vw / 2, 0, Config.WORLD.WIDTH - vw);
                const dy = Utils.clamp(target.y + target.height / 2 + ly - vh / 2, 0, Config.WORLD.HEIGHT - vh);
                if (!inHitstop) { this.x = Utils.damp(this.x, dx, 0.13); this.y = Utils.damp(this.y, dy, 0.12); }
                this.kickX = Utils.damp(this.kickX, 0, 0.22); this.kickY = Utils.damp(this.kickY, 0, 0.22);
                const zTarget = chronoActive ? 1.045 : 1.0;
                this.zoom = Utils.damp(this.zoom, zTarget, inHitstop ? 0.06 : 0.15);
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

        // ================== PARTICLES, CASINGS, DECALS, LIGHTNING ==================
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
                } else if (this.type === "spark") {
                    const spd = Math.hypot(this.dx, this.dy), ang = spd > 0.1 ? Math.atan2(this.dy, this.dx) : this.angle;
                    const len = Math.max(this.size * 1.4, spd * 1.7 + 2);
                    ctx.translate(this.x, this.y); ctx.rotate(ang); ctx.globalAlpha = a;
                    ctx.fillStyle = isHitstop ? "#ffffff" : this.color; ctx.fillRect(-len * 0.6, -this.size * 0.34, len, this.size * 0.68);
                    ctx.fillStyle = "#ffffff"; ctx.fillRect(-len * 0.25, -this.size * 0.16, len * 0.55, this.size * 0.32);
                } else if (this.type === "shard") {
                    ctx.translate(this.x, this.y); ctx.rotate(this.angle); ctx.globalAlpha = a;
                    ctx.fillStyle = isHitstop ? "#000000" : this.color;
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
                    ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(0, 0, this.size * 0.45, 0, Math.PI * 2); ctx.fill();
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
            drawDecals(ctx) {
                for (const d of this.decals) { ctx.save(); ctx.globalAlpha = Math.max(0, d.life * 0.42); ctx.fillStyle = d.color; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
            }
            draw(ctx, isHitstop = false) {
                if (!isHitstop) {
                    for (const b of this.beams) {
                        ctx.save(); ctx.globalAlpha = Math.max(0, b.life);
                        ctx.strokeStyle = b.color; ctx.lineWidth = b.width * b.life;
                        ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
                        ctx.strokeStyle = "#ffffff"; ctx.lineWidth = Math.max(0.6, b.width * 0.36 * b.life); ctx.stroke();
                        ctx.restore();
                    }
                    for (const a of this.arcs) {
                        ctx.save(); ctx.globalAlpha = Math.max(0, a.life);
                        ctx.strokeStyle = a.color; ctx.lineWidth = 3.2 * a.life;
                        ctx.beginPath();
                        a.pts.forEach((pt, idx) => idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y));
                        ctx.stroke();
                        ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.4 * a.life; ctx.stroke();
                        ctx.restore();
                    }
                    for (const c of this.casings) c.draw(ctx);
                }
                for (const p of this.particles) p.draw(ctx, isHitstop);
                if (!isHitstop) for (const ft of this.floatTexts) ft.draw(ctx);
            }
            emitDust(x, y, count = 5, dirX = 0) {
                for (let i = 0; i < count; i++) this._push(new Particle(x + Utils.rand(-4, 4), y + Utils.rand(-2, 2), "dust", "#8fa4be", { dx: dirX * Utils.rand(0.4, 2) + Utils.rand(-1.2, 1.2), dy: -Utils.rand(0.3, 1.8), size: Utils.rand(2.2, 4.5), decay: Utils.rand(0.04, 0.065), drag: 0.92 }));
            }
            emitExplosion(x, y, color, count = 12, spdScale = 1) {
                for (let i = 0; i < count; i++) { const a = Utils.rand(0, Math.PI * 2), s = Utils.rand(2.2, 7.2) * spdScale; this._push(new Particle(x, y, "spark", color, { dx: Math.cos(a) * s, dy: Math.sin(a) * s - 0.5, size: Utils.rand(2, 3.8), decay: Utils.rand(0.045, 0.075), gravity: 0.16, drag: 0.94, bounce: true })); }
            }
            emitDirectionalSparks(x, y, angle, color, count = 8, spread = 0.65, speed = 7) {
                for (let i = 0; i < count; i++) { const a = angle + Utils.rand(-spread, spread), s = Utils.rand(speed * 0.45, speed * 1.25); this._push(new Particle(x, y, "spark", color, { dx: Math.cos(a) * s, dy: Math.sin(a) * s, size: Utils.rand(2, 3.6), decay: Utils.rand(0.05, 0.09), gravity: 0.14, drag: 0.93, bounce: true })); }
            }
            emitShards(x, y, color, count = 8, bdx = 0, bdy = 0) {
                for (let i = 0; i < count; i++) { const a = Utils.rand(0, Math.PI * 2), s = Utils.rand(2.5, 6.8); this._push(new Particle(x + Utils.rand(-5, 5), y + Utils.rand(-5, 5), "shard", i % 3 === 0 ? "#1a1f2d" : color, { dx: Math.cos(a) * s + bdx * 0.35, dy: Math.sin(a) * s - 2.6 + bdy * 0.25, size: Utils.rand(3.5, 7.2), decay: Utils.rand(0.018, 0.032), rotSpeed: Utils.rand(-0.28, 0.28), gravity: 0.26, drag: 0.985, bounce: true })); }
            }
            emitSmoke(x, y, color = "#657184", count = 4, spread = 1.6) {
                for (let i = 0; i < count; i++) this._push(new Particle(x + Utils.rand(-4, 4), y + Utils.rand(-4, 4), "smoke", color, { dx: Utils.rand(-spread, spread), dy: Utils.rand(-spread * 1.1, -0.2), size: Utils.rand(4, 9), decay: Utils.rand(0.022, 0.038) }));
            }
            emitMuzzle(x, y, angle, color = "#ffe8a0", size = 10) { this._push(new Particle(x, y, "muzzle", color, { angle, size, decay: 0.28 })); }
            emitGhost(e, color, angle = 0) { this._push(new Particle(e.x + e.width / 2, e.y + e.height / 2, "ghost", color, { width: e.width, height: e.height, scaleX: e.scaleX, scaleY: e.scaleY, angle, decay: 0.11 })); }
            emitSlash(x, y, color, size = 50, angle = null) { this._push(new Particle(x, y, "slash", color, { size, angle: angle !== null ? angle : Utils.rand(0, Math.PI * 2), decay: 0.14 })); }
            emitShellCasing(x, y, angle, isShot = false) { if (this.casings.length > 70) this.casings.shift(); this.casings.push(new ShellCasing(x, y, angle, isShot)); }
            emitShockwave(x, y, maxR, color, decay = 0.065) { this._push(new Particle(x, y, "shockwave", color, { radius: Math.max(4, maxR * 0.1), maxRadius: maxR, decay })); }
            emitDecal(x, y, r = 4, color = "#000") { if (this.decals.length > 48) this.decals.shift(); this.decals.push({ x, y, r, color, life: 1.0 }); }
            emitBeam(x1, y1, x2, y2, color, width = 4, decay = 0.055) { this.beams.push({ x1, y1, x2, y2, color, width, life: 1.0, decay }); }
            emitArc(x1, y1, x2, y2, color = "#48e8f5", decay = 0.08) {
                const segs = 7, pts = [];
                for (let i = 0; i <= segs; i++) {
                    const t = i / segs, j = (i === 0 || i === segs) ? 0 : 12;
                    pts.push({ x: Utils.lerp(x1, x2, t) + Utils.rand(-j, j), y: Utils.lerp(y1, y2, t) + Utils.rand(-j, j) });
                }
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
                this.weaponNameEl = document.getElementById("weapon-name");
                this.enemyCountVal = document.getElementById("enemy-count-val"); this.waveVal = document.getElementById("wave-val"); this.scoreVal = document.getElementById("score-val");
                this.slots = [0, 1, 2, 3].map((i) => document.getElementById(`slot-${i}`));
                this.slotBars = [0, 1, 2, 3].map((i) => document.getElementById(`slot-bar-${i}`));
                this.freshDots = [0, 1, 2, 3].map((i) => document.getElementById(`fresh-${i}`));
                this.slotCoin = document.getElementById("slot-coin"); this.coinCountTxt = document.getElementById("coin-count-txt"); this.coinCdFill = document.getElementById("coin-cd-fill");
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
                if (this.chronoFill && this.chronoRow) {
                    this.chronoFill.style.width = `${Utils.clamp(player.chronoEnergy / player.chronoMax, 0, 1) * 100}%`;
                    this.chronoRow.classList.toggle("active", game.isChronoActive);
                }
                if (this.overdriveBadge) {
                    const on = player.overdriveTimer > 0; this.overdriveBadge.classList.toggle("active", on);
                    if (on) this.odFill.style.width = `${Utils.clamp((player.overdriveTimer / 360) * 100, 0, 100)}%`;
                }

                const tags = ["uzi", "shot", "blade", "rail"];
                if (this.weaponNameEl && player.currentWeapon) this.weaponNameEl.textContent = player.currentWeapon.name;
                for (let i = 0; i < 4; i++) {
                    const w = player.weapons[i], el = this.slots[i], bar = this.slotBars[i], dot = this.freshDots[i];
                    if (!el || !w) continue;
                    const active = player.weaponIndex === i;
                    const primed = w instanceof VoltKatana && (w.iaiReady || (w.comboStep === 2 && w.comboTimer > 0));
                    const fVal = game.styleSystem.freshness[tags[i]];
                    el.classList.toggle("active", active); el.classList.toggle("primed", primed); el.classList.toggle("stale-dim", !active && fVal < 36);
                    if (dot) dot.style.background = fVal >= 66 ? "#4ef595" : (fVal >= 36 ? "#48e8f5" : (fVal >= 12 ? "#ff9c2a" : "#6c7a90"));
                    if (bar) {
                        let pct = 100, col = "#48e8f5";
                        if (w instanceof Uzi) { pct = active ? Math.max(15, (1 - w.heat * 0.45) * 100) : 100; col = player.overdriveTimer > 0 ? "#ffe64d" : "#48e8f5"; }
                        else if (w instanceof Railgun) { pct = Utils.clamp(1 - w.cooldownTimer / w.cooldownTime, 0, 1) * 100; col = pct >= 99.5 ? "#72f5ff" : "#547692"; }
                        else if (w.cooldownTime > 0) { pct = Utils.clamp(1 - w.cooldownTimer / w.cooldownTime, 0, 1) * 100; col = primed ? "#ffe64d" : (pct >= 99.5 ? "#48e8f5" : "#6b7d94"); }
                        bar.style.width = `${pct}%`; bar.style.background = col;
                    }
                }

                // Coin slot
                if (this.slotCoin && this.coinCountTxt && this.coinCdFill) {
                    this.coinCountTxt.textContent = player.coins;
                    this.slotCoin.classList.toggle("ready", player.coins > 0);
                    this.coinCdFill.style.width = player.coins >= player.maxCoins ? "100%" : `${Utils.clamp(1 - player.coinRegenTimer / player.coinRegenMax, 0, 1) * 100}%`;
                }
                // Shrine slot
                if (player.shrine && this.slotShrine && this.shrineCdFill) {
                    const s = player.shrine;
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

                const activeTag = tags[player.weaponIndex];
                const af = ss.getFreshInfo(activeTag);
                this.freshPill.textContent = af.label;
                this.freshPill.className = af.cls;

                // Boss bar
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

        // ================== CYBER COIN (ULTRAKILL-style Midair Ricochet!) ==================
        class CyberCoin {
            constructor(x, y, dx, dy) {
                this.x = x; this.y = y; this.dx = dx; this.dy = dy;
                this.life = 210; this.age = 0; this.hit = false; this.driven = false;
                this.hitList = []; this.radius = 7; this.spin = 0;
            }
            update(ctxObj, ts) {
                this.age += ts; this.life -= ts; this.spin += (this.driven ? 0.8 : 0.28) * ts;
                if (!this.driven) {
                    // Hang gracefully slightly near apex for effortless midair style shots!
                    const grav = Math.abs(this.dy) < 1.8 ? 0.14 : 0.24;
                    this.dy += grav * ts;
                    this.dx *= Math.pow(0.992, ts);
                }
                this.x += this.dx * ts; this.y += this.dy * ts;

                // Driven coin (batted by Katana!) shreds enemies like a supersonic saw
                if (this.driven) {
                    for (const e of ctxObj.game.enemies) {
                        if (e.isDead || e.spawnDelay > 0 || this.hitList.includes(e)) continue;
                        const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
                        if (Utils.dist(this.x, this.y, ex, ey) < Math.max(e.width, e.height) * 0.68 + 12) {
                            this.hitList.push(e);
                            const ang = Math.atan2(this.dy, this.dx);
                            e.takeDamage(125, { x: this.x, y: this.y, angle: ang, weapon: "coin", isElectric: true });
                            ctxObj.game.styleSystem.addPoints(260, "COIN DRIVE", ctxObj, ex, ey - 10, "coin");
                            ctxObj.game.player.heal(12, ctxObj);
                            ctxObj.game.sound.playRicoshot(this.hitList.length);
                            ctxObj.particles.emitShockwave(ex, ey, 58, "#ffe64d", 0.1);
                            ctxObj.particles.emitDirectionalSparks(ex, ey, ang, "#ffe64d", 12, 0.7, 10);
                            ctxObj.game.triggerImpact(5, ex, ey, ang, "parry");
                            // Bounce to next enemy!
                            const next = this._findTarget(ctxObj.game.enemies, this.hitList);
                            if (next && this.hitList.length < 3) {
                                const na = Utils.getAngle(this.x, this.y, next.x + next.width / 2, next.y + next.height / 2);
                                this.dx = Math.cos(na) * 23; this.dy = Math.sin(na) * 23;
                            } else { this.life = 0; }
                            break;
                        }
                    }
                }
                for (const p of ctxObj.level.platforms) {
                    if (this.x > p.x && this.x < p.x + p.width && this.y > p.y && this.y < p.y + p.height) {
                        if (this.driven) { ctxObj.particles.emitExplosion(this.x, this.y, "#ffe64d", 10, 1.1); this.life = 0; }
                        else { this.y = p.y - 5; this.dy = -Math.abs(this.dy) * 0.45; this.dx *= 0.7; }
                        break;
                    }
                }
            }
            _findTarget(enemies, exclude = []) {
                let best = null, bestScore = Infinity;
                for (const e of enemies) {
                    if (e.isDead || e.spawnDelay > 0 || exclude.includes(e)) continue;
                    const d = Utils.dist(this.x, this.y, e.x + e.width / 2, e.y + e.height / 2);
                    const prio = e.typeName === "boss" ? 0.6 : (e.typeName === "phantom" || e.typeName === "drone" ? 0.75 : 1.0);
                    if (d * prio < bestScore) { bestScore = d * prio; best = e; }
                }
                return best;
            }
            draw(ctx) {
                const sweet = this.age >= 10 && this.age <= 55;
                ctx.save(); ctx.translate(this.x, this.y);
                const w = Math.max(2, Math.abs(Math.cos(this.spin)) * 10);
                // Crisp outer glint
                ctx.fillStyle = sweet ? "rgba(255, 240, 110, 0.45)" : "rgba(255, 210, 60, 0.24)";
                ctx.beginPath(); ctx.arc(0, 0, sweet ? 14 : 10, 0, Math.PI * 2); ctx.fill();
                // Coin ellipse
                ctx.fillStyle = "#ffcb2e"; ctx.strokeStyle = "#fff9cc"; ctx.lineWidth = 1.4;
                ctx.beginPath(); ctx.ellipse(0, 0, w * 0.5 + 1.5, 6.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
                if (sweet || this.driven) {
                    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.4;
                    ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(10, 0); ctx.moveTo(0, -10); ctx.lineTo(0, 10); ctx.stroke();
                }
                ctx.restore();
            }
        }

        // ================== WEAPON SYSTEM (Distinct Superpowers + Quick-Swap Cancel!) ==================
        class Weapon {
            constructor(name, tag, cooldownTime, isAuto) {
                this.name = name; this.tag = tag; this.cooldownTime = cooldownTime;
                this.cooldownTimer = 0; this.isAuto = isAuto;
            }
            update(ctxObj, owner, ts = 1.0) { if (this.cooldownTimer > 0) this.cooldownTimer = Math.max(0, this.cooldownTimer - ts); }
            canAttack() { return this.cooldownTimer <= 0; }
            attack() { }
            draw() { }
        }

        // 1. ARC SMG — Soft Magnetic Smart-Lock + Shield Melter + VOLT MARK Primer!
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
                let baseAng = Utils.getAngle(cx, cy, tx, ty);

                // Soft smart-lock magnetism toward Coins OR Enemies inside a 20° cone (makes midair shooting feel AMAZING!)
                let lockTarget = null;
                if (isPlayer) {
                    let bestScore = Infinity;
                    for (const c of ctxObj.game.coins) {
                        const ang = Utils.getAngle(cx, cy, c.x, c.y);
                        const diff = Math.abs(Utils.angleDiff(baseAng, ang));
                        const d = Utils.dist(cx, cy, c.x, c.y);
                        if (diff < 0.36 && d < 520 && d * 0.45 * (0.4 + diff) < bestScore) { bestScore = d * 0.45 * (0.4 + diff); lockTarget = { x: c.x, y: c.y }; }
                    }
                    if (!lockTarget) {
                        for (const e of ctxObj.game.enemies) {
                            if (e.isDead || e.spawnDelay > 0) continue;
                            const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
                            const ang = Utils.getAngle(cx, cy, ex, ey);
                            const diff = Math.abs(Utils.angleDiff(baseAng, ang));
                            const d = Utils.dist(cx, cy, ex, ey);
                            if (diff < 0.34 && d < 560 && d * (0.5 + diff) < bestScore) { bestScore = d * (0.5 + diff); lockTarget = { x: ex, y: ey, entity: e }; }
                        }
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

        // 2. CHRONO SHOTGUN — Hold LMB for Midair Bullet-Time Focus + Charge Tightening + Bomb Punt!
        class Shotgun extends Weapon {
            constructor() {
                super("Chrono Shot", "shot", 38, false);
                this.recoil = 0; this.isCharging = false; this.charge = 0; // 0..1
            }
            update(ctxObj, owner, ts = 1.0) {
                super.update(ctxObj, owner, ts);
                if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - 0.9 * Math.max(0.5, ts));
            }
            handleCharge(ctxObj, owner) {
                const input = ctxObj.input;
                const wantHold = input.mouse.down && this.canAttack() && owner.chronoEnergy > 2;
                if (wantHold) {
                    if (!this.isCharging) {
                        this.isCharging = true; this.charge = 0;
                        ctxObj.game.sound.playChronoEnter();
                    }
                    this.charge = Math.min(1, this.charge + 0.042);
                    owner.chronoEnergy = Math.max(0, owner.chronoEnergy - 1.15);
                    if (owner.chronoEnergy <= 0) this._releaseBlast(ctxObj, owner);
                } else if (this.isCharging) {
                    this._releaseBlast(ctxObj, owner);
                } else if (input.isMousePressed() && this.canAttack()) {
                    input.consumeMousePress();
                    this.charge = 0;
                    this._releaseBlast(ctxObj, owner);
                }
            }
            cancelCharge() { this.isCharging = false; this.charge = 0; }
            _releaseBlast(ctxObj, owner) {
                const ch = this.charge;
                this.isCharging = false; this.charge = 0;
                ctxObj.input.consumeMousePress(); ctxObj.input.consumeMouseRelease();
                this.cooldownTimer = owner.overdriveTimer > 0 ? 22 : this.cooldownTime;
                this.recoil = 10;

                const cx = owner.x + owner.width / 2, cy = owner.y + owner.height / 2;
                const tx = ctxObj.input.mouse.x + ctxObj.camera.renderX, ty = ctxObj.input.mouse.y + ctxObj.camera.renderY;
                const baseAng = Utils.getAngle(cx, cy, tx, ty);
                const mx = cx + Math.cos(baseAng) * 26, my = cy + Math.sin(baseAng) * 26;

                // Focus tightens spread & boosts pellet velocity + damage dramatically!
                const spread = Utils.lerp(0.46, 0.14, ch);
                const pelletCount = ch > 0.45 ? 14 : 11;
                const pelletDmg = Math.round(Utils.lerp(13, 18, ch));
                const token = { styleAwarded: 0, maxStyle: 120 };

                for (let i = 0; i < pelletCount; i++) {
                    const frac = (i / (pelletCount - 1)) - 0.5;
                    const a = baseAng + frac * spread + Utils.rand(-0.025, 0.025);
                    const spd = Utils.rand(17, 23) + ch * 5;
                    const b = new Bullet(mx, my, Math.cos(a) * spd, Math.sin(a) * spd, true, false, 15 + ch * 9);
                    b.radius = 3.2 + ch * 0.8; b.damage = pelletDmg; b.life = 46;
                    b.weaponTag = "shot"; b.blastToken = token; b.isChargedShot = ch > 0.35;
                    b.color = ch > 0.5 ? "#ffe64d" : "#ffae3d";
                    ctxObj.bulletManager.add(b);
                }

                // Punt any Skitterer mines inside close blast cone straight into crowds!
                for (const e of ctxObj.game.enemies) {
                    if (e.typeName !== "skitterer" || e.isDead || e.spawnDelay > 0) continue;
                    const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
                    const d = Utils.dist(cx, cy, ex, ey);
                    const diff = Math.abs(Utils.angleDiff(baseAng, Utils.getAngle(cx, cy, ex, ey)));
                    if (d < 165 && diff < spread * 0.85 + 0.35) {
                        e.punt(Math.cos(baseAng) * 19, Math.sin(baseAng) * 16 - 3, ctxObj);
                    }
                }

                ctxObj.game.stats.shotsFired++;
                ctxObj.game.crosshairBloom = Math.min(28, ctxObj.game.crosshairBloom + 18);
                ctxObj.camera.shake(12 + ch * 7); ctxObj.camera.kick(-Math.cos(baseAng) * (10 + ch * 5), -Math.sin(baseAng) * (7 + ch * 4));
                ctxObj.camera.punchZoom(0.028 + ch * 0.032);
                ctxObj.game.sound.playShotgun(ch);
                ctxObj.game.flashAlpha = Math.max(ctxObj.game.flashAlpha, 0.14 + ch * 0.12);
                ctxObj.game.flashColor = ch > 0.5 ? "#ffe64d" : "#ffaa44";
                ctxObj.particles.emitMuzzle(mx, my, baseAng, ch > 0.5 ? "#fff080" : "#ffae3d", 22 + ch * 8);
                ctxObj.particles.emitDirectionalSparks(mx, my, baseAng, "#ffae3d", 15, spread * 0.9, 11);
                ctxObj.particles.emitSmoke(mx, my, "#8c96a8", 5, 2.2);
                ctxObj.particles.emitShockwave(mx, my, 42 + ch * 26, ch > 0.5 ? "#ffe64d" : "#ffae3d", 0.13);
                ctxObj.particles.emitShellCasing(cx, cy, baseAng, true);
                if (ch > 0.55) ctxObj.game.freezeFrames = Math.max(ctxObj.game.freezeFrames, 3);

                // Rocket-jump recoil!
                owner.dx = Utils.clamp(owner.dx - Math.cos(baseAng) * (10.5 + ch * 3), -16, 16);
                owner.dy = Utils.clamp(owner.dy - Math.sin(baseAng) * (9.8 + ch * 2.5), -15, 11);
                owner.scaleX = 1.26; owner.scaleY = 0.78;
            }
            draw(ctx, owner, tp) {
                const cx = owner.x + owner.width / 2, cy = owner.y + owner.height / 2;
                const ang = Math.atan2(tp.y - cy, tp.x - cx);

                // Live Chrono Focus aim-cone wedge + enemy/coin target lock brackets!
                if (this.isCharging && owner instanceof Player && window.gameInstance) {
                    const spread = Utils.lerp(0.46, 0.14, this.charge);
                    const range = 290 + this.charge * 120;
                    ctx.save();
                    const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, range);
                    grad.addColorStop(0, `rgba(255, 210, 80, ${0.14 + this.charge * 0.16})`);
                    grad.addColorStop(1, "rgba(255, 170, 50, 0)");
                    ctx.fillStyle = grad;
                    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, range, ang - spread / 2, ang + spread / 2); ctx.closePath(); ctx.fill();
                    ctx.strokeStyle = this.charge > 0.55 ? "#ffe64d" : "rgba(255, 200, 90, 0.72)";
                    ctx.lineWidth = 1.4;
                    ctx.beginPath();
                    ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang - spread / 2) * range, cy + Math.sin(ang - spread / 2) * range);
                    ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang + spread / 2) * range, cy + Math.sin(ang + spread / 2) * range);
                    ctx.stroke();

                    // Highlight every enemy/coin inside the blast cone!
                    const g = window.gameInstance;
                    for (const e of g.enemies) {
                        if (e.isDead || e.spawnDelay > 0) continue;
                        const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
                        const d = Utils.dist(cx, cy, ex, ey);
                        const diff = Math.abs(Utils.angleDiff(ang, Utils.getAngle(cx, cy, ex, ey)));
                        if (d < range && diff < spread * 0.6) {
                            const r = Math.max(e.width, e.height) * 0.65 + 4;
                            ctx.strokeStyle = e.voltMarkTimer > 0 ? "#48e8f5" : "#ffe64d";
                            ctx.lineWidth = 2;
                            ctx.strokeRect(ex - r, ey - r, r * 2, r * 2);
                        }
                    }
                    for (const c of g.coins) {
                        const d = Utils.dist(cx, cy, c.x, c.y);
                        const diff = Math.abs(Utils.angleDiff(ang, Utils.getAngle(cx, cy, c.x, c.y)));
                        if (d < range + 40 && diff < spread * 0.7 + 0.08) {
                            ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2;
                            ctx.beginPath(); ctx.arc(c.x, c.y, 14, 0, Math.PI * 2); ctx.stroke();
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

        // 3. VOLT KATANA — Active Bullet/Sniper Deflect + Iai Draw + Volt/Stagger Execute!
        class VoltKatana extends Weapon {
            constructor() {
                super("Volt Katana", "blade", 11, false);
                this.comboStep = 0; this.comboTimer = 0; this.iaiReady = false;
                this.isSwinging = false; this.activeSwingIsSpin = false; this.activeSwingIsIai = false;
                this.swingTimer = 0; this.swingDuration = 10; this.hitboxRange = 88;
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
                    if (this.swingTimer <= 0) { this.isSwinging = false; this.activeSwingIsSpin = false; this.activeSwingIsIai = false; }
                }
            }
            _checkCollisions(ctxObj, owner) {
                const cx = owner.x + owner.width / 2, cy = owner.y + owner.height / 2;
                const isSpin = this.activeSwingIsSpin, isIai = this.activeSwingIsIai;
                const dmg = isIai ? 72 : (isSpin ? 52 : 25);
                const kb = isIai ? 14 : (isSpin ? 13 : 6.5);
                const aimX = ctxObj.input.mouse.x + ctxObj.camera.renderX, aimY = ctxObj.input.mouse.y + ctxObj.camera.renderY;
                const aimAng = Utils.getAngle(cx, cy, aimX, aimY);

                // ANY swing deflects enemy projectiles & sniper beams in front (spin deflects 360°!)
                for (const b of ctxObj.bulletManager.bullets) {
                    if (b.isPlayer || b.isParried) continue;
                    const d = Utils.dist(b.x, b.y, cx, cy);
                    if (d < this.hitboxRange + (isSpin ? 22 : 14) + b.radius) {
                        if (!isSpin && Math.abs(Utils.angleDiff(this.targetAngle, Utils.getAngle(cx, cy, b.x, b.y))) > 1.35) continue;
                        b.isParried = true; b.isPlayer = true; b.isMissile = false; b.target = null;
                        b.weaponTag = "parry"; b.bouncesLeft = 4; b.damage = b.isSniper ? 140 : 85; b.knockback = 13; b.life = 90;
                        b.color = "#ff2d55";
                        // Smart aim toward nearest enemy in cursor cone
                        let refAng = aimAng, bestScore = Infinity;
                        for (const e of ctxObj.game.enemies) {
                            if (e.isDead || e.spawnDelay > 0) continue;
                            const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
                            const ea = Utils.getAngle(b.x, b.y, ex, ey), diff = Math.abs(Utils.angleDiff(aimAng, ea));
                            const ed = Utils.dist(b.x, b.y, ex, ey);
                            if (diff < 0.7 && ed * (0.5 + diff) < bestScore) { bestScore = ed * (0.5 + diff); refAng = ea; }
                        }
                        const spd = Math.max(22, Math.hypot(b.dx, b.dy) * 2.1);
                        b.dx = Math.cos(refAng) * spd; b.dy = Math.sin(refAng) * spd;
                        ctxObj.particles.emitShockwave(b.x, b.y, 76, "#ffffff", 0.11);
                        ctxObj.particles.emitSlash(b.x, b.y, "#ffffff", 82, refAng);
                        ctxObj.game.sound.playParry();
                        ctxObj.game.styleSystem.addPoints(340, "PARRY", ctxObj, b.x, b.y - 12, "parry");
                        owner.heal(18, ctxObj);
                        owner.hasFloorDash = true;
                        owner.chronoEnergy = Math.min(owner.chronoMax, owner.chronoEnergy + 45);
                        this.iaiReady = true; // Next swing is golden Iai Draw!
                        ctxObj.game.triggerHitmarker(true);
                        ctxObj.camera.shake(11); ctxObj.camera.punchZoom(0.045);
                        if (!this.hasParriedThisSwing) { this.hasParriedThisSwing = true; ctxObj.game.triggerImpact(7, b.x, b.y, refAng, "parry"); }
                    }
                }

                // Baseball-bat any airborne CyberCoin into enemies!
                for (const c of ctxObj.game.coins) {
                    if (c.driven) continue;
                    const d = Utils.dist(c.x, c.y, cx, cy);
                    if (d < this.hitboxRange + 18) {
                        if (!isSpin && Math.abs(Utils.angleDiff(this.targetAngle, Utils.getAngle(cx, cy, c.x, c.y))) > 1.35) continue;
                        let targetAng = aimAng;
                        const best = c._findTarget(ctxObj.game.enemies);
                        if (best && Math.abs(Utils.angleDiff(aimAng, Utils.getAngle(c.x, c.y, best.x + best.width / 2, best.y + best.height / 2))) < 0.8) {
                            targetAng = Utils.getAngle(c.x, c.y, best.x + best.width / 2, best.y + best.height / 2);
                        }
                        c.driven = true; c.dx = Math.cos(targetAng) * 24; c.dy = Math.sin(targetAng) * 24; c.life = 80;
                        ctxObj.game.sound.playRicoshot(2);
                        ctxObj.particles.emitShockwave(c.x, c.y, 48, "#ffe64d", 0.14);
                        ctxObj.particles.emitFloatText(c.x, c.y - 12, "COIN DRIVE!", "#ffe64d", 11);
                        owner.hasFloorDash = true;
                    }
                }

                for (const e of ctxObj.game.enemies) {
                    if (this.hitList.includes(e) || e.isDead || e.spawnDelay > 0) continue;
                    const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
                    if (Utils.dist(ex, ey, cx, cy) < this.hitboxRange + Math.max(e.width, e.height) * 0.52) {
                        if (!isSpin && Math.abs(Utils.angleDiff(this.targetAngle, Math.atan2(ey - cy, ex - cx))) >= 1.25) continue;
                        this.hitList.push(e);
                        const cutAng = Math.atan2(ey - cy, ex - cx);

                        // Skitterer safe-punt if slashed on normal swing (doesn't blow up in your face!)
                        if (e.typeName === "skitterer" && !isSpin && e.isCountingDown) {
                            e.punt(Math.cos(cutAng) * 18, Math.sin(cutAng) * 14 - 3, ctxObj, "blade");
                            continue;
                        }

                        const staggered = e.staggerTimer > 0;
                        const finalDmg = staggered ? Math.round(dmg * 2.1) : dmg;
                        const blocked = e.takeDamage(finalDmg, { x: cx, y: cy, angle: cutAng, isMelee: true, isSpin: isSpin || isIai, weapon: "blade" });
                        if (blocked) {
                            // Bounces sword-spammers backward off Juggernaut/Drone shields!
                            owner.dx = -Math.cos(cutAng) * 8.5;
                            owner.dy = Math.min(owner.dy, -3.5);
                            ctxObj.particles.emitFloatText(ex, e.y - 12, "ARMOR", "#48e8f5", 9);
                            ctxObj.camera.shake(4);
                            continue;
                        }

                        if ((isSpin || isIai || staggered) && !this.hasTriggeredIframe) {
                            this.hasTriggeredIframe = true;
                            ctxObj.game.triggerImpact(isIai ? 14 : (staggered ? 11 : 12), ex, ey, cutAng, "katana");
                            owner.iframeTimer = Math.max(owner.iframeTimer, 22);
                            ctxObj.camera.shake(15); ctxObj.camera.punchZoom(0.06);
                        }
                        if (staggered) {
                            e.staggerTimer = 0;
                            ctxObj.game.styleSystem.addPoints(260, "EXECUTE!", ctxObj, ex, ey - 10, "blade");
                            owner.heal(12, ctxObj);
                        }
                        ctxObj.game.sound.playKatanaHit(isSpin || isIai || staggered);
                        ctxObj.game.triggerHitmarker(e.isDead || isSpin || isIai);
                        const kbS = e.typeName === "boss" ? 0.2 : (e.typeName === "juggernaut" ? 0.5 : 1.0);
                        e.dx = Math.cos(cutAng) * kb * kbS; e.dy = Math.sin(cutAng) * kb * kbS - 2.2 * kbS;
                        ctxObj.game.styleSystem.addPoints(isIai ? 110 : (isSpin ? 70 : 32), null, ctxObj, ex, ey, "blade");
                        if (!isSpin && !isIai && !staggered) ctxObj.game.freezeFrames = Math.max(ctxObj.game.freezeFrames, 2);
                        ctxObj.particles.emitDirectionalSparks(ex, ey, cutAng, isIai || isSpin ? "#ffe64d" : "#48e8f5", isSpin ? 12 : 7, 0.9, 10);
                        ctxObj.particles.emitSlash(ex, ey, "#ffffff", isIai ? 110 : (isSpin ? 82 : 52), cutAng + Utils.rand(-0.4, 0.4));
                    }
                }
            }
            attack(ctxObj, owner) {
                const isIai = this.iaiReady;
                this.iaiReady = false;
                const isSpin = !isIai && this.comboStep === 2;
                const lunge = isIai ? 16 : (isSpin ? 10 : 7.5);
                this.swingDuration = isSpin ? 14 : 10;
                this.swingDir = this.comboStep === 1 ? -1 : 1;
                this.cooldownTimer = isSpin ? 24 : 11;
                this.comboTimer = 46;
                this.isSwinging = true; this.activeSwingIsSpin = isSpin; this.activeSwingIsIai = isIai;
                this.swingTimer = this.swingDuration; this.hitList = [];
                this.hasTriggeredIframe = false; this.hasParriedThisSwing = false;

                const cx = owner.x + owner.width / 2, cy = owner.y + owner.height / 2;
                const mx = ctxObj.input.mouse.x + ctxObj.camera.renderX, my = ctxObj.input.mouse.y + ctxObj.camera.renderY;
                this.targetAngle = Math.atan2(my - cy, mx - cx);
                owner.dx += Math.cos(this.targetAngle) * lunge;
                owner.dy += Math.sin(this.targetAngle) * lunge * 0.6;
                ctxObj.game.sound.playKatanaSwing(isSpin || isIai);
                this.slashEffects.push({
                    angle: this.targetAngle, sweep: isSpin ? Math.PI * 2 : (isIai ? 2.9 : 2.35),
                    dir: this.swingDir, radius: isIai ? this.hitboxRange + 18 : this.hitboxRange,
                    life: isSpin || isIai ? 14 : 10, maxLife: isSpin || isIai ? 14 : 10,
                    color: isSpin || isIai ? "#ffe64d" : "#48e8f5", isSpin
                });
                this.comboStep = isIai ? 0 : (this.comboStep + 1) % 3;
            }
            _drawCrescent(ctx, r, thick, s, e, col, alpha) {
                const steps = 16; ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = col; ctx.beginPath();
                for (let i = 0; i <= steps; i++) { const t = i / steps, a = Utils.lerp(s, e, t), ro = r + thick * 0.22 * Math.sin(t * Math.PI); i === 0 ? ctx.moveTo(Math.cos(a) * ro, Math.sin(a) * ro) : ctx.lineTo(Math.cos(a) * ro, Math.sin(a) * ro); }
                for (let i = steps; i >= 0; i--) { const t = i / steps, a = Utils.lerp(s, e, t), ri = r - thick * Math.pow(Math.sin(t * Math.PI), 0.75); ctx.lineTo(Math.cos(a) * ri, Math.sin(a) * ri); }
                ctx.closePath(); ctx.fill(); ctx.restore();
            }
            draw(ctx, owner, tp, hitstopActive = false) {
                const cx = owner.x + owner.width / 2, cy = owner.y + owner.height / 2;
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
                const primed = this.iaiReady || (this.comboStep === 2 && this.comboTimer > 0);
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

        // 4. RAILGUN — Instant Piercing Cyan Beam + Explosive Coin Chain (ULTRAKILL RAILCOIN!)
        class Railgun extends Weapon {
            constructor() { super("Rail", "rail", 92, false); this.recoil = 0; }
            update(ctxObj, owner, ts = 1.0) {
                super.update(ctxObj, owner, ts);
                if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - 1.1 * Math.max(0.5, ts));
            }
            attack(ctxObj, owner) {
                this.cooldownTimer = owner.overdriveTimer > 0 ? 46 : this.cooldownTime;
                this.recoil = 10;
                const cx = owner.x + owner.width / 2, cy = owner.y + owner.height / 2;
                const tx = ctxObj.input.mouse.x + ctxObj.camera.renderX, ty = ctxObj.input.mouse.y + ctxObj.camera.renderY;
                const ang = Utils.getAngle(cx, cy, tx, ty);
                const endX = cx + Math.cos(ang) * 1200, endY = cy + Math.sin(ang) * 1200;
                const wall = Utils.raycastPlatforms(cx, cy, endX, endY, ctxObj.level.platforms);
                const fx = wall ? wall.x : endX, fy = wall ? wall.y : endY;

                // Check if beam hits any airborne CyberCoin!
                let hitCoin = null;
                for (const c of ctxObj.game.coins) {
                    if (Utils.distToSegment(c.x, c.y, cx, cy, fx, fy) < 26) { hitCoin = c; break; }
                }

                if (hitCoin) {
                    ctxObj.particles.emitBeam(cx, cy, hitCoin.x, hitCoin.y, "#ffe64d", 10, 0.04);
                    ctxObj.game.triggerCoinChain(hitCoin, ctxObj, true, 1);
                    ctxObj.game.sound.playRail(true);
                    this.cooldownTimer = Math.round(this.cooldownTimer * 0.5); // Coin hit refunds half CD!
                } else {
                    ctxObj.particles.emitBeam(cx, cy, fx, fy, "#48e8f5", 9, 0.05);
                    ctxObj.game.sound.playRail(false);
                    // Pierce ALL enemies along the beam (even through shields!)
                    for (const e of ctxObj.game.enemies) {
                        if (e.isDead || e.spawnDelay > 0) continue;
                        const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
                        if (Utils.distToSegment(ex, ey, cx, cy, fx, fy) < Math.max(e.width, e.height) * 0.65 + 6) {
                            e.takeDamage(105, { x: cx, y: cy, angle: ang, isRail: true, isElectric: true, weapon: "rail" });
                            ctxObj.particles.emitDirectionalSparks(ex, ey, ang, "#72f5ff", 14, 0.6, 12);
                            ctxObj.particles.emitShockwave(ex, ey, 56, "#48e8f5", 0.1);
                            ctxObj.game.styleSystem.addPoints(140, "PIERCE", ctxObj, ex, ey - 8, "rail");
                            ctxObj.game.triggerHitmarker(true);
                        }
                    }
                    ctxObj.game.triggerImpact(5, cx + Math.cos(ang) * 90, cy + Math.sin(ang) * 90, ang, "katana");
                }
                if (wall) { ctxObj.particles.emitExplosion(fx, fy, "#48e8f5", 10, 1.1); ctxObj.particles.emitDecal(fx, fy, 7, "#03050a"); }
                ctxObj.camera.shake(11); ctxObj.camera.kick(-Math.cos(ang) * 8, -Math.sin(ang) * 5);
                ctxObj.camera.punchZoom(0.032);
                owner.dx = Utils.clamp(owner.dx - Math.cos(ang) * 7.5, -14, 14);
                owner.dy = Utils.clamp(owner.dy - Math.sin(ang) * 5.5, -12, 10);
                ctxObj.game.stats.shotsFired++;
            }
            draw(ctx, owner, tp) {
                const cx = owner.x + owner.width / 2, cy = owner.y + owner.height / 2;
                const ang = Math.atan2(tp.y - cy, tp.x - cx);
                ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang); if (Math.abs(ang) > Math.PI / 2) ctx.scale(1, -1);
                ctx.translate(12 - (this.recoil / 10) * 8, 0);
                const ready = this.cooldownTimer <= 0;
                ctx.fillStyle = "#181d2b"; ctx.fillRect(-8, -4, 16, 8);
                ctx.fillStyle = "#3e4b64"; ctx.fillRect(8, -4.5, 22, 3); ctx.fillRect(8, 1.5, 22, 3);
                ctx.fillStyle = ready ? "#72f5ff" : "#3a5068"; ctx.fillRect(4, -1.5, ready ? 26 : 26 * (1 - this.cooldownTimer / this.cooldownTime), 3);
                ctx.restore();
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

        // ================== PLAYER (100 HP Glass Cannon + Push-Forward Healing + Chrono + Coins!) ==================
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

                // Chrono Slow-Mo Energy (~1.8s full bar)
                this.chronoMax = 110; this.chronoEnergy = 110;
                // Cyber Coins (up to 3 rapid tossing coins!)
                this.maxCoins = 3; this.coins = 3; this.coinRegenTimer = 0; this.coinRegenMax = 140;

                this.scarf = []; for (let i = 0; i < 6; i++) this.scarf.push({ x: this.x + 12 - i * 4, y: this.y + 10 });
                this.weapons = [new Uzi(), new Shotgun(), new VoltKatana(), new Railgun()];
                this.weaponIndex = 0; this.currentWeapon = this.weapons[0];
                this.shrine = new MalevolentShrine(this);
            }
            get dashes() { return (this.hasFloorDash ? 1 : 0) + (this.hasCooldownDash ? 1 : 0); }
            heal(amount, ctxObj = null) {
                if (this.isDead || amount <= 0) return;
                const before = this.health;
                this.health = Math.min(this.maxHealth, this.health + amount);
                if (ctxObj && this.health > before + 3) {
                    ctxObj.particles.emitDirectionalSparks(this.x + 12, this.y + 12, -Math.PI / 2, "#4ef595", 4, 0.8, 4.5);
                }
            }
            takeDamage(amount) {
                if (this.iframeTimer > 0 || this.hurtIframeTimer > 0 || this.isDashing || this.isDead) return false;
                const actual = this.overdriveTimer > 0 ? Math.round(amount * 0.55) : amount;
                super.takeDamage(actual);
                this.hurtIframeTimer = 30; // Generous grace so one slip never double-deletes 100 HP
                this.hitFlashTimer = 6; this.scaleX = 1.3; this.scaleY = 0.74;
                const g = window.gameInstance;
                if (g) { g.sound.playHurt(); g.camera.shake(10); g.hurtFlash = Math.min(0.6, g.hurtFlash + 0.42); }
                return false;
            }
            _swapWeapon(index, ctxObj) {
                const next = ((index % this.weapons.length) + this.weapons.length) % this.weapons.length;
                if (next === this.weaponIndex) return;
                // Cancel Shotgun charge if switching away
                if (this.currentWeapon instanceof Shotgun && this.currentWeapon.isCharging) this.currentWeapon.cancelCharge();
                this.weaponIndex = next;
                this.currentWeapon = this.weapons[next];
                // Quick-Swap Cancel: trims weapon recovery so Doom/ULTRAKILL swapping feels silky!
                if (this.currentWeapon.cooldownTimer > 0 && !(this.currentWeapon instanceof Railgun)) {
                    this.currentWeapon.cooldownTimer = Math.min(this.currentWeapon.cooldownTimer, 4);
                }
                ctxObj.game.sound.playWeaponSwap();
                this.scaleX = 1.1; this.scaleY = 0.92;
            }
            _tossCoin(ctxObj) {
                if (this.coins <= 0) return;
                this.coins--;
                if (this.coinRegenTimer <= 0) this.coinRegenTimer = this.coinRegenMax;
                const cx = this.x + this.width / 2, cy = this.y + 8;
                const aimX = ctxObj.input.mouse.x + ctxObj.camera.renderX, aimY = ctxObj.input.mouse.y + ctxObj.camera.renderY;
                const ang = Utils.getAngle(cx, cy, aimX, aimY);
                // Inherits player momentum so it naturally floats right in your aim arc mid-jump!
                const cdx = this.dx * 0.58 + Math.cos(ang) * 5.2;
                const cdy = Math.min(-4.5, this.dy * 0.35 + Math.sin(ang) * 4.2 - 5.2);
                ctxObj.game.coins.push(new CyberCoin(cx, cy, cdx, cdy));
                ctxObj.game.sound.playCoinToss();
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

                // Passive Chrono & Coin recharge
                if (!(this.currentWeapon instanceof Shotgun && this.currentWeapon.isCharging)) {
                    this.chronoEnergy = Math.min(this.chronoMax, this.chronoEnergy + 0.36);
                }
                if (this.coins < this.maxCoins) {
                    this.coinRegenTimer--;
                    if (this.coinRegenTimer <= 0) { this.coins++; this.coinRegenTimer = this.coins < this.maxCoins ? this.coinRegenMax : 0; }
                }

                this.updateAnimation(ts);
                this._handleInput(ctxObj);
                this._handlePhysics(ctxObj, ts);
                this._updateScarf(ctxObj.game.time, ts);
                this._checkWorldBounds();
                this.checkDeathAndRespawn(ctxObj);

                // Tick ALL weapon cooldowns subtly in background so swapped Railgun keeps charging!
                for (const w of this.weapons) w.update(ctxObj, this, w === this.currentWeapon ? Math.max(0.55, ts) : ts);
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
                if (input.consumePress("e")) this._swapWeapon(this.weaponIndex + 1, ctxObj);
                if (input.consumePress("q")) this._swapWeapon(this.weaponIndex - 1, ctxObj);
                const wd = input.consumeWheel(); if (wd !== 0) this._swapWeapon(this.weaponIndex + wd, ctxObj);
                if (input.consumePress("1")) this._swapWeapon(0, ctxObj);
                if (input.consumePress("2")) this._swapWeapon(1, ctxObj);
                if (input.consumePress("3")) this._swapWeapon(2, ctxObj);
                if (input.consumePress("4")) this._swapWeapon(3, ctxObj);
                if (input.consumeRightPress()) this._tossCoin(ctxObj);
                if (input.consumePress("g")) this.shrine.activate(ctxObj);

                if (input.mouse.hasMoved && Math.abs(this.dx) < 0.6 && !this.isDashing) {
                    this.facing = (input.mouse.x + ctxObj.camera.renderX) >= this.x + 12 ? "right" : "left";
                }
                if (this.onGround) this.coyoteTimer = Config.PHYSICS.COYOTE_FRAMES; else if (this.coyoteTimer > 0) this.coyoteTimer--;
                if (this.onWall && !this.onGround) { this.wallCoyoteTimer = Config.PHYSICS.WALL_COYOTE_FRAMES; this.lastWallDir = this.onWall; } else if (this.wallCoyoteTimer > 0) this.wallCoyoteTimer--;
                if (!input.anyDown(["w", "space", "arrowup"]) && this.dy < -3.2 && !this.isDashing) this.dy *= Config.PHYSICS.JUMP_CUTOFF;
                if ((input.isPressed("shift") || input.isPressed("k")) && this.dashes > 0 && !this.isDashing) { input.consumeAnyPress(["shift", "k"]); this._startDash(ctxObj, input); }

                if (this.currentWeapon instanceof Shotgun) {
                    this.currentWeapon.handleCharge(ctxObj, this);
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
                const cap = Config.PHYSICS.RUN_SPEED * (this.overdriveTimer > 0 ? 1.32 : 1.0);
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
                    const wx = s === "left" ? this.x : this.x + 24;
                    ctxObj.particles.emitDust(wx, this.y + 12, 6, s === "left" ? 1 : -1);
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
                this.pulse += 0.12 * ts;
                ctxObj.physics.applyGravity(this, false, ts); ctxObj.physics.applyFriction(this, ts);
                const wg = this.onGround; ctxObj.physics.resolveCollisions(this, ts);
                if (this.onGround && !wg && this.bounceCount < 2) { this.dy = -3.2 / (this.bounceCount + 1); this.bounceCount++; }
                const p = ctxObj.game.player;
                if (!p.isDead) {
                    const d = Utils.dist(this.x + 7, this.y + 7, p.x + 12, p.y + 12);
                    if (d < 210) { const a = Utils.getAngle(this.x + 7, this.y + 7, p.x + 12, p.y + 12), pull = (7 * (1 - d / 210) + 1.8) * ts; this.dx += Math.cos(a) * pull * 0.45; this.dy += Math.sin(a) * pull * 0.45; }
                    if (Utils.checkAABB(this, p)) {
                        this.markedForDeletion = true; p.heal(28, ctxObj);
                        ctxObj.game.sound.playPickup(false);
                        ctxObj.particles.emitShockwave(this.x + 7, this.y + 7, 32, "#4ef595", 0.12);
                        ctxObj.particles.emitFloatText(this.x + 7, this.y - 6, "+28 HP", "#4ef595", 10);
                    }
                }
            }
            draw(ctx) {
                ctx.save(); ctx.translate(this.x + 7, this.y + 7 + Math.sin(this.pulse) * 2.5);
                ctx.fillStyle = "rgba(78,245,149,0.22)"; ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = "#111b19"; ctx.strokeStyle = "#4ef595"; ctx.lineWidth = 1.6; ctx.fillRect(-7, -7, 14, 14); ctx.strokeRect(-7, -7, 14, 14);
                ctx.fillStyle = "#4ef595"; ctx.fillRect(-1.5, -4.5, 3, 9); ctx.fillRect(-4.5, -1.5, 9, 3);
                ctx.restore();
            }
        }
        class OverdrivePacket extends Entity {
            constructor(x, y) { super(x, y, 14, 14, "#ffe64d"); this.dx = Utils.rand(-2.4, 2.4); this.dy = Utils.rand(-5, -8); this.bounceCount = 0; this.pulse = Math.random() * 6; }
            update(ctxObj, ts) {
                this.pulse += 0.13 * ts;
                ctxObj.physics.applyGravity(this, false, ts); ctxObj.physics.applyFriction(this, ts);
                const wg = this.onGround; ctxObj.physics.resolveCollisions(this, ts);
                if (this.onGround && !wg && this.bounceCount < 2) { this.dy = -3.4 / (this.bounceCount + 1); this.bounceCount++; }
                const p = ctxObj.game.player;
                if (!p.isDead) {
                    const d = Utils.dist(this.x + 7, this.y + 7, p.x + 12, p.y + 12);
                    if (d < 210) { const a = Utils.getAngle(this.x + 7, this.y + 7, p.x + 12, p.y + 12), pull = (7 * (1 - d / 210) + 1.8) * ts; this.dx += Math.cos(a) * pull * 0.45; this.dy += Math.sin(a) * pull * 0.45; }
                    if (Utils.checkAABB(this, p)) {
                        this.markedForDeletion = true; p.overdriveTimer = 360; p.chronoEnergy = p.chronoMax; p.coins = p.maxCoins;
                        ctxObj.game.sound.playPickup(true);
                        ctxObj.game.styleSystem.addPoints(300, "OVERDRIVE", ctxObj, this.x + 7, this.y - 10);
                        ctxObj.particles.emitShockwave(this.x + 7, this.y + 7, 88, "#ffe64d", 0.08);
                        ctxObj.game.flashAlpha = 0.2; ctxObj.game.flashColor = "#ffe64d";
                        ctxObj.camera.shake(6); ctxObj.camera.punchZoom(0.035);
                    }
                }
            }
            draw(ctx) {
                ctx.save(); ctx.translate(this.x + 7, this.y + 7 + Math.sin(this.pulse) * 3);
                ctx.fillStyle = "rgba(255,230,77,0.2)"; ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill();
                ctx.rotate(this.pulse * 0.8); ctx.fillStyle = "#ffe64d"; ctx.fillRect(-6, -6, 12, 12); ctx.fillStyle = "#fff"; ctx.fillRect(-2.5, -2.5, 5, 5);
                ctx.restore();
            }
        }

        // ================== ENEMIES (With Volt Marks, Stagger, Shields & Counterplay!) ==================
        class BaseEnemy extends Actor {
            constructor(x, y, w, h, color, health, typeName = "grunt") {
                super(x, y, w, h, color, health);
                this.typeName = typeName; this.hasEyes = true; this.eyeColor = "#24030c"; this.showHealthBar = true;
                this.spawnDelay = 28; this.spawnMax = 28;
                this.shootTimer = 28 + Math.random() * 24; this.moveDir = 0; this.jumpCooldown = 0;
                this.telegraphTimer = 0; this.speedMult = 0.65; this.isFlying = false; this.wasOnGround = false;
                this.voltStacks = 0; this.voltMarkTimer = 0; // Applied by Arc SMG (1)
                this.staggerTimer = 0; // Applied by Shotgun (2) or Shield Break
                this.shield = 0; this.maxShield = 0; this.shieldBreakTimer = 0;
            }
            triggerOverload(ctxObj) {
                this.voltMarkTimer = 0; this.voltStacks = 0;
                const cx = this.x + this.width / 2, cy = this.y + this.height / 2;
                ctxObj.particles.emitShockwave(cx, cy, 120, "#48e8f5", 0.085);
                ctxObj.particles.emitExplosion(cx, cy, "#72f5ff", 16, 1.3);
                ctxObj.game.sound.playOverload();
                ctxObj.game.styleSystem.addPoints(160, "OVERLOAD!", ctxObj, cx, this.y - 12, "uzi");
                ctxObj.game.player.heal(8, ctxObj);
                ctxObj.camera.shake(7);
                // Chain lightning jumps to up to 3 nearby enemies!
                const nearby = ctxObj.game.enemies
                    .filter((o) => o !== this && !o.isDead && o.spawnDelay <= 0 && Utils.dist(cx, cy, o.x + o.width / 2, o.y + o.height / 2) < 220)
                    .sort((a, b) => Utils.dist(cx, cy, a.x, a.y) - Utils.dist(cx, cy, b.x, b.y))
                    .slice(0, 3);
                for (const o of nearby) {
                    const ox = o.x + o.width / 2, oy = o.y + o.height / 2;
                    ctxObj.particles.emitArc(cx, cy, ox, oy, "#48e8f5", 0.075);
                    o.takeDamage(46, { x: cx, y: cy, isOverload: true, isElectric: true });
                }
                super.takeDamage(48);
            }
            takeDamage(amount, hitInfo = null) {
                if (this.isDead || this.spawnDelay > 0) return false;
                const g = window.gameInstance;
                // Apply Freshness bonus from active weapon!
                if (g && hitInfo && hitInfo.weapon) {
                    amount = Math.round(amount * g.styleSystem.getDmgMult(hitInfo.weapon));
                }
                // Drone / Boss energy shield absorbs non-electric/non-rail hits slightly, MELTS to Arc SMG / Rail!
                if (this.shield > 0 && !(hitInfo && hitInfo.isRail)) {
                    if (hitInfo && hitInfo.isMelee && !(hitInfo.isSpin)) {
                        if (g) g.sound.playShieldBlock();
                        return true;
                    }
                    const sDmg = (hitInfo && hitInfo.isElectric) ? amount * 2.2 : amount * 0.85;
                    this.shield -= sDmg;
                    this.hitFlashTimer = 3;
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

                // Volt Mark primer + detonation synergy!
                if (g && hitInfo && !hitInfo.isOverload) {
                    if (hitInfo.weapon === "uzi") {
                        this.voltStacks++;
                        if (this.voltStacks >= 2) this.voltMarkTimer = 300;
                    } else if (this.voltMarkTimer > 0 && (hitInfo.weapon === "shot" || hitInfo.weapon === "blade" || hitInfo.weapon === "rail" || hitInfo.weapon === "coin")) {
                        this.triggerOverload(g.context);
                    }
                }
                // Shotgun stagger window invites aggressive Blade execute!
                if (hitInfo && hitInfo.isChargedShot && this.typeName !== "boss") {
                    this.staggerTimer = Math.max(this.staggerTimer, 110);
                }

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
                if (this.shieldBreakTimer > 0) {
                    this.shieldBreakTimer -= ts;
                    if (this.shieldBreakTimer <= 0 && this.maxShield > 0) this.shield = this.maxShield;
                }
                this.displayHealth = Utils.lerp(this.displayHealth, Math.max(0, this.health), 0.12);
                if (this.staggerTimer <= 0) this._think(ctxObj, ts);
                else this.moveDir = 0;
                this._applyMovement(ctxObj, ts);
                this.updateAnimation(ts);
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
            _hasLoS(target, plats) {
                return !plats.some((p) => Utils.lineIntersectsRect({ x: this.x + this.width / 2, y: this.y + this.height / 2 }, { x: target.x + target.width / 2, y: target.y + target.height / 2 }, p));
            }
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

        // 1. GRUNT — Mobile Burst Skirmisher (dodge-back, crisp parryable bursts)
        class GruntEnemy extends BaseEnemy {
            constructor(x, y) { super(x, y, 24, 24, Config.COLORS.GRUNT, 68, "grunt"); this.currentWeapon = new Uzi(); this.burstCount = 0; this.burstTimer = 0; this.windupTimer = 0; this.speedMult = 0.58; this.stateTimer = 0; }
            _think(ctxObj, ts) {
                const p = ctxObj.game.player; if (p.isDead) return;
                const cx = this.x + 12, cy = this.y + 12, px = p.x + 12, py = p.y + 12, d = Utils.dist(cx, cy, px, py);
                if (d < 145) {
                    this.moveDir = px < cx ? 0.95 : -0.95;
                    if (this.onGround && Math.random() < 0.03 * ts && this.jumpCooldown <= 0) { this.dy = Config.PHYSICS.JUMP_POWER * 0.72; this.jumpCooldown = 34; }
                } else if (d > 330) { this.moveDir = px < cx ? -1 : 1; this._handleObstacles(ctxObj, p); }
                else { if ((this.stateTimer -= ts) <= 0) { this.moveDir = Math.random() > 0.5 ? 0.55 : -0.55; this.stateTimer = 42 + Math.random() * 38; } }

                if (this.windupTimer > 0) {
                    this.windupTimer -= ts; this.telegraphTimer = this.windupTimer;
                    if (this.windupTimer <= 0) { this.burstCount = 3; this.burstTimer = 0; }
                    return;
                }
                if (this.burstCount > 0) {
                    if ((this.burstTimer -= ts) <= 0) {
                        const ang = Utils.getAngle(cx, cy, px, py) + Utils.rand(-0.04, 0.04);
                        const mx = cx + Math.cos(ang) * 18, my = cy + Math.sin(ang) * 18;
                        const b = new Bullet(mx, my, Math.cos(ang) * 8.4, Math.sin(ang) * 8.4, false, false);
                        b.damage = 14; b.radius = 5.4; b.color = "#ff4e78";
                        ctxObj.bulletManager.add(b);
                        ctxObj.particles.emitMuzzle(mx, my, ang, "#ff7b9a", 9);
                        this.currentWeapon.recoil = 4; ctxObj.game.sound.playGruntShot();
                        this.burstCount--; this.burstTimer = 7;
                    }
                } else if (this.shootTimer <= 0 && d < 520 && this._hasLoS(p, ctxObj.level.platforms)) {
                    this.windupTimer = 15; this.shootTimer = 58 + Math.random() * 28;
                }
            }
        }

        // 2. DRONE — Shielded Sky-Battery (Shield blocks sword, MELTS to Arc SMG, EMP-marks on death!)
        class DroneEnemy extends BaseEnemy {
            constructor(x, y) {
                super(x, y, 22, 22, Config.COLORS.DRONE, 52, "drone");
                this.isFlying = true; this.hoverAngle = Math.random() * Math.PI * 2; this.ringAngle = 0;
                this.slowSpeed = 2.2; this.safeDistance = 210; this.chargeTimer = 0;
                this.maxShield = 36; this.shield = 36;
            }
            die(ctxObj, hitInfo = null) {
                if (this.isDead) return;
                // EMP pop on Drone death Volt-Marks nearby enemies!
                if (ctxObj) {
                    const cx = this.x + 11, cy = this.y + 11;
                    ctxObj.particles.emitShockwave(cx, cy, 145, "#48e8f5", 0.08);
                    for (const o of ctxObj.game.enemies) {
                        if (o === this || o.isDead || o.spawnDelay > 0) continue;
                        if (Utils.dist(cx, cy, o.x + o.width / 2, o.y + o.height / 2) < 155) {
                            o.voltMarkTimer = 300; o.voltStacks = 2;
                            ctxObj.particles.emitArc(cx, cy, o.x + o.width / 2, o.y + o.height / 2, "#48e8f5", 0.09);
                        }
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
                            b.isPlasma = true; b.radius = 5.8; b.damage = 15; b.color = "#48e8f5";
                            ctxObj.bulletManager.add(b);
                        }
                        ctxObj.particles.emitMuzzle(cx, cy, ba, "#a6fbff", 11); ctxObj.game.sound.playLaser();
                        this.shootTimer = 74 + Math.random() * 24;
                    }
                } else if (this.shootTimer <= 0 && d < 540 && this._hasLoS(p, ctxObj.level.platforms)) this.chargeTimer = 18;
            }
            drawCustom(ctx, rs, tp, isHitstop) {
                const cx = this.x + 11, cy = this.y + 11;
                ctx.save(); ctx.translate(cx, cy); ctx.rotate(this.tilt);
                // Translucent energy bubble if shielded
                if (this.shield > 0 && !isHitstop) {
                    ctx.fillStyle = "rgba(72,232,245,0.12)"; ctx.strokeStyle = "rgba(72,232,245,0.72)"; ctx.lineWidth = 1.6;
                    ctx.beginPath(); ctx.arc(0, 0, 19, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
                }
                ctx.save(); ctx.rotate(this.ringAngle);
                ctx.strokeStyle = isHitstop ? "#fff" : (this.chargeTimer > 0 ? "#fff" : "#48e8f5"); ctx.lineWidth = 2;
                for (let i = 0; i < 3; i++) { const s = (Math.PI * 2 / 3) * i; ctx.beginPath(); ctx.arc(0, 0, 15, s, s + 1.0); ctx.stroke(); }
                ctx.restore();
                ctx.fillStyle = isHitstop ? "#000" : (this.hitFlashTimer > 0 ? "#fff" : "#0e1c2b");
                ctx.strokeStyle = isHitstop ? "#fff" : "#48e8f5"; ctx.lineWidth = 1.8;
                ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(11, 0); ctx.lineTo(0, 11); ctx.lineTo(-11, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
                const ea = Math.atan2((tp ? tp.y : cy) - cy, (tp ? tp.x : cx) - cx);
                ctx.fillStyle = this.chargeTimer > 0 ? "#fff" : "#ff2d55";
                ctx.beginPath(); ctx.arc(Math.cos(ea) * 3, Math.sin(ea) * 3, this.chargeTimer > 0 ? 4.8 : 3.3, 0, Math.PI * 2); ctx.fill();
                ctx.restore();
                if (this.showHealthBar && !isHitstop) rs._drawHealthBar(this);
            }
        }

        // 3. JUGGERNAUT — Shield Bull-Charger (Front riot shield + exposed back weakpoint!)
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
                // Vulnerable back reactor core takes 2x CRIT!
                let hitFront = false, hitBack = false;
                if (hitInfo && hitInfo.angle !== undefined) {
                    const cosA = Math.cos(hitInfo.angle);
                    hitFront = (this.facing === "right" && cosA < -0.15) || (this.facing === "left" && cosA > 0.15);
                    hitBack = (this.facing === "right" && cosA > 0.15) || (this.facing === "left" && cosA < -0.15);
                }
                if (hitBack && !hitInfo.isOverload) {
                    amount = Math.round(amount * 2.0);
                    if (g) g.particles.emitFloatText(this.x + 18, this.y - 10, "CRIT!", "#ff4769", 10);
                }
                if (this.shieldUp && hitFront && !(hitInfo && hitInfo.isRail)) {
                    if (hitInfo && hitInfo.isElectric) {
                        // Arc SMG (1) SHATTERS Juggernaut riot shield!
                        this.shieldDownTimer = 240; this.shieldUp = false; this.staggerTimer = 140;
                        if (g) {
                            g.sound.playShieldBreak(); g.camera.shake(10);
                            g.particles.emitShards(this.x + 18, this.y + 18, "#48e8f5", 14, 0, -2);
                            g.styleSystem.addPoints(260, "SHIELD BREAK", g.context, this.x + 18, this.y - 12, hitInfo.weapon);
                            g.player.chronoEnergy = Math.min(g.player.chronoMax, g.player.chronoEnergy + 35);
                        }
                    } else {
                        this.shieldFlash = 8;
                        if (g) {
                            const sx = this.x + (this.facing === "right" ? 38 : -2);
                            g.particles.emitDirectionalSparks(sx, this.y + 18, this.facing === "right" ? 0 : Math.PI, "#48e8f5", 7, 0.9, 6);
                            g.sound.playShieldBlock();
                        }
                        if (hitInfo && hitInfo.isMelee) return true; // Bounce blade spammer back!
                        amount = Math.max(1, Math.round(amount * 0.2));
                    }
                }
                return super.takeDamage(amount, hitInfo);
            }
            _think(ctxObj, ts) {
                if (this.shieldFlash > 0) this.shieldFlash--;
                if (this.shieldDownTimer > 0) { this.shieldDownTimer -= ts; if (this.shieldDownTimer <= 0) this.shieldUp = true; }
                const p = ctxObj.game.player; if (p.isDead) return;
                const cx = this.x + 18, cy = this.y + 18, px = p.x + 12, py = p.y + 12, d = Utils.dist(cx, cy, px, py);

                if (this.chargeWindup > 0) {
                    this.chargeWindup -= ts; this.moveDir = 0; this.scaleX = 1.2; this.scaleY = 0.82;
                    if (this.chargeWindup <= 0) { this.chargeTimer = 26; ctxObj.game.sound.playBossRoar(); }
                    return;
                }
                if (this.chargeTimer > 0) {
                    this.chargeTimer -= ts;
                    this.dx = (this.facing === "right" ? 1 : -1) * 11.5;
                    if (Utils.checkAABB(this, p)) p.takeDamage(24);
                    if (this.onWall) { this.chargeTimer = 0; this.staggerTimer = 75; ctxObj.camera.shake(10); }
                    return;
                }
                const desired = px < cx ? "left" : "right";
                if (desired !== this.facing) {
                    if (this.turnTimer <= 0) { this.turnTimer = 28; this.targetFacing = desired; }
                    this.turnTimer -= ts; this.moveDir = this.facing === "right" ? 0.16 : -0.16;
                    if (this.turnTimer <= 0) this.facing = this.targetFacing;
                } else { this.turnTimer = 0; this.moveDir = this.facing === "left" ? -1 : 1; }
                this._handleObstacles(ctxObj, p);

                if (this.chargeCooldown > 0) this.chargeCooldown -= ts;
                if (d < 340 && Math.abs(py - cy) < 55 && this.onGround && this.chargeCooldown <= 0) {
                    this.chargeWindup = 26; this.chargeCooldown = 190; this.telegraphTimer = 26; return;
                }
                if (this.shotWindup > 0) {
                    this.shotWindup -= ts;
                    if (this.shotWindup <= 0) {
                        const a = Utils.getAngle(cx, cy, px, py);
                        for (let i = -2; i <= 2; i++) {
                            const b = new Bullet(cx + Math.cos(a) * 20, cy + Math.sin(a) * 20, Math.cos(a + i * 0.14) * 8, Math.sin(a + i * 0.14) * 8, false, false);
                            b.damage = 14; b.radius = 5.4; b.color = "#ff8c24"; ctxObj.bulletManager.add(b);
                        }
                        ctxObj.game.sound.playShotgun(0); ctxObj.camera.shake(3.5);
                    }
                } else if (this.shootTimer <= 0 && d < 420 && this._hasLoS(p, ctxObj.level.platforms)) {
                    this.shotWindup = 18; this.shootTimer = 115 + Math.random() * 26;
                }
            }
            drawCustom(ctx, rs, tp, isHitstop) {
                const cx = this.x + 18, cy = this.y + 36;
                // Bull-charge floor danger streak!
                if (this.chargeWindup > 0 && !isHitstop) {
                    const dir = this.facing === "right" ? 1 : -1;
                    ctx.save(); ctx.fillStyle = "rgba(255,45,85,0.22)";
                    ctx.fillRect(dir > 0 ? cx : cx - 260, cy - 30, 260, 30);
                    ctx.strokeStyle = "#ff2d55"; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
                    ctx.beginPath(); ctx.moveTo(cx, cy - 15); ctx.lineTo(cx + dir * 260, cy - 15); ctx.stroke();
                    ctx.restore();
                }
                ctx.save(); ctx.translate(cx, cy); ctx.scale(this.scaleX, this.scaleY); ctx.translate(0, -18);
                ctx.fillStyle = isHitstop ? "#000" : (this.hitFlashTimer > 0 ? "#fff" : "#1d1a1a");
                ctx.strokeStyle = isHitstop ? "#fff" : "#ff8c24"; ctx.lineWidth = 1.6;
                ctx.fillRect(-18, -18, 36, 36); ctx.strokeRect(-18, -18, 36, 36);
                ctx.fillStyle = isHitstop ? "#000" : "#ff8c24"; ctx.fillRect(-21, -20, 10, 11); ctx.fillRect(11, -20, 10, 11);
                // Bright crimson back reactor weakpoint (2x CRIT!)
                if (!isHitstop) { ctx.fillStyle = "#ff2d55"; ctx.fillRect(this.facing === "right" ? -19 : 14, -9, 5, 18); }
                ctx.fillStyle = this.shotWindup > 0 ? "#fff" : "#ffd266"; ctx.fillRect(this.facing === "right" ? 4 : -13, -6, 9, 4);
                if (this.shieldUp) {
                    const sx = this.facing === "right" ? 20 : -24;
                    ctx.fillStyle = this.shieldFlash > 0 ? "rgba(255,255,255,0.85)" : "rgba(72,232,245,0.36)";
                    ctx.strokeStyle = this.shieldFlash > 0 ? "#fff" : "#48e8f5"; ctx.lineWidth = 2.2;
                    ctx.fillRect(sx, -22, 4, 44); ctx.strokeRect(sx, -22, 4, 44);
                }
                ctx.restore();
                if (this.showHealthBar && !isHitstop) rs._drawHealthBar(this);
            }
        }

        // 4. PHANTOM — Parryable Lock-On Sniper Duelist
        class PhantomEnemy extends BaseEnemy {
            constructor(x, y) {
                super(x, y, 20, 20, Config.COLORS.PHANTOM, 66, "phantom");
                this.teleportCooldown = 580 + Math.random() * 180; this.damageWarpCooldown = 0;
                this.speedMult = 0.38; this.safeDistance = 320; this.sniperAimTimer = 0; this.sniperAimMax = 72;
                this.lockFrames = 22; this.targetLockAngle = 0; this.laserEnd = { x, y };
            }
            takeDamage(amount, hitInfo = null) {
                const blocked = super.takeDamage(amount, hitInfo);
                if (hitInfo && (hitInfo.weapon === "coin" || hitInfo.isRail)) this.sniperAimTimer = 0; // Interrupt!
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
                    const prev = this.sniperAimTimer;
                    this.sniperAimTimer -= ts;
                    if (this.sniperAimTimer > this.lockFrames) this.targetLockAngle = Utils.getAngle(cx, cy, px, py);
                    const ex = cx + Math.cos(this.targetLockAngle) * 900, ey = cy + Math.sin(this.targetLockAngle) * 900;
                    const wh = Utils.raycastPlatforms(cx, cy, ex, ey, ctxObj.level.platforms);
                    this.laserEnd = wh ? { x: wh.x, y: wh.y } : { x: ex, y: ey };
                    if (prev > this.lockFrames && this.sniperAimTimer <= this.lockFrames) ctxObj.game.sound.playSniperCharge(0.95);
                    if (this.sniperAimTimer <= 0) {
                        const beam = new Bullet(cx, cy, Math.cos(this.targetLockAngle) * 19, Math.sin(this.targetLockAngle) * 19, false, false);
                        beam.isSniper = true; beam.damage = 28; beam.radius = 6; beam.color = "#ff3be8";
                        ctxObj.bulletManager.add(beam);
                        ctxObj.particles.emitBeam(cx, cy, this.laserEnd.x, this.laserEnd.y, "#e048ff", 5.5, 0.055);
                        ctxObj.camera.shake(7); ctxObj.game.sound.playSniper(); this.shootTimer = 85;
                    }
                } else if (this.shootTimer <= 0 && d < 680 && this._hasLoS(p, ctxObj.level.platforms)) {
                    this.sniperAimTimer = this.sniperAimMax; this.targetLockAngle = Utils.getAngle(cx, cy, px, py);
                }
            }
            drawCustom(ctx, rs, tp, isHitstop) {
                const cx = this.x + 10, cy = this.y + 10;
                if (this.sniperAimTimer > 0 && !isHitstop) {
                    const locked = this.sniperAimTimer <= this.lockFrames;
                    ctx.save(); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(this.laserEnd.x, this.laserEnd.y);
                    ctx.strokeStyle = locked ? (Math.floor(this.sniperAimTimer) % 4 < 2 ? "#ffffff" : "#ff45ea") : "rgba(196,90,255,0.58)";
                    ctx.lineWidth = locked ? 2.5 : 1.1; if (!locked) ctx.setLineDash([7, 6]); ctx.stroke(); ctx.restore();
                }
                ctx.save(); ctx.translate(cx, cy);
                ctx.fillStyle = isHitstop ? "#000" : (this.hitFlashTimer > 0 ? "#fff" : "#1a0826");
                ctx.strokeStyle = isHitstop ? "#fff" : "#c45aff"; ctx.lineWidth = 1.6;
                ctx.fillRect(-10, -10, 20, 20); ctx.strokeRect(-10, -10, 20, 20);
                ctx.fillStyle = this.sniperAimTimer > 0 && this.sniperAimTimer <= this.lockFrames ? "#fff" : "#ff45ea";
                ctx.fillRect(-6, -1.2, 12, 2.4); ctx.fillRect(-1.2, -6, 2.4, 12);
                ctx.restore();
                if (this.showHealthBar && !isHitstop) rs._drawHealthBar(this);
            }
        }

        // 5. SKITTERER — Live Bowling Bomb (Punt into crowds with Shotgun or Katana!)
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
                    // Detonate massively on impact with any other enemy or wall!
                    for (const o of ctxObj.game.enemies) {
                        if (o === this || o.isDead || o.spawnDelay > 0) continue;
                        if (Utils.dist(this.x + 8, this.y + 8, o.x + o.width / 2, o.y + o.height / 2) < Math.max(o.width, o.height) * 0.7 + 12) {
                            this._explode(ctxObj, true); return;
                        }
                    }
                    if (this.onWall) { this._explode(ctxObj, true); return; }
                    if ((this.countdownTimer -= ts) <= 0) this._explode(ctxObj, true);
                    return;
                }
                const cx = this.x + 8, px = p.x + 12, d = Utils.dist(cx, this.y, px, p.y);
                if (!this.isCountingDown) {
                    this.moveDir = px < cx ? -1 : 1; this._handleObstacles(ctxObj, p);
                    if (d < 88) { this.isCountingDown = true; this.countdownTimer = this.countdownMax; this.dx *= 0.2; }
                } else {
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
                ctxObj.particles.emitExplosion(cx, cy, "#ffad29", 30, 1.5);
                ctxObj.particles.emitShards(cx, cy, "#ffad29", 10, 0, -4);
                ctxObj.particles.emitSmoke(cx, cy, "#383d4a", 7, 3);
                ctxObj.particles.emitShockwave(cx, cy, blastR, isPuntKill ? "#ffe64d" : "#ff6f22", 0.07);
                ctxObj.particles.emitDecal(cx, cy, 20, "#050508");
                ctxObj.game.sound.playExplosion(isPuntKill ? 1.45 : 1.25);

                const p = ctxObj.game.player;
                if (!p.isDead && !isPuntKill && Utils.dist(cx, cy, p.x + 12, p.y + 12) < blastR) {
                    p.takeDamage(28);
                    const a = Math.atan2(p.y + 12 - cy, p.x + 12 - cx);
                    p.dx += Math.cos(a) * 14; p.dy += Math.sin(a) * 11 - 4;
                }
                let hits = 0;
                for (const o of ctxObj.game.enemies) {
                    if (o === this || o.isDead) continue;
                    if (Utils.dist(cx, cy, o.x + o.width / 2, o.y + o.height / 2) < blastR) {
                        hits++;
                        o.takeDamage(isPuntKill ? 190 : 120, { x: cx, y: cy, isOverload: true });
                        ctxObj.game.styleSystem.addPoints(isPuntKill ? 280 : 180, isPuntKill ? "STRIKE!" : "CHAIN", ctxObj, o.x + o.width / 2, o.y - 8, "punt");
                    }
                }
                if (isPuntKill && hits > 0) {
                    ctxObj.game.triggerImpact(9, cx, cy, -0.35, "parry");
                    ctxObj.game.player.heal(Math.min(24, hits * 10), ctxObj);
                }
                this._handleDrops(ctxObj);
                ctxObj.game.onEnemyKilled(this, ctxObj, isPuntKill ? "punt" : null);
            }
            die(ctxObj) { if (!this.isDead && ctxObj) this._explode(ctxObj, this.isPunted); }
            drawCustom(ctx, rs, tp, isHitstop) {
                const cx = this.x + 8, cy = this.y + 8;
                if (this.isCountingDown && !isHitstop) {
                    const pct = 1 - this.countdownTimer / this.countdownMax, r = this.isPunted ? 210 : 155;
                    ctx.save(); ctx.fillStyle = `rgba(255,65,25,${0.05 + pct * 0.14})`; ctx.beginPath(); ctx.arc(cx, cy, r * pct, 0, Math.PI * 2); ctx.fill();
                    ctx.strokeStyle = this.isPunted ? "#ffe64d" : "rgba(255,95,30,0.45)"; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
                }
                ctx.save(); ctx.translate(cx, cy);
                ctx.strokeStyle = isHitstop ? "#fff" : "#ff8c24"; ctx.lineWidth = 2;
                for (let s = -1; s <= 1; s += 2) for (let k = 0; k < 2; k++) { const off = Math.sin(this.legPhase + k * Math.PI + s) * 3; ctx.beginPath(); ctx.moveTo(s * 6, -2 + k * 5); ctx.lineTo(s * 12, 5 + off); ctx.stroke(); }
                const flash = this.isPunted || (this.isCountingDown && Math.floor(this.countdownTimer) % 6 < 3);
                ctx.fillStyle = isHitstop ? "#000" : (flash ? "#fff" : (this.hitFlashTimer > 0 ? "#fff" : "#22140d"));
                ctx.strokeStyle = isHitstop ? "#fff" : "#ffad29"; ctx.lineWidth = 1.6;
                ctx.fillRect(-8, -8, 16, 16); ctx.strokeRect(-8, -8, 16, 16);
                ctx.fillStyle = flash ? "#ff2d55" : "#ffad29"; ctx.beginPath(); ctx.arc(0, 0, 3.6, 0, Math.PI * 2); ctx.fill();
                ctx.restore();
                if (this.showHealthBar && !isHitstop) rs._drawHealthBar(this);
            }
        }

        // 6. BOSS: NEMESIS (Phase II Shield + Parryable Missiles + Dive Stomp!)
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
                this.facing = px < cx ? "left" : "right"; this.moveDir = px < cx ? -1 : 1;
                this._handleObstacles(ctxObj, p);
                if (this.isStomping && this.onGround && !this.wasOnGround) {
                    this.isStomping = false; this.scaleX = 1.35; this.scaleY = 0.72;
                    ctxObj.camera.shake(16); ctxObj.particles.emitShockwave(cx, this.y + 48, 150, "#ff2d55", 0.065);
                    ctxObj.particles.emitDust(cx, this.y + 48, 14); ctxObj.game.sound.playExplosion(1.1);
                    for (const sd of [-1, 1]) { const b = new Bullet(cx + sd * 20, this.y + 36, sd * 9.5, 0, false, false); b.damage = 20; b.radius = 8.5; b.color = "#ff2d55"; ctxObj.bulletManager.add(b); }
                }
                const prev = Math.floor(this.phaseTimer);
                this.phaseTimer += ts;
                const cur = Math.floor(this.phaseTimer);
                if (cur === prev) return;
                const enraged = this.health < this.maxHealth * 0.5, cyc = enraged ? 230 : 300;
                const step = Math.floor((cur % cyc) / (cyc / 4));
                if (step === 0 && cur % (enraged ? 7 : 10) === 0) {
                    const a = Utils.getAngle(cx, cy, px, py) + Utils.rand(-0.14, 0.14);
                    const b = new Bullet(cx, cy, Math.cos(a) * 8.6, Math.sin(a) * 8.6, false, false);
                    b.damage = 12; b.radius = 6.2; b.color = "#ff2d55"; ctxObj.bulletManager.add(b);
                    ctxObj.game.sound.playGruntShot();
                } else if (step === 1 && cur % (enraged ? 54 : 78) === 0) {
                    for (const off of [-20, 0, 20]) {
                        const m = new Bullet(cx + off, cy - 22, (off / 20) * 3.2, -6.5, false, false);
                        m.isMissile = true; m.target = p; m.damage = 22; m.radius = 7; m.color = "#ff9c2a"; ctxObj.bulletManager.add(m);
                    }
                    ctxObj.game.sound.playLaser(); ctxObj.camera.shake(4.5);
                } else if (step === 2) {
                    this.laserAngle += enraged ? 0.065 : 0.048;
                    if (cur % 13 === 0) {
                        const arms = enraged ? 4 : 2;
                        for (let i = 0; i < arms; i++) {
                            const ca = this.laserAngle + (Math.PI * 2 / arms) * i;
                            const b = new Bullet(cx, cy, Math.cos(ca) * 7.2, Math.sin(ca) * 7.2, false, false);
                            b.damage = 14; b.radius = 5.8; b.color = "#ff4e78"; ctxObj.bulletManager.add(b);
                        }
                    }
                } else if (step === 3 && this.onGround && cur % 68 === 0) {
                    this.dy = -13; this.dx = Utils.clamp((px - cx) * 0.025, -8, 8); this.isStomping = true;
                    this.scaleX = 0.78; this.scaleY = 1.28; ctxObj.game.sound.playBossRoar();
                }
            }
            die(ctxObj, hitInfo = null) {
                if (this.isDead) return;
                super.die(ctxObj, hitInfo);
                if (ctxObj) {
                    const cx = this.x + 24, cy = this.y + 24;
                    ctxObj.camera.shake(26); ctxObj.camera.punchZoom(0.085);
                    ctxObj.game.triggerImpact(18, cx, cy, 0.35, "boss");
                    ctxObj.game.sound.playBossRoar(); ctxObj.game.sound.playExplosion(1.6);
                    ctxObj.particles.emitShockwave(cx, cy, 240, "#ff2d55", 0.045);
                    ctxObj.particles.emitShards(cx, cy, "#ff2d55", 24, 0, -4);
                    ctxObj.game.healthPackets.push(new HealthPacket(cx - 20, cy - 10), new HealthPacket(cx + 20, cy - 10), new OverdrivePacket(cx, cy - 22));
                }
            }
            drawCustom(ctx, rs, tp, isHitstop) {
                const cx = this.x + 24, cy = this.y + 48, enraged = this.health < this.maxHealth * 0.5;
                ctx.save(); ctx.translate(cx, cy); ctx.scale(this.scaleX, this.scaleY); ctx.translate(0, -24);
                if (this.shield > 0 && !isHitstop) {
                    ctx.fillStyle = "rgba(72,232,245,0.12)"; ctx.strokeStyle = "#48e8f5"; ctx.lineWidth = 2.4;
                    ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
                }
                ctx.save(); ctx.rotate(Date.now() * (enraged ? 0.004 : 0.002));
                ctx.strokeStyle = isHitstop ? "#fff" : (enraged ? "rgba(255,45,85,0.72)" : "rgba(255,140,36,0.45)"); ctx.lineWidth = 2.2;
                for (let i = 0; i < 4; i++) { const a = (Math.PI / 2) * i; ctx.beginPath(); ctx.arc(0, 0, 36, a, a + 0.9); ctx.stroke(); }
                ctx.restore();
                ctx.fillStyle = isHitstop ? "#000" : (enraged ? "#ff2d55" : "#ff8c24"); ctx.fillRect(-30, -28, 12, 18); ctx.fillRect(18, -28, 12, 18);
                ctx.fillStyle = isHitstop ? "#000" : (this.hitFlashTimer > 0 ? "#fff" : "#150b12");
                ctx.strokeStyle = isHitstop ? "#fff" : (enraged ? "#ff2d55" : "#ff6b3d"); ctx.lineWidth = 2;
                ctx.fillRect(-24, -24, 48, 48); ctx.strokeRect(-24, -24, 48, 48);
                ctx.strokeStyle = isHitstop ? "#fff" : "#f0f4fa"; ctx.lineWidth = 2.5;
                ctx.beginPath(); ctx.moveTo(-16, -24); ctx.lineTo(-24, -38); ctx.moveTo(16, -24); ctx.lineTo(24, -38); ctx.stroke();
                const ea = Math.atan2((tp ? tp.y : cy - 24) - (cy - 24), (tp ? tp.x : cx) - cx);
                ctx.fillStyle = enraged ? "#ff2d55" : "#ffe64d"; ctx.beginPath(); ctx.arc(Math.cos(ea) * 4, Math.sin(ea) * 4, enraged ? 10 : 8, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(Math.cos(ea) * 5, Math.sin(ea) * 5, 3.5, 0, Math.PI * 2); ctx.fill();
                ctx.restore();
            }
        }

        // ================== MALEVOLENT SHRINE (Charges faster with Style!) ==================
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
                ctx.beginPath(); ctx.arc(0, 0, this.currentRadius, 0, Math.PI * 2); ctx.stroke();
                ctx.restore();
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

        // ================== BULLETS (Swept + Coin Interception + Smart Homing!) ==================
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
                    const ca = Math.atan2(this.dy, this.dx);
                    const steer = this.isMissile ? 0.055 : 0.14;
                    const na = ca + Utils.angleDiff(ca, ta) * steer * ts;
                    const spd = Math.hypot(this.dx, this.dy);
                    this.dx = Math.cos(na) * spd; this.dy = Math.sin(na) * spd;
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

                    // Player bullets hit spinning CyberCoins for instant RICOSHOT!
                    if (b.isPlayer && ctxObj.game.coins.length > 0) {
                        let hitCoin = null;
                        for (const c of ctxObj.game.coins) {
                            if (c.driven) continue;
                            if (Utils.distToSegment(c.x, c.y, b.prevX, b.prevY, b.x, b.y) < 18) { hitCoin = c; break; }
                        }
                        if (hitCoin) {
                            ctxObj.game.triggerCoinChain(hitCoin, ctxObj, false, b.weaponTag === "shot" ? 2 : 1);
                            this.bullets.splice(i, 1); continue;
                        }
                    }

                    let hitPlat = null, hitRect = null;
                    for (const plat of plats) {
                        const hit = Utils.segmentRectHit(b.prevX, b.prevY, b.x, b.y, plat);
                        if (hit && (!hitPlat || hit.t < hitPlat.t)) { hitPlat = hit; hitRect = plat; }
                    }
                    if (hitPlat) {
                        if (b.isMissile) {
                            ctxObj.particles.emitExplosion(hitPlat.x, hitPlat.y, "#ffae3d", 14, 1.1);
                            ctxObj.particles.emitShockwave(hitPlat.x, hitPlat.y, 58, "#ff6b2b", 0.1);
                            ctxObj.game.sound.playExplosion(0.85); this.bullets.splice(i, 1); continue;
                        } else if ((b.isPellet || b.isParried) && b.bouncesLeft > 0) {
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
                            const ex = { x: e.x - b.radius, y: e.y - b.radius, width: e.width + b.radius * 2, height: e.height + b.radius * 2 };
                            if (Utils.segmentRectHit(b.prevX, b.prevY, b.x, b.y, ex)) {
                                const ang = Math.atan2(b.dy, b.dx);
                                e.takeDamage(b.damage, { x: b.prevX, y: b.prevY, angle: ang, isElectric: b.isElectric, isChargedShot: b.isChargedShot, weapon: b.weaponTag });
                                if (b.isParried) { ctxObj.game.styleSystem.addPoints(150, "REFLECT", ctxObj, b.x, b.y - 8, "parry"); ctxObj.particles.emitShockwave(b.x, b.y, 44, "#ff2d55", 0.12); }
                                else if (b.blastToken) { if (b.blastToken.styleAwarded < b.blastToken.maxStyle) { b.blastToken.styleAwarded += 18; ctxObj.game.styleSystem.addPoints(18, null, ctxObj, b.x, b.y, "shot"); } }
                                else ctxObj.game.styleSystem.addPoints(20, null, ctxObj, b.x, b.y, b.weaponTag);
                                ctxObj.game.triggerHitmarker(e.isDead || b.isParried);
                                if (b.knockback > 0) {
                                    const kbS = e.typeName === "boss" ? 0.15 : (e.typeName === "juggernaut" ? 0.45 : 1.0);
                                    e.dx += Math.cos(ang) * b.knockback * 0.4 * kbS; e.dy += (Math.sin(ang) * b.knockback * 0.35 - 1.2) * kbS;
                                }
                                ctxObj.particles.emitDirectionalSparks(b.x, b.y, ang + Math.PI, b.isParried ? "#ff2d55" : e.color, 5, 0.85, 6);
                                used = true; break;
                            }
                        }
                        if (used) this.bullets.splice(i, 1);
                    } else {
                        const p = ctxObj.game.player;
                        if (!p.isDead && !p.isDashing) {
                            const pb = { x: p.x - b.radius * 0.65, y: p.y - b.radius * 0.65, width: p.width + b.radius * 1.3, height: p.height + b.radius * 1.3 };
                            if (Utils.segmentRectHit(b.prevX, b.prevY, b.x, b.y, pb)) {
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
                this.steelPattern = null; this.lamps = [];
                this.buildMergedGeometry();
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
                    for (let iy = 0; iy < ys.length - 1; iy++) {
                        const my = (ys[iy] + ys[iy + 1]) / 2;
                        grid[ix][iy] = ps.some((p) => mx > p.x && mx < p.x + p.width && my > p.y && my < p.y + p.height);
                    }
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
                    const gold = mode === "coin" || mode === "parry";
                    if (gold) { sky.addColorStop(0, "#fff8d6"); sky.addColorStop(1, "#e8d27d"); }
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
                    if (!isHitstop) {
                        ctx.fillStyle = shrineActive ? "rgba(255,45,85,0.14)" : "rgba(130,175,225,0.10)"; ctx.fillRect(sx, midY - t.h, t.w, 1.5);
                        for (const wn of t.wins) { ctx.fillStyle = wn.col; ctx.fillRect(sx + wn.rx, midY - t.h + wn.ry, 4, 2); }
                    }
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
            drawPostOverlay(ctx, w, h, isHitstop, hurtFlash, flashAlpha, flashColor, overdrive, chronoActive, impactData) {
                ctx.save(); ctx.shadowBlur = 0;
                if (!isHitstop) {
                    const pat = this._ensureGrain(ctx); if (pat) { ctx.fillStyle = pat; ctx.fillRect(0, 0, w, h); }
                    const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.26, w / 2, h / 2, w * 0.68);
                    vig.addColorStop(0, "rgba(0,0,0,0)"); vig.addColorStop(1, chronoActive ? "rgba(6, 22, 42, 0.58)" : "rgba(2, 4, 9, 0.52)");
                    ctx.fillStyle = vig; ctx.fillRect(0, 0, w, h);
                }
                if (chronoActive && !isHitstop) {
                    ctx.fillStyle = "rgba(65, 190, 245, 0.08)"; ctx.fillRect(0, 0, w, h);
                }
                if (overdrive && !isHitstop) {
                    const og = ctx.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w * 0.64);
                    og.addColorStop(0, "rgba(255,230,77,0)"); og.addColorStop(1, "rgba(255,210,40,0.16)"); ctx.fillStyle = og; ctx.fillRect(0, 0, w, h);
                }
                if (hurtFlash > 0.01) {
                    const hg = ctx.createRadialGradient(w / 2, h / 2, w * 0.22, w / 2, h / 2, w * 0.62);
                    hg.addColorStop(0, "rgba(255,25,60,0)"); hg.addColorStop(1, `rgba(255,25,60,${hurtFlash.toFixed(3)})`); ctx.fillStyle = hg; ctx.fillRect(0, 0, w, h);
                }
                if (flashAlpha > 0.01 && !isHitstop) { ctx.fillStyle = flashColor; ctx.globalAlpha = flashAlpha; ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1; }
                if (isHitstop && impactData) {
                    const sx = impactData.screenX, sy = impactData.screenY;
                    ctx.strokeStyle = "#0a0c12"; ctx.globalAlpha = 0.24; ctx.lineWidth = 1.4;
                    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2 + impactData.frame * 0.12; ctx.beginPath(); ctx.moveTo(sx + Math.cos(a) * 75, sy + Math.sin(a) * 75); ctx.lineTo(sx + Math.cos(a) * 900, sy + Math.sin(a) * 900); ctx.stroke(); }
                    ctx.globalAlpha = 1;
                    if (impactData.frame > 2) {
                        ctx.save(); ctx.translate(sx, sy); ctx.rotate(impactData.angle);
                        const ws = Math.min(26, impactData.frame * 2.2);
                        ctx.fillStyle = impactData.mode === "parry" ? "#ff2d55" : (impactData.mode === "coin" ? "#ffe64d" : "#000");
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
                    for (const e of level.allOuterEdges) { ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); } ctx.stroke();
                    ctx.restore(); return;
                }
                ctx.strokeStyle = "#242e44"; ctx.lineWidth = 1.5; ctx.beginPath();
                for (const e of level.bottomEdges) { ctx.moveTo(e.x1, e.y); ctx.lineTo(e.x2, e.y); } ctx.stroke();
                ctx.strokeStyle = "rgba(110,175,220,0.36)"; ctx.lineWidth = 1.8; ctx.beginPath();
                for (const e of level.leftEdges) { ctx.moveTo(e.x, e.y1); ctx.lineTo(e.x, e.y2); }
                for (const e of level.rightEdges) { ctx.moveTo(e.x, e.y1); ctx.lineTo(e.x, e.y2); } ctx.stroke();
                ctx.beginPath(); for (const e of level.topEdges) { if (e.y <= 0 || e.y > Config.WORLD.HEIGHT) continue; ctx.moveTo(e.x1, e.y); ctx.lineTo(e.x2, e.y); }
                ctx.strokeStyle = "rgba(72,232,245,0.16)"; ctx.lineWidth = 8; ctx.stroke();
                ctx.strokeStyle = "rgba(72,232,245,0.72)"; ctx.lineWidth = 2.6; ctx.stroke();
                ctx.strokeStyle = "rgba(220,252,255,0.9)"; ctx.lineWidth = 1; ctx.stroke();
                for (const lamp of level.lamps) {
                    ctx.fillStyle = lamp.amber ? "#ffb142" : "#48e8f5"; ctx.fillRect(lamp.x - 6, lamp.y - 1.5, 12, 2.5);
                    const lg = ctx.createLinearGradient(0, lamp.y, 0, lamp.y + 58);
                    lg.addColorStop(0, lamp.amber ? "rgba(255,177,66,0.14)" : "rgba(72,232,245,0.13)");
                    lg.addColorStop(1, "rgba(0,0,0,0)");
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
                    const over = entity instanceof Player && entity.overdriveTimer > 0;
                    ctx.fillStyle = over ? "rgba(255,230,77,0.25)" : (entity instanceof Player ? "rgba(255,230,77,0.14)" : "rgba(255,45,85,0.16)");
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
                if (entity.telegraphTimer > 0 && !hitstop) this._drawTelegraph(entity);
                ctx.restore();
            }
            _drawStatusRings(e) {
                const ctx = this.ctx, cx = e.x + e.width / 2, cy = e.y + e.height / 2;
                if (e.voltMarkTimer > 0) {
                    // Rotating cyan electric primer diamond — screams "BLAST/SLICE TO DETONATE!"
                    ctx.save(); ctx.translate(cx, cy); ctx.rotate(Date.now() * 0.008);
                    const r = Math.max(e.width, e.height) * 0.72 + 5;
                    ctx.strokeStyle = "#48e8f5"; ctx.lineWidth = 1.8;
                    ctx.strokeRect(-r / 1.4, -r / 1.4, r * 1.4, r * 1.4);
                    ctx.restore();
                }
                if (e.staggerTimer > 0) {
                    // Flashing gold execute chevron above staggered enemy!
                    ctx.save(); ctx.fillStyle = Math.floor(Date.now() / 80) % 2 === 0 ? "#ffe64d" : "#ffffff";
                    ctx.translate(cx, e.y - 16);
                    ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(-5, 0); ctx.lineTo(5, 0); ctx.closePath(); ctx.fill();
                    ctx.restore();
                }
            }
            _drawScarf(p, hitstop) {
                const ctx = this.ctx, ns = p.scarf; if (!ns || ns.length < 2) return;
                ctx.save(); ctx.strokeStyle = hitstop ? "#08090d" : (p.isDashing ? "#48e8f5" : (p.overdriveTimer > 0 ? "#ffe64d" : "#ff3864"));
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
                if (e instanceof Player) { if (e.blinkTimer < 0) eh = 1.2; else if (e.isDashing || e.overdriveTimer > 0) { ew = 5.2; eh = 2.8; } }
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
                    const primed = w.iaiReady || (w.comboStep === 2 && w.comboTimer > 0), r = primed ? 9.5 : 7;
                    ctx.rotate(Math.PI / 4); ctx.strokeStyle = primed ? "#ffe64d" : "#48e8f5"; ctx.lineWidth = primed ? 2 : 1.5; ctx.strokeRect(-r / 2, -r / 2, r, r);
                    ctx.fillStyle = "#fff"; ctx.fillRect(-1, -1, 2, 2);
                } else if (w instanceof Shotgun) {
                    const r = w.isCharging ? Utils.lerp(18, 7, w.charge) : (12 + bloom * 0.5);
                    ctx.strokeStyle = w.isCharging ? "#ffe64d" : "#ffae3d"; ctx.lineWidth = 1.9;
                    ctx.beginPath(); ctx.arc(0, 0, r, -0.65, 0.65); ctx.stroke();
                    ctx.beginPath(); ctx.arc(0, 0, r, Math.PI - 0.65, Math.PI + 0.65); ctx.stroke();
                    if (w.isCharging && player) {
                        const chPct = Utils.clamp(player.chronoEnergy / player.chronoMax, 0, 1);
                        ctx.strokeStyle = "#48e8f5"; ctx.lineWidth = 2;
                        ctx.beginPath(); ctx.arc(0, 0, r + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * chPct); ctx.stroke();
                    }
                    ctx.fillStyle = "#fff1a0"; ctx.fillRect(-1.2, -1.2, 2.4, 2.4);
                } else if (w instanceof Railgun) {
                    const ready = w.cooldownTimer <= 0;
                    ctx.strokeStyle = ready ? "#72f5ff" : "rgba(114,245,255,0.4)"; ctx.lineWidth = 1.6;
                    ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.stroke();
                    ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(-5, 0); ctx.moveTo(5, 0); ctx.lineTo(13, 0); ctx.stroke();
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

        // ================== STYLE & FRESHNESS SYSTEM (ULTRAKILL-inspired!) ==================
        class StyleSystem {
            constructor() {
                this.score = 0; this.points = 0; this.rankIndex = 0; this.maxRankIndex = 0; this.decayTimer = 0;
                this.freshness = { uzi: 100, shot: 100, blade: 100, rail: 100 };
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
            reset() {
                this.score = 0; this.points = 0; this.rankIndex = 0; this.maxRankIndex = 0; this.decayTimer = 0;
                this.freshness = { uzi: 100, shot: 100, blade: 100, rail: 100 };
            }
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
                if (weaponTag && this.freshness[weaponTag] !== undefined && amount >= 20) {
                    this.freshness[weaponTag] = Math.max(0, this.freshness[weaponTag] - 2.2);
                }
                const mult = (1 + this.rankIndex * 0.35) * fi.mult;
                const earned = Math.round(amount * mult);
                this.score += earned; this.points += amount * fi.mult; this.decayTimer = 200;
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
                else if (this.points > 0) {
                    this.points = Math.max(0, this.points - 2.8);
                    if (this.rankIndex > 0 && this.points < this.ranks[this.rankIndex].min) this.rankIndex--;
                }
            }
        }

        // ================== WAVE DIRECTOR (Denser, Closer, Hyperactive!) ==================
        class WaveManager {
            constructor(game) {
                this.game = game; this.currentWave = 1; this.state = "inactive"; this.intermissionTimer = 0;
                this.waveConfigs = [
                    { wave: 1, title: "WAVE 1", sub: "MARK · FOCUS · SLICE", enemies: [{ type: GruntEnemy, count: 4 }, { type: DroneEnemy, count: 2 }, { type: SkittererEnemy, count: 2 }] },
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
                // Keep fights dense & hyperactive: pick nearby-to-mid locations (220..680px away)!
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
            triggerCoinChain(startCoin, ctxObj, isRail = false, splitCount = 1) {
                const chain = [startCoin];
                const idx = this.coins.indexOf(startCoin); if (idx >= 0) this.coins.splice(idx, 1);
                let cur = startCoin;
                // Chain through any other airborne coins automatically!
                while (this.coins.length > 0 && chain.length < 4) {
                    const nextC = this.coins.find((c) => !c.driven && Utils.dist(cur.x, cur.y, c.x, c.y) < 420);
                    if (!nextC) break;
                    this.coins.splice(this.coins.indexOf(nextC), 1);
                    ctxObj.particles.emitBeam(cur.x, cur.y, nextC.x, nextC.y, "#ffe64d", isRail ? 10 : 5, 0.04);
                    chain.push(nextC); cur = nextC;
                }
                const mult = 1 + (chain.length - 1) * 0.65;
                const dmg = Math.round((isRail ? 175 : (splitCount > 1 ? 105 : 88)) * mult);
                const maxTargets = isRail ? 3 : splitCount;
                const hit = [];
                for (let k = 0; k < maxTargets; k++) {
                    const tgt = cur._findTarget(this.enemies, hit);
                    if (!tgt) break;
                    hit.push(tgt);
                    const tx = tgt.x + tgt.width / 2, ty = tgt.y + tgt.height / 2;
                    ctxObj.particles.emitBeam(cur.x, cur.y, tx, ty, isRail ? "#ffe64d" : "#ffd65c", isRail ? 11 : 6, 0.038);
                    ctxObj.particles.emitShockwave(tx, ty, isRail ? 96 : 62, "#ffe64d", 0.09);
                    tgt.takeDamage(dmg, { x: cur.x, y: cur.y, angle: Utils.getAngle(cur.x, cur.y, tx, ty), isRail: isRail, isElectric: true, weapon: "coin" });
                }
                ctxObj.particles.emitExplosion(cur.x, cur.y, "#ffe64d", 16, 1.3);
                const label = chain.length > 1 ? `RICOSHOT x${chain.length}!` : (isRail ? "RAILCOIN!" : "RICOSHOT!");
                this.styleSystem.addPoints(isRail ? 520 : 320 * chain.length, label, ctxObj, cur.x, cur.y - 12, "coin");
                this.player.heal(isRail ? 20 : 12, ctxObj);
                this.player.chronoEnergy = Math.min(this.player.chronoMax, this.player.chronoEnergy + 40);
                this.sound.playRicoshot(chain.length);
                this.triggerImpact(isRail ? 14 : 7, cur.x, cur.y, -0.3, "coin");
                this.camera.shake(isRail ? 20 : 12); this.camera.punchZoom(isRail ? 0.068 : 0.04);
                this.triggerHitmarker(true);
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
                // Push-forward aggressive healing + Chrono refill!
                this.player.heal(healBase + fi.heal + (killWeapon === "blade" ? 4 : 0), ctxObj);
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
                this.player = new Player(); this.enemies = []; this.coins = [];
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

                // Chrono Bullet-Time smooth curve (Hold LMB on Shotgun!)
                this.isChronoActive = !!(this.player && !this.player.isDead && this.player.currentWeapon instanceof Shotgun && this.player.currentWeapon.isCharging);
                const targetTS = this.isChronoActive ? 0.22 : 1.0;
                this.timeScale = Utils.lerp(this.timeScale, targetTS, 0.28);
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
                for (let i = this.coins.length - 1; i >= 0; i--) { this.coins[i].update(this.context, ts); if (this.coins[i].life <= 0) this.coins.splice(i, 1); }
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
                if (!isHitstop) { for (const hp of this.healthPackets) hp.draw(ctx); for (const c of this.coins) c.draw(ctx); }
                for (const e of this.enemies) this.renderer.drawEntity(e, pc, this.level.platforms, isHitstop);
                if (!this.player.isDead) this.renderer.drawEntity(this.player, aimW, this.level.platforms, isHitstop);
                this.particles.draw(ctx, isHitstop);
                this.bulletManager.draw(this.renderer, isHitstop);
                this.renderer.end();
                this.backdrop.drawPostOverlay(ctx, w, h, isHitstop, this.hurtFlash, this.flashAlpha, this.flashColor, this.player && this.player.overdriveTimer > 0, this.isChronoActive, this.impactData);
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
