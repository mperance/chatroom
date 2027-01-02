// Shared TypeScript definitions for BROSTRIKE (武装突击队)

declare var module: { exports: any } | undefined;

type HeroId =
  | "rambone"
  | "bazooker"
  | "pyrobro"
  | "falcon"
  | "neobro"
  | "governator"
  | "robocop"
  | "wickbro"
  | "indiana"
  | "judge";
type StageTheme = "jungle" | "canyon" | "harbor" | "bunker" | "neoncity" | "arctic" | "citadel" | "volcano";
type BossType =
  | "tank"
  | "mech"
  | "gunship"
  | "commando_boss"
  | "pyro_boss"
  | "agent_boss"
  | "sniper_boss"
  | "ninja_boss"
  | "juggernaut_boss"
  | "overlord_boss";
type EnemyKind = "rifle" | "shotgun" | "rocket" | "shield" | "kamikaze" | "turret";
type PropType = "barrel" | "propane" | "crate" | "cage" | "flag" | "mine" | "ladder";
type GamePhase = "playing" | "victory" | "defeat";
type PortraitState = "IDLE" | "SHOOTING" | "HURT" | "RESCUE_BANNER";

interface HeroDef {
  id: HeroId;
  name: string;
  title: string;
  weapon: string;
  specialName: string;
  meleeName: string;
  color: string;
  maxHp: number;
  speed: number;
  jumpVel: number;
  fireCd: number;
  specialCd: number;
  maxSpecial: number;
  meleeCd: number;
  desc: string;
}

interface StageMeta {
  id: string;
  name: string;
  subtitle: string;
  theme: StageTheme;
  bossType: BossType;
}

interface PlayerInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jump: boolean;
  jumpPressed: boolean;
  jumpSource?: "space" | "up" | "touch";
  fire: boolean;
  special: boolean;
  specialPressed: boolean;
  melee: boolean;
  meleePressed: boolean;
}

interface PlayerEntity {
  slot: number;
  userId: string;
  name: string;
  color: string;
  heroId: HeroId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  dir: number;
  onGround: boolean;
  onWall: number;
  wallClimbing: boolean;
  onLadder: boolean;
  coyote: number;
  jumpBuf: number;
  dropTimer: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  invuln: number;
  fireTimer: number;
  specialTimer: number;
  specialCharges: number;
  specialRefill: number;
  meleeTimer: number;
  meleeAnim: number;
  dashTimer: number;
  ladderCooldown?: number;
  c4Id: number | null;
  hurtTimer: number;
  kills: number;
  rescues: number;
  deaths: number;
  damageDealt: number;
  anim: number;
  input: PlayerInput;
  prevJump: boolean;
  prevSpecial: boolean;
  prevMelee: boolean;
}

interface EnemyEntity {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  dir: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  alert: boolean;
  alertTimer: number;
  fireTimer: number;
  telegraph: number;
  speed: number;
  baseFireCd: number;
  burnTimer: number;
  hurtTimer: number;
  patrolOrigin: number;
  anim: number;
  onGround?: boolean;
  onWall?: number;
}

interface PropEntity {
  id: number;
  type: PropType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  alive: boolean;
  lit: boolean;
  ignited: boolean;
  fuse: number;
  raised: boolean;
  hp: number;
  cpIdx?: number;
}

interface BoulderEntity {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  rumble: number;
  crushedTiles: number;
  ownerId: string | null;
  hitIds: number[];
}

interface BulletEntity {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  fromPlayer: boolean;
  ownerId: string | null;
  kind: string;
  life: number;
  radius: number;
  gravity: number;
  pierce: boolean;
  hitIds: number[] | null;
}

interface GrenadeEntity {
  id: number;
  kind: "grenade" | "c4" | "molotov";
  x: number;
  y: number;
  vx: number;
  vy: number;
  fuse: number;
  ownerId: string | null;
  sticky: boolean;
  stuck?: boolean;
}

interface FirePoolEntity {
  x: number;
  y: number;
  life: number;
  radius: number;
  ownerId: string | null;
  tx?: number;
  ty?: number;
  isSurface?: boolean;
}

interface BossEntity {
  id: number;
  type: BossType;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  dir: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  active: boolean;
  phase: number;
  attackTimer: number;
  spawnTimer: number;
  hurtTimer: number;
  telegraph: number;
  arenaMinX: number;
  arenaMaxX: number;
  hoverY?: number;
  dashTimer?: number;
  skillStep?: number;
  aimX?: number;
  aimY?: number;
  aimTimer?: number;
  anim: number;
}

interface CheckpointInfo {
  x: number;
  y: number;
  raised: boolean;
}

interface EvacState {
  active: boolean;
  x: number;
  y: number;
  targetY: number;
  currentY: number;
  arrived: boolean;
}

interface SimEvent {
  type: string;
  key?: string;
  x?: number;
  y?: number;
  flip?: boolean;
  kind?: string;
  count?: number;
  name?: string;
  amount?: number;
  text?: string;
  color?: string;
  dir?: number;
  dirX?: number;
  radius?: number;
}

interface GameState {
  seed: number;
  time: number;
  tick: number;
  stageIndex: number;
  cols: number;
  rows: number;
  tiles: Uint8Array;
  tileHp: Uint8Array;
  dirtyTiles: Map<number, [number, number]>;
  spawnX: number;
  spawnY: number;
  checkpoints: CheckpointInfo[];
  activeCheckpoint: number;
  players: PlayerEntity[];
  enemies: EnemyEntity[];
  props: PropEntity[];
  boulders: BoulderEntity[];
  bullets: BulletEntity[];
  grenades: GrenadeEntity[];
  firePools: FirePoolEntity[];
  boss: BossEntity | null;
  evac: EvacState;
  nextId: number;
  lives: number;
  score: number;
  kills: number;
  rescues: number;
  explosions: number;
  phase: GamePhase;
  victoryTimer: number;
  bossDeadTimer: number;
  bossExplodeSeq: number;
  camX: number;
  camY: number;
  events: SimEvent[];
  hitstop: number;
}

interface BroStrikeSimAPI {
  TILE: number;
  VIEW_W: number;
  VIEW_H: number;
  TICK_DT: number;
  MAX_PLAYERS: number;
  T_EMPTY: number;
  T_DIRT: number;
  T_STONE: number;
  T_WOOD: number;
  T_STEEL: number;
  T_SCAFFOLD: number;
  T_LADDER: number;
  T_SPIKE: number;
  T_LAVA: number;
  T_HAZARD: number;
  T_WOOD_BRIDGE: number;
  T_BOULDER: number;
  T_BARREL: number;
  isSolidTile(t: number): boolean;
  isDestructibleTile(t: number): boolean;
  isSupportTile(t: number): boolean;
  HERO_ORDER: HeroId[];
  HEROES: Record<HeroId, HeroDef>;
  PLAYER_COLORS: string[];
  STAGE_META: StageMeta[];
  createGameState(stageIndex?: number, seed?: number): GameState;
  buildStage(stageIndex: number): any;
  addPlayer(state: GameState, info: { userId?: string; name?: string; heroId?: string }): PlayerEntity | null;
  removePlayer(state: GameState, userId: string): void;
  setPlayerHero(state: GameState, userId: string, heroId: string): boolean;
  step(state: GameState, dt?: number): void;
  explode(state: GameState, cx: number, centerY: number, radius: number, dmg: number, ownerId?: string | null, isBig?: boolean): void;
  damageTile(state: GameState, tx: number, ty: number, dmg: number, isExplosion?: boolean): boolean;
  getTile(state: { cols: number; rows: number; tiles: Uint8Array }, tx: number, ty: number): number;
  setTile(state: GameState, tx: number, ty: number, val: number, hpVal?: number): void;
  serializeFullState(state: GameState): any;
  serializeDelta(state: GameState, drainEvents?: boolean): any;
}

type ParticleKind = "dust" | "spark" | "shell" | "smoke" | "flash" | "ember";

interface ParticleSlot {
  active: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  endSize: number;
  age: number;
  maxLife: number;
  gravity: number;
  drag: number;
  bounce: number;
  rot: number;
  vrot: number;
  color: string;
  grounded: boolean;
}

interface ParticlePoolAPI {
  capacity: number;
  activeCount: number;
  slots: ParticleSlot[];
  clear(): void;
  spawnDust(x: number, y: number, kind: string, count?: number): void;
  spawnSparks(x: number, y: number, count?: number, dirX?: number): void;
  spawnShell(x: number, y: number, dirX: number): void;
  spawnExplosionCloud(x: number, y: number, radius?: number): void;
  spawnSmokePuff(x: number, y: number, vx: number, vy: number, size: number, life: number): void;
  update(dt: number, isSolidAt?: (wx: number, wy: number) => boolean): void;
  render(ctx: CanvasRenderingContext2D, camX: number, camY: number, viewW: number, viewH: number): void;
}

interface BroStrikeParticlesAPI {
  POOL_SIZE: number;
  createPool(capacity?: number): ParticlePoolAPI;
}

interface BakeOptions {
  outline?: string | null;
  rimLight?: string | null;
  binarize?: boolean;
  whiteFlash?: boolean;
}

interface BroStrikePaletteAPI {
  SHADOW_INK: string;
  CHARCOAL_PURPLE: string;
  RIM_GOLD: string;
  WARM_AMBER: string;
  IND_YELLOW: string;
  CANYON_HAZE: string;
  ENEMY_CORE: string;
  ENEMY_RIM: string;
  assetBase?: string;
  hash2d(x: number, y: number): number;
  createOffscreen(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };
  bakePixelSprite(w: number, h: number, drawFn: (ctx: CanvasRenderingContext2D) => void, opts?: BakeOptions): HTMLCanvasElement;
  fillPixelCircle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void;
  fillBayerCircle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, threshold?: number): void;
  loadImage(relPath: string, onLoad?: (img: HTMLImageElement) => void): HTMLImageElement;
  loadJson<T = any>(relPath: string, cb: (data: T) => void): void;
}

interface BroStrikeTileRendererAPI {
  init(): void;
  renderSupports(ctx: CanvasRenderingContext2D, st: any, camX: number, camY: number, viewW: number, viewH: number): void;
  renderTiles(ctx: CanvasRenderingContext2D, st: any, camX: number, camY: number, viewW: number, viewH: number, time: number, protoView: boolean): void;
  renderBoulderEntity(ctx: CanvasRenderingContext2D, sx: number, sy: number, rumbling: boolean, time: number, protoView: boolean): void;
}

interface BroStrikeSpriteRendererAPI {
  init(): void;
  renderProps(ctx: CanvasRenderingContext2D, st: any, camX: number, camY: number, viewW: number, time: number, protoView: boolean): void;
  renderEnemies(ctx: CanvasRenderingContext2D, st: any, camX: number, camY: number, viewW: number, time: number, protoView: boolean): void;
  renderBoss(ctx: CanvasRenderingContext2D, st: any, camX: number, camY: number, time: number, protoView: boolean): void;
  renderEvac(ctx: CanvasRenderingContext2D, st: any, camX: number, camY: number, time: number): void;
  renderChopper?(ctx: CanvasRenderingContext2D, sx: number, sy: number, time: number, ropeLen?: number, tiltRad?: number, flipX?: boolean): void;
  renderPlayers(ctx: CanvasRenderingContext2D, st: any, camX: number, camY: number, time: number, protoView: boolean, shootTimers: Map<string, number>): void;
  renderProjectiles(ctx: CanvasRenderingContext2D, st: any, camX: number, camY: number, viewW: number, time: number, bulletTrails: Map<number, Array<{ x: number; y: number }>>): void;
}

interface BroStrikeVFXManagerAPI {
  pool: ParticlePoolAPI;
  trauma: number;
  clear(): void;
  addTrauma(amount: number): void;
  triggerMuzzle(x: number, y: number, flip: boolean, kind: string): void;
  triggerExplosion(x: number, y: number, radius: number, isBig: boolean): void;
  triggerSlash(x: number, y: number, flip: boolean): void;
  triggerImpact(x: number, y: number, kind?: string, flip?: boolean): void;
  triggerBeam(x: number, y: number): void;
  triggerEffect?(key: string, x: number, y: number, flip?: boolean, scale?: number): void;
  drawLoopEffect?(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, flip: boolean, time: number): boolean;
  update(dt: number, st: any, camX: number, camY: number, viewW: number, viewH: number): void;
  getShakeTransform(time: number): { ox: number; oy: number; angle: number };
  renderWorldVfx(ctx: CanvasRenderingContext2D, camX: number, camY: number, viewW: number, viewH: number): void;
  renderLocalHighlights(ctx: CanvasRenderingContext2D, camX: number, camY: number): void;
  renderAmbientParticles(ctx: CanvasRenderingContext2D, camX: number, camY: number, viewW: number, viewH: number): void;
}

interface PortraitConfig {
  id: HeroId;
  name: string;
  codename: string;
  bgBase: string;
  bgAccent: string;
  pattern: "speedlines" | "embers" | "radar" | "sunset";
  skinBase: string;
  skinMid: string;
  skinShadow: string;
  suitDark: string;
  suitMid: string;
  suitBright: string;
  accent: string;
  hasVisorGlint: boolean;
}

interface BroStrikePortraitRendererAPI {
  init(): void;
  getConfig(heroId: string): PortraitConfig;
  getPortraitDataUrl(heroId: string, state?: PortraitState): string;
  onReady?(cb: () => void): void;
  renderPortrait(
    ctx: CanvasRenderingContext2D,
    heroId: string,
    state: PortraitState,
    time: number,
    x: number,
    y: number,
    scale?: number,
    lowHp?: boolean
  ): void;
  triggerRescueBanner(heroId: string, subtitle?: string): void;
  updateBanner(dt: number): void;
  renderRescueBanner(ctx: CanvasRenderingContext2D, viewW: number, time: number): void;
}

interface BroStrikeHudRendererAPI {
  init(): void;
  update(st: any, time: number, playerStates: Map<string, { state: PortraitState; lowHp: boolean }>): void;
  tickControlsAutoHide(dt: number, inGameplay: boolean): void;
  resetControlsTimer(): void;
  setProtoLabel(proto: boolean): void;
  setMuteLabel(muted: boolean): void;
}

interface BroAudioAPI {
  muted: boolean;
  active: boolean;
  ensure(): AudioContext | null;
  toggleMute(): boolean;
  play(name: string): void;
}

interface Window {
  BroStrikeSim: BroStrikeSimAPI;
  BroStrikeParticles: BroStrikeParticlesAPI;
  BroStrikePalette: BroStrikePaletteAPI;
  BroStrikeTileRenderer: BroStrikeTileRendererAPI;
  BroStrikeSpriteRenderer: BroStrikeSpriteRendererAPI;
  BroStrikeVFXManager: BroStrikeVFXManagerAPI;
  BroStrikePortraitRenderer: BroStrikePortraitRendererAPI;
  BroStrikeHudRenderer: BroStrikeHudRendererAPI;
  BroAudio: BroAudioAPI;
}
