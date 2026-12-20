// ================== STYLE & FRESHNESS ==================
export class StyleSystem {
    constructor() {
        this.score = 0; this.points = 0; this.rankIndex = 0; this.maxRankIndex = 0; this.decayTimer = 0;
        this.freshness = { uzi: 100, shot: 100, rail: 100 };
        this.ranks = [
            { label: "D", title: "DULL", color: "#7c899e", min: 0 },
            { label: "C", title: "CRISP", color: "#4da6ff", min: 450 },
            { label: "B", title: "BRUTAL", color: "#4ef595", min: 1100 },
            { label: "A", title: "APEX", color: "#ffe64d", min: 1950 },
            { label: "S", title: "SAVAGE", color: "#ff9c2a", min: 3000 },
            { label: "SS", title: "SADISTIC", color: "#ff2d55", min: 4500 },
            { label: "SSS", title: "SOVEREIGN", color: "#d580ff", min: 6500 }
        ];
    }
    get currentRank() { return this.ranks[this.rankIndex]; }
    get maxRank() { return this.ranks[this.maxRankIndex]; }
    reset() { this.score = 0; this.points = 0; this.rankIndex = 0; this.maxRankIndex = 0; this.decayTimer = 0; this.freshness = { uzi: 100, shot: 100, rail: 100 }; }
    getFreshInfo(tag) {
        const v = this.freshness[tag] !== undefined ? this.freshness[tag] : 100;
        if (v >= 66) return { mult: 1.5, dmg: 1.2, heal: 5, label: "FRESH 1.5x", cls: "" };
        if (v >= 36) return { mult: 1.0, dmg: 1.0, heal: 2, label: "USED 1.0x", cls: "used" };
        if (v >= 12) return { mult: 0.6, dmg: 0.9, heal: 0, label: "STALE 0.6x", cls: "stale" };
        return { mult: 0.25, dmg: 0.8, heal: 0, label: "DULL 0.25x", cls: "dull" };
    }
    getDmgMult(tag) { return this.getFreshInfo(tag).dmg; }
    onWeaponKill(tag) {
        if (!tag || this.freshness[tag] === undefined) return;
        for (const k in this.freshness) {
            if (k === tag) this.freshness[k] = Math.max(0, this.freshness[k] - 24);
            else this.freshness[k] = Math.min(100, this.freshness[k] + 34);
        }
    }
    addPoints(amount, label = null, ctxObj = null, fx = null, fy = null, weaponTag = null) {
        const fi = this.getFreshInfo(weaponTag);
        if (weaponTag && this.freshness[weaponTag] !== undefined && amount >= 20) this.freshness[weaponTag] = Math.max(0, this.freshness[weaponTag] - 2.2);
        const mult = (1 + this.rankIndex * 0.35) * fi.mult;
        this.score += Math.round(amount * mult); this.points += amount * fi.mult; this.decayTimer = 200;
        const prev = this.rankIndex;
        while (this.rankIndex < this.ranks.length - 1 && this.points >= this.ranks[this.rankIndex + 1].min) this.rankIndex++;
        if (this.rankIndex > this.maxRankIndex) this.maxRankIndex = this.rankIndex;
        const g = window.gameInstance;
        if (this.rankIndex > prev) {
            if (g) { g.sound.playRankUp(this.rankIndex); g.ui.bumpStyle(true); }
            if (ctxObj && ctxObj.game && ctxObj.game.player) ctxObj.particles.emitFloatText(ctxObj.game.player.x + 12, ctxObj.game.player.y - 26, `${this.currentRank.label} // ${this.currentRank.title}`, this.currentRank.color, 13);
        } else if (g && amount >= 22) g.ui.bumpStyle(false);
        if (label && ctxObj && fx !== null && fy !== null) ctxObj.particles.emitFloatText(fx, fy - 12, label, this.currentRank.color, 10);
    }
    update() {
        for (const k in this.freshness) this.freshness[k] = Math.min(100, this.freshness[k] + 0.08);
        if (this.decayTimer > 0) this.decayTimer--;
        else if (this.points > 0) { this.points = Math.max(0, this.points - 2.8); if (this.rankIndex > 0 && this.points < this.ranks[this.rankIndex].min) this.rankIndex--; }
    }
}
