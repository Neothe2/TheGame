import { Utils } from "../../core/Utils.js";
import { Bullet } from "../../entities/Bullet.js";
import { Player } from "../../entities/Player.js";
import { Weapon } from "./Weapon.js";

export class Shotgun extends Weapon {
    constructor() { super("Chrono Shot", "shot", 38, false); this.recoil = 0; this.isCharging = false; this.charge = 0; this.minStartChrono = 40; this.awaitingLowChronoRelease = false; }
    update(ctxObj, owner, ts = 1.0) { super.update(ctxObj, owner, ts); if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - 0.9 * Math.max(0.5, ts)); }
    cancelCharge() { this.isCharging = false; this.charge = 0; this.awaitingLowChronoRelease = false; }
    handleCharge(ctxObj, owner) {
        const input = ctxObj.input;
        const canEnterChrono = owner.chronoEnergy >= this.minStartChrono;
        const wantHold = input.mouse.down && this.canAttack() && (this.isCharging ? owner.chronoEnergy > 0 : canEnterChrono);
        if (wantHold) {
            this.awaitingLowChronoRelease = false;
            if (!this.isCharging) { this.isCharging = true; this.charge = 0; ctxObj.game.sound.playChronoEnter(); }
            this.charge = Math.min(1, this.charge + 0.042);
            owner.chronoEnergy = Math.max(0, owner.chronoEnergy - 1.15);
            if (owner.chronoEnergy <= 0) this._releaseBlast(ctxObj, owner);
        } else if (this.isCharging) {
            this._releaseBlast(ctxObj, owner);
        } else if (this.canAttack()) {
            if (input.isMousePressed() && !canEnterChrono) {
                input.consumeMousePress();
                this.awaitingLowChronoRelease = true;
            }
            if (this.awaitingLowChronoRelease && (!input.mouse.down || input.consumeMouseRelease())) {
                this.awaitingLowChronoRelease = false;
                this.charge = 0;
                this._releaseBlast(ctxObj, owner);
            }
        }
    }
    _releaseBlast(ctxObj, owner) {
        const ch = this.charge; this.isCharging = false; this.charge = 0; this.awaitingLowChronoRelease = false;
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
