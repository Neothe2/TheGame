import { Config } from "../core/Config.js";
import { Utils } from "../core/Utils.js";
import { Player } from "../entities/Player.js";

// ================== PHYSICS SYSTEM ==================
export class PhysicsSystem {
    constructor(level) { this.level = level; }
    applyGravity(entity, isFastFall = false, ts = 1.0) {
        const p = Config.PHYSICS;
        let g = p.GRAVITY_RISE, maxV = p.TERMINAL_VELOCITY;
        if (entity instanceof Player && !entity.onGround) {
            if (isFastFall && entity.dy >= -1) { g = p.GRAVITY_FASTFALL; maxV = p.FASTFALL_TERMINAL; }
            else if (Math.abs(entity.dy) < p.APEX_THRESHOLD) g = p.GRAVITY_APEX;
            else if (entity.dy > 0) g = p.GRAVITY_FALL;
        }
        entity.dy = Math.min(maxV, entity.dy + g * ts);
    }
    applyFriction(entity, ts = 1.0) {
        const f = entity.onGround ? Config.PHYSICS.GROUND_FRICTION : Config.PHYSICS.AIR_RESISTANCE;
        entity.dx *= Math.pow(f, ts);
        if (Math.abs(entity.dx) < 0.08) entity.dx = 0;
    }
    resolveCollisions(entity, ts = 1.0) {
        const plats = this.level.platforms;
        if (entity.onWall && entity.dy > Config.PHYSICS.WALL_SLIDE_SPEED && !entity.onGround && entity instanceof Player) entity.dy = Config.PHYSICS.WALL_SLIDE_SPEED;
        let nextX = entity.x + entity.dx * ts, nextY = entity.y + entity.dy * ts;
        entity.onGround = false; entity.onWall = false;
        for (const plat of plats) {
            if (Utils.checkAABB({ x: nextX, y: entity.y, width: entity.width, height: entity.height }, plat)) {
                if (entity.dx > 0) { nextX = plat.x - entity.width; entity.onWall = "right"; }
                else if (entity.dx < 0) { nextX = plat.x + plat.width; entity.onWall = "left"; }
                entity.dx = 0;
            }
        }
        for (const plat of plats) {
            if (Utils.checkAABB({ x: nextX, y: nextY, width: entity.width, height: entity.height }, plat)) {
                if (entity.dy > 0) { nextY = plat.y - entity.height; entity.onGround = true; }
                else if (entity.dy < 0) { nextY = plat.y + plat.height; }
                entity.dy = 0;
            }
        }
        entity.x = Utils.clamp(nextX, 0, Config.WORLD.WIDTH - entity.width);
        entity.y = nextY;
        if (!entity.onGround && !entity.onWall) {
            const pad = 2.2;
            for (const plat of plats) {
                if (entity.y + entity.height <= plat.y + 4 || entity.y >= plat.y + plat.height - 4) continue;
                if (Math.abs(entity.x + entity.width - plat.x) <= pad) { entity.onWall = "right"; break; }
                if (Math.abs(entity.x - (plat.x + plat.width)) <= pad) { entity.onWall = "left"; break; }
            }
        }
    }
    resolveEntitySeparation(entities, ts = 1.0) {
        for (let i = 0; i < entities.length; i++) {
            const e1 = entities[i]; if (e1.isDead || e1.spawnDelay > 0) continue;
            for (let j = i + 1; j < entities.length; j++) {
                const e2 = entities[j]; if (e2.isDead || e2.spawnDelay > 0) continue;
                if (Utils.checkAABB(e1, e2)) {
                    const dx = (e1.x + e1.width / 2) - (e2.x + e2.width / 2), dy = (e1.y + e1.height / 2) - (e2.y + e2.height / 2);
                    let d = Math.hypot(dx, dy); if (d < 0.01) d = 1;
                    const nx = (dx / d) || 1, ny = dy / d, force = Config.PHYSICS.ENTITY_REPULSION * ts;
                    const m1 = e1.typeName === "boss" ? 0.15 : (e1.typeName === "juggernaut" ? 0.35 : 1.0);
                    const m2 = e2.typeName === "boss" ? 0.15 : (e2.typeName === "juggernaut" ? 0.35 : 1.0);
                    e1.dx += nx * force * m1; e1.dy += ny * force * 0.35 * m1;
                    e2.dx -= nx * force * m2; e2.dy -= ny * force * 0.35 * m2;
                }
            }
        }
    }
}
