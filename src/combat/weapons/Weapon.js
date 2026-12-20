// ================== WEAPONS (1: ARC SMG | 2: CHRONO SHOT | 3: BIG RAILCANNON) ==================
export class Weapon {
    constructor(name, tag, cooldownTime, isAuto) { this.name = name; this.tag = tag; this.cooldownTime = cooldownTime; this.cooldownTimer = 0; this.isAuto = isAuto; }
    update(ctxObj, owner, ts = 1.0) { if (this.cooldownTimer > 0) this.cooldownTimer = Math.max(0, this.cooldownTimer - ts); }
    canAttack() { return this.cooldownTimer <= 0; }
    attack() { }
    draw() { }
}
