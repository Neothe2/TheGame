import { Utils } from "../core/Utils.js";

// ================== PROCEDURAL FOLEY & CINEMATIC AUDIO ENGINE ==================
// Uses waveshaper analog saturation, pink/brown noise, FM metallic clangs,
// wet-concrete diffused stereo IR reverb, and ZERO arcade MIDI beeps!
export class SoundSystem {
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
