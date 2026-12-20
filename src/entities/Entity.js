import { Utils } from "../core/Utils.js";

// ================== BASE ENTITIES ==================
export class Entity {
    constructor(x, y, w, h, color) {
        this.x = x; this.y = y; this.prevX = x; this.prevY = y; this.width = w; this.height = h; this.color = color;
        this.dx = 0; this.dy = 0; this.onGround = false; this.onWall = false;
        this.scaleX = 1; this.scaleY = 1; this.tilt = 0; this.facing = "right";
        this.isDashing = false; this.hitFlashTimer = 0; this.hasEyes = false;
        this.showHealthBar = false; this.currentWeapon = null; this.isDead = false;
        this.markedForDeletion = false; this.spawnDelay = 0;
    }
    updateAnimation(ts = 1.0) {
        this.scaleX = Utils.lerp(this.scaleX, 1, 0.22 * Math.max(0.4, ts));
        this.scaleY = Utils.lerp(this.scaleY, 1, 0.22 * Math.max(0.4, ts));
        this.tilt = Utils.lerp(this.tilt, 0, 0.18 * Math.max(0.4, ts));
        if (this.hitFlashTimer > 0) this.hitFlashTimer--;
    }
}
export class Actor extends Entity {
    constructor(x, y, w, h, color, health) {
        super(x, y, w, h, color);
        this.health = health; this.maxHealth = health; this.displayHealth = health; this.wallJumps = 0;
    }
    takeDamage(amount) { if (this.isDead) return false; this.health -= amount; this.hitFlashTimer = 4; return false; }
}
