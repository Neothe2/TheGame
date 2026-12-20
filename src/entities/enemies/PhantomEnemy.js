import { Config } from "../../core/Config.js";
import { Utils } from "../../core/Utils.js";
import { Bullet } from "../Bullet.js";
import { BaseEnemy } from "./BaseEnemy.js";

export class PhantomEnemy extends BaseEnemy {
    constructor(x, y) {
        super(x, y, 20, 20, Config.COLORS.PHANTOM, 66, "phantom");
        this.teleportCooldown = 580 + Math.random() * 180; this.damageWarpCooldown = 0;
        this.speedMult = 0.38; this.safeDistance = 320; this.sniperAimTimer = 0; this.sniperAimMax = 72;
        this.lockFrames = 22; this.targetLockAngle = 0; this.laserEnd = { x, y };
    }
    takeDamage(amount, hitInfo = null) {
        const blocked = super.takeDamage(amount, hitInfo);
        if (hitInfo && (hitInfo.isRail || hitInfo.weapon === "fist")) this.sniperAimTimer = 0;
        if (!this.isDead && this.damageWarpCooldown <= 0 && (this.health < this.maxHealth * 0.4 || Math.random() < 0.14)) {
            this.damageWarpCooldown = 310; this._teleport(window.gameInstance ? window.gameInstance.context : null);
        }
        return blocked;
    }
    _teleport(ctxObj) {
        if (!ctxObj) return;
        const p = ctxObj.game.player, px = p.x + 12, py = p.y + 12;
        const perches = [{ x: 320, y: 740 }, { x: 480, y: 740 }, { x: 850, y: 640 }, { x: 1020, y: 640 }, { x: 450, y: 940 }, { x: 760, y: 840 }, { x: 1060, y: 940 }, { x: 690, y: 340 }, { x: 1120, y: 340 }, { x: 260, y: 540 }];
        perches.sort((a, b) => Math.abs(Utils.dist(a.x, a.y, px, py) - 340) - Math.abs(Utils.dist(b.x, b.y, px, py) - 340));
        const pick = perches[Math.floor(Math.random() * 3)];
        ctxObj.particles.emitSlash(this.x + 10, this.y + 10, "#e580ff", 65, Math.PI / 2);
        this.x = pick.x + Utils.rand(-12, 12); this.y = pick.y - 20; this.dx = 0; this.dy = 0;
        ctxObj.particles.emitSlash(this.x + 10, this.y + 10, "#e580ff", 65, Math.PI / 2);
        this.teleportCooldown = 580 + Math.random() * 180; this.sniperAimTimer = 0; this.shootTimer = 36;
        ctxObj.game.sound.playLaser();
    }
    _think(ctxObj, ts) {
        const p = ctxObj.game.player; if (p.isDead) return;
        const cx = this.x + 10, cy = this.y + 10, px = p.x + 12, py = p.y + 12, d = Utils.dist(cx, cy, px, py);
        if (this.damageWarpCooldown > 0) this.damageWarpCooldown -= ts;
        if ((this.teleportCooldown -= ts) <= 0) { this._teleport(ctxObj); return; }
        if (this.sniperAimTimer <= 0) {
            if (d > this.safeDistance + 50) { this.moveDir = px < cx ? -1 : 1; this._handleObstacles(ctxObj, p); }
            else if (d < this.safeDistance - 60) { this.moveDir = px < cx ? 0.7 : -0.7; this._handleObstacles(ctxObj, p); }
            else this.moveDir = 0;
        } else this.moveDir = 0;
        if (this.sniperAimTimer > 0) {
            const prev = this.sniperAimTimer; this.sniperAimTimer -= ts;
            if (this.sniperAimTimer > this.lockFrames) this.targetLockAngle = Utils.getAngle(cx, cy, px, py);
            const ex = cx + Math.cos(this.targetLockAngle) * 900, ey = cy + Math.sin(this.targetLockAngle) * 900;
            const wh = Utils.raycastPlatforms(cx, cy, ex, ey, ctxObj.level.platforms);
            this.laserEnd = wh ? { x: wh.x, y: wh.y } : { x: ex, y: ey };
            if (prev > this.lockFrames && this.sniperAimTimer <= this.lockFrames) ctxObj.game.sound.playSniperCharge();
            if (this.sniperAimTimer <= 0) {
                const beam = new Bullet(cx, cy, Math.cos(this.targetLockAngle) * 19, Math.sin(this.targetLockAngle) * 19, false, false);
                beam.isSniper = true; beam.damage = 28; beam.radius = 6; beam.color = "#ff3be8"; ctxObj.bulletManager.add(beam);
                ctxObj.particles.emitBeam(cx, cy, this.laserEnd.x, this.laserEnd.y, "#e048ff", 5.5, 0.055);
                ctxObj.camera.shake(7); ctxObj.game.sound.playSniper(); this.shootTimer = 85;
            }
        } else if (this.shootTimer <= 0 && d < 680 && this._hasLoS(p, ctxObj.level.platforms)) { this.sniperAimTimer = this.sniperAimMax; this.targetLockAngle = Utils.getAngle(cx, cy, px, py); }
    }
    drawCustom(ctx, rs, tp, isHitstop) {
        const cx = this.x + 10, cy = this.y + 10;
        if (this.sniperAimTimer > 0 && !isHitstop) {
            const locked = this.sniperAimTimer <= this.lockFrames;
            ctx.save(); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(this.laserEnd.x, this.laserEnd.y);
            ctx.strokeStyle = locked ? (Math.floor(this.sniperAimTimer) % 4 < 2 ? "#fff" : "#ff45ea") : "rgba(196,90,255,0.58)";
            ctx.lineWidth = locked ? 2.5 : 1.1; if (!locked) ctx.setLineDash([7, 6]); ctx.stroke(); ctx.restore();
        }
        ctx.save(); ctx.translate(cx, cy);
        ctx.fillStyle = isHitstop ? "#000" : (this.hitFlashTimer > 0 ? "#fff" : "#1a0826"); ctx.strokeStyle = isHitstop ? "#fff" : "#c45aff"; ctx.lineWidth = 1.6;
        ctx.fillRect(-10, -10, 20, 20); ctx.strokeRect(-10, -10, 20, 20);
        ctx.fillStyle = this.sniperAimTimer > 0 && this.sniperAimTimer <= this.lockFrames ? "#fff" : "#ff45ea";
        ctx.fillRect(-6, -1.2, 12, 2.4); ctx.fillRect(-1.2, -6, 2.4, 12); ctx.restore();
        if (this.showHealthBar && !isHitstop) rs._drawHealthBar(this);
    }
}
