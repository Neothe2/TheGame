import { Config } from "../../core/Config.js";
import { Utils } from "../../core/Utils.js";
import { Player } from "../../entities/Player.js";
import { Weapon } from "./Weapon.js";

// 3. BIG RAILCANNON — Tap to wind up + slow time + fire diagonal-wide (34px) lingering beam + 5s CD AFTER shot!
export class Railgun extends Weapon {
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
                if (e.typeName === "skitterer") {
                    e.chargeFromRail(this.beamAng, ctxObj);
                    ctxObj.game.triggerHitmarker(true);
                    continue;
                }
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
