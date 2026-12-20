import { Config } from "../../core/Config.js";
import { Utils } from "../../core/Utils.js";
import { BaseEnemy } from "./BaseEnemy.js";

export class SkittererEnemy extends BaseEnemy {
    constructor(x, y) {
        super(x, y, 16, 16, Config.COLORS.SKITTERER, 38, "skitterer");
        this.speedMult = 1.04; this.countdownTimer = 0; this.countdownMax = 54;
        this.isCountingDown = false; this.legPhase = Math.random() * 6; this.isPunted = false;
        this.chargeState = "normal"; // "normal" | "punt" | "fist" | "rail"
    }
    punt(vx, vy, ctxObj, tag = "shot") {
        if (this.isDead || this.chargeState === "rail") return;
        this.isPunted = true;
        if (this.chargeState !== "fist") this.chargeState = "punt";
        this.isCountingDown = true; this.countdownTimer = Math.max(this.countdownTimer, 40);
        this.dx = vx; this.dy = vy;
        ctxObj.game.sound.playPunt();
        ctxObj.particles.emitShockwave(this.x + 8, this.y + 8, 38, this.chargeState === "fist" ? "#ffe64d" : "#ffad29", 0.14);
        ctxObj.game.styleSystem.addPoints(180, "PUNT!", ctxObj, this.x + 8, this.y - 10, tag);
    }
    chargeFromFist(vx, vy, ctxObj, isDirect = true) {
        if (this.isDead || this.chargeState === "rail") return;
        this.isPunted = true; this.chargeState = "fist";
        this.isCountingDown = true;
        this.countdownMax = Math.max(this.countdownMax, 46);
        this.countdownTimer = Math.max(this.countdownTimer, 44);
        this.dx = vx; this.dy = vy;
        ctxObj.game.sound.playPunt();
        ctxObj.particles.emitShockwave(this.x + 8, this.y + 8, 52, "#ffe64d", 0.11);
        ctxObj.particles.emitDirectionalSparks(this.x + 8, this.y + 8, Math.atan2(vy, vx), "#ffe64d", isDirect ? 12 : 6, 0.7, 9);
        ctxObj.game.styleSystem.addPoints(isDirect ? 240 : 190, "CHARGED!", ctxObj, this.x + 8, this.y - 10, "fist");
    }
    chargeFromRail(ang, ctxObj) {
        if (this.isDead || this.chargeState === "rail") return;
        this.isPunted = true; this.chargeState = "rail";
        this.isCountingDown = true;
        this.countdownMax = 14; this.countdownTimer = 14;
        this.dx = Math.cos(ang) * 20; this.dy = Math.sin(ang) * 14 - 2;
        ctxObj.particles.emitShockwave(this.x + 8, this.y + 8, 72, "#72f5ff", 0.1);
        ctxObj.particles.emitDirectionalSparks(this.x + 8, this.y + 8, ang, "#72f5ff", 16, 0.85, 11);
        ctxObj.game.styleSystem.addPoints(320, "OVERCHARGED!", ctxObj, this.x + 8, this.y - 12, "rail");
    }
    _getBlastConfig() {
        switch (this.chargeState) {
            case "rail": return { r: 285, pDmg: 0, eDmg: 360, kb: 1.8, col: "#48e8f5", flash: "#72f5ff", shake: 30, zoom: 0.08, tag: "rail", label: "RAIL NUKE!", pts: 420, impact: "rail" };
            case "fist": return { r: 215, pDmg: 16, eDmg: 175, kb: 1.45, col: "#ffe64d", flash: "#ffe64d", shake: 24, zoom: 0.055, tag: "fist", label: "SOLAR BOOM!", pts: 280, impact: "fist" };
            case "punt": return { r: 180, pDmg: 0, eDmg: 80, kb: 1.0, col: "#ffad29", flash: "#ffad29", shake: 20, zoom: 0.04, tag: "punt", label: "STRIKE!", pts: 180, impact: "parry" };
            default:     return { r: 155, pDmg: 60, eDmg: 35, kb: 0.65, col: "#ff6f22", flash: "#ff6f22", shake: 18, zoom: 0.03, tag: null, label: "CHAIN", pts: 90, impact: null };
        }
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
        if (this.chargeState === "normal" && isPuntKill) this.chargeState = "punt";
        const cfg = this._getBlastConfig();
        const cx = this.x + 8, cy = this.y + 8, blastR = cfg.r;
        const powered = this.chargeState !== "normal";
        ctxObj.camera.shake(cfg.shake); ctxObj.camera.punchZoom(cfg.zoom);
        ctxObj.game.flashAlpha = this.chargeState === "rail" ? 0.34 : 0.25; ctxObj.game.flashColor = cfg.flash;
        ctxObj.particles.emitExplosion(cx, cy, cfg.col, this.chargeState === "rail" ? 42 : 30, this.chargeState === "rail" ? 1.85 : 1.5);
        ctxObj.particles.emitShards(cx, cy, cfg.col, this.chargeState === "rail" ? 16 : 10, 0, -4);
        ctxObj.particles.emitSmoke(cx, cy, "#383d4a", 7, 3);
        ctxObj.particles.emitShockwave(cx, cy, blastR, cfg.flash, this.chargeState === "rail" ? 0.055 : 0.07);
        ctxObj.particles.emitDecal(cx, cy, this.chargeState === "rail" ? 28 : 20, "#050508");
        ctxObj.game.sound.playExplosion(this.chargeState === "rail" ? 1.7 : (powered ? 1.45 : 1.25));
        const p = ctxObj.game.player;
        if (!p.isDead && cfg.pDmg > 0 && Utils.dist(cx, cy, p.x + 12, p.y + 12) < blastR) {
            p.takeDamage(cfg.pDmg);
            const a = Math.atan2(p.y + 12 - cy, p.x + 12 - cx);
            const pKb = this.chargeState === "fist" ? 0.7 : 1.0;
            p.dx += Math.cos(a) * 14 * pKb; p.dy += (Math.sin(a) * 11 - 4) * pKb;
        }
        let hits = 0;
        for (const o of ctxObj.game.enemies) {
            if (o === this || o.isDead) continue;
            const ox = o.x + o.width / 2, oy = o.y + o.height / 2, dist = Utils.dist(cx, cy, ox, oy);
            if (dist < blastR) {
                hits++;
                const a = Math.atan2(oy - cy, ox - cx);
                const mass = o.typeName === "boss" ? 0.25 : (o.typeName === "juggernaut" ? 0.6 : 1.0);
                o.dx += Math.cos(a) * 14 * cfg.kb * mass;
                o.dy += (Math.sin(a) * 9 - 4) * cfg.kb * mass;
                o.takeDamage(cfg.eDmg, { x: cx, y: cy, angle: a, isOverload: true, isElectric: this.chargeState === "rail", isRail: this.chargeState === "rail", weapon: cfg.tag });
                ctxObj.game.styleSystem.addPoints(cfg.pts, cfg.label, ctxObj, ox, o.y - 8, cfg.tag || "punt");
            }
        }
        if (powered && hits > 0) {
            ctxObj.game.triggerImpact(this.chargeState === "rail" ? 12 : 9, cx, cy, -0.35, cfg.impact || "parry");
            ctxObj.game.player.heal(Math.min(28, hits * 10), ctxObj);
        }
        this._handleDrops(ctxObj); ctxObj.game.onEnemyKilled(this, ctxObj, cfg.tag);
    }
    die(ctxObj, hitInfo = null) {
        if (this.isDead || !ctxObj) return;
        if (hitInfo && hitInfo.isRail) this.chargeState = "rail";
        this._explode(ctxObj, this.isPunted);
    }
    drawCustom(ctx, rs, tp, isHitstop) {
        const cx = this.x + 8, cy = this.y + 8;
        const isRail = this.chargeState === "rail", isFist = this.chargeState === "fist", isPunt = this.chargeState === "punt";
        const cfg = this._getBlastConfig();
        if (this.isCountingDown && !isHitstop) {
            const pct = Utils.clamp(1 - this.countdownTimer / Math.max(1, this.countdownMax), 0, 1), r = cfg.r;
            const fillRgba = isRail ? `rgba(72,232,245,${0.09 + pct * 0.22})` : (isFist ? `rgba(255,230,77,${0.07 + pct * 0.18})` : `rgba(255,65,25,${0.05 + pct * 0.14})`);
            ctx.save(); ctx.fillStyle = fillRgba; ctx.beginPath(); ctx.arc(cx, cy, r * pct, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = isRail ? "#72f5ff" : (isFist ? "#ffe64d" : (isPunt ? "#ffad29" : "rgba(255,95,30,0.45)"));
            ctx.lineWidth = isRail ? 2.4 : 1.6;
            ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
        }
        ctx.save(); ctx.translate(cx, cy);
        if ((isRail || isFist) && !isHitstop) {
            ctx.fillStyle = isRail ? "rgba(72,232,245,0.38)" : "rgba(255,230,77,0.35)";
            ctx.beginPath(); ctx.arc(0, 0, isRail ? 20 : 16, 0, Math.PI * 2); ctx.fill();
        }
        const legCol = isHitstop ? "#fff" : (isRail ? "#48e8f5" : (isFist ? "#ffe64d" : "#ff8c24"));
        ctx.strokeStyle = legCol; ctx.lineWidth = 2;
        for (let s = -1; s <= 1; s += 2) for (let k = 0; k < 2; k++) { const off = Math.sin(this.legPhase + k * Math.PI + s) * 3; ctx.beginPath(); ctx.moveTo(s * 6, -2 + k * 5); ctx.lineTo(s * 12, 5 + off); ctx.stroke(); }
        const flash = this.isPunted || (this.isCountingDown && Math.floor(this.countdownTimer) % 6 < 3);
        const bodyFill = isHitstop ? "#000" : (isRail ? (Math.floor(this.countdownTimer) % 3 === 0 ? "#fff" : "#18a8ff") : (isFist ? (Math.floor(this.countdownTimer) % 4 === 0 ? "#fff" : "#ffda24") : (flash ? "#fff" : (this.hitFlashTimer > 0 ? "#fff" : "#22140d"))));
        const rimCol = isHitstop ? "#fff" : (isRail ? "#9cfbff" : (isFist ? "#fff49e" : "#ffad29"));
        const coreCol = isRail ? "#ffffff" : (isFist ? "#fff" : (flash ? "#ff2d55" : "#ffad29"));
        ctx.fillStyle = bodyFill; ctx.strokeStyle = rimCol; ctx.lineWidth = (isRail || isFist) ? 2.2 : 1.6;
        ctx.fillRect(-8, -8, 16, 16); ctx.strokeRect(-8, -8, 16, 16);
        ctx.fillStyle = coreCol; ctx.beginPath(); ctx.arc(0, 0, (isRail || isFist) ? 4.4 : 3.6, 0, Math.PI * 2); ctx.fill();
        ctx.restore(); if (this.showHealthBar && !isHitstop) rs._drawHealthBar(this);
    }
}
