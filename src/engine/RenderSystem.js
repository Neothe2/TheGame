import { Config } from "../core/Config.js";
import { Utils } from "../core/Utils.js";
import { Player } from "../entities/Player.js";
import { Shotgun } from "../combat/weapons/Shotgun.js";
import { Railgun } from "../combat/weapons/Railgun.js";
import { VoltKatana } from "../combat/weapons/VoltKatana.js";

// ================== RENDER SYSTEM ==================
export class RenderSystem {
    constructor(ctx, camera) { this.ctx = ctx; this.camera = camera; }
    begin(vw, vh) {
        const ctx = this.ctx; ctx.save();
        ctx.translate(vw / 2, vh / 2);
        if (this.camera.shakeRot !== 0) ctx.rotate(this.camera.shakeRot);
        if (Math.abs(this.camera.zoom - 1.0) > 0.0005) ctx.scale(this.camera.zoom, this.camera.zoom);
        ctx.translate(-vw / 2 - this.camera.renderX, -vh / 2 - this.camera.renderY);
    }
    end() { this.ctx.restore(); }
    drawLevel(level, hitstop = false) {
        const ctx = this.ctx; ctx.save(); ctx.shadowBlur = 0;
        ctx.beginPath(); for (const p of level.platforms) ctx.rect(p.x, p.y, p.width, p.height);
        ctx.fillStyle = hitstop ? "#08090d" : (level.ensurePattern(ctx) || Config.COLORS.STEEL); ctx.fill();
        if (hitstop) {
            ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.6; ctx.beginPath();
            for (const e of level.allOuterEdges) { ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); } ctx.stroke(); ctx.restore(); return;
        }
        ctx.strokeStyle = "#242e44"; ctx.lineWidth = 1.5; ctx.beginPath(); for (const e of level.bottomEdges) { ctx.moveTo(e.x1, e.y); ctx.lineTo(e.x2, e.y); } ctx.stroke();
        ctx.strokeStyle = "rgba(110,175,220,0.36)"; ctx.lineWidth = 1.8; ctx.beginPath();
        for (const e of level.leftEdges) { ctx.moveTo(e.x, e.y1); ctx.lineTo(e.x, e.y2); } for (const e of level.rightEdges) { ctx.moveTo(e.x, e.y1); ctx.lineTo(e.x, e.y2); } ctx.stroke();
        ctx.beginPath(); for (const e of level.topEdges) { if (e.y <= 0 || e.y > Config.WORLD.HEIGHT) continue; ctx.moveTo(e.x1, e.y); ctx.lineTo(e.x2, e.y); }
        ctx.strokeStyle = "rgba(72,232,245,0.16)"; ctx.lineWidth = 8; ctx.stroke();
        ctx.strokeStyle = "rgba(72,232,245,0.72)"; ctx.lineWidth = 2.6; ctx.stroke();
        ctx.strokeStyle = "rgba(220,252,255,0.9)"; ctx.lineWidth = 1; ctx.stroke();
        for (const lamp of level.lamps) {
            ctx.fillStyle = lamp.amber ? "#ffb142" : "#48e8f5"; ctx.fillRect(lamp.x - 6, lamp.y - 1.5, 12, 2.5);
            const lg = ctx.createLinearGradient(0, lamp.y, 0, lamp.y + 58); lg.addColorStop(0, lamp.amber ? "rgba(255,177,66,0.14)" : "rgba(72,232,245,0.13)"); lg.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(lamp.x - 6, lamp.y); ctx.lineTo(lamp.x + 6, lamp.y); ctx.lineTo(lamp.x + 32, lamp.y + 58); ctx.lineTo(lamp.x - 32, lamp.y + 58); ctx.closePath(); ctx.fill();
        }
        ctx.restore();
    }
    drawGroundShadow(entity, plats) {
        const ctx = this.ctx, cx = entity.x + entity.width / 2, fy = entity.y + entity.height;
        const gy = Utils.findGroundBelow(cx, fy - 2, 120, plats); if (gy === null) return;
        const t = 1 - Math.max(0, gy - fy) / 120;
        ctx.save(); ctx.globalAlpha = t * 0.45; ctx.fillStyle = "#000";
        ctx.beginPath(); ctx.ellipse(cx, gy + 1, entity.width * 0.56 * (0.45 + t * 0.55), 3.2 * t + 1, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    drawSpawnTelegraph(entity) {
        const ctx = this.ctx, cx = entity.x + entity.width / 2, cy = entity.y + entity.height / 2;
        const prog = 1 - entity.spawnDelay / entity.spawnMax, topY = cy - 280, botY = cy + entity.height * 0.5;
        ctx.save();
        const colW = Math.max(2, entity.width * (1.05 - prog * 0.65));
        const bg = ctx.createLinearGradient(0, topY, 0, botY); bg.addColorStop(0, "rgba(255,255,255,0)"); bg.addColorStop(0.55, entity.color); bg.addColorStop(1, entity.color);
        ctx.globalAlpha = 0.18 + prog * 0.36; ctx.fillStyle = bg; ctx.fillRect(cx - colW / 2, topY, colW, botY - topY);
        ctx.globalAlpha = 0.35 + prog * 0.5; ctx.fillStyle = "#fff"; ctx.fillRect(cx - 0.8, topY + 60, 1.6, botY - topY - 60);
        ctx.strokeStyle = entity.color; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(cx, cy, (entity.width + 14) * (1 - prog * 0.45), 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
    }
    drawEntity(entity, tp, plats, hitstop = false) {
        if (entity.spawnDelay > 0) { if (!hitstop) this.drawSpawnTelegraph(entity); return; }
        const ctx = this.ctx; if (!hitstop) this.drawGroundShadow(entity, plats);
        ctx.save();
        if (typeof entity.drawCustom === "function") {
            entity.drawCustom(ctx, this, tp, hitstop);
            if (!hitstop) this._drawStatusRings(entity);
            if (entity.telegraphTimer > 0 && !hitstop) this._drawTelegraph(entity);
            ctx.restore(); return;
        }
        if (entity instanceof Player && !entity.isDead) this._drawScarf(entity, hitstop);
        const cx = entity.x + entity.width / 2, by = entity.y + entity.height;
        ctx.translate(cx, by); ctx.rotate(entity.tilt || 0); ctx.scale(entity.scaleX, entity.scaleY); ctx.translate(-cx, -by);
        if (entity instanceof Player && entity.hurtIframeTimer > 0 && !hitstop && Math.floor(entity.hurtIframeTimer / 2) % 2 === 0) ctx.globalAlpha = 0.6;
        if (hitstop) {
            ctx.fillStyle = "#08090d"; ctx.fillRect(entity.x, entity.y, entity.width, entity.height);
            ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.strokeRect(entity.x, entity.y, entity.width, entity.height);
            this._drawCornerLines(entity);
        } else {
            const over = entity instanceof Player && (entity.overdriveTimer > 0 || entity.bladeUlt.isActive);
            ctx.fillStyle = over ? "rgba(255,230,77,0.28)" : (entity instanceof Player ? "rgba(255,230,77,0.14)" : "rgba(255,45,85,0.16)");
            ctx.fillRect(entity.x - 3, entity.y - 3, entity.width + 6, entity.height + 6);
            ctx.fillStyle = entity.hitFlashTimer > 0 ? "#fff" : (entity.isDashing ? "#e8fdff" : entity.color);
            ctx.fillRect(entity.x, entity.y, entity.width, entity.height);
            if (entity.hitFlashTimer <= 0 && !entity.isDashing) {
                ctx.fillStyle = "rgba(255,255,255,0.34)"; ctx.fillRect(entity.x, entity.y, entity.width, 3);
                ctx.fillStyle = "rgba(0,0,0,0.18)"; ctx.fillRect(entity.x, entity.y + entity.height - 3, entity.width, 3);
            }
            ctx.strokeStyle = over ? "#fff" : "rgba(0,0,0,0.55)"; ctx.lineWidth = 1.2; ctx.strokeRect(entity.x + 0.5, entity.y + 0.5, entity.width - 1, entity.height - 1);
        }
        if (entity.hasEyes) this._drawEyes(entity, tp ? tp.x : cx, tp ? tp.y : entity.y + 8, hitstop ? "#fff" : (entity.eyeColor || "#000"));
        ctx.restore();

        ctx.save();
        if (!hitstop) this._drawStatusRings(entity);
        if (entity instanceof Player && !entity.hasCooldownDash && !hitstop) {
            const prog = Utils.clamp(1 - entity.cooldownDashTimer / entity.cooldownDashMax, 0, 1);
            ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fillRect(entity.x, entity.y + entity.height + 5, entity.width, 2.5);
            ctx.fillStyle = "#48e8f5"; ctx.fillRect(entity.x, entity.y + entity.height + 5, entity.width * prog, 2.5);
        }
        if (entity.showHealthBar && !hitstop) this._drawHealthBar(entity);
        if (entity.currentWeapon && !entity.isDead) entity.currentWeapon.draw(ctx, entity, tp, hitstop);
        if (entity instanceof Player && !entity.isDead) entity.fist.draw(ctx, hitstop);
        if (entity.telegraphTimer > 0 && !hitstop) this._drawTelegraph(entity);
        ctx.restore();
    }
    _drawStatusRings(e) {
        const ctx = this.ctx, cx = e.x + e.width / 2, cy = e.y + e.height / 2;
        if (e.voltMarkTimer > 0) {
            ctx.save(); ctx.translate(cx, cy); ctx.rotate(Date.now() * 0.008);
            const r = Math.max(e.width, e.height) * 0.72 + 5;
            ctx.strokeStyle = "#48e8f5"; ctx.lineWidth = 1.8; ctx.strokeRect(-r / 1.4, -r / 1.4, r * 1.4, r * 1.4); ctx.restore();
        }
        if (e.staggerTimer > 0) {
            ctx.save(); ctx.fillStyle = Math.floor(Date.now() / 80) % 2 === 0 ? "#ffe64d" : "#fff";
            ctx.translate(cx, e.y - 16); ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(-5, 0); ctx.lineTo(5, 0); ctx.closePath(); ctx.fill(); ctx.restore();
        }
    }
    _drawScarf(p, hitstop) {
        const ctx = this.ctx, ns = p.scarf; if (!ns || ns.length < 2) return;
        ctx.save(); ctx.strokeStyle = hitstop ? "#08090d" : (p.isDashing ? "#48e8f5" : (p.bladeUlt.isActive ? "#ffe64d" : "#ff3864"));
        ctx.lineCap = "round"; ctx.lineJoin = "round";
        for (let i = 0; i < ns.length - 1; i++) { ctx.lineWidth = Math.max(1.5, 6.2 * (1 - i / ns.length)); ctx.beginPath(); ctx.moveTo(ns[i].x, ns[i].y); ctx.lineTo(ns[i + 1].x, ns[i + 1].y); ctx.stroke(); }
        ctx.restore();
    }
    _drawCornerLines(e) {
        const ctx = this.ctx, x = e.x, y = e.y, w = e.width, h = e.height, ext = 9;
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.4; ctx.beginPath();
        ctx.moveTo(x - ext, y); ctx.lineTo(x + ext, y); ctx.moveTo(x, y - ext); ctx.lineTo(x, y + ext);
        ctx.moveTo(x + w - ext, y); ctx.lineTo(x + w + ext, y); ctx.moveTo(x + w, y - ext); ctx.lineTo(x + w, y + ext);
        ctx.moveTo(x - ext, y + h); ctx.lineTo(x + ext, y + h); ctx.moveTo(x, y + h - ext); ctx.lineTo(x, y + h + ext);
        ctx.moveTo(x + w - ext, y + h); ctx.lineTo(x + w + ext, y + h); ctx.moveTo(x + w, y + h - ext); ctx.lineTo(x + w, y + h + ext);
        ctx.stroke();
    }
    _drawTelegraph(e) {
        const ctx = this.ctx, cx = e.x + e.width / 2, cy = e.y + e.height / 2;
        ctx.save(); ctx.strokeStyle = "rgba(255,45,85,0.85)"; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(cx, cy, Math.max(e.width, e.height) * 0.72 + 6 + Math.sin(Date.now() * 0.035) * 3, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    _drawEyes(e, tx, ty, color) {
        const ctx = this.ctx, cx = e.x + e.width / 2, cy = e.y + e.height * 0.36;
        const d = Math.hypot(tx - cx, ty - cy) || 1, mx = ((tx - cx) / d) * 3.2, my = ((ty - cy) / d) * 2.4;
        let ew = 4, eh = 4.6;
        if (e instanceof Player) { if (e.blinkTimer < 0) eh = 1.2; else if (e.isDashing || e.overdriveTimer > 0 || e.bladeUlt.isActive) { ew = 5.2; eh = 2.8; } }
        ctx.fillStyle = color; ctx.fillRect(cx - 5.5 + mx - ew / 2, cy + my - eh / 2, ew, eh); ctx.fillRect(cx + 5.5 + mx - ew / 2, cy + my - eh / 2, ew, eh);
    }
    _drawHealthBar(e) {
        if (e.isDead || (e.health >= e.maxHealth && e.shield <= 0)) return;
        const ctx = this.ctx, hp = Utils.clamp(e.health / e.maxHealth, 0, 1);
        const dr = Utils.clamp((e.displayHealth !== undefined ? e.displayHealth : e.health) / e.maxHealth, hp, 1);
        const w = Math.max(22, e.width), bx = e.x + (e.width - w) / 2, by = e.y - 8;
        ctx.fillStyle = "rgba(5,7,12,0.8)"; ctx.fillRect(bx - 1, by - 1, w + 2, 5);
        ctx.fillStyle = "#fff"; ctx.fillRect(bx, by, w * dr, 3);
        ctx.fillStyle = e.color || "#ff2d55"; ctx.fillRect(bx, by, w * hp, 3);
        if (e.shield > 0 && e.maxShield > 0) { ctx.fillStyle = "#48e8f5"; ctx.fillRect(bx, by - 3, w * Utils.clamp(e.shield / e.maxShield, 0, 1), 2); }
    }
    drawBullet(b, hitstop = false) {
        const ctx = this.ctx; ctx.save(); const ang = Math.atan2(b.dy, b.dx), spd = Math.hypot(b.dx, b.dy);
        if (b.isParried) {
            ctx.translate(b.x, b.y); ctx.rotate(ang); ctx.fillStyle = "rgba(255,45,85,0.35)"; ctx.fillRect(-22, -6, 28, 12);
            ctx.fillStyle = "#ff2d55"; ctx.fillRect(-16, -3.5, 22, 7); ctx.fillStyle = "#fff"; ctx.fillRect(-10, -1.6, 14, 3.2);
        } else if (b.isMissile) {
            ctx.translate(b.x, b.y); ctx.rotate(ang); ctx.fillStyle = "#ff6b2b"; ctx.beginPath(); ctx.moveTo(-7, -3); ctx.lineTo(-15 - Math.random() * 5, 0); ctx.lineTo(-7, 3); ctx.closePath(); ctx.fill();
            ctx.fillStyle = "#2b303d"; ctx.fillRect(-7, -3, 14, 6); ctx.fillStyle = "#ffae3d"; ctx.fillRect(4, -2.5, 5, 5);
        } else if (b.isSniper) {
            ctx.translate(b.x, b.y); ctx.rotate(ang); ctx.fillStyle = "#ff3be8"; ctx.fillRect(-26, -3, 38, 6); ctx.fillStyle = "#fff"; ctx.fillRect(-18, -1.4, 28, 2.8);
        } else if (b.isPlasma) {
            ctx.fillStyle = "rgba(10,18,28,0.85)"; ctx.beginPath(); ctx.arc(b.x, b.y, b.radius + 2.2, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "#48e8f5"; ctx.beginPath(); ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(b.x, b.y, b.radius * 0.48, 0, Math.PI * 2); ctx.fill();
        } else if (b.isPlayer) {
            const tail = Math.min(30, Math.max(11, spd * 1.35));
            ctx.translate(b.x, b.y); ctx.rotate(ang);
            ctx.fillStyle = hitstop ? "#08090d" : (b.color || "#ffe64d"); ctx.globalAlpha = 0.55; ctx.fillRect(-tail, -b.radius * 0.85, tail + 2, b.radius * 1.7);
            ctx.globalAlpha = 1; ctx.fillStyle = "#fff"; ctx.fillRect(-tail * 0.55, -b.radius * 0.42, tail * 0.65, b.radius * 0.84);
        } else {
            ctx.fillStyle = "rgba(10,4,8,0.85)"; ctx.beginPath(); ctx.arc(b.x, b.y, b.radius + 2.2, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = b.color || "#ff2d55"; ctx.beginPath(); ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "#fff1f4"; ctx.beginPath(); ctx.arc(b.x, b.y, b.radius * 0.46, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
    }
    drawOffscreenIndicators(enemies, vw, vh) {
        const ctx = this.ctx, cx = this.camera.renderX, cy = this.camera.renderY, pad = 22;
        const alive = enemies.filter((e) => !e.isDead && e.spawnDelay <= 0);
        for (const e of alive) {
            const sx = e.x + e.width / 2 - cx, sy = e.y + e.height / 2 - cy;
            if (sx >= 8 && sx <= vw - 8 && sy >= 8 && sy <= vh - 8) continue;
            const a = Math.atan2(sy - vh / 2, sx - vw / 2);
            ctx.save(); ctx.translate(Utils.clamp(sx, pad, vw - pad), Utils.clamp(sy, pad, vh - pad)); ctx.rotate(a);
            ctx.fillStyle = e.color || "#ff4e78"; ctx.globalAlpha = alive.length <= 2 || e.typeName === "boss" ? 0.95 : 0.62;
            ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-4, -4.5); ctx.lineTo(-2, 0); ctx.lineTo(-4, 4.5); ctx.closePath(); ctx.fill(); ctx.restore();
        }
    }
    drawCursor(mouse, player, bloom, hmTimer, hmHeavy) {
        const ctx = this.ctx, w = player ? player.currentWeapon : null;
        ctx.save(); ctx.shadowBlur = 0; ctx.translate(mouse.x, mouse.y);
        if (hmTimer > 0) {
            const a = hmTimer / (hmHeavy ? 11 : 7), g = hmHeavy ? 5 : 4, l = hmHeavy ? 11 : 7;
            ctx.strokeStyle = hmHeavy ? "#ffe64d" : "#fff"; ctx.lineWidth = hmHeavy ? 2.2 : 1.6; ctx.globalAlpha = Math.min(1, a * 1.4);
            ctx.beginPath(); ctx.moveTo(-g, -g); ctx.lineTo(-g - l, -g - l); ctx.moveTo(g, -g); ctx.lineTo(g + l, -g - l);
            ctx.moveTo(-g, g); ctx.lineTo(-g - l, g + l); ctx.moveTo(g, g); ctx.lineTo(g + l, g + l); ctx.stroke(); ctx.globalAlpha = 1;
        }
        if (w instanceof VoltKatana) {
            const primed = w.comboStep === 2 && w.comboTimer > 0, r = primed ? 9.5 : 7;
            ctx.rotate(Math.PI / 4); ctx.strokeStyle = primed ? "#ffe64d" : "#48e8f5"; ctx.lineWidth = primed ? 2 : 1.5; ctx.strokeRect(-r / 2, -r / 2, r, r);
            ctx.fillStyle = "#fff"; ctx.fillRect(-1, -1, 2, 2);
        } else if (w instanceof Shotgun) {
            const r = w.isCharging ? Utils.lerp(18, 7, w.charge) : (12 + bloom * 0.5);
            ctx.strokeStyle = w.isCharging ? "#ffe64d" : "#ffae3d"; ctx.lineWidth = 1.9;
            ctx.beginPath(); ctx.arc(0, 0, r, -0.65, 0.65); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, r, Math.PI - 0.65, Math.PI + 0.65); ctx.stroke();
            if (w.isCharging && player) {
                const chPct = Utils.clamp(player.chronoEnergy / player.chronoMax, 0, 1);
                ctx.strokeStyle = "#48e8f5"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, r + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * chPct); ctx.stroke();
            }
            ctx.fillStyle = "#fff1a0"; ctx.fillRect(-1.2, -1.2, 2.4, 2.4);
        } else if (w instanceof Railgun) {
            const ready = w.cooldownTimer <= 0 || w.windupTimer > 0;
            const r = w.windupTimer > 0 ? Utils.lerp(15, 7, 1 - w.windupTimer / w.windupMax) : 9;
            ctx.strokeStyle = w.windupTimer > 0 ? "#ffe64d" : (ready ? "#72f5ff" : "rgba(114,245,255,0.35)"); ctx.lineWidth = 1.8;
            ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(-r - 5, 0); ctx.lineTo(-r + 3, 0); ctx.moveTo(r - 3, 0); ctx.lineTo(r + 5, 0); ctx.stroke();
            ctx.fillStyle = ready ? "#fff" : "#547692"; ctx.fillRect(-1.5, -1.5, 3, 3);
        } else {
            const gap = 4.5 + bloom * 0.4, len = 5.5;
            ctx.strokeStyle = "rgba(0,0,0,0.7)"; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.moveTo(-gap - len, 0); ctx.lineTo(-gap, 0); ctx.moveTo(gap, 0); ctx.lineTo(gap + len, 0);
            ctx.moveTo(0, -gap - len); ctx.lineTo(0, -gap); ctx.moveTo(0, gap); ctx.lineTo(0, gap + len); ctx.stroke();
            ctx.strokeStyle = (player && player.overdriveTimer > 0) ? "#ffe64d" : "#eef6ff"; ctx.lineWidth = 1.4; ctx.stroke();
            ctx.fillStyle = "#48e8f5"; ctx.fillRect(-1, -1, 2, 2);
        }
        ctx.restore();
    }
}
