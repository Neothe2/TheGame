/**
 * Base contract for pluggable game modes (Wave Survival, Story, Boss Rush, Multiplayer, etc.).
 * Override lifecycle hooks in subclasses without changing core Game loop code.
 */
export class BaseGameMode {
    constructor(game, id = "base") {
        this.game = game;
        this.id = id;
    }
    reset() {}
    start() {}
    update(_ctxObj, _ts) {}
    onEnemyKilled(_enemy, _ctxObj, _killWeapon) {}
    onPlayerDeath() {
        const g = this.game;
        g.isGameOver = true;
        g.ui.showGameOver({
            wave: this.currentWave ?? 1,
            kills: g.stats.kills,
            rank: g.styleSystem.maxRank.label,
            rankColor: g.styleSystem.maxRank.color,
            score: g.styleSystem.score
        });
    }
}
