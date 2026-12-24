import { AUTO, BlendModes, Game, HEADLESS, Scale, Scene } from 'phaser';
import type Phaser from 'phaser';
import {
  MAP_MAX_LIGHTS,
  objectVisibleWithFlags,
  type ActiveSpawn,
  type ActiveUniqueSpawn,
  type MapPlayerPosition,
  type RuntimeMapObject,
  type RuntimeMapRecord,
  type RuntimeMapTile,
  type TimePhase,
} from '@pokeworld/core';

export const OVERWORLD_SCENE_KEY = 'overworld';

/** Pixel-art world scale: a 16px tile renders at 32px. */
export const OVERWORLD_PIXEL_SCALE = 2;

export interface OverworldSceneState {
  readonly map: RuntimeMapRecord;
  readonly player: MapPlayerPosition;
  readonly timePhase: TimePhase;
  readonly weather: string;
  readonly zoneName: string;
  readonly prompt: string | null;
  /** Saved quest/world flags; authored map props may appear or disappear. */
  readonly flags?: readonly string[];
  /**
   * Visible wild spawns for this visit (the app's transient spawn state).
   * The scene only draws them; defeat/respawn is application state.
   */
  readonly spawns?: readonly ActiveSpawn[];
  /** Stage-gated unique confrontations, drawn as a distinct marker (#84). */
  readonly uniqueSpawns?: readonly ActiveUniqueSpawn[];
  /** Content-authored fallback fill colours keyed by environment asset id. */
  readonly assetColors?: Readonly<Record<string, string>>;
}

/**
 * A read-only summary of what the scene has rendered. Tests and later scene
 * tickets observe this instead of reaching into Phaser objects.
 */
export interface OverworldSceneSnapshot {
  readonly booted: boolean;
  readonly mapId: string | null;
  readonly player: MapPlayerPosition | null;
  readonly timePhase: TimePhase | null;
  readonly weather: string | null;
  readonly prompt: string | null;
  readonly renderedTiles: number;
  readonly renderedObjects: number;
  readonly renderedLights: number;
  readonly renderedSpawns: number;
  readonly ySorted: boolean;
}

const TILE_PALETTE: Readonly<Record<string, number>> = {
  grass: 0x6fae5a,
  path: 0xc9b27a,
  plaza: 0xbdbaac,
  water: 0x4a90c2,
  bridge: 0x9a6b3f,
  floor: 0xb98d5e,
  rug: 0x8e3b46,
  wall: 0x5a5a66,
  door: 0x7a4a2a,
  lane: 0x8c8c8c,
  flowers: 0x7dbb63,
  stone: 0x9a9a9a,
  counter: 0x6b4a32,
  shelf: 0x4d3a2e,
  leaf: 0x3f7a3a,
  rail: 0x707070,
};
const DEFAULT_TILE_COLOR = 0x777777;

const PHASE_TINT: Readonly<
  Record<TimePhase, { readonly color: number; readonly alpha: number }>
> = {
  dawn: { color: 0xffd2a1, alpha: 0.16 },
  day: { color: 0xffffff, alpha: 0 },
  dusk: { color: 0xff9b6b, alpha: 0.28 },
  night: { color: 0x0a1030, alpha: 0.48 },
};

const WEATHER_TINT: Readonly<
  Record<string, { readonly color: number; readonly alpha: number }>
> = {
  rain: { color: 0x4a6fa5, alpha: 0.18 },
  mist: { color: 0xdfe7ee, alpha: 0.14 },
  snow: { color: 0xeef4ff, alpha: 0.1 },
  sun: { color: 0xffe6a0, alpha: 0.06 },
  sandstorm: { color: 0xd1a05a, alpha: 0.18 },
};

const SITE_COLORS: Readonly<Record<string, number>> = {
  hearthmark: 0xffd35c,
  waypoint: 0x7fd7ff,
  poi: 0xf2f2f2,
  shop: 0x77d67a,
  'healing-service': 0x8ff0a4,
  'field-healing-point': 0x8ff0a4,
  'healing-point': 0x8ff0a4,
  lair: 0xd08cff,
  mill: 0xb08a5a,
  gym: 0xe46a6a,
  'archive-lab': 0x8fb8ff,
  'starter-lab': 0xc8a4ff,
};

/** A visible spawn's marker colour by rarity; shape and shadow carry it too. */
const RARITY_COLORS: Readonly<Record<string, number>> = {
  common: 0xa8e6a3,
  uncommon: 0x7fd7ff,
  rare: 0xffd35c,
  very_rare: 0xff9fd4,
};

/** Taller props get a lighter top face and darker front face (3/4 oblique). */
const OBLIQUE_BLOCK_MIN_HEIGHT = 48;

function tileColor(type: string): number {
  return TILE_PALETTE[type] ?? DEFAULT_TILE_COLOR;
}

function rgbFromHex(hex: string): number {
  return Number.parseInt(hex.slice(1), 16);
}

function tileLookup(map: RuntimeMapRecord): Map<number, RuntimeMapTile> {
  const lookup = new Map<number, RuntimeMapTile>();
  for (const tileset of map.tilesets) {
    for (const tile of tileset.tiles) {
      lookup.set(tileset.firstGid + tile.id, tile);
    }
  }
  return lookup;
}

const DEFAULT_PROP_COLOR = 0x808080;

function propColor(
  assetId: string,
  assetColors: Readonly<Record<string, string>> | undefined,
): number {
  const hex = assetColors?.[assetId];
  return hex === undefined ? DEFAULT_PROP_COLOR : rgbFromHex(hex);
}

function depthOfObject(object: RuntimeMapObject): number | null {
  switch (object.kind) {
    case 'prop':
    case 'npc':
    case 'site':
      return (object.y + object.height) * OVERWORLD_PIXEL_SCALE;
    case 'transition':
    case 'light':
      return null;
  }
}

/**
 * The Phaser 4.3 overworld. It is a pure view: `applyState` receives the
 * application snapshot and redraws; it never dispatches commands or mutates
 * the save. Movement, collision, facing, transitions and interaction live in
 * `@pokeworld/core` and `@pokeworld/application`.
 */
export class OverworldScene extends Scene {
  private ready = false;
  private pending: OverworldSceneState | null = null;
  private rendered: OverworldSceneState | null = null;
  private renderedMap: RuntimeMapRecord | null = null;
  private renderedFlagsKey = '';
  private renderedPhase: TimePhase | null = null;
  private renderedWeather: string | null = null;
  private playerNode: Phaser.GameObjects.Container | null = null;
  private worldDrawn: Array<{ destroy(): void }> = [];
  private atmosphereDrawn: Array<{ destroy(): void }> = [];
  private spawnDrawn: Array<{ destroy(): void }> = [];
  private renderedSpawnKey = '';
  private renderedTiles = 0;
  private renderedObjects = 0;
  private renderedLights = 0;
  private renderedSpawns = 0;
  private ySorted = true;

  constructor() {
    super({ key: OVERWORLD_SCENE_KEY });
  }

  create(): void {
    this.ready = true;
    this.cameras.main.setRoundPixels(true);
    if (this.pending !== null) {
      const state = this.pending;
      this.pending = null;
      this.applyState(state);
    }
  }

  /** Apply one application snapshot; safe before the scene has booted. */
  applyState(state: OverworldSceneState): void {
    this.pending = state;
    if (!this.ready) return;
    const flagsKey = [...(state.flags ?? [])].sort().join('|');
    if (this.renderedMap !== state.map || this.renderedFlagsKey !== flagsKey) {
      this.clearWorld();
      this.buildWorld(state);
    }
    this.applySpawns(state);
    this.positionPlayer(state.player);
    if (
      this.renderedPhase !== state.timePhase ||
      this.renderedWeather !== state.weather ||
      this.atmosphereDrawn.length === 0
    ) {
      this.buildAtmosphere(state);
    }
    this.rendered = state;
  }

  getSnapshot(): OverworldSceneSnapshot {
    const state = this.rendered;
    return {
      booted: this.ready,
      mapId: state?.map.id ?? null,
      player: state?.player ?? null,
      timePhase: state?.timePhase ?? null,
      weather: state?.weather ?? null,
      prompt: state?.prompt ?? null,
      renderedTiles: this.renderedTiles,
      renderedObjects: this.renderedObjects,
      renderedLights: this.renderedLights,
      renderedSpawns: this.renderedSpawns,
      ySorted: this.ySorted,
    };
  }

  private clearWorld(): void {
    for (const object of this.worldDrawn) object.destroy();
    this.worldDrawn = [];
    this.clearSpawnNodes();
    this.playerNode = null;
    this.clearAtmosphere();
    this.renderedMap = null;
    this.renderedFlagsKey = '';
    this.renderedPhase = null;
    this.renderedWeather = null;
    this.renderedTiles = 0;
    this.renderedObjects = 0;
    this.renderedLights = 0;
    this.renderedSpawns = 0;
    this.ySorted = true;
  }

  private clearSpawnNodes(): void {
    for (const node of this.spawnDrawn) node.destroy();
    this.spawnDrawn = [];
    this.renderedSpawnKey = '';
    this.renderedSpawns = 0;
  }

  /**
   * Draw the visible spawn markers for the current spawn state. Walking
   * without changing spawns does not rebuild them; a defeat or rest refreshes
   * only the markers while the map stays mounted.
   */
  private applySpawns(state: OverworldSceneState): void {
    const map = this.renderedMap;
    if (map === null) return;
    const spawns = state.spawns ?? [];
    const uniqueSpawns = state.uniqueSpawns ?? [];
    const key = `${map.id}|${spawns.map((spawn) => spawn.spawnId).join(',')}|unique:${uniqueSpawns
      .map((spawn) => spawn.spawnId)
      .join(',')}`;
    if (key === this.renderedSpawnKey) return;
    this.clearSpawnNodes();
    const tile = map.tileWidth * OVERWORLD_PIXEL_SCALE;
    for (const spawn of spawns) {
      const x = (spawn.tileX + 0.5) * tile;
      const footY = (spawn.tileY + 1) * tile;
      const color = RARITY_COLORS[spawn.rarity] ?? 0xffffff;
      const shadow = this.add
        .ellipse(x, footY - 2, 19, 7, 0x000000, 0.26)
        .setDepth(footY - 0.5);
      const body = this.add
        .ellipse(x, footY - 18, 18, 14, color, 0.95)
        .setDepth(footY);
      const eye = this.add
        .circle(x + 4, footY - 20, 2.4, 0x101418, 0.85)
        .setDepth(footY + 0.01);
      this.spawnDrawn.push(shadow, body, eye);
      this.renderedSpawns += 1;
    }
    for (const spawn of uniqueSpawns) {
      const x = (spawn.tileX + 0.5) * tile;
      const footY = (spawn.tileY + 1) * tile;
      const shadow = this.add
        .ellipse(x, footY - 2, 24, 9, 0x000000, 0.3)
        .setDepth(footY - 0.5);
      const body = this.add
        .rectangle(x, footY - 22, 22, 22, 0xffd35c, 0.98)
        .setDepth(footY)
        .setAngle(45);
      const core = this.add
        .circle(x, footY - 22, 4, 0xfff6d6, 0.95)
        .setDepth(footY + 0.01);
      this.spawnDrawn.push(shadow, body, core);
      this.renderedSpawns += 1;
    }
    this.renderedSpawnKey = key;
  }

  private clearAtmosphere(): void {
    for (const object of this.atmosphereDrawn) object.destroy();
    this.atmosphereDrawn = [];
  }

  private drawLayer(
    map: RuntimeMapRecord,
    lookup: ReadonlyMap<number, RuntimeMapTile>,
    layer: 'ground' | 'detail' | 'overhead',
    depth: number,
  ): Phaser.GameObjects.Graphics {
    const graphics = this.add.graphics().setDepth(depth);
    const size = map.tileWidth * OVERWORLD_PIXEL_SCALE;
    const data = map.layers[layer];
    for (let index = 0; index < data.length; index += 1) {
      const gid = data[index] ?? 0;
      if (gid === 0) continue;
      const tile = lookup.get(gid);
      const color = tileColor(tile?.type ?? '');
      const x = (index % map.width) * size;
      const y = Math.floor(index / map.width) * size;
      if (layer === 'detail') {
        graphics.fillStyle(color, 0.95);
        graphics.fillRect(x + size * 0.2, y + size * 0.2, size * 0.6, size * 0.6);
      } else {
        graphics.fillStyle(color, 1);
        graphics.fillRect(x, y, size, size);
        // A thin darker foot line gives the ground a 3/4 oblique cue.
        graphics.fillStyle(0x000000, 0.08);
        graphics.fillRect(x, y + size - 2, size, 2);
      }
      this.renderedTiles += 1;
    }
    this.worldDrawn.push(graphics);
    return graphics;
  }

  private buildWorld(state: OverworldSceneState): void {
    const map = state.map;
    this.renderedMap = map;
    this.cameras.main.setBackgroundColor('#151a1f');
    const worldWidth = map.width * map.tileWidth * OVERWORLD_PIXEL_SCALE;
    const worldHeight = map.height * map.tileHeight * OVERWORLD_PIXEL_SCALE;
    this.cameras.main.setBounds(0, 0, worldWidth, worldHeight);
    const lookup = tileLookup(map);
    this.drawLayer(map, lookup, 'ground', -1000);
    this.drawLayer(map, lookup, 'detail', -900);
    this.drawLayer(map, lookup, 'overhead', 5000);

    const flags = new Set(state.flags ?? []);
    this.renderedFlagsKey = [...flags].sort().join('|');
    for (const object of map.objects) {
      if (object.kind === 'light' || object.kind === 'transition') continue;
      if (!objectVisibleWithFlags(object, flags)) continue;
      const depth = depthOfObject(object);
      if (depth !== null) {
        this.drawSortedObject(object, depth, state.assetColors);
      }
    }

    this.playerNode = this.makePlayerNode();
    this.positionPlayer(state.player);
    this.cameras.main.startFollow(this.playerNode, true, 0.14, 0.14);
    this.cameras.main.centerOn(
      this.playerNode.x,
      this.playerNode.y - map.tileHeight * OVERWORLD_PIXEL_SCALE,
    );
    this.buildAtmosphere(state);
  }

  private drawShadow(
    x: number,
    footY: number,
    width: number,
  ): Phaser.GameObjects.Ellipse {
    const shadow = this.add.ellipse(x, footY, width, Math.max(5, width * 0.35), 0x000000, 0.25);
    shadow.setDepth(footY - 0.5);
    this.worldDrawn.push(shadow);
    return shadow;
  }

  private drawSortedObject(
    object: RuntimeMapObject,
    depth: number,
    assetColors: Readonly<Record<string, string>> | undefined,
  ): void {
    if (object.kind === 'light' || object.kind === 'transition') return;
    const x = object.x * OVERWORLD_PIXEL_SCALE;
    const y = object.y * OVERWORLD_PIXEL_SCALE;
    const width = object.width * OVERWORLD_PIXEL_SCALE;
    const height = object.height * OVERWORLD_PIXEL_SCALE;
    if (object.kind === 'prop') {
      const color = propColor(object.assetId, assetColors);
      this.drawShadow(x + width / 2, depth - 2, width * 0.82);
      const body = this.add
        .rectangle(x, y, width, height, color)
        .setOrigin(0, 0)
        .setDepth(depth);
      this.worldDrawn.push(body);
      if (height >= OBLIQUE_BLOCK_MIN_HEIGHT) {
        // A lighter top face and darker front face read as a 3/4 oblique block.
        const top = this.add
          .rectangle(x, y, width, height * 0.35, 0xffffff, 0.18)
          .setOrigin(0, 0)
          .setDepth(depth + 0.01);
        const front = this.add
          .rectangle(x, y + height * 0.65, width, height * 0.35, 0x000000, 0.18)
          .setOrigin(0, 0)
          .setDepth(depth + 0.01);
        this.worldDrawn.push(top, front);
      }
      this.renderedObjects += 1;
      return;
    }
    if (object.kind === 'npc') {
      this.drawShadow(x + width / 2, depth - 2, width * 0.7);
      const body = this.add
        .rectangle(x + width / 2, y + height * 0.65, width * 0.65, height * 0.6, 0x4f7fbf)
        .setOrigin(0.5, 0.5)
        .setDepth(depth);
      const head = this.add
        .ellipse(x + width / 2, y + height * 0.28, width * 0.4, height * 0.4, 0xf1c9a5)
        .setDepth(depth + 0.01);
      const facing = this.add
        .rectangle(
          x + width / 2,
          y + height * 0.08,
          width * 0.3,
          height * 0.12,
          0xf6e7a3,
        )
        .setDepth(depth + 0.02);
      this.worldDrawn.push(body, head, facing);
      this.renderedObjects += 1;
      return;
    }
    if (object.kind !== 'site') return;
    // Site marker.
    const marker = this.add
      .rectangle(x + width / 2, y + height / 2, width * 0.55, height * 0.55, SITE_COLORS[object.siteKind] ?? 0xffffff, 0.8)
      .setDepth(depth + 0.02)
      .setAngle(45);
    this.worldDrawn.push(marker);
    this.renderedObjects += 1;
  }

  private makePlayerNode(): Phaser.GameObjects.Container {
    const container = this.add.container(0, 0);
    const shadow = this.add.ellipse(0, -2, 26, 9, 0x000000, 0.3);
    const body = this.add
      .rectangle(0, 0, 20, 30, 0xe8e2d0)
      .setOrigin(0.5, 1);
    const head = this.add.ellipse(0, -28, 16, 14, 0xf1c9a5);
    const cap = this.add.rectangle(0, -34, 18, 7, 0x3a6ea5);
    container.add([shadow, body, head, cap]);
    this.worldDrawn.push(container);
    return container;
  }

  private positionPlayer(player: MapPlayerPosition): void {
    const map = this.renderedMap;
    const node = this.playerNode;
    if (map === null || node === null) return;
    const tile = map.tileWidth * OVERWORLD_PIXEL_SCALE;
    node.setPosition((player.tileX + 0.5) * tile, (player.tileY + 1) * tile);
    node.setDepth((player.tileY + 1) * tile);
    this.ySorted = this.ySorted && node.depth === (player.tileY + 1) * tile;
  }

  private buildAtmosphere(state: OverworldSceneState): void {
    this.clearAtmosphere();
    const map = this.renderedMap;
    if (map === null) return;
    this.renderedPhase = state.timePhase;
    this.renderedWeather = state.weather;
    const worldWidth = map.width * map.tileWidth * OVERWORLD_PIXEL_SCALE;
    const worldHeight = map.height * map.tileHeight * OVERWORLD_PIXEL_SCALE;
    const phase = PHASE_TINT[state.timePhase];
    if (phase.alpha > 0) {
      const overlay = this.add
        .rectangle(0, 0, worldWidth, worldHeight, phase.color, phase.alpha)
        .setOrigin(0, 0)
        .setDepth(100000);
      this.atmosphereDrawn.push(overlay);
    }
    const lights = map.objects
      .filter((object) => object.kind === 'light')
      .slice(0, MAP_MAX_LIGHTS);
    if (lights.length > 0 && state.timePhase !== 'day') {
      const graphics = this.add
        .graphics()
        .setDepth(100001)
        .setBlendMode(BlendModes.ADD);
      for (const light of lights) {
        if (light.kind !== 'light') continue;
        graphics.fillStyle(rgbFromHex(light.color), light.intensity * 0.35);
        graphics.fillCircle(
          light.x * OVERWORLD_PIXEL_SCALE,
          light.y * OVERWORLD_PIXEL_SCALE,
          light.radius * OVERWORLD_PIXEL_SCALE,
        );
      }
      this.atmosphereDrawn.push(graphics);
    }
    this.renderedLights = lights.length;
    this.drawWeather(state.weather, worldWidth, worldHeight);
  }

  private drawWeather(
    weather: string,
    worldWidth: number,
    worldHeight: number,
  ): void {
    const tint = WEATHER_TINT[weather];
    if (tint !== undefined && tint.alpha > 0) {
      const overlay = this.add
        .rectangle(0, 0, worldWidth, worldHeight, tint.color, tint.alpha)
        .setOrigin(0, 0)
        .setDepth(100002);
      this.atmosphereDrawn.push(overlay);
    }
    if (weather === 'rain' || weather === 'snow' || weather === 'mist') {
      const graphics = this.add.graphics().setDepth(100003);
      const count = weather === 'rain' ? 64 : 40;
      for (let index = 0; index < count; index += 1) {
        const x = (index * 97 + 13) % Math.max(1, worldWidth);
        const y = (index * 61 + 29) % Math.max(1, worldHeight);
        if (weather === 'rain') {
          graphics.lineStyle(2, 0xaad4ff, 0.35);
          graphics.lineBetween(x, y, x - 5, y + 16);
        } else if (weather === 'snow') {
          graphics.fillStyle(0xffffff, 0.7);
          graphics.fillCircle(x, y, 2);
        } else {
          graphics.fillStyle(0xffffff, 0.06);
          graphics.fillRect(x, y, worldWidth * 0.4, 10);
        }
      }
      this.atmosphereDrawn.push(graphics);
    }
  }
}

export interface OverworldGameOptions {
  readonly parent: HTMLElement;
  /** `headless` boots the same scene under HEADLESS for tests. */
  readonly renderer?: 'auto' | 'headless';
  readonly width?: number;
  readonly height?: number;
}

/** Construct the Phaser game that hosts the overworld scene. */
export function createOverworldGame(options: OverworldGameOptions): Phaser.Game {
  const headless = options.renderer === 'headless';
  const width = options.width ?? 480;
  const height = options.height ?? 270;
  const config: Phaser.Types.Core.GameConfig = {
    type: headless ? HEADLESS : AUTO,
    parent: options.parent,
    width,
    height,
    backgroundColor: '#151a1f',
    banner: false,
    autoFocus: false,
    scene: [OverworldScene],
    scale: headless
      ? { mode: Scale.NONE, width, height }
      : {
          mode: Scale.RESIZE,
          autoCenter: Scale.CENTER_BOTH,
          width: '100%',
          height: '100%',
        },
    render: { antialias: false, pixelArt: true },
    audio: { noAudio: true },
  };
  return new Game(config);
}
