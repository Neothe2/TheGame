import { Config } from "../core/Config.js";
import { Utils } from "../core/Utils.js";
import { Actor } from "./Entity.js";
import { Uzi } from "../combat/weapons/Uzi.js";
import { Shotgun } from "../combat/weapons/Shotgun.js";
import { Railgun } from "../combat/weapons/Railgun.js";
import { EnergyFist } from "../combat/abilities/EnergyFist.js";
import { BladeUltimate } from "../combat/abilities/BladeUltimate.js";
import { MalevolentShrine } from "../combat/abilities/MalevolentShrine.js";

// ================== PLAYER ==================
export class Player extends Actor {
    constructor() {
        super(100, 900, 24, 24, Config.COLORS.PLAYER, 100);
        this.hasEyes = true; this.eyeColor = Config.COLORS.PLAYER_EYES;
        this.wallJumpsMax = 3; this.wallJumps = 3; this.maxDashes = 2;
        this.hasFloorDash = true; this.hasCooldownDash = true;
        this.cooldownDashTimer = 0; this.cooldownDashMax = 66;
        this.dashFrameTimer = 0; this.dashDir = { x: 0, y: 0 };
        this.coyoteTimer = 0; this.wallCoyoteTimer = 0; this.lastWallDir = null; this.wallJumpLockTimer = 0;
        this.iframeTimer = 0; this.hurtIframeTimer = 0; this.overdriveTimer = 0;
        this.wasOnGround = false; this.prevDy = 0; this.blinkTimer = 140; this.runDustTimer = 0; this.wallSparkTimer = 0;
        this.chronoMax = 110; this.chronoEnergy = 110;
        this.scarf = []; for (let i = 0; i < 6; i++) this.scarf.push({ x: this.x + 12 - i * 4, y: this.y + 10 });
        // Starting roster: 1 ARC, 2 SHOT, 3 RAIL (Sword is G Ultimate!)
        this.weapons = [new Uzi(), new Shotgun(), new Railgun()];
        this.weaponIndex = 0; this.currentWeapon = this.weapons[0];
        this.fist = new EnergyFist(this);
        this.bladeUlt = new BladeUltimate(this);
        this.shrine = new MalevolentShrine(this);
    }
    get dashes() { return (this.hasFloorDash ? 1 : 0) + (this.hasCooldownDash ? 1 : 0); }
    heal(amount, ctxObj = null) {
        if (this.isDead || amount <= 0) return;
        const before = this.health;
        this.health = Math.min(this.maxHealth, this.health + amount);
        if (ctxObj && this.health > before + 3) ctxObj.particles.emitDirectionalSparks(this.x + 12, this.y + 12, -Math.PI / 2, "#4ef595", 4, 0.8, 4.5);
    }
    takeDamage(amount) {
        if (this.iframeTimer > 0 || this.hurtIframeTimer > 0 || this.isDashing || this.isDead) return false;
        const actual = this.overdriveTimer > 0 ? Math.round(amount * 0.55) : amount;
        super.takeDamage(actual);
        this.hurtIframeTimer = 30; this.hitFlashTimer = 6; this.scaleX = 1.3; this.scaleY = 0.74;
        const g = window.gameInstance;
        if (g) { g.sound.playHurt(); g.camera.shake(10); g.hurtFlash = Math.min(0.6, g.hurtFlash + 0.42); }
        return false;
    }
    _swapWeapon(index, ctxObj) {
        if (this.bladeUlt.isActive) return; // Locked to Volt Katana during 10s ult!
        const next = ((index % this.weapons.length) + this.weapons.length) % this.weapons.length;
        if (next === this.weaponIndex) return;
        if (this.currentWeapon instanceof Shotgun) this.currentWeapon.cancelCharge();
        if (this.currentWeapon instanceof Railgun) this.currentWeapon.cancelWindup();
        this.weaponIndex = next;
        this.currentWeapon = this.weapons[next];
        if (this.currentWeapon.cooldownTimer > 0 && !(this.currentWeapon instanceof Railgun)) {
            this.currentWeapon.cooldownTimer = Math.min(this.currentWeapon.cooldownTimer, 4);
        }
        ctxObj.game.sound.playWeaponSwap();
        this.scaleX = 1.1; this.scaleY = 0.92;
    }
    _updateScarf(time, ts) {
        const ds = this.facing === "right" ? -1 : 1;
        this.scarf[0].x = this.x + 12 + ds * 6; this.scarf[0].y = this.y + 8;
        const segLen = this.isDashing ? 7.5 : 5.5;
        for (let i = 1; i < this.scarf.length; i++) {
            const prev = this.scarf[i - 1], n = this.scarf[i];
            n.x += (ds * 0.55 + Math.sin(time * 0.16 + i * 0.9) * 0.35) * ts;
            n.y += (0.22 + Math.cos(time * 0.19 + i * 0.8) * 0.32) * ts;
            const vx = n.x - prev.x, vy = n.y - prev.y, d = Math.hypot(vx, vy) || 0.001;
            if (d > segLen) { n.x = prev.x + (vx / d) * segLen; n.y = prev.y + (vy / d) * segLen; }
        }
    }
    update(ctxObj, ts) {
        if (this.isDead) return;
        if (this.iframeTimer > 0) this.iframeTimer--;
        if (this.hurtIframeTimer > 0) this.hurtIframeTimer--;
        if (this.overdriveTimer > 0) this.overdriveTimer--;
        if (this.wallJumpLockTimer > 0) this.wallJumpLockTimer--;
        this.blinkTimer--; if (this.blinkTimer < -6) this.blinkTimer = Math.floor(Utils.rand(110, 220));
        if (!(this.currentWeapon instanceof Shotgun && this.currentWeapon.isCharging)) {
            this.chronoEnergy = Math.min(this.chronoMax, this.chronoEnergy + 0.62);
        }

        this.updateAnimation(ts);
        this._handleInput(ctxObj);
        this._handlePhysics(ctxObj, ts);
        this._updateScarf(ctxObj.game.time, ts);
        this._checkWorldBounds();
        this.checkDeathAndRespawn(ctxObj);

        for (const w of this.weapons) w.update(ctxObj, this, w === this.currentWeapon ? Math.max(0.55, ts) : ts);
        this.bladeUlt.update(ctxObj, Math.max(0.6, ts));
        this.shrine.update(ctxObj, ts);

        if (!this.hasCooldownDash) {
            this.cooldownDashTimer--;
            if (this.cooldownDashTimer <= 0) {
                this.hasCooldownDash = true; this.cooldownDashTimer = 0;
                ctxObj.particles.emitShockwave(this.x + 12, this.y + 12, 26, Config.COLORS.DASH_ACTIVE, 0.14);
            }
        }
    }
    checkDeathAndRespawn(ctxObj) {
        if (this.health <= 0 && !this.isDead) {
            this.isDead = true; this.health = 0;
            const cx = this.x + 12, cy = this.y + 12;
            ctxObj.particles.emitExplosion(cx, cy, Config.COLORS.PLAYER, 28, 1.4);
            ctxObj.particles.emitShards(cx, cy, Config.COLORS.PLAYER, 14, this.dx, this.dy);
            ctxObj.particles.emitShockwave(cx, cy, 120, Config.COLORS.PLAYER, 0.05);
            ctxObj.camera.shake(20); ctxObj.game.triggerImpact(10, cx, cy, 0, "death");
            ctxObj.game.sound.playExplosion(1.3); ctxObj.game.onPlayerDeath();
        }
    }
    _handleInput(ctxObj) {
        const input = ctxObj.input;
        if (input.consumePress("g")) this.bladeUlt.activate(ctxObj);
        if (input.consumePress("h")) this.shrine.activate(ctxObj);

        if (!this.bladeUlt.isActive) {
            if (input.consumePress("e")) this._swapWeapon(this.weaponIndex + 1, ctxObj);
            if (input.consumePress("q")) this._swapWeapon(this.weaponIndex - 1, ctxObj);
            const wd = input.consumeWheel(); if (wd !== 0) this._swapWeapon(this.weaponIndex + wd, ctxObj);
            if (input.consumePress("1")) this._swapWeapon(0, ctxObj);
            if (input.consumePress("2")) this._swapWeapon(1, ctxObj);
            if (input.consumePress("3")) this._swapWeapon(2, ctxObj);
        } else {
            input.consumeWheel();
        }

        // Energy Fist (RMB) always available!
        this.fist.handleInput(ctxObj);

        if (input.mouse.hasMoved && Math.abs(this.dx) < 0.6 && !this.isDashing) {
            this.facing = (input.mouse.x + ctxObj.camera.renderX) >= this.x + 12 ? "right" : "left";
        }
        if (this.onGround) this.coyoteTimer = Config.PHYSICS.COYOTE_FRAMES; else if (this.coyoteTimer > 0) this.coyoteTimer--;
        if (this.onWall && !this.onGround) { this.wallCoyoteTimer = Config.PHYSICS.WALL_COYOTE_FRAMES; this.lastWallDir = this.onWall; } else if (this.wallCoyoteTimer > 0) this.wallCoyoteTimer--;
        if (!input.anyDown(["w", "space", "arrowup"]) && this.dy < -3.2 && !this.isDashing) this.dy *= Config.PHYSICS.JUMP_CUTOFF;
        if ((input.isPressed("shift") || input.isPressed("k")) && this.dashes > 0 && !this.isDashing) { input.consumeAnyPress(["shift", "k"]); this._startDash(ctxObj, input); }

        if (this.currentWeapon instanceof Shotgun) {
            this.currentWeapon.handleCharge(ctxObj, this);
        } else if (this.currentWeapon instanceof Railgun) {
            this.currentWeapon.handleInput(ctxObj, this);
        } else if (this.currentWeapon) {
            const fire = this.currentWeapon.isAuto ? input.mouse.down : input.isMousePressed();
            if (fire && this.currentWeapon.canAttack()) { if (!this.currentWeapon.isAuto) input.consumeMousePress(); this.currentWeapon.attack(ctxObj, this); }
        }
    }
    _startDash(ctxObj, input) {
        this.isDashing = true; this.dashFrameTimer = Config.PHYSICS.DASH_DURATION;
        if (this.hasFloorDash) this.hasFloorDash = false;
        else if (this.hasCooldownDash) { this.hasCooldownDash = false; this.cooldownDashTimer = this.cooldownDashMax; }
        let dx = 0, dy = 0;
        if (input.anyDown(["w", "arrowup"])) dy = -1; if (input.anyDown(["s", "arrowdown"])) dy = 1;
        if (input.anyDown(["a", "arrowleft"])) dx = -1; if (input.anyDown(["d", "arrowright"])) dx = 1;
        if (dx === 0 && dy === 0) dx = this.facing === "left" ? -1 : 1;
        const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
        if (dx !== 0) this.facing = dx > 0 ? "right" : "left";
        const spd = Config.PHYSICS.DASH_SPEED * (this.overdriveTimer > 0 ? 1.12 : 1.0);
        this.dashDir = { x: dx, y: dy }; this.dx = dx * spd; this.dy = dy * spd;
        this.scaleX = Math.abs(dx) >= Math.abs(dy) ? 1.48 : 0.68;
        this.scaleY = Math.abs(dx) >= Math.abs(dy) ? 0.68 : 1.48;
        const col = this.overdriveTimer > 0 ? "#ffe64d" : "#48e8f5";
        ctxObj.camera.shake(3.5); ctxObj.camera.kick(dx * 4.5, dy * 3);
        ctxObj.particles.emitShockwave(this.x + 12, this.y + 12, 36, col, 0.13);
        ctxObj.particles.emitDirectionalSparks(this.x + 12, this.y + 12, Math.atan2(-dy, -dx), col, 7, 0.55, 6);
        ctxObj.particles.emitGhost(this, col, this.tilt);
        ctxObj.game.sound.playDash();
    }
    _handlePhysics(ctxObj, ts) {
        const input = ctxObj.input;
        const jp = input.isPressed("w") || input.isPressed("space") || input.isPressed("arrowup");
        if (this.isDashing) {
            this.dashFrameTimer -= Math.max(0.5, ts);
            const spd = Config.PHYSICS.DASH_SPEED * (this.overdriveTimer > 0 ? 1.12 : 1.0);
            this.dx = this.dashDir.x * spd; this.dy = this.dashDir.y * spd;
            ctxObj.particles.emitGhost(this, this.overdriveTimer > 0 ? "#ffe64d" : "#48e8f5", this.tilt);
            if (jp && (this.onGround || this.coyoteTimer > 0)) {
                this.isDashing = false; this.dy = Config.PHYSICS.JUMP_POWER * 0.92;
                this.dx = (this.dashDir.x !== 0 ? Math.sign(this.dashDir.x) : (this.facing === "right" ? 1 : -1)) * 10.2;
                this.scaleX = 0.72; this.scaleY = 1.36; this.coyoteTimer = 0;
                input.consumeAnyPress(["w", "space", "arrowup"]);
                ctxObj.particles.emitDust(this.x + 12, this.y + 24, 6); ctxObj.game.sound.playJump(false);
                ctxObj.physics.resolveCollisions(this, ts); return;
            }
            if (this.dashFrameTimer <= 0) { this.isDashing = false; this.dx *= 0.64; this.dy *= 0.44; }
            ctxObj.physics.resolveCollisions(this, ts);
            if (this.onGround && !this.isDashing) { this.hasFloorDash = true; this.wallJumps = this.wallJumpsMax; }
            return;
        }
        const l = input.anyDown(["a", "arrowleft"]), r = input.anyDown(["d", "arrowright"]);
        const dir = (l && !r) ? -1 : ((r && !l) ? 1 : 0);
        if (dir !== 0) this.facing = dir > 0 ? "right" : "left";
        const cap = Config.PHYSICS.RUN_SPEED * (this.overdriveTimer > 0 || this.bladeUlt.isActive ? 1.25 : 1.0);
        if (this.wallJumpLockTimer <= 0) {
            if (dir !== 0) {
                const rev = Math.sign(this.dx) !== 0 && Math.sign(this.dx) !== dir;
                const a = this.onGround ? (rev ? Config.PHYSICS.GROUND_TURN_ACCEL : Config.PHYSICS.GROUND_ACCEL) : Config.PHYSICS.AIR_ACCEL;
                if (Math.abs(this.dx) > cap && Math.sign(this.dx) === dir) this.dx *= Math.pow(this.onGround ? Config.PHYSICS.GROUND_FRICTION : Config.PHYSICS.AIR_RESISTANCE, ts);
                else { this.dx += dir * a * ts; if (Math.abs(this.dx) > cap && Math.sign(this.dx) === dir) this.dx = dir * cap; }
            } else ctxObj.physics.applyFriction(this, ts);
        } else this.dx *= Math.pow(0.96, ts);

        this.tilt = Utils.lerp(this.tilt, Utils.clamp(this.dx * 0.022, -0.15, 0.15), 0.25);
        if (jp) {
            if (this.coyoteTimer > 0) { this._jump(ctxObj, false); this.coyoteTimer = 0; input.consumeAnyPress(["w", "space", "arrowup"]); }
            else if (this.wallCoyoteTimer > 0 && this.wallJumps > 0 && this.lastWallDir) { this._jump(ctxObj, true, this.lastWallDir); this.wallCoyoteTimer = 0; input.consumeAnyPress(["w", "space", "arrowup"]); }
        }
        this.wasOnGround = this.onGround; this.prevDy = this.dy;
        ctxObj.physics.applyGravity(this, input.anyDown(["s", "arrowdown"]), ts);
        ctxObj.physics.resolveCollisions(this, ts);
        if (this.onGround && !this.wasOnGround && this.prevDy > 3.5) {
            const imp = Utils.clamp(this.prevDy / 15, 0.2, 1.0);
            this.scaleX = 1 + imp * 0.36; this.scaleY = 1 - imp * 0.3;
            ctxObj.particles.emitDust(this.x + 12, this.y + 24, Math.round(4 + imp * 6));
            if (imp > 0.55) ctxObj.camera.kick(0, imp * 3.5);
            ctxObj.game.sound.playLand(imp);
        }
        if (this.onGround && Math.abs(this.dx) > 3.2 && ++this.runDustTimer % 9 === 0) ctxObj.particles.emitDust(this.x + 12 - Math.sign(this.dx) * 8, this.y + 24, 1, -Math.sign(this.dx));
        if (this.onWall && !this.onGround && this.dy > 0.6 && ++this.wallSparkTimer % 4 === 0) ctxObj.particles.emitDust(this.onWall === "left" ? this.x : this.x + 24, this.y + 14, 1, this.onWall === "left" ? 1 : -1);
        if (this.onGround) { this.wallJumps = this.wallJumpsMax; this.hasFloorDash = true; }
        if (this.overdriveTimer > 0) { this.hasFloorDash = true; this.hasCooldownDash = true; }
    }
    _jump(ctxObj, isWall, wallDir = null) {
        if (isWall) {
            const s = wallDir || this.onWall;
            this.dy = Config.PHYSICS.JUMP_POWER * 1.02; this.dx = s === "left" ? 7.6 : -7.6;
            this.wallJumps--; this.wallJumpLockTimer = 6; this.facing = s === "left" ? "right" : "left";
            ctxObj.particles.emitDust(s === "left" ? this.x : this.x + 24, this.y + 12, 6, s === "left" ? 1 : -1);
        } else {
            this.dy = Config.PHYSICS.JUMP_POWER;
            ctxObj.particles.emitDust(this.x + 12, this.y + 24, 6);
        }
        this.scaleX = 0.66; this.scaleY = 1.38; ctxObj.game.sound.playJump(isWall);
    }
    _checkWorldBounds() { if (this.y > Config.WORLD.HEIGHT + 100) this.health = 0; }
}
