import { Utils } from "../../core/Utils.js";
import { Bullet } from "../../entities/Bullet.js";
import { Player } from "../../entities/Player.js";
import { Weapon } from "./Weapon.js";

export class Uzi extends Weapon {
    constructor() { super("Arc SMG", "uzi", 4.5, true); this.heat = 0; this.recoil = 0; this.recoilMax = 5; }
    update(ctxObj, owner, ts = 1.0) {
        super.update(ctxObj, owner, ts);
        if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - 1.2 * Math.max(0.5, ts));
        if (this.heat > 0) this.heat = Math.max(0, this.heat - 0.025 * Math.max(0.5, ts));
    }
    attack(ctxObj, owner) {
        const isPlayer = owner instanceof Player, isOver = isPlayer && owner.overdriveTimer > 0;
        this.cooldownTimer = isOver ? 2.6 : this.cooldownTime;
        this.recoil = this.recoilMax; this.heat = Math.min(1, this.heat + 0.075);
        const cx = owner.x + owner.width / 2, cy = owner.y + owner.height / 2;
        const tx = isPlayer ? ctxObj.input.mouse.x + ctxObj.camera.renderX : ctxObj.game.player.x + 12;
        const ty = isPlayer ? ctxObj.input.mouse.y + ctxObj.camera.renderY : ctxObj.game.player.y + 12;
        let baseAng = Utils.getAngle(cx, cy, tx, ty), lockTarget = null;
        if (isPlayer) {
            let bestScore = Infinity;
            for (const e of ctxObj.game.enemies) {
                if (e.isDead || e.spawnDelay > 0) continue;
                const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
                const ang = Utils.getAngle(cx, cy, ex, ey), diff = Math.abs(Utils.angleDiff(baseAng, ang)), d = Utils.dist(cx, cy, ex, ey);
                if (diff < 0.34 && d < 560 && d * (0.5 + diff) < bestScore) { bestScore = d * (0.5 + diff); lockTarget = { x: ex, y: ey, entity: e }; }
            }
            if (lockTarget) baseAng = Utils.getAngle(cx, cy, lockTarget.x, lockTarget.y);
        }
        const spread = lockTarget ? 0.015 : (0.025 + this.heat * 0.04);
        this.fire(ctxObj, owner, baseAng + Utils.rand(-spread, spread), baseAng, lockTarget ? lockTarget.entity : null);
    }
    fire(ctxObj, owner, ang, baseAim, homingEntity = null) {
        const isPlayer = owner instanceof Player;
        const cx = owner.x + owner.width / 2, cy = owner.y + owner.height / 2;
        const mx = cx + Math.cos(baseAim) * 20, my = cy + Math.sin(baseAim) * 20;
        const spd = isPlayer ? 24 : 7.8;
        const b = new Bullet(mx, my, Math.cos(ang) * spd, Math.sin(ang) * spd, isPlayer, isPlayer);
        b.radius = isPlayer ? 3.2 : 5.2; b.damage = isPlayer ? 13 : 9;
        b.weaponTag = "uzi"; b.isElectric = isPlayer; b.homing = isPlayer ? homingEntity : null;
        b.color = isPlayer ? (owner.overdriveTimer > 0 ? "#ffe64d" : "#48e8f5") : "#ff4e78";
        if (isPlayer) b.bouncesLeft = 1;
        ctxObj.bulletManager.add(b);
        if (isPlayer) {
            ctxObj.game.stats.shotsFired++;
            ctxObj.game.crosshairBloom = Math.min(16, ctxObj.game.crosshairBloom + 3.0);
            ctxObj.camera.shake(1.5); ctxObj.camera.kick(-Math.cos(baseAim) * 1.1, -Math.sin(baseAim) * 0.6);
            ctxObj.particles.emitShellCasing(cx, cy, baseAim, false);
            ctxObj.particles.emitMuzzle(mx, my, baseAim, "#7ef7ff", Utils.rand(8, 12));
            ctxObj.game.sound.playUzi(owner.overdriveTimer > 0);
        }
    }
    draw(ctx, owner, tp) {
        const cx = owner.x + owner.width / 2, cy = owner.y + owner.height / 2;
        const ang = Math.atan2(tp.y - cy, tp.x - cx);
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang); if (Math.abs(ang) > Math.PI / 2) ctx.scale(1, -1);
        ctx.translate(12 - (this.recoil / this.recoilMax) * 4.5, 0);
        ctx.fillStyle = "#161b26"; ctx.fillRect(-1, 3, 5, 9);
        ctx.fillStyle = "#48e8f5"; ctx.fillRect(-2, 11, 7, 2);
        ctx.fillStyle = "#2b3446"; ctx.fillRect(-7, -4, 17, 7);
        ctx.fillStyle = "#4a566e"; ctx.fillRect(-7, -4, 17, 2);
        ctx.fillStyle = "#5d6c85"; ctx.fillRect(10, -2.5, 6, 3.5);
        ctx.fillStyle = (owner instanceof Player && owner.overdriveTimer > 0) ? "#ffe64d" : "#48e8f5";
        ctx.fillRect(-3, -1, 12, 2);
        ctx.restore();
    }
}
