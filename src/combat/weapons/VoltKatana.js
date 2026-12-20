import { Utils } from "../../core/Utils.js";
import { Weapon } from "./Weapon.js";

// ================== VOLT KATANA (Now G Ultimate — 10 full seconds!) ==================
export class VoltKatana extends Weapon {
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
