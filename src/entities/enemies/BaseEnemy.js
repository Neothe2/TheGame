import { Config } from "../../core/Config.js";
import { Utils } from "../../core/Utils.js";
import { Actor } from "../Entity.js";
import { HealthPacket, OverdrivePacket } from "../Pickups.js";

// ================== ENEMIES ==================
export class BaseEnemy extends Actor {
    constructor(x, y, w, h, color, health, typeName = "grunt") {
        super(x, y, w, h, color, health);
        this.typeName = typeName; this.hasEyes = true; this.eyeColor = "#24030c"; this.showHealthBar = true;
        this.spawnDelay = 28; this.spawnMax = 28;
        this.shootTimer = 28 + Math.random() * 24; this.moveDir = 0; this.jumpCooldown = 0;
        this.telegraphTimer = 0; this.speedMult = 0.65; this.isFlying = false; this.wasOnGround = false;
        this.voltStacks = 0; this.voltMarkTimer = 0; this.staggerTimer = 0;
        this.shield = 0; this.maxShield = 0; this.shieldBreakTimer = 0;
    }
    triggerOverload(ctxObj) {
        this.voltMarkTimer = 0; this.voltStacks = 0;
        const cx = this.x + this.width / 2, cy = this.y + this.height / 2;
        ctxObj.particles.emitShockwave(cx, cy, 120, "#48e8f5", 0.085);
        ctxObj.particles.emitExplosion(cx, cy, "#72f5ff", 16, 1.3);
        ctxObj.game.sound.playOverload();
        ctxObj.game.styleSystem.addPoints(160, "OVERLOAD!", ctxObj, cx, this.y - 12, "uzi");
        ctxObj.game.player.heal(8, ctxObj); ctxObj.camera.shake(7);
        const nearby = ctxObj.game.enemies.filter((o) => o !== this && !o.isDead && o.spawnDelay <= 0 && Utils.dist(cx, cy, o.x + o.width / 2, o.y + o.height / 2) < 220).sort((a, b) => Utils.dist(cx, cy, a.x, a.y) - Utils.dist(cx, cy, b.x, b.y)).slice(0, 3);
        for (const o of nearby) { ctxObj.particles.emitArc(cx, cy, o.x + o.width / 2, o.y + o.height / 2, "#48e8f5", 0.075); o.takeDamage(46, { x: cx, y: cy, isOverload: true, isElectric: true }); }
        super.takeDamage(48);
    }
    takeDamage(amount, hitInfo = null) {
        if (this.isDead || this.spawnDelay > 0) return false;
        const g = window.gameInstance;
        if (g && hitInfo && hitInfo.weapon) amount = Math.round(amount * g.styleSystem.getDmgMult(hitInfo.weapon));
        if (this.shield > 0 && !(hitInfo && hitInfo.isRail)) {
            const sDmg = (hitInfo && hitInfo.isElectric) ? amount * 2.2 : amount * 0.9;
            this.shield -= sDmg; this.hitFlashTimer = 3;
            if (this.shield <= 0) {
                this.shield = 0; this.staggerTimer = 180;
                if (g) {
                    const cx = this.x + this.width / 2, cy = this.y + this.height / 2;
                    g.sound.playShieldBreak(); g.camera.shake(10);
                    g.particles.emitShards(cx, cy, "#48e8f5", 12, 0, -2);
                    g.particles.emitShockwave(cx, cy, 68, "#48e8f5", 0.09);
                    g.styleSystem.addPoints(220, "SHIELD BREAK", g.context, cx, this.y - 14, hitInfo && hitInfo.weapon);
                    g.player.chronoEnergy = Math.min(g.player.chronoMax, g.player.chronoEnergy + 30);
                }
            } else if (g) g.sound.playShieldBlock();
            return false;
        }
        if (g && hitInfo && !hitInfo.isOverload) {
            if (hitInfo.weapon === "uzi") { this.voltStacks++; if (this.voltStacks >= 2) this.voltMarkTimer = 300; }
            else if (this.voltMarkTimer > 0 && (hitInfo.weapon === "shot" || hitInfo.weapon === "blade" || hitInfo.weapon === "rail" || hitInfo.weapon === "fist")) {
                this.triggerOverload(g.context);
            }
        }
        if (hitInfo && hitInfo.isChargedShot && this.typeName !== "boss") this.staggerTimer = Math.max(this.staggerTimer, 110);
        super.takeDamage(amount);
        if (hitInfo && hitInfo.angle !== undefined) this.tilt = Math.cos(hitInfo.angle) * 0.22;
        this.scaleX = 1.18; this.scaleY = 0.85;
        if (g && this.health > 0) g.sound.playHitConfirm(g.styleSystem.rankIndex);
        if (this.health <= 0) this.die(g ? g.context : null, hitInfo);
        return false;
    }
    die(ctxObj, hitInfo = null) {
        if (this.isDead) return;
        this.isDead = true; this.markedForDeletion = true; this.showHealthBar = false; this.hasEyes = false;
        const cx = this.x + this.width / 2, cy = this.y + this.height / 2;
        if (ctxObj && ctxObj.game) {
            ctxObj.particles.emitShards(cx, cy, this.color, this.typeName === "juggernaut" ? 14 : 9, this.dx, this.dy);
            ctxObj.particles.emitExplosion(cx, cy, this.color, 14, 1.15);
            ctxObj.particles.emitShockwave(cx, cy, Math.max(42, this.width * 2.1), this.color, 0.09);
            ctxObj.particles.emitSmoke(cx, cy, "#40485a", 4, 1.4);
            this._handleDrops(ctxObj);
            ctxObj.game.onEnemyKilled(this, ctxObj, hitInfo ? hitInfo.weapon : null);
        }
    }
    update(ctxObj, ts) {
        if (this.isDead) return;
        if (this.spawnDelay > 0) {
            this.spawnDelay = Math.max(0, this.spawnDelay - ts);
            if (this.spawnDelay === 0) ctxObj.particles.emitShockwave(this.x + this.width / 2, this.y + this.height / 2, 34, this.color, 0.14);
            return;
        }
        if (this.voltMarkTimer > 0) this.voltMarkTimer -= ts;
        if (this.staggerTimer > 0) this.staggerTimer -= ts;
        if (this.shieldBreakTimer > 0) { this.shieldBreakTimer -= ts; if (this.shieldBreakTimer <= 0 && this.maxShield > 0) this.shield = this.maxShield; }
        this.displayHealth = Utils.lerp(this.displayHealth, Math.max(0, this.health), 0.12);
        if (this.staggerTimer <= 0) this._think(ctxObj, ts); else this.moveDir = 0;
        this._applyMovement(ctxObj, ts); this.updateAnimation(ts);
        if (this.currentWeapon) this.currentWeapon.update(ctxObj, this, ts);
        if (this.shootTimer > 0) this.shootTimer -= ts;
        if (this.jumpCooldown > 0) this.jumpCooldown -= ts;
        if (this.telegraphTimer > 0) this.telegraphTimer -= ts;
        this.wasOnGround = this.onGround;
        if (!this.isFlying) { ctxObj.physics.applyGravity(this, false, ts); ctxObj.physics.resolveCollisions(this, ts); }
        else {
            this.x = Utils.clamp(this.x + this.dx * ts, 15, Config.WORLD.WIDTH - this.width - 15);
            this.y = Utils.clamp(this.y + this.dy * ts, 15, Config.WORLD.HEIGHT - this.height - 15);
        }
    }
    _handleDrops(ctxObj) {
        const needHp = ctxObj.game.player.health < 40;
        if (Math.random() < 0.22 || (needHp && Math.random() < 0.55)) ctxObj.game.healthPackets.push(new HealthPacket(this.x + 4, this.y + 4));
        if (Math.random() < 0.14) ctxObj.game.healthPackets.push(new OverdrivePacket(this.x + 4, this.y + 4));
    }
    _hasLoS(t, plats) { return !plats.some((p) => Utils.lineIntersectsRect({ x: this.x + this.width / 2, y: this.y + this.height / 2 }, { x: t.x + t.width / 2, y: t.y + t.height / 2 }, p)); }
    _handleObstacles(ctxObj, player) {
        if (this.onWall && this.jumpCooldown <= 0) { this.dy = Config.PHYSICS.JUMP_POWER * 0.96; this.dx = this.onWall === "left" ? 4.5 : -4.5; this.jumpCooldown = 24; }
        if (player && player.y < this.y - 45 && this.onGround && this.jumpCooldown <= 0) { this.dy = Config.PHYSICS.JUMP_POWER * 1.04; this.jumpCooldown = 34; }
        if (Math.abs(this.dx) < 0.25 && this.onGround && this.moveDir !== 0 && this.jumpCooldown <= 0) { this.dy = Config.PHYSICS.JUMP_POWER * 0.76; this.jumpCooldown = 38; }
    }
    _applyMovement(ctxObj, ts) {
        if (this.isFlying) return;
        const a = this.onGround ? Config.PHYSICS.GROUND_ACCEL * 0.36 : Config.PHYSICS.AIR_ACCEL * 0.3;
        const maxS = Config.PHYSICS.RUN_SPEED * this.speedMult;
        this.dx += this.moveDir * a * ts;
        if (Math.abs(this.dx) > maxS && Math.sign(this.dx) === Math.sign(this.moveDir)) this.dx = Math.sign(this.dx) * maxS;
        ctxObj.physics.applyFriction(this, ts);
        this.tilt = Utils.lerp(this.tilt, Utils.clamp(this.dx * 0.025, -0.14, 0.14), 0.2);
    }
    _think() { }
}
