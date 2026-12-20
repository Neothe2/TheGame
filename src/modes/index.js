export { BaseGameMode } from "./BaseGameMode.js";
export { WaveMode, WaveManager } from "./WaveMode.js";

import { WaveMode } from "./WaveMode.js";

/** Registry for pluggable game modes. Add story / boss-rush / multiplayer modes here later. */
export const GAME_MODES = {
    wave: WaveMode
};

export function createGameMode(modeId, game) {
    const ModeClass = GAME_MODES[modeId] || WaveMode;
    return new ModeClass(game);
}
