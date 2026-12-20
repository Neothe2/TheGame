import { Utils } from "../../core/Utils.js";

// ================== RMB ENERGY FIST (Blue Tap Parry / Charged Yellow Punch + Gust!) ==================
export class EnergyFist {
    constructor(owner) {
        this.owner = owner;
        this.state = "idle"; // idle | windup | peak | punch | parry
        this.windupTicks = 0;
        this.tapThreshold = 14; // < 0.23s = tap parry!
        this.chargeMaxTicks = 56; // ~0.93s full windup
        this.holdWindowMax = 75; // ~1.25s window to choose when to release yellow punch!
        this.peakTicks = 0;
        this.actionTicks = 0;
        this.actionDuration = 14;
        this.cooldown = 0;
        this.maxCooldown = 26;
        this.angle = 0;
        this.charge = 0;
        this.isYellow = false;
        this.hitList = new Set();
        this.gustList = new Set();
        this.size = 36; // 1.5x player size (24 * 1.5 = 36!)
        this.fistPos = { x: 0, y: 0 };
    }
    reset() {
        this.state = "idle"; this.windupTicks = 0; this.peakTicks = 0;
        this.actionTicks = 0; this.cooldown = 0; this.charge = 0; this.isYellow = false;
    }
    handleInput(ctxObj) {
        const input = ctxObj.input;
        const cx = this.owner.x + 12, cy = this.owner.y + 12;
        const aimX = input.mouse.x + ctxObj.camera.renderX, aimY = input.mouse.y + ctxObj.camera.renderY;

        if (this.cooldown > 0) this.cooldown--;

        if (this.state === "idle") {
            if (this.cooldown <= 0 && input.consumeRightPress()) {
                this.state = "windup";
                this.windupTicks = 0;
                this.charge = 0;
                this.isYellow = false;
                this.angle = Utils.getAngle(cx, cy, aimX, aimY);
            }
            return;
        }

        if (this.state === "windup") {
            this.angle = Utils.getAngle(cx, cy, aimX, aimY);
            this.windupTicks++;
            this.charge = Utils.clamp(this.windupTicks / this.chargeMaxTicks, 0, 1);

            // Early release = fast blue TAP parry fist!
            if (!input.mouse.rightDown || input.consumeRightRelease()) {
                this._triggerParryFist(ctxObj);
                return;
            }
            if (this.windupTicks > this.tapThreshold) {
                ctxObj.game.sound.playFistChargeTick(this.charge);
                // Subtle converging energy crackle
                if (this.windupTicks % 4 === 0) {
                    const ba = this.angle + Math.PI;
                    const bx = cx + Math.cos(ba) * 26, by = cy + Math.sin(ba) * 26;
                    ctxObj.particles.emitDirectionalSparks(bx, by, this.angle, this.charge > 0.8 ? "#ffe64d" : "#36b8ff", 1, 1.2, 3);
                }
            }
            // Turn YELLOW & let player choose when to release (auto-fires after holdWindowMax!)
            if (this.windupTicks >= this.chargeMaxTicks) {
                this.state = "peak";
                this.peakTicks = this.holdWindowMax;
                this.isYellow = true;
                ctxObj.game.sound.playFistReadyYellow();
                const ba = this.angle + Math.PI;
                ctxObj.particles.emitShockwave(cx + Math.cos(ba) * 24, cy + Math.sin(ba) * 24, 56, "#ffe64d", 0.13);
                ctxObj.camera.shake(4);
            }
            return;
        }

        if (this.state === "peak") {
            this.angle = Utils.getAngle(cx, cy, aimX, aimY);
            this.peakTicks--;
            if (this.peakTicks % 5 === 0) {
                const ba = this.angle + Math.PI;
                ctxObj.particles.emitDirectionalSparks(cx + Math.cos(ba) * 34, cy + Math.sin(ba) * 34, this.angle, "#ffe64d", 1, 1.4, 3.2);
            }
            // Release RMB to punch immediately, or auto-punch when hold window runs out!
            if (!input.mouse.rightDown || input.consumeRightRelease() || this.peakTicks <= 0) {
                this._triggerChargedPunch(ctxObj);
            }
            return;
        }

        if (this.state === "parry") {
            this.actionTicks--;
            this._checkParry(ctxObj, cx, cy);
            if (this.actionTicks <= 0) {
                this.state = "idle"; this.isYellow = false; this.charge = 0;
                this.cooldown = 12; this.maxCooldown = 12;
            }
            return;
        }

        if (this.state === "punch") {
            this.actionTicks--;
            this._checkChargedPunch(ctxObj, cx, cy);
            if (this.actionTicks <= 0) {
                this.state = "idle"; this.isYellow = false; this.charge = 0;
                this.cooldown = 28; this.maxCooldown = 28;
            }
        }
    }

    _triggerParryFist(ctxObj) {
        this.state = "parry";
        this.actionDuration = 12;
        this.actionTicks = 12;
        this.isYellow = false;
        this.hitList.clear();
        this.parriedCount = 0;
        ctxObj.game.sound.playFistTap();
        const cx = this.owner.x + 12, cy = this.owner.y + 12;
        this._checkParry(ctxObj, cx, cy);
    }

    _checkParry(ctxObj, cx, cy) {
        // Nearly full front semicircle logic (±1.32 rad ≈ 151°) — NOT drawn as a semicircle, drawn ONLY as the big blue energy fist!
        const parryHalfArc = 1.32;
        const parryRadius = 88;
        const aimAng = this.angle;

        for (const b of ctxObj.bulletManager.bullets) {
            if (b.isPlayer || b.isParried) continue;
            const d = Utils.dist(b.x, b.y, cx, cy);
            if (d > parryRadius + b.radius) continue;
            const bAng = Utils.getAngle(cx, cy, b.x, b.y);
            const off = Math.abs(Utils.angleDiff(aimAng, bAng));
            if (off > parryHalfArc) continue;

            // Reflect back to origin, with stronger cursor aim-assist the closer bullet is to center!
            const originAng = Math.atan2(-b.dy, -b.dx);
            const centerProx = 1 - Utils.clamp(off / parryHalfArc, 0, 1);
            const aimWeight = Utils.clamp(Math.pow(centerProx, 0.72) * 1.02 + 0.16 * (1 - centerProx), 0, 1);
            let refAng = Utils.lerpAngle(originAng, aimAng, aimWeight);

            // Subtle extra magnetism if an enemy sits near the chosen trajectory
            if (centerProx > 0.45) {
                let bestScore = Infinity;
                for (const e of ctxObj.game.enemies) {
                    if (e.isDead || e.spawnDelay > 0) continue;
                    const ea = Utils.getAngle(b.x, b.y, e.x + e.width / 2, e.y + e.height / 2);
                    const ediff = Math.abs(Utils.angleDiff(refAng, ea));
                    const ed = Utils.dist(b.x, b.y, e.x + e.width / 2, e.y + e.height / 2);
                    if (ediff < 0.38 && ed * (0.45 + ediff) < bestScore) { bestScore = ed * (0.45 + ediff); refAng = ea; }
                }
            }

            b.isParried = true; b.isPlayer = true; b.isMissile = false; b.target = null;
            b.weaponTag = "parry"; b.bouncesLeft = 4; b.damage = b.isSniper ? 160 : 95; b.knockback = 14; b.life = 95;
            b.color = "#ff2d55";
            const spd = Math.max(23, Math.hypot(b.dx, b.dy) * 2.15);
            b.dx = Math.cos(refAng) * spd; b.dy = Math.sin(refAng) * spd;

            this.parriedCount++;
            ctxObj.particles.emitShockwave(b.x, b.y, 72, "#7be4ff", 0.12);
            ctxObj.particles.emitDirectionalSparks(b.x, b.y, refAng, "#ffffff", 9, 0.55, 10);
            ctxObj.game.sound.playParry();
            ctxObj.game.styleSystem.addPoints(340, "PARRY!", ctxObj, b.x, b.y - 12, "parry");
            this.owner.heal(16, ctxObj);
            this.owner.hasFloorDash = true;
            this.owner.chronoEnergy = Math.min(this.owner.chronoMax, this.owner.chronoEnergy + 40);
            ctxObj.game.triggerHitmarker(true);
            ctxObj.camera.shake(10); ctxObj.camera.punchZoom(0.04);
            if (this.parriedCount === 1) ctxObj.game.triggerImpact(7, b.x, b.y, refAng, "parry");
        }

        // Close tap jab also knocks/punts Skitterers or lightly tags adjacent enemies
        const fx = cx + Math.cos(aimAng) * 44, fy = cy + Math.sin(aimAng) * 44;
        for (const e of ctxObj.game.enemies) {
            if (e.isDead || e.spawnDelay > 0 || this.hitList.has(e)) continue;
            const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
            if (Utils.dist(fx, fy, ex, ey) < Math.max(e.width, e.height) * 0.65 + 24) {
                this.hitList.add(e);
                const a = Utils.getAngle(cx, cy, ex, ey);
                if (e.typeName === "skitterer") { e.punt(Math.cos(a) * 20, Math.sin(a) * 14 - 3, ctxObj, "fist"); continue; }
                e.takeDamage(20, { x: cx, y: cy, angle: a, isMelee: true, weapon: "fist" });
                e.dx += Math.cos(a) * 8; e.dy += Math.sin(a) * 4 - 2;
                ctxObj.particles.emitDirectionalSparks(ex, ey, a, "#36b8ff", 6, 0.7, 7);
            }
        }
    }

    _triggerChargedPunch(ctxObj) {
        this.state = "punch";
        this.actionDuration = 16;
        this.actionTicks = 16;
        this.isYellow = true;
        this.hitList.clear();
        this.gustList.clear();
        this.hitAny = false;
        const cx = this.owner.x + 12, cy = this.owner.y + 12;
        // Follow-through lunge!
        this.owner.dx = Utils.clamp(this.owner.dx + Math.cos(this.angle) * 10, -16, 16);
        this.owner.dy = Utils.clamp(this.owner.dy + Math.sin(this.angle) * 6, -12, 10);
        this.owner.scaleX = 1.32; this.owner.scaleY = 0.74;
        ctxObj.camera.shake(14); ctxObj.camera.kick(Math.cos(this.angle) * 9, Math.sin(this.angle) * 6);
        ctxObj.camera.punchZoom(0.052);
        ctxObj.particles.emitGustStreaks(cx, cy, this.angle, "#dff6ff", 22);
        ctxObj.particles.emitShockwave(cx + Math.cos(this.angle) * 40, cy + Math.sin(this.angle) * 40, 120, "#ffe64d", 0.08);
        ctxObj.game.flashAlpha = Math.max(ctxObj.game.flashAlpha, 0.16);
        ctxObj.game.flashColor = "#ffe64d";
        this._checkChargedPunch(ctxObj, cx, cy);
        ctxObj.game.sound.playFistPunch(this.hitAny);
    }

    _checkChargedPunch(ctxObj, cx, cy) {
        const punchEndX = cx + Math.cos(this.angle) * 136;
        const punchEndY = cy + Math.sin(this.angle) * 136;
        const gustRange = 260;
        const gustHalfArc = 0.58;

        // Direct heavy fist collision along punch path
        for (const e of ctxObj.game.enemies) {
            if (e.isDead || e.spawnDelay > 0 || this.hitList.has(e)) continue;
            const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
            const segD = Utils.distToSegment(ex, ey, cx, cy, punchEndX, punchEndY);
            if (segD < Math.max(e.width, e.height) * 0.65 + 26) {
                this.hitList.add(e); this.gustList.add(e);
                this.hitAny = true;
                if (e.typeName === "skitterer") { e.chargeFromFist(Math.cos(this.angle) * 26, Math.sin(this.angle) * 18 - 4, ctxObj, true); continue; }
                e.takeDamage(165, { x: cx, y: cy, angle: this.angle, isMelee: true, isSpin: true, isElectric: true, weapon: "fist" });
                const kbS = e.typeName === "boss" ? 0.35 : (e.typeName === "juggernaut" ? 0.85 : 1.0);
                e.dx = Math.cos(this.angle) * 24 * kbS;
                e.dy = Math.sin(this.angle) * 14 * kbS - 5.5 * kbS;
                e.staggerTimer = Math.max(e.staggerTimer, 70);
                ctxObj.particles.emitExplosion(ex, ey, "#ffe64d", 16, 1.4);
                ctxObj.particles.emitShockwave(ex, ey, 84, "#ffe64d", 0.09);
                ctxObj.game.styleSystem.addPoints(320, "IMPACT!", ctxObj, ex, ey - 14, "fist");
                ctxObj.game.triggerHitmarker(true);
                ctxObj.game.triggerImpact(11, ex, ey, this.angle, "fist");
            }
        }

        // Wind gust cone knocks ALL other enemies in front back heavily even if fist didn't hit!
        for (const e of ctxObj.game.enemies) {
            if (e.isDead || e.spawnDelay > 0 || this.hitList.has(e) || this.gustList.has(e)) continue;
            const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
            const d = Utils.dist(cx, cy, ex, ey);
            const off = Math.abs(Utils.angleDiff(this.angle, Utils.getAngle(cx, cy, ex, ey)));
            if (d < gustRange && off < gustHalfArc) {
                this.gustList.add(e);
                const falloff = 1 - (d / gustRange) * 0.45;
                if (e.typeName === "skitterer") {
                    e.chargeFromFist(Math.cos(this.angle) * 20 * falloff, (Math.sin(this.angle) * 10 - 4.0) * falloff, ctxObj, false);
                    continue;
                }
                const kbS = e.typeName === "boss" ? 0.25 : 1.0;
                e.dx += Math.cos(this.angle) * 16.5 * falloff * kbS;
                e.dy += (Math.sin(this.angle) * 8 - 4.0) * falloff * kbS;
                e.staggerTimer = Math.max(e.staggerTimer, 34);
                ctxObj.particles.emitDirectionalSparks(ex, ey, this.angle, "#dff6ff", 5, 0.45, 9);
            }
        }

        // Wind gust also blasts incoming bullets away!
        for (const b of ctxObj.bulletManager.bullets) {
            if (b.isPlayer) continue;
            const d = Utils.dist(cx, cy, b.x, b.y);
            const off = Math.abs(Utils.angleDiff(this.angle, Utils.getAngle(cx, cy, b.x, b.y)));
            if (d < gustRange * 0.85 && off < gustHalfArc) {
                b.isParried = true; b.isPlayer = true; b.isMissile = false; b.target = null; b.damage = 65; b.color = "#ffe64d";
                b.dx = Math.cos(this.angle) * 20; b.dy = Math.sin(this.angle) * 20;
            }
        }
    }

    _drawGauntlet(ctx, x, y, angle, isYellow, alpha = 1.0, scale = 1.0) {
        const s = this.size * scale; // 36px chunky 1.5x player fist!
        const half = s * 0.5;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.globalAlpha = alpha;
        const outer = isYellow ? "#ffe64d" : "#36b8ff";
        const mid = isYellow ? "#fff2a0" : "#8ae8ff";
        const glow = isYellow ? "rgba(255, 230, 77, 0.34)" : "rgba(54, 184, 255, 0.34)";

        // Soft translucent energy halo
        ctx.fillStyle = glow;
        ctx.fillRect(-half - 5, -half - 4, s + 12, s + 8);

        // Forearm kinetic cuff
        ctx.fillStyle = isYellow ? "rgba(255, 195, 30, 0.82)" : "rgba(24, 120, 220, 0.82)";
        ctx.fillRect(-half - 12, -half * 0.62, 14, s * 0.62);

        // Main armored energy fist body (chunky angular cyber-gauntlet!)
        ctx.fillStyle = outer;
        ctx.beginPath();
        ctx.moveTo(-half + 2, -half * 0.78);
        ctx.lineTo(half * 0.72, -half * 0.86);
        ctx.lineTo(half + 2, -half * 0.45);
        ctx.lineTo(half + 2, half * 0.45);
        ctx.lineTo(half * 0.72, half * 0.86);
        ctx.lineTo(-half + 2, half * 0.78);
        ctx.closePath();
        ctx.fill();

        // Bright white-hot energy knuckle ridges
        ctx.fillStyle = "#ffffff";
        for (let k = -1.5; k <= 1.5; k += 1) {
            ctx.fillRect(half * 0.35, k * (s * 0.20) - 2.6, half * 0.65, 5.2);
        }

        // Thumb plate
        ctx.fillStyle = mid;
        ctx.fillRect(-half * 0.2, half * 0.42, half * 0.9, half * 0.42);

        // Inner energy core glyph lines
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-half * 0.6, -half * 0.28); ctx.lineTo(half * 0.2, -half * 0.28);
        ctx.moveTo(-half * 0.6, half * 0.08); ctx.lineTo(half * 0.2, half * 0.08);
        ctx.stroke();

        ctx.restore();
    }

    draw(ctx, hitstop = false) {
        if (this.state === "idle") return;
        const cx = this.owner.x + 12, cy = this.owner.y + 12;

        if (this.state === "windup" || this.state === "peak") {
            const pull = 18 + this.charge * 18;
            const fx = cx - Math.cos(this.angle) * pull;
            const fy = cy - Math.sin(this.angle) * pull;
            const jAmt = this.state === "peak" ? (this.peakTicks < 22 ? 2.8 : 1.5) : (this.charge > 0.7 ? 1.1 : 0);
            const jx = jAmt > 0 ? Utils.rand(-jAmt, jAmt) : 0;
            const jy = jAmt > 0 ? Utils.rand(-jAmt, jAmt) : 0;
            // Pure diegetic fist: blue while charging, turns yellow & vibrates when ready (no loading circle!)
            if (this.windupTicks >= 4 || this.state === "peak") {
                this._drawGauntlet(ctx, fx + jx, fy + jy, this.angle, this.isYellow, 0.92, this.state === "peak" ? 1.15 : 0.95 + this.charge * 0.14);
            }
            return;
        }

        if (this.state === "parry") {
            // Pure sweeping BIG BLUE ENERGY FIST (NO drawn semicircle!)
            const p = 1 - this.actionTicks / this.actionDuration;
            const thrust = Math.sin(p * Math.PI) * 58 + 18;
            // Faint fast sweep motion echo of the fist itself
            const sweepAng = this.angle + Utils.lerp(-0.55, 0.45, Math.min(1, p * 1.4));
            this._drawGauntlet(ctx, cx + Math.cos(sweepAng) * (thrust * 0.78), cy + Math.sin(sweepAng) * (thrust * 0.78), sweepAng, false, (1 - p) * 0.35, 0.95);
            this._drawGauntlet(ctx, cx + Math.cos(this.angle) * thrust, cy + Math.sin(this.angle) * thrust, this.angle, false, (1 - p * 0.65), 1.0);
            return;
        }

        if (this.state === "punch") {
            const p = 1 - this.actionTicks / this.actionDuration;
            const reach = p < 0.25 ? Utils.lerp(18, 128, p / 0.25) : Utils.lerp(128, 36, (p - 0.25) / 0.75);
            const fx = cx + Math.cos(this.angle) * reach;
            const fy = cy + Math.sin(this.angle) * reach;
            // Motion streak behind fist
            ctx.save(); ctx.strokeStyle = hitstop ? "#fff" : "rgba(255, 230, 77, 0.45)";
            ctx.lineWidth = this.size * 0.72 * (1 - p * 0.6); ctx.lineCap = "round";
            ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(fx, fy); ctx.stroke(); ctx.restore();
            // Blazing yellow energy gauntlet
            this._drawGauntlet(ctx, fx, fy, this.angle, true, 1 - p * 0.55, p < 0.3 ? 1.2 : 1.05);
        }
    }
}
