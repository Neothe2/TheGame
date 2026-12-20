# Neon Square

Hyperactive neo-noir action platformer built with HTML5 Canvas, procedural Web Audio foley, and native ES Modules (zero bundler required).

## Running Locally

Because the game uses native ES Modules (`<script type="module">`), serve the folder over HTTP (opening `the_game.html` directly via `file://` will be blocked by browser CORS):

```bash
npx serve .
# or: python -m http.server 8123
```

Then open `http://127.0.0.1:8123/the_game.html`.

Firebase Hosting is configured in `firebase.json` to serve `.` directly and rewrite `/` → `/the_game.html` (ignoring `*.md` and dotfiles).

## Project Structure

```text
├── the_game.html                 # HTML shell, HUD layout, module entry
├── styles.css                    # All layout, HUD, and overlay styles
├── firebase.json                 # Hosting config (serves root directly)
└── src/
    ├── main.js                   # Boots Game with selected ?mode=
    ├── core/
    │   ├── Config.js             # Viewport, world, physics, and palette constants
    │   ├── Utils.js              # Math, RNG, geometry, and raycast helpers
    │   ├── InputHandler.js       # Keyboard/mouse state + input buffering
    │   ├── Camera.js             # Shake, kick, zoom, lookahead, interpolation state
    │   └── Game.js               # Fixed 60 Hz loop, interpolation, mode orchestration
    ├── engine/
    │   ├── AudioSystem.js        # Procedural Web Audio foley & ambience (SoundSystem)
    │   ├── PhysicsSystem.js      # Gravity, friction, AABB collision, separation
    │   ├── ParticleSystem.js     # Particles, casings, float text, decals, arcs
    │   ├── Backdrop.js           # Procedural skyline, rain, grain, post overlays
    │   └── RenderSystem.js       # Level, entities, bullets, offscreen indicators, cursor
    ├── ui/
    │   └── UIManager.js          # HUD bars, banners, boss bar, game-over screen
    ├── world/
    │   └── Level.js              # Arena platform layout, merged edges, lamps
    ├── entities/
    │   ├── Entity.js             # Base Entity & Actor classes
    │   ├── Player.js             # Player movement, dash, scarf, loadout, abilities
    │   ├── Pickups.js            # HealthPacket & OverdrivePacket
    │   ├── Bullet.js             # Bullet & BulletManager
    │   └── enemies/              # BaseEnemy + 6 enemy types + ENEMY_TYPES registry
    ├── combat/
    │   ├── StyleSystem.js        # Rank meter, freshness multiplier, score decay
    │   ├── weapons/              # Weapon base, Uzi, Shotgun, Railgun, VoltKatana
    │   └── abilities/            # EnergyFist, BladeUltimate, MalevolentShrine
    └── modes/
        ├── BaseGameMode.js       # Lifecycle interface for game modes
        ├── WaveMode.js           # Default wave survival mode (WaveManager alias)
        └── index.js              # GAME_MODES registry & createGameMode() factory
```

## Extending the Game

- **New game mode (Story, Boss Rush, Multiplayer):** Extend `BaseGameMode` in `src/modes/`, register it in `GAME_MODES` (`src/modes/index.js`), and launch via `?mode=<id>`.
- **New enemy:** Extend `BaseEnemy` in `src/entities/enemies/`, export it from `src/entities/enemies/index.js`, and add it to `ENEMY_TYPES`.
- **New weapon / ability:** Extend `Weapon` in `src/combat/weapons/` or add a class under `src/combat/abilities/`, then export it from the folder's `index.js`.
- **New maps / arenas:** Parameterize or subclass `Level` in `src/world/Level.js`.
