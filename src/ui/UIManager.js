import { Utils } from "../core/Utils.js";
import { Uzi } from "../combat/weapons/Uzi.js";
import { Railgun } from "../combat/weapons/Railgun.js";

// ================== UI MANAGER ==================
export class UIManager {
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
