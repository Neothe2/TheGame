export { BaseEnemy } from "./BaseEnemy.js";
export { GruntEnemy } from "./GruntEnemy.js";
export { DroneEnemy } from "./DroneEnemy.js";
export { JuggernautEnemy } from "./JuggernautEnemy.js";
export { PhantomEnemy } from "./PhantomEnemy.js";
export { SkittererEnemy } from "./SkittererEnemy.js";
export { BossNemesis } from "./BossNemesis.js";

import { GruntEnemy } from "./GruntEnemy.js";
import { DroneEnemy } from "./DroneEnemy.js";
import { JuggernautEnemy } from "./JuggernautEnemy.js";
import { PhantomEnemy } from "./PhantomEnemy.js";
import { SkittererEnemy } from "./SkittererEnemy.js";
import { BossNemesis } from "./BossNemesis.js";

/** Registry for spawning enemies by type key (useful for story scripts, custom waves, & net sync). */
export const ENEMY_TYPES = {
    grunt: GruntEnemy,
    drone: DroneEnemy,
    juggernaut: JuggernautEnemy,
    phantom: PhantomEnemy,
    skitterer: SkittererEnemy,
    boss: BossNemesis
};
