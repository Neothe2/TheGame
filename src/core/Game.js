import { Config } from "./Config.js";
import { Utils } from "./Utils.js";
import { InputHandler } from "./InputHandler.js";
import { Camera } from "./Camera.js";
import { SoundSystem } from "../engine/AudioSystem.js";
import { ParticleSystem } from "../engine/ParticleSystem.js";
import { PhysicsSystem } from "../engine/PhysicsSystem.js";
import { CyberpunkBackdrop } from "../engine/Backdrop.js";
import { RenderSystem } from "../engine/RenderSystem.js";
import { UIManager } from "../ui/UIManager.js";
import { Level } from "../world/Level.js";
import { BulletManager } from "../entities/Bullet.js";
import { Player } from "../entities/Player.js";
import { Shotgun } from "../combat/weapons/Shotgun.js";
import { Railgun } from "../combat/weapons/Railgun.js";
import { StyleSystem } from "../combat/StyleSystem.js";
import { createGameMode } from "../modes/index.js";

// ================== MAIN GAME ENGINE ==================
export class Game {
    constructor(options = {}) {
        this.container = document.getElementById("game-container");
        this.canvas = document.getElementById("game"); this.ctx = this.canvas.getContext("2d");
        window.gameInstance = this;
        this.dpr = 1; this._handleResize(); window.addEventListener("resize", () => this._handleResize());
        this.sound = new SoundSystem(); this.input = new InputHandler(this.canvas);
        this.camera = new Camera(); this.particles = new ParticleSystem();
        this.level = new Level(); this.physics = new PhysicsSystem(this.level);
        this.renderer = new RenderSystem(this.ctx, this.camera);
        this.bulletManager = new BulletManager(); this.backdrop = new CyberpunkBackdrop();
        this.ui = new UIManager(); this.styleSystem = new StyleSystem();
        this.modeId = options.mode || "wave";
        this.mode = createGameMode(this.modeId, this);
        this.waveManager = this.mode;
        this.time = 0; this.timeScale = 1.0; this.isChronoActive = false;
        this.freezeFrames = 0; this.hitstopFrames = 0; this.impactData = null;
        this.hurtFlash = 0; this.flashAlpha = 0; this.flashColor = "#fff";
        this.crosshairBloom = 0; this.hitmarkerTimer = 0; this.hitmarkerHeavy = false;
        this.isGameOver = false; this.stats = { kills: 0, shotsFired: 0 };
        this.fixedStepMs = 1000 / 60; this.maxElapsedMs = 250; this.maxSubSteps = 15;
        this.accumulator = 0; this.lastFrameTime = null;
        document.addEventListener("visibilitychange", () => { this.lastFrameTime = null; this.accumulator = 0; });
        this.reset();
        this.loop = this.loop.bind(this); requestAnimationFrame(this.loop);
    }
    _handleResize() {
        this.dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.canvas.width = Config.VIEW.WIDTH * this.dpr; this.canvas.height = Config.VIEW.HEIGHT * this.dpr;
        const pop = window.innerWidth === 800 && window.innerHeight === 450;
        if (this.container && !pop) this.container.style.transform = `scale(${Math.min(window.innerWidth / 800, window.innerHeight / 450).toFixed(4)})`;
        else if (this.container) this.container.style.transform = "";
    }
    toggleAudio() { const s = this.sound.toggle(); if (s && !this.sound.initialized) this.sound.init(); }
    triggerHitmarker(heavy = false) { this.hitmarkerTimer = heavy ? 11 : 7; this.hitmarkerHeavy = heavy; }
    triggerImpact(frames, wx, wy, ang = -0.35, mode = "katana") {
        this.hitstopFrames = Math.max(this.hitstopFrames, frames);
        this.impactData = { frame: frames, maxFrame: frames, screenX: Utils.clamp(wx - this.camera.renderX, 60, 740), screenY: Utils.clamp(wy - this.camera.renderY, 60, 390), angle: ang, mode };
    }
    onEnemyKilled(enemy, ctxObj, killWeapon = null) {
        this.stats.kills++;
        let pts = 120, label = "", heavy = false, healBase = 8;
        switch (enemy.typeName) {
            case "grunt": pts = 130; break;
            case "drone": pts = 200; healBase = 10; break;
            case "juggernaut": pts = 450; label = "SHATTERED"; heavy = true; healBase = 18; ctxObj.camera.shake(12); break;
            case "phantom": pts = 380; label = "EXORCISED"; heavy = true; healBase = 14; break;
            case "skitterer": pts = 160; break;
            case "boss": pts = 5000; label = "ANNIHILATED"; heavy = true; healBase = 40; ctxObj.camera.shake(26); break;
        }
        if (!this.player.onGround) { pts += 60; label = label ? `${label} AIR` : "AIR"; }
        if (killWeapon) this.styleSystem.onWeaponKill(killWeapon);
        const fi = this.styleSystem.getFreshInfo(killWeapon);
        this.player.heal(healBase + fi.heal + (killWeapon === "blade" || killWeapon === "fist" ? 4 : 0), ctxObj);
        this.player.chronoEnergy = Math.min(this.player.chronoMax, this.player.chronoEnergy + (heavy ? 50 : 28));
        this.styleSystem.addPoints(pts, label || null, ctxObj, enemy.x + enemy.width / 2, enemy.y, killWeapon);
        this.triggerHitmarker(true);
        if (enemy.typeName !== "skitterer" && enemy.typeName !== "boss") this.sound.playKillCrunch(heavy);
        if (this.mode.onEnemyKilled) this.mode.onEnemyKilled(enemy, ctxObj, killWeapon);
    }
    onPlayerDeath() {
        this.mode.onPlayerDeath();
    }
    reset() {
        this.isGameOver = false; this.stats.kills = 0; this.stats.shotsFired = 0;
        this.timeScale = 1.0; this.isChronoActive = false;
        this.freezeFrames = 0; this.hitstopFrames = 0; this.impactData = null;
        this.hurtFlash = 0; this.flashAlpha = 0; this.crosshairBloom = 0; this.hitmarkerTimer = 0;
        this.accumulator = 0;
        this.player = new Player(); this.enemies = [];
        this.bulletManager.bullets = []; this.healthPackets = [];
        this.particles.reset(); this.input.clearAllBuffers();
        this.camera.snapTo(this.player, 800, 450);
        this.styleSystem.reset(); this.waveManager.reset();
        this.ui.init(this.player.wallJumpsMax); this.mode.start();
    }
    get context() {
        return { input: this.input, camera: this.camera, particles: this.particles, level: this.level, physics: this.physics, bulletManager: this.bulletManager, game: this, sound: this.sound };
    }
    _syncPrevPositions() {
        if (this.player) { this.player.prevX = this.player.x; this.player.prevY = this.player.y; }
        for (let i = 0; i < this.enemies.length; i++) { const e = this.enemies[i]; e.prevX = e.x; e.prevY = e.y; }
        for (let i = 0; i < this.healthPackets.length; i++) { const hp = this.healthPackets[i]; hp.prevX = hp.x; hp.prevY = hp.y; }
        for (let i = 0; i < this.bulletManager.bullets.length; i++) { const b = this.bulletManager.bullets[i]; b.prevX = b.x; b.prevY = b.y; }
    }
    updateStep() {
        this.time++;
        if (this.input.consumePress("r")) { this.reset(); return; }
        if (this.input.consumePress("p")) this.toggleAudio();

        // Slow time on BOTH Shotgun hold (2) AND Railcannon windup (3)!
        const shotSlow = this.player && !this.player.isDead && this.player.currentWeapon instanceof Shotgun && this.player.currentWeapon.isCharging;
        const railSlow = this.player && !this.player.isDead && this.player.currentWeapon instanceof Railgun && this.player.currentWeapon.windupTimer > 0;
        this.isChronoActive = !!(shotSlow || railSlow);
        this.timeScale = Utils.lerp(this.timeScale, this.isChronoActive ? 0.22 : 1.0, 0.28);
        this.sound.setTimeScale(this.timeScale);
        const ts = this.timeScale;

        if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - 0.025);
        if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - 0.04);
        if (this.crosshairBloom > 0) this.crosshairBloom = Math.max(0, this.crosshairBloom - 1.25);
        if (this.hitmarkerTimer > 0) this.hitmarkerTimer--;

        if (this.hitstopFrames > 0) {
            this._syncPrevPositions();
            this.hitstopFrames--;
            if (this.impactData) this.impactData.frame = this.hitstopFrames;
            this.camera.update(this.player, this.input.mouse, 800, 450, true, this.isChronoActive);
            this.particles.update(this.context, true, ts);
            this.ui.update(this.player, this);
            this.input.tickFrame(true);
            if (this.hitstopFrames === 0) this.impactData = null;
            return;
        }
        if (this.freezeFrames > 0) {
            this._syncPrevPositions();
            this.freezeFrames--;
            this.camera.update(this.player, this.input.mouse, 800, 450, true, this.isChronoActive);
            this.input.tickFrame(true);
            return;
        }
        if (this.input.consumePress("n")) for (const e of this.enemies) e.takeDamage(99999);

        // Snapshot previous-step positions for frame-rate-independent render interpolation
        if (this.player) { this.player.prevX = this.player.x; this.player.prevY = this.player.y; }
        for (let i = 0; i < this.enemies.length; i++) { const e = this.enemies[i]; e.prevX = e.x; e.prevY = e.y; }
        for (let i = 0; i < this.healthPackets.length; i++) { const hp = this.healthPackets[i]; hp.prevX = hp.x; hp.prevY = hp.y; }

        this.camera.update(this.player, this.input.mouse, 800, 450, false, this.isChronoActive);
        this.backdrop.update(false, ts);
        this.particles.update(this.context, false, ts);
        if (!this.player.isDead) this.player.update(this.context, ts);
        for (let i = this.enemies.length - 1; i >= 0; i--) { const e = this.enemies[i]; e.update(this.context, ts); if (e.markedForDeletion) this.enemies.splice(i, 1); }
        for (let i = this.healthPackets.length - 1; i >= 0; i--) { const hp = this.healthPackets[i]; hp.update(this.context, ts); if (hp.markedForDeletion) this.healthPackets.splice(i, 1); }
        this.bulletManager.update(this.context, ts);
        this.physics.resolveEntitySeparation([this.player, ...this.enemies], ts);
        this.mode.update(this.context, ts);
        this.styleSystem.update();
        this.ui.update(this.player, this);
        this.input.tickFrame(false);
    }
    draw(alpha = 1) {
        const ctx = this.ctx, w = 800, h = 450, isHitstop = this.hitstopFrames > 0;
        const mode = this.impactData ? this.impactData.mode : "katana";
        const shrineOn = this.player && this.player.shrine && this.player.shrine.isActive;
        const useInterp = !isHitstop && alpha < 0.999;
        const saved = [];
        const cam = this.camera;
        const savedCam = useInterp ? {
            x: cam.x, y: cam.y, kickX: cam.kickX, kickY: cam.kickY,
            zoom: cam.zoom, shakeX: cam.shakeX, shakeY: cam.shakeY, shakeRot: cam.shakeRot
        } : null;
        if (useInterp) {
            const cdx = cam.x - cam.prevX, cdy = cam.y - cam.prevY;
            if (cdx * cdx + cdy * cdy <= 160 * 160) {
                cam.x = cam.prevX + cdx * alpha;
                cam.y = cam.prevY + cdy * alpha;
            }
            cam.kickX = cam.prevKickX + (cam.kickX - cam.prevKickX) * alpha;
            cam.kickY = cam.prevKickY + (cam.kickY - cam.prevKickY) * alpha;
            cam.zoom = cam.prevZoom + (cam.zoom - cam.prevZoom) * alpha;
            cam.shakeX = cam.prevShakeX + (cam.shakeX - cam.prevShakeX) * alpha;
            cam.shakeY = cam.prevShakeY + (cam.shakeY - cam.prevShakeY) * alpha;
            cam.shakeRot = cam.prevShakeRot + (cam.shakeRot - cam.prevShakeRot) * alpha;

            const interpObj = (o) => {
                if (!o || o.prevX === undefined) return;
                const dx = o.x - o.prevX, dy = o.y - o.prevY;
                if (dx * dx + dy * dy <= 96 * 96) {
                    saved.push(o, o.x, o.y);
                    o.x = o.prevX + dx * alpha;
                    o.y = o.prevY + dy * alpha;
                }
            };
            interpObj(this.player);
            for (let i = 0; i < this.enemies.length; i++) interpObj(this.enemies[i]);
            for (let i = 0; i < this.healthPackets.length; i++) interpObj(this.healthPackets[i]);
            for (let i = 0; i < this.bulletManager.bullets.length; i++) interpObj(this.bulletManager.bullets[i]);
        }
        try {
            ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
            this.backdrop.draw(ctx, this.camera, w, h, isHitstop, mode, shrineOn, this.impactData);
            this.renderer.begin(w, h);
            this.renderer.drawLevel(this.level, isHitstop);
            if (!isHitstop) this.particles.drawDecals(ctx);
            this.player.shrine.draw(ctx, isHitstop);
            const pc = { x: this.player.x + 12, y: this.player.y + 12 };
            const aimW = this.input.mouse.hasMoved ? { x: this.input.mouse.x + this.camera.renderX, y: this.input.mouse.y + this.camera.renderY } : { x: pc.x + (this.player.facing === "right" ? 120 : -120), y: pc.y };
            if (!isHitstop) for (const hp of this.healthPackets) hp.draw(ctx);
            for (const e of this.enemies) this.renderer.drawEntity(e, pc, this.level.platforms, isHitstop);
            if (!this.player.isDead) this.renderer.drawEntity(this.player, aimW, this.level.platforms, isHitstop);
            this.particles.draw(ctx, isHitstop);
            this.bulletManager.draw(this.renderer, isHitstop);
            this.renderer.end();
            this.backdrop.drawPostOverlay(ctx, w, h, isHitstop, this.hurtFlash, this.flashAlpha, this.flashColor, this.player && this.player.overdriveTimer > 0, this.isChronoActive, this.player && this.player.bladeUlt.isActive, this.impactData);
            if (!isHitstop) {
                this.renderer.drawOffscreenIndicators(this.enemies, w, h);
                this.renderer.drawCursor(this.input.mouse, this.player, this.crosshairBloom, this.hitmarkerTimer, this.hitmarkerHeavy);
            }
        } finally {
            if (savedCam) {
                cam.x = savedCam.x; cam.y = savedCam.y;
                cam.kickX = savedCam.kickX; cam.kickY = savedCam.kickY;
                cam.zoom = savedCam.zoom;
                cam.shakeX = savedCam.shakeX; cam.shakeY = savedCam.shakeY; cam.shakeRot = savedCam.shakeRot;
            }
            for (let i = saved.length - 3; i >= 0; i -= 3) {
                saved[i].x = saved[i + 1];
                saved[i].y = saved[i + 2];
            }
        }
    }
    loop(now) {
        if (this.lastFrameTime === null) {
            this.lastFrameTime = now;
            this.draw(1);
            requestAnimationFrame(this.loop);
            return;
        }
        const elapsed = Math.min(this.maxElapsedMs, Math.max(0, now - this.lastFrameTime));
        this.lastFrameTime = now;
        this.accumulator += elapsed;

        let steps = 0;
        while (this.accumulator >= this.fixedStepMs && steps < this.maxSubSteps) {
            this.updateStep();
            this.accumulator -= this.fixedStepMs;
            steps++;
        }
        // Drop excess time debt if we hit the stall safety cap so the loop can't spiral
        if (steps >= this.maxSubSteps && this.accumulator >= this.fixedStepMs) {
            this.accumulator = 0;
        }
        const alpha = this.hitstopFrames > 0 ? 1 : Utils.clamp(this.accumulator / this.fixedStepMs, 0, 1);
        this.draw(alpha);
        requestAnimationFrame(this.loop);
    }
}
