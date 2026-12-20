import { Game } from "./core/Game.js";

// Bootstrap game (pass ?mode=wave or future mode IDs once added to src/modes/index.js)
const params = new URLSearchParams(window.location.search);
const mode = params.get("mode") || "wave";
export const game = new Game({ mode });
