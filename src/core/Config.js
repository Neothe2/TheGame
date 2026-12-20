// ================== CONFIG ==================
export class Config {
    static VIEW = { WIDTH: 800, HEIGHT: 450 };
    static WORLD = { WIDTH: 2000, HEIGHT: 1200 };
    static PHYSICS = {
        GRAVITY_RISE: 0.56, GRAVITY_APEX: 0.34, GRAVITY_FALL: 0.80, GRAVITY_FASTFALL: 1.20,
        APEX_THRESHOLD: 2.3, RUN_SPEED: 5.8, GROUND_ACCEL: 1.85, GROUND_TURN_ACCEL: 3.0,
        AIR_ACCEL: 1.05, GROUND_FRICTION: 0.74, AIR_RESISTANCE: 0.976, WALL_SLIDE_SPEED: 2.0,
        TERMINAL_VELOCITY: 16.5, FASTFALL_TERMINAL: 19.5, DASH_SPEED: 19.0, DASH_DURATION: 8,
        JUMP_POWER: -12.9, JUMP_CUTOFF: 0.50, COYOTE_FRAMES: 7, WALL_COYOTE_FRAMES: 7,
        ENTITY_REPULSION: 1.2
    };
    static PLAYER_SIZE = 24;
    static PLAYER_DIAG = Math.round(24 * Math.SQRT2); // ~34px big Railcannon beam width!
    static COLORS = {
        BG: "#060912", PLAYER: "#ffe64d", PLAYER_EYES: "#0c0f16",
        ENEMY: "#ff2d55", GRUNT: "#ff3864", DRONE: "#48e8f5",
        JUGGERNAUT: "#ff8c24", PHANTOM: "#c45aff", SKITTERER: "#ffad29",
        BOSS: "#ff2447", DASH_ACTIVE: "#48e8f5", OVERDRIVE: "#ffe64d", STEEL: "#111622"
    };
}
