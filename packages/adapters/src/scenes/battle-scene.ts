import { AUTO, Game, HEADLESS, Scale, Scene } from 'phaser';
import type Phaser from 'phaser';

export const BATTLE_SCENE_KEY = 'battle';

export interface BattleSceneCombatant {
  readonly formKey: string;
  readonly name: string;
  readonly spriteUrl: string | null;
  readonly fainted: boolean;
}

/**
 * What the battle stage draws. The application owns every rule and readout;
 * the scene is a pure view of the two active combatants, the shared backdrop
 * and the thrown ball. Messages, HP/EXP/PP and commands are DOM overlays.
 */
export interface BattleSceneState {
  readonly backdropUrl: string | null;
  readonly player: BattleSceneCombatant | null;
  readonly opponent: BattleSceneCombatant | null;
  readonly ball: {
    readonly ballId: string;
    readonly spriteUrl: string | null;
    readonly visible: boolean;
  } | null;
  readonly reducedMotion: boolean;
  /** The UI renders the opponent front (animated/static); skip its Phaser copy. */
  readonly opponentSpriteInDom?: boolean;
}

export interface BattleSceneSnapshot {
  readonly booted: boolean;
  readonly backdrop: 'image' | 'placeholder' | null;
  readonly playerFormKey: string | null;
  readonly opponentFormKey: string | null;
  readonly renderedSprites: number;
  readonly ballVisible: boolean;
  readonly reducedMotion: boolean;
}

const PLACEHOLDER_PLAYER = 0x6fa8dc;
const PLACEHOLDER_OPPONENT = 0x93c47d;

function textureKey(prefix: string, id: string): string {
  return `${prefix}:${id}`;
}

/**
 * The Phaser battle stage: one shared backdrop, the opponent's front sprite
 * and the player's back sprite from the manifest chain, plus the thrown ball.
 * Missing or placeholder textures fall back to drawn tokens so the stage
 * always presents. Animations and beats are driven by the DOM overlay.
 */
export class BattleScene extends Scene {
  private ready = false;
  private pending: BattleSceneState | null = null;
  private rendered: BattleSceneState | null = null;
  private drawn: Phaser.GameObjects.GameObject[] = [];
  private loading = new Set<string>();
  private backdropKind: 'image' | 'placeholder' | null = null;
  private renderedSprites = 0;

  constructor() {
    super(BATTLE_SCENE_KEY);
  }

  create(): void {
    this.ready = true;
    if (this.pending !== null) {
      const state = this.pending;
      this.pending = null;
      this.applyState(state);
    }
  }

  applyState(state: BattleSceneState): void {
    if (!this.ready) {
      this.pending = state;
      return;
    }
    this.rendered = state;
    this.ensureTexture(
      'backdrop',
      state.backdropUrl,
      () => this.redraw(),
    );
    this.ensureTexture(
      textureKey('battle', state.opponent?.formKey ?? ''),
      state.opponentSpriteInDom === true
        ? null
        : (state.opponent?.spriteUrl ?? null),
      () => this.redraw(),
    );
    this.ensureTexture(
      textureKey('battle-back', state.player?.formKey ?? ''),
      state.player?.spriteUrl ?? null,
      () => this.redraw(),
    );
    this.ensureTexture(
      textureKey('ball', state.ball?.ballId ?? ''),
      state.ball?.spriteUrl ?? null,
      () => this.redraw(),
    );
    this.redraw();
  }

  getSnapshot(): BattleSceneSnapshot {
    return {
      booted: this.ready,
      backdrop: this.backdropKind,
      playerFormKey: this.rendered?.player?.formKey ?? null,
      opponentFormKey: this.rendered?.opponent?.formKey ?? null,
      renderedSprites: this.renderedSprites,
      ballVisible: this.rendered?.ball?.visible === true,
      reducedMotion: this.rendered?.reducedMotion === true,
    };
  }

  private ensureTexture(
    key: string,
    url: string | null,
    onLoad: () => void,
  ): void {
    if (url === null || url.length === 0) return;
    if (this.textures.exists(key)) return;
    if (this.loading.has(key)) return;
    this.loading.add(key);
    this.load.once('filecomplete', () => {
      this.loading.delete(key);
      onLoad();
    });
    this.load.image(key, url);
    if (!this.load.isLoading()) this.load.start();
  }

  private redraw(): void {
    const state = this.rendered;
    if (state === null) return;
    for (const object of this.drawn) object.destroy();
    this.drawn = [];
    this.renderedSprites = 0;
    const width = this.scale.width;
    const height = this.scale.height;

    if (this.textures.exists('backdrop')) {
      this.drawn.push(
        this.add
          .image(width / 2, height / 2, 'backdrop')
          .setDisplaySize(width, height)
          .setDepth(0),
      );
      this.backdropKind = 'image';
    } else {
      this.drawn.push(
        this.add.rectangle(width / 2, height / 2, width, height, 0x24313b, 1),
        this.add.ellipse(width * 0.28, height * 0.74, width * 0.34, 26, 0x3d5a45),
        this.add.ellipse(width * 0.72, height * 0.42, width * 0.32, 22, 0x3d5a45),
      );
      this.backdropKind = 'placeholder';
    }

    const drawCombatant = (
      combatant: BattleSceneCombatant | null,
      xFraction: number,
      yFraction: number,
      color: number,
      texturePrefix: 'battle' | 'battle-back',
    ): void => {
      if (combatant === null) return;
      const x = width * xFraction;
      const y = height * yFraction;
      const key = textureKey(texturePrefix, combatant.formKey);
      if (this.textures.exists(key)) {
        const image = this.add.image(x, y, key).setDepth(2);
        if (combatant.fainted) image.setAlpha(0.2);
        this.drawn.push(image);
        this.renderedSprites += 1;
        return;
      }
      const token = this.add
        .ellipse(x, y, 44, 44, color, combatant.fainted ? 0.2 : 1)
        .setDepth(2);
      this.drawn.push(token);
      this.renderedSprites += 1;
    };
    if (state.opponentSpriteInDom !== true) {
      drawCombatant(state.opponent, 0.72, 0.35, PLACEHOLDER_OPPONENT, 'battle');
    }
    drawCombatant(state.player, 0.28, 0.62, PLACEHOLDER_PLAYER, 'battle-back');

    if (state.ball?.visible === true) {
      const ballKey = textureKey('ball', state.ball.ballId);
      const ball = this.textures.exists(ballKey)
        ? this.add.image(width * 0.72, height * 0.38, ballKey).setDepth(3)
        : this.add.circle(width * 0.72, height * 0.38, 7, 0xffffff).setDepth(3);
      this.drawn.push(ball);
    }
  }
}

export interface CreateBattleGameOptions {
  readonly parent: HTMLElement;
  readonly renderer?: 'auto' | 'headless';
  readonly width?: number;
  readonly height?: number;
}

export function createBattleGame(options: CreateBattleGameOptions): Phaser.Game {
  const headless = options.renderer === 'headless';
  const width = options.width ?? 480;
  const height = options.height ?? 270;
  return new Game({
    type: headless ? HEADLESS : AUTO,
    parent: options.parent,
    width,
    height,
    backgroundColor: '#1b232b',
    banner: false,
    autoFocus: false,
    scene: [BattleScene],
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
  });
}
