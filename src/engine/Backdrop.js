import { Utils } from "../core/Utils.js";

// ================== BACKDROP ==================
export class CyberpunkBackdrop {
    constructor() {
        this.time = 0; this.grainPattern = null;
        this.farTowers = []; let fx = -200; while (fx < 2400) { const w = Utils.rand(55, 115), h = Utils.rand(180, 320); this.farTowers.push({ x: fx, w, h }); fx += w + Utils.rand(6, 22); }
        this.midTowers = []; let mx = -160;
        while (mx < 2400) {
            const w = Utils.rand(36, 78), h = Utils.rand(110, 235), spireH = Math.random() > 0.45 ? Utils.rand(22, 54) : 0;
            const wins = []; const rows = Math.floor(h / 14), cols = Math.floor((w - 10) / 10);
            for (let r = 2; r < rows - 2; r++) { if (Math.random() < 0.35) continue; for (let c = 0; c < cols; c++) if (Math.random() < 0.24) wins.push({ rx: 5 + c * 10, ry: r * 14, col: Math.random() < 0.58 ? `rgba(255,198,122,${Utils.rand(0.1, 0.26).toFixed(2)})` : `rgba(110,210,235,${Utils.rand(0.08, 0.2).toFixed(2)})` }); }
            this.midTowers.push({ x: mx, w, h, spireH, beaconColor: Math.random() > 0.35 ? "#ff4757" : "#ffb142", bo: Utils.rand(0, 6.28), wins });
            mx += w + Utils.rand(10, 34);
        }
        this.flyers = [{ x: 180, y: 74, s: 0.9, d: 1, c: "rgba(72,232,245,0.45)" }, { x: 640, y: 112, s: 0.65, d: -1, c: "rgba(255,95,115,0.38)" }, { x: 420, y: 52, s: 1.15, d: 1, c: "rgba(255,200,120,0.36)" }];
        this.rain = Array.from({ length: 68 }, () => ({ x: Math.random() * 860 - 30, y: Math.random() * 480, len: Utils.rand(12, 24), speed: Utils.rand(9.5, 15.5), alpha: Utils.rand(0.11, 0.24) }));
    }
    _ensureGrain(ctx) {
        if (this.grainPattern) return this.grainPattern;
        const off = document.createElement("canvas"); off.width = 96; off.height = 96;
        const o = off.getContext("2d"), img = o.createImageData(96, 96);
        for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() > 0.5 ? 255 : 0; img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = Math.random() * 9; }
        o.putImageData(img, 0, 0); this.grainPattern = ctx.createPattern(off, "repeat"); return this.grainPattern;
    }
    update(inHitstop, ts) {
        if (inHitstop) return; this.time += ts;
        for (const f of this.flyers) { f.x += f.s * f.d * ts; if (f.d > 0 && f.x > 2100) f.x = -120; else if (f.d < 0 && f.x < -120) f.x = 2100; }
        for (const r of this.rain) { r.y += r.speed * ts; r.x -= r.speed * 0.2 * ts; if (r.y > 470) { r.y = -25; r.x = Math.random() * 920 - 40; } if (r.x < -50) r.x += 920; }
    }
    draw(ctx, cam, w, h, isHitstop, mode, shrineActive, impactData) {
        ctx.save(); ctx.shadowBlur = 0;
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        if (isHitstop) {
            const crim = mode === "shrine" || mode === "boss" || (mode === "katana" && impactData && impactData.frame <= 2);
            const gold = mode === "fist" || mode === "parry";
            const cyan = mode === "rail";
            if (gold) { sky.addColorStop(0, "#fff8d6"); sky.addColorStop(1, "#e8d27d"); }
            else if (cyan) { sky.addColorStop(0, "#e6fdff"); sky.addColorStop(1, "#99d9e6"); }
            else if (crim) { sky.addColorStop(0, "#ffe4ea"); sky.addColorStop(1, "#e6a6b5"); }
            else { sky.addColorStop(0, "#f2f6fa"); sky.addColorStop(1, "#b8c4d0"); }
        } else if (shrineActive) { sky.addColorStop(0, "#0b0409"); sky.addColorStop(1, "#2c0b16"); }
        else { sky.addColorStop(0, "#060912"); sky.addColorStop(0.5, "#0f1728"); sky.addColorStop(1, "#251d2d"); }
        ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);

        const mx = 605 - cam.renderX * 0.015, my = 92 - cam.renderY * 0.012;
        if (isHitstop) { ctx.fillStyle = "#0a0c12"; ctx.beginPath(); ctx.arc(mx, my, 30, 0, Math.PI * 2); ctx.fill(); }
        else {
            const mg = ctx.createRadialGradient(mx, my, 8, mx, my, 110);
            mg.addColorStop(0, shrineActive ? "rgba(255,65,95,0.24)" : "rgba(195,222,248,0.16)"); mg.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = mg; ctx.fillRect(mx - 110, my - 110, 220, 220);
            ctx.fillStyle = shrineActive ? "rgba(255,190,200,0.18)" : "rgba(218,232,248,0.16)"; ctx.beginPath(); ctx.arc(mx, my, 26, 0, Math.PI * 2); ctx.fill();
        }
        const farOx = -cam.renderX * 0.04, farY = h + 18 - cam.renderY * 0.025;
        ctx.fillStyle = isHitstop ? "rgba(35,42,54,0.24)" : (shrineActive ? "#16070d" : "#0b111e");
        for (const t of this.farTowers) { const sx = t.x + farOx; if (sx + t.w >= -10 && sx <= w + 10) ctx.fillRect(sx, farY - t.h, t.w, t.h + 40); }
        if (!isHitstop) for (const f of this.flyers) {
            const fx = f.x - cam.renderX * 0.035, fy = f.y - cam.renderY * 0.018;
            if (fx >= -40 && fx <= w + 40) { ctx.strokeStyle = f.c; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(fx - f.d * 18, fy); ctx.lineTo(fx, fy); ctx.stroke(); ctx.fillStyle = "#fff"; ctx.fillRect(fx - 1, fy - 0.5, 2, 1.2); }
        }
        const midOx = -cam.renderX * 0.09, midY = h + 28 - cam.renderY * 0.05;
        for (const t of this.midTowers) {
            const sx = t.x + midOx; if (sx + t.w < -20 || sx > w + 20) continue;
            ctx.fillStyle = isHitstop ? "#232934" : (shrineActive ? "#0f0509" : "#080c16"); ctx.fillRect(sx, midY - t.h, t.w, t.h + 50);
            if (!isHitstop) { ctx.fillStyle = shrineActive ? "rgba(255,45,85,0.14)" : "rgba(130,175,225,0.10)"; ctx.fillRect(sx, midY - t.h, t.w, 1.5); for (const wn of t.wins) { ctx.fillStyle = wn.col; ctx.fillRect(sx + wn.rx, midY - t.h + wn.ry, 4, 2); } }
            if (t.spireH > 0) {
                const px = sx + t.w * 0.5, py = midY - t.h - t.spireH;
                ctx.strokeStyle = isHitstop ? "#384150" : "#151d2f"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(px, midY - t.h); ctx.lineTo(px, py); ctx.stroke();
                if (!isHitstop) { const p = (Math.sin(this.time * 0.055 + t.bo) + 1) * 0.5; if (p > 0.52) { ctx.fillStyle = t.beaconColor; ctx.globalAlpha = (p - 0.5) * 1.3; ctx.beginPath(); ctx.arc(px, py, 1.6, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; } }
            }
        }
        if (!isHitstop) {
            const haze = ctx.createLinearGradient(0, h * 0.45, 0, h); haze.addColorStop(0, "rgba(10,15,28,0)"); haze.addColorStop(1, shrineActive ? "rgba(24,5,11,0.65)" : "rgba(14,17,28,0.6)");
            ctx.fillStyle = haze; ctx.fillRect(0, h * 0.45, w, h * 0.55);
            ctx.strokeStyle = shrineActive ? "rgba(255,120,140,0.16)" : "rgba(180,212,240,0.16)"; ctx.lineWidth = 1;
            for (const r of this.rain) { ctx.globalAlpha = r.alpha; ctx.beginPath(); ctx.moveTo(r.x, r.y); ctx.lineTo(r.x - r.len * 0.2, r.y + r.len); ctx.stroke(); }
            ctx.globalAlpha = 1;
        }
        ctx.restore();
    }
    drawPostOverlay(ctx, w, h, isHitstop, hurtFlash, flashAlpha, flashColor, overdrive, chronoActive, bladeUltActive, impactData) {
        ctx.save(); ctx.shadowBlur = 0;
        if (!isHitstop) {
            const pat = this._ensureGrain(ctx); if (pat) { ctx.fillStyle = pat; ctx.fillRect(0, 0, w, h); }
            const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.26, w / 2, h / 2, w * 0.68);
            vig.addColorStop(0, "rgba(0,0,0,0)"); vig.addColorStop(1, chronoActive ? "rgba(6, 22, 42, 0.58)" : "rgba(2, 4, 9, 0.52)");
            ctx.fillStyle = vig; ctx.fillRect(0, 0, w, h);
        }
        if (chronoActive && !isHitstop) { ctx.fillStyle = "rgba(65, 190, 245, 0.08)"; ctx.fillRect(0, 0, w, h); }
        if ((overdrive || bladeUltActive) && !isHitstop) {
            const og = ctx.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w * 0.64);
            og.addColorStop(0, "rgba(255,230,77,0)"); og.addColorStop(1, bladeUltActive ? "rgba(255,230,77,0.12)" : "rgba(255,210,40,0.16)"); ctx.fillStyle = og; ctx.fillRect(0, 0, w, h);
        }
        if (hurtFlash > 0.01) { const hg = ctx.createRadialGradient(w / 2, h / 2, w * 0.22, w / 2, h / 2, w * 0.62); hg.addColorStop(0, "rgba(255,25,60,0)"); hg.addColorStop(1, `rgba(255,25,60,${hurtFlash.toFixed(3)})`); ctx.fillStyle = hg; ctx.fillRect(0, 0, w, h); }
        if (flashAlpha > 0.01 && !isHitstop) { ctx.fillStyle = flashColor; ctx.globalAlpha = flashAlpha; ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1; }
        if (isHitstop && impactData) {
            const sx = impactData.screenX, sy = impactData.screenY;
            ctx.strokeStyle = "#0a0c12"; ctx.globalAlpha = 0.24; ctx.lineWidth = 1.4;
            for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2 + impactData.frame * 0.12; ctx.beginPath(); ctx.moveTo(sx + Math.cos(a) * 75, sy + Math.sin(a) * 75); ctx.lineTo(sx + Math.cos(a) * 900, sy + Math.sin(a) * 900); ctx.stroke(); }
            ctx.globalAlpha = 1;
            if (impactData.frame > 2) {
                ctx.save(); ctx.translate(sx, sy); ctx.rotate(impactData.angle);
                const ws = Math.min(30, impactData.frame * 2.4);
                ctx.fillStyle = impactData.mode === "parry" ? "#ff2d55" : (impactData.mode === "fist" ? "#ffe64d" : (impactData.mode === "rail" ? "#48e8f5" : "#000"));
                ctx.fillRect(-900, -ws * 0.5, 1800, ws);
                ctx.fillStyle = "#fff"; ctx.fillRect(-900, -ws * 0.2, 1800, ws * 0.4); ctx.restore();
            }
        }
        ctx.restore();
    }
}
