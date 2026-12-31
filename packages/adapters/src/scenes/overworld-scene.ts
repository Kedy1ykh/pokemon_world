import { AUTO, BlendModes, Game, HEADLESS, Scale, Scene } from 'phaser';
import type Phaser from 'phaser';
import type { FollowerActor } from '@pokeworld/application';
import {
  MAP_DIRECTION_OFFSETS,
  MAP_MAX_LIGHTS,
  objectVisibleWithFlags,
  type ActiveSpawn,
  type ActiveUniqueSpawn,
  type MapDirection,
  type MapPlayerPosition,
  type RuntimeMapObject,
  type RuntimeMapRecord,
  type RuntimeMapTile,
  type TimePhase,
} from '@pokeworld/core';

export const OVERWORLD_SCENE_KEY = 'overworld';

/** Pixel-art world scale: a 16px tile renders at 32px. */
export const OVERWORLD_PIXEL_SCALE = 2;

export interface OverworldSceneArt {
  /** Resolved T0 environment sheet URLs keyed by manifest asset id. */
  readonly environmentUrls: Readonly<Record<string, string>>;
  /** Environment sheet grids keyed by manifest asset id. */
  readonly environmentSheets: Readonly<Record<string, OverworldEnvironmentSheet>>;
  /** Resolved T0 actor sheet URLs keyed by manifest asset id. */
  readonly actorUrls: Readonly<Record<string, string>>;
  /** T0 NPC sheet row keyed by content cast id. */
  readonly npcSpriteRows: Readonly<Record<string, number>>;
  /** T2 PMD Idle sheets keyed by form key. */
  readonly overworldSprites: Readonly<Record<string, OverworldSpriteSheet>>;
}

export interface OverworldSpriteSheet {
  readonly url: string;
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly columns: number;
  readonly rows: number;
}

export interface OverworldEnvironmentSheet {
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly columns: number;
  readonly rows: number;
}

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
  /** Resolved environment art; absent keeps the colour-block fallback. */
  readonly art?: OverworldSceneArt;
  /**
   * The active-lead follower to draw, or null/absent when it is hidden or
   * absent. The application derives it from the saved party; the scene only
   * draws and trails it.
   */
  readonly follower?: OverworldFollower | null;
}

export type OverworldFollower = FollowerActor;

export interface OverworldFollowerSnapshot extends OverworldFollower {
  readonly tileX: number;
  readonly tileY: number;
  readonly facing: MapDirection;
  /** True when the follower is drawn with a PMD sprite, false for the marker fallback. */
  readonly art: boolean;
}

/** The follower trails the recorded player path by this many tiles. */
export const FOLLOWER_TRAIL_LAG = 1;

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
  readonly renderedArtTiles: number;
  readonly renderedActorSprites: number;
  readonly renderedArtObjects: number;
  readonly renderedArtSpawns: number;
  readonly renderedObjects: number;
  readonly renderedLights: number;
  readonly renderedSpawns: number;
  readonly renderedFollowers: number;
  readonly renderedFollowerArt: number;
  readonly follower: OverworldFollowerSnapshot | null;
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

/** T0 environment tiles are authored as 32 px cells, like the scaled world. */
const ART_TILESET_CELL = 32;
const TILESET_TEXTURE_PREFIX = 'tileset:';
const ACTOR_TEXTURE_PREFIX = 'actor:';
const PLAYER_ART_ID = 'sprite:player';
const NPC_ART_ID = 'sprite:npc-set';
const ACTOR_SHEET_CELL = 32;
const ACTOR_SHEET_COLUMNS = 4;
const ACTOR_DIRECTION_COLUMN: Readonly<Record<MapDirection, number>> = {
  down: 0,
  left: 1,
  right: 2,
  up: 3,
};
const OVERWORLD_SPRITE_TEXTURE_PREFIX = 'pmd:';
const PMD_DIRECTION_ROW: Readonly<Record<MapDirection, number>> = {
  down: 0,
  left: 2,
  right: 6,
  up: 4,
};
const T0_TILESET_COLUMNS = 8;
const PROP_ART_COLUMNS = 8;

function tileFrame(row: number, column: number): number {
  return row * T0_TILESET_COLUMNS + column;
}

/**
 * Tile-vocabulary to T0 tileset cell. Cells follow the art pack's 8x8
 * row-major sheet (grass-0, path, water, cobble, fences, walls, overlays).
 * A type without a cell keeps the existing flat-colour fallback.
 */
const TILE_ART_FRAME: Readonly<Record<string, number>> = {
  grass: tileFrame(0, 0),
  path: tileFrame(1, 4),
  plaza: tileFrame(3, 1),
  water: tileFrame(2, 0),
  bridge: tileFrame(5, 5),
  floor: tileFrame(3, 1),
  wall: tileFrame(6, 7),
  door: tileFrame(7, 3),
  lane: tileFrame(3, 3),
  flowers: tileFrame(0, 3),
  stone: tileFrame(3, 0),
  counter: tileFrame(7, 0),
  shelf: tileFrame(7, 0),
  leaf: tileFrame(4, 1),
  rail: tileFrame(5, 0),
};

/** Transparent atlas cells need an opaque base from the same sheet. */
const TILE_ART_BASE: Readonly<Record<string, string>> = {
  bridge: 'water',
  door: 'floor',
  rail: 'grass',
};

function propFrame(row: number, column: number): number {
  return row * PROP_ART_COLUMNS + column;
}

/** T0 props sheet cells, row-major (trees, crops/fences, furniture/well). */
const PROP_ART_FRAMES: Readonly<Record<string, number>> = {
  'tree-big': propFrame(0, 0),
  'tree-small': propFrame(0, 1),
  bush: propFrame(0, 2),
  'bush-flower': propFrame(0, 3),
  rock: propFrame(0, 4),
  'rock-pair': propFrame(0, 5),
  signpost: propFrame(0, 6),
  lantern: propFrame(0, 7),
  'flower-clump-white': propFrame(1, 0),
  'flower-clump-yellow': propFrame(1, 1),
  'flower-clump-rose': propFrame(1, 2),
  'tall-grass': propFrame(1, 3),
  'crop-sprout': propFrame(1, 4),
  'crop-grown': propFrame(1, 5),
  scarecrow: propFrame(1, 6),
  haystack: propFrame(1, 7),
  'fence-straight': propFrame(2, 0),
  'fence-post': propFrame(2, 1),
  'fence-corner': propFrame(2, 2),
  gate: propFrame(2, 3),
  stump: propFrame(2, 4),
  log: propFrame(2, 5),
  'stone-wall': propFrame(2, 6),
  mushrooms: propFrame(2, 7),
  well: propFrame(3, 0),
  barrel: propFrame(3, 1),
  crate: propFrame(3, 2),
  bench: propFrame(3, 3),
  basket: propFrame(3, 4),
  'trail-marker': propFrame(3, 5),
  beehive: propFrame(3, 6),
  planter: propFrame(3, 7),
};

/** T0 buildings sheet is 2x2, row-major. */
const BUILDING_ART_FRAMES: Readonly<Record<string, number>> = {
  archive: 0,
  gym: 1,
  'healing-shop': 2,
  cottage: 3,
};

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

function tilesetTextureKey(assetId: string): string {
  return `${TILESET_TEXTURE_PREFIX}${assetId}`;
}

function actorTextureKey(assetId: string): string {
  return `${ACTOR_TEXTURE_PREFIX}${assetId}`;
}

function environmentSheetTextureKey(assetId: string): string {
  return `sheet:${assetId}`;
}

function overworldSpriteTextureKey(formKey: string): string {
  return `${OVERWORLD_SPRITE_TEXTURE_PREFIX}${formKey}`;
}

function followerKey(actor: OverworldFollower): string {
  return `${actor.instanceId}|${actor.speciesId}|${actor.formKey}`;
}

/**
 * Where a freshly shown follower appears: the tile behind the player's
 * facing when that tile is on the map, so it reappears beside the player
 * rather than on top of it. This is placement only, not pathfinding or
 * collision: the player is free to walk back over it.
 */
function followerStartTrail(
  map: RuntimeMapRecord,
  player: MapPlayerPosition,
): Array<{ readonly tileX: number; readonly tileY: number }> {
  const offset = MAP_DIRECTION_OFFSETS[player.facing];
  const tileX = player.tileX - offset.dx;
  const tileY = player.tileY - offset.dy;
  if (tileX < 0 || tileY < 0 || tileX >= map.width || tileY >= map.height) {
    return [{ tileX: player.tileX, tileY: player.tileY }];
  }
  return [
    { tileX, tileY },
    { tileX: player.tileX, tileY: player.tileY },
  ];
}

function propArtFrame(artFrame: string): number | null {
  return BUILDING_ART_FRAMES[artFrame] ?? PROP_ART_FRAMES[artFrame] ?? null;
}

function isBuildingArtFrame(artFrame: string | undefined): boolean {
  return artFrame !== undefined && BUILDING_ART_FRAMES[artFrame] !== undefined;
}

function playerFrame(facing: MapDirection): number {
  return ACTOR_DIRECTION_COLUMN[facing] * ACTOR_SHEET_COLUMNS;
}

function npcFrame(row: number, facing: MapDirection): number {
  return row * ACTOR_SHEET_COLUMNS + ACTOR_DIRECTION_COLUMN[facing];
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
  private playerSprite: Phaser.GameObjects.Sprite | null = null;
  private followerNode: Phaser.GameObjects.Container | null = null;
  private followerSprite: Phaser.GameObjects.Sprite | null = null;
  private followerSpriteColumns = 0;
  private followerKey = '';
  private followerArt = false;
  private followerTrail: Array<{ readonly tileX: number; readonly tileY: number }> = [];
  private pendingFollowerTrail: {
    readonly key: string;
    readonly trail: Array<{ readonly tileX: number; readonly tileY: number }>;
  } | null = null;
  private renderedFollower: OverworldFollowerSnapshot | null = null;
  private renderedFollowers = 0;
  private renderedFollowerArt = 0;
  private worldDrawn: Array<{ destroy(): void }> = [];
  private atmosphereDrawn: Array<{ destroy(): void }> = [];
  private spawnDrawn: Array<{ destroy(): void }> = [];
  private renderedSpawnKey = '';
  private renderedTiles = 0;
  private renderedArtTiles = 0;
  private renderedActorSprites = 0;
  private renderedArtObjects = 0;
  private renderedArtSpawns = 0;
  private renderedObjects = 0;
  private renderedLights = 0;
  private renderedSpawns = 0;
  private ySorted = true;
  private artLoadStarted = false;
  private readonly artLoadKeys = new Set<string>();
  private readonly artLoadAttempted = new Set<string>();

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
    this.ensureArtTextures(state);
    const flagsKey = [...(state.flags ?? [])].sort().join('|');
    const sameMap = this.renderedMap?.id === state.map.id;
    if (!sameMap || this.renderedFlagsKey !== flagsKey) {
      // A same-map rebuild (authored prop visibility from a flag) must not
      // lose the follower's recorded trail. Map changes, hiding, and art
      // reloads still reset it.
      this.pendingFollowerTrail =
        sameMap && this.followerNode !== null
          ? { key: this.followerKey, trail: this.followerTrail }
          : null;
      this.clearWorld();
      this.buildWorld(state);
    }
    this.applySpawns(state);
    this.positionPlayer(state.player);
    this.applyFollower(state);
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
      renderedArtTiles: this.renderedArtTiles,
      renderedActorSprites: this.renderedActorSprites,
      renderedArtObjects: this.renderedArtObjects,
      renderedArtSpawns: this.renderedArtSpawns,
      renderedObjects: this.renderedObjects,
      renderedLights: this.renderedLights,
      renderedSpawns: this.renderedSpawns,
      renderedFollowers: this.renderedFollowers,
      renderedFollowerArt: this.renderedFollowerArt,
      follower: this.renderedFollower === null ? null : { ...this.renderedFollower },
      ySorted: this.ySorted,
    };
  }

  private clearWorld(): void {
    for (const object of this.worldDrawn) object.destroy();
    this.worldDrawn = [];
    this.clearSpawnNodes();
    this.clearFollower();
    this.playerNode = null;
    this.playerSprite = null;
    this.clearAtmosphere();
    this.renderedMap = null;
    this.renderedFlagsKey = '';
    this.renderedPhase = null;
    this.renderedWeather = null;
    this.renderedTiles = 0;
    this.renderedArtTiles = 0;
    this.renderedActorSprites = 0;
    this.renderedArtObjects = 0;
    this.renderedObjects = 0;
    this.renderedLights = 0;
    this.renderedSpawns = 0;
    this.renderedFollowers = 0;
    this.renderedFollowerArt = 0;
    this.ySorted = true;
  }

  private destroyFollowerNode(): void {
    if (this.followerNode !== null) {
      if (this.followerArt) {
        this.renderedActorSprites = Math.max(0, this.renderedActorSprites - 1);
      }
      this.followerNode.destroy();
    }
    this.followerNode = null;
    this.followerSprite = null;
    this.followerSpriteColumns = 0;
    this.followerArt = false;
    this.renderedFollower = null;
    this.renderedFollowers = 0;
    this.renderedFollowerArt = 0;
  }

  private clearFollower(): void {
    this.destroyFollowerNode();
    this.followerKey = '';
    this.followerTrail = [];
  }

  private clearSpawnNodes(): void {
    for (const node of this.spawnDrawn) node.destroy();
    this.spawnDrawn = [];
    this.renderedSpawnKey = '';
    this.renderedSpawns = 0;
    this.renderedArtSpawns = 0;
  }

  private queueArtSheet(
    key: string,
    url: string,
    frameWidth: number,
    frameHeight: number,
  ): boolean {
    if (
      this.textures.exists(key) ||
      this.artLoadKeys.has(key) ||
      this.artLoadAttempted.has(key)
    ) {
      return false;
    }
    this.artLoadAttempted.add(key);
    this.artLoadKeys.add(key);
    this.load.spritesheet(key, url, {
      frameWidth,
      frameHeight,
    });
    return true;
  }

  /**
   * Load the map tileset and actor artwork once. The first draw may start with
   * the colour/token fallback; when a sheet lands the world is rebuilt in place.
   */
  private ensureArtTextures(state: OverworldSceneState): void {
    const art = state.art;
    if (art === undefined) return;
    let queued = false;
    for (const tileset of state.map.tilesets) {
      const url = art.environmentUrls[tileset.assetId];
      if (url === undefined) continue;
      const sheet = art.environmentSheets[tileset.assetId];
      if (
        this.queueArtSheet(
          tilesetTextureKey(tileset.assetId),
          url,
          sheet?.frameWidth ?? ART_TILESET_CELL,
          sheet?.frameHeight ?? ART_TILESET_CELL,
        )
      ) {
        queued = true;
      }
    }
    for (const assetId of [PLAYER_ART_ID, NPC_ART_ID]) {
      const url = art.actorUrls[assetId];
      if (url === undefined) continue;
      if (
        this.queueArtSheet(
          actorTextureKey(assetId),
          url,
          ACTOR_SHEET_CELL,
          ACTOR_SHEET_CELL,
        )
      ) {
        queued = true;
      }
    }
    for (const object of state.map.objects) {
      if (object.kind !== 'prop') continue;
      const assetId = object.assetId;
      const sheet = art.environmentSheets[assetId];
      if (sheet === undefined) continue;
      const url = art.environmentUrls[assetId];
      if (url === undefined) continue;
      if (
        this.queueArtSheet(
          environmentSheetTextureKey(assetId),
          url,
          sheet.frameWidth,
          sheet.frameHeight,
        )
      ) {
        queued = true;
      }
    }
    const visibleForms = new Set<string>();
    for (const spawn of state.spawns ?? []) visibleForms.add(spawn.formKey);
    for (const spawn of state.uniqueSpawns ?? []) visibleForms.add(spawn.formKey);
    if (state.follower !== undefined && state.follower !== null) {
      // The current form's sheet is preferred; the base-species sheet is the
      // accepted fallback for forms with no admitted overworld sprite.
      visibleForms.add(state.follower.formKey);
      visibleForms.add(state.follower.speciesId);
    }
    for (const formKey of visibleForms) {
      const sheet = art.overworldSprites[formKey];
      if (sheet === undefined) continue;
      if (
        this.queueArtSheet(
          overworldSpriteTextureKey(formKey),
          sheet.url,
          sheet.frameWidth,
          sheet.frameHeight,
        )
      ) {
        queued = true;
      }
    }
    if (!queued) return;
    if (!this.artLoadStarted) {
      this.artLoadStarted = true;
      this.load.once('complete', () => {
        this.artLoadStarted = false;
        this.artLoadKeys.clear();
        if (!this.ready || this.rendered === null) return;
        this.renderedMap = null;
        this.renderedFlagsKey = '';
        this.applyState(this.rendered);
      });
    }
    if (!this.load.isLoading()) this.load.start();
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
    const drawSpecies = (
      formKey: string,
      facing: MapDirection,
      x: number,
      footY: number,
      shadowWidth: number,
    ): Phaser.GameObjects.Sprite | null => {
      const sheet = state.art?.overworldSprites[formKey];
      const texture = overworldSpriteTextureKey(formKey);
      if (sheet === undefined || !this.textures.exists(texture)) return null;
      this.spawnDrawn.push(
        this.add
          .ellipse(x, footY - 2, shadowWidth, 7, 0x000000, 0.26)
          .setDepth(footY - 0.5),
      );
      this.renderedArtSpawns += 1;
      return this.add
        .sprite(
          x,
          footY,
          texture,
          PMD_DIRECTION_ROW[facing] * sheet.columns,
        )
        .setOrigin(0.5, 1)
        .setDepth(footY);
    };
    for (const spawn of spawns) {
      const x = (spawn.tileX + 0.5) * tile;
      const footY = (spawn.tileY + 1) * tile;
      const artSprite = drawSpecies(
        spawn.formKey,
        spawn.facing,
        x,
        footY,
        19,
      );
      if (artSprite !== null) {
        this.spawnDrawn.push(artSprite);
        this.renderedSpawns += 1;
        continue;
      }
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
      const artSprite = drawSpecies(
        spawn.formKey,
        spawn.facing,
        x,
        footY,
        24,
      );
      if (artSprite !== null) {
        const sheet = state.art?.overworldSprites[spawn.formKey];
        if (sheet !== undefined) {
          this.spawnDrawn.push(
            this.add
              .rectangle(
                x,
                footY - sheet.frameHeight / 2,
                30,
                30,
                0xffd35c,
                0.22,
              )
              .setAngle(45)
              .setDepth(footY - 0.01),
          );
        }
        this.spawnDrawn.push(artSprite);
        this.renderedSpawns += 1;
        continue;
      }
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
    artKey: string | null = null,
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
      if (layer === 'ground' && artKey !== null) {
        const type = tile?.type ?? '';
        const frames: number[] = [];
        const baseType = TILE_ART_BASE[type];
        if (baseType !== undefined) {
          const baseFrame = TILE_ART_FRAME[baseType];
          if (baseFrame !== undefined) frames.push(baseFrame);
        }
        const frame = TILE_ART_FRAME[type];
        if (frame !== undefined) frames.push(frame);
        for (const artFrame of frames) {
          this.worldDrawn.push(
            this.add
              .image(x + size / 2, y + size / 2, artKey, artFrame)
              .setDisplaySize(size, size)
              .setDepth(depth + 0.1),
          );
          this.renderedArtTiles += 1;
        }
      }
      this.renderedTiles += 1;
    }
    this.worldDrawn.push(graphics);
    return graphics;
  }

  private tilesetArtKey(
    map: RuntimeMapRecord,
    art: OverworldSceneArt | undefined,
  ): string | null {
    if (art === undefined) return null;
    for (const tileset of map.tilesets) {
      if (art.environmentUrls[tileset.assetId] === undefined) continue;
      const key = tilesetTextureKey(tileset.assetId);
      if (this.textures.exists(key)) return key;
    }
    return null;
  }

  private buildWorld(state: OverworldSceneState): void {
    const map = state.map;
    this.renderedMap = map;
    this.cameras.main.setBackgroundColor('#151a1f');
    const worldWidth = map.width * map.tileWidth * OVERWORLD_PIXEL_SCALE;
    const worldHeight = map.height * map.tileHeight * OVERWORLD_PIXEL_SCALE;
    this.cameras.main.setBounds(0, 0, worldWidth, worldHeight);
    const lookup = tileLookup(map);
    this.drawLayer(
      map,
      lookup,
      'ground',
      -1000,
      this.tilesetArtKey(map, state.art),
    );
    this.drawLayer(map, lookup, 'detail', -900);
    this.drawLayer(map, lookup, 'overhead', 5000);

    const flags = new Set(state.flags ?? []);
    this.renderedFlagsKey = [...flags].sort().join('|');
    for (const object of map.objects) {
      if (object.kind === 'light' || object.kind === 'transition') continue;
      if (!objectVisibleWithFlags(object, flags)) continue;
      const depth = depthOfObject(object);
      if (depth !== null) {
        this.drawSortedObject(object, depth, state.assetColors, state.art);
      }
    }

    this.playerNode = this.makePlayerNode(state.player.facing);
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
    art: OverworldSceneArt | undefined,
  ): void {
    if (object.kind === 'light' || object.kind === 'transition') return;
    const x = object.x * OVERWORLD_PIXEL_SCALE;
    const y = object.y * OVERWORLD_PIXEL_SCALE;
    const width = object.width * OVERWORLD_PIXEL_SCALE;
    const height = object.height * OVERWORLD_PIXEL_SCALE;
    if (object.kind === 'prop') {
      const frame =
        object.artFrame === undefined
          ? null
          : propArtFrame(object.artFrame);
      const sheetKey = environmentSheetTextureKey(object.assetId);
      if (
        frame !== null &&
        art?.environmentUrls[object.assetId] !== undefined &&
        this.textures.exists(sheetKey)
      ) {
        this.drawShadow(x + width / 2, depth - 2, width * 0.82);
        const sprite =
          isBuildingArtFrame(object.artFrame)
            ? this.add
                .image(x + width / 2, depth, sheetKey, frame)
                .setOrigin(0.5, 1)
            : this.add.tileSprite(
                x + width / 2,
                y + height / 2,
                width,
                height,
                sheetKey,
                frame,
              );
        this.worldDrawn.push(sprite.setDepth(depth));
        this.renderedArtObjects += 1;
        this.renderedObjects += 1;
        return;
      }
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
      const npcRow = art?.npcSpriteRows[object.id];
      const npcKey = actorTextureKey(NPC_ART_ID);
      if (
        npcRow !== undefined &&
        art?.actorUrls[NPC_ART_ID] !== undefined &&
        this.textures.exists(npcKey)
      ) {
        this.drawShadow(x + width / 2, depth - 2, width * 0.7);
        const sprite = this.add
          .sprite(
            x + width / 2,
            depth,
            npcKey,
            npcFrame(npcRow, object.facing),
          )
          .setOrigin(0.5, 1)
          .setDepth(depth);
        this.worldDrawn.push(sprite);
        this.renderedActorSprites += 1;
        this.renderedObjects += 1;
        return;
      }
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

  private makePlayerNode(facing: MapDirection): Phaser.GameObjects.Container {
    const container = this.add.container(0, 0);
    const shadow = this.add.ellipse(0, -2, 26, 9, 0x000000, 0.3);
    const sheetKey = actorTextureKey(PLAYER_ART_ID);
    if (this.textures.exists(sheetKey)) {
      const sprite = this.add
        .sprite(0, 0, sheetKey, playerFrame(facing))
        .setOrigin(0.5, 1);
      this.playerSprite = sprite;
      this.renderedActorSprites += 1;
      container.add([shadow, sprite]);
      this.worldDrawn.push(container);
      return container;
    }
    this.playerSprite = null;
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
    this.playerSprite?.setFrame(playerFrame(player.facing));
    this.ySorted = this.ySorted && node.depth === (player.tileY + 1) * tile;
  }

  private followerSheet(
    actor: OverworldFollower,
    state: OverworldSceneState,
  ): { readonly key: string; readonly sheet: OverworldSpriteSheet } | null {
    const art = state.art;
    if (art === undefined) return null;
    for (const key of new Set([actor.formKey, actor.speciesId])) {
      const sheet = art.overworldSprites[key];
      if (sheet !== undefined && this.textures.exists(overworldSpriteTextureKey(key))) {
        return { key, sheet };
      }
    }
    return null;
  }

  private makeFollowerNode(
    actor: OverworldFollower,
    state: OverworldSceneState,
    facing: MapDirection,
  ): void {
    const node = this.add.container(0, 0);
    const shadow = this.add.ellipse(0, -2, 19, 7, 0x000000, 0.26);
    node.add(shadow);
    const resolved = this.followerSheet(actor, state);
    if (resolved !== null) {
      const sprite = this.add
        .sprite(
          0,
          0,
          overworldSpriteTextureKey(resolved.key),
          PMD_DIRECTION_ROW[facing] * resolved.sheet.columns,
        )
        .setOrigin(0.5, 1);
      node.add(sprite);
      this.followerSprite = sprite;
      this.followerSpriteColumns = resolved.sheet.columns;
      this.followerArt = true;
      this.renderedActorSprites += 1;
    } else {
      // The accepted placeholder/marker fallback for a species with no PMD
      // overworld sprite: the same generic actor token used for wild spawns.
      const body = this.add.ellipse(0, -18, 18, 14, 0xbfd4e6, 0.95);
      const eye = this.add.circle(4, -20, 2.4, 0x101418, 0.85);
      node.add([body, eye]);
      this.followerSprite = null;
      this.followerSpriteColumns = 0;
      this.followerArt = false;
    }
    this.followerNode = node;
    this.followerKey = followerKey(actor);
    this.renderedFollowers = 1;
    this.renderedFollowerArt = this.followerArt ? 1 : 0;
  }

  private followerTrailFacing(
    index: number,
    fallback: MapDirection,
  ): MapDirection {
    const from = this.followerTrail[index];
    const to = this.followerTrail[index + 1];
    if (from === undefined || to === undefined) return fallback;
    const dx = to.tileX - from.tileX;
    const dy = to.tileY - from.tileY;
    if (dx > 0) return 'right';
    if (dx < 0) return 'left';
    if (dy > 0) return 'down';
    if (dy < 0) return 'up';
    return fallback;
  }

  /**
   * Position the follower on the player's recorded tile path, at a fixed
   * short lag. There is no pathfinding or collision: it simply mirrors tiles
   * the player already walked, stops when the player stops, and starts again
   * from the player's tile after being hidden or changing maps.
   */
  private applyFollower(state: OverworldSceneState): void {
    const map = this.renderedMap;
    if (map === null) return;
    const actor = state.follower ?? null;
    if (actor === null) {
      this.pendingFollowerTrail = null;
      this.clearFollower();
      return;
    }
    const key = followerKey(actor);
    if (this.followerNode === null) {
      const pending = this.pendingFollowerTrail;
      this.pendingFollowerTrail = null;
      this.followerTrail =
        pending !== null && pending.key === key
          ? [...pending.trail]
          : followerStartTrail(map, state.player);
      this.makeFollowerNode(actor, state, state.player.facing);
    } else if (this.followerKey !== key) {
      // Party/evolution/form sync: swap the actor without a morph animation
      // and keep its place on the trail.
      this.destroyFollowerNode();
      this.makeFollowerNode(actor, state, state.player.facing);
    }
    const last = this.followerTrail[this.followerTrail.length - 1];
    if (
      last === undefined ||
      last.tileX !== state.player.tileX ||
      last.tileY !== state.player.tileY
    ) {
      this.followerTrail.push({
        tileX: state.player.tileX,
        tileY: state.player.tileY,
      });
      const keep = FOLLOWER_TRAIL_LAG + 2;
      if (this.followerTrail.length > keep) {
        this.followerTrail.splice(0, this.followerTrail.length - keep);
      }
    }
    const index = Math.max(0, this.followerTrail.length - 1 - FOLLOWER_TRAIL_LAG);
    const target = this.followerTrail[index];
    if (target === undefined) return;
    const facing = this.followerTrailFacing(index, state.player.facing);
    const tile = map.tileWidth * OVERWORLD_PIXEL_SCALE;
    const x = (target.tileX + 0.5) * tile;
    const footY = (target.tileY + 1) * tile;
    this.followerNode?.setPosition(x, footY);
    this.followerNode?.setDepth(footY);
    if (this.followerSprite !== null) {
      this.followerSprite.setFrame(
        PMD_DIRECTION_ROW[facing] * this.followerSpriteColumns,
      );
    }
    this.renderedFollower = {
      instanceId: actor.instanceId,
      speciesId: actor.speciesId,
      formKey: actor.formKey,
      tileX: target.tileX,
      tileY: target.tileY,
      facing,
      art: this.followerArt,
    };
    this.ySorted = this.ySorted && this.followerNode?.depth === footY;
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
