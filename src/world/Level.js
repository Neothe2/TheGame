import { Config } from "../core/Config.js";

// ================== LEVEL ==================
export class Level {
    constructor() {
        const w = Config.WORLD.WIDTH, h = Config.WORLD.HEIGHT;
        this.platforms = [
            { x: -40, y: 0, width: 40, height: h }, { x: w, y: 0, width: 40, height: h },
            { x: 0, y: -40, width: w, height: 40 }, { x: 0, y: h - 40, width: w, height: 80 },
            { x: 0, y: 1000, width: 250, height: 20 }, { x: 250, y: 900, width: 20, height: 120 },
            { x: 400, y: 950, width: 150, height: 20 }, { x: 700, y: 850, width: 150, height: 20 },
            { x: 1000, y: 950, width: 150, height: 20 }, { x: 1700, y: 600, width: 20, height: 600 },
            { x: 1850, y: 800, width: 100, height: 20 }, { x: 150, y: 750, width: 400, height: 20 },
            { x: 800, y: 650, width: 400, height: 20 }, { x: 600, y: 500, width: 20, height: 250 },
            { x: 1200, y: 500, width: 20, height: 250 }, { x: 200, y: 550, width: 150, height: 20 },
            { x: 50, y: 400, width: 200, height: 20 }, { x: 650, y: 350, width: 200, height: 20 },
            { x: 1050, y: 350, width: 200, height: 20 }, { x: 1500, y: 250, width: 400, height: 20 },
            { x: 1400, y: 150, width: 20, height: 120 }
        ];
        this.steelPattern = null; this.lamps = []; this.buildMergedGeometry();
        for (const p of this.platforms) {
            if (p.y <= 0 || p.x < 0 || p.x >= Config.WORLD.WIDTH) continue;
            if (p.width >= 140 && p.height <= 24) {
                const c = Math.max(1, Math.floor(p.width / 160));
                for (let i = 0; i < c; i++) { const lx = p.x + ((i + 0.5) / c) * p.width; this.lamps.push({ x: lx, y: p.y + p.height, amber: (lx % 320) < 160 }); }
            }
        }
    }
    ensurePattern(ctx) {
        if (this.steelPattern) return this.steelPattern;
        const off = document.createElement("canvas"); off.width = 40; off.height = 40;
        const o = off.getContext("2d");
        o.fillStyle = "#101622"; o.fillRect(0, 0, 40, 40);
        o.fillStyle = "rgba(255,255,255,0.018)"; for (let y = 0; y < 40; y += 4) o.fillRect(0, y, 40, 1);
        o.strokeStyle = "rgba(130,165,210,0.055)"; o.beginPath(); o.moveTo(0, 40); o.lineTo(40, 0); o.moveTo(-20, 20); o.lineTo(20, -20); o.moveTo(20, 60); o.lineTo(60, 20); o.stroke();
        o.strokeStyle = "rgba(0,0,0,0.35)"; o.strokeRect(0.5, 0.5, 39, 39);
        o.fillStyle = "rgba(160,195,235,0.08)"; o.fillRect(3, 3, 1.5, 1.5); o.fillRect(35.5, 3, 1.5, 1.5); o.fillRect(3, 35.5, 1.5, 1.5); o.fillRect(35.5, 35.5, 1.5, 1.5);
        this.steelPattern = ctx.createPattern(off, "repeat"); return this.steelPattern;
    }
    buildMergedGeometry() {
        const ps = this.platforms, xS = new Set(), yS = new Set();
        for (const p of ps) { xS.add(p.x); xS.add(p.x + p.width); yS.add(p.y); yS.add(p.y + p.height); }
        const xs = [...xS].sort((a, b) => a - b), ys = [...yS].sort((a, b) => a - b), grid = [];
        for (let ix = 0; ix < xs.length - 1; ix++) {
            grid[ix] = []; const mx = (xs[ix] + xs[ix + 1]) / 2;
            for (let iy = 0; iy < ys.length - 1; iy++) { const my = (ys[iy] + ys[iy + 1]) / 2; grid[ix][iy] = ps.some((p) => mx > p.x && mx < p.x + p.width && my > p.y && my < p.y + p.height); }
        }
        const solid = (ix, iy) => ix >= 0 && ix < xs.length - 1 && iy >= 0 && iy < ys.length - 1 && grid[ix][iy];
        const rT = [], rB = [], rL = [], rR = [];
        for (let iy = 0; iy < ys.length; iy++) for (let ix = 0; ix < xs.length - 1; ix++) { if (!solid(ix, iy - 1) && solid(ix, iy)) rT.push({ x1: xs[ix], x2: xs[ix + 1], y: ys[iy] }); else if (solid(ix, iy - 1) && !solid(ix, iy)) rB.push({ x1: xs[ix], x2: xs[ix + 1], y: ys[iy] }); }
        for (let ix = 0; ix < xs.length; ix++) for (let iy = 0; iy < ys.length - 1; iy++) { if (!solid(ix - 1, iy) && solid(ix, iy)) rL.push({ x: xs[ix], y1: ys[iy], y2: ys[iy + 1] }); else if (solid(ix - 1, iy) && !solid(ix, iy)) rR.push({ x: xs[ix], y1: ys[iy], y2: ys[iy + 1] }); }
        const mH = (es) => { es.sort((a, b) => a.y - b.y || a.x1 - b.x1); const o = []; for (const e of es) { const l = o[o.length - 1]; if (l && l.y === e.y && Math.abs(l.x2 - e.x1) < 0.01) l.x2 = e.x2; else o.push({ ...e }); } return o; };
        const mV = (es) => { es.sort((a, b) => a.x - b.x || a.y1 - b.y1); const o = []; for (const e of es) { const l = o[o.length - 1]; if (l && l.x === e.x && Math.abs(l.y2 - e.y1) < 0.01) l.y2 = e.y2; else o.push({ ...e }); } return o; };
        this.topEdges = mH(rT); this.bottomEdges = mH(rB); this.leftEdges = mV(rL); this.rightEdges = mV(rR);
        this.allOuterEdges = [...this.topEdges.map((e) => ({ x1: e.x1, y1: e.y, x2: e.x2, y2: e.y })), ...this.bottomEdges.map((e) => ({ x1: e.x1, y1: e.y, x2: e.x2, y2: e.y })), ...this.leftEdges.map((e) => ({ x1: e.x, y1: e.y1, x2: e.x, y2: e.y2 })), ...this.rightEdges.map((e) => ({ x1: e.x, y1: e.y1, x2: e.x, y2: e.y2 }))];
    }
}
