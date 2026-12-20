import { Config } from "../../core/Config.js";
import { Utils } from "../../core/Utils.js";
import { Bullet } from "../Bullet.js";
import { BaseEnemy } from "./BaseEnemy.js";

export class DroneEnemy extends BaseEnemy {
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
