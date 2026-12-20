import { Utils } from "../core/Utils.js";

// ================== PARTICLES & EFFECTS ==================
export class Particle {
    constructor(x, y, type, color, opts = {}) {
        this.x = x; this.y = y; this.prevX = x; this.prevY = y;
        this.type = type; this.color = color; this.life = 1.0;
        this.size = opts.size || 3; this.dx = opts.dx || 0; this.dy = opts.dy || 0;
        this.decay = opts.decay || 0.05; this.angle = opts.angle !== undefined ? opts.angle : Utils.rand(0, Math.PI * 2);
        this.rotSpeed = opts.rotSpeed || 0; this.gravity = opts.gravity || 0;
        this.drag = opts.drag !== undefined ? opts.drag : 1.0;
        this.radius = opts.radius || 4; this.maxRadius = opts.maxRadius || 60;
        this.scaleX = opts.scaleX || 1; this.scaleY = opts.scaleY || 1;
        this.width = opts.width || 24; this.height = opts.height || 24; this.bounce = !!opts.bounce;
    }
    update(ctxObj, ts = 1.0) {
        this.prevX = this.x; this.prevY = this.y;
        if (this.type === "shockwave") { this.radius = Utils.lerp(this.radius, this.maxRadius, 0.24 * ts); this.life -= this.decay * ts; return; }
        this.dy += this.gravity * ts; this.dx *= Math.pow(this.drag, ts);
        if (this.type === "smoke") { this.dy *= Math.pow(0.96, ts); this.size += 0.36 * ts; }
        this.x += this.dx * ts; this.y += this.dy * ts;
        this.angle += this.rotSpeed * ts; this.life -= this.decay * ts;
        if (this.bounce && ctxObj && ctxObj.level && this.life > 0.1) {
            for (const p of ctxObj.level.platforms) {
                if (this.x >= p.x && this.x <= p.x + p.width && this.y >= p.y && this.y <= p.y + p.height) {
                    if (this.prevY <= p.y + 4) { this.y = p.y - 1; this.dy = -Math.abs(this.dy) * 0.42; this.dx *= 0.65; }
                    else if (this.prevY >= p.y + p.height - 4) { this.y = p.y + p.height + 1; this.dy = Math.abs(this.dy) * 0.42; }
                    else { this.x = this.prevX; this.dx = -this.dx * 0.45; }
                    break;
                }
            }
        }
    }
    draw(ctx, isHitstop = false) {
        const a = Math.max(0, this.life); if (a <= 0.01) return;
        ctx.save();
        if (this.type === "shockwave") {
            ctx.globalAlpha = a; ctx.strokeStyle = isHitstop ? "#ffffff" : this.color;
            ctx.lineWidth = Math.max(0.8, 4.5 * a); ctx.beginPath(); ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2); ctx.stroke();
        } else if (this.type === "gust") {
            ctx.translate(this.x, this.y); ctx.rotate(this.angle); ctx.globalAlpha = a * 0.72;
            ctx.strokeStyle = isHitstop ? "#fff" : this.color; ctx.lineWidth = Math.max(1, 3.2 * a);
            ctx.beginPath(); ctx.moveTo(-this.size, 0); ctx.lineTo(this.size, 0); ctx.stroke();
        } else if (this.type === "spark") {
            const spd = Math.hypot(this.dx, this.dy), ang = spd > 0.1 ? Math.atan2(this.dy, this.dx) : this.angle;
            const len = Math.max(this.size * 1.4, spd * 1.7 + 2);
            ctx.translate(this.x, this.y); ctx.rotate(ang); ctx.globalAlpha = a;
            ctx.fillStyle = isHitstop ? "#ffffff" : this.color; ctx.fillRect(-len * 0.6, -this.size * 0.34, len, this.size * 0.68);
            ctx.fillStyle = "#ffffff"; ctx.fillRect(-len * 0.25, -this.size * 0.16, len * 0.55, this.size * 0.32);
        } else if (this.type === "shard") {
            ctx.translate(this.x, this.y); ctx.rotate(this.angle); ctx.globalAlpha = a;
            ctx.fillStyle = isHitstop ? "#000" : this.color;
            ctx.beginPath(); ctx.moveTo(-this.size, -this.size * 0.5); ctx.lineTo(this.size * 1.1, 0); ctx.lineTo(-this.size * 0.4, this.size * 0.75); ctx.closePath(); ctx.fill();
            if (isHitstop) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 1; ctx.stroke(); }
        } else if (this.type === "smoke") {
            ctx.globalAlpha = a * 0.3; ctx.fillStyle = isHitstop ? "#151820" : this.color;
            ctx.beginPath(); ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2); ctx.fill();
        } else if (this.type === "dust") {
            ctx.globalAlpha = a * 0.55; ctx.fillStyle = this.color;
            ctx.beginPath(); ctx.arc(this.x, this.y, this.size * (0.6 + (1 - a) * 0.7), 0, Math.PI * 2); ctx.fill();
        } else if (this.type === "slash") {
            ctx.translate(this.x, this.y); ctx.rotate(this.angle); ctx.globalAlpha = a;
            ctx.fillStyle = isHitstop ? "#ffffff" : this.color;
            const half = this.size * 0.5 * (0.8 + (1 - a) * 0.35), w = Math.max(0.8, 2.8 * a);
            ctx.beginPath(); ctx.moveTo(-half, 0); ctx.lineTo(0, -w); ctx.lineTo(half, 0); ctx.lineTo(0, w); ctx.closePath(); ctx.fill();
        } else if (this.type === "ghost") {
            ctx.translate(this.x, this.y + this.height * 0.5); ctx.rotate(this.angle); ctx.scale(this.scaleX, this.scaleY);
            ctx.globalAlpha = a * 0.42; ctx.fillStyle = isHitstop ? "#000" : this.color;
            ctx.fillRect(-this.width / 2, -this.height, this.width, this.height);
        } else if (this.type === "muzzle") {
            ctx.translate(this.x, this.y); ctx.rotate(this.angle); ctx.globalAlpha = a;
            ctx.fillStyle = this.color;
            ctx.beginPath(); ctx.moveTo(this.size * 1.9, 0); ctx.lineTo(0, -this.size * 0.55); ctx.lineTo(-this.size * 0.3, 0); ctx.lineTo(0, this.size * 0.55); ctx.closePath(); ctx.fill();
            ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, this.size * 0.45, 0, Math.PI * 2); ctx.fill();
        } else {
            ctx.globalAlpha = a * 0.72; ctx.fillStyle = this.color;
            ctx.fillRect(this.x - this.size / 2, this.y - this.size / 2, this.size, this.size);
        }
        ctx.restore();
    }
}

export class ShellCasing {
    constructor(x, y, ang, isShot = false) {
        this.x = x; this.y = y; this.prevY = y;
        const back = Math.cos(ang) >= 0 ? -1 : 1;
        const ea = ang + back * Utils.rand(1.15, 1.65), spd = Utils.rand(isShot ? 3.5 : 2.6, isShot ? 5.6 : 4.5);
        this.dx = Math.cos(ea) * spd; this.dy = Math.sin(ea) * spd - Utils.rand(1.8, 3.2);
        this.rotation = Math.random() * Math.PI * 2; this.rotSpeed = Utils.rand(-0.36, 0.36);
        this.life = 1.0; this.decay = isShot ? 0.008 : 0.011; this.bounces = 3; this.isShot = isShot; this.settled = false;
    }
    update(ctxObj, ts = 1.0) {
        this.life -= this.decay * ts; if (this.settled) return;
        this.prevY = this.y; this.dy += 0.34 * ts; this.x += this.dx * ts; this.y += this.dy * ts; this.rotation += this.rotSpeed * ts;
        if (ctxObj && ctxObj.level) {
            for (const p of ctxObj.level.platforms) {
                if (this.x >= p.x && this.x <= p.x + p.width && this.y >= p.y && this.y <= p.y + p.height) {
                    if (this.bounces > 0) {
                        if (this.prevY <= p.y + 4) { this.y = p.y - 1; this.dy = -Math.abs(this.dy) * 0.42; this.dx *= 0.68; this.rotSpeed *= 0.62; }
                        else this.dx = -this.dx * 0.4;
                        this.bounces--;
                    } else { this.y = p.y - 1; this.dx = 0; this.dy = 0; this.rotation = 0; this.settled = true; }
                    break;
                }
            }
        }
    }
    draw(ctx) {
        ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(this.rotation); ctx.globalAlpha = Math.min(1, this.life * 2.2);
        if (this.isShot) { ctx.fillStyle = "#ff3b5c"; ctx.fillRect(-3.5, -1.5, 5, 3); ctx.fillStyle = "#ffe066"; ctx.fillRect(1.5, -1.5, 2, 3); }
        else { ctx.fillStyle = "#f2c94c"; ctx.fillRect(-2.2, -1, 4.4, 2); }
        ctx.restore();
    }
}

export class FloatText {
    constructor(x, y, text, color, size = 11) {
        this.x = x; this.y = y; this.text = text; this.color = color; this.size = size;
        this.life = 1.0; this.decay = 0.024; this.dy = -1.4; this.dx = Utils.rand(-0.4, 0.4); this.pop = 1.55;
    }
    update() { this.x += this.dx; this.y += this.dy; this.dy *= 0.93; this.dx *= 0.93; this.pop = Utils.lerp(this.pop, 1.0, 0.25); this.life -= this.decay; }
    draw(ctx) {
        ctx.save(); ctx.translate(this.x, this.y); ctx.scale(this.pop, this.pop); ctx.globalAlpha = Math.min(1, Math.max(0, this.life * 1.4));
        ctx.font = `900 italic ${this.size}px "Bahnschrift", "DIN Alternate", "Segoe UI", sans-serif`;
        ctx.textAlign = "center"; ctx.lineWidth = 3.2; ctx.strokeStyle = "rgba(0,0,0,0.88)";
        ctx.strokeText(this.text, 0, 0); ctx.fillStyle = this.color; ctx.fillText(this.text, 0, 0);
        ctx.restore();
    }
}

export class ParticleSystem {
    constructor() { this.particles = []; this.casings = []; this.floatTexts = []; this.decals = []; this.beams = []; this.arcs = []; this.maxParticles = 420; }
    reset() { this.particles = []; this.casings = []; this.floatTexts = []; this.decals = []; this.beams = []; this.arcs = []; }
    _push(p) { if (this.particles.length >= this.maxParticles) this.particles.shift(); this.particles.push(p); }
    update(ctxObj, inHitstop = false, ts = 1.0) {
        for (let i = this.particles.length - 1; i >= 0; i--) {
            if (inHitstop && this.particles[i].type !== "shockwave" && this.particles[i].type !== "slash") continue;
            this.particles[i].update(ctxObj, inHitstop ? 0.5 : ts);
            if (this.particles[i].life <= 0) this.particles.splice(i, 1);
        }
        if (!inHitstop) {
            for (let i = this.casings.length - 1; i >= 0; i--) { this.casings[i].update(ctxObj, ts); if (this.casings[i].life <= 0) this.casings.splice(i, 1); }
            for (let i = this.decals.length - 1; i >= 0; i--) { this.decals[i].life -= 0.004 * ts; if (this.decals[i].life <= 0) this.decals.splice(i, 1); }
            for (let i = this.beams.length - 1; i >= 0; i--) { this.beams[i].life -= this.beams[i].decay * Math.max(0.35, ts); if (this.beams[i].life <= 0) this.beams.splice(i, 1); }
            for (let i = this.arcs.length - 1; i >= 0; i--) { this.arcs[i].life -= this.arcs[i].decay * Math.max(0.45, ts); if (this.arcs[i].life <= 0) this.arcs.splice(i, 1); }
        }
        for (let i = this.floatTexts.length - 1; i >= 0; i--) { this.floatTexts[i].update(); if (this.floatTexts[i].life <= 0) this.floatTexts.splice(i, 1); }
    }
    drawDecals(ctx) { for (const d of this.decals) { ctx.save(); ctx.globalAlpha = Math.max(0, d.life * 0.42); ctx.fillStyle = d.color; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill(); ctx.restore(); } }
    draw(ctx, isHitstop = false) {
        if (!isHitstop) {
            for (const b of this.beams) {
                ctx.save(); ctx.globalAlpha = Math.max(0, b.life);
                ctx.strokeStyle = b.color; ctx.lineWidth = b.width * b.life;
                ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
                ctx.strokeStyle = "#fff"; ctx.lineWidth = Math.max(0.6, b.width * 0.36 * b.life); ctx.stroke();
                ctx.restore();
            }
            for (const a of this.arcs) {
                ctx.save(); ctx.globalAlpha = Math.max(0, a.life);
                ctx.strokeStyle = a.color; ctx.lineWidth = 3.2 * a.life;
                ctx.beginPath(); a.pts.forEach((pt, i) => i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)); ctx.stroke();
                ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.4 * a.life; ctx.stroke();
                ctx.restore();
            }
            for (const c of this.casings) c.draw(ctx);
        }
        for (const p of this.particles) p.draw(ctx, isHitstop);
        if (!isHitstop) for (const ft of this.floatTexts) ft.draw(ctx);
    }
    emitDust(x, y, count = 5, dirX = 0) { for (let i = 0; i < count; i++) this._push(new Particle(x + Utils.rand(-4, 4), y + Utils.rand(-2, 2), "dust", "#8fa4be", { dx: dirX * Utils.rand(0.4, 2) + Utils.rand(-1.2, 1.2), dy: -Utils.rand(0.3, 1.8), size: Utils.rand(2.2, 4.5), decay: Utils.rand(0.04, 0.065), drag: 0.92 })); }
    emitExplosion(x, y, color, count = 12, spdScale = 1) { for (let i = 0; i < count; i++) { const a = Utils.rand(0, Math.PI * 2), s = Utils.rand(2.2, 7.2) * spdScale; this._push(new Particle(x, y, "spark", color, { dx: Math.cos(a) * s, dy: Math.sin(a) * s - 0.5, size: Utils.rand(2, 3.8), decay: Utils.rand(0.045, 0.075), gravity: 0.16, drag: 0.94, bounce: true })); } }
    emitDirectionalSparks(x, y, angle, color, count = 8, spread = 0.65, speed = 7) { for (let i = 0; i < count; i++) { const a = angle + Utils.rand(-spread, spread), s = Utils.rand(speed * 0.45, speed * 1.25); this._push(new Particle(x, y, "spark", color, { dx: Math.cos(a) * s, dy: Math.sin(a) * s, size: Utils.rand(2, 3.6), decay: Utils.rand(0.05, 0.09), gravity: 0.14, drag: 0.93, bounce: true })); } }
    emitGustStreaks(x, y, angle, color = "#e4f6ff", count = 16) {
        for (let i = 0; i < count; i++) {
            const a = angle + Utils.rand(-0.56, 0.56), s = Utils.rand(10, 22), dist0 = Utils.rand(16, 65);
            this._push(new Particle(x + Math.cos(a) * dist0, y + Math.sin(a) * dist0, "gust", i % 3 === 0 ? "#ffe64d" : color, { angle: a, dx: Math.cos(a) * s, dy: Math.sin(a) * s, size: Utils.rand(14, 34), decay: Utils.rand(0.06, 0.10), drag: 0.92 }));
        }
    }
    emitShards(x, y, color, count = 8, bdx = 0, bdy = 0) { for (let i = 0; i < count; i++) { const a = Utils.rand(0, Math.PI * 2), s = Utils.rand(2.5, 6.8); this._push(new Particle(x + Utils.rand(-5, 5), y + Utils.rand(-5, 5), "shard", i % 3 === 0 ? "#1a1f2d" : color, { dx: Math.cos(a) * s + bdx * 0.35, dy: Math.sin(a) * s - 2.6 + bdy * 0.25, size: Utils.rand(3.5, 7.2), decay: Utils.rand(0.018, 0.032), rotSpeed: Utils.rand(-0.28, 0.28), gravity: 0.26, drag: 0.985, bounce: true })); } }
    emitSmoke(x, y, color = "#657184", count = 4, spread = 1.6) { for (let i = 0; i < count; i++) this._push(new Particle(x + Utils.rand(-4, 4), y + Utils.rand(-4, 4), "smoke", color, { dx: Utils.rand(-spread, spread), dy: Utils.rand(-spread * 1.1, -0.2), size: Utils.rand(4, 9), decay: Utils.rand(0.022, 0.038) })); }
    emitMuzzle(x, y, angle, color = "#ffe8a0", size = 10) { this._push(new Particle(x, y, "muzzle", color, { angle, size, decay: 0.28 })); }
    emitGhost(e, color, angle = 0) { this._push(new Particle(e.x + e.width / 2, e.y + e.height / 2, "ghost", color, { width: e.width, height: e.height, scaleX: e.scaleX, scaleY: e.scaleY, angle, decay: 0.11 })); }
    emitSlash(x, y, color, size = 50, angle = null) { this._push(new Particle(x, y, "slash", color, { size, angle: angle !== null ? angle : Utils.rand(0, Math.PI * 2), decay: 0.14 })); }
    emitShellCasing(x, y, angle, isShot = false) { if (this.casings.length > 70) this.casings.shift(); this.casings.push(new ShellCasing(x, y, angle, isShot)); }
    emitShockwave(x, y, maxR, color, decay = 0.065) { this._push(new Particle(x, y, "shockwave", color, { radius: Math.max(4, maxR * 0.1), maxRadius: maxR, decay })); }
    emitDecal(x, y, r = 4, color = "#000") { if (this.decals.length > 48) this.decals.shift(); this.decals.push({ x, y, r, color, life: 1.0 }); }
    emitBeam(x1, y1, x2, y2, color, width = 4, decay = 0.055) { this.beams.push({ x1, y1, x2, y2, color, width, life: 1.0, decay }); }
    emitArc(x1, y1, x2, y2, color = "#48e8f5", decay = 0.08) {
        const segs = 7, pts = [];
        for (let i = 0; i <= segs; i++) { const t = i / segs, j = (i === 0 || i === segs) ? 0 : 12; pts.push({ x: Utils.lerp(x1, x2, t) + Utils.rand(-j, j), y: Utils.lerp(y1, y2, t) + Utils.rand(-j, j) }); }
        this.arcs.push({ pts, color, life: 1.0, decay });
    }
    emitFloatText(x, y, text, color, size = 11) { if (this.floatTexts.length > 26) this.floatTexts.shift(); this.floatTexts.push(new FloatText(x, y, text, color, size)); }
}
