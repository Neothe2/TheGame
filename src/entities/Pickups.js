import { Utils } from "../core/Utils.js";
import { Entity } from "./Entity.js";

// ================== PICKUPS ==================
export class HealthPacket extends Entity {
    constructor(x, y) { super(x, y, 14, 14, "#4ef595"); this.dx = Utils.rand(-2.4, 2.4); this.dy = Utils.rand(-5, -7.8); this.bounceCount = 0; this.pulse = Math.random() * 6; }
    update(ctxObj, ts) {
        this.pulse += 0.12 * ts; ctxObj.physics.applyGravity(this, false, ts); ctxObj.physics.applyFriction(this, ts);
        const wg = this.onGround; ctxObj.physics.resolveCollisions(this, ts);
        if (this.onGround && !wg && this.bounceCount < 2) { this.dy = -3.2 / (this.bounceCount + 1); this.bounceCount++; }
        const p = ctxObj.game.player;
        if (!p.isDead) {
            const d = Utils.dist(this.x + 7, this.y + 7, p.x + 12, p.y + 12);
            if (d < 210) { const a = Utils.getAngle(this.x + 7, this.y + 7, p.x + 12, p.y + 12), pull = (7 * (1 - d / 210) + 1.8) * ts; this.dx += Math.cos(a) * pull * 0.45; this.dy += Math.sin(a) * pull * 0.45; }
            if (Utils.checkAABB(this, p)) { this.markedForDeletion = true; p.heal(28, ctxObj); ctxObj.game.sound.playPickup(false); ctxObj.particles.emitShockwave(this.x + 7, this.y + 7, 32, "#4ef595", 0.12); ctxObj.particles.emitFloatText(this.x + 7, this.y - 6, "+28 HP", "#4ef595", 10); }
        }
    }
    draw(ctx) {
        ctx.save(); ctx.translate(this.x + 7, this.y + 7 + Math.sin(this.pulse) * 2.5);
        ctx.fillStyle = "rgba(78,245,149,0.22)"; ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#111b19"; ctx.strokeStyle = "#4ef595"; ctx.lineWidth = 1.6; ctx.fillRect(-7, -7, 14, 14); ctx.strokeRect(-7, -7, 14, 14);
        ctx.fillStyle = "#4ef595"; ctx.fillRect(-1.5, -4.5, 3, 9); ctx.fillRect(-4.5, -1.5, 9, 3); ctx.restore();
    }
}
export class OverdrivePacket extends Entity {
    constructor(x, y) { super(x, y, 14, 14, "#ffe64d"); this.dx = Utils.rand(-2.4, 2.4); this.dy = Utils.rand(-5, -8); this.bounceCount = 0; this.pulse = Math.random() * 6; }
    update(ctxObj, ts) {
        this.pulse += 0.13 * ts; ctxObj.physics.applyGravity(this, false, ts); ctxObj.physics.applyFriction(this, ts);
        const wg = this.onGround; ctxObj.physics.resolveCollisions(this, ts);
        if (this.onGround && !wg && this.bounceCount < 2) { this.dy = -3.4 / (this.bounceCount + 1); this.bounceCount++; }
        const p = ctxObj.game.player;
        if (!p.isDead) {
            const d = Utils.dist(this.x + 7, this.y + 7, p.x + 12, p.y + 12);
            if (d < 210) { const a = Utils.getAngle(this.x + 7, this.y + 7, p.x + 12, p.y + 12), pull = (7 * (1 - d / 210) + 1.8) * ts; this.dx += Math.cos(a) * pull * 0.45; this.dy += Math.sin(a) * pull * 0.45; }
            if (Utils.checkAABB(this, p)) { this.markedForDeletion = true; p.overdriveTimer = 360; p.chronoEnergy = p.chronoMax; ctxObj.game.sound.playPickup(true); ctxObj.game.styleSystem.addPoints(300, "OVERDRIVE", ctxObj, this.x + 7, this.y - 10); ctxObj.particles.emitShockwave(this.x + 7, this.y + 7, 88, "#ffe64d", 0.08); ctxObj.game.flashAlpha = 0.2; ctxObj.game.flashColor = "#ffe64d"; ctxObj.camera.shake(6); ctxObj.camera.punchZoom(0.035); }
        }
    }
    draw(ctx) {
        ctx.save(); ctx.translate(this.x + 7, this.y + 7 + Math.sin(this.pulse) * 3);
        ctx.fillStyle = "rgba(255,230,77,0.2)"; ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill();
        ctx.rotate(this.pulse * 0.8); ctx.fillStyle = "#ffe64d"; ctx.fillRect(-6, -6, 12, 12); ctx.fillStyle = "#fff"; ctx.fillRect(-2.5, -2.5, 5, 5); ctx.restore();
    }
}
