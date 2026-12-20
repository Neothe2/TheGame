import { Config } from "../../core/Config.js";
import { Utils } from "../../core/Utils.js";
import { Bullet } from "../Bullet.js";
import { HealthPacket, OverdrivePacket } from "../Pickups.js";
import { BaseEnemy } from "./BaseEnemy.js";
import { DroneEnemy } from "./DroneEnemy.js";
import { SkittererEnemy } from "./SkittererEnemy.js";

export class BossNemesis extends BaseEnemy {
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
        this.facing = px < cx ? "left" : "right"; this.moveDir = px < cx ? -1 : 1; this._handleObstacles(ctxObj, p);
        if (this.isStomping && this.onGround && !this.wasOnGround) {
            this.isStomping = false; this.scaleX = 1.35; this.scaleY = 0.72;
            ctxObj.camera.shake(16); ctxObj.particles.emitShockwave(cx, this.y + 48, 150, "#ff2d55", 0.065);
            ctxObj.particles.emitDust(cx, this.y + 48, 14); ctxObj.game.sound.playExplosion(1.1);
            for (const sd of [-1, 1]) { const b = new Bullet(cx + sd * 20, this.y + 36, sd * 9.5, 0, false, false); b.damage = 20; b.radius = 8.5; b.color = "#ff2d55"; ctxObj.bulletManager.add(b); }
        }
        const prev = Math.floor(this.phaseTimer); this.phaseTimer += ts; const cur = Math.floor(this.phaseTimer); if (cur === prev) return;
        const enraged = this.health < this.maxHealth * 0.5, cyc = enraged ? 230 : 300, step = Math.floor((cur % cyc) / (cyc / 4));
        if (step === 0 && cur % (enraged ? 7 : 10) === 0) {
            const a = Utils.getAngle(cx, cy, px, py) + Utils.rand(-0.14, 0.14);
            const b = new Bullet(cx, cy, Math.cos(a) * 8.6, Math.sin(a) * 8.6, false, false); b.damage = 12; b.radius = 6.2; b.color = "#ff2d55"; ctxObj.bulletManager.add(b); ctxObj.game.sound.playGruntShot();
        } else if (step === 1 && cur % (enraged ? 54 : 78) === 0) {
            for (const off of [-20, 0, 20]) { const m = new Bullet(cx + off, cy - 22, (off / 20) * 3.2, -6.5, false, false); m.isMissile = true; m.target = p; m.damage = 22; m.radius = 7; m.color = "#ff9c2a"; ctxObj.bulletManager.add(m); }
            ctxObj.game.sound.playLaser(); ctxObj.camera.shake(4.5);
        } else if (step === 2) {
            this.laserAngle += enraged ? 0.065 : 0.048;
            if (cur % 13 === 0) { const arms = enraged ? 4 : 2; for (let i = 0; i < arms; i++) { const ca = this.laserAngle + (Math.PI * 2 / arms) * i; const b = new Bullet(cx, cy, Math.cos(ca) * 7.2, Math.sin(ca) * 7.2, false, false); b.damage = 14; b.radius = 5.8; b.color = "#ff4e78"; ctxObj.bulletManager.add(b); } }
        } else if (step === 3 && this.onGround && cur % 68 === 0) { this.dy = -13; this.dx = Utils.clamp((px - cx) * 0.025, -8, 8); this.isStomping = true; this.scaleX = 0.78; this.scaleY = 1.28; ctxObj.game.sound.playBossRoar(); }
    }
    die(ctxObj, hitInfo = null) {
        if (this.isDead) return; super.die(ctxObj, hitInfo);
        if (ctxObj) {
            const cx = this.x + 24, cy = this.y + 24;
            ctxObj.camera.shake(26); ctxObj.camera.punchZoom(0.085); ctxObj.game.triggerImpact(18, cx, cy, 0.35, "boss");
            ctxObj.game.sound.playBossRoar(); ctxObj.game.sound.playExplosion(1.6);
            ctxObj.particles.emitShockwave(cx, cy, 240, "#ff2d55", 0.045); ctxObj.particles.emitShards(cx, cy, "#ff2d55", 24, 0, -4);
            ctxObj.game.healthPackets.push(new HealthPacket(cx - 20, cy - 10), new HealthPacket(cx + 20, cy - 10), new OverdrivePacket(cx, cy - 22));
        }
    }
    drawCustom(ctx, rs, tp, isHitstop) {
        const cx = this.x + 24, cy = this.y + 48, enraged = this.health < this.maxHealth * 0.5;
        ctx.save(); ctx.translate(cx, cy); ctx.scale(this.scaleX, this.scaleY); ctx.translate(0, -24);
        if (this.shield > 0 && !isHitstop) { ctx.fillStyle = "rgba(72,232,245,0.12)"; ctx.strokeStyle = "#48e8f5"; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
        ctx.save(); ctx.rotate(Date.now() * (enraged ? 0.004 : 0.002)); ctx.strokeStyle = isHitstop ? "#fff" : (enraged ? "rgba(255,45,85,0.72)" : "rgba(255,140,36,0.45)"); ctx.lineWidth = 2.2;
        for (let i = 0; i < 4; i++) { const a = (Math.PI / 2) * i; ctx.beginPath(); ctx.arc(0, 0, 36, a, a + 0.9); ctx.stroke(); } ctx.restore();
        ctx.fillStyle = isHitstop ? "#000" : (enraged ? "#ff2d55" : "#ff8c24"); ctx.fillRect(-30, -28, 12, 18); ctx.fillRect(18, -28, 12, 18);
        ctx.fillStyle = isHitstop ? "#000" : (this.hitFlashTimer > 0 ? "#fff" : "#150b12"); ctx.strokeStyle = isHitstop ? "#fff" : (enraged ? "#ff2d55" : "#ff6b3d"); ctx.lineWidth = 2;
        ctx.fillRect(-24, -24, 48, 48); ctx.strokeRect(-24, -24, 48, 48);
        ctx.strokeStyle = isHitstop ? "#fff" : "#f0f4fa"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-16, -24); ctx.lineTo(-24, -38); ctx.moveTo(16, -24); ctx.lineTo(24, -38); ctx.stroke();
        const ea = Math.atan2((tp ? tp.y : cy - 24) - (cy - 24), (tp ? tp.x : cx) - cx);
        ctx.fillStyle = enraged ? "#ff2d55" : "#ffe64d"; ctx.beginPath(); ctx.arc(Math.cos(ea) * 4, Math.sin(ea) * 4, enraged ? 10 : 8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(Math.cos(ea) * 5, Math.sin(ea) * 5, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
}
