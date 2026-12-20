import { Config } from "./Config.js";
import { Utils } from "./Utils.js";

// ================== CAMERA ==================
export class Camera {
    constructor() {
        this.x = 0; this.y = 650; this.trauma = 0; this.kickX = 0; this.kickY = 0; this.zoom = 1.0; this.shakeX = 0; this.shakeY = 0; this.shakeRot = 0; this.time = 0;
        this.prevX = this.x; this.prevY = this.y; this.prevKickX = 0; this.prevKickY = 0; this.prevZoom = 1.0; this.prevShakeX = 0; this.prevShakeY = 0; this.prevShakeRot = 0;
    }
    shake(amount) { const a = Utils.clamp(amount / 18, 0.08, 1.0); this.trauma = Math.min(1.0, Math.max(this.trauma, a * 0.92) + a * 0.18); }
    kick(vx, vy) { this.kickX = Utils.clamp(this.kickX + vx, -26, 26); this.kickY = Utils.clamp(this.kickY + vy, -22, 22); }
    punchZoom(a) { this.zoom = Math.max(this.zoom, 1.0 + a); }
    snapTo(t, vw, vh) {
        this.x = Utils.clamp(t.x + t.width / 2 - vw / 2, 0, Config.WORLD.WIDTH - vw);
        this.y = Utils.clamp(t.y + t.height / 2 - vh / 2, 0, Config.WORLD.HEIGHT - vh);
        this.trauma = 0; this.kickX = 0; this.kickY = 0; this.zoom = 1.0; this.shakeX = 0; this.shakeY = 0; this.shakeRot = 0;
        this.prevX = this.x; this.prevY = this.y; this.prevKickX = 0; this.prevKickY = 0; this.prevZoom = 1.0; this.prevShakeX = 0; this.prevShakeY = 0; this.prevShakeRot = 0;
    }
    snapshotPrev() {
        this.prevX = this.x; this.prevY = this.y;
        this.prevKickX = this.kickX; this.prevKickY = this.kickY; this.prevZoom = this.zoom;
        this.prevShakeX = this.shakeX; this.prevShakeY = this.shakeY; this.prevShakeRot = this.shakeRot;
    }
    update(target, mouse, vw, vh, inHitstop = false, chronoActive = false) {
        this.snapshotPrev();
        this.time++;
        let lx = 0, ly = 0;
        if (mouse && mouse.hasMoved) {
            lx = ((mouse.x - vw / 2) / (vw / 2)) * (chronoActive ? 80 : 58);
            ly = ((mouse.y - vh / 2) / (vh / 2)) * (chronoActive ? 48 : 34);
        }
        lx += Utils.clamp(target.dx * 4.8, -36, 36);
        ly += Utils.clamp(target.dy * 2.0, -20, 20);
        const dx = Utils.clamp(target.x + target.width / 2 + lx - vw / 2, 0, Config.WORLD.WIDTH - vw);
        const dy = Utils.clamp(target.y + target.height / 2 + ly - vh / 2, 0, Config.WORLD.HEIGHT - vh);
        if (!inHitstop) { this.x = Utils.damp(this.x, dx, 0.13); this.y = Utils.damp(this.y, dy, 0.12); }
        this.kickX = Utils.damp(this.kickX, 0, 0.22); this.kickY = Utils.damp(this.kickY, 0, 0.22);
        this.zoom = Utils.damp(this.zoom, chronoActive ? 1.045 : 1.0, inHitstop ? 0.06 : 0.15);
        if (this.trauma > 0) {
            const mag = this.trauma * this.trauma, s = inHitstop ? 0.45 : 1.0;
            this.shakeX = (Math.sin(this.time * 1.91) * 0.6 + Utils.rand(-0.55, 0.55)) * 13 * mag * s;
            this.shakeY = (Math.cos(this.time * 2.37) * 0.6 + Utils.rand(-0.55, 0.55)) * 10 * mag * s;
            this.shakeRot = Math.sin(this.time * 1.73) * 0.012 * mag * s;
            this.trauma = Math.max(0, this.trauma - (inHitstop ? 0.015 : 0.045));
        } else { this.shakeX = 0; this.shakeY = 0; this.shakeRot = 0; }
    }
    get renderX() { return this.x + this.kickX + this.shakeX; }
    get renderY() { return this.y + this.kickY + this.shakeY; }
}
