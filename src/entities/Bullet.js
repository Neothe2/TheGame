import { Config } from "../core/Config.js";
import { Utils } from "../core/Utils.js";
import { Entity } from "./Entity.js";

// ================== BULLETS ==================
export class Bullet extends Entity {
    constructor(x, y, dx, dy, isPlayer, isPellet = false, knockback = 0) {
        super(x, y, 0, 0, isPlayer ? "#fff1a0" : "#ff4e78");
        this.prevX = x; this.prevY = y; this.dx = dx; this.dy = dy;
        this.isPlayer = isPlayer; this.isPellet = isPellet; this.bouncesLeft = isPellet ? 1 : 0;
        this.radius = isPlayer ? 3.2 : 5.5; this.knockback = knockback; this.isParried = false;
        this.damage = isPlayer ? 14 : 12; this.isMissile = false; this.isPlasma = false; this.isSniper = false;
        this.isElectric = false; this.isChargedShot = false; this.weaponTag = null;
        this.target = null; this.homing = null; this.life = 140; this.blastToken = null;
    }
    update(ts = 1.0) {
        this.prevX = this.x; this.prevY = this.y; this.life -= ts;
        const tgt = this.isMissile ? this.target : this.homing;
        if (tgt && !tgt.isDead) {
            const ta = Math.atan2(tgt.y + tgt.height / 2 - this.y, tgt.x + tgt.width / 2 - this.x);
            const ca = Math.atan2(this.dy, this.dx), na = ca + Utils.angleDiff(ca, ta) * (this.isMissile ? 0.055 : 0.14) * ts;
            const spd = Math.hypot(this.dx, this.dy); this.dx = Math.cos(na) * spd; this.dy = Math.sin(na) * spd;
        }
        this.x += this.dx * ts; this.y += this.dy * ts;
    }
}

export class BulletManager {
    constructor() { this.bullets = []; }
    add(b) { this.bullets.push(b); }
    update(ctxObj, ts = 1.0) {
        const plats = ctxObj.level.platforms;
        for (let i = this.bullets.length - 1; i >= 0; i--) {
            const b = this.bullets[i]; b.update(ts);
            if (b.isMissile && Math.random() > 0.35) ctxObj.particles.emitSmoke(b.x, b.y, "#788296", 1, 0.5);
            if (b.life <= 0 || b.x < -10 || b.x > Config.WORLD.WIDTH + 10 || b.y < -10 || b.y > Config.WORLD.HEIGHT + 10) { this.bullets.splice(i, 1); continue; }
            let hitPlat = null, hitRect = null;
            for (const plat of plats) {
                const hit = Utils.segmentRectHit(b.prevX, b.prevY, b.x, b.y, plat);
                if (hit && (!hitPlat || hit.t < hitPlat.t)) { hitPlat = hit; hitRect = plat; }
            }
            if (hitPlat) {
                if (b.isMissile) { ctxObj.particles.emitExplosion(hitPlat.x, hitPlat.y, "#ffae3d", 14, 1.1); ctxObj.particles.emitShockwave(hitPlat.x, hitPlat.y, 58, "#ff6b2b", 0.1); ctxObj.game.sound.playExplosion(0.85); this.bullets.splice(i, 1); continue; }
                else if ((b.isPellet || b.isParried) && b.bouncesLeft > 0) {
                    const minD = Math.min(Math.abs(hitPlat.x - hitRect.x), Math.abs(hitPlat.x - (hitRect.x + hitRect.width)), Math.abs(hitPlat.y - hitRect.y), Math.abs(hitPlat.y - (hitRect.y + hitRect.height)));
                    if (minD === Math.abs(hitPlat.x - hitRect.x) || minD === Math.abs(hitPlat.x - (hitRect.x + hitRect.width))) b.dx = -b.dx; else b.dy = -b.dy;
                    b.x = hitPlat.x + Math.sign(b.dx) * 2; b.y = hitPlat.y + Math.sign(b.dy) * 2; b.bouncesLeft--;
                    ctxObj.particles.emitDirectionalSparks(hitPlat.x, hitPlat.y, Math.atan2(b.dy, b.dx), b.isParried ? "#ff2d55" : "#48e8f5", 4, 0.7, 5);
                } else {
                    ctxObj.particles.emitDirectionalSparks(hitPlat.x, hitPlat.y, Math.atan2(-b.dy, -b.dx), "#c7d4e6", 3, 0.85, 4.5);
                    if (Math.random() > 0.45) ctxObj.particles.emitDecal(hitPlat.x, hitPlat.y, 2.6, "#030407");
                    this.bullets.splice(i, 1); continue;
                }
            }
            if (b.isPlayer) {
                let used = false;
                for (let j = ctxObj.game.enemies.length - 1; j >= 0; j--) {
                    const e = ctxObj.game.enemies[j]; if (e.isDead || e.spawnDelay > 0) continue;
                    if (Utils.segmentRectHit(b.prevX, b.prevY, b.x, b.y, { x: e.x - b.radius, y: e.y - b.radius, width: e.width + b.radius * 2, height: e.height + b.radius * 2 })) {
                        const ang = Math.atan2(b.dy, b.dx);
                        e.takeDamage(b.damage, { x: b.prevX, y: b.prevY, angle: ang, isElectric: b.isElectric, isChargedShot: b.isChargedShot, weapon: b.weaponTag });
                        if (b.isParried) { ctxObj.game.styleSystem.addPoints(150, "REFLECT", ctxObj, b.x, b.y - 8, "parry"); ctxObj.particles.emitShockwave(b.x, b.y, 44, "#ff2d55", 0.12); }
                        else if (b.blastToken) { if (b.blastToken.styleAwarded < b.blastToken.maxStyle) { b.blastToken.styleAwarded += 18; ctxObj.game.styleSystem.addPoints(18, null, ctxObj, b.x, b.y, "shot"); } }
                        else ctxObj.game.styleSystem.addPoints(20, null, ctxObj, b.x, b.y, b.weaponTag);
                        ctxObj.game.triggerHitmarker(e.isDead || b.isParried);
                        if (b.knockback > 0) { const kbS = e.typeName === "boss" ? 0.15 : (e.typeName === "juggernaut" ? 0.45 : 1.0); e.dx += Math.cos(ang) * b.knockback * 0.4 * kbS; e.dy += (Math.sin(ang) * b.knockback * 0.35 - 1.2) * kbS; }
                        ctxObj.particles.emitDirectionalSparks(b.x, b.y, ang + Math.PI, b.isParried ? "#ff2d55" : e.color, 5, 0.85, 6);
                        used = true; break;
                    }
                }
                if (used) this.bullets.splice(i, 1);
            } else {
                const p = ctxObj.game.player;
                if (!p.isDead && !p.isDashing) {
                    if (Utils.segmentRectHit(b.prevX, b.prevY, b.x, b.y, { x: p.x - b.radius * 0.65, y: p.y - b.radius * 0.65, width: p.width + b.radius * 1.3, height: p.height + b.radius * 1.3 })) {
                        p.takeDamage(b.damage || 14);
                        if (b.isMissile) { ctxObj.particles.emitExplosion(b.x, b.y, "#ffae3d", 18, 1.2); ctxObj.particles.emitShockwave(b.x, b.y, 68, "#ff6b2b", 0.09); ctxObj.game.sound.playExplosion(0.9); }
                        this.bullets.splice(i, 1);
                    }
                }
            }
        }
    }
    draw(rs, isHitstop = false) { for (const b of this.bullets) rs.drawBullet(b, isHitstop); }
}
