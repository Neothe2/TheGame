// ================== CONFIGURATION ==================
        class Config {
            static VIEW = { WIDTH: 800, HEIGHT: 450 };
            static WORLD = { WIDTH: 2000, HEIGHT: 1200 };
            static PHYSICS = {
                GRAVITY_RISE: 0.56,
                GRAVITY_APEX: 0.34,
                GRAVITY_FALL: 0.80,
                GRAVITY_FASTFALL: 1.20,
                APEX_THRESHOLD: 2.3,
                RUN_SPEED: 5.5,
                GROUND_ACCEL: 1.75,
                GROUND_TURN_ACCEL: 2.8,
                AIR_ACCEL: 1.0,
                GROUND_FRICTION: 0.74,
                AIR_RESISTANCE: 0.975,
                WALL_SLIDE_SPEED: 2.0,
                TERMINAL_VELOCITY: 16.5,
                FASTFALL_TERMINAL: 19.5,
                DASH_SPEED: 18.5,
                DASH_DURATION: 8,
                JUMP_POWER: -12.8,
                JUMP_CUTOFF: 0.50,
                COYOTE_FRAMES: 7,
                WALL_COYOTE_FRAMES: 7,
                JUMP_BUFFER_FRAMES: 7,
                ENTITY_REPULSION: 1.15
            };
            static COLORS = {
                BG: "#060912",
                PLAYER: "#ffe64d",
                PLAYER_SHADOW: "#d49a00",
                PLAYER_EYES: "#0c0f16",
                ENEMY: "#ff2d55",
                ENEMY_DEAD: "#6c2147",
                ENEMY_EYES: "#24030c",
                GRUNT: "#ff3864",
                DRONE: "#48e8f5",
                JUGGERNAUT: "#ff8c24",
                PHANTOM: "#c45aff",
                SKITTERER: "#ffad29",
                BOSS: "#ff2447",
                DASH_ACTIVE: "#48e8f5",
                OVERDRIVE: "#ffe64d",
                STEEL: "#111622",
                RIM_CYAN: "#4ce8f5"
            };
        }

        // ================== UTILITIES ==================
        class Utils {
            static rand(min, max) { return Math.random() * (max - min) + min; }
            static clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
            static lerp(start, end, amt) { return (1 - amt) * start + amt * end; }
            static damp(cur, target, lambda) { return Utils.lerp(cur, target, 1 - Math.exp(-lambda)); }
            static checkAABB(r1, r2) {
                return (
                    r1.x < r2.x + r2.width &&
                    r1.x + r1.width > r2.x &&
                    r1.y < r2.y + r2.height &&
                    r1.y + r1.height > r2.y
                );
            }
            static getAngle(x1, y1, x2, y2) { return Math.atan2(y2 - y1, x2 - x1); }
            static angleDiff(a, b) {
                let d = b - a;
                while (d < -Math.PI) d += Math.PI * 2;
                while (d > Math.PI) d -= Math.PI * 2;
                return d;
            }
            static dist(x1, y1, x2, y2) { return Math.hypot(x2 - x1, y2 - y1); }
            static segmentRectHit(x1, y1, x2, y2, rect) {
                const dx = x2 - x1;
                const dy = y2 - y1;
                let t0 = 0;
                let t1 = 1;
                const clip = (p, q) => {
                    if (Math.abs(p) < 1e-8) return q >= 0;
                    const r = q / p;
                    if (p < 0) {
                        if (r > t1) return false;
                        if (r > t0) t0 = r;
                    } else {
                        if (r < t0) return false;
                        if (r < t1) t1 = r;
                    }
                    return true;
                };
                if (
                    clip(-dx, x1 - rect.x) &&
                    clip(dx, rect.x + rect.width - x1) &&
                    clip(-dy, y1 - rect.y) &&
                    clip(dy, rect.y + rect.height - y1)
                ) {
                    return { t: t0, x: x1 + dx * t0, y: y1 + dy * t0 };
                }
                return null;
            }
            static lineIntersectsRect(p1, p2, rect) {
                return !!Utils.segmentRectHit(p1.x, p1.y, p2.x, p2.y, rect);
            }
            static raycastPlatforms(x1, y1, x2, y2, platforms) {
                let best = null;
                for (const plat of platforms) {
                    const hit = Utils.segmentRectHit(x1, y1, x2, y2, plat);
                    if (hit && (!best || hit.t < best.t)) best = hit;
                }
                return best;
            }
            static findGroundBelow(x, y, maxDist, platforms) {
                let bestY = y + maxDist;
                let found = false;
                for (const p of platforms) {
                    if (x >= p.x && x <= p.x + p.width && p.y >= y - 4 && p.y < bestY) {
                        bestY = p.y;
                        found = true;
                    }
                }
                return found ? bestY : null;
            }
        }

        // ================== PROCEDURAL WEB AUDIO ENGINE ==================
        class SoundSystem {
            constructor() {
                this.ctx = null;
                this.master = null;
                this.sfxBus = null;
                this.reverbSend = null;
                this.noiseBuffer = null;
                this.ambienceGain = null;
                this.enabled = true;
                this.initialized = false;
                this.lastHitTickTime = 0;
                this.lastSlashTickTime = 0;
            }

            init() {
                if (this.initialized) {
                    if (this.ctx && this.ctx.state === "suspended" && this.enabled) {
                        this.ctx.resume().catch(() => { });
                    }
                    return;
                }
                try {
                    const AudioCtx = window.AudioContext || window.webkitAudioContext;
                    if (!AudioCtx) return;
                    this.ctx = new AudioCtx();

                    // Master dynamics chain prevents clipping during heavy combat
                    const comp = this.ctx.createDynamicsCompressor();
                    comp.threshold.value = -14;
                    comp.knee.value = 18;
                    comp.ratio.value = 6;
                    comp.attack.value = 0.004;
                    comp.release.value = 0.14;

                    this.master = this.ctx.createGain();
                    this.master.gain.value = this.enabled ? 0.78 : 0.0001;

                    this.sfxBus = this.ctx.createGain();
                    this.sfxBus.gain.value = 1.0;

                    // Short synthesized warehouse impulse response for subtle space
                    const irLen = Math.floor(this.ctx.sampleRate * 0.34);
                    const irBuf = this.ctx.createBuffer(2, irLen, this.ctx.sampleRate);
                    for (let ch = 0; ch < 2; ch++) {
                        const d = irBuf.getChannelData(ch);
                        for (let i = 0; i < irLen; i++) {
                            const env = Math.pow(1 - i / irLen, 3.4);
                            d[i] = (Math.random() * 2 - 1) * env;
                        }
                    }
                    const convolver = this.ctx.createConvolver();
                    convolver.buffer = irBuf;
                    this.reverbSend = this.ctx.createGain();
                    this.reverbSend.gain.value = 0.16;

                    // Reusable white noise buffer (1.5s)
                    const nLen = Math.floor(this.ctx.sampleRate * 1.5);
                    this.noiseBuffer = this.ctx.createBuffer(1, nLen, this.ctx.sampleRate);
                    const nd = this.noiseBuffer.getChannelData(0);
                    for (let i = 0; i < nLen; i++) nd[i] = Math.random() * 2 - 1;

                    this.sfxBus.connect(comp);
                    this.sfxBus.connect(this.reverbSend);
                    this.reverbSend.connect(convolver);
                    convolver.connect(comp);
                    comp.connect(this.master);
                    this.master.connect(this.ctx.destination);

                    // Whisper-quiet rain/city atmosphere bed
                    this._startAmbience();
                    this.initialized = true;
                } catch (e) { }
            }

            _startAmbience() {
                try {
                    const src = this.ctx.createBufferSource();
                    src.buffer = this.noiseBuffer;
                    src.loop = true;
                    const bp = this.ctx.createBiquadFilter();
                    bp.type = "bandpass";
                    bp.frequency.value = 720;
                    bp.Q.value = 0.45;
                    const lp = this.ctx.createBiquadFilter();
                    lp.type = "lowpass";
                    lp.frequency.value = 1800;
                    this.ambienceGain = this.ctx.createGain();
                    this.ambienceGain.gain.value = this.enabled ? 0.022 : 0;
                    src.connect(bp);
                    bp.connect(lp);
                    lp.connect(this.ambienceGain);
                    this.ambienceGain.connect(this.master);
                    src.start();
                } catch (e) { }
            }

            toggle() {
                this.enabled = !this.enabled;
                if (this.master && this.ctx) {
                    const t = this.ctx.currentTime;
                    this.master.gain.setTargetAtTime(this.enabled ? 0.78 : 0.0001, t, 0.02);
                    if (this.ambienceGain) {
                        this.ambienceGain.gain.setTargetAtTime(this.enabled ? 0.022 : 0, t, 0.05);
                    }
                    if (this.enabled && this.ctx.state === "suspended") {
                        this.ctx.resume().catch(() => { });
                    }
                }
                return this.enabled;
            }

            _ready() {
                if (!this.enabled || !this.ctx || !this.sfxBus) return false;
                if (this.ctx.state === "suspended") this.ctx.resume().catch(() => { });
                return true;
            }

            _tone(freq, endFreq, type, duration, gainStart, delay = 0, gainEnd = 0.0008, wet = true) {
                if (!this._ready()) return;
                try {
                    const t = this.ctx.currentTime + delay;
                    const osc = this.ctx.createOscillator();
                    const g = this.ctx.createGain();
                    osc.type = type;
                    osc.frequency.setValueAtTime(Math.max(20, freq), t);
                    if (endFreq !== freq) {
                        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
                    }
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.linearRampToValueAtTime(gainStart, t + Math.min(0.004, duration * 0.2));
                    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gainEnd), t + duration);
                    osc.connect(g);
                    g.connect(wet ? this.sfxBus : this.master);
                    osc.start(t);
                    osc.stop(t + duration + 0.02);
                } catch (e) { }
            }

            _noise(duration, gainStart, filterType, startFreq, endFreq, q = 1.0, delay = 0) {
                if (!this._ready() || !this.noiseBuffer) return;
                try {
                    const t = this.ctx.currentTime + delay;
                    const src = this.ctx.createBufferSource();
                    src.buffer = this.noiseBuffer;
                    const offset = Math.random() * 0.5;
                    const f = this.ctx.createBiquadFilter();
                    f.type = filterType;
                    f.frequency.setValueAtTime(Math.max(40, startFreq), t);
                    if (endFreq !== startFreq) {
                        f.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + duration);
                    }
                    f.Q.value = q;
                    const g = this.ctx.createGain();
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.linearRampToValueAtTime(gainStart, t + Math.min(0.003, duration * 0.2));
                    g.gain.exponentialRampToValueAtTime(0.0008, t + duration);
                    src.connect(f);
                    f.connect(g);
                    g.connect(this.sfxBus);
                    src.start(t, offset, Math.min(duration + 0.04, 1.4));
                } catch (e) { }
            }

            playUzi(isOverdrive = false) {
                const j = 0.92 + Math.random() * 0.16;
                const boost = isOverdrive ? 1.18 : 1.0;
                this._noise(0.045, 0.16, "bandpass", 2400 * j * boost, 900, 1.1);
                this._tone(310 * j * boost, 95, "sawtooth", 0.045, 0.09);
                this._tone(1250 * j, 620, "triangle", 0.02, 0.035);
            }

            playShotgun() {
                // Layered heavy blast + mechanical pump rack
                this._noise(0.07, 0.42, "highpass", 1800, 420, 0.7);
                this._noise(0.28, 0.36, "lowpass", 2200, 180, 1.2);
                this._tone(165, 34, "sine", 0.22, 0.48);
                this._tone(110, 42, "sawtooth", 0.16, 0.22);
                // Delayed pump rack "chk-chk"
                this._noise(0.04, 0.10, "bandpass", 2100, 1100, 2.2, 0.30);
                this._tone(520, 310, "triangle", 0.035, 0.06, 0.30);
                this._noise(0.045, 0.13, "bandpass", 1500, 2800, 2.5, 0.40);
                this._tone(380, 740, "triangle", 0.04, 0.07, 0.40);
            }

            playKatanaSwing(isSpin = false) {
                if (isSpin) {
                    this._noise(0.24, 0.24, "bandpass", 620, 2600, 1.6);
                    this._noise(0.18, 0.18, "bandpass", 2200, 500, 1.8, 0.08);
                    this._tone(520, 1180, "sawtooth", 0.16, 0.10);
                    this._tone(1180, 320, "sine", 0.18, 0.11, 0.07);
                } else {
                    const j = 0.92 + Math.random() * 0.16;
                    this._noise(0.11, 0.15, "bandpass", 900 * j, 3400, 2.0);
                    this._tone(720 * j, 280, "triangle", 0.08, 0.08);
                }
            }

            playKatanaHit(isSpin = false) {
                const j = 0.94 + Math.random() * 0.14;
                if (isSpin) {
                    // Massive anime finisher bass rip + electric crackle
                    this._tone(190, 28, "sine", 0.34, 0.56);
                    this._noise(0.18, 0.38, "bandpass", 3800, 520, 1.4);
                    this._tone(1480, 420, "sawtooth", 0.14, 0.16);
                    this._tone(2220, 1800, "sine", 0.24, 0.12, 0.02);
                } else {
                    this._noise(0.08, 0.24, "bandpass", 3200 * j, 1000, 1.6);
                    this._tone(860 * j, 240, "sawtooth", 0.07, 0.14);
                    this._tone(150, 55, "sine", 0.09, 0.24);
                }
            }

            playParry() {
                this._tone(1568, 1520, "sine", 0.42, 0.30);
                this._tone(2349, 2290, "triangle", 0.36, 0.24);
                this._tone(3136, 3020, "sine", 0.22, 0.12);
                this._tone(180, 44, "sine", 0.18, 0.38);
                this._noise(0.06, 0.22, "highpass", 4200, 1800, 1.0);
            }

            playHitConfirm(rankIdx = 0) {
                if (!this._ready()) return;
                const now = this.ctx.currentTime;
                if (now - this.lastHitTickTime < 0.032) return;
                this.lastHitTickTime = now;
                const f = 980 + rankIdx * 55 + Math.random() * 80;
                this._tone(f, f * 0.72, "triangle", 0.028, 0.06, 0, 0.0008, false);
            }

            playKillCrunch(heavy = false) {
                const dur = heavy ? 0.34 : 0.18;
                this._tone(heavy ? 130 : 175, 32, "sine", dur, heavy ? 0.46 : 0.32);
                this._noise(dur * 0.75, heavy ? 0.30 : 0.19, "lowpass", heavy ? 1600 : 2200, 140, 1.5);
                this._tone(heavy ? 480 : 660, 160, "triangle", 0.07, 0.09);
            }

            playShieldBlock() {
                const j = 0.94 + Math.random() * 0.12;
                this._tone(1680 * j, 1280, "square", 0.055, 0.09);
                this._tone(2420 * j, 2100, "sine", 0.09, 0.08);
            }

            playDash() {
                this._noise(0.14, 0.18, "bandpass", 550, 2600, 1.1);
                this._tone(260, 120, "sine", 0.10, 0.12);
            }

            playJump(isWall = false) {
                if (isWall) {
                    this._noise(0.06, 0.12, "bandpass", 1400, 600, 1.2);
                    this._tone(280, 520, "triangle", 0.08, 0.10);
                } else {
                    this._tone(190, 410, "sine", 0.085, 0.085);
                }
            }

            playLand(strength = 0.5) {
                const s = Utils.clamp(strength, 0.15, 1.0);
                this._tone(105, 38, "sine", 0.07, 0.14 * s);
                this._noise(0.05, 0.09 * s, "lowpass", 650, 140, 0.8);
            }

            playWeaponSwap() {
                this._tone(740, 980, "triangle", 0.032, 0.065, 0, 0.0008, false);
                this._noise(0.024, 0.06, "highpass", 3000, 1800, 1.2);
            }

            playExplosion(intensity = 1.0) {
                const k = Utils.clamp(intensity, 0.4, 1.6);
                this._noise(0.055, 0.36 * k, "highpass", 2400, 600, 0.8);
                this._tone(155, 26, "sine", 0.38, 0.52 * k);
                this._tone(88, 30, "sawtooth", 0.28, 0.24 * k);
                this._noise(0.55, 0.40 * k, "lowpass", 1100, 55, 2.4);
            }

            playShrineCast() {
                // Deep ominous domain expansion drop + dissonant ritual bell
                this._tone(130, 28, "sine", 0.85, 0.58);
                this._tone(65, 32, "sawtooth", 0.75, 0.26);
                this._noise(0.55, 0.28, "bandpass", 1800, 180, 1.8);
                this._tone(440, 434, "sine", 0.9, 0.14, 0.04);
                this._tone(466, 460, "sine", 0.8, 0.09, 0.04); // slight minor second tension
                this._tone(880, 868, "triangle", 0.5, 0.08, 0.06);
            }

            playShrineSlash() {
                if (!this._ready()) return;
                const now = this.ctx.currentTime;
                if (now - this.lastSlashTickTime < 0.09) return;
                this.lastSlashTickTime = now;
                const j = 0.85 + Math.random() * 0.3;
                this._noise(0.055, 0.09, "bandpass", 4200 * j, 1500, 2.2);
            }

            playLaser() {
                const j = 0.94 + Math.random() * 0.12;
                this._tone(860 * j, 220, "sawtooth", 0.09, 0.09);
            }

            playGruntShot() {
                const j = 0.9 + Math.random() * 0.2;
                this._noise(0.04, 0.075, "bandpass", 1800 * j, 700, 1.3);
                this._tone(240 * j, 110, "square", 0.038, 0.045);
            }

            playSniperCharge(progress = 0.5) {
                const f = 520 + progress * 920;
                this._tone(f, f * 1.06, "sine", 0.06, 0.05 + progress * 0.05);
            }

            playSniper() {
                this._noise(0.18, 0.32, "bandpass", 3400, 480, 1.0);
                this._tone(1320, 140, "sawtooth", 0.16, 0.20);
                this._tone(140, 38, "sine", 0.18, 0.32);
            }

            playBeep(pitch = 1.0) {
                this._tone(960 * pitch, 960 * pitch, "sine", 0.045, 0.09);
            }

            playHurt() {
                this._tone(170, 52, "sawtooth", 0.16, 0.28);
                this._noise(0.11, 0.20, "lowpass", 900, 160, 1.4);
            }

            playPickup(isOverdrive = false) {
                if (isOverdrive) {
                    this._tone(220, 880, "sawtooth", 0.36, 0.16);
                    this._tone(330, 1320, "triangle", 0.36, 0.14, 0.03);
                    this._tone(110, 55, "sine", 0.32, 0.34);
                } else {
                    this._tone(523.25, 523.25, "sine", 0.09, 0.16, 0);
                    this._tone(659.25, 659.25, "sine", 0.09, 0.16, 0.055);
                    this._tone(783.99, 783.99, "sine", 0.16, 0.20, 0.11);
                }
            }

            playRankUp(rankIdx = 1) {
                const base = 330 * Math.pow(1.09, rankIdx);
                this._tone(base, base, "triangle", 0.12, 0.14, 0);
                this._tone(base * 1.25, base * 1.25, "triangle", 0.12, 0.14, 0.05);
                this._tone(base * 1.5, base * 1.5, "sine", 0.26, 0.20, 0.10);
            }

            playWaveClear() {
                this._tone(392.0, 392.0, "triangle", 0.16, 0.18, 0);
                this._tone(493.88, 493.88, "triangle", 0.16, 0.18, 0.10);
                this._tone(587.33, 587.33, "sine", 0.30, 0.22, 0.20);
                this._tone(783.99, 783.99, "sine", 0.38, 0.18, 0.28);
            }

            playBossRoar() {
                this._tone(72, 34, "sawtooth", 0.85, 0.30);
                this._tone(75, 35.5, "sawtooth", 0.85, 0.24);
                this._tone(110, 28, "sine", 0.9, 0.42);
                this._noise(0.75, 0.28, "lowpass", 520, 80, 2.2);
            }
        }

        // ================== INPUT HANDLER (with buffer support) ==================
        class InputHandler {
            constructor(canvas) {
                this.keys = {};
                this.pressBuffers = {}; // key -> remaining frames
                this.wheelDelta = 0;
                this.hasInteracted = false;
                this.mouse = {
                    x: 420,
                    y: 260,
                    hasMoved: false,
                    down: false,
                    pressBuffer: 0
                };
                this.canvas = canvas;
                this.bufferLife = 7;

                window.addEventListener("keydown", (e) => this._onKeyDown(e), { passive: false });
                window.addEventListener("keyup", (e) => this._onKeyUp(e));
                window.addEventListener("blur", () => this._onBlur());
                canvas.addEventListener("mousemove", (e) => this._onMouseMove(e));
                canvas.addEventListener("mousedown", (e) => this._onMouseDown(e));
                window.addEventListener("mouseup", (e) => this._onMouseUp(e));
                canvas.addEventListener("wheel", (e) => this._onWheel(e), { passive: false });
                canvas.addEventListener("contextmenu", (e) => e.preventDefault());
            }

            _normalizeKey(e) {
                const k = e.key.toLowerCase();
                if (k === " ") return "space";
                return k;
            }

            _onKeyDown(e) {
                const k = this._normalizeKey(e);
                if (k === "space" || k === "arrowup" || k === "arrowdown" || k === "arrowleft" || k === "arrowright") {
                    e.preventDefault();
                }
                if (!this.keys[k]) {
                    this.pressBuffers[k] = this.bufferLife;
                }
                this.keys[k] = true;
                this.hasInteracted = true;
                if (window.gameInstance && window.gameInstance.sound) window.gameInstance.sound.init();
            }

            _onKeyUp(e) {
                const k = this._normalizeKey(e);
                this.keys[k] = false;
            }

            _onBlur() {
                this.keys = {};
                this.mouse.down = false;
            }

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
                if (e.button === 0) {
                    this.mouse.down = true;
                    this.mouse.pressBuffer = this.bufferLife;
                    this.hasInteracted = true;
                }
                if (window.gameInstance && window.gameInstance.sound) window.gameInstance.sound.init();
            }

            _onMouseUp(e) {
                if (e.button === 0) this.mouse.down = false;
            }

            _onWheel(e) {
                e.preventDefault();
                if (Math.abs(e.deltaY) > 4) {
                    this.wheelDelta += e.deltaY > 0 ? 1 : -1;
                }
            }

            isDown(key) { return !!this.keys[key]; }
            anyDown(keys) { return keys.some((k) => !!this.keys[k]); }
            isPressed(key) { return (this.pressBuffers[key] || 0) > 0; }
            consumePress(key) {
                if ((this.pressBuffers[key] || 0) > 0) {
                    this.pressBuffers[key] = 0;
                    return true;
                }
                return false;
            }
            consumeAnyPress(keys) {
                let hit = false;
                for (const k of keys) {
                    if ((this.pressBuffers[k] || 0) > 0) {
                        this.pressBuffers[k] = 0;
                        hit = true;
                    }
                }
                return hit;
            }
            isMousePressed() { return this.mouse.pressBuffer > 0; }
            consumeMousePress() {
                if (this.mouse.pressBuffer > 0) {
                    this.mouse.pressBuffer = 0;
                    return true;
                }
                return false;
            }
            consumeWheel() {
                const d = this.wheelDelta;
                this.wheelDelta = 0;
                return d;
            }

            // During active play we expire buffers gently; during hitstop we preserve presses!
            tickFrame(inHitstop = false) {
                if (inHitstop) {
                    // Refresh live presses made during hitstop so they fire cleanly on release
                    return;
                }
                for (const k in this.pressBuffers) {
                    if (this.pressBuffers[k] > 0) this.pressBuffers[k]--;
                    if (this.pressBuffers[k] <= 0) delete this.pressBuffers[k];
                }
                if (this.mouse.pressBuffer > 0) this.mouse.pressBuffer--;
                this.wheelDelta = 0;
            }

            clearAllBuffers() {
                this.pressBuffers = {};
                this.mouse.pressBuffer = 0;
                this.wheelDelta = 0;
            }
        }

        // ================== PHYSICS SYSTEM ==================
        class PhysicsSystem {
            constructor(level) { this.level = level; }

            applyGravity(entity, isFastFall = false) {
                const p = Config.PHYSICS;
                let g = p.GRAVITY_RISE;
                let maxV = p.TERMINAL_VELOCITY;
                if (entity instanceof Player && !entity.onGround) {
                    if (isFastFall && entity.dy >= -1) {
                        g = p.GRAVITY_FASTFALL;
                        maxV = p.FASTFALL_TERMINAL;
                    } else if (Math.abs(entity.dy) < p.APEX_THRESHOLD) {
                        g = p.GRAVITY_APEX;
                    } else if (entity.dy > 0) {
                        g = p.GRAVITY_FALL;
                    }
                }
                entity.dy = Math.min(maxV, entity.dy + g);
            }

            applyFriction(entity) {
                const friction = entity.onGround ? Config.PHYSICS.GROUND_FRICTION : Config.PHYSICS.AIR_RESISTANCE;
                entity.dx *= friction;
                if (Math.abs(entity.dx) < 0.08) entity.dx = 0;
            }

            resolveCollisions(entity) {
                const plats = this.level.platforms;
                const wasOnWall = entity.onWall;
                if (wasOnWall && entity.dy > Config.PHYSICS.WALL_SLIDE_SPEED && !entity.onGround && entity instanceof Player) {
                    entity.dy = Config.PHYSICS.WALL_SLIDE_SPEED;
                }

                let nextX = entity.x + entity.dx;
                let nextY = entity.y + entity.dy;
                entity.onGround = false;
                entity.onWall = false;

                // Horizontal resolution
                for (const plat of plats) {
                    if (Utils.checkAABB({ x: nextX, y: entity.y, width: entity.width, height: entity.height }, plat)) {
                        if (entity.dx > 0) { nextX = plat.x - entity.width; entity.onWall = "right"; }
                        else if (entity.dx < 0) { nextX = plat.x + plat.width; entity.onWall = "left"; }
                        entity.dx = 0;
                    }
                }

                // Vertical resolution
                for (const plat of plats) {
                    if (Utils.checkAABB({ x: nextX, y: nextY, width: entity.width, height: entity.height }, plat)) {
                        if (entity.dy > 0) { nextY = plat.y - entity.height; entity.onGround = true; }
                        else if (entity.dy < 0) { nextY = plat.y + plat.height; }
                        entity.dy = 0;
                    }
                }

                entity.x = Utils.clamp(nextX, 0, Config.WORLD.WIDTH - entity.width);
                entity.y = nextY;

                // Wall proximity probe so wall-sliding doesn't flicker when dx hits 0
                if (!entity.onGround && !entity.onWall) {
                    const pad = 2.2;
                    for (const plat of plats) {
                        if (entity.y + entity.height <= plat.y + 4 || entity.y >= plat.y + plat.height - 4) continue;
                        if (Math.abs(entity.x + entity.width - plat.x) <= pad) {
                            entity.onWall = "right";
                            break;
                        }
                        if (Math.abs(entity.x - (plat.x + plat.width)) <= pad) {
                            entity.onWall = "left";
                            break;
                        }
                    }
                }
            }

            resolveEntitySeparation(entities) {
                for (let i = 0; i < entities.length; i++) {
                    const e1 = entities[i];
                    if (e1.isDead || e1.spawnDelay > 0) continue;
                    for (let j = i + 1; j < entities.length; j++) {
                        const e2 = entities[j];
                        if (e2.isDead || e2.spawnDelay > 0) continue;
                        if (Utils.checkAABB(e1, e2)) {
                            const cx1 = e1.x + e1.width / 2;
                            const cy1 = e1.y + e1.height / 2;
                            const cx2 = e2.x + e2.width / 2;
                            const cy2 = e2.y + e2.height / 2;
                            let dx = cx1 - cx2;
                            let dy = cy1 - cy2;
                            let d = Math.hypot(dx, dy);
                            if (d < 0.01) { dx = 1; dy = 0; d = 1; }
                            const nx = dx / d;
                            const ny = dy / d;
                            const force = Config.PHYSICS.ENTITY_REPULSION;
                            const m1 = e1.typeName === "boss" ? 0.15 : (e1.typeName === "juggernaut" ? 0.35 : 1.0);
                            const m2 = e2.typeName === "boss" ? 0.15 : (e2.typeName === "juggernaut" ? 0.35 : 1.0);
                            e1.dx += nx * force * m1;
                            e1.dy += ny * force * 0.4 * m1;
                            e2.dx -= nx * force * m2;
                            e2.dy -= ny * force * 0.4 * m2;
                        }
                    }
                }
            }
        }

        // ================== CAMERA (Lookahead, Trauma Shake, Zoom Punch) ==================
        class Camera {
            constructor() {
                this.x = 0;
                this.y = 650;
                this.trauma = 0;
                this.kickX = 0;
                this.kickY = 0;
                this.zoom = 1.0;
                this.zoomTarget = 1.0;
                this.shakeX = 0;
                this.shakeY = 0;
                this.shakeRot = 0;
                this.time = 0;
            }

            shake(amount) {
                // Convert legacy shake values (1..25) into smooth trauma (0..1)
                const add = Utils.clamp(amount / 18, 0.08, 1.0);
                this.trauma = Math.min(1.0, Math.max(this.trauma, add * 0.92) + add * 0.18);
            }

            kick(vx, vy) {
                this.kickX = Utils.clamp(this.kickX + vx, -24, 24);
                this.kickY = Utils.clamp(this.kickY + vy, -20, 20);
            }

            punchZoom(amount) {
                this.zoom = Math.max(this.zoom, 1.0 + amount);
            }

            snapTo(target, viewW, viewH) {
                const tx = Utils.clamp(target.x + target.width / 2 - viewW / 2, 0, Config.WORLD.WIDTH - viewW);
                const ty = Utils.clamp(target.y + target.height / 2 - viewH / 2, 0, Config.WORLD.HEIGHT - viewH);
                this.x = tx;
                this.y = ty;
                this.trauma = 0;
                this.kickX = 0;
                this.kickY = 0;
                this.zoom = 1.0;
            }

            update(target, mouse, viewW, viewH, inHitstop = false) {
                this.time += 1;
                // Gentle lookahead toward aim cursor + subtle velocity lead
                let lookX = 0;
                let lookY = 0;
                if (mouse && mouse.hasMoved) {
                    lookX = ((mouse.x - viewW / 2) / (viewW / 2)) * 58;
                    lookY = ((mouse.y - viewH / 2) / (viewH / 2)) * 34;
                }
                lookX += Utils.clamp(target.dx * 5.2, -36, 36);
                lookY += Utils.clamp(target.dy * 2.2, -20, 20);

                const desiredX = Utils.clamp(target.x + target.width / 2 + lookX - viewW / 2, 0, Config.WORLD.WIDTH - viewW);
                const desiredY = Utils.clamp(target.y + target.height / 2 + lookY - viewH / 2, 0, Config.WORLD.HEIGHT - viewH);

                if (!inHitstop) {
                    this.x = Utils.damp(this.x, desiredX, 0.12);
                    this.y = Utils.damp(this.y, desiredY, 0.11);
                }

                this.kickX = Utils.damp(this.kickX, 0, 0.22);
                this.kickY = Utils.damp(this.kickY, 0, 0.22);
                this.zoom = Utils.damp(this.zoom, this.zoomTarget, inHitstop ? 0.06 : 0.14);

                if (this.trauma > 0) {
                    const mag = this.trauma * this.trauma;
                    const s = inHitstop ? 0.45 : 1.0;
                    this.shakeX = (Math.sin(this.time * 1.91) * 0.6 + Utils.rand(-0.55, 0.55)) * 13 * mag * s;
                    this.shakeY = (Math.cos(this.time * 2.37) * 0.6 + Utils.rand(-0.55, 0.55)) * 10 * mag * s;
                    this.shakeRot = Math.sin(this.time * 1.73) * 0.012 * mag * s;
                    this.trauma = Math.max(0, this.trauma - (inHitstop ? 0.015 : 0.042));
                } else {
                    this.shakeX = 0;
                    this.shakeY = 0;
                    this.shakeRot = 0;
                }
            }

            get renderX() { return this.x + this.kickX + this.shakeX; }
            get renderY() { return this.y + this.kickY + this.shakeY; }
        }

        // ================== PARTICLE, SHARD, CASING & DECAL SYSTEM ==================
        class Particle {
            constructor(x, y, type, color, opts = {}) {
                this.x = x;
                this.y = y;
                this.prevX = x;
                this.prevY = y;
                this.type = type;
                this.color = color;
                this.life = 1.0;
                this.size = opts.size || 3;
                this.dx = opts.dx !== undefined ? opts.dx : 0;
                this.dy = opts.dy !== undefined ? opts.dy : 0;
                this.decay = opts.decay || 0.05;
                this.angle = opts.angle !== undefined ? opts.angle : Utils.rand(0, Math.PI * 2);
                this.rotSpeed = opts.rotSpeed || 0;
                this.gravity = opts.gravity !== undefined ? opts.gravity : 0;
                this.drag = opts.drag !== undefined ? opts.drag : 1.0;
                this.radius = opts.radius || 4;
                this.maxRadius = opts.maxRadius || 60;
                this.scaleX = opts.scaleX || 1;
                this.scaleY = opts.scaleY || 1;
                this.width = opts.width || 24;
                this.height = opts.height || 24;
                this.bounce = opts.bounce || false;
            }

            update(context) {
                this.prevX = this.x;
                this.prevY = this.y;

                if (this.type === "shockwave") {
                    this.radius = Utils.lerp(this.radius, this.maxRadius, 0.24);
                    this.life -= this.decay;
                    return;
                }

                this.dy += this.gravity;
                this.dx *= this.drag;
                if (this.type === "smoke") {
                    this.dy *= 0.96;
                    this.size += 0.38;
                }
                this.x += this.dx;
                this.y += this.dy;
                this.angle += this.rotSpeed;
                this.life -= this.decay;

                if (this.bounce && context && context.level && this.life > 0.1) {
                    for (const p of context.level.platforms) {
                        if (this.x >= p.x && this.x <= p.x + p.width && this.y >= p.y && this.y <= p.y + p.height) {
                            if (this.prevY <= p.y + 4) {
                                this.y = p.y - 1;
                                this.dy = -Math.abs(this.dy) * 0.42;
                                this.dx *= 0.65;
                            } else if (this.prevY >= p.y + p.height - 4) {
                                this.y = p.y + p.height + 1;
                                this.dy = Math.abs(this.dy) * 0.42;
                            } else {
                                this.x = this.prevX;
                                this.dx = -this.dx * 0.45;
                            }
                            this.rotSpeed *= 0.7;
                            break;
                        }
                    }
                }
            }

            draw(ctx, isHitstop = false) {
                const a = Math.max(0, this.life);
                if (a <= 0.01) return;

                if (this.type === "shockwave") {
                    ctx.save();
                    ctx.globalAlpha = a;
                    ctx.strokeStyle = isHitstop ? "#ffffff" : this.color;
                    ctx.lineWidth = Math.max(0.8, 4.5 * a);
                    ctx.beginPath();
                    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
                    ctx.stroke();
                    if (a > 0.45 && !isHitstop) {
                        ctx.globalAlpha = a * 0.45;
                        ctx.lineWidth = 1.2;
                        ctx.beginPath();
                        ctx.arc(this.x, this.y, this.radius * 0.84, 0, Math.PI * 2);
                        ctx.stroke();
                    }
                    ctx.restore();
                    return;
                }

                if (this.type === "spark") {
                    // Velocity-aligned elongated spark streak
                    const speed = Math.hypot(this.dx, this.dy);
                    const ang = speed > 0.1 ? Math.atan2(this.dy, this.dx) : this.angle;
                    const len = Math.max(this.size * 1.4, speed * 1.75 + 2);
                    ctx.save();
                    ctx.translate(this.x, this.y);
                    ctx.rotate(ang);
                    ctx.globalAlpha = a;
                    ctx.fillStyle = isHitstop ? "#ffffff" : this.color;
                    ctx.fillRect(-len * 0.6, -this.size * 0.34, len, this.size * 0.68);
                    ctx.fillStyle = "#ffffff";
                    ctx.globalAlpha = a * 0.8;
                    ctx.fillRect(-len * 0.25, -this.size * 0.16, len * 0.55, this.size * 0.32);
                    ctx.restore();
                    return;
                }

                if (this.type === "shard") {
                    ctx.save();
                    ctx.translate(this.x, this.y);
                    ctx.rotate(this.angle);
                    ctx.globalAlpha = a;
                    ctx.fillStyle = isHitstop ? "#000000" : this.color;
                    ctx.beginPath();
                    ctx.moveTo(-this.size, -this.size * 0.5);
                    ctx.lineTo(this.size * 1.1, 0);
                    ctx.lineTo(-this.size * 0.4, this.size * 0.75);
                    ctx.closePath();
                    ctx.fill();
                    if (isHitstop) {
                        ctx.strokeStyle = "#fff";
                        ctx.lineWidth = 1;
                        ctx.stroke();
                    }
                    ctx.restore();
                    return;
                }

                if (this.type === "smoke") {
                    ctx.save();
                    ctx.globalAlpha = a * 0.32;
                    ctx.fillStyle = isHitstop ? "#151820" : this.color;
                    ctx.beginPath();
                    ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                    return;
                }

                if (this.type === "dust") {
                    ctx.save();
                    ctx.globalAlpha = a * 0.55;
                    ctx.fillStyle = this.color;
                    ctx.beginPath();
                    ctx.arc(this.x, this.y, this.size * (0.6 + (1 - a) * 0.7), 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                    return;
                }

                if (this.type === "slash") {
                    ctx.save();
                    ctx.translate(this.x, this.y);
                    ctx.rotate(this.angle);
                    ctx.globalAlpha = a;
                    ctx.fillStyle = isHitstop ? "#ffffff" : this.color;
                    const half = this.size * 0.5 * (0.8 + (1 - a) * 0.35);
                    const w = Math.max(0.8, 2.8 * a);
                    ctx.beginPath();
                    ctx.moveTo(-half, 0);
                    ctx.lineTo(0, -w);
                    ctx.lineTo(half, 0);
                    ctx.lineTo(0, w);
                    ctx.closePath();
                    ctx.fill();
                    ctx.restore();
                    return;
                }

                if (this.type === "ghost") {
                    ctx.save();
                    ctx.translate(this.x, this.y + this.height * 0.5);
                    ctx.rotate(this.angle);
                    ctx.scale(this.scaleX, this.scaleY);
                    ctx.globalAlpha = a * 0.45;
                    ctx.fillStyle = isHitstop ? "#000000" : this.color;
                    ctx.fillRect(-this.width / 2, -this.height, this.width, this.height);
                    ctx.restore();
                    return;
                }

                if (this.type === "muzzle") {
                    ctx.save();
                    ctx.translate(this.x, this.y);
                    ctx.rotate(this.angle);
                    ctx.globalAlpha = a;
                    ctx.fillStyle = this.color;
                    ctx.beginPath();
                    ctx.moveTo(this.size * 1.9, 0);
                    ctx.lineTo(0, -this.size * 0.55);
                    ctx.lineTo(-this.size * 0.3, 0);
                    ctx.lineTo(0, this.size * 0.55);
                    ctx.closePath();
                    ctx.fill();
                    ctx.fillStyle = "#ffffff";
                    ctx.beginPath();
                    ctx.arc(0, 0, this.size * 0.45, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                    return;
                }

                // Default trail / tiny square ember
                ctx.save();
                ctx.globalAlpha = a * 0.72;
                ctx.fillStyle = this.color;
                ctx.fillRect(this.x - this.size / 2, this.y - this.size / 2, this.size, this.size);
                ctx.restore();
            }
        }

        class ShellCasing {
            constructor(x, y, gunAngle, isShotgun = false) {
                this.x = x;
                this.y = y;
                this.prevY = y;
                const backSide = Math.cos(gunAngle) >= 0 ? -1 : 1;
                const ejectAngle = gunAngle + backSide * Utils.rand(1.15, 1.65);
                const speed = Utils.rand(isShotgun ? 3.5 : 2.6, isShotgun ? 5.6 : 4.6);
                this.dx = Math.cos(ejectAngle) * speed;
                this.dy = Math.sin(ejectAngle) * speed - Utils.rand(1.8, 3.2);
                this.rotation = Math.random() * Math.PI * 2;
                this.rotSpeed = Utils.rand(-0.38, 0.38);
                this.life = 1.0;
                this.decay = isShotgun ? 0.008 : 0.011;
                this.bounces = 3;
                this.isShotgun = isShotgun;
                this.settled = false;
            }

            update(context) {
                this.life -= this.decay;
                if (this.settled) return;

                this.prevY = this.y;
                this.dy += 0.34;
                this.x += this.dx;
                this.y += this.dy;
                this.rotation += this.rotSpeed;

                if (context && context.level) {
                    for (const plat of context.level.platforms) {
                        if (this.x >= plat.x && this.x <= plat.x + plat.width &&
                            this.y >= plat.y && this.y <= plat.y + plat.height) {
                            if (this.bounces > 0) {
                                if (this.prevY <= plat.y + 4) {
                                    this.y = plat.y - 1;
                                    this.dy = -Math.abs(this.dy) * 0.42;
                                    this.dx *= 0.68;
                                    this.rotSpeed *= 0.62;
                                } else {
                                    this.dx = -this.dx * 0.4;
                                }
                                this.bounces--;
                            } else {
                                this.y = plat.y - 1;
                                this.dx = 0;
                                this.dy = 0;
                                this.rotation = 0;
                                this.settled = true;
                            }
                            break;
                        }
                    }
                }
            }

            draw(ctx) {
                ctx.save();
                ctx.translate(this.x, this.y);
                ctx.rotate(this.rotation);
                ctx.globalAlpha = Math.min(1, this.life * 2.2);
                if (this.isShotgun) {
                    ctx.fillStyle = "#ff3b5c";
                    ctx.fillRect(-3.5, -1.5, 5, 3);
                    ctx.fillStyle = "#ffe066";
                    ctx.fillRect(1.5, -1.5, 2, 3);
                } else {
                    ctx.fillStyle = "#f2c94c";
                    ctx.fillRect(-2.2, -1, 4.4, 2);
                }
                ctx.restore();
            }
        }

        class ScorchDecal {
            constructor(x, y, radius, color) {
                this.x = x;
                this.y = y;
                this.radius = radius;
                this.color = color;
                this.life = 1.0;
                this.decay = 0.004;
            }
            update() { this.life -= this.decay; }
            draw(ctx) {
                ctx.save();
                ctx.globalAlpha = Math.max(0, this.life * 0.42);
                ctx.fillStyle = this.color;
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
        }

        class FloatText {
            constructor(x, y, text, color, size = 11, opts = {}) {
                this.x = x;
                this.y = y;
                this.text = text;
                this.color = color;
                this.size = size;
                this.life = 1.0;
                this.decay = opts.decay || 0.024;
                this.dy = opts.dy !== undefined ? opts.dy : -1.35;
                this.dx = opts.dx || Utils.rand(-0.4, 0.4);
                this.pop = 1.5;
            }

            update() {
                this.x += this.dx;
                this.y += this.dy;
                this.dy *= 0.94;
                this.dx *= 0.94;
                this.pop = Utils.lerp(this.pop, 1.0, 0.25);
                this.life -= this.decay;
            }

            draw(ctx) {
                const a = Math.min(1, Math.max(0, this.life * 1.4));
                ctx.save();
                ctx.translate(this.x, this.y);
                ctx.scale(this.pop, this.pop);
                ctx.globalAlpha = a;
                ctx.font = `900 italic ${this.size}px "Bahnschrift", "DIN Alternate", "Segoe UI", sans-serif`;
                ctx.textAlign = "center";
                ctx.lineWidth = 3;
                ctx.strokeStyle = "rgba(0, 0, 0, 0.85)";
                ctx.strokeText(this.text, 0, 0);
                ctx.fillStyle = this.color;
                ctx.fillText(this.text, 0, 0);
                ctx.restore();
            }
        }

        class ParticleSystem {
            constructor() {
                this.particles = [];
                this.casings = [];
                this.floatTexts = [];
                this.decals = [];
                this.beams = []; // Fading sniper trails
                this.maxParticles = 420;
            }

            reset() {
                this.particles = [];
                this.casings = [];
                this.floatTexts = [];
                this.decals = [];
                this.beams = [];
            }

            _push(p) {
                if (this.particles.length >= this.maxParticles) {
                    this.particles.shift();
                }
                this.particles.push(p);
            }

            update(context, inHitstop = false) {
                for (let i = this.particles.length - 1; i >= 0; i--) {
                    // During hitstop only shockwaves & slashes crawl subtly
                    if (inHitstop && this.particles[i].type !== "shockwave" && this.particles[i].type !== "slash") continue;
                    this.particles[i].update(context);
                    if (this.particles[i].life <= 0) this.particles.splice(i, 1);
                }
                if (!inHitstop) {
                    for (let i = this.casings.length - 1; i >= 0; i--) {
                        this.casings[i].update(context);
                        if (this.casings[i].life <= 0) this.casings.splice(i, 1);
                    }
                    for (let i = this.decals.length - 1; i >= 0; i--) {
                        this.decals[i].update();
                        if (this.decals[i].life <= 0) this.decals.splice(i, 1);
                    }
                    for (let i = this.beams.length - 1; i >= 0; i--) {
                        this.beams[i].life -= this.beams[i].decay;
                        if (this.beams[i].life <= 0) this.beams.splice(i, 1);
                    }
                }
                for (let i = this.floatTexts.length - 1; i >= 0; i--) {
                    this.floatTexts[i].update();
                    if (this.floatTexts[i].life <= 0) this.floatTexts.splice(i, 1);
                }
            }

            drawDecals(ctx) {
                for (const d of this.decals) d.draw(ctx);
            }

            draw(ctx, isHitstop = false) {
                if (!isHitstop) {
                    for (const b of this.beams) {
                        ctx.save();
                        ctx.globalAlpha = Math.max(0, b.life);
                        ctx.strokeStyle = b.color;
                        ctx.lineWidth = b.width * b.life;
                        ctx.beginPath();
                        ctx.moveTo(b.x1, b.y1);
                        ctx.lineTo(b.x2, b.y2);
                        ctx.stroke();
                        ctx.strokeStyle = "#ffffff";
                        ctx.lineWidth = Math.max(0.5, b.width * 0.35 * b.life);
                        ctx.stroke();
                        ctx.restore();
                    }
                    for (const c of this.casings) c.draw(ctx);
                }
                for (const p of this.particles) p.draw(ctx, isHitstop);
                if (!isHitstop) {
                    for (const ft of this.floatTexts) ft.draw(ctx);
                }
            }

            emitDust(x, y, count = 5, dirX = 0) {
                for (let i = 0; i < count; i++) {
                    this._push(new Particle(x + Utils.rand(-4, 4), y + Utils.rand(-2, 2), "dust", "#8fa4be", {
                        dx: dirX * Utils.rand(0.4, 2.0) + Utils.rand(-1.2, 1.2),
                        dy: -Utils.rand(0.3, 1.8),
                        size: Utils.rand(2.2, 4.5),
                        decay: Utils.rand(0.04, 0.065),
                        drag: 0.92
                    }));
                }
            }

            emitExplosion(x, y, color, count = 12, speedScale = 1.0) {
                for (let i = 0; i < count; i++) {
                    const ang = Utils.rand(0, Math.PI * 2);
                    const spd = Utils.rand(2.2, 7.2) * speedScale;
                    this._push(new Particle(x, y, "spark", color, {
                        dx: Math.cos(ang) * spd,
                        dy: Math.sin(ang) * spd - 0.6,
                        size: Utils.rand(2.0, 3.8),
                        decay: Utils.rand(0.042, 0.075),
                        gravity: 0.16,
                        drag: 0.94,
                        bounce: true
                    }));
                }
            }

            emitDirectionalSparks(x, y, angle, color, count = 8, spread = 0.65, speed = 7) {
                for (let i = 0; i < count; i++) {
                    const a = angle + Utils.rand(-spread, spread);
                    const spd = Utils.rand(speed * 0.45, speed * 1.25);
                    this._push(new Particle(x, y, "spark", color, {
                        dx: Math.cos(a) * spd,
                        dy: Math.sin(a) * spd,
                        size: Utils.rand(2.0, 3.6),
                        decay: Utils.rand(0.05, 0.09),
                        gravity: 0.14,
                        drag: 0.93,
                        bounce: true
                    }));
                }
            }

            emitShards(x, y, color, count = 8, baseDx = 0, baseDy = 0) {
                for (let i = 0; i < count; i++) {
                    const ang = Utils.rand(0, Math.PI * 2);
                    const spd = Utils.rand(2.5, 6.8);
                    this._push(new Particle(x + Utils.rand(-6, 6), y + Utils.rand(-6, 6), "shard", i % 3 === 0 ? "#1a1f2d" : color, {
                        dx: Math.cos(ang) * spd + baseDx * 0.35,
                        dy: Math.sin(ang) * spd - 2.6 + baseDy * 0.25,
                        size: Utils.rand(3.5, 7.2),
                        decay: Utils.rand(0.018, 0.032),
                        rotSpeed: Utils.rand(-0.28, 0.28),
                        gravity: 0.26,
                        drag: 0.985,
                        bounce: true
                    }));
                }
            }

            emitSmoke(x, y, color = "#657184", count = 4, spread = 1.6) {
                for (let i = 0; i < count; i++) {
                    this._push(new Particle(x + Utils.rand(-4, 4), y + Utils.rand(-4, 4), "smoke", color, {
                        dx: Utils.rand(-spread, spread),
                        dy: Utils.rand(-spread * 1.1, -0.2),
                        size: Utils.rand(4, 9),
                        decay: Utils.rand(0.022, 0.038)
                    }));
                }
            }

            emitMuzzle(x, y, angle, color = "#ffe8a0", size = 10) {
                this._push(new Particle(x, y, "muzzle", color, {
                    angle,
                    size,
                    decay: 0.28
                }));
            }

            emitTrail(x, y, color, size = 2.8) {
                if (Math.random() > 0.35) {
                    this._push(new Particle(x, y, "trail", color, {
                        size,
                        decay: 0.14
                    }));
                }
            }

            emitGhost(entity, color, angle = 0) {
                this._push(new Particle(entity.x + entity.width / 2, entity.y + entity.height / 2, "ghost", color, {
                    width: entity.width,
                    height: entity.height,
                    scaleX: entity.scaleX,
                    scaleY: entity.scaleY,
                    angle,
                    decay: 0.11
                }));
            }

            emitSlash(x, y, color, size = 50, angle = null) {
                this._push(new Particle(x, y, "slash", color, {
                    size,
                    angle: angle !== null ? angle : Utils.rand(0, Math.PI * 2),
                    decay: 0.14
                }));
            }

            emitShellCasing(x, y, angle, isShotgun = false) {
                if (this.casings.length > 70) this.casings.shift();
                this.casings.push(new ShellCasing(x, y, angle, isShotgun));
            }

            emitShockwave(x, y, maxRadius, color, decay = 0.065) {
                this._push(new Particle(x, y, "shockwave", color, {
                    radius: Math.max(4, maxRadius * 0.1),
                    maxRadius,
                    decay
                }));
            }

            emitDecal(x, y, radius = 4, color = "#000000") {
                if (this.decals.length > 48) this.decals.shift();
                this.decals.push(new ScorchDecal(x, y, radius, color));
            }

            emitBeam(x1, y1, x2, y2, color, width = 4, decay = 0.055) {
                this.beams.push({ x1, y1, x2, y2, color, width, life: 1.0, decay });
            }

            emitFloatText(x, y, text, color, size = 11, opts = {}) {
                if (this.floatTexts.length > 26) this.floatTexts.shift();
                this.floatTexts.push(new FloatText(x, y, text, color, size, opts));
            }
        }

        // ================== UI MANAGER (Sleek Minimal HUD) ==================
        class UIManager {
            constructor() {
                this.uiLayer = document.getElementById("ui-layer");
                this.hpFill = document.getElementById("hp-fill");
                this.hpDrain = document.getElementById("hp-drain");
                this.hpVal = document.getElementById("hp-val");
                this.jumpsContainer = document.getElementById("jumps-container");
                this.dashesContainer = document.getElementById("dashes-container");
                this.weaponNameEl = document.getElementById("weapon-name");
                this.enemyCountVal = document.getElementById("enemy-count-val");
                this.waveVal = document.getElementById("wave-val");
                this.scoreVal = document.getElementById("score-val");

                this.slots = [
                    document.getElementById("slot-0"),
                    document.getElementById("slot-1"),
                    document.getElementById("slot-2")
                ];
                this.slotBars = [
                    document.getElementById("slot-bar-0"),
                    document.getElementById("slot-bar-1"),
                    document.getElementById("slot-bar-2")
                ];
                this.slotShrine = document.getElementById("slot-shrine");
                this.shrineCdFill = document.getElementById("shrine-cd-fill");

                this.styleBadge = document.getElementById("style-badge");
                this.styleTitle = document.getElementById("style-title");
                this.styleFill = document.getElementById("style-fill");
                this.overdriveBadge = document.getElementById("overdrive-badge");
                this.odFill = document.getElementById("od-fill");

                this.bossHud = document.getElementById("boss-hud");
                this.bossName = document.getElementById("boss-name");
                this.bossPhaseLbl = document.getElementById("boss-phase-lbl");
                this.bossHpFill = document.getElementById("boss-hp-fill");
                this.bossHpDrain = document.getElementById("boss-hp-drain");

                this.waveBanner = document.getElementById("wave-banner");
                this.waveTitle = document.getElementById("wave-title");
                this.waveSub = document.getElementById("wave-sub");

                this.gameoverOverlay = document.getElementById("gameover-overlay");
                this.goWaveVal = document.getElementById("go-wave-val");
                this.goKillsVal = document.getElementById("go-kills-val");
                this.goRankVal = document.getElementById("go-rank-val");
                this.goScoreVal = document.getElementById("go-score-val");
                this.rebootBtn = document.getElementById("reboot-btn");
                this.audioToggle = document.getElementById("audio-toggle");
                this.controlsHint = document.getElementById("controls-hint");

                this.jumpPips = [];
                this.dashPips = [];
                this.hpDrainPct = 100;
                this.bossDrainPct = 100;
                this.styleBumpTimer = 0;
                this.styleRankUpTimer = 0;
                this._waveTimer = null;

                if (this.rebootBtn) {
                    this.rebootBtn.addEventListener("click", () => {
                        if (window.gameInstance) window.gameInstance.reset();
                    });
                }
                if (this.audioToggle) {
                    this.audioToggle.addEventListener("click", () => {
                        if (window.gameInstance) window.gameInstance.toggleAudio();
                    });
                }
            }

            init(maxJumps) {
                this._createPips(this.jumpsContainer, this.jumpPips, maxJumps);
                this._createDashPips(this.dashesContainer, this.dashPips);
                this.hpDrainPct = 100;
                this.bossDrainPct = 100;
                this.hideGameOver();
                if (this.bossHud) this.bossHud.classList.remove("active");
                if (this.waveBanner) {
                    clearTimeout(this._waveTimer);
                    this.waveBanner.classList.remove("show", "clear");
                }
            }

            bumpStyle(isRankUp = false) {
                if (isRankUp) this.styleRankUpTimer = 18;
                else this.styleBumpTimer = 8;
            }

            showWaveBanner(title, subtitle, isClear = false) {
                if (!this.waveBanner) return;
                if (this.waveTitle) this.waveTitle.textContent = title;
                if (this.waveSub) this.waveSub.textContent = subtitle;
                this.waveBanner.classList.toggle("clear", isClear);
                this.waveBanner.classList.add("show");
                clearTimeout(this._waveTimer);
                this._waveTimer = setTimeout(() => {
                    this.waveBanner.classList.remove("show");
                }, 1450);
            }

            showGameOver(stats) {
                if (!this.gameoverOverlay) return;
                if (this.goWaveVal) this.goWaveVal.textContent = stats.wave || 1;
                if (this.goKillsVal) this.goKillsVal.textContent = stats.kills || 0;
                if (this.goRankVal) {
                    this.goRankVal.textContent = stats.rank || "D";
                    this.goRankVal.style.color = stats.rankColor || "#ff2d55";
                }
                if (this.goScoreVal) this.goScoreVal.textContent = (stats.score || 0).toLocaleString();
                this.gameoverOverlay.classList.add("active");
            }

            hideGameOver() {
                if (this.gameoverOverlay) this.gameoverOverlay.classList.remove("active");
            }

            _createPips(container, array, count) {
                container.innerHTML = "";
                array.length = 0;
                for (let i = 0; i < count; i++) {
                    const pip = document.createElement("div");
                    pip.className = "pip";
                    container.appendChild(pip);
                    array.push(pip);
                }
            }

            _createDashPips(container, array) {
                container.innerHTML = "";
                array.length = 0;
                const p0 = document.createElement("div");
                p0.className = "pip";
                container.appendChild(p0);
                array.push(p0);

                const p1 = document.createElement("div");
                p1.className = "pip";
                const fill = document.createElement("div");
                fill.className = "pip-fill";
                p1.appendChild(fill);
                container.appendChild(p1);
                array.push(p1);
            }

            update(player, game) {
                const isHitstop = game.hitstopFrames > 0;
                if (this.uiLayer) this.uiLayer.classList.toggle("hitstop-dim", isHitstop);

                // HP bar with delayed damage-drain ghost
                const hpPct = Utils.clamp((player.health / player.maxHealth) * 100, 0, 100);
                if (hpPct >= this.hpDrainPct) this.hpDrainPct = hpPct;
                else this.hpDrainPct = Utils.lerp(this.hpDrainPct, hpPct, 0.085);

                if (this.hpFill) {
                    this.hpFill.style.width = `${hpPct}%`;
                    this.hpFill.classList.toggle("low", hpPct <= 32);
                }
                if (this.hpDrain) this.hpDrain.style.width = `${this.hpDrainPct}%`;
                if (this.hpVal) this.hpVal.textContent = Math.ceil(Math.max(0, player.health));

                // Mobility pips
                this.jumpPips.forEach((pip, i) => pip.classList.toggle("jump-active", i < player.wallJumps));
                if (this.dashPips[0]) this.dashPips[0].classList.toggle("dash-active", player.hasFloorDash);
                if (this.dashPips[1]) {
                    const fill = this.dashPips[1].querySelector(".pip-fill");
                    if (player.hasCooldownDash) {
                        this.dashPips[1].classList.add("dash-active");
                        this.dashPips[1].classList.remove("dash-charging");
                        if (fill) fill.style.width = "100%";
                    } else {
                        this.dashPips[1].classList.remove("dash-active");
                        this.dashPips[1].classList.add("dash-charging");
                        if (fill) {
                            const prog = Utils.clamp(1 - player.cooldownDashTimer / player.cooldownDashMax, 0, 1);
                            fill.style.width = `${prog * 100}%`;
                        }
                    }
                }

                // Overdrive slim bar
                if (this.overdriveBadge) {
                    const active = player.overdriveTimer > 0;
                    this.overdriveBadge.classList.toggle("active", active);
                    if (active && this.odFill) {
                        this.odFill.style.width = `${Utils.clamp((player.overdriveTimer / 360) * 100, 0, 100)}%`;
                    }
                }

                // Bottom weapon dock
                if (this.weaponNameEl && player.currentWeapon) {
                    this.weaponNameEl.textContent = player.currentWeapon.name;
                }
                for (let i = 0; i < 3; i++) {
                    const w = player.weapons[i];
                    const el = this.slots[i];
                    const bar = this.slotBars[i];
                    if (!el || !w) continue;
                    const isActive = player.weaponIndex === i;
                    el.classList.toggle("active", isActive);
                    const primed = w instanceof VoltKatana && w.comboStep === 2 && w.comboTimer > 0;
                    el.classList.toggle("primed", primed);
                    if (bar) {
                        let pct = 100;
                        if (w instanceof Uzi) {
                            pct = isActive ? Math.max(12, (1 - w.heat * 0.5) * 100) : 100;
                            bar.style.background = player.overdriveTimer > 0 ? "#ffe64d" : (w.heat > 0.55 ? "#ff4769" : "#48e8f5");
                        } else if (w.cooldownTime > 0) {
                            const maxCd = (w instanceof VoltKatana && w.cooldownTimer > w.cooldownTime) ? 26 : w.cooldownTime;
                            pct = Utils.clamp((1 - w.cooldownTimer / maxCd) * 100, 0, 100);
                            bar.style.background = primed ? "#ffe64d" : (pct >= 99.5 ? "#48e8f5" : "#6b7d94");
                        }
                        bar.style.width = `${pct}%`;
                    }
                }

                // Shrine slot
                if (player.shrine && this.slotShrine && this.shrineCdFill) {
                    const s = player.shrine;
                    this.slotShrine.classList.toggle("active-domain", s.isActive);
                    this.slotShrine.classList.toggle("ready", !s.isActive && s.cooldown <= 0);
                    if (s.isActive) {
                        this.shrineCdFill.style.width = `${Utils.clamp((s.timer / s.duration) * 100, 0, 100)}%`;
                        this.shrineCdFill.style.background = "#ff6b86";
                    } else {
                        const pct = Utils.clamp((1 - s.cooldown / s.maxCooldown) * 100, 0, 100);
                        this.shrineCdFill.style.width = `${pct}%`;
                        this.shrineCdFill.style.background = pct >= 99.5 ? "#ff2d55" : "#5e3340";
                    }
                }

                // Style rank & wave meta
                const aliveCount = game.enemies.filter((e) => !e.isDead).length;
                if (this.enemyCountVal) this.enemyCountVal.textContent = aliveCount;
                if (this.waveVal) this.waveVal.textContent = `W${game.waveManager.currentWave}`;
                if (this.scoreVal) this.scoreVal.textContent = game.styleSystem.score.toLocaleString();

                const ss = game.styleSystem;
                const rank = ss.currentRank;
                if (this.styleBadge && this.styleTitle && this.styleFill) {
                    this.styleBadge.textContent = rank.label;
                    this.styleBadge.style.color = rank.color;
                    this.styleTitle.textContent = rank.title;
                    if (this.styleRankUpTimer > 0) this.styleRankUpTimer--;
                    if (this.styleBumpTimer > 0) this.styleBumpTimer--;
                    this.styleBadge.classList.toggle("rank-up", this.styleRankUpTimer > 0);
                    this.styleBadge.classList.toggle("bump", this.styleRankUpTimer <= 0 && this.styleBumpTimer > 0);

                    const nextRank = ss.ranks[ss.rankIndex + 1];
                    let fillPct = 100;
                    if (nextRank) {
                        fillPct = Utils.clamp(((ss.points - rank.min) / (nextRank.min - rank.min)) * 100, 0, 100);
                    }
                    this.styleFill.style.width = `${fillPct}%`;
                    this.styleFill.style.backgroundColor = rank.color;
                }

                // Boss bar
                const activeBoss = game.enemies.find((e) => !e.isDead && e.typeName === "boss");
                if (activeBoss && this.bossHud) {
                    this.bossHud.classList.add("active");
                    const bPct = Utils.clamp((activeBoss.health / activeBoss.maxHealth) * 100, 0, 100);
                    if (bPct >= this.bossDrainPct) this.bossDrainPct = bPct;
                    else this.bossDrainPct = Utils.lerp(this.bossDrainPct, bPct, 0.08);
                    if (this.bossHpFill) this.bossHpFill.style.width = `${bPct}%`;
                    if (this.bossHpDrain) this.bossHpDrain.style.width = `${this.bossDrainPct}%`;
                    if (this.bossPhaseLbl) {
                        this.bossPhaseLbl.textContent = activeBoss.health < activeBoss.maxHealth * 0.5 ? "PHASE II · ENRAGED" : "PHASE I";
                    }
                } else if (this.bossHud) {
                    this.bossHud.classList.remove("active");
                }

                if (this.audioToggle) {
                    this.audioToggle.textContent = game.sound.enabled ? "SFX ON" : "MUTED";
                    this.audioToggle.style.color = game.sound.enabled ? "#48e8f5" : "#7c899e";
                    this.audioToggle.style.borderColor = game.sound.enabled ? "rgba(72,232,245,0.38)" : "rgba(124,137,158,0.35)";
                }

                if (this.controlsHint) {
                    this.controlsHint.classList.toggle("dimmed", game.input.hasInteracted);
                }
            }
        }

        // ================== WEAPON SYSTEM ==================
        class Weapon {
            constructor(name, cooldownTime, isAuto) {
                this.name = name;
                this.cooldownTime = cooldownTime;
                this.cooldownTimer = 0;
                this.isUnlimited = cooldownTime === 0;
                this.isAuto = isAuto;
            }
            update() {
                if (this.cooldownTimer > 0) this.cooldownTimer--;
            }
            canAttack() { return this.cooldownTimer <= 0; }
            attack() { }
            draw() { }
        }

        class Uzi extends Weapon {
            constructor() {
                super("Uzi", 5, true); // Punchy 12 shots/sec SMG
                this.heat = 0;
                this.recoil = 0;
                this.recoilMax = 5;
            }

            update() {
                super.update();
                if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - 1.15);
                if (this.heat > 0) this.heat = Math.max(0, this.heat - 0.022);
            }

            attack(context, owner) {
                const isPlayer = owner instanceof Player;
                const isOverdrive = isPlayer && owner.overdriveTimer > 0;
                this.cooldownTimer = isOverdrive ? 3 : this.cooldownTime;
                this.recoil = this.recoilMax;
                this.heat = Math.min(1, this.heat + 0.09);

                const cx = owner.x + owner.width / 2;
                const cy = owner.y + owner.height / 2;
                const targetX = isPlayer ? context.input.mouse.x + context.camera.renderX : context.game.player.x + context.game.player.width / 2;
                const targetY = isPlayer ? context.input.mouse.y + context.camera.renderY : context.game.player.y + context.game.player.height / 2;
                const baseAngle = Utils.getAngle(cx, cy, targetX, targetY);
                const spreadAngle = isOverdrive ? 0.025 : (0.032 + this.heat * 0.065);
                const angle = baseAngle + Utils.rand(-spreadAngle, spreadAngle);

                this.fire(context, owner, angle, baseAngle);
            }

            fire(context, owner, angle, baseAngle = null) {
                const isPlayer = owner instanceof Player;
                const speed = isPlayer ? 21 : 7.2;
                const baseAim = baseAngle !== null ? baseAngle : angle;
                const cx = owner.x + owner.width / 2;
                const cy = owner.y + owner.height / 2;
                const muzzleDist = isPlayer ? 22 : 18;
                const mx = cx + Math.cos(baseAim) * muzzleDist;
                const my = cy + Math.sin(baseAim) * muzzleDist;

                const bullet = new Bullet(mx, my, Math.cos(angle) * speed, Math.sin(angle) * speed, isPlayer, isPlayer);
                bullet.radius = isPlayer ? 3.2 : 5.5;
                bullet.damage = isPlayer ? 15 : 9;
                if (isPlayer) {
                    bullet.bouncesLeft = 1;
                    bullet.color = owner.overdriveTimer > 0 ? "#ffe64d" : "#fff1a0";
                }
                context.bulletManager.add(bullet);

                if (isPlayer) {
                    context.game.stats.shotsFired++;
                    context.game.crosshairBloom = Math.min(18, context.game.crosshairBloom + 3.8);
                    context.camera.shake(1.8);
                    context.camera.kick(-Math.cos(baseAim) * 1.4, -Math.sin(baseAim) * 0.8);
                    context.particles.emitShellCasing(cx + Math.cos(baseAim) * 6, cy + Math.sin(baseAim) * 6, baseAim, false);
                    context.particles.emitMuzzle(mx, my, baseAim, owner.overdriveTimer > 0 ? "#ffe64d" : "#ffd27a", Utils.rand(8, 12));
                    context.particles.emitDirectionalSparks(mx, my, baseAim, owner.overdriveTimer > 0 ? "#ffe64d" : "#fff1a0", 2, 0.35, 5);
                    if (this.heat > 0.65 && Math.random() > 0.5) context.particles.emitSmoke(mx, my, "#8d9ab0", 1, 0.6);
                    context.game.sound.playUzi(owner.overdriveTimer > 0);
                    owner.dx -= Math.cos(baseAim) * 0.42;
                    owner.dy -= Math.sin(baseAim) * 0.18;
                }
            }

            draw(ctx, owner, targetPoint) {
                const cx = owner.x + owner.width / 2;
                const cy = owner.y + owner.height / 2;
                const angle = Math.atan2(targetPoint.y - cy, targetPoint.x - cx);
                ctx.save();
                ctx.translate(cx, cy);
                ctx.rotate(angle);
                if (Math.abs(angle) > Math.PI / 2) ctx.scale(1, -1);

                const kick = (this.recoil / this.recoilMax) * 4.5;
                ctx.translate(12 - kick, 0);

                // Grip / mag
                ctx.fillStyle = "#181d28";
                ctx.fillRect(-1, 3, 5, 9);
                ctx.fillStyle = "#48e8f5";
                ctx.fillRect(-2, 11, 7, 2);
                // Receiver
                ctx.fillStyle = "#2d3444";
                ctx.fillRect(-7, -4, 17, 7);
                ctx.fillStyle = "#434c61";
                ctx.fillRect(-7, -4, 17, 2);
                // Slide / shroud
                ctx.fillStyle = "#1a202c";
                ctx.fillRect(-5, -6, 11, 2.5);
                // Barrel
                ctx.fillStyle = "#5c677d";
                ctx.fillRect(10, -2.5, 6, 3.5);
                ctx.fillStyle = "#141821";
                ctx.fillRect(15, -3.2, 3, 5);
                // Accent rail
                const glow = (owner instanceof Player && owner.overdriveTimer > 0)
                    ? "#ffe64d"
                    : (this.heat > 0.55 ? "#ff4769" : (owner instanceof Player ? "#48e8f5" : "#ff3864"));
                ctx.fillStyle = glow;
                ctx.fillRect(-3, -1, 10, 1.8);
                ctx.restore();
            }
        }

        class Shotgun extends Weapon {
            constructor() {
                super("Shotgun", 52, false);
                this.recoil = 0;
            }

            update() {
                super.update();
                if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - 0.85);
            }

            attack(context, owner) {
                const isPlayer = owner instanceof Player;
                const isOverdrive = isPlayer && owner.overdriveTimer > 0;
                this.cooldownTimer = isOverdrive ? 36 : this.cooldownTime;
                this.recoil = 10;

                const cx = owner.x + owner.width / 2;
                const cy = owner.y + owner.height / 2;
                const targetX = isPlayer ? context.input.mouse.x + context.camera.renderX : context.game.player.x + context.game.player.width / 2;
                const targetY = isPlayer ? context.input.mouse.y + context.camera.renderY : context.game.player.y + context.game.player.height / 2;
                const baseAngle = Utils.getAngle(cx, cy, targetX, targetY);
                const mx = cx + Math.cos(baseAngle) * 26;
                const my = cy + Math.sin(baseAngle) * 26;

                const pelletCount = 12;
                const spread = 0.42;
                const blastToken = { styleAwarded: 0, maxStyle: 100 };

                for (let i = 0; i < pelletCount; i++) {
                    const frac = (i / (pelletCount - 1)) - 0.5;
                    const angle = baseAngle + frac * spread + Utils.rand(-0.045, 0.045);
                    const speed = Utils.rand(15.5, 21.5);
                    const b = new Bullet(mx, my, Math.cos(angle) * speed, Math.sin(angle) * speed, isPlayer, false, 11);
                    b.radius = 3.0;
                    b.damage = 14;
                    b.life = 42;
                    b.color = i % 2 === 0 ? "#ffb443" : "#fff1a0";
                    b.blastToken = blastToken;
                    context.bulletManager.add(b);
                }

                if (isPlayer) {
                    context.game.stats.shotsFired++;
                    context.game.crosshairBloom = Math.min(26, context.game.crosshairBloom + 18);
                    context.camera.shake(11);
                    context.camera.kick(-Math.cos(baseAngle) * 11, -Math.sin(baseAngle) * 7.5);
                    context.camera.punchZoom(0.022);
                    context.game.sound.playShotgun();
                    context.game.flashAlpha = Math.max(context.game.flashAlpha, 0.14);
                    context.game.flashColor = "#ffaa44";

                    // Punchy muzzle blast cone, embers, smoke & hull ejection
                    context.particles.emitMuzzle(mx, my, baseAngle, "#ffae3d", 22);
                    context.particles.emitDirectionalSparks(mx, my, baseAngle, "#ff9e2c", 14, 0.48, 10);
                    context.particles.emitDirectionalSparks(mx, my, baseAngle, "#fff3a6", 6, 0.28, 12);
                    context.particles.emitSmoke(mx, my, "#8c96a8", 5, 2.2);
                    context.particles.emitShockwave(mx, my, 36, "#ffb443", 0.15);
                    context.particles.emitShellCasing(cx + Math.cos(baseAngle) * 8, cy + Math.sin(baseAngle) * 8, baseAngle, true);

                    // Crisp, controllable shotgun-jump recoil
                    const rx = -Math.cos(baseAngle) * 10.5;
                    const ry = -Math.sin(baseAngle) * 9.5;
                    owner.dx = Utils.clamp(owner.dx + rx, -14, 14);
                    owner.dy = Utils.clamp(owner.dy + ry, -14.5, 11);
                    owner.scaleX = 1.24;
                    owner.scaleY = 0.80;
                }
            }

            draw(ctx, owner, targetPoint) {
                const cx = owner.x + owner.width / 2;
                const cy = owner.y + owner.height / 2;
                const angle = Math.atan2(targetPoint.y - cy, targetPoint.x - cx);
                ctx.save();
                ctx.translate(cx, cy);
                ctx.rotate(angle);
                if (Math.abs(angle) > Math.PI / 2) ctx.scale(1, -1);

                // Smooth spring kickback + pump animation mid-reload
                const kick = Math.pow(this.recoil / 10, 1.4) * 9.5;
                let pumpSlide = 0;
                if (this.cooldownTimer > 18 && this.cooldownTimer < 36) {
                    const p = (this.cooldownTimer - 18) / 18;
                    pumpSlide = -Math.sin(p * Math.PI) * 5.5;
                }
                ctx.translate(13 - kick, 0);

                // Stock
                ctx.fillStyle = "#161a24";
                ctx.fillRect(-9, -1, 8, 6);
                // Body
                ctx.fillStyle = "#2f3646";
                ctx.fillRect(-3, -4.5, 14, 8.5);
                ctx.fillStyle = "#485168";
                ctx.fillRect(-3, -4.5, 14, 2);
                // Heavy twin barrels
                ctx.fillStyle = "#626d85";
                ctx.fillRect(10, -4, 15, 5.5);
                ctx.fillStyle = "#12151d";
                ctx.fillRect(23, -4, 2.5, 5.5);
                // Pump grip animates during rack
                ctx.fillStyle = "#1c212c";
                ctx.fillRect(11 + pumpSlide, 1.5, 9, 3.2);
                // Glowing breach cell
                const ready = this.cooldownTimer <= 0;
                ctx.fillStyle = ready ? "#ffae3d" : "#6c4c24";
                ctx.fillRect(2, -2, 5, 3);
                ctx.restore();
            }
        }

        class VoltKatana extends Weapon {
            constructor() {
                super("Volt Katana", 11, false);
                this.comboStep = 0;
                this.comboTimer = 0;
                this.isSwinging = false;
                this.activeSwingIsSpin = false;
                this.swingTimer = 0;
                this.swingDuration = 10;
                this.hitboxRange = 94;
                this.hitList = [];
                this.targetAngle = 0;
                this.swingDir = 1;
                this.slashEffects = [];
                this.hasTriggeredIframe = false;
                this.hasParriedThisSwing = false;
            }

            update(context, owner) {
                super.update();
                if (this.comboTimer > 0) {
                    this.comboTimer--;
                    if (this.comboTimer <= 0 && !this.isSwinging) this.comboStep = 0;
                }
                for (let i = this.slashEffects.length - 1; i >= 0; i--) {
                    this.slashEffects[i].life--;
                    if (this.slashEffects[i].life <= 0) this.slashEffects.splice(i, 1);
                }
                if (this.isSwinging) {
                    this.swingTimer--;
                    const progress = 1 - this.swingTimer / this.swingDuration;
                    if (progress >= 0.08 && progress <= 0.92) {
                        this._checkCollisions(context, owner);
                    }
                    if (this.swingTimer <= 0) {
                        this.isSwinging = false;
                        this.activeSwingIsSpin = false;
                    }
                }
            }

            _checkCollisions(context, owner) {
                const isPlayer = owner instanceof Player;
                const cx = owner.x + owner.width / 2;
                const cy = owner.y + owner.height / 2;
                const targets = isPlayer ? context.game.enemies : [context.game.player];
                const isSpin = this.activeSwingIsSpin;
                const damage = isSpin ? 65 : 32;
                const knockback = isSpin ? 15 : 7.5;

                // Generous, deeply satisfying bullet & missile parry on 3rd spin!
                if (isSpin && isPlayer) {
                    const parryRadius = this.hitboxRange + 18;
                    const aimX = context.input.mouse.x + context.camera.renderX;
                    const aimY = context.input.mouse.y + context.camera.renderY;
                    const aimAng = Utils.getAngle(cx, cy, aimX, aimY);

                    for (const b of context.bulletManager.bullets) {
                        if (b.isPlayer || b.isParried) continue;
                        if (Utils.dist(b.x, b.y, cx, cy) < parryRadius + b.radius) {
                            b.isParried = true;
                            b.isPlayer = true;
                            b.isMissile = false; // Clear homing enemy target
                            b.target = null;
                            b.bouncesLeft = 4;
                            b.damage = 75;
                            b.knockback = 12;
                            b.color = "#ff2d55";
                            b.life = 90;

                            // Aim reflected shot smartly toward nearest enemy near cursor or straight along aim
                            let refAng = aimAng;
                            let bestScore = Infinity;
                            for (const e of context.game.enemies) {
                                if (e.isDead || e.spawnDelay > 0) continue;
                                const ex = e.x + e.width / 2;
                                const ey = e.y + e.height / 2;
                                const angE = Utils.getAngle(b.x, b.y, ex, ey);
                                const diff = Math.abs(Utils.angleDiff(aimAng, angE));
                                const d = Utils.dist(b.x, b.y, ex, ey);
                                if (diff < 0.65 && d * (0.6 + diff) < bestScore) {
                                    bestScore = d * (0.6 + diff);
                                    refAng = angE;
                                }
                            }
                            const spd = Math.max(20, Math.hypot(b.dx, b.dy) * 2.0);
                            b.dx = Math.cos(refAng) * spd;
                            b.dy = Math.sin(refAng) * spd;

                            context.particles.emitShockwave(b.x, b.y, 72, "#ffffff", 0.12);
                            context.particles.emitExplosion(b.x, b.y, "#ff2d55", 10, 1.3);
                            context.particles.emitSlash(b.x, b.y, "#ffffff", 75, refAng);
                            context.game.sound.playParry();
                            context.game.styleSystem.addPoints(320, "PARRY", context, b.x, b.y - 14);
                            context.game.triggerHitmarker(true);
                            context.camera.shake(10);
                            context.camera.punchZoom(0.04);
                            owner.iframeTimer = Math.max(owner.iframeTimer, 22);
                            owner.hasFloorDash = true; // Reward skillful parry with instant dash reset
                            if (!this.hasParriedThisSwing) {
                                this.hasParriedThisSwing = true;
                                context.game.triggerImpact(6, b.x, b.y, refAng, "parry");
                            }
                        }
                    }
                }

                for (const e of targets) {
                    if (this.hitList.includes(e) || e.isDead || e.spawnDelay > 0) continue;
                    const ex = e.x + e.width / 2;
                    const ey = e.y + e.height / 2;
                    const d = Utils.dist(ex, ey, cx, cy);
                    if (d < this.hitboxRange + Math.max(e.width, e.height) * 0.52) {
                        let hit = isSpin;
                        if (!hit) {
                            const ang = Math.atan2(ey - cy, ex - cx);
                            if (Math.abs(Utils.angleDiff(this.targetAngle, ang)) < 1.25) hit = true;
                        }
                        if (!hit) continue;

                        this.hitList.push(e);
                        const cutAng = Math.atan2(ey - cy, ex - cx);

                        if (isPlayer && isSpin && !this.hasTriggeredIframe) {
                            this.hasTriggeredIframe = true;
                            context.game.triggerImpact(15, ex, ey, cutAng, "katana");
                            owner.iframeTimer = Math.max(owner.iframeTimer, 36);
                            context.camera.shake(17);
                            context.camera.punchZoom(0.068);
                        }

                        e.takeDamage(damage, { x: cx, y: cy, angle: cutAng, isMelee: true, isSpin });
                        context.game.sound.playKatanaHit(isSpin);
                        context.game.triggerHitmarker(e.isDead || isSpin);

                        const kbScale = e.typeName === "boss" ? 0.25 : (e.typeName === "juggernaut" ? 0.55 : 1.0);
                        e.dx = Math.cos(cutAng) * knockback * kbScale;
                        e.dy = Math.sin(cutAng) * knockback * kbScale - (isSpin ? 3.8 : 1.8) * kbScale;

                        if (isPlayer) {
                            context.game.styleSystem.addPoints(isSpin ? 95 : 40, null, context, ex, ey);
                            if (!isSpin) {
                                context.camera.shake(4.5);
                                context.camera.kick(Math.cos(cutAng) * 3, Math.sin(cutAng) * 2);
                                context.game.freezeFrames = Math.max(context.game.freezeFrames, 2);
                            }
                        }

                        const sparkCol = isSpin ? "#ffe64d" : "#48e8f5";
                        context.particles.emitDirectionalSparks(ex, ey, cutAng, sparkCol, isSpin ? 14 : 7, 0.9, isSpin ? 11 : 7);
                        context.particles.emitSlash(ex, ey, "#ffffff", isSpin ? 88 : 54, cutAng + Utils.rand(-0.4, 0.4));
                        if (isSpin) context.particles.emitShockwave(ex, ey, 62, "#ffe64d", 0.11);
                    }
                }
            }

            attack(context, owner) {
                const isSpin = this.comboStep === 2;
                let lungeSpeed = 7.2;
                this.swingDuration = 10;
                let arcSweep = 2.45;
                let color = "#48e8f5";

                if (this.comboStep === 0) this.swingDir = 1;
                else if (this.comboStep === 1) this.swingDir = -1;
                else {
                    this.swingDir = 1;
                    lungeSpeed = 12.2;
                    this.swingDuration = 15;
                    arcSweep = Math.PI * 2;
                    color = "#ffe64d";
                    this.hasTriggeredIframe = false;
                    this.hasParriedThisSwing = false;
                }

                this.cooldownTimer = isSpin ? 26 : 11;
                this.comboTimer = 46;
                this.isSwinging = true;
                this.activeSwingIsSpin = isSpin;
                this.swingTimer = this.swingDuration;
                this.hitList = [];

                const cx = owner.x + owner.width / 2;
                const cy = owner.y + owner.height / 2;
                const mx = owner instanceof Player ? context.input.mouse.x + context.camera.renderX : context.game.player.x;
                const my = owner instanceof Player ? context.input.mouse.y + context.camera.renderY : context.game.player.y;
                this.targetAngle = Math.atan2(my - cy, mx - cx);

                owner.dx += Math.cos(this.targetAngle) * lungeSpeed;
                owner.dy += Math.sin(this.targetAngle) * lungeSpeed * 0.65;
                owner.scaleX = isSpin ? 1.25 : 1.15;
                owner.scaleY = isSpin ? 0.8 : 0.88;

                if (owner instanceof Player && isSpin) {
                    context.camera.shake(6);
                    context.particles.emitShockwave(cx, cy, this.hitboxRange + 6, "#ffe64d", 0.11);
                }
                context.game.sound.playKatanaSwing(isSpin);

                this.slashEffects.push({
                    angle: this.targetAngle,
                    sweep: arcSweep,
                    dir: this.swingDir,
                    radius: this.hitboxRange,
                    life: isSpin ? 14 : 11,
                    maxLife: isSpin ? 14 : 11,
                    color,
                    isSpin,
                    boltSeed: Math.random() * 100
                });

                this.comboStep = (this.comboStep + 1) % 3;
            }

            _drawCrescent(ctx, radius, thickness, startAng, endAng, color, alpha) {
                const steps = 18;
                ctx.save();
                ctx.globalAlpha = alpha;
                ctx.fillStyle = color;
                ctx.beginPath();
                for (let i = 0; i <= steps; i++) {
                    const t = i / steps;
                    const a = Utils.lerp(startAng, endAng, t);
                    const rOuter = radius + thickness * 0.25 * Math.sin(t * Math.PI);
                    const x = Math.cos(a) * rOuter;
                    const y = Math.sin(a) * rOuter;
                    if (i === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                }
                for (let i = steps; i >= 0; i--) {
                    const t = i / steps;
                    const a = Utils.lerp(startAng, endAng, t);
                    const rInner = radius - thickness * Math.pow(Math.sin(t * Math.PI), 0.75);
                    ctx.lineTo(Math.cos(a) * rInner, Math.sin(a) * rInner);
                }
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            }

            _drawLightningArc(ctx, radius, startAng, endAng, color, alpha) {
                const segs = 12;
                ctx.save();
                ctx.globalAlpha = alpha;
                ctx.strokeStyle = color;
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                for (let i = 0; i <= segs; i++) {
                    const t = i / segs;
                    const a = Utils.lerp(startAng, endAng, t);
                    const jitter = (i === 0 || i === segs) ? 0 : Utils.rand(-10, 10);
                    const r = radius + jitter;
                    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
                    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
                }
                ctx.stroke();
                ctx.restore();
            }

            draw(ctx, owner, targetPoint, hitstopActive = false) {
                const cx = owner.x + owner.width / 2;
                const cy = owner.y + owner.height / 2;

                // Slash arcs
                for (const ef of this.slashEffects) {
                    const p = 1 - ef.life / ef.maxLife;
                    const a = ef.life / ef.maxLife;
                    ctx.save();
                    ctx.translate(cx, cy);
                    ctx.rotate(ef.angle);
                    if (ef.dir < 0) ctx.scale(1, -1);

                    if (ef.isSpin) {
                        const ringR = ef.radius * (0.86 + p * 0.22);
                        ctx.globalAlpha = a * 0.9;
                        ctx.strokeStyle = hitstopActive ? "#ffffff" : ef.color;
                        ctx.lineWidth = Math.max(1, 20 * (1 - p));
                        ctx.beginPath();
                        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
                        ctx.stroke();

                        ctx.strokeStyle = hitstopActive ? "#000000" : "#ffffff";
                        ctx.lineWidth = Math.max(1, 7 * (1 - p));
                        ctx.beginPath();
                        ctx.arc(0, 0, ringR * 0.88, 0, Math.PI * 2);
                        ctx.stroke();

                        if (!hitstopActive && a > 0.25) {
                            this._drawLightningArc(ctx, ringR * 0.96, 0, Math.PI * 2, "#fff7b0", a);
                        }
                    } else {
                        const s = -ef.sweep / 2 + p * 0.35;
                        const e = ef.sweep / 2 + p * 0.15;
                        const thick = 26 * (1 - p * 0.72);
                        this._drawCrescent(ctx, ef.radius, thick, s, e, hitstopActive ? "#ffffff" : ef.color, a * 0.92);
                        this._drawCrescent(ctx, ef.radius + 1, thick * 0.42, s + 0.12, e - 0.12, "#ffffff", a);
                        if (!hitstopActive && a > 0.3) {
                            this._drawLightningArc(ctx, ef.radius - 2, s, e, "#d7fcff", a * 0.85);
                        }
                    }
                    ctx.restore();
                }

                // Physical katana blade
                let angle;
                if (this.isSwinging) {
                    const progress = 1 - this.swingTimer / this.swingDuration;
                    if (this.activeSwingIsSpin) {
                        angle = this.targetAngle + Math.PI * 4 * progress;
                    } else {
                        angle = Utils.lerp(this.targetAngle - 1.45 * this.swingDir, this.targetAngle + 1.45 * this.swingDir, Math.pow(progress, 0.75));
                    }
                } else {
                    angle = Math.atan2(targetPoint.y - cy, targetPoint.x - cx);
                }

                ctx.save();
                ctx.translate(cx, cy);
                ctx.rotate(angle);
                if (!this.isSwinging && Math.abs(angle) > Math.PI / 2) ctx.scale(1, -1);

                const isPrimed = this.comboStep === 2 && this.comboTimer > 0;
                const glowCol = isPrimed ? "#ffe64d" : "#48e8f5";
                ctx.translate(this.isSwinging ? 22 : 12, 0);

                // Hilt & guard
                ctx.fillStyle = "#151922";
                ctx.fillRect(0, -2.5, 15, 5);
                ctx.fillStyle = isPrimed ? "#ffe64d" : "#6b778d";
                ctx.fillRect(13, -7.5, 3.5, 15);
                // Tapered blade
                const bladeLen = this.hitboxRange * 0.68;
                ctx.fillStyle = hitstopActive ? "#000000" : "#dfe8f2";
                ctx.beginPath();
                ctx.moveTo(16.5, -2.2);
                ctx.lineTo(16.5 + bladeLen, -1.6);
                ctx.lineTo(16.5 + bladeLen + 11, 0);
                ctx.lineTo(16.5 + bladeLen, 2.0);
                ctx.lineTo(16.5, 2.2);
                ctx.closePath();
                ctx.fill();
                // Energized edge
                ctx.fillStyle = hitstopActive ? "#ffffff" : glowCol;
                ctx.beginPath();
                ctx.moveTo(16.5, -2.2);
                ctx.lineTo(16.5 + bladeLen, -1.8);
                ctx.lineTo(16.5 + bladeLen + 11, 0);
                ctx.lineTo(16.5 + bladeLen, -0.3);
                ctx.lineTo(16.5, -0.6);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            }
        }

        // ================== BASE ENTITIES ==================
        class Entity {
            constructor(x, y, w, h, color) {
                this.x = x;
                this.y = y;
                this.width = w;
                this.height = h;
                this.color = color;
                this.dx = 0;
                this.dy = 0;
                this.onGround = false;
                this.onWall = false;
                this.scaleX = 1;
                this.scaleY = 1;
                this.tilt = 0;
                this.facing = "right";
                this.isDashing = false;
                this.hitFlashTimer = 0;
                this.hasEyes = false;
                this.showHealthBar = false;
                this.currentWeapon = null;
                this.isDead = false;
                this.markedForDeletion = false;
                this.spawnDelay = 0;
            }
            updateAnimation() {
                this.scaleX = Utils.lerp(this.scaleX, 1, 0.22);
                this.scaleY = Utils.lerp(this.scaleY, 1, 0.22);
                this.tilt = Utils.lerp(this.tilt, 0, 0.18);
                if (this.hitFlashTimer > 0) this.hitFlashTimer--;
            }
        }

        class Actor extends Entity {
            constructor(x, y, w, h, color, health) {
                super(x, y, w, h, color);
                this.health = health;
                this.maxHealth = health;
                this.displayHealth = health; // Smooth delayed drain
                this.wallJumps = 0;
            }
            takeDamage(amount) {
                if (this.isDead) return;
                this.health -= amount;
                this.hitFlashTimer = 4;
            }
        }

        // ================== PLAYER (Neon Square + Flowing Scarf + Expressive Visor) ==================
        class Player extends Actor {
            constructor() {
                super(100, 900, 24, 24, Config.COLORS.PLAYER, 500);
                this.hasEyes = true;
                this.eyeColor = Config.COLORS.PLAYER_EYES;
                this.wallJumpsMax = 3;
                this.wallJumps = 3;
                this.maxDashes = 2;
                this.hasFloorDash = true;
                this.hasCooldownDash = true;
                this.cooldownDashTimer = 0;
                this.cooldownDashMax = 72;
                this.dashFrameTimer = 0;
                this.dashDir = { x: 0, y: 0 };
                this.coyoteTimer = 0;
                this.wallCoyoteTimer = 0;
                this.lastWallDir = null;
                this.wallJumpLockTimer = 0;
                this.iframeTimer = 0;
                this.hurtIframeTimer = 0;
                this.overdriveTimer = 0;
                this.wasOnGround = false;
                this.prevDy = 0;
                this.blinkTimer = 140;
                this.runDustTimer = 0;
                this.wallSparkTimer = 0;

                // 6-node energy scarf ribbon
                this.scarf = [];
                for (let i = 0; i < 6; i++) {
                    this.scarf.push({ x: this.x + 12 - i * 4, y: this.y + 10 });
                }

                this.weapons = [new Uzi(), new Shotgun(), new VoltKatana()];
                this.weaponIndex = 0;
                this.currentWeapon = this.weapons[0];
                this.shrine = new MalevolentShrine(this);
            }

            get dashes() {
                return (this.hasFloorDash ? 1 : 0) + (this.hasCooldownDash ? 1 : 0);
            }

            set dashes(val) {
                if (val <= 0) {
                    this.hasFloorDash = false;
                    this.hasCooldownDash = false;
                } else if (val === 1) {
                    this.hasFloorDash = true;
                } else {
                    this.hasFloorDash = true;
                    this.hasCooldownDash = true;
                    this.cooldownDashTimer = 0;
                }
            }

            takeDamage(amount) {
                if (this.iframeTimer > 0 || this.hurtIframeTimer > 0 || this.isDashing || this.isDead) return;
                const actualDmg = this.overdriveTimer > 0 ? Math.round(amount * 0.5) : amount;
                super.takeDamage(actualDmg);
                this.hurtIframeTimer = 16; // Prevents instant shotgun/burst double-deletion
                this.hitFlashTimer = 6;
                this.scaleX = 1.26;
                this.scaleY = 0.78;
                const g = window.gameInstance;
                if (g) {
                    g.sound.playHurt();
                    g.camera.shake(7.5);
                    g.hurtFlash = Math.min(0.45, g.hurtFlash + 0.30);
                }
            }

            _updateScarf(time) {
                const dirSign = this.facing === "right" ? -1 : 1;
                const anchorX = this.x + this.width / 2 + dirSign * 6;
                const anchorY = this.y + 8;
                this.scarf[0].x = anchorX;
                this.scarf[0].y = anchorY;

                const segLen = this.isDashing ? 7.5 : 5.5;
                for (let i = 1; i < this.scarf.length; i++) {
                    const prev = this.scarf[i - 1];
                    const node = this.scarf[i];
                    // Ambient wind + subtle trail lag
                    node.x += dirSign * 0.55 + Math.sin(time * 0.16 + i * 0.9) * 0.35;
                    node.y += 0.22 + Math.cos(time * 0.19 + i * 0.8) * 0.32;
                    const vx = node.x - prev.x;
                    const vy = node.y - prev.y;
                    const d = Math.hypot(vx, vy) || 0.001;
                    if (d > segLen) {
                        node.x = prev.x + (vx / d) * segLen;
                        node.y = prev.y + (vy / d) * segLen;
                    }
                }
            }

            update(context) {
                if (this.isDead) return;
                if (this.iframeTimer > 0) this.iframeTimer--;
                if (this.hurtIframeTimer > 0) this.hurtIframeTimer--;
                if (this.overdriveTimer > 0) this.overdriveTimer--;
                if (this.wallJumpLockTimer > 0) this.wallJumpLockTimer--;

                this.blinkTimer--;
                if (this.blinkTimer < -6) this.blinkTimer = Math.floor(Utils.rand(110, 220));

                this.checkDeathAndRespawn(context);
                this.updateAnimation();
                this._handleInput(context);
                this._handlePhysics(context);
                this._updateScarf(context.game.time);
                this._checkWorldBounds();
                this.checkDeathAndRespawn(context);

                if (this.currentWeapon) this.currentWeapon.update(context, this);
                this.shrine.update(context);

                // Replenish cooldown dash
                if (!this.hasCooldownDash) {
                    if (this.cooldownDashTimer > 0) this.cooldownDashTimer--;
                    if (this.cooldownDashTimer <= 0) {
                        this.hasCooldownDash = true;
                        this.cooldownDashTimer = 0;
                        context.particles.emitShockwave(this.x + this.width / 2, this.y + this.height / 2, 26, Config.COLORS.DASH_ACTIVE, 0.14);
                    }
                }
            }

            checkDeathAndRespawn(context) {
                if (this.health <= 0 && !this.isDead) {
                    this.isDead = true;
                    this.health = 0;
                    const cx = this.x + this.width / 2;
                    const cy = this.y + this.height / 2;
                    context.particles.emitExplosion(cx, cy, Config.COLORS.PLAYER, 28, 1.4);
                    context.particles.emitShards(cx, cy, Config.COLORS.PLAYER, 14, this.dx, this.dy);
                    context.particles.emitShockwave(cx, cy, 120, Config.COLORS.PLAYER, 0.05);
                    context.camera.shake(20);
                    context.game.triggerImpact(10, cx, cy, 0, "death");
                    context.game.sound.playExplosion(1.3);
                    context.game.onPlayerDeath();
                }
            }

            _swapWeapon(index, context) {
                if (index === this.weaponIndex) return;
                this.weaponIndex = (index + this.weapons.length) % this.weapons.length;
                this.currentWeapon = this.weapons[this.weaponIndex];
                context.game.sound.playWeaponSwap();
                this.scaleX = 1.1;
                this.scaleY = 0.92;
            }

            _handleInput(context) {
                const input = context.input;

                if (input.consumePress("e")) this._swapWeapon(this.weaponIndex + 1, context);
                if (input.consumePress("q")) this._swapWeapon(this.weaponIndex - 1, context);
                const wDelta = input.consumeWheel();
                if (wDelta !== 0) this._swapWeapon(this.weaponIndex + wDelta, context);

                if (input.consumePress("1")) this._swapWeapon(0, context);
                if (input.consumePress("2")) this._swapWeapon(1, context);
                if (input.consumePress("3")) this._swapWeapon(2, context);

                if (input.consumePress("g")) {
                    this.shrine.activate(context);
                }

                // Track mouse aim for facing direction subtly when idle
                if (input.mouse.hasMoved) {
                    const aimWorldX = input.mouse.x + context.camera.renderX;
                    if (Math.abs(this.dx) < 0.6 && !this.isDashing) {
                        this.facing = aimWorldX >= this.x + this.width / 2 ? "right" : "left";
                    }
                }

                if (this.onGround) this.coyoteTimer = Config.PHYSICS.COYOTE_FRAMES;
                else if (this.coyoteTimer > 0) this.coyoteTimer--;

                if (this.onWall && !this.onGround) {
                    this.wallCoyoteTimer = Config.PHYSICS.WALL_COYOTE_FRAMES;
                    this.lastWallDir = this.onWall;
                } else if (this.wallCoyoteTimer > 0) {
                    this.wallCoyoteTimer--;
                }

                const jumpHeld = input.anyDown(["w", "space", "arrowup"]);
                if (!jumpHeld && this.dy < -3.2 && !this.isDashing) {
                    this.dy *= Config.PHYSICS.JUMP_CUTOFF;
                }

                if ((input.isPressed("shift") || input.isPressed("k")) && this.dashes > 0 && !this.isDashing) {
                    input.consumeAnyPress(["shift", "k"]);
                    this._startDash(context, input);
                }

                if (this.currentWeapon) {
                    const wantsFire = this.currentWeapon.isAuto ? input.mouse.down : input.isMousePressed();
                    if (wantsFire && this.currentWeapon.canAttack()) {
                        if (!this.currentWeapon.isAuto) input.consumeMousePress();
                        this.currentWeapon.attack(context, this);
                    }
                }
            }

            _startDash(context, input) {
                this.isDashing = true;
                this.dashFrameTimer = Config.PHYSICS.DASH_DURATION;

                if (this.hasFloorDash) {
                    this.hasFloorDash = false;
                } else if (this.hasCooldownDash) {
                    this.hasCooldownDash = false;
                    this.cooldownDashTimer = this.cooldownDashMax;
                }

                let dx = 0;
                let dy = 0;
                if (input.anyDown(["w", "arrowup"])) dy = -1;
                if (input.anyDown(["s", "arrowdown"])) dy = 1;
                if (input.anyDown(["a", "arrowleft"])) dx = -1;
                if (input.anyDown(["d", "arrowright"])) dx = 1;
                if (dx === 0 && dy === 0) dx = this.facing === "left" ? -1 : 1;
                const len = Math.hypot(dx, dy) || 1;
                dx /= len;
                dy /= len;
                if (dx !== 0) this.facing = dx > 0 ? "right" : "left";

                const spd = Config.PHYSICS.DASH_SPEED * (this.overdriveTimer > 0 ? 1.12 : 1.0);
                this.dashDir = { x: dx, y: dy };
                this.dx = dx * spd;
                this.dy = dy * spd;

                // Snappy stretch smear along dash direction — ZERO stuttering freezeFrames!
                if (Math.abs(dx) >= Math.abs(dy)) {
                    this.scaleX = 1.48;
                    this.scaleY = 0.68;
                } else {
                    this.scaleX = 0.68;
                    this.scaleY = 1.48;
                }

                const cx = this.x + this.width / 2;
                const cy = this.y + this.height / 2;
                const col = this.overdriveTimer > 0 ? "#ffe64d" : Config.COLORS.DASH_ACTIVE;
                context.camera.shake(3.8);
                context.camera.kick(dx * 5, dy * 3);
                context.particles.emitShockwave(cx, cy, 38, col, 0.13);
                context.particles.emitDirectionalSparks(cx, cy, Math.atan2(-dy, -dx), col, 8, 0.55, 6);
                context.particles.emitGhost(this, col, this.tilt);
                context.game.sound.playDash();
            }

            _handlePhysics(context) {
                const input = context.input;
                const leftHeld = input.anyDown(["a", "arrowleft"]);
                const rightHeld = input.anyDown(["d", "arrowright"]);
                const downHeld = input.anyDown(["s", "arrowdown"]);
                const jumpPressed = input.isPressed("w") || input.isPressed("space") || input.isPressed("arrowup");

                if (this.isDashing) {
                    this._updateDashPhysics(context, jumpPressed);
                    return;
                }

                let dir = 0;
                if (leftHeld && !rightHeld) { dir = -1; this.facing = "left"; }
                else if (rightHeld && !leftHeld) { dir = 1; this.facing = "right"; }

                const speedCap = Config.PHYSICS.RUN_SPEED * (this.overdriveTimer > 0 ? 1.32 : 1.0);
                if (this.wallJumpLockTimer <= 0) {
                    if (dir !== 0) {
                        const reversing = Math.sign(this.dx) !== 0 && Math.sign(this.dx) !== dir;
                        const accel = this.onGround
                            ? (reversing ? Config.PHYSICS.GROUND_TURN_ACCEL : Config.PHYSICS.GROUND_ACCEL)
                            : Config.PHYSICS.AIR_ACCEL;

                        if (Math.abs(this.dx) > speedCap && Math.sign(this.dx) === dir) {
                            this.dx *= this.onGround ? Config.PHYSICS.GROUND_FRICTION : Config.PHYSICS.AIR_RESISTANCE;
                        } else {
                            this.dx += dir * accel;
                            if (Math.abs(this.dx) > speedCap && Math.sign(this.dx) === dir) this.dx = dir * speedCap;
                        }
                    } else {
                        context.physics.applyFriction(this);
                    }
                } else {
                    this.dx *= 0.96;
                }

                // Subtle expressive forward lean proportional to velocity
                const targetTilt = Utils.clamp(this.dx * 0.022, -0.15, 0.15);
                this.tilt = Utils.lerp(this.tilt, targetTilt, 0.25);

                // Buffered jump (Ground Coyote OR Wall Coyote!)
                if (jumpPressed) {
                    if (this.coyoteTimer > 0) {
                        this._jump(context, false);
                        this.coyoteTimer = 0;
                        input.consumeAnyPress(["w", "space", "arrowup"]);
                    } else if (this.wallCoyoteTimer > 0 && this.wallJumps > 0 && this.lastWallDir) {
                        this._jump(context, true, this.lastWallDir);
                        this.wallCoyoteTimer = 0;
                        input.consumeAnyPress(["w", "space", "arrowup"]);
                    }
                }

                this.wasOnGround = this.onGround;
                this.prevDy = this.dy;

                context.physics.applyGravity(this, downHeld);
                context.physics.resolveCollisions(this);

                // Crisp landing juice
                if (this.onGround && !this.wasOnGround && this.prevDy > 3.5) {
                    const impact = Utils.clamp(this.prevDy / 15, 0.2, 1.0);
                    this.scaleX = 1.0 + impact * 0.36;
                    this.scaleY = 1.0 - impact * 0.30;
                    context.particles.emitDust(this.x + this.width / 2, this.y + this.height, Math.round(4 + impact * 6));
                    if (impact > 0.55) context.camera.kick(0, impact * 3.5);
                    context.game.sound.playLand(impact);
                }

                // Run dust ticks
                if (this.onGround && Math.abs(this.dx) > 3.2) {
                    this.runDustTimer++;
                    if (this.runDustTimer % 9 === 0) {
                        context.particles.emitDust(this.x + this.width / 2 - Math.sign(this.dx) * 8, this.y + this.height, 1, -Math.sign(this.dx));
                    }
                }

                // Wall slide friction sparks
                if (this.onWall && !this.onGround && this.dy > 0.6) {
                    this.wallSparkTimer++;
                    if (this.wallSparkTimer % 4 === 0) {
                        const wx = this.onWall === "left" ? this.x : this.x + this.width;
                        context.particles.emitDust(wx, this.y + this.height * 0.6, 1, this.onWall === "left" ? 1 : -1);
                    }
                }

                if (this.onGround) {
                    this.wallJumps = this.wallJumpsMax;
                    this.hasFloorDash = true;
                }
                if (this.overdriveTimer > 0) {
                    this.hasFloorDash = true;
                    this.hasCooldownDash = true;
                    if (Math.random() > 0.55) {
                        context.particles.emitGhost(this, "rgba(255, 230, 77, 0.38)", this.tilt);
                    }
                }
            }

            _updateDashPhysics(context, jumpPressed) {
                this.dashFrameTimer--;
                const spd = Config.PHYSICS.DASH_SPEED * (this.overdriveTimer > 0 ? 1.12 : 1.0);
                this.dx = this.dashDir.x * spd;
                this.dy = this.dashDir.y * spd;

                context.particles.emitGhost(this, this.overdriveTimer > 0 ? "#ffe64d" : "#48e8f5", this.tilt);

                // Slick wavedash / dash-jump cancel!
                if (jumpPressed && (this.onGround || this.coyoteTimer > 0)) {
                    this.isDashing = false;
                    this.dy = Config.PHYSICS.JUMP_POWER * 0.92;
                    this.dx = (this.dashDir.x !== 0 ? Math.sign(this.dashDir.x) : (this.facing === "right" ? 1 : -1)) * 9.8;
                    this.scaleX = 0.72;
                    this.scaleY = 1.36;
                    this.coyoteTimer = 0;
                    context.input.consumeAnyPress(["w", "space", "arrowup"]);
                    context.particles.emitDust(this.x + this.width / 2, this.y + this.height, 7);
                    context.game.sound.playJump(false);
                    context.physics.resolveCollisions(this);
                    return;
                }

                if (this.dashFrameTimer <= 0) {
                    this.isDashing = false;
                    this.dx *= 0.62;
                    this.dy *= 0.42;
                }
                context.physics.resolveCollisions(this);
                if (this.onGround && !this.isDashing) {
                    this.hasFloorDash = true;
                    this.wallJumps = this.wallJumpsMax;
                }
            }

            _jump(context, isWall, wallDir = null) {
                if (isWall) {
                    const side = wallDir || this.onWall;
                    this.dy = Config.PHYSICS.JUMP_POWER * 1.02;
                    this.dx = side === "left" ? 7.4 : -7.4;
                    this.wallJumps--;
                    this.wallJumpLockTimer = 6;
                    this.facing = side === "left" ? "right" : "left";
                    const wx = side === "left" ? this.x : this.x + this.width;
                    context.particles.emitDust(wx, this.y + this.height * 0.5, 6, side === "left" ? 1 : -1);
                    context.particles.emitDirectionalSparks(wx, this.y + this.height * 0.5, side === "left" ? 0 : Math.PI, "#bfe9ff", 4, 0.7, 4.5);
                } else {
                    this.dy = Config.PHYSICS.JUMP_POWER;
                    context.particles.emitDust(this.x + this.width / 2, this.y + this.height, 6);
                }
                this.scaleX = 0.66;
                this.scaleY = 1.38;
                context.game.sound.playJump(isWall);
            }

            _checkWorldBounds() {
                if (this.y > Config.WORLD.HEIGHT + 100) this.health = 0;
            }
        }

        // ================== PICKUPS ==================
        class HealthPacket extends Entity {
            constructor(x, y) {
                super(x, y, 14, 14, "#ff2d55");
                this.dx = Utils.rand(-2.4, 2.4);
                this.dy = Utils.rand(-5, -7.8);
                this.bounceCount = 0;
                this.pulseTimer = Math.random() * 6;
            }

            update(context) {
                this.pulseTimer += 0.12;
                context.physics.applyGravity(this);
                context.physics.applyFriction(this);
                const wasOnGround = this.onGround;
                context.physics.resolveCollisions(this);
                if (this.onGround && !wasOnGround && this.bounceCount < 2) {
                    this.dy = -3.2 / (this.bounceCount + 1);
                    this.bounceCount++;
                }

                const p = context.game.player;
                if (!p.isDead) {
                    const cx = this.x + this.width / 2;
                    const cy = this.y + this.height / 2;
                    const px = p.x + p.width / 2;
                    const py = p.y + p.height / 2;
                    const d = Utils.dist(cx, cy, px, py);
                    if (d < 165) {
                        const ang = Math.atan2(py - cy, px - cx);
                        const pull = 5.4 * (1 - d / 165) + 1.4;
                        this.dx += Math.cos(ang) * pull * 0.42;
                        this.dy += Math.sin(ang) * pull * 0.42;
                    }
                    if (Utils.checkAABB(this, p)) {
                        this.markedForDeletion = true;
                        const healAmt = Math.round(p.maxHealth * 0.22);
                        p.health = Math.min(p.maxHealth, p.health + healAmt);
                        context.game.sound.playPickup(false);
                        context.particles.emitExplosion(cx, cy, "#4ef595", 12, 0.9);
                        context.particles.emitShockwave(cx, cy, 34, "#4ef595", 0.12);
                        context.particles.emitFloatText(cx, cy - 10, `+${healAmt}`, "#4ef595", 11);
                        context.camera.shake(2);
                    }
                }
            }

            draw(ctx) {
                const cx = this.x + this.width / 2;
                const cy = this.y + this.height / 2 + Math.sin(this.pulseTimer) * 2.5;
                ctx.save();
                ctx.translate(cx, cy);
                ctx.fillStyle = "rgba(78, 245, 149, 0.22)";
                ctx.beginPath();
                ctx.arc(0, 0, 12 + Math.sin(this.pulseTimer * 2) * 2, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = "#111b19";
                ctx.strokeStyle = "#4ef595";
                ctx.lineWidth = 1.6;
                ctx.fillRect(-7, -7, 14, 14);
                ctx.strokeRect(-7, -7, 14, 14);
                ctx.fillStyle = "#4ef595";
                ctx.fillRect(-1.5, -4.5, 3, 9);
                ctx.fillRect(-4.5, -1.5, 9, 3);
                ctx.restore();
            }
        }

        class OverdrivePacket extends Entity {
            constructor(x, y) {
                super(x, y, 14, 14, "#ffe64d");
                this.dx = Utils.rand(-2.4, 2.4);
                this.dy = Utils.rand(-5, -8);
                this.bounceCount = 0;
                this.pulseTimer = Math.random() * 6;
            }

            update(context) {
                this.pulseTimer += 0.13;
                context.physics.applyGravity(this);
                context.physics.applyFriction(this);
                const wasOnGround = this.onGround;
                context.physics.resolveCollisions(this);
                if (this.onGround && !wasOnGround && this.bounceCount < 2) {
                    this.dy = -3.4 / (this.bounceCount + 1);
                    this.bounceCount++;
                }

                const p = context.game.player;
                if (!p.isDead) {
                    const cx = this.x + this.width / 2;
                    const cy = this.y + this.height / 2;
                    const px = p.x + p.width / 2;
                    const py = p.y + p.height / 2;
                    const d = Utils.dist(cx, cy, px, py);
                    if (d < 185) {
                        const ang = Math.atan2(py - cy, px - cx);
                        const pull = 6.2 * (1 - d / 185) + 1.6;
                        this.dx += Math.cos(ang) * pull * 0.45;
                        this.dy += Math.sin(ang) * pull * 0.45;
                    }
                    if (Utils.checkAABB(this, p)) {
                        this.markedForDeletion = true;
                        p.overdriveTimer = 360;
                        context.game.sound.playPickup(true);
                        context.game.styleSystem.addPoints(300, "OVERDRIVE", context, cx, cy - 12);
                        context.particles.emitExplosion(cx, cy, "#ffe64d", 20, 1.3);
                        context.particles.emitShockwave(cx, cy, 85, "#ffe64d", 0.08);
                        context.game.flashAlpha = Math.max(context.game.flashAlpha, 0.2);
                        context.game.flashColor = "#ffe64d";
                        context.camera.shake(6);
                        context.camera.punchZoom(0.035);
                    }
                }
            }

            draw(ctx) {
                const cx = this.x + this.width / 2;
                const cy = this.y + this.height / 2 + Math.sin(this.pulseTimer) * 3;
                ctx.save();
                ctx.translate(cx, cy);
                ctx.fillStyle = "rgba(255, 230, 77, 0.2)";
                ctx.beginPath();
                ctx.arc(0, 0, 14 + Math.sin(this.pulseTimer * 2.2) * 2.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.rotate(this.pulseTimer * 0.8);
                ctx.fillStyle = "#ffe64d";
                ctx.fillRect(-6, -6, 12, 12);
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(-2.5, -2.5, 5, 5);
                ctx.restore();
            }
        }

        // ================== MODULAR ENEMY SYSTEM ==================
        class BaseEnemy extends Actor {
            constructor(x, y, w, h, color, health, typeName = "grunt") {
                super(x, y, w, h, color, health);
                this.typeName = typeName;
                this.hasEyes = true;
                this.eyeColor = Config.COLORS.ENEMY_EYES;
                this.showHealthBar = true;
                this.deathTimer = 0;

                this.spawnDelay = 32; // ~0.53s beam-in telegraph (no cheap frame-0 spawns!)
                this.spawnMax = 32;

                this.state = "CHASE";
                this.stateTimer = 0;
                this.visionRange = 600;
                this.attackRange = 360;
                this.shootCooldownMax = 45;
                this.shootTimer = 28 + Math.random() * 26;
                this.moveDir = 0;
                this.jumpCooldown = 0;
                this.telegraphTimer = 0;
                this.speedMult = 0.65;
                this.isFlying = false;
                this.wasOnGround = false;
                this.lastHitAngle = 0;
            }

            takeDamage(amount, hitInfo = null) {
                if (this.isDead || this.spawnDelay > 0) return;
                super.takeDamage(amount);
                this.state = "CHASE";
                if (hitInfo && hitInfo.angle !== undefined) {
                    this.lastHitAngle = hitInfo.angle;
                    this.tilt = Math.cos(hitInfo.angle) * 0.22;
                }
                this.scaleX = 1.18;
                this.scaleY = 0.85;
                const g = window.gameInstance;
                if (g && this.health > 0) {
                    g.sound.playHitConfirm(g.styleSystem.rankIndex);
                }
                if (this.health <= 0) {
                    this.die(g ? g.context : null);
                }
            }

            die(context) {
                if (this.isDead) return;
                this.isDead = true;
                this.markedForDeletion = true;
                this.showHealthBar = false;
                this.hasEyes = false;
                const cx = this.x + this.width / 2;
                const cy = this.y + this.height / 2;
                if (context && context.game) {
                    context.particles.emitShards(cx, cy, this.color, this.typeName === "juggernaut" ? 14 : 9, this.dx, this.dy);
                    context.particles.emitExplosion(cx, cy, this.color, 14, 1.15);
                    context.particles.emitExplosion(cx, cy, "#ffffff", 5, 0.8);
                    context.particles.emitShockwave(cx, cy, Math.max(40, this.width * 2.1), this.color, 0.09);
                    context.particles.emitSmoke(cx, cy, "#40485a", 4, 1.4);
                    this._handleDrops(context);
                    context.game.onEnemyKilled(this, context);
                }
            }

            update(context) {
                if (this.isDead) return;

                if (this.spawnDelay > 0) {
                    this.spawnDelay--;
                    if (this.spawnDelay === 0) {
                        context.particles.emitShockwave(this.x + this.width / 2, this.y + this.height / 2, 34, this.color, 0.14);
                    }
                    return;
                }

                this.displayHealth = Utils.lerp(this.displayHealth, Math.max(0, this.health), 0.1);
                this._think(context);
                this._applyMovement(context);
                this.updateAnimation();

                if (this.currentWeapon) this.currentWeapon.update(context, this);
                if (this.shootTimer > 0) this.shootTimer--;
                if (this.jumpCooldown > 0) this.jumpCooldown--;
                if (this.telegraphTimer > 0) this.telegraphTimer--;

                this.wasOnGround = this.onGround;
                if (!this.isFlying) {
                    context.physics.applyGravity(this);
                    context.physics.resolveCollisions(this);
                } else {
                    this.x = Utils.clamp(this.x + this.dx, 15, Config.WORLD.WIDTH - this.width - 15);
                    this.y = Utils.clamp(this.y + this.dy, 15, Config.WORLD.HEIGHT - this.height - 15);
                }
            }

            _handleDrops(context) {
                const cx = this.x + this.width / 2;
                const cy = this.y + this.height / 2;
                const player = context.game.player;
                const needHp = player.health < player.maxHealth * 0.45;
                if (Math.random() < 0.30 || (needHp && Math.random() < 0.72)) {
                    context.game.healthPackets.push(new HealthPacket(cx - 7, cy - 7));
                }
                if (Math.random() < 0.14) {
                    context.game.healthPackets.push(new OverdrivePacket(cx - 7, cy - 7));
                }
            }

            _hasLineOfSight(target, platforms) {
                const p1 = { x: this.x + this.width / 2, y: this.y + this.height / 2 };
                const p2 = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
                for (const plat of platforms) {
                    if (Utils.lineIntersectsRect(p1, p2, plat)) return false;
                }
                return true;
            }

            _handleObstacles(context, player) {
                if (this.onWall && this.jumpCooldown <= 0) {
                    this.dy = Config.PHYSICS.JUMP_POWER * 0.96;
                    this.dx = this.onWall === "left" ? 4.5 : -4.5;
                    this.jumpCooldown = 24;
                }
                if (player && player.y < this.y - 45 && this.onGround && this.jumpCooldown <= 0) {
                    this.dy = Config.PHYSICS.JUMP_POWER * 1.04;
                    this.jumpCooldown = 34;
                }
                if (Math.abs(this.dx) < 0.25 && this.onGround && this.moveDir !== 0 && this.jumpCooldown <= 0) {
                    this.dy = Config.PHYSICS.JUMP_POWER * 0.76;
                    this.jumpCooldown = 38;
                }
            }

            _applyMovement(context) {
                if (this.isFlying) return;
                const accel = this.onGround ? Config.PHYSICS.GROUND_ACCEL * 0.36 : Config.PHYSICS.AIR_ACCEL * 0.3;
                const maxSpeed = Config.PHYSICS.RUN_SPEED * this.speedMult;
                this.dx += this.moveDir * accel;
                if (Math.abs(this.dx) > maxSpeed && Math.sign(this.dx) === Math.sign(this.moveDir)) {
                    this.dx = Math.sign(this.dx) * maxSpeed;
                }
                context.physics.applyFriction(this);
                this.tilt = Utils.lerp(this.tilt, Utils.clamp(this.dx * 0.025, -0.14, 0.14), 0.2);
            }

            _think() { }
        }

        // --- 1. GRUNT (BURST SKIRMISHER) ---
        class GruntEnemy extends BaseEnemy {
            constructor(x, y) {
                super(x, y, 24, 24, Config.COLORS.GRUNT, 75, "grunt");
                this.currentWeapon = new Uzi();
                this.burstCount = 0;
                this.burstTimer = 0;
                this.windupTimer = 0;
                this.speedMult = 0.56;
            }

            _think(context) {
                const player = context.game.player;
                if (player.isDead) return;
                const cx = this.x + this.width / 2;
                const cy = this.y + this.height / 2;
                const px = player.x + player.width / 2;
                const py = player.y + player.height / 2;
                const dist = Utils.dist(cx, cy, px, py);

                if (dist < 135) {
                    this.moveDir = px < cx ? 0.8 : -0.8;
                    if (this.onGround && Math.random() < 0.03 && this.jumpCooldown <= 0) {
                        this.dy = Config.PHYSICS.JUMP_POWER * 0.68;
                        this.jumpCooldown = 34;
                    }
                } else if (dist > 340) {
                    this.moveDir = px < cx ? -1 : 1;
                    this._handleObstacles(context, player);
                } else {
                    if (this.stateTimer <= 0) {
                        this.moveDir = Math.random() > 0.5 ? 0.52 : -0.52;
                        this.stateTimer = 44 + Math.random() * 40;
                    }
                    this.stateTimer--;
                }

                // Clear brief muzzle glint windup before burst
                if (this.windupTimer > 0) {
                    this.windupTimer--;
                    this.telegraphTimer = this.windupTimer;
                    if (this.windupTimer === 0) {
                        this.burstCount = 3;
                        this.burstTimer = 0;
                    }
                    return;
                }

                if (this.burstCount > 0) {
                    this.burstTimer--;
                    if (this.burstTimer <= 0) {
                        const ang = Utils.getAngle(cx, cy, px, py) + Utils.rand(-0.04, 0.04);
                        const mx = cx + Math.cos(ang) * 18;
                        const my = cy + Math.sin(ang) * 18;
                        const b = new Bullet(mx, my, Math.cos(ang) * 7.8, Math.sin(ang) * 7.8, false, false);
                        b.damage = 10;
                        b.radius = 5.2;
                        b.color = "#ff4e78";
                        context.bulletManager.add(b);
                        context.particles.emitMuzzle(mx, my, ang, "#ff7b9a", 9);
                        this.currentWeapon.recoil = 4;
                        context.game.sound.playGruntShot();
                        this.burstCount--;
                        this.burstTimer = 7;
                    }
                } else if (this.shootTimer <= 0 && dist < 500) {
                    if (this._hasLineOfSight(player, context.level.platforms)) {
                        this.windupTimer = 16;
                        this.shootTimer = 68 + Math.random() * 34;
                    }
                }
            }
        }

        // --- 2. DRONE (AERIAL HUNTER) ---
        class DroneEnemy extends BaseEnemy {
            constructor(x, y) {
                super(x, y, 22, 22, Config.COLORS.DRONE, 65, "drone");
                this.isFlying = true;
                this.hoverAngle = Math.random() * Math.PI * 2;
                this.ringAngle = 0;
                this.slowSpeed = 2.1;
                this.safeDistance = 215;
                this.chargeTimer = 0;
            }

            _think(context) {
                const player = context.game.player;
                if (player.isDead) return;
                this.hoverAngle += 0.025;
                this.ringAngle += this.chargeTimer > 0 ? 0.24 : 0.07;

                const cx = this.x + this.width / 2;
                const cy = this.y + this.height / 2;
                const px = player.x + player.width / 2;
                const py = player.y + player.height / 2;
                const dist = Utils.dist(cx, cy, px, py);

                let tvx = 0;
                let tvy = 0;
                if (dist > this.safeDistance + 40) {
                    const ang = Math.atan2(py - 72 - cy, px - cx);
                    tvx = Math.cos(ang) * this.slowSpeed;
                    tvy = Math.sin(ang) * this.slowSpeed;
                } else if (dist < this.safeDistance - 40) {
                    const ang = Math.atan2(cy - py, cx - px);
                    tvx = Math.cos(ang) * this.slowSpeed;
                    tvy = Math.sin(ang) * this.slowSpeed;
                } else {
                    const tx = px + Math.cos(this.hoverAngle) * this.safeDistance;
                    const ty = py - 82 + Math.sin(this.hoverAngle * 1.5) * 42;
                    const ang = Math.atan2(ty - cy, tx - cx);
                    tvx = Math.cos(ang) * this.slowSpeed;
                    tvy = Math.sin(ang) * this.slowSpeed;
                }

                this.dx = Utils.lerp(this.dx, tvx, 0.065);
                this.dy = Utils.lerp(this.dy, tvy, 0.065);

                for (const plat of context.level.platforms) {
                    if (Utils.checkAABB({ x: this.x - 14, y: this.y - 14, width: this.width + 28, height: this.height + 28 }, plat)) {
                        const away = Math.atan2(cy - (plat.y + plat.height / 2), cx - (plat.x + plat.width / 2));
                        this.dx += Math.cos(away) * 0.45;
                        this.dy += Math.sin(away) * 0.45;
                    }
                }
                const spd = Math.hypot(this.dx, this.dy);
                if (spd > this.slowSpeed) {
                    this.dx = (this.dx / spd) * this.slowSpeed;
                    this.dy = (this.dy / spd) * this.slowSpeed;
                }
                this.tilt = Utils.lerp(this.tilt, this.dx * 0.11, 0.14);

                // Telegraph plasma charge before firing twin darts
                if (this.chargeTimer > 0) {
                    this.chargeTimer--;
                    if (this.chargeTimer === 0) {
                        const baseAng = Utils.getAngle(cx, cy, px, py);
                        for (const off of [-8, 8]) {
                            const ox = cx + Math.cos(baseAng + Math.PI / 2) * off;
                            const oy = cy + Math.sin(baseAng + Math.PI / 2) * off;
                            const b = new Bullet(ox, oy, Math.cos(baseAng) * 7.8, Math.sin(baseAng) * 7.8, false, false);
                            b.isPlasma = true;
                            b.radius = 5.5;
                            b.damage = 12;
                            b.color = "#48e8f5";
                            context.bulletManager.add(b);
                        }
                        context.particles.emitMuzzle(cx, cy, baseAng, "#a6fbff", 11);
                        context.game.sound.playLaser();
                        this.shootTimer = 82 + Math.random() * 28;
                    }
                } else if (this.shootTimer <= 0 && dist < 540 && this._hasLineOfSight(player, context.level.platforms)) {
                    this.chargeTimer = 18;
                }
            }

            drawCustom(ctx, renderSystem, targetPoint, hitstopActive) {
                const cx = this.x + this.width / 2;
                const cy = this.y + this.height / 2;
                ctx.save();
                ctx.translate(cx, cy);
                ctx.rotate(this.tilt);

                // Rotating outer turbine segments (crisp arcs, no heavy shadowBlur)
                ctx.save();
                ctx.rotate(this.ringAngle);
                ctx.strokeStyle = hitstopActive ? "#ffffff" : (this.chargeTimer > 0 ? "#ffffff" : "#48e8f5");
                ctx.lineWidth = 2;
                for (let i = 0; i < 3; i++) {
                    const s = (Math.PI * 2 / 3) * i;
                    ctx.beginPath();
                    ctx.arc(0, 0, 15.5, s, s + 1.05);
                    ctx.stroke();
                }
                ctx.restore();

                // Hover exhaust
                if (!hitstopActive) {
                    ctx.fillStyle = "rgba(72, 232, 245, 0.4)";
                    ctx.beginPath();
                    ctx.moveTo(-4, 11);
                    ctx.lineTo(0, 17 + Math.random() * 4);
                    ctx.lineTo(4, 11);
                    ctx.closePath();
                    ctx.fill();
                }

                // Chassis diamond
                ctx.fillStyle = hitstopActive ? "#000000" : (this.hitFlashTimer > 0 ? "#ffffff" : "#0e1c2b");
                ctx.strokeStyle = hitstopActive ? "#ffffff" : "#48e8f5";
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.moveTo(0, -11);
                ctx.lineTo(11, 0);
                ctx.lineTo(0, 11);
                ctx.lineTo(-11, 0);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();

                // Tracking optic / charge flare
                const target = targetPoint || { x: cx, y: cy };
                const eyeAng = Math.atan2(target.y - cy, target.x - cx);
                const r = this.chargeTimer > 0 ? 4.8 : 3.3;
                ctx.fillStyle = this.chargeTimer > 0 ? "#ffffff" : "#ff2d55";
                ctx.beginPath();
                ctx.arc(Math.cos(eyeAng) * 3, Math.sin(eyeAng) * 3, r, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
                if (this.showHealthBar && !hitstopActive) renderSystem._drawHealthBar(this);
            }
        }

        // --- 3. JUGGERNAUT (SHIELD BREACHER) ---
        class JuggernautEnemy extends BaseEnemy {
            constructor(x, y) {
                super(x, y, 36, 36, Config.COLORS.JUGGERNAUT, 240, "juggernaut");
                this.speedMult = 0.34;
                this.stompCooldown = 0;
                this.isStomping = false;
                this.stompWindup = 0;
                this.facing = "left";
                this.targetFacing = "left";
                this.turnTimer = 0;
                this.turnDelay = 28;
                this.shieldFlash = 0;
                this.shotWindup = 0;
            }

            takeDamage(amount, hitInfo = null) {
                if (this.isDead || this.spawnDelay > 0) return;
                const g = window.gameInstance;
                // Check actual incoming projectile/attack vector (immune to point-blank or parry edge cases)
                let hitFromFront = false;
                if (hitInfo && hitInfo.angle !== undefined) {
                    const cosA = Math.cos(hitInfo.angle);
                    hitFromFront = (this.facing === "right" && cosA < -0.15) || (this.facing === "left" && cosA > 0.15);
                } else if (hitInfo && hitInfo.x !== undefined) {
                    const cx = this.x + this.width / 2;
                    hitFromFront = (this.facing === "right" && hitInfo.x > cx + 4) || (this.facing === "left" && hitInfo.x < cx - 4);
                } else if (g && g.player) {
                    hitFromFront = (this.facing === "right" && g.player.x > this.x) || (this.facing === "left" && g.player.x < this.x);
                }

                if (hitFromFront && !(hitInfo && hitInfo.isSpin)) {
                    amount = Math.max(1, Math.round(amount * 0.25));
                    this.shieldFlash = 8;
                    if (g) {
                        const sx = this.x + (this.facing === "right" ? this.width + 2 : -2);
                        g.particles.emitDirectionalSparks(sx, this.y + this.height / 2, this.facing === "right" ? 0 : Math.PI, "#48e8f5", 6, 0.9, 6);
                        g.sound.playShieldBlock();
                    }
                }
                super.takeDamage(amount, hitInfo);
            }

            _think(context) {
                if (this.shieldFlash > 0) this.shieldFlash--;
                const player = context.game.player;
                if (player.isDead) return;
                const cx = this.x + this.width / 2;
                const cy = this.y + this.height / 2;
                const px = player.x + player.width / 2;
                const py = player.y + player.height / 2;
                const dist = Utils.dist(cx, cy, px, py);

                const desired = px < cx ? "left" : "right";
                if (desired !== this.facing) {
                    if (this.turnTimer <= 0) {
                        this.turnTimer = this.turnDelay;
                        this.targetFacing = desired;
                    }
                    this.turnTimer--;
                    this.moveDir = this.facing === "right" ? 0.16 : -0.16;
                    if (this.turnTimer <= 0) this.facing = this.targetFacing;
                } else {
                    this.turnTimer = 0;
                    this.moveDir = this.facing === "left" ? -1 : 1;
                }
                this._handleObstacles(context, player);

                if (this.stompCooldown > 0) this.stompCooldown--;

                // Windup squat before heavy stomp jump
                if (this.stompWindup > 0) {
                    this.stompWindup--;
                    this.moveDir = 0;
                    this.scaleX = 1.18;
                    this.scaleY = 0.84;
                    if (this.stompWindup === 0) {
                        this.dy = -9.5;
                        this.isStomping = true;
                        this.stompCooldown = 175;
                    }
                    return;
                }

                // Trigger stomp landing reliably on actual touchdown!
                if (this.isStomping && this.onGround && !this.wasOnGround) {
                    this.isStomping = false;
                    this.scaleX = 1.38;
                    this.scaleY = 0.68;
                    context.camera.shake(11);
                    context.particles.emitShockwave(cx, this.y + this.height, 96, "#ff8c24", 0.08);
                    context.particles.emitDust(cx, this.y + this.height, 10);
                    context.game.sound.playExplosion(0.85);
                    for (const sDir of [-1, 1]) {
                        const b = new Bullet(cx + sDir * 14, this.y + this.height - 9, sDir * 8.6, 0, false, false);
                        b.damage = 16;
                        b.radius = 7.5;
                        b.color = "#ff8c24";
                        context.bulletManager.add(b);
                    }
                }

                if (dist < 135 && this.onGround && this.stompCooldown <= 0) {
                    this.stompWindup = 18;
                    this.telegraphTimer = 18;
                }

                if (this.shotWindup > 0) {
                    this.shotWindup--;
                    if (this.shotWindup === 0) {
                        const ang = Utils.getAngle(cx, cy, px, py);
                        for (let i = -2; i <= 2; i++) {
                            const sa = ang + i * 0.13;
                            const b = new Bullet(cx + Math.cos(ang) * 20, cy + Math.sin(ang) * 20, Math.cos(sa) * 8.2, Math.sin(sa) * 8.2, false, false);
                            b.damage = 12;
                            b.radius = 5.4;
                            b.color = "#ff8c24";
                            context.bulletManager.add(b);
                        }
                        context.particles.emitMuzzle(cx + Math.cos(ang) * 20, cy + Math.sin(ang) * 20, ang, "#ffae3d", 14);
                        context.game.sound.playShotgun();
                        context.camera.shake(3.5);
                    }
                } else if (this.shootTimer <= 0 && dist < 420 && this._hasLineOfSight(player, context.level.platforms)) {
                    this.shotWindup = 20;
                    this.shootTimer = 115 + Math.random() * 30;
                }
            }

            drawCustom(ctx, renderSystem, targetPoint, hitstopActive) {
                const cx = this.x + this.width / 2;
                const cy = this.y + this.height;
                ctx.save();
                ctx.translate(cx, cy);
                ctx.scale(this.scaleX, this.scaleY);
                ctx.translate(0, -this.height / 2);
                if (this.turnTimer > 0 && !hitstopActive) {
                    ctx.rotate((this.targetFacing === "right" ? 1 : -1) * 0.08);
                }

                // Armored core
                ctx.fillStyle = hitstopActive ? "#000000" : (this.hitFlashTimer > 0 ? "#ffffff" : "#1d1a1a");
                ctx.strokeStyle = hitstopActive ? "#ffffff" : "#ff8c24";
                ctx.lineWidth = 1.6;
                ctx.fillRect(-18, -18, 36, 36);
                ctx.strokeRect(-18, -18, 36, 36);

                // Heavy riveted pauldrons
                ctx.fillStyle = hitstopActive ? "#000000" : "#ff8c24";
                ctx.fillRect(-21, -20, 10, 11);
                ctx.fillRect(11, -20, 10, 11);

                // Rear vulnerable vent glow (clear visual cue to flank!)
                if (!hitstopActive) {
                    const rearX = this.facing === "right" ? -18 : 14;
                    ctx.fillStyle = "#ff2d55";
                    ctx.fillRect(rearX, -8, 4, 16);
                }

                // Visor
                const vx = this.facing === "right" ? 4 : -13;
                ctx.fillStyle = this.shotWindup > 0 ? "#ffffff" : "#ffd266";
                ctx.fillRect(vx, -6, 9, 4);

                // Directional energy blast shield
                const sx = this.facing === "right" ? 20 : -24;
                ctx.fillStyle = hitstopActive ? "rgba(255,255,255,0.2)" : (this.shieldFlash > 0 ? "rgba(255,255,255,0.8)" : "rgba(72, 232, 245, 0.34)");
                ctx.strokeStyle = this.shieldFlash > 0 ? "#ffffff" : "#48e8f5";
                ctx.lineWidth = 2;
                ctx.fillRect(sx, -22, 4, 44);
                ctx.strokeRect(sx, -22, 4, 44);
                ctx.restore();
                if (this.showHealthBar && !hitstopActive) renderSystem._drawHealthBar(this);
            }
        }

        // --- 4. PHANTOM (RAYCASTED LOCK-ON SNIPER) ---
        class PhantomEnemy extends BaseEnemy {
            constructor(x, y) {
                super(x, y, 20, 20, Config.COLORS.PHANTOM, 80, "phantom");
                this.teleportCooldown = 620 + Math.random() * 180;
                this.damageWarpCooldown = 0;
                this.speedMult = 0.38;
                this.safeDistance = 320;
                this.sniperAimTimer = 0;
                this.sniperAimMax = 68;
                this.lockFrames = 18; // Locks laser cleanly for final 18 frames so player can dodge!
                this.targetLockAngle = 0;
                this.laserEnd = { x: x, y: y };
            }

            takeDamage(amount, hitInfo = null) {
                super.takeDamage(amount, hitInfo);
                if (!this.isDead && this.spawnDelay <= 0 && this.damageWarpCooldown <= 0 && (this.health < this.maxHealth * 0.42 || Math.random() < 0.16)) {
                    this.damageWarpCooldown = 310;
                    this._teleport(window.gameInstance ? window.gameInstance.context : null);
                }
            }

            _teleport(context) {
                if (!context) return;
                const player = context.game.player;
                const px = player ? player.x + player.width / 2 : 1000;
                const py = player ? player.y + player.height / 2 : 600;
                const perches = [
                    { x: 320, y: 740 }, { x: 480, y: 740 }, { x: 850, y: 640 },
                    { x: 1020, y: 640 }, { x: 450, y: 940 }, { x: 760, y: 840 },
                    { x: 1060, y: 940 }, { x: 690, y: 340 }, { x: 1120, y: 340 },
                    { x: 260, y: 540 }, { x: 1620, y: 240 }
                ];
                perches.sort((a, b) => Math.abs(Utils.dist(a.x, a.y, px, py) - 360) - Math.abs(Utils.dist(b.x, b.y, px, py) - 360));
                const pick = perches[Math.floor(Math.random() * Math.min(3, perches.length))];

                const ox = this.x + this.width / 2;
                const oy = this.y + this.height / 2;
                context.particles.emitSlash(ox, oy, "#e580ff", 65, Math.PI / 2);
                context.particles.emitExplosion(ox, oy, "#c45aff", 10, 0.9);
                this.x = pick.x + Utils.rand(-12, 12);
                this.y = pick.y - this.height;
                this.dx = 0;
                this.dy = 0;
                context.particles.emitSlash(this.x + 10, this.y + 10, "#e580ff", 65, Math.PI / 2);
                this.teleportCooldown = 620 + Math.random() * 180;
                this.sniperAimTimer = 0;
                this.shootTimer = 36;
                context.game.sound.playLaser();
            }

            _think(context) {
                const player = context.game.player;
                if (player.isDead) return;
                const cx = this.x + this.width / 2;
                const cy = this.y + this.height / 2;
                const px = player.x + player.width / 2;
                const py = player.y + player.height / 2;
                const dist = Utils.dist(cx, cy, px, py);

                if (this.damageWarpCooldown > 0) this.damageWarpCooldown--;
                if (this.teleportCooldown > 0) {
                    this.teleportCooldown--;
                    if (this.teleportCooldown <= 0) { this._teleport(context); return; }
                }

                if (this.sniperAimTimer <= 0) {
                    if (dist > this.safeDistance + 50) {
                        this.moveDir = px < cx ? -1 : 1;
                        this._handleObstacles(context, player);
                    } else if (dist < this.safeDistance - 60) {
                        this.moveDir = px < cx ? 0.7 : -0.7;
                        this._handleObstacles(context, player);
                    } else {
                        this.moveDir = 0;
                    }
                } else {
                    this.moveDir = 0;
                }

                if (this.sniperAimTimer > 0) {
                    this.sniperAimTimer--;
                    // Track player while acquiring, then LOCK cleanly for final 18 frames!
                    if (this.sniperAimTimer > this.lockFrames) {
                        this.targetLockAngle = Utils.getAngle(cx, cy, px, py);
                    }
                    const endX = cx + Math.cos(this.targetLockAngle) * 900;
                    const endY = cy + Math.sin(this.targetLockAngle) * 900;
                    const wallHit = Utils.raycastPlatforms(cx, cy, endX, endY, context.level.platforms);
                    this.laserEnd = wallHit ? { x: wallHit.x, y: wallHit.y } : { x: endX, y: endY };

                    if (this.sniperAimTimer === this.lockFrames) {
                        context.game.sound.playSniperCharge(0.95);
                    } else if (this.sniperAimTimer > this.lockFrames && this.sniperAimTimer % 18 === 0) {
                        context.game.sound.playSniperCharge(1 - this.sniperAimTimer / this.sniperAimMax);
                    }

                    if (this.sniperAimTimer === 0) {
                        const beam = new Bullet(cx, cy, Math.cos(this.targetLockAngle) * 24, Math.sin(this.targetLockAngle) * 24, false, false);
                        beam.isSniper = true;
                        beam.damage = 25;
                        beam.radius = 5.5;
                        beam.color = "#ff3be8";
                        context.bulletManager.add(beam);
                        context.particles.emitBeam(cx, cy, this.laserEnd.x, this.laserEnd.y, "#e048ff", 5.5, 0.055);
                        context.particles.emitMuzzle(cx, cy, this.targetLockAngle, "#ffffff", 16);
                        context.camera.shake(7);
                        context.game.sound.playSniper();
                        this.shootTimer = 95;
                    }
                } else if (this.shootTimer <= 0 && dist < 680 && this._hasLineOfSight(player, context.level.platforms)) {
                    this.sniperAimTimer = this.sniperAimMax;
                    this.targetLockAngle = Utils.getAngle(cx, cy, px, py);
                }
            }

            drawCustom(ctx, renderSystem, targetPoint, hitstopActive) {
                const cx = this.x + this.width / 2;
                const cy = this.y + this.height / 2;

                // Platform-clamped laser sight
                if (this.sniperAimTimer > 0 && !hitstopActive) {
                    const locked = this.sniperAimTimer <= this.lockFrames;
                    ctx.save();
                    ctx.beginPath();
                    ctx.moveTo(cx, cy);
                    ctx.lineTo(this.laserEnd.x, this.laserEnd.y);
                    ctx.strokeStyle = locked ? (this.sniperAimTimer % 4 < 2 ? "#ffffff" : "#ff45ea") : "rgba(196, 90, 255, 0.55)";
                    ctx.lineWidth = locked ? 2.4 : 1.1;
                    if (!locked) ctx.setLineDash([7, 6]);
                    ctx.stroke();
                    ctx.restore();
                }

                ctx.save();
                ctx.translate(cx, cy);
                ctx.rotate(this.tilt);
                if (!hitstopActive && Math.random() > 0.65) {
                    ctx.fillStyle = "rgba(196, 90, 255, 0.28)";
                    ctx.fillRect(-10 + Utils.rand(-5, 5), -10, 20, 20);
                }
                ctx.fillStyle = hitstopActive ? "#000000" : (this.hitFlashTimer > 0 ? "#ffffff" : "#1a0826");
                ctx.strokeStyle = hitstopActive ? "#ffffff" : "#c45aff";
                ctx.lineWidth = 1.6;
                ctx.fillRect(-10, -10, 20, 20);
                ctx.strokeRect(-10, -10, 20, 20);
                ctx.fillStyle = this.sniperAimTimer > 0 && this.sniperAimTimer <= this.lockFrames ? "#ffffff" : "#ff45ea";
                ctx.fillRect(-6, -1.2, 12, 2.4);
                ctx.fillRect(-1.2, -6, 2.4, 12);
                ctx.restore();
                if (this.showHealthBar && !hitstopActive) renderSystem._drawHealthBar(this);
            }
        }

        // --- 5. SKITTERER (VOLATILE KAMIKAZE) ---
        class SkittererEnemy extends BaseEnemy {
            constructor(x, y) {
                super(x, y, 16, 16, Config.COLORS.SKITTERER, 45, "skitterer");
                this.speedMult = 1.02;
                this.countdownTimer = 0;
                this.countdownMax = 52;
                this.isCountingDown = false;
                this.legPhase = Math.random() * 6;
            }

            _think(context) {
                const player = context.game.player;
                if (player.isDead) return;
                this.legPhase += this.isCountingDown ? 0.5 : 0.34;
                const cx = this.x + this.width / 2;
                const cy = this.y + this.height / 2;
                const px = player.x + player.width / 2;
                const py = player.y + player.height / 2;
                const dist = Utils.dist(cx, cy, px, py);

                if (!this.isCountingDown) {
                    this.moveDir = px < cx ? -1 : 1;
                    this._handleObstacles(context, player);
                    if (dist < 88) {
                        this.isCountingDown = true;
                        this.countdownTimer = this.countdownMax;
                        this.dx *= 0.2;
                    }
                } else {
                    this.moveDir = 0;
                    this.dx *= 0.6;
                    this.countdownTimer--;
                    const prog = 1 - this.countdownTimer / this.countdownMax;
                    const interval = prog > 0.6 ? 5 : 9;
                    if (this.countdownTimer % interval === 0) {
                        context.game.sound.playBeep(0.9 + prog * 0.9);
                    }
                    if (this.countdownTimer <= 0) this._explode(context);
                }
            }

            _explode(context) {
                if (this.isDead) return;
                this.isDead = true;
                this.markedForDeletion = true;
                const cx = this.x + this.width / 2;
                const cy = this.y + this.height / 2;
                const blastRadius = 158;

                context.camera.shake(17);
                context.camera.punchZoom(0.03);
                context.game.flashAlpha = Math.max(context.game.flashAlpha, 0.22);
                context.game.flashColor = "#ff7722";
                context.particles.emitExplosion(cx, cy, "#ffad29", 28, 1.5);
                context.particles.emitExplosion(cx, cy, "#ff2d55", 18, 1.2);
                context.particles.emitShards(cx, cy, "#ffad29", 10, 0, -4);
                context.particles.emitSmoke(cx, cy, "#383d4a", 7, 3.0);
                context.particles.emitShockwave(cx, cy, blastRadius, "#ff6f22", 0.075);
                context.particles.emitDecal(cx, cy, 18, "#050508");
                context.game.sound.playExplosion(1.3);

                const p = context.game.player;
                if (!p.isDead) {
                    const pDist = Utils.dist(cx, cy, p.x + p.width / 2, p.y + p.height / 2);
                    if (pDist < blastRadius) {
                        p.takeDamage(34);
                        const ang = Math.atan2(p.y + p.height / 2 - cy, p.x + p.width / 2 - cx);
                        p.dx += Math.cos(ang) * 14;
                        p.dy += Math.sin(ang) * 11 - 4;
                    }
                }

                for (const other of context.game.enemies) {
                    if (other === this || other.isDead) continue;
                    const oDist = Utils.dist(cx, cy, other.x + other.width / 2, other.y + other.height / 2);
                    if (oDist < blastRadius) {
                        other.takeDamage(120, { x: cx, y: cy });
                        context.game.styleSystem.addPoints(180, "CHAIN", context, other.x + other.width / 2, other.y - 8);
                    }
                }

                // Properly register kill, style, and drops!
                this._handleDrops(context);
                context.game.onEnemyKilled(this, context);
            }

            die(context) {
                if (!this.isDead && context) {
                    this._explode(context);
                }
            }

            drawCustom(ctx, renderSystem, targetPoint, hitstopActive) {
                const cx = this.x + this.width / 2;
                const cy = this.y + this.height / 2;

                if (this.isCountingDown && !hitstopActive) {
                    const pct = 1 - this.countdownTimer / this.countdownMax;
                    const r = 158;
                    ctx.save();
                    ctx.fillStyle = `rgba(255, 65, 25, ${0.06 + pct * 0.14})`;
                    ctx.beginPath();
                    ctx.arc(cx, cy, r * pct, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.strokeStyle = "rgba(255, 95, 30, 0.42)";
                    ctx.lineWidth = 1;
                    ctx.setLineDash([6, 6]);
                    ctx.beginPath();
                    ctx.arc(cx, cy, r, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.restore();
                }

                ctx.save();
                ctx.translate(cx, cy);
                // Scuttling legs
                ctx.strokeStyle = hitstopActive ? "#ffffff" : "#ff8c24";
                ctx.lineWidth = 2;
                for (let side = -1; side <= 1; side += 2) {
                    for (let k = 0; k < 2; k++) {
                        const off = Math.sin(this.legPhase + k * Math.PI + side) * 3;
                        ctx.beginPath();
                        ctx.moveTo(side * 6, -2 + k * 5);
                        ctx.lineTo(side * 12, 5 + off);
                        ctx.stroke();
                    }
                }
                const flash = this.isCountingDown && this.countdownTimer % 6 < 3;
                ctx.fillStyle = hitstopActive ? "#000000" : (flash ? "#ffffff" : (this.hitFlashTimer > 0 ? "#ffffff" : "#22140d"));
                ctx.strokeStyle = hitstopActive ? "#ffffff" : "#ffad29";
                ctx.lineWidth = 1.6;
                ctx.fillRect(-8, -8, 16, 16);
                ctx.strokeRect(-8, -8, 16, 16);
                // Core eye glow
                ctx.fillStyle = flash ? "#ff2d55" : "#ffad29";
                ctx.beginPath();
                ctx.arc(0, 0, this.isCountingDown ? 4.2 : 3, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
                if (this.showHealthBar && !hitstopActive) renderSystem._drawHealthBar(this);
            }
        }

        // --- 6. BOSS: NEMESIS ---
        class BossNemesis extends BaseEnemy {
            constructor(x, y) {
                super(x, y, 48, 48, Config.COLORS.BOSS, 1200, "boss");
                this.speedMult = 0.48;
                this.phaseTimer = 0;
                this.hasSummonedEscort = false;
                this.laserAngle = 0;
                this.isStomping = false;
                this.stompTargetX = x;
                this.showHealthBar = false; // Uses sleek bottom boss HUD bar
                this.spawnDelay = 48;
                this.spawnMax = 48;
            }

            takeDamage(amount, hitInfo = null) {
                super.takeDamage(amount, hitInfo);
                if (!this.isDead && this.health < this.maxHealth * 0.5 && !this.hasSummonedEscort) {
                    this.hasSummonedEscort = true;
                    const g = window.gameInstance;
                    if (g) {
                        const cx = this.x + 24;
                        const cy = this.y + 24;
                        g.camera.shake(18);
                        g.camera.punchZoom(0.055);
                        g.sound.playBossRoar();
                        g.triggerImpact(10, cx, cy, 0, "boss");
                        g.particles.emitShockwave(cx, cy, 180, "#ff2d55", 0.055);
                        g.particles.emitFloatText(cx, this.y - 22, "PHASE II", "#ff2d55", 16);
                        g.enemies.push(new DroneEnemy(Math.max(80, this.x - 70), Math.max(80, this.y - 80)));
                        g.enemies.push(new DroneEnemy(Math.min(Config.WORLD.WIDTH - 80, this.x + 90), Math.max(80, this.y - 80)));
                    }
                }
            }

            _think(context) {
                const player = context.game.player;
                if (player.isDead) return;
                const cx = this.x + this.width / 2;
                const cy = this.y + this.height / 2;
                const px = player.x + player.width / 2;
                const py = player.y + player.height / 2;

                this.facing = px < cx ? "left" : "right";
                this.moveDir = px < cx ? -1 : 1;
                this._handleObstacles(context, player);

                // Reliable landing shockwave for Boss Stomp!
                if (this.isStomping && this.onGround && !this.wasOnGround) {
                    this.isStomping = false;
                    this.scaleX = 1.35;
                    this.scaleY = 0.72;
                    context.camera.shake(16);
                    context.particles.emitShockwave(cx, this.y + this.height, 145, "#ff2d55", 0.065);
                    context.particles.emitDust(cx, this.y + this.height, 14);
                    context.game.sound.playExplosion(1.1);
                    for (const sDir of [-1, 1]) {
                        const b = new Bullet(cx + sDir * 20, this.y + this.height - 12, sDir * 9.5, 0, false, false);
                        b.damage = 18;
                        b.radius = 8;
                        b.color = "#ff2d55";
                        context.bulletManager.add(b);
                    }
                }

                this.phaseTimer++;
                const isEnraged = this.health < this.maxHealth * 0.5;
                const cycleDuration = isEnraged ? 230 : 300;
                const step = Math.floor((this.phaseTimer % cycleDuration) / (cycleDuration / 4));

                if (step === 0 && this.phaseTimer % (isEnraged ? 6 : 9) === 0) {
                    const ang = Utils.getAngle(cx, cy, px, py) + Utils.rand(-0.14, 0.14);
                    const b = new Bullet(cx, cy, Math.cos(ang) * 9.0, Math.sin(ang) * 9.0, false, false);
                    b.damage = 10;
                    b.radius = 6.2;
                    b.color = "#ff2d55";
                    context.bulletManager.add(b);
                    context.particles.emitMuzzle(cx + Math.cos(ang) * 26, cy + Math.sin(ang) * 26, ang, "#ff6b86", 10);
                    context.game.sound.playGruntShot();
                } else if (step === 1 && this.phaseTimer % (isEnraged ? 52 : 76) === 0) {
                    for (const off of [-20, 0, 20]) {
                        const m = new Bullet(cx + off, cy - 22, (off / 20) * 3.2, -6.5, false, false);
                        m.isMissile = true;
                        m.target = player;
                        m.damage = 20;
                        m.radius = 6.5;
                        m.color = "#ff9c2a";
                        context.bulletManager.add(m);
                    }
                    context.particles.emitSmoke(cx, cy - 24, "#8892a4", 6, 2.2);
                    context.game.sound.playLaser();
                    context.camera.shake(4.5);
                } else if (step === 2) {
                    this.laserAngle += isEnraged ? 0.065 : 0.048;
                    if (this.phaseTimer % 12 === 0) {
                        const arms = isEnraged ? 4 : 2;
                        for (let i = 0; i < arms; i++) {
                            const curAng = this.laserAngle + (Math.PI * 2 / arms) * i;
                            const b = new Bullet(cx, cy, Math.cos(curAng) * 7.4, Math.sin(curAng) * 7.4, false, false);
                            b.damage = 12;
                            b.radius = 5.5;
                            b.color = "#ff4e78";
                            context.bulletManager.add(b);
                        }
                    }
                } else if (step === 3 && this.onGround && this.phaseTimer % 64 === 0) {
                    this.dy = -13;
                    this.dx = Utils.clamp((px - cx) * 0.025, -8, 8);
                    this.isStomping = true;
                    this.scaleX = 0.78;
                    this.scaleY = 1.28;
                    context.game.sound.playBossRoar();
                }
            }

            die(context) {
                if (this.isDead) return;
                super.die(context);
                if (context) {
                    const cx = this.x + this.width / 2;
                    const cy = this.y + this.height / 2;
                    context.camera.shake(26);
                    context.camera.punchZoom(0.085);
                    context.game.triggerImpact(18, cx, cy, 0.35, "boss");
                    context.game.sound.playBossRoar();
                    context.game.sound.playExplosion(1.6);
                    context.particles.emitShockwave(cx, cy, 240, "#ff2d55", 0.045);
                    context.particles.emitShards(cx, cy, "#ff2d55", 24, 0, -4);
                    context.game.healthPackets.push(new HealthPacket(cx - 22, cy - 10));
                    context.game.healthPackets.push(new HealthPacket(cx + 22, cy - 10));
                    context.game.healthPackets.push(new OverdrivePacket(cx, cy - 22));
                }
            }

            drawCustom(ctx, renderSystem, targetPoint, hitstopActive) {
                const cx = this.x + this.width / 2;
                const cy = this.y + this.height;
                const isEnraged = this.health < this.maxHealth * 0.5;
                ctx.save();
                ctx.translate(cx, cy);
                ctx.scale(this.scaleX, this.scaleY);
                ctx.translate(0, -this.height / 2);

                // Rotating apex halo
                ctx.save();
                ctx.rotate(Date.now() * (isEnraged ? 0.004 : 0.002));
                ctx.strokeStyle = hitstopActive ? "#ffffff" : (isEnraged ? "rgba(255, 45, 85, 0.72)" : "rgba(255, 140, 36, 0.45)");
                ctx.lineWidth = 2.2;
                for (let i = 0; i < 4; i++) {
                    const a = (Math.PI / 2) * i;
                    ctx.beginPath();
                    ctx.arc(0, 0, 36, a, a + 0.9);
                    ctx.stroke();
                }
                ctx.restore();

                // Shoulder missile pods
                ctx.fillStyle = hitstopActive ? "#000000" : (isEnraged ? "#ff2d55" : "#ff8c24");
                ctx.fillRect(-30, -28, 12, 18);
                ctx.fillRect(18, -28, 12, 18);

                // Colossal chassis
                ctx.fillStyle = hitstopActive ? "#000000" : (this.hitFlashTimer > 0 ? "#ffffff" : "#150b12");
                ctx.strokeStyle = hitstopActive ? "#ffffff" : (isEnraged ? "#ff2d55" : "#ff6b3d");
                ctx.lineWidth = 2;
                ctx.fillRect(-24, -24, 48, 48);
                ctx.strokeRect(-24, -24, 48, 48);

                // Horns
                ctx.strokeStyle = hitstopActive ? "#ffffff" : "#f0f4fa";
                ctx.lineWidth = 2.5;
                ctx.beginPath();
                ctx.moveTo(-16, -24);
                ctx.lineTo(-24, -38);
                ctx.moveTo(16, -24);
                ctx.lineTo(24, -38);
                ctx.stroke();

                // Reactor core & tracking eye
                const target = targetPoint || { x: cx, y: cy - 24 };
                const ang = Math.atan2(target.y - (cy - 24), target.x - cx);
                ctx.fillStyle = isEnraged ? "#ff2d55" : "#ffe64d";
                ctx.beginPath();
                ctx.arc(Math.cos(ang) * 4, Math.sin(ang) * 4, isEnraged ? 10 : 8, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = "#ffffff";
                ctx.beginPath();
                ctx.arc(Math.cos(ang) * 5, Math.sin(ang) * 5, 3.5, 0, Math.PI * 2);
                ctx.fill();

                ctx.restore();
            }
        }

        // ================== MALEVOLENT SHRINE (Domain Expansion) ==================
        class MalevolentShrine {
            constructor(owner) {
                this.owner = owner;
                this.isActive = false;
                this.timer = 0;
                this.duration = 280;
                this.maxRadius = 350;
                this.currentRadius = 0;
                this.cooldown = 0;
                this.maxCooldown = 860;
                this.origin = { x: 0, y: 0 };
                this.groundY = 0;
                this.rot = 0;
            }

            activate(context) {
                if (this.cooldown > 0 || this.isActive) return;
                this.isActive = true;
                this.timer = this.duration;
                this.cooldown = this.maxCooldown;
                this.currentRadius = 18;
                const ox = this.owner.x + this.owner.width / 2;
                const oy = this.owner.y + this.owner.height;
                this.origin = { x: ox, y: oy - 12 };
                const ground = context ? Utils.findGroundBelow(ox, oy - 6, 360, context.level.platforms) : null;
                this.groundY = ground !== null ? ground : oy;

                if (context) {
                    context.game.sound.playShrineCast();
                    context.game.triggerImpact(10, ox, oy - 20, -Math.PI / 4, "shrine");
                    context.camera.shake(16);
                    context.camera.punchZoom(0.06);
                    context.particles.emitShockwave(this.origin.x, this.origin.y, this.maxRadius, "#ff2d55", 0.045);
                }
            }

            update(context) {
                if (this.cooldown > 0) this.cooldown--;
                if (!this.isActive) return;

                this.timer--;
                this.rot += 0.012;
                const elapsed = this.duration - this.timer;
                if (elapsed < 18) {
                    this.currentRadius = Utils.lerp(this.currentRadius, this.maxRadius, 0.24);
                } else {
                    this.currentRadius = this.maxRadius;
                }

                if (this.timer <= 0) {
                    this.isActive = false;
                    return;
                }

                // Ambient ash/ember wisps inside domain
                if (this.timer % 4 === 0) {
                    const ang = Math.random() * Math.PI * 2;
                    const rr = Math.random() * this.currentRadius * 0.85;
                    context.particles.emitSlash(
                        this.origin.x + Math.cos(ang) * rr,
                        this.origin.y + Math.sin(ang) * rr,
                        Math.random() > 0.35 ? "#ffffff" : "#ff2d55",
                        Utils.rand(35, 88)
                    );
                }

                for (const enemy of context.game.enemies) {
                    if (enemy.isDead || enemy.spawnDelay > 0) continue;
                    const ex = enemy.x + enemy.width / 2;
                    const ey = enemy.y + enemy.height / 2;
                    if (Utils.dist(this.origin.x, this.origin.y, ex, ey) < this.currentRadius) {
                        if (this.timer % 4 === 0) {
                            enemy.takeDamage(3.2, { x: this.origin.x, y: this.origin.y, isSpin: true });
                            context.particles.emitSlash(ex + Utils.rand(-14, 14), ey + Utils.rand(-14, 14), "#ffffff", Utils.rand(38, 76));
                            context.particles.emitDirectionalSparks(ex, ey, Utils.rand(0, Math.PI * 2), "#ff2d55", 2, 0.5, 5);
                            context.game.sound.playShrineSlash();
                            if (Math.random() > 0.72) context.camera.shake(2.2);
                        }
                    }
                }
            }

            draw(ctx, hitstopActive = false) {
                if (!this.isActive) return;
                const fadeOut = this.timer < 30 ? this.timer / 30 : 1.0;
                const cx = this.origin.x;
                const cy = this.origin.y;
                const by = this.groundY;

                ctx.save();
                ctx.globalAlpha = fadeOut;

                // Subtle crimson atmosphere inside domain
                if (!hitstopActive) {
                    const domGrad = ctx.createRadialGradient(cx, cy, 12, cx, cy, this.currentRadius);
                    domGrad.addColorStop(0, "rgba(255, 25, 60, 0.24)");
                    domGrad.addColorStop(0.65, "rgba(120, 10, 30, 0.14)");
                    domGrad.addColorStop(1, "rgba(255, 45, 85, 0.0)");
                    ctx.fillStyle = domGrad;
                    ctx.beginPath();
                    ctx.arc(cx, cy, this.currentRadius, 0, Math.PI * 2);
                    ctx.fill();
                }

                // Counter-rotating ritual boundary rings
                ctx.save();
                ctx.translate(cx, cy);
                ctx.rotate(this.rot);
                ctx.strokeStyle = hitstopActive ? "#ffffff" : "rgba(255, 45, 85, 0.65)";
                ctx.lineWidth = 1.6;
                ctx.setLineDash([18, 12]);
                ctx.beginPath();
                ctx.arc(0, 0, this.currentRadius, 0, Math.PI * 2);
                ctx.stroke();
                ctx.rotate(-this.rot * 2.2);
                ctx.strokeStyle = hitstopActive ? "rgba(0,0,0,0.6)" : "rgba(255, 190, 195, 0.22)";
                ctx.lineWidth = 1;
                ctx.setLineDash([4, 16]);
                ctx.beginPath();
                ctx.arc(0, 0, this.currentRadius * 0.94, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();

                // Grounded ominous torii-pagoda shrine silhouette
                ctx.save();
                ctx.translate(cx, by);

                // Base altar terrace
                ctx.fillStyle = "#0b070c";
                ctx.fillRect(-92, -16, 184, 16);
                ctx.fillStyle = "#190c14";
                ctx.fillRect(-74, -26, 148, 10);
                // Altar glow strip
                ctx.fillStyle = hitstopActive ? "#ffffff" : "#ff2d55";
                ctx.fillRect(-70, -27, 140, 2);

                // Twin dark columns + main sanctuary
                ctx.fillStyle = "#12080e";
                ctx.fillRect(-52, -124, 104, 98);
                ctx.fillStyle = "#2b0d19";
                ctx.fillRect(-58, -126, 12, 100);
                ctx.fillRect(46, -126, 12, 100);

                // Abyssal arched portal + glowing crimson slit eye
                ctx.fillStyle = "#020103";
                ctx.fillRect(-26, -108, 52, 82);
                ctx.fillStyle = hitstopActive ? "#ffffff" : "#ff2d55";
                ctx.beginPath();
                ctx.ellipse(0, -68, 5 + Math.sin(this.rot * 8) * 1.5, 22, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = "#ffffff";
                ctx.beginPath();
                ctx.ellipse(0, -68, 1.8, 14, 0, 0, Math.PI * 2);
                ctx.fill();

                // Stylized sweeping multi-tier roofs with crimson under-trim
                const roof = (y, w, h) => {
                    ctx.fillStyle = "#16080f";
                    ctx.beginPath();
                    ctx.moveTo(-w, y);
                    ctx.quadraticCurveTo(0, y - h, w, y);
                    ctx.lineTo(w * 0.78, y - h * 0.42);
                    ctx.quadraticCurveTo(0, y - h * 1.25, -w * 0.78, y - h * 0.42);
                    ctx.closePath();
                    ctx.fill();
                    ctx.strokeStyle = hitstopActive ? "#ffffff" : "rgba(255, 45, 85, 0.72)";
                    ctx.lineWidth = 1.6;
                    ctx.beginPath();
                    ctx.moveTo(-w, y);
                    ctx.quadraticCurveTo(0, y - h, w, y);
                    ctx.stroke();
                };
                roof(-122, 98, 28);
                roof(-146, 78, 24);
                roof(-168, 52, 22);

                // Crown finial spire
                ctx.fillStyle = "#3a0d1c";
                ctx.fillRect(-3, -214, 6, 36);
                ctx.fillStyle = hitstopActive ? "#ffffff" : "#ff2d55";
                ctx.beginPath();
                ctx.arc(0, -216, 5, 0, Math.PI * 2);
                ctx.fill();

                ctx.restore();
                ctx.restore();
            }
        }

        // ================== BULLETS (Swept Collision + Crisp Tracers) ==================
        class Bullet extends Entity {
            constructor(x, y, dx, dy, isPlayer, isPellet = false, knockback = 0) {
                super(x, y, 0, 0, isPlayer ? "#fff1a0" : "#ff4e78");
                this.prevX = x;
                this.prevY = y;
                this.dx = dx;
                this.dy = dy;
                this.isPlayer = isPlayer;
                this.isPellet = isPellet;
                this.bouncesLeft = isPellet ? 1 : 0;
                this.radius = isPlayer ? 3.2 : 5.5;
                this.knockback = knockback;
                this.isParried = false;
                this.damage = isPlayer ? 16 : 10;
                this.isMissile = false;
                this.isPlasma = false;
                this.isSniper = false;
                this.target = null;
                this.life = 140;
                this.blastToken = null;
            }

            update() {
                this.prevX = this.x;
                this.prevY = this.y;
                this.life--;
                if (this.isMissile && this.target && !this.target.isDead) {
                    const tx = this.target.x + this.target.width / 2;
                    const ty = this.target.y + this.target.height / 2;
                    const targetAng = Math.atan2(ty - this.y, tx - this.x);
                    const curAng = Math.atan2(this.dy, this.dx);
                    const diff = Utils.angleDiff(curAng, targetAng);
                    const newAng = curAng + diff * 0.055;
                    const spd = Math.hypot(this.dx, this.dy);
                    this.dx = Math.cos(newAng) * spd;
                    this.dy = Math.sin(newAng) * spd;
                }
                this.x += this.dx;
                this.y += this.dy;
            }
        }

        class BulletManager {
            constructor() { this.bullets = []; }
            add(bullet) { this.bullets.push(bullet); }

            update(context) {
                const plats = context.level.platforms;
                for (let i = this.bullets.length - 1; i >= 0; i--) {
                    const b = this.bullets[i];
                    b.update();

                    if (b.isMissile && Math.random() > 0.3) {
                        context.particles.emitSmoke(b.x - b.dx * 0.5, b.y - b.dy * 0.5, "#788296", 1, 0.5);
                    }

                    if (b.life <= 0 || b.x < -10 || b.x > Config.WORLD.WIDTH + 10 || b.y < -10 || b.y > Config.WORLD.HEIGHT + 10) {
                        this.bullets.splice(i, 1);
                        continue;
                    }

                    // Swept segment test against platforms prevents fast bullets from tunneling!
                    let hitPlat = null;
                    let hitPlatRect = null;
                    for (const plat of plats) {
                        const hit = Utils.segmentRectHit(b.prevX, b.prevY, b.x, b.y, plat);
                        if (hit && (!hitPlat || hit.t < hitPlat.t)) {
                            hitPlat = hit;
                            hitPlatRect = plat;
                        }
                    }

                    if (hitPlat) {
                        if (b.isMissile) {
                            context.particles.emitExplosion(hitPlat.x, hitPlat.y, "#ffae3d", 14, 1.1);
                            context.particles.emitSmoke(hitPlat.x, hitPlat.y, "#464d5e", 5, 2.0);
                            context.particles.emitShockwave(hitPlat.x, hitPlat.y, 58, "#ff6b2b", 0.1);
                            context.particles.emitDecal(hitPlat.x, hitPlat.y, 8, "#05060a");
                            context.game.sound.playExplosion(0.85);
                            this.bullets.splice(i, 1);
                            continue;
                        } else if ((b.isPellet || b.isParried) && b.bouncesLeft > 0) {
                            const leftD = Math.abs(hitPlat.x - hitPlatRect.x);
                            const rightD = Math.abs(hitPlat.x - (hitPlatRect.x + hitPlatRect.width));
                            const topD = Math.abs(hitPlat.y - hitPlatRect.y);
                            const botD = Math.abs(hitPlat.y - (hitPlatRect.y + hitPlatRect.height));
                            const minD = Math.min(leftD, rightD, topD, botD);
                            if (minD === leftD || minD === rightD) b.dx = -b.dx;
                            else b.dy = -b.dy;
                            b.x = hitPlat.x + Math.sign(b.dx) * 2;
                            b.y = hitPlat.y + Math.sign(b.dy) * 2;
                            b.bouncesLeft--;
                            context.particles.emitDirectionalSparks(hitPlat.x, hitPlat.y, Math.atan2(b.dy, b.dx), b.isParried ? "#ff2d55" : "#48e8f5", 4, 0.7, 5);
                        } else {
                            const normAng = Math.atan2(-b.dy, -b.dx);
                            context.particles.emitDirectionalSparks(hitPlat.x, hitPlat.y, normAng, "#c7d4e6", 3, 0.85, 4.5);
                            if (Math.random() > 0.45) context.particles.emitDecal(hitPlat.x, hitPlat.y, 2.6, "#030407");
                            this.bullets.splice(i, 1);
                            continue;
                        }
                    }

                    if (b.isPlayer) {
                        const enemies = context.game.enemies;
                        let consumed = false;
                        for (let j = enemies.length - 1; j >= 0; j--) {
                            const e = enemies[j];
                            if (e.isDead || e.spawnDelay > 0) continue;
                            const ex = { x: e.x - b.radius, y: e.y - b.radius, width: e.width + b.radius * 2, height: e.height + b.radius * 2 };
                            if (Utils.segmentRectHit(b.prevX, b.prevY, b.x, b.y, ex)) {
                                const ang = Math.atan2(b.dy, b.dx);
                                e.takeDamage(b.damage, { x: b.prevX, y: b.prevY, angle: ang });
                                if (b.isParried) {
                                    context.game.styleSystem.addPoints(130, "DEFLECT", context, b.x, b.y - 8);
                                    context.particles.emitShockwave(b.x, b.y, 44, "#ff2d55", 0.12);
                                } else if (b.blastToken) {
                                    if (b.blastToken.styleAwarded < b.blastToken.maxStyle) {
                                        b.blastToken.styleAwarded += 16;
                                        context.game.styleSystem.addPoints(16, null, context);
                                    }
                                } else {
                                    context.game.styleSystem.addPoints(22, null, context);
                                }
                                context.game.triggerHitmarker(e.isDead || b.isParried);
                                if (b.knockback > 0) {
                                    const kbScale = e.typeName === "boss" ? 0.15 : (e.typeName === "juggernaut" ? 0.45 : 1.0);
                                    e.dx += Math.cos(ang) * b.knockback * 0.42 * kbScale;
                                    e.dy += (Math.sin(ang) * b.knockback * 0.35 - 1.2) * kbScale;
                                }
                                context.particles.emitDirectionalSparks(b.x, b.y, ang + Math.PI, b.isParried ? "#ff2d55" : e.color, 5, 0.85, 6);
                                consumed = true;
                                break;
                            }
                        }
                        if (consumed) this.bullets.splice(i, 1);
                    } else {
                        const p = context.game.player;
                        if (!p.isDead) {
                            const pb = { x: p.x - b.radius * 0.7, y: p.y - b.radius * 0.7, width: p.width + b.radius * 1.4, height: p.height + b.radius * 1.4 };
                            if (Utils.segmentRectHit(b.prevX, b.prevY, b.x, b.y, pb)) {
                                if (!p.isDashing) {
                                    p.takeDamage(b.damage || 10);
                                    if (b.isMissile) {
                                        context.particles.emitExplosion(b.x, b.y, "#ffae3d", 18, 1.2);
                                        context.particles.emitSmoke(b.x, b.y, "#464d5e", 5, 2.2);
                                        context.particles.emitShockwave(b.x, b.y, 68, "#ff6b2b", 0.09);
                                        context.game.sound.playExplosion(0.9);
                                    } else {
                                        context.particles.emitDirectionalSparks(b.x, b.y, Math.atan2(-b.dy, -b.dx), "#ffe64d", 6, 0.8, 5.5);
                                    }
                                    this.bullets.splice(i, 1);
                                }
                            }
                        }
                    }
                }
            }

            draw(renderSystem, hitstopActive = false) {
                for (const b of this.bullets) renderSystem.drawBullet(b, hitstopActive);
            }
        }

        // ================== LEVEL (Merged Geometry + Architectural Texture) ==================
        class Level {
            constructor() {
                const w = Config.WORLD.WIDTH;
                const h = Config.WORLD.HEIGHT;
                this.platforms = [
                    { x: -40, y: 0, width: 40, height: h },
                    { x: w, y: 0, width: 40, height: h },
                    { x: 0, y: -40, width: w, height: 40 },
                    { x: 0, y: h - 40, width: w, height: 80 },
                    { x: 0, y: 1000, width: 250, height: 20 },
                    { x: 250, y: 900, width: 20, height: 120 },
                    { x: 400, y: 950, width: 150, height: 20 },
                    { x: 700, y: 850, width: 150, height: 20 },
                    { x: 1000, y: 950, width: 150, height: 20 },
                    { x: 1700, y: 600, width: 20, height: 600 },
                    { x: 1850, y: 800, width: 100, height: 20 },
                    { x: 150, y: 750, width: 400, height: 20 },
                    { x: 800, y: 650, width: 400, height: 20 },
                    { x: 600, y: 500, width: 20, height: 250 },
                    { x: 1200, y: 500, width: 20, height: 250 },
                    { x: 200, y: 550, width: 150, height: 20 },
                    { x: 50, y: 400, width: 200, height: 20 },
                    { x: 650, y: 350, width: 200, height: 20 },
                    { x: 1050, y: 350, width: 200, height: 20 },
                    { x: 1500, y: 250, width: 400, height: 20 },
                    { x: 1400, y: 150, width: 20, height: 120 }
                ];
                this.steelPattern = null;
                this.lamps = [];
                this.buildMergedGeometry();
                this._buildLamps();
            }

            _buildLamps() {
                // Architectural junction lamps give crisp spatial landmarks & strong speed reference
                for (const p of this.platforms) {
                    if (p.y <= 0 || p.x < 0 || p.x >= Config.WORLD.WIDTH) continue;
                    if (p.width >= 140 && p.height <= 24) {
                        const count = Math.max(1, Math.floor(p.width / 160));
                        for (let i = 0; i < count; i++) {
                            const lx = p.x + ((i + 0.5) / count) * p.width;
                            this.lamps.push({ x: lx, y: p.y + p.height, amber: (lx % 320) < 160 });
                        }
                    }
                }
            }

            ensurePattern(ctx) {
                if (this.steelPattern) return this.steelPattern;
                const off = document.createElement("canvas");
                off.width = 40;
                off.height = 40;
                const o = off.getContext("2d");
                o.fillStyle = "#101622";
                o.fillRect(0, 0, 40, 40);
                // Brushed horizontal micro-grain
                o.fillStyle = "rgba(255, 255, 255, 0.018)";
                for (let y = 0; y < 40; y += 4) o.fillRect(0, y, 40, 1);
                // Subtle diagonal industrial ribbing
                o.strokeStyle = "rgba(130, 165, 210, 0.055)";
                o.lineWidth = 1;
                o.beginPath();
                o.moveTo(0, 40); o.lineTo(40, 0);
                o.moveTo(-20, 20); o.lineTo(20, -20);
                o.moveTo(20, 60); o.lineTo(60, 20);
                o.stroke();
                // Panel seam & rivets
                o.strokeStyle = "rgba(0, 0, 0, 0.35)";
                o.strokeRect(0.5, 0.5, 39, 39);
                o.fillStyle = "rgba(160, 195, 235, 0.08)";
                o.fillRect(3, 3, 1.5, 1.5);
                o.fillRect(35.5, 3, 1.5, 1.5);
                o.fillRect(3, 35.5, 1.5, 1.5);
                o.fillRect(35.5, 35.5, 1.5, 1.5);
                this.steelPattern = ctx.createPattern(off, "repeat");
                return this.steelPattern;
            }

            buildMergedGeometry() {
                const platforms = this.platforms;
                const xSet = new Set();
                const ySet = new Set();
                for (const p of platforms) {
                    xSet.add(p.x);
                    xSet.add(p.x + p.width);
                    ySet.add(p.y);
                    ySet.add(p.y + p.height);
                }
                const xs = Array.from(xSet).sort((a, b) => a - b);
                const ys = Array.from(ySet).sort((a, b) => a - b);
                const grid = [];
                for (let ix = 0; ix < xs.length - 1; ix++) {
                    grid[ix] = [];
                    const midX = (xs[ix] + xs[ix + 1]) / 2;
                    for (let iy = 0; iy < ys.length - 1; iy++) {
                        const midY = (ys[iy] + ys[iy + 1]) / 2;
                        let solid = false;
                        for (const p of platforms) {
                            if (midX > p.x && midX < p.x + p.width && midY > p.y && midY < p.y + p.height) {
                                solid = true;
                                break;
                            }
                        }
                        grid[ix][iy] = solid;
                    }
                }
                const isSolid = (ix, iy) => (ix >= 0 && ix < xs.length - 1 && iy >= 0 && iy < ys.length - 1) ? grid[ix][iy] : false;
                const rawTop = [], rawBot = [], rawLeft = [], rawRight = [];
                for (let iy = 0; iy < ys.length; iy++) {
                    const y = ys[iy];
                    for (let ix = 0; ix < xs.length - 1; ix++) {
                        const above = isSolid(ix, iy - 1);
                        const below = isSolid(ix, iy);
                        if (!above && below) rawTop.push({ x1: xs[ix], x2: xs[ix + 1], y });
                        else if (above && !below) rawBot.push({ x1: xs[ix], x2: xs[ix + 1], y });
                    }
                }
                for (let ix = 0; ix < xs.length; ix++) {
                    const x = xs[ix];
                    for (let iy = 0; iy < ys.length - 1; iy++) {
                        const left = isSolid(ix - 1, iy);
                        const right = isSolid(ix, iy);
                        if (!left && right) rawLeft.push({ x, y1: ys[iy], y2: ys[iy + 1] });
                        else if (left && !right) rawRight.push({ x, y1: ys[iy], y2: ys[iy + 1] });
                    }
                }
                const mergeH = (edges) => {
                    edges.sort((a, b) => a.y !== b.y ? a.y - b.y : a.x1 - b.x1);
                    const out = [];
                    for (const e of edges) {
                        const last = out[out.length - 1];
                        if (last && last.y === e.y && Math.abs(last.x2 - e.x1) < 0.01) last.x2 = e.x2;
                        else out.push({ ...e });
                    }
                    return out;
                };
                const mergeV = (edges) => {
                    edges.sort((a, b) => a.x !== b.x ? a.x - b.x : a.y1 - b.y1);
                    const out = [];
                    for (const e of edges) {
                        const last = out[out.length - 1];
                        if (last && last.x === e.x && Math.abs(last.y2 - e.y1) < 0.01) last.y2 = e.y2;
                        else out.push({ ...e });
                    }
                    return out;
                };
                this.topEdges = mergeH(rawTop);
                this.bottomEdges = mergeH(rawBot);
                this.leftEdges = mergeV(rawLeft);
                this.rightEdges = mergeV(rawRight);
                this.allOuterEdges = [
                    ...this.topEdges.map((e) => ({ x1: e.x1, y1: e.y, x2: e.x2, y2: e.y })),
                    ...this.bottomEdges.map((e) => ({ x1: e.x1, y1: e.y, x2: e.x2, y2: e.y })),
                    ...this.leftEdges.map((e) => ({ x1: e.x, y1: e.y1, x2: e.x, y2: e.y2 })),
                    ...this.rightEdges.map((e) => ({ x1: e.x, y1: e.y1, x2: e.x, y2: e.y2 }))
                ];
            }
        }

        // ================== PROCEDURAL NEO-NOIR BACKDROP (Zero external 404s!) ==================
        class CyberpunkBackdrop {
            constructor() {
                this.time = 0;
                this.grainPattern = null;

                // Far megastructure skyline
                this.farTowers = [];
                let fx = -200;
                while (fx < 2400) {
                    const w = Utils.rand(55, 115);
                    const h = Utils.rand(180, 320);
                    this.farTowers.push({ x: fx, w, h, notch: Math.random() > 0.55 ? Utils.rand(12, 30) : 0 });
                    fx += w + Utils.rand(6, 22);
                }

                // Midground brutalist industrial skyline with subtle muted windows & beacons
                this.midTowers = [];
                let mx = -160;
                while (mx < 2400) {
                    const w = Utils.rand(36, 78);
                    const h = Utils.rand(110, 235);
                    const spireH = Math.random() > 0.45 ? Utils.rand(22, 54) : 0;
                    const beaconColor = Math.random() > 0.35 ? "#ff4757" : "#ffb142";
                    const beaconOffset = Utils.rand(0, Math.PI * 2);
                    const windows = [];
                    const rows = Math.floor(h / 14);
                    const cols = Math.floor((w - 10) / 10);
                    for (let r = 2; r < rows - 2; r++) {
                        if (Math.random() < 0.35) continue; // Organic dark floors
                        for (let c = 0; c < cols; c++) {
                            if (Math.random() < 0.24) {
                                const warm = Math.random() < 0.58;
                                windows.push({
                                    rx: 5 + c * 10,
                                    ry: r * 14,
                                    w: 4,
                                    h: 2,
                                    color: warm ? `rgba(255, 198, 122, ${Utils.rand(0.10, 0.26).toFixed(2)})` : `rgba(110, 210, 235, ${Utils.rand(0.08, 0.20).toFixed(2)})`
                                });
                            }
                        }
                    }
                    this.midTowers.push({ x: mx, w, h, spireH, beaconColor, beaconOffset, windows });
                    mx += w + Utils.rand(10, 34);
                }

                // Sweeping atmospheric searchlights rising from lower chasm
                this.searchlights = [
                    { baseX: 160, phase: 0.4, speed: 0.0055, width: 70, color: "rgba(110, 175, 225, 0.045)" },
                    { baseX: 560, phase: 2.3, speed: 0.0042, width: 88, color: "rgba(255, 180, 110, 0.032)" }
                ];

                // Distant sky traffic streaks
                this.flyers = [
                    { x: 180, y: 74, speed: 0.9, dir: 1, col: "rgba(72, 232, 245, 0.45)" },
                    { x: 640, y: 112, speed: 0.65, dir: -1, col: "rgba(255, 95, 115, 0.38)" },
                    { x: 420, y: 52, speed: 1.15, dir: 1, col: "rgba(255, 200, 120, 0.36)" }
                ];

                // Rain streaks (screen-space parallax!)
                this.rain = [];
                for (let i = 0; i < 68; i++) {
                    this.rain.push({
                        x: Math.random() * 860 - 30,
                        y: Math.random() * 480,
                        len: Utils.rand(12, 24),
                        speed: Utils.rand(9.5, 15.5),
                        alpha: Utils.rand(0.11, 0.25)
                    });
                }

                // Ambient chasm embers / dust motes
                this.motes = [];
                for (let i = 0; i < 24; i++) {
                    this.motes.push({
                        x: Math.random() * 800,
                        y: Math.random() * 450,
                        r: Utils.rand(0.8, 2.0),
                        vx: Utils.rand(-0.2, 0.25),
                        vy: Utils.rand(-0.35, -0.1),
                        alpha: Utils.rand(0.08, 0.24),
                        warm: Math.random() < 0.5
                    });
                }
            }

            _ensureGrain(ctx) {
                if (this.grainPattern) return this.grainPattern;
                const off = document.createElement("canvas");
                off.width = 96;
                off.height = 96;
                const o = off.getContext("2d");
                const img = o.createImageData(96, 96);
                for (let i = 0; i < img.data.length; i += 4) {
                    const v = Math.random() > 0.5 ? 255 : 0;
                    img.data[i] = v;
                    img.data[i + 1] = v;
                    img.data[i + 2] = v;
                    img.data[i + 3] = Math.random() * 9;
                }
                o.putImageData(img, 0, 0);
                this.grainPattern = ctx.createPattern(off, "repeat");
                return this.grainPattern;
            }

            update(inHitstop = false) {
                if (inHitstop) return;
                this.time++;
                for (const f of this.flyers) {
                    f.x += f.speed * f.dir;
                    if (f.dir > 0 && f.x > 2100) f.x = -120;
                    else if (f.dir < 0 && f.x < -120) f.x = 2100;
                }
                for (const r of this.rain) {
                    r.y += r.speed;
                    r.x -= r.speed * 0.20;
                    if (r.y > 470) {
                        r.y = -25;
                        r.x = Math.random() * 920 - 40;
                    }
                    if (r.x < -50) r.x += 920;
                }
                for (const m of this.motes) {
                    m.x += m.vx;
                    m.y += m.vy;
                    if (m.y < -10) { m.y = 460; m.x = Math.random() * 800; }
                    if (m.x < -10) m.x = 810;
                    if (m.x > 810) m.x = -10;
                }
            }

            draw(ctx, camera, w, h, isHitstop, impactMode = "katana", shrineActive = false, impactData = null) {
                ctx.save();
                ctx.shadowBlur = 0;

                // 1. Deep atmospheric night sky (crisp inverted ink wash in impact frame)
                const sky = ctx.createLinearGradient(0, 0, 0, h);
                if (isHitstop) {
                    const snapCrimson = impactData && (impactData.frame === 2 || impactData.frame === 1);
                    if (impactMode === "shrine" || impactMode === "boss" || (impactMode === "katana" && snapCrimson)) {
                        sky.addColorStop(0, "#ffe4ea");
                        sky.addColorStop(0.55, "#ffccd7");
                        sky.addColorStop(1, "#e6a6b5");
                    } else {
                        sky.addColorStop(0, "#f2f6fa");
                        sky.addColorStop(0.55, "#dce3ea");
                        sky.addColorStop(1, "#b8c4d0");
                    }
                } else if (shrineActive) {
                    sky.addColorStop(0, "#0b0409");
                    sky.addColorStop(0.5, "#19070e");
                    sky.addColorStop(1, "#2c0b16");
                } else {
                    sky.addColorStop(0, "#060912");
                    sky.addColorStop(0.45, "#0d1424");
                    sky.addColorStop(0.80, "#171f34");
                    sky.addColorStop(1, "#251d2d"); // Subtle warm sodium-indigo horizon mist
                }
                ctx.fillStyle = sky;
                ctx.fillRect(0, 0, w, h);

                // 2. Soft hazy moon / atmospheric disc
                const moonX = 605 - camera.renderX * 0.015;
                const moonY = 92 - camera.renderY * 0.012;
                if (isHitstop) {
                    ctx.fillStyle = "#0a0c12";
                    ctx.beginPath();
                    ctx.arc(moonX, moonY, 30, 0, Math.PI * 2);
                    ctx.fill();
                } else {
                    const mg = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 110);
                    mg.addColorStop(0, shrineActive ? "rgba(255, 65, 95, 0.25)" : "rgba(195, 222, 248, 0.16)");
                    mg.addColorStop(0.45, shrineActive ? "rgba(200, 30, 60, 0.07)" : "rgba(110, 155, 210, 0.05)");
                    mg.addColorStop(1, "rgba(0, 0, 0, 0)");
                    ctx.fillStyle = mg;
                    ctx.fillRect(moonX - 110, moonY - 110, 220, 220);
                    ctx.fillStyle = shrineActive ? "rgba(255, 190, 200, 0.18)" : "rgba(218, 232, 248, 0.16)";
                    ctx.beginPath();
                    ctx.arc(moonX, moonY, 26, 0, Math.PI * 2);
                    ctx.fill();
                }

                // 3. Sweeping chasm searchlights
                if (!isHitstop) {
                    for (const sl of this.searchlights) {
                        const bx = sl.baseX - camera.renderX * 0.03;
                        const ang = Math.sin(this.time * sl.speed + sl.phase) * 0.35 - Math.PI / 2;
                        ctx.save();
                        ctx.fillStyle = sl.color;
                        ctx.beginPath();
                        ctx.moveTo(bx - 10, h + 10);
                        ctx.lineTo(bx + Math.cos(ang) * 560 - sl.width, h + Math.sin(ang) * 560);
                        ctx.lineTo(bx + Math.cos(ang) * 560 + sl.width, h + Math.sin(ang) * 560);
                        ctx.lineTo(bx + 10, h + 10);
                        ctx.closePath();
                        ctx.fill();
                        ctx.restore();
                    }
                }

                // 4. Far foggy megastructures
                const farOx = -camera.renderX * 0.04;
                const farBaseY = h + 18 - camera.renderY * 0.025;
                ctx.fillStyle = isHitstop ? "rgba(35, 42, 54, 0.24)" : (shrineActive ? "#16070d" : "#0b111e");
                for (const t of this.farTowers) {
                    const sx = t.x + farOx;
                    if (sx + t.w < -10 || sx > w + 10) continue;
                    ctx.fillRect(sx, farBaseY - t.h, t.w, t.h + 40);
                    if (t.notch > 0) ctx.fillRect(sx + t.w * 0.2, farBaseY - t.h - t.notch, t.w * 0.6, t.notch);
                }

                // 5. Distant atmospheric sky traffic
                if (!isHitstop) {
                    for (const f of this.flyers) {
                        const fx = f.x - camera.renderX * 0.035;
                        const fy = f.y - camera.renderY * 0.018;
                        if (fx < -40 || fx > w + 40) continue;
                        ctx.strokeStyle = f.col;
                        ctx.lineWidth = 1.2;
                        ctx.beginPath();
                        ctx.moveTo(fx - f.dir * 18, fy);
                        ctx.lineTo(fx, fy);
                        ctx.stroke();
                        ctx.fillStyle = "#ffffff";
                        ctx.fillRect(fx - 1, fy - 0.5, 2, 1.2);
                    }
                }

                // 6. Midground skyline with beacons & muted sodium/cyan window pinpoints
                const midOx = -camera.renderX * 0.09;
                const midBaseY = h + 28 - camera.renderY * 0.05;
                for (const t of this.midTowers) {
                    const sx = t.x + midOx;
                    if (sx + t.w < -20 || sx > w + 20) continue;
                    ctx.fillStyle = isHitstop ? "#232934" : (shrineActive ? "#0f0509" : "#080c16");
                    ctx.fillRect(sx, midBaseY - t.h, t.w, t.h + 50);

                    if (!isHitstop) {
                        // Soft rooftop rim catchlight
                        ctx.fillStyle = shrineActive ? "rgba(255, 45, 85, 0.14)" : "rgba(130, 175, 225, 0.10)";
                        ctx.fillRect(sx, midBaseY - t.h, t.w, 1.5);
                        for (const win of t.windows) {
                            ctx.fillStyle = win.color;
                            ctx.fillRect(sx + win.rx, midBaseY - t.h + win.ry, win.w, win.h);
                        }
                    }

                    if (t.spireH > 0) {
                        const spX = sx + t.w * 0.5;
                        const spY = midBaseY - t.h - t.spireH;
                        ctx.strokeStyle = isHitstop ? "#384150" : "#151d2f";
                        ctx.lineWidth = 1.4;
                        ctx.beginPath();
                        ctx.moveTo(spX, midBaseY - t.h);
                        ctx.lineTo(spX, spY);
                        ctx.stroke();

                        if (!isHitstop) {
                            const p = (Math.sin(this.time * 0.055 + t.beaconOffset) + 1) * 0.5;
                            if (p > 0.52) {
                                ctx.fillStyle = t.beaconColor;
                                ctx.globalAlpha = (p - 0.5) * 1.3;
                                ctx.beginPath();
                                ctx.arc(spX, spY, 1.6, 0, Math.PI * 2);
                                ctx.fill();
                                ctx.globalAlpha = 1;
                            }
                        }
                    }
                }

                // 7. Horizon atmospheric haze separates background cleanly from foreground playfield
                if (!isHitstop) {
                    const haze = ctx.createLinearGradient(0, h * 0.45, 0, h);
                    haze.addColorStop(0, "rgba(10, 15, 28, 0.0)");
                    haze.addColorStop(0.75, shrineActive ? "rgba(42, 8, 18, 0.36)" : "rgba(20, 26, 44, 0.34)");
                    haze.addColorStop(1, shrineActive ? "rgba(24, 5, 11, 0.65)" : "rgba(14, 17, 28, 0.62)");
                    ctx.fillStyle = haze;
                    ctx.fillRect(0, h * 0.45, w, h * 0.55);

                    // Faint drifting rain streaks
                    ctx.strokeStyle = shrineActive ? "rgba(255, 120, 140, 0.16)" : "rgba(180, 212, 240, 0.16)";
                    ctx.lineWidth = 1;
                    for (const r of this.rain) {
                        ctx.globalAlpha = r.alpha;
                        ctx.beginPath();
                        ctx.moveTo(r.x, r.y);
                        ctx.lineTo(r.x - r.len * 0.20, r.y + r.len);
                        ctx.stroke();
                    }
                    ctx.globalAlpha = 1;

                    // Soft floating motes
                    for (const m of this.motes) {
                        ctx.globalAlpha = m.alpha;
                        ctx.fillStyle = m.warm ? "#ffcb88" : "#80d8f2";
                        ctx.fillRect(m.x, m.y, m.r, m.r);
                    }
                    ctx.globalAlpha = 1;
                }

                ctx.restore();
            }

            drawPostOverlay(ctx, w, h, isHitstop, hurtFlash, flashAlpha, flashColor, overdriveActive, impactData) {
                ctx.save();
                ctx.shadowBlur = 0;

                // Subtle film grain texture
                if (!isHitstop) {
                    const pat = this._ensureGrain(ctx);
                    if (pat) {
                        ctx.fillStyle = pat;
                        ctx.fillRect(0, 0, w, h);
                    }

                    // Soft noir edge vignette
                    const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.26, w / 2, h / 2, w * 0.68);
                    vig.addColorStop(0, "rgba(0,0,0,0)");
                    vig.addColorStop(1, "rgba(2, 4, 9, 0.52)");
                    ctx.fillStyle = vig;
                    ctx.fillRect(0, 0, w, h);
                }

                // Overdrive subtle golden edge aura
                if (overdriveActive && !isHitstop) {
                    const og = ctx.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w * 0.64);
                    og.addColorStop(0, "rgba(255, 230, 77, 0)");
                    og.addColorStop(1, "rgba(255, 210, 40, 0.16)");
                    ctx.fillStyle = og;
                    ctx.fillRect(0, 0, w, h);
                }

                // Directional damage flash vignette
                if (hurtFlash > 0.01) {
                    const hg = ctx.createRadialGradient(w / 2, h / 2, w * 0.22, w / 2, h / 2, w * 0.62);
                    hg.addColorStop(0, "rgba(255, 25, 60, 0)");
                    hg.addColorStop(1, `rgba(255, 25, 60, ${hurtFlash.toFixed(3)})`);
                    ctx.fillStyle = hg;
                    ctx.fillRect(0, 0, w, h);
                }

                // Crisp additive impact flash
                if (flashAlpha > 0.01 && !isHitstop) {
                    ctx.fillStyle = flashColor;
                    ctx.globalAlpha = flashAlpha;
                    ctx.fillRect(0, 0, w, h);
                    ctx.globalAlpha = 1;
                }

                // Elevated anime impact frame overlay: radial speed lines + blazing cut cleave!
                if (isHitstop && impactData) {
                    const sx = impactData.screenX;
                    const sy = impactData.screenY;
                    ctx.strokeStyle = "#0a0c12";
                    ctx.globalAlpha = 0.24;
                    ctx.lineWidth = 1.4;
                    const count = 24;
                    const spinOff = impactData.frame * 0.12;
                    for (let i = 0; i < count; i++) {
                        const a = (i / count) * Math.PI * 2 + spinOff;
                        const r0 = 70 + ((i * 37) % 60);
                        ctx.beginPath();
                        ctx.moveTo(sx + Math.cos(a) * r0, sy + Math.sin(a) * r0);
                        ctx.lineTo(sx + Math.cos(a) * 900, sy + Math.sin(a) * 900);
                        ctx.stroke();
                    }
                    ctx.globalAlpha = 1;

                    // Bold screen-splitting cleave streak on katana/parry/shrine/boss impacts
                    if (impactData.frame > 2) {
                        ctx.save();
                        ctx.translate(sx, sy);
                        ctx.rotate(impactData.angle);
                        const wStreak = Math.min(26, impactData.frame * 2.2);
                        ctx.fillStyle = impactData.mode === "parry" ? "#ff2d55" : "#000000";
                        ctx.fillRect(-900, -wStreak * 0.5, 1800, wStreak);
                        ctx.fillStyle = "#ffffff";
                        ctx.fillRect(-900, -wStreak * 0.2, 1800, wStreak * 0.4);
                        ctx.restore();
                    }
                }

                ctx.restore();
            }
        }

        // ================== RENDER SYSTEM (Zero state leaks, crisp glows!) ==================
        class RenderSystem {
            constructor(ctx, camera) {
                this.ctx = ctx;
                this.camera = camera;
            }

            begin(viewW, viewH) {
                this.ctx.save();
                // Zoom punch around screen center + subtle rotational shake
                this.ctx.translate(viewW / 2, viewH / 2);
                if (this.camera.shakeRot !== 0) this.ctx.rotate(this.camera.shakeRot);
                if (Math.abs(this.camera.zoom - 1.0) > 0.0005) {
                    this.ctx.scale(this.camera.zoom, this.camera.zoom);
                }
                this.ctx.translate(-viewW / 2 - this.camera.renderX, -viewH / 2 - this.camera.renderY);
            }

            end() {
                this.ctx.restore();
            }

            drawLevel(level, hitstopActive = false) {
                const ctx = this.ctx;
                ctx.save();
                ctx.shadowBlur = 0;

                // 1. Merged solid mass with cached industrial steel pattern
                ctx.beginPath();
                for (const p of level.platforms) ctx.rect(p.x, p.y, p.width, p.height);
                if (hitstopActive) {
                    ctx.fillStyle = "#08090d";
                } else {
                    ctx.fillStyle = level.ensurePattern(ctx) || Config.COLORS.STEEL;
                }
                ctx.fill();

                if (hitstopActive) {
                    ctx.strokeStyle = "#ffffff";
                    ctx.lineWidth = 1.6;
                    ctx.beginPath();
                    for (const e of level.allOuterEdges) {
                        ctx.moveTo(e.x1, e.y1);
                        ctx.lineTo(e.x2, e.y2);
                    }
                    ctx.stroke();
                    ctx.restore();
                    return;
                }

                // 2. Non-top edges (subtle structural outline & cool wall-jump steel sheen)
                ctx.strokeStyle = "#242e44";
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                for (const e of level.bottomEdges) { ctx.moveTo(e.x1, e.y); ctx.lineTo(e.x2, e.y); }
                ctx.stroke();

                ctx.strokeStyle = "rgba(110, 175, 220, 0.36)";
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                for (const e of level.leftEdges) { ctx.moveTo(e.x, e.y1); ctx.lineTo(e.x, e.y2); }
                for (const e of level.rightEdges) { ctx.moveTo(e.x, e.y1); ctx.lineTo(e.x, e.y2); }
                ctx.stroke();

                // 3. Walkable top rim: layered wet-steel specular edge (fast & razor crisp!)
                ctx.beginPath();
                for (const e of level.topEdges) {
                    if (e.y <= 0 || e.y > Config.WORLD.HEIGHT) continue;
                    ctx.moveTo(e.x1, e.y);
                    ctx.lineTo(e.x2, e.y);
                }
                ctx.strokeStyle = "rgba(72, 232, 245, 0.16)";
                ctx.lineWidth = 8;
                ctx.stroke();
                ctx.strokeStyle = "rgba(72, 232, 245, 0.72)";
                ctx.lineWidth = 2.6;
                ctx.stroke();
                ctx.strokeStyle = "rgba(220, 252, 255, 0.9)";
                ctx.lineWidth = 1;
                ctx.stroke();

                // 4. Recessed under-platform junction lamps (soft gradient light pools)
                for (const lamp of level.lamps) {
                    ctx.fillStyle = lamp.amber ? "#ffb142" : "#48e8f5";
                    ctx.fillRect(lamp.x - 6, lamp.y - 1.5, 12, 2.5);
                    const lg = ctx.createLinearGradient(0, lamp.y, 0, lamp.y + 58);
                    if (lamp.amber) {
                        lg.addColorStop(0, "rgba(255, 177, 66, 0.14)");
                        lg.addColorStop(0.55, "rgba(255, 177, 66, 0.04)");
                        lg.addColorStop(1, "rgba(255, 177, 66, 0)");
                    } else {
                        lg.addColorStop(0, "rgba(72, 232, 245, 0.13)");
                        lg.addColorStop(0.55, "rgba(72, 232, 245, 0.035)");
                        lg.addColorStop(1, "rgba(72, 232, 245, 0)");
                    }
                    ctx.fillStyle = lg;
                    ctx.beginPath();
                    ctx.moveTo(lamp.x - 6, lamp.y);
                    ctx.lineTo(lamp.x + 6, lamp.y);
                    ctx.lineTo(lamp.x + 32, lamp.y + 58);
                    ctx.lineTo(lamp.x - 32, lamp.y + 58);
                    ctx.closePath();
                    ctx.fill();
                }

                ctx.restore();
            }

            drawGroundShadow(entity, platforms) {
                const ctx = this.ctx;
                const cx = entity.x + entity.width / 2;
                const fy = entity.y + entity.height;
                const gy = Utils.findGroundBelow(cx, fy - 2, 120, platforms);
                if (gy === null) return;
                const dist = Math.max(0, gy - fy);
                const t = 1 - dist / 120;
                ctx.save();
                ctx.globalAlpha = t * 0.45;
                ctx.fillStyle = "#000000";
                ctx.beginPath();
                ctx.ellipse(cx, gy + 1, entity.width * 0.56 * (0.45 + t * 0.55), 3.2 * t + 1, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }

            drawSpawnTelegraph(entity) {
                const ctx = this.ctx;
                const cx = entity.x + entity.width / 2;
                const cy = entity.y + entity.height / 2;
                const prog = 1 - entity.spawnDelay / entity.spawnMax;
                const topY = cy - 280;
                const botY = cy + entity.height * 0.5;
                ctx.save();
                const colW = Math.max(2, entity.width * (1.05 - prog * 0.65));
                const bg = ctx.createLinearGradient(0, topY, 0, botY);
                bg.addColorStop(0, "rgba(255, 255, 255, 0)");
                bg.addColorStop(0.55, entity.color);
                bg.addColorStop(1, entity.color);
                ctx.globalAlpha = 0.18 + prog * 0.36;
                ctx.fillStyle = bg;
                ctx.fillRect(cx - colW / 2, topY, colW, botY - topY);

                // Crisp hot white center core
                ctx.globalAlpha = 0.35 + prog * 0.5;
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(cx - 0.8, topY + 60, 1.6, botY - topY - 60);

                // Contracting lock ring
                ctx.globalAlpha = 0.35 + prog * 0.55;
                ctx.strokeStyle = entity.color;
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.arc(cx, cy, (entity.width + 14) * (1 - prog * 0.45), 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }

            drawEntity(entity, targetPoint, platforms, hitstopActive = false) {
                if (entity.spawnDelay > 0) {
                    if (!hitstopActive) this.drawSpawnTelegraph(entity);
                    return;
                }

                const ctx = this.ctx;
                if (!hitstopActive) this.drawGroundShadow(entity, platforms);

                ctx.save();
                if (typeof entity.drawCustom === "function") {
                    entity.drawCustom(ctx, this, targetPoint, hitstopActive);
                    if (entity.telegraphTimer > 0 && !hitstopActive) this._drawTelegraph(entity);
                    ctx.restore();
                    return;
                }

                // Player flowing energy scarf behind body
                if (entity instanceof Player && !entity.isDead) {
                    this._drawScarf(entity, hitstopActive);
                }

                const cx = entity.x + entity.width / 2;
                const by = entity.y + entity.height;
                ctx.translate(cx, by);
                ctx.rotate(entity.tilt || 0);
                ctx.scale(entity.scaleX, entity.scaleY);
                ctx.translate(-cx, -by);

                // Blink subtly on post-hurt iframes
                if (entity instanceof Player && entity.hurtIframeTimer > 0 && !hitstopActive) {
                    if (Math.floor(entity.hurtIframeTimer / 2) % 2 === 0) ctx.globalAlpha = 0.65;
                }

                if (hitstopActive) {
                    ctx.fillStyle = "#08090d";
                    ctx.fillRect(entity.x, entity.y, entity.width, entity.height);
                    ctx.strokeStyle = "#ffffff";
                    ctx.lineWidth = 2;
                    ctx.strokeRect(entity.x, entity.y, entity.width, entity.height);
                    this._drawCornerLines(entity);
                } else {
                    const isOver = entity instanceof Player && entity.overdriveTimer > 0;
                    const bodyCol = entity.hitFlashTimer > 0 ? "#ffffff" : (entity.isDashing ? "#e8fdff" : entity.color);
                    // Crisp soft outer glow pass (much faster & cleaner than shadowBlur)
                    ctx.fillStyle = isOver ? "rgba(255, 230, 77, 0.25)" : (entity instanceof Player ? "rgba(255, 230, 77, 0.14)" : "rgba(255, 45, 85, 0.16)");
                    ctx.fillRect(entity.x - 3, entity.y - 3, entity.width + 6, entity.height + 6);
                    // Solid body
                    ctx.fillStyle = bodyCol;
                    ctx.fillRect(entity.x, entity.y, entity.width, entity.height);
                    // Subtle beveled lighting (top sheen + bottom shade)
                    if (entity.hitFlashTimer <= 0 && !entity.isDashing) {
                        ctx.fillStyle = "rgba(255, 255, 255, 0.34)";
                        ctx.fillRect(entity.x, entity.y, entity.width, 3);
                        ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
                        ctx.fillRect(entity.x, entity.y + entity.height - 3, entity.width, 3);
                    }
                    // Crisp dark contour keeps silhouette razor-sharp over explosions
                    ctx.strokeStyle = isOver ? "#ffffff" : "rgba(0, 0, 0, 0.55)";
                    ctx.lineWidth = 1.2;
                    ctx.strokeRect(entity.x + 0.5, entity.y + 0.5, entity.width - 1, entity.height - 1);
                }

                if (entity.hasEyes) {
                    const tx = targetPoint ? targetPoint.x : cx;
                    const ty = targetPoint ? targetPoint.y : entity.y + 8;
                    this._drawEyes(entity, tx, ty, hitstopActive ? "#ffffff" : (entity.eyeColor || "#000"));
                }

                ctx.restore();

                // Diegetic world bars & weapon drawn un-squashed for razor legibility
                ctx.save();
                if (entity instanceof Player && !entity.hasCooldownDash && !hitstopActive) {
                    const prog = Utils.clamp(1 - entity.cooldownDashTimer / entity.cooldownDashMax, 0, 1);
                    ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
                    ctx.fillRect(entity.x, entity.y + entity.height + 5, entity.width, 2.5);
                    ctx.fillStyle = "#48e8f5";
                    ctx.fillRect(entity.x, entity.y + entity.height + 5, entity.width * prog, 2.5);
                }
                if (entity.showHealthBar && !hitstopActive) this._drawHealthBar(entity);
                if (entity.currentWeapon && !entity.isDead) {
                    entity.currentWeapon.draw(ctx, entity, targetPoint, hitstopActive);
                }
                if (entity.telegraphTimer > 0 && !hitstopActive) this._drawTelegraph(entity);
                ctx.restore();
            }

            _drawScarf(player, hitstopActive) {
                const ctx = this.ctx;
                const nodes = player.scarf;
                if (!nodes || nodes.length < 2) return;
                const col = hitstopActive
                    ? "#08090d"
                    : (player.isDashing ? "#48e8f5" : (player.overdriveTimer > 0 ? "#ffe64d" : "#ff3864"));
                ctx.save();
                ctx.strokeStyle = col;
                ctx.lineCap = "round";
                ctx.lineJoin = "round";
                for (let i = 0; i < nodes.length - 1; i++) {
                    const t = 1 - i / nodes.length;
                    ctx.lineWidth = Math.max(1.5, 6.2 * t);
                    ctx.beginPath();
                    ctx.moveTo(nodes[i].x, nodes[i].y);
                    ctx.lineTo(nodes[i + 1].x, nodes[i + 1].y);
                    ctx.stroke();
                }
                ctx.restore();
            }

            _drawCornerLines(entity) {
                const ctx = this.ctx;
                const ext = 9;
                const { x, y, width: w, height: h } = entity;
                ctx.strokeStyle = "#ffffff";
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.moveTo(x - ext, y); ctx.lineTo(x + ext, y);
                ctx.moveTo(x, y - ext); ctx.lineTo(x, y + ext);
                ctx.moveTo(x + w - ext, y); ctx.lineTo(x + w + ext, y);
                ctx.moveTo(x + w, y - ext); ctx.lineTo(x + w, y + ext);
                ctx.moveTo(x - ext, y + h); ctx.lineTo(x + ext, y + h);
                ctx.moveTo(x, y + h - ext); ctx.lineTo(x, y + h + ext);
                ctx.moveTo(x + w - ext, y + h); ctx.lineTo(x + w + ext, y + h);
                ctx.moveTo(x + w, y + h - ext); ctx.lineTo(x + w, y + h + ext);
                ctx.stroke();
            }

            _drawTelegraph(entity) {
                const cx = entity.x + entity.width / 2;
                const cy = entity.y + entity.height / 2;
                const ctx = this.ctx;
                ctx.save();
                const pulse = Math.sin(Date.now() * 0.035) * 3;
                ctx.strokeStyle = "rgba(255, 45, 85, 0.85)";
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.arc(cx, cy, Math.max(entity.width, entity.height) * 0.72 + 6 + pulse, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }

            _drawEyes(entity, targetX, targetY, color) {
                if (entity.isDead) return;
                const ctx = this.ctx;
                const cx = entity.x + entity.width / 2;
                const cy = entity.y + entity.height * 0.36;
                const lx = targetX - cx;
                const ly = targetY - cy;
                const d = Math.hypot(lx, ly) || 1;
                const mx = (lx / d) * 3.2;
                const my = (ly / d) * 2.4;

                let ew = 4;
                let eh = 4.6;
                if (entity instanceof Player) {
                    if (entity.blinkTimer < 0) eh = 1.2;
                    else if (entity.isDashing || entity.overdriveTimer > 0) { ew = 5.2; eh = 2.8; }
                    else if (entity.hitFlashTimer > 0) { ew = 5.0; eh = 5.4; }
                }
                ctx.fillStyle = color;
                ctx.fillRect(cx - 5.5 + mx - ew / 2, cy + my - eh / 2, ew, eh);
                ctx.fillRect(cx + 5.5 + mx - ew / 2, cy + my - eh / 2, ew, eh);
            }

            _drawHealthBar(entity) {
                if (entity.isDead || entity.health >= entity.maxHealth) return;
                const ctx = this.ctx;
                const hpPct = Utils.clamp(entity.health / entity.maxHealth, 0, 1);
                const drPct = Utils.clamp((entity.displayHealth !== undefined ? entity.displayHealth : entity.health) / entity.maxHealth, hpPct, 1);
                const w = Math.max(22, entity.width);
                const bx = entity.x + (entity.width - w) / 2;
                const by = entity.y - 8;
                ctx.fillStyle = "rgba(5, 7, 12, 0.8)";
                ctx.fillRect(bx - 1, by - 1, w + 2, 5);
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(bx, by, w * drPct, 3);
                ctx.fillStyle = entity.color || "#ff2d55";
                ctx.fillRect(bx, by, w * hpPct, 3);
            }

            drawBullet(b, hitstopActive = false) {
                const ctx = this.ctx;
                ctx.save();
                const ang = Math.atan2(b.dy, b.dx);
                const spd = Math.hypot(b.dx, b.dy);

                if (b.isParried) {
                    ctx.translate(b.x, b.y);
                    ctx.rotate(ang);
                    ctx.fillStyle = "rgba(255, 45, 85, 0.35)";
                    ctx.fillRect(-20, -6, 26, 12);
                    ctx.fillStyle = "#ff2d55";
                    ctx.fillRect(-16, -3.5, 22, 7);
                    ctx.fillStyle = "#ffffff";
                    ctx.fillRect(-10, -1.6, 14, 3.2);
                } else if (b.isMissile) {
                    ctx.translate(b.x, b.y);
                    ctx.rotate(ang);
                    ctx.fillStyle = "#ff6b2b";
                    ctx.beginPath();
                    ctx.moveTo(-7, -3);
                    ctx.lineTo(-15 - Math.random() * 5, 0);
                    ctx.lineTo(-7, 3);
                    ctx.closePath();
                    ctx.fill();
                    ctx.fillStyle = "#2b303d";
                    ctx.fillRect(-7, -3, 14, 6);
                    ctx.fillStyle = "#ffae3d";
                    ctx.fillRect(4, -2.5, 5, 5);
                } else if (b.isSniper) {
                    ctx.translate(b.x, b.y);
                    ctx.rotate(ang);
                    ctx.fillStyle = "#ff3be8";
                    ctx.fillRect(-26, -3, 38, 6);
                    ctx.fillStyle = "#ffffff";
                    ctx.fillRect(-18, -1.4, 28, 2.8);
                } else if (b.isPlasma) {
                    ctx.fillStyle = "rgba(10, 18, 28, 0.85)";
                    ctx.beginPath();
                    ctx.arc(b.x, b.y, b.radius + 2.2, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = "#48e8f5";
                    ctx.beginPath();
                    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = "#ffffff";
                    ctx.beginPath();
                    ctx.arc(b.x, b.y, b.radius * 0.48, 0, Math.PI * 2);
                    ctx.fill();
                } else if (b.isPlayer) {
                    // Velocity-stretched glowing tracer streak
                    const tail = Math.min(28, Math.max(10, spd * 1.35));
                    ctx.translate(b.x, b.y);
                    ctx.rotate(ang);
                    ctx.fillStyle = hitstopActive ? "#08090d" : (b.color || "#ffe64d");
                    ctx.globalAlpha = 0.5;
                    ctx.fillRect(-tail, -b.radius * 0.85, tail + 2, b.radius * 1.7);
                    ctx.globalAlpha = 1;
                    ctx.fillStyle = "#ffffff";
                    ctx.fillRect(-tail * 0.55, -b.radius * 0.42, tail * 0.65, b.radius * 0.84);
                } else {
                    // High-contrast enemy orb (dark ring + bright colored rim + white hot core)
                    ctx.fillStyle = "rgba(10, 4, 8, 0.85)";
                    ctx.beginPath();
                    ctx.arc(b.x, b.y, b.radius + 2.2, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = b.color || "#ff2d55";
                    ctx.beginPath();
                    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = "#fff1f4";
                    ctx.beginPath();
                    ctx.arc(b.x, b.y, b.radius * 0.46, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.restore();
            }

            drawOffscreenIndicators(enemies, viewW, viewH) {
                const ctx = this.ctx;
                const camX = this.camera.renderX;
                const camY = this.camera.renderY;
                const pad = 22;
                const alive = enemies.filter((e) => !e.isDead && e.spawnDelay <= 0);
                for (const e of alive) {
                    const sx = e.x + e.width / 2 - camX;
                    const sy = e.y + e.height / 2 - camY;
                    if (sx >= 8 && sx <= viewW - 8 && sy >= 8 && sy <= viewH - 8) continue;

                    const ang = Math.atan2(sy - viewH / 2, sx - viewW / 2);
                    const ix = Utils.clamp(sx, pad, viewW - pad);
                    const iy = Utils.clamp(sy, pad, viewH - pad);
                    ctx.save();
                    ctx.translate(ix, iy);
                    ctx.rotate(ang);
                    ctx.fillStyle = e.typeName === "boss" ? "#ff2d55" : (e.color || "#ff4e78");
                    ctx.globalAlpha = alive.length <= 2 || e.typeName === "boss" ? 0.95 : 0.62;
                    ctx.beginPath();
                    ctx.moveTo(7, 0);
                    ctx.lineTo(-4, -4.5);
                    ctx.lineTo(-2, 0);
                    ctx.lineTo(-4, 4.5);
                    ctx.closePath();
                    ctx.fill();
                    ctx.restore();
                }
            }

            drawCursor(mouse, player, bloom, hitmarkerTimer, hitmarkerHeavy) {
                const ctx = this.ctx;
                const mx = mouse.x;
                const my = mouse.y;
                const w = player ? player.currentWeapon : null;

                ctx.save();
                ctx.shadowBlur = 0;
                ctx.translate(mx, my);

                // Crisp hitmarker X on hits / kills / parries
                if (hitmarkerTimer > 0) {
                    const a = hitmarkerTimer / (hitmarkerHeavy ? 11 : 7);
                    const gap = hitmarkerHeavy ? 5 : 4;
                    const len = hitmarkerHeavy ? 11 : 7;
                    ctx.strokeStyle = hitmarkerHeavy ? "#ffe64d" : "#ffffff";
                    ctx.lineWidth = hitmarkerHeavy ? 2.2 : 1.6;
                    ctx.globalAlpha = Math.min(1, a * 1.4);
                    ctx.beginPath();
                    ctx.moveTo(-gap, -gap); ctx.lineTo(-gap - len, -gap - len);
                    ctx.moveTo(gap, -gap); ctx.lineTo(gap + len, -gap - len);
                    ctx.moveTo(-gap, gap); ctx.lineTo(-gap - len, gap + len);
                    ctx.moveTo(gap, gap); ctx.lineTo(gap + len, gap + len);
                    ctx.stroke();
                    ctx.globalAlpha = 1;
                }

                if (w instanceof VoltKatana) {
                    const primed = w.comboStep === 2 && w.comboTimer > 0;
                    const r = primed ? 9 : 7;
                    ctx.rotate(Math.PI / 4);
                    ctx.strokeStyle = primed ? "#ffe64d" : "#48e8f5";
                    ctx.lineWidth = primed ? 2 : 1.5;
                    ctx.strokeRect(-r / 2, -r / 2, r, r);
                    ctx.fillStyle = "#ffffff";
                    ctx.fillRect(-1, -1, 2, 2);
                } else if (w instanceof Shotgun) {
                    const r = 10 + bloom * 0.65;
                    const cdFrac = Utils.clamp(w.cooldownTimer / w.cooldownTime, 0, 1);
                    ctx.strokeStyle = cdFrac > 0 ? "rgba(255, 174, 61, 0.55)" : "#ffae3d";
                    ctx.lineWidth = 1.8;
                    ctx.beginPath();
                    ctx.arc(0, 0, r, -0.65, 0.65);
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.arc(0, 0, r, Math.PI - 0.65, Math.PI + 0.65);
                    ctx.stroke();
                    if (cdFrac > 0) {
                        ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
                        ctx.lineWidth = 1.2;
                        ctx.beginPath();
                        ctx.arc(0, 0, r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - cdFrac));
                        ctx.stroke();
                    }
                    ctx.fillStyle = "#fff1a0";
                    ctx.fillRect(-1.2, -1.2, 2.4, 2.4);
                } else {
                    // Tight reactive Uzi crosshair
                    const gap = 4.5 + bloom * 0.45;
                    const len = 5.5;
                    ctx.strokeStyle = "rgba(0, 0, 0, 0.7)";
                    ctx.lineWidth = 3;
                    ctx.beginPath();
                    ctx.moveTo(-gap - len, 0); ctx.lineTo(-gap, 0);
                    ctx.moveTo(gap, 0); ctx.lineTo(gap + len, 0);
                    ctx.moveTo(0, -gap - len); ctx.lineTo(0, -gap);
                    ctx.moveTo(0, gap); ctx.lineTo(0, gap + len);
                    ctx.stroke();

                    ctx.strokeStyle = (player && player.overdriveTimer > 0) ? "#ffe64d" : "#eef6ff";
                    ctx.lineWidth = 1.4;
                    ctx.stroke();
                    ctx.fillStyle = "#48e8f5";
                    ctx.fillRect(-1, -1, 2, 2);
                }
                ctx.restore();
            }
        }

        // ================== STYLE & COMBO SYSTEM ==================
        class StyleSystem {
            constructor() {
                this.score = 0;
                this.points = 0;
                this.rankIndex = 0;
                this.maxRankIndex = 0;
                this.decayTimer = 0;
                this.ranks = [
                    { label: "D", title: "DULL", color: "#7c899e", min: 0 },
                    { label: "C", title: "CRISP", color: "#4da6ff", min: 400 },
                    { label: "B", title: "BRUTAL", color: "#4ef595", min: 1000 },
                    { label: "A", title: "APEX", color: "#ffe64d", min: 1800 },
                    { label: "S", title: "SAVAGE", color: "#ff9c2a", min: 2800 },
                    { label: "SS", title: "SADISTIC", color: "#ff2d55", min: 4200 },
                    { label: "SSS", title: "SOVEREIGN", color: "#d580ff", min: 6000 }
                ];
            }

            get currentRank() { return this.ranks[this.rankIndex]; }
            get maxRank() { return this.ranks[this.maxRankIndex]; }

            reset() {
                this.score = 0;
                this.points = 0;
                this.rankIndex = 0;
                this.maxRankIndex = 0;
                this.decayTimer = 0;
            }

            addPoints(amount, label = null, context = null, fx = null, fy = null) {
                const multiplier = 1 + this.rankIndex * 0.35;
                const earned = Math.round(amount * multiplier);
                this.score += earned;
                this.points += amount;
                this.decayTimer = 195;

                const prev = this.rankIndex;
                while (this.rankIndex < this.ranks.length - 1 && this.points >= this.ranks[this.rankIndex + 1].min) {
                    this.rankIndex++;
                }
                if (this.rankIndex > this.maxRankIndex) this.maxRankIndex = this.rankIndex;

                const g = window.gameInstance;
                if (this.rankIndex > prev) {
                    if (g) {
                        g.sound.playRankUp(this.rankIndex);
                        g.ui.bumpStyle(true);
                    }
                    if (context && context.game && context.game.player) {
                        const p = context.game.player;
                        context.particles.emitFloatText(p.x + p.width / 2, p.y - 26, `${this.currentRank.label} // ${this.currentRank.title}`, this.currentRank.color, 13);
                    }
                } else if (g && amount >= 22) {
                    g.ui.bumpStyle(false);
                }

                // Anchor concise callouts cleanly at the impact point (not stacked on player!)
                if (label && context && fx !== null && fy !== null) {
                    context.particles.emitFloatText(fx, fy - 12, label, this.currentRank.color, 10);
                }
            }

            update() {
                if (this.decayTimer > 0) this.decayTimer--;
                else if (this.points > 0) {
                    this.points = Math.max(0, this.points - 2.6);
                    if (this.rankIndex > 0 && this.points < this.ranks[this.rankIndex].min) this.rankIndex--;
                }
            }
        }

        // ================== WAVE DIRECTOR ==================
        class WaveManager {
            constructor(game) {
                this.game = game;
                this.currentWave = 1;
                this.state = "inactive";
                this.intermissionTimer = 0;
                this.waveConfigs = [
                    { wave: 1, title: "WAVE 1", sub: "SKIRMISHERS & DRONES", enemies: [{ type: GruntEnemy, count: 4 }, { type: DroneEnemy, count: 2 }] },
                    { wave: 2, title: "WAVE 2", sub: "JUGGERNAUT DEPLOYED", enemies: [{ type: GruntEnemy, count: 3 }, { type: DroneEnemy, count: 2 }, { type: JuggernautEnemy, count: 1 }] },
                    { wave: 3, title: "WAVE 3", sub: "SNIPERS & MINES", enemies: [{ type: GruntEnemy, count: 2 }, { type: DroneEnemy, count: 2 }, { type: SkittererEnemy, count: 3 }, { type: PhantomEnemy, count: 2 }] },
                    { wave: 4, title: "WAVE 4", sub: "FULL ASSAULT", enemies: [{ type: GruntEnemy, count: 4 }, { type: DroneEnemy, count: 3 }, { type: JuggernautEnemy, count: 2 }, { type: SkittererEnemy, count: 4 }, { type: PhantomEnemy, count: 2 }] },
                    { wave: 5, title: "WAVE 5", sub: "NEMESIS ENGAGED", isBoss: true, enemies: [{ type: BossNemesis, count: 1 }, { type: DroneEnemy, count: 2 }, { type: GruntEnemy, count: 2 }] }
                ];
                this.spawnLocations = [
                    { x: 470, y: 910 }, { x: 760, y: 810 }, { x: 1060, y: 910 },
                    { x: 380, y: 710 }, { x: 960, y: 610 }, { x: 260, y: 510 },
                    { x: 110, y: 360 }, { x: 720, y: 310 }, { x: 1120, y: 310 },
                    { x: 1650, y: 210 }, { x: 600, y: 200, air: true },
                    { x: 1400, y: 250, air: true }, { x: 320, y: 210, air: true }
                ];
            }

            reset() {
                this.currentWave = 1;
                this.state = "inactive";
                this.intermissionTimer = 0;
            }

            startWave(waveNum) {
                this.currentWave = waveNum;
                this.state = "active";
                this.intermissionTimer = 0;

                const config = this.waveConfigs.find((w) => w.wave === waveNum);
                let title = `WAVE ${waveNum}`;
                let sub = "ESCALATION";
                const list = [];

                if (config) {
                    title = config.title;
                    sub = config.sub;
                    for (const item of config.enemies) {
                        for (let i = 0; i < item.count; i++) list.push(item.type);
                    }
                } else {
                    if (waveNum % 5 === 0) {
                        title = `WAVE ${waveNum}`;
                        sub = "NEMESIS RETURNS";
                        list.push(BossNemesis);
                        const escorts = Math.min(6, 2 + Math.floor(waveNum / 5));
                        for (let i = 0; i < escorts; i++) list.push(DroneEnemy);
                        for (let i = 0; i < 2; i++) list.push(JuggernautEnemy);
                    } else {
                        sub = `SECTOR ${waveNum}`;
                        for (let i = 0; i < 3 + Math.floor(waveNum * 0.7); i++) list.push(GruntEnemy);
                        for (let i = 0; i < 2 + Math.floor(waveNum * 0.6); i++) list.push(DroneEnemy);
                        for (let i = 0; i < 1 + Math.floor(waveNum * 0.4); i++) list.push(JuggernautEnemy);
                        for (let i = 0; i < 1 + Math.floor(waveNum * 0.4); i++) list.push(PhantomEnemy);
                        for (let i = 0; i < 2 + Math.floor(waveNum * 0.5); i++) list.push(SkittererEnemy);
                    }
                }

                this.game.ui.showWaveBanner(title, sub, false);
                if ((config && config.isBoss) || waveNum % 5 === 0) {
                    this.game.sound.playBossRoar();
                }
                this.spawnWaveEntities(list);
            }

            spawnWaveEntities(enemyTypes) {
                const p = this.game.player;
                const px = p ? p.x + p.width / 2 : 100;
                const py = p ? p.y + p.height / 2 : 900;
                // Prefer spawn locations at least a fair breathing distance from player!
                const far = this.spawnLocations.filter((l) => Utils.dist(l.x, l.y, px, py) > 220);
                const pool = (far.length >= 4 ? far : this.spawnLocations).slice().sort(() => Math.random() - 0.5);

                for (let i = 0; i < enemyTypes.length; i++) {
                    const EnemyClass = enemyTypes[i];
                    const loc = pool[i % pool.length];
                    const sx = Utils.clamp(loc.x + Utils.rand(-24, 24), 80, Config.WORLD.WIDTH - 80);
                    const sy = loc.air ? loc.y : loc.y - 10;
                    const enemy = new EnemyClass(sx, sy);
                    // Stagger spawns gently so wave arrives with dramatic rhythm
                    enemy.spawnDelay = 28 + (i % 5) * 6;
                    enemy.spawnMax = enemy.spawnDelay;
                    if (this.currentWave > 5 && enemy.typeName !== "boss") {
                        const boost = (this.currentWave - 5) * 0.08;
                        enemy.maxHealth = Math.round(enemy.maxHealth * (1 + boost));
                        enemy.health = enemy.maxHealth;
                        enemy.displayHealth = enemy.maxHealth;
                    }
                    this.game.enemies.push(enemy);
                }
            }

            update(context) {
                if (this.state === "inactive") {
                    this.startWave(1);
                    return;
                }
                if (this.state === "active") {
                    const alive = this.game.enemies.filter((e) => !e.isDead).length;
                    if (alive === 0) {
                        this.state = "intermission";
                        this.intermissionTimer = 115;
                        this.game.sound.playWaveClear();
                        const bonus = this.currentWave * 500;
                        this.game.styleSystem.addPoints(bonus, null, context);
                        this.game.ui.showWaveBanner("CLEAR", `+${bonus.toLocaleString()}`, true);

                        const p = this.game.player;
                        const dx = Utils.clamp(p.x + Utils.rand(-40, 40), 60, Config.WORLD.WIDTH - 60);
                        const dy = Math.max(100, p.y - 44);
                        this.game.healthPackets.push(new HealthPacket(dx, dy));
                        if (this.currentWave % 2 === 0 || Math.random() < 0.6) {
                            this.game.healthPackets.push(new OverdrivePacket(dx + 28, dy));
                        }
                    }
                } else if (this.state === "intermission") {
                    this.intermissionTimer--;
                    if (this.intermissionTimer <= 0) this.startWave(this.currentWave + 1);
                }
            }
        }

        // ================== MAIN GAME ENGINE (Fixed 60Hz Timestep + DPR Scaling) ==================
        class Game {
            constructor() {
                this.container = document.getElementById("game-container");
                this.canvas = document.getElementById("game");
                this.ctx = this.canvas.getContext("2d");
                window.gameInstance = this;

                this.dpr = 1;
                this._handleResize();
                window.addEventListener("resize", () => this._handleResize());

                this.sound = new SoundSystem();
                this.input = new InputHandler(this.canvas);
                this.camera = new Camera();
                this.particles = new ParticleSystem();
                this.level = new Level();
                this.physics = new PhysicsSystem(this.level);
                this.renderer = new RenderSystem(this.ctx, this.camera);
                this.bulletManager = new BulletManager();
                this.backdrop = new CyberpunkBackdrop();
                this.ui = new UIManager();
                this.styleSystem = new StyleSystem();
                this.waveManager = new WaveManager(this);

                this.time = 0;
                this.freezeFrames = 0;
                this.hitstopFrames = 0;
                this.impactData = null;
                this.hurtFlash = 0;
                this.flashAlpha = 0;
                this.flashColor = "#ffffff";
                this.crosshairBloom = 0;
                this.hitmarkerTimer = 0;
                this.hitmarkerHeavy = false;
                this.isGameOver = false;

                this.stats = { kills: 0, shotsFired: 0 };

                // Fixed timestep accumulator (60 Hz logic independent of 120Hz/144Hz monitors)
                this.fixedStepMs = 1000 / 60;
                this.accumulator = 0;
                this.lastFrameTime = performance.now();

                this.reset();
                this.loop = this.loop.bind(this);
                requestAnimationFrame(this.loop);
            }

            _handleResize() {
                this.dpr = Math.min(window.devicePixelRatio || 1, 2);
                this.canvas.width = Config.VIEW.WIDTH * this.dpr;
                this.canvas.height = Config.VIEW.HEIGHT * this.dpr;

                // Keep exact 1:1 in extension popup mode; smoothly scale in full browser windows
                const isExtensionPopup = window.innerWidth === 800 && window.innerHeight === 450;
                if (this.container && !isExtensionPopup) {
                    const scale = Math.min(window.innerWidth / Config.VIEW.WIDTH, window.innerHeight / Config.VIEW.HEIGHT);
                    this.container.style.transform = `scale(${scale.toFixed(4)})`;
                } else if (this.container) {
                    this.container.style.transform = "";
                }
            }

            toggleAudio() {
                const state = this.sound.toggle();
                if (state && !this.sound.initialized) this.sound.init();
            }

            triggerHitmarker(heavy = false) {
                this.hitmarkerTimer = heavy ? 11 : 7;
                this.hitmarkerHeavy = heavy;
            }

            triggerImpact(frames, worldX, worldY, angle = -0.35, mode = "katana") {
                this.hitstopFrames = Math.max(this.hitstopFrames, frames);
                this.impactData = {
                    frame: frames,
                    maxFrame: frames,
                    screenX: Utils.clamp(worldX - this.camera.renderX, 60, Config.VIEW.WIDTH - 60),
                    screenY: Utils.clamp(worldY - this.camera.renderY, 60, Config.VIEW.HEIGHT - 60),
                    angle,
                    mode
                };
            }

            onEnemyKilled(enemy, context) {
                this.stats.kills++;
                let points = 120;
                let label = "";
                let heavy = false;

                switch (enemy.typeName) {
                    case "grunt": points = 120; break;
                    case "drone": points = 180; break;
                    case "juggernaut": points = 420; label = "SHATTERED"; heavy = true; context.camera.shake(12); break;
                    case "phantom": points = 360; label = "EXORCISED"; heavy = true; break;
                    case "skitterer": points = 160; label = "DEFUSED"; break;
                    case "boss": points = 5000; label = "ANNIHILATED"; heavy = true; context.camera.shake(26); break;
                }

                // FIXED: previously checked undefined player.isGrounded!
                if (!this.player.onGround) {
                    points += 60;
                    label = label ? `${label} AIR` : "AIR KILL";
                }
                if (this.player.overdriveTimer > 0) {
                    points = Math.round(points * 1.5);
                }

                const ex = enemy.x + enemy.width / 2;
                const ey = enemy.y + enemy.height / 2;
                this.styleSystem.addPoints(points, label || null, context, ex, ey - 8);
                this.triggerHitmarker(true);
                if (enemy.typeName !== "skitterer" && enemy.typeName !== "boss") {
                    this.sound.playKillCrunch(heavy);
                }
            }

            onPlayerDeath() {
                this.isGameOver = true;
                this.ui.showGameOver({
                    wave: this.waveManager.currentWave,
                    kills: this.stats.kills,
                    rank: this.styleSystem.maxRank.label,
                    rankColor: this.styleSystem.maxRank.color,
                    score: this.styleSystem.score
                });
            }

            reset() {
                this.isGameOver = false;
                this.stats.kills = 0;
                this.stats.shotsFired = 0;
                this.freezeFrames = 0;
                this.hitstopFrames = 0;
                this.impactData = null;
                this.hurtFlash = 0;
                this.flashAlpha = 0;
                this.crosshairBloom = 0;
                this.hitmarkerTimer = 0;

                this.player = new Player();
                this.enemies = [];
                this.bulletManager.bullets = [];
                this.healthPackets = [];
                this.particles.reset();
                this.input.clearAllBuffers();

                this.camera.snapTo(this.player, Config.VIEW.WIDTH, Config.VIEW.HEIGHT);
                this.styleSystem.reset();
                this.waveManager.reset();
                this.ui.init(this.player.wallJumpsMax);
                this.waveManager.startWave(1);
            }

            get context() {
                return {
                    input: this.input,
                    camera: this.camera,
                    particles: this.particles,
                    level: this.level,
                    physics: this.physics,
                    bulletManager: this.bulletManager,
                    game: this,
                    sound: this.sound
                };
            }

            updateStep() {
                this.time++;

                if (this.input.consumePress("r")) {
                    this.reset();
                    return;
                }
                if (this.input.consumePress("p")) {
                    this.toggleAudio();
                }

                // Smooth decay of visual juice timers
                if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - 0.022);
                if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - 0.04);
                if (this.crosshairBloom > 0) this.crosshairBloom = Math.max(0, this.crosshairBloom - 1.25);
                if (this.hitmarkerTimer > 0) this.hitmarkerTimer--;

                // Brief impact frame sequence — inputs stay BUFFERED and never swallowed!
                if (this.hitstopFrames > 0) {
                    this.hitstopFrames--;
                    if (this.impactData) this.impactData.frame = this.hitstopFrames;
                    this.camera.update(this.player, this.input.mouse, Config.VIEW.WIDTH, Config.VIEW.HEIGHT, true);
                    this.particles.update(this.context, true);
                    this.ui.update(this.player, this);
                    this.input.tickFrame(true);
                    if (this.hitstopFrames === 0) this.impactData = null;
                    return;
                }

                // Micro freeze-frames (e.g. regular katana slice): keep rendering smoothly
                if (this.freezeFrames > 0) {
                    this.freezeFrames--;
                    this.camera.update(this.player, this.input.mouse, Config.VIEW.WIDTH, Config.VIEW.HEIGHT, true);
                    this.input.tickFrame(true);
                    return;
                }

                // Debug wave skip (preserved)
                if (this.input.consumePress("n")) {
                    for (const e of this.enemies) e.takeDamage(99999);
                }

                this.camera.update(this.player, this.input.mouse, Config.VIEW.WIDTH, Config.VIEW.HEIGHT, false);
                this.backdrop.update(false);
                // FIXED: always pass context so ShellCasings & spark shards bounce off platforms!
                this.particles.update(this.context, false);

                if (!this.player.isDead) this.player.update(this.context);

                for (let i = this.enemies.length - 1; i >= 0; i--) {
                    const e = this.enemies[i];
                    e.update(this.context);
                    if (e.markedForDeletion) this.enemies.splice(i, 1);
                }

                for (let i = this.healthPackets.length - 1; i >= 0; i--) {
                    const hp = this.healthPackets[i];
                    hp.update(this.context);
                    if (hp.markedForDeletion) this.healthPackets.splice(i, 1);
                }

                this.bulletManager.update(this.context);
                this.physics.resolveEntitySeparation([this.player, ...this.enemies]);
                this.waveManager.update(this.context);
                this.styleSystem.update();
                this.ui.update(this.player, this);
                this.input.tickFrame(false);
            }

            draw() {
                const ctx = this.ctx;
                const w = Config.VIEW.WIDTH;
                const h = Config.VIEW.HEIGHT;
                const isHitstop = this.hitstopFrames > 0;
                const impactMode = this.impactData ? this.impactData.mode : "katana";
                const shrineActive = this.player && this.player.shrine && this.player.shrine.isActive;

                ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
                this.backdrop.draw(ctx, this.camera, w, h, isHitstop, impactMode, shrineActive, this.impactData);

                this.renderer.begin(w, h);
                this.renderer.drawLevel(this.level, isHitstop);
                if (!isHitstop) this.particles.drawDecals(ctx);
                this.player.shrine.draw(ctx, isHitstop);

                const pCenter = { x: this.player.x + this.player.width / 2, y: this.player.y + this.player.height / 2 };
                const aimWorld = this.input.mouse.hasMoved
                    ? { x: this.input.mouse.x + this.camera.renderX, y: this.input.mouse.y + this.camera.renderY }
                    : { x: pCenter.x + (this.player.facing === "right" ? 120 : -120), y: pCenter.y };

                if (!isHitstop) {
                    for (const hp of this.healthPackets) hp.draw(ctx);
                }
                for (const e of this.enemies) {
                    this.renderer.drawEntity(e, pCenter, this.level.platforms, isHitstop);
                }
                if (!this.player.isDead) {
                    this.renderer.drawEntity(this.player, aimWorld, this.level.platforms, isHitstop);
                }
                this.particles.draw(ctx, isHitstop);
                this.bulletManager.draw(this.renderer, isHitstop);
                this.renderer.end();

                this.backdrop.drawPostOverlay(
                    ctx, w, h, isHitstop, this.hurtFlash,
                    this.flashAlpha, this.flashColor,
                    this.player && this.player.overdriveTimer > 0,
                    this.impactData
                );

                if (!isHitstop) {
                    this.renderer.drawOffscreenIndicators(this.enemies, w, h);
                    this.renderer.drawCursor(this.input.mouse, this.player, this.crosshairBloom, this.hitmarkerTimer, this.hitmarkerHeavy);
                }
            }

            loop(now) {
                const elapsed = Math.min(50, Math.max(0, now - this.lastFrameTime));
                this.lastFrameTime = now;
                this.accumulator += elapsed;

                while (this.accumulator >= this.fixedStepMs) {
                    this.updateStep();
                    this.accumulator -= this.fixedStepMs;
                }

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
                    chrome.windows.create({
                        url: chrome.runtime.getURL("the_game.html?popout=true"),
                        type: "popup",
                        width: 820,
                        height: 490
                    });
                    window.close();
                } else {
                    window.open("the_game.html?popout=true", "NeonSquareWindow", "width=820,height=490,menubar=no,toolbar=no,location=no,status=no");
                }
            });
        }
    }
});
