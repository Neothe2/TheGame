import { Config } from "../../core/Config.js";
import { Utils } from "../../core/Utils.js";
import { Bullet } from "../Bullet.js";
import { Uzi } from "../../combat/weapons/Uzi.js";
import { BaseEnemy } from "./BaseEnemy.js";

export class GruntEnemy extends BaseEnemy {
    constructor(x, y) { super(x, y, 24, 24, Config.COLORS.GRUNT, 68, "grunt"); this.currentWeapon = new Uzi(); this.burstCount = 0; this.burstTimer = 0; this.windupTimer = 0; this.speedMult = 0.58; this.stateTimer = 0; }
    _think(ctxObj, ts) {
        const p = ctxObj.game.player; if (p.isDead) return;
        const cx = this.x + 12, cy = this.y + 12, px = p.x + 12, py = p.y + 12, d = Utils.dist(cx, cy, px, py);
        if (d < 145) { this.moveDir = px < cx ? 0.95 : -0.95; if (this.onGround && Math.random() < 0.03 * ts && this.jumpCooldown <= 0) { this.dy = Config.PHYSICS.JUMP_POWER * 0.72; this.jumpCooldown = 34; } }
        else if (d > 330) { this.moveDir = px < cx ? -1 : 1; this._handleObstacles(ctxObj, p); }
        else { if ((this.stateTimer -= ts) <= 0) { this.moveDir = Math.random() > 0.5 ? 0.55 : -0.55; this.stateTimer = 42 + Math.random() * 38; } }
        if (this.windupTimer > 0) { this.windupTimer -= ts; this.telegraphTimer = this.windupTimer; if (this.windupTimer <= 0) { this.burstCount = 3; this.burstTimer = 0; } return; }
        if (this.burstCount > 0) {
            if ((this.burstTimer -= ts) <= 0) {
                const ang = Utils.getAngle(cx, cy, px, py) + Utils.rand(-0.04, 0.04);
                const mx = cx + Math.cos(ang) * 18, my = cy + Math.sin(ang) * 18;
                const b = new Bullet(mx, my, Math.cos(ang) * 8.4, Math.sin(ang) * 8.4, false, false);
                b.damage = 14; b.radius = 5.4; b.color = "#ff4e78"; ctxObj.bulletManager.add(b);
                ctxObj.particles.emitMuzzle(mx, my, ang, "#ff7b9a", 9);
                this.currentWeapon.recoil = 4; ctxObj.game.sound.playGruntShot();
                this.burstCount--; this.burstTimer = 7;
            }
        } else if (this.shootTimer <= 0 && d < 520 && this._hasLoS(p, ctxObj.level.platforms)) { this.windupTimer = 15; this.shootTimer = 58 + Math.random() * 28; }
    }
}
