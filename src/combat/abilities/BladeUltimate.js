import { VoltKatana } from "../weapons/VoltKatana.js";
import { Shotgun } from "../weapons/Shotgun.js";
import { Railgun } from "../weapons/Railgun.js";

export class BladeUltimate {
    constructor(owner) {
        this.owner = owner;
        this.katana = new VoltKatana();
        this.isActive = false;
        this.timer = 0;
        this.duration = 600; // Whopping 10.0 seconds!
        this.cooldown = 0;
        this.maxCooldown = 960; // 16s base, charges faster with Style Rank!
    }
    activate(ctxObj) {
        if (this.cooldown > 0 || this.isActive) return;
        this.isActive = true;
        this.timer = this.duration;
        this.cooldown = this.maxCooldown;
        this.katana.comboStep = 0;
        this.katana.slashEffects = [];
        // Cancel any gun charge/windup cleanly
        for (const w of this.owner.weapons) {
            if (w instanceof Shotgun) w.cancelCharge();
            if (w instanceof Railgun) w.cancelWindup();
        }
        this.owner.currentWeapon = this.katana;
        // Fully frenzied (Overdrive) throughout Sword Awakening
        this.owner.overdriveTimer = 360;
        this.owner.chronoEnergy = this.owner.chronoMax;
        ctxObj.game.sound.playBladeUltStart();
        ctxObj.game.triggerImpact(10, this.owner.x + 12, this.owner.y + 12, -0.35, "katana");
        ctxObj.camera.shake(14); ctxObj.camera.punchZoom(0.065);
        ctxObj.particles.emitShockwave(this.owner.x + 12, this.owner.y + 12, 130, "#ffe64d", 0.065);
        ctxObj.particles.emitFloatText(this.owner.x + 12, this.owner.y - 24, "BLADE AWAKENED", "#ffe64d", 14);
        this.owner.iframeTimer = Math.max(this.owner.iframeTimer, 24);
    }
    update(ctxObj, ts) {
        if (this.isActive) {
            this.timer--;
            this.owner.overdriveTimer = 360; // Keep Frenzy/Overdrive pinned at full throughout
            this.katana.update(ctxObj, this.owner, ts);
            if (this.timer <= 0) {
                this.isActive = false;
                this.owner.overdriveTimer = 360; // Refill bar to full on end, then naturally deplete
                this.owner.currentWeapon = this.owner.weapons[this.owner.weaponIndex];
                ctxObj.game.sound.playBladeUltEnd();
                ctxObj.particles.emitShockwave(this.owner.x + 12, this.owner.y + 12, 48, "#48e8f5", 0.14);
            }
        } else if (this.cooldown > 0) {
            const rankBonus = 1 + ctxObj.game.styleSystem.rankIndex * 0.2;
            this.cooldown = Math.max(0, this.cooldown - rankBonus);
        }
    }
}
