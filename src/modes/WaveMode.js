import { Config } from "../core/Config.js";
import { Utils } from "../core/Utils.js";
import { OverdrivePacket } from "../entities/Pickups.js";
import { GruntEnemy, DroneEnemy, JuggernautEnemy, PhantomEnemy, SkittererEnemy, BossNemesis } from "../entities/enemies/index.js";
import { BaseGameMode } from "./BaseGameMode.js";

// ================== WAVE DIRECTOR ==================
export class WaveMode extends BaseGameMode {
    constructor(game) {
        super(game, "wave"); this.currentWave = 1; this.state = "inactive"; this.intermissionTimer = 0;
        this.waveConfigs = [
            { wave: 1, title: "WAVE 1", sub: "MARK · FOCUS · FIST", enemies: [{ type: GruntEnemy, count: 4 }, { type: DroneEnemy, count: 2 }, { type: SkittererEnemy, count: 2 }] },
            { wave: 2, title: "WAVE 2", sub: "SHIELD BREACH", enemies: [{ type: GruntEnemy, count: 3 }, { type: DroneEnemy, count: 2 }, { type: JuggernautEnemy, count: 1 }, { type: SkittererEnemy, count: 2 }] },
            { wave: 3, title: "WAVE 3", sub: "CROSSFIRE DUEL", enemies: [{ type: GruntEnemy, count: 3 }, { type: DroneEnemy, count: 2 }, { type: PhantomEnemy, count: 2 }, { type: SkittererEnemy, count: 3 }] },
            { wave: 4, title: "WAVE 4", sub: "FULL OVERDRIVE", enemies: [{ type: GruntEnemy, count: 4 }, { type: DroneEnemy, count: 3 }, { type: JuggernautEnemy, count: 2 }, { type: PhantomEnemy, count: 2 }, { type: SkittererEnemy, count: 4 }] },
            { wave: 5, title: "WAVE 5", sub: "NEMESIS ENGAGED", isBoss: true, enemies: [{ type: BossNemesis, count: 1 }, { type: DroneEnemy, count: 2 }, { type: SkittererEnemy, count: 2 }] }
        ];
        this.spawnLocations = [
            { x: 460, y: 910 }, { x: 760, y: 810 }, { x: 1050, y: 910 }, { x: 380, y: 710 },
            { x: 960, y: 610 }, { x: 260, y: 510 }, { x: 120, y: 360 }, { x: 720, y: 310 },
            { x: 1120, y: 310 }, { x: 600, y: 210, air: true }, { x: 980, y: 260, air: true }, { x: 340, y: 220, air: true }
        ];
    }
    reset() { this.currentWave = 1; this.state = "inactive"; this.intermissionTimer = 0; }
    start() { this.startWave(1); }
    startWave(n) {
        this.currentWave = n; this.state = "active"; this.intermissionTimer = 0;
        const cfg = this.waveConfigs.find((w) => w.wave === n);
        let title = `WAVE ${n}`, sub = `SECTOR ${n}`, list = [];
        if (cfg) { title = cfg.title; sub = cfg.sub; for (const it of cfg.enemies) for (let i = 0; i < it.count; i++) list.push(it.type); }
        else if (n % 5 === 0) {
            sub = "NEMESIS RETURNS"; list.push(BossNemesis);
            for (let i = 0; i < Math.min(5, 2 + Math.floor(n / 5)); i++) list.push(DroneEnemy);
            list.push(JuggernautEnemy, SkittererEnemy, SkittererEnemy);
        } else {
            for (let i = 0; i < 3 + Math.floor(n * 0.7); i++) list.push(GruntEnemy);
            for (let i = 0; i < 2 + Math.floor(n * 0.6); i++) list.push(DroneEnemy);
            for (let i = 0; i < 1 + Math.floor(n * 0.4); i++) list.push(JuggernautEnemy);
            for (let i = 0; i < 1 + Math.floor(n * 0.4); i++) list.push(PhantomEnemy);
            for (let i = 0; i < 2 + Math.floor(n * 0.5); i++) list.push(SkittererEnemy);
        }
        this.game.ui.showWaveBanner(title, sub, false);
        if ((cfg && cfg.isBoss) || n % 5 === 0) this.game.sound.playBossRoar();
        const p = this.game.player, px = p ? p.x + 12 : 100, py = p ? p.y + 12 : 900;
        const near = this.spawnLocations.filter((l) => { const d = Utils.dist(l.x, l.y, px, py); return d > 210 && d < 720; });
        const pool = (near.length >= 4 ? near : this.spawnLocations).slice().sort(() => Math.random() - 0.5);
        for (let i = 0; i < list.length; i++) {
            const loc = pool[i % pool.length];
            const e = new list[i](Utils.clamp(loc.x + Utils.rand(-28, 28), 80, Config.WORLD.WIDTH - 80), loc.air ? loc.y : loc.y - 10);
            e.spawnDelay = 24 + (i % 4) * 5; e.spawnMax = e.spawnDelay;
            if (n > 5 && e.typeName !== "boss") { const b = 1 + (n - 5) * 0.08; e.maxHealth = Math.round(e.maxHealth * b); e.health = e.maxHealth; e.displayHealth = e.maxHealth; }
            this.game.enemies.push(e);
        }
    }
    update(ctxObj) {
        if (this.state === "inactive") { this.startWave(1); return; }
        if (this.state === "active") {
            if (this.game.enemies.filter((e) => !e.isDead).length === 0) {
                this.state = "intermission"; this.intermissionTimer = 90;
                this.game.sound.playWaveClear();
                const bonus = this.currentWave * 500;
                this.game.styleSystem.addPoints(bonus, null, ctxObj);
                this.game.player.heal(30, ctxObj);
                this.game.player.chronoEnergy = this.game.player.chronoMax;
                this.game.ui.showWaveBanner("CLEAR", `+${bonus.toLocaleString()} · +30 HP`, true);
                const p = this.game.player, dx = Utils.clamp(p.x, 60, Config.WORLD.WIDTH - 60);
                this.game.healthPackets.push(new OverdrivePacket(dx + 24, Math.max(100, p.y - 44)));
            }
        } else if (this.state === "intermission" && --this.intermissionTimer <= 0) this.startWave(this.currentWave + 1);
    }
}

export { WaveMode as WaveManager };
