import { Config } from "./Config.js";

// ================== UTILS ==================
export class Utils {
    static rand(min, max) { return Math.random() * (max - min) + min; }
    static clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
    static lerp(a, b, t) { return a + (b - a) * t; }
    static damp(cur, target, lambda) { return Utils.lerp(cur, target, 1 - Math.exp(-lambda)); }
    static dist(x1, y1, x2, y2) { return Math.hypot(x2 - x1, y2 - y1); }
    static getAngle(x1, y1, x2, y2) { return Math.atan2(y2 - y1, x2 - x1); }
    static angleDiff(a, b) {
        let d = b - a;
        while (d < -Math.PI) d += Math.PI * 2;
        while (d > Math.PI) d -= Math.PI * 2;
        return d;
    }
    static lerpAngle(a, b, t) { return a + Utils.angleDiff(a, b) * t; }
    static checkAABB(r1, r2) {
        return r1.x < r2.x + r2.width && r1.x + r1.width > r2.x && r1.y < r2.y + r2.height && r1.y + r1.height > r2.y;
    }
    static segmentRectHit(x1, y1, x2, y2, rect) {
        const dx = x2 - x1, dy = y2 - y1;
        let t0 = 0, t1 = 1;
        const clip = (p, q) => {
            if (Math.abs(p) < 1e-8) return q >= 0;
            const r = q / p;
            if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
            else { if (r < t0) return false; if (r < t1) t1 = r; }
            return true;
        };
        if (clip(-dx, x1 - rect.x) && clip(dx, rect.x + rect.width - x1) && clip(-dy, y1 - rect.y) && clip(dy, rect.y + rect.height - y1)) {
            return { t: t0, x: x1 + dx * t0, y: y1 + dy * t0 };
        }
        return null;
    }
    static lineIntersectsRect(p1, p2, rect) { return !!Utils.segmentRectHit(p1.x, p1.y, p2.x, p2.y, rect); }
    static raycastPlatforms(x1, y1, x2, y2, platforms) {
        let best = null;
        for (const plat of platforms) {
            const hit = Utils.segmentRectHit(x1, y1, x2, y2, plat);
            if (hit && (!best || hit.t < best.t)) best = hit;
        }
        return best;
    }
    static raycastWorldEdge(x1, y1, ang) {
        const dx = Math.cos(ang), dy = Math.sin(ang);
        let tMax = 2400;
        if (dx > 1e-5) tMax = Math.min(tMax, (Config.WORLD.WIDTH - x1) / dx);
        else if (dx < -1e-5) tMax = Math.min(tMax, (0 - x1) / dx);
        if (dy > 1e-5) tMax = Math.min(tMax, (Config.WORLD.HEIGHT - y1) / dy);
        else if (dy < -1e-5) tMax = Math.min(tMax, (0 - y1) / dy);
        return { x: x1 + dx * tMax, y: y1 + dy * tMax };
    }
    static findGroundBelow(x, y, maxDist, platforms) {
        let bestY = y + maxDist, found = false;
        for (const p of platforms) {
            if (x >= p.x && x <= p.x + p.width && p.y >= y - 4 && p.y < bestY) { bestY = p.y; found = true; }
        }
        return found ? bestY : null;
    }
    static distToSegment(px, py, x1, y1, x2, y2) {
        const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
        if (l2 < 1e-6) return Math.hypot(px - x1, py - y1);
        const t = Utils.clamp(((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2, 0, 1);
        return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
    }
}
