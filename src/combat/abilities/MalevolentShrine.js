import { Utils } from "../../core/Utils.js";

// ================== MALEVOLENT SHRINE (Now H Ultimate!) ==================
export class MalevolentShrine {
    constructor(owner) {
        this.owner = owner; this.isActive = false; this.timer = 0; this.duration = 280;
        this.maxRadius = 350; this.currentRadius = 0; this.cooldown = 0; this.maxCooldown = 860;
        this.origin = { x: 0, y: 0 }; this.groundY = 0; this.rot = 0;
    }
    activate(ctxObj) {
        if (this.cooldown > 0 || this.isActive) return;
        this.isActive = true; this.timer = this.duration; this.cooldown = this.maxCooldown; this.currentRadius = 18;
        const ox = this.owner.x + 12, oy = this.owner.y + 24;
        this.origin = { x: ox, y: oy - 12 };
        const ground = ctxObj ? Utils.findGroundBelow(ox, oy - 6, 360, ctxObj.level.platforms) : null;
        this.groundY = ground !== null ? ground : oy;
        if (ctxObj) {
            ctxObj.game.sound.playShrineCast();
            ctxObj.game.triggerImpact(10, ox, oy - 20, -Math.PI / 4, "shrine");
            ctxObj.camera.shake(16); ctxObj.camera.punchZoom(0.06);
            ctxObj.particles.emitShockwave(this.origin.x, this.origin.y, this.maxRadius, "#ff2d55", 0.045);
        }
    }
    update(ctxObj, ts) {
        const rankBonus = 1 + ctxObj.game.styleSystem.rankIndex * 0.25;
        if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - rankBonus);
        if (!this.isActive) return;
        this.timer -= Math.max(0.5, ts); this.rot += 0.012 * ts;
        this.currentRadius = (this.duration - this.timer < 18) ? Utils.lerp(this.currentRadius, this.maxRadius, 0.24) : this.maxRadius;
        if (this.timer <= 0) { this.isActive = false; return; }
        if (Math.floor(this.timer) % 4 === 0) {
            const a = Math.random() * Math.PI * 2, rr = Math.random() * this.currentRadius * 0.85;
            ctxObj.particles.emitSlash(this.origin.x + Math.cos(a) * rr, this.origin.y + Math.sin(a) * rr, Math.random() > 0.35 ? "#fff" : "#ff2d55", Utils.rand(35, 88));
            for (const e of ctxObj.game.enemies) {
                if (e.isDead || e.spawnDelay > 0) continue;
                const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
                if (Utils.dist(this.origin.x, this.origin.y, ex, ey) < this.currentRadius) {
                    e.takeDamage(3.4, { x: this.origin.x, y: this.origin.y, isSpin: true, weapon: "shrine" });
                    ctxObj.particles.emitSlash(ex + Utils.rand(-14, 14), ey + Utils.rand(-14, 14), "#fff", Utils.rand(38, 76));
                    ctxObj.game.sound.playShrineSlash();
                }
            }
        }
    }
    draw(ctx, isHitstop = false) {
        if (!this.isActive) return;
        const fade = this.timer < 30 ? this.timer / 30 : 1.0, cx = this.origin.x, cy = this.origin.y, by = this.groundY;
        ctx.save(); ctx.globalAlpha = fade;
        if (!isHitstop) {
            const g = ctx.createRadialGradient(cx, cy, 12, cx, cy, this.currentRadius);
            g.addColorStop(0, "rgba(255,25,60,0.24)"); g.addColorStop(0.65, "rgba(120,10,30,0.14)"); g.addColorStop(1, "rgba(255,45,85,0)");
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, this.currentRadius, 0, Math.PI * 2); ctx.fill();
        }
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(this.rot);
        ctx.strokeStyle = isHitstop ? "#fff" : "rgba(255,45,85,0.65)"; ctx.lineWidth = 1.6; ctx.setLineDash([18, 12]);
        ctx.beginPath(); ctx.arc(0, 0, this.currentRadius, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
        ctx.save(); ctx.translate(cx, by);
        ctx.fillStyle = "#0b070c"; ctx.fillRect(-92, -16, 184, 16); ctx.fillStyle = "#190c14"; ctx.fillRect(-74, -26, 148, 10);
        ctx.fillStyle = isHitstop ? "#fff" : "#ff2d55"; ctx.fillRect(-70, -27, 140, 2);
        ctx.fillStyle = "#12080e"; ctx.fillRect(-52, -124, 104, 98);
        ctx.fillStyle = "#2b0d19"; ctx.fillRect(-58, -126, 12, 100); ctx.fillRect(46, -126, 12, 100);
        ctx.fillStyle = "#020103"; ctx.fillRect(-26, -108, 52, 82);
        ctx.fillStyle = isHitstop ? "#fff" : "#ff2d55"; ctx.beginPath(); ctx.ellipse(0, -68, 5 + Math.sin(this.rot * 8) * 1.5, 22, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.ellipse(0, -68, 1.8, 14, 0, 0, Math.PI * 2); ctx.fill();
        const roof = (y, w, h) => {
            ctx.fillStyle = "#16080f"; ctx.beginPath(); ctx.moveTo(-w, y); ctx.quadraticCurveTo(0, y - h, w, y);
            ctx.lineTo(w * 0.78, y - h * 0.42); ctx.quadraticCurveTo(0, y - h * 1.25, -w * 0.78, y - h * 0.42); ctx.closePath(); ctx.fill();
            ctx.strokeStyle = isHitstop ? "#fff" : "rgba(255,45,85,0.72)"; ctx.lineWidth = 1.6;
            ctx.beginPath(); ctx.moveTo(-w, y); ctx.quadraticCurveTo(0, y - h, w, y); ctx.stroke();
        };
        roof(-122, 98, 28); roof(-146, 78, 24); roof(-168, 52, 22);
        ctx.fillStyle = "#3a0d1c"; ctx.fillRect(-3, -214, 6, 36);
        ctx.fillStyle = isHitstop ? "#fff" : "#ff2d55"; ctx.beginPath(); ctx.arc(0, -216, 5, 0, Math.PI * 2); ctx.fill();
        ctx.restore(); ctx.restore();
    }
}
