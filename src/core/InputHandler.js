import { Config } from "./Config.js";

// ================== INPUT (LMB + RMB Hold/Release + Buffering) ==================
export class InputHandler {
    constructor(canvas) {
        this.keys = {}; this.pressBuffers = {}; this.wheelDelta = 0; this.hasInteracted = false;
        this.mouse = { x: 420, y: 260, hasMoved: false, down: false, rightDown: false, pressBuffer: 0, rightPressBuffer: 0, justReleased: false, rightJustReleased: false };
        this.canvas = canvas; this.bufferLife = 7;
        window.addEventListener("keydown", (e) => this._onKeyDown(e), { passive: false });
        window.addEventListener("keyup", (e) => this._onKeyUp(e));
        window.addEventListener("blur", () => { this.keys = {}; this.mouse.down = false; this.mouse.rightDown = false; });
        canvas.addEventListener("mousemove", (e) => this._onMouseMove(e));
        canvas.addEventListener("mousedown", (e) => this._onMouseDown(e));
        window.addEventListener("mouseup", (e) => this._onMouseUp(e));
        canvas.addEventListener("wheel", (e) => { e.preventDefault(); if (Math.abs(e.deltaY) > 4) this.wheelDelta += e.deltaY > 0 ? 1 : -1; }, { passive: false });
        canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    }
    _norm(e) {
        const c = e.code || "";
        if (c.startsWith("Digit") && c.length === 6) return c[5];
        if (c.startsWith("Key") && c.length === 4) return c[3].toLowerCase();
        if (c === "Space") return "space";
        if (c === "ShiftLeft" || c === "ShiftRight") return "shift";
        const k = e.key.toLowerCase();
        return k === " " ? "space" : k;
    }
    _onKeyDown(e) {
        const k = this._norm(e);
        if (k === "space" || k.startsWith("arrow")) e.preventDefault();
        if (!this.keys[k]) this.pressBuffers[k] = this.bufferLife;
        this.keys[k] = true; this.hasInteracted = true;
        if (window.gameInstance && window.gameInstance.sound) window.gameInstance.sound.init();
    }
    _onKeyUp(e) {
        const k = this._norm(e);
        if (k === "shift" && e.shiftKey) return;
        this.keys[k] = false;
    }
    _onMouseMove(e) {
        const r = this.canvas.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
            this.mouse.x = (e.clientX - r.left) * (Config.VIEW.WIDTH / r.width);
            this.mouse.y = (e.clientY - r.top) * (Config.VIEW.HEIGHT / r.height);
            this.mouse.hasMoved = true;
        }
    }
    _onMouseDown(e) {
        this._onMouseMove(e); this.hasInteracted = true;
        if (e.button === 0) { this.mouse.down = true; this.mouse.pressBuffer = this.bufferLife; }
        else if (e.button === 2) { this.mouse.rightDown = true; this.mouse.rightPressBuffer = this.bufferLife; }
        if (window.gameInstance && window.gameInstance.sound) window.gameInstance.sound.init();
    }
    _onMouseUp(e) {
        if (e.button === 0) { if (this.mouse.down) this.mouse.justReleased = true; this.mouse.down = false; }
        else if (e.button === 2) { if (this.mouse.rightDown) this.mouse.rightJustReleased = true; this.mouse.rightDown = false; }
    }
    isDown(k) { return !!this.keys[k]; }
    anyDown(ks) { return ks.some((k) => !!this.keys[k]); }
    isPressed(k) { return (this.pressBuffers[k] || 0) > 0; }
    consumePress(k) { if ((this.pressBuffers[k] || 0) > 0) { this.pressBuffers[k] = 0; return true; } return false; }
    consumeAnyPress(ks) { let hit = false; for (const k of ks) { if ((this.pressBuffers[k] || 0) > 0) { this.pressBuffers[k] = 0; hit = true; } } return hit; }
    isMousePressed() { return this.mouse.pressBuffer > 0; }
    consumeMousePress() { if (this.mouse.pressBuffer > 0) { this.mouse.pressBuffer = 0; return true; } return false; }
    consumeRightPress() { if (this.mouse.rightPressBuffer > 0) { this.mouse.rightPressBuffer = 0; return true; } return false; }
    consumeMouseRelease() { if (this.mouse.justReleased) { this.mouse.justReleased = false; return true; } return false; }
    consumeRightRelease() { if (this.mouse.rightJustReleased) { this.mouse.rightJustReleased = false; return true; } return false; }
    consumeWheel() { const d = this.wheelDelta; this.wheelDelta = 0; return d; }
    tickFrame(inHitstop = false) {
        if (inHitstop) return;
        for (const k in this.pressBuffers) { if (--this.pressBuffers[k] <= 0) delete this.pressBuffers[k]; }
        if (this.mouse.pressBuffer > 0) this.mouse.pressBuffer--;
        if (this.mouse.rightPressBuffer > 0) this.mouse.rightPressBuffer--;
        this.mouse.justReleased = false; this.mouse.rightJustReleased = false;
        this.wheelDelta = 0;
    }
    clearAllBuffers() {
        this.pressBuffers = {}; this.mouse.pressBuffer = 0; this.mouse.rightPressBuffer = 0;
        this.mouse.justReleased = false; this.mouse.rightJustReleased = false; this.wheelDelta = 0;
    }
}
