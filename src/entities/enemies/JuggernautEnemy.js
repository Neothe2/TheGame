import { Config } from "../../core/Config.js";
import { Utils } from "../../core/Utils.js";
import { Bullet } from "../Bullet.js";
import { BaseEnemy } from "./BaseEnemy.js";

export class JuggernautEnemy extends BaseEnemy {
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
