// Shared TypeScript definitions for BROSTRIKE (武装突击队)

declare var module: { exports: any } | undefined;
declare var require: ((id: string) => any) | undefined;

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

type WallSkillSlot = "primary" | "special" | "melee";

interface WallSkillPolicy {
  primary?: boolean;
  special?: boolean;
  melee?: boolean;
  fireAwayFromWall?: boolean;
}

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
  allowWhileWallClimbing: boolean | WallSkillPolicy;
  desc: string;
}

interface StageMeta {
  id: string;
  name: string;
  subtitle: string;
  theme: StageTheme;
  bossType: BossType;
}

interface EntityStatusState {
  burnTimer: number;
  burnTickTimer: number;
  burnDps: number;
  burnSourceId: string | null;
  burnFlipTimer: number;
  burnSpreadTimer?: number;
  poolHurtTimer?: number;
  fearTimer: number;
  fearDir: number;
  fearScreamTimer: number;
  stunTimer: number;
  stunSparkTimer: number;
  stunResistTimer: number;
  stunStacks: number;
}

interface PlayerRecoilState {
  vx: number;
  vy: number;
  timer: number;
  maxTimer: number;
  drag: number;
  airGravityScale: number;
  inputBlend: number;
}

interface EnemyLaunchedState {
  timer: number;
  bouncesLeft: number;
  smashTilesLeft: number;
  wallSmashSpeedThreshold: number;
  hitEntityIds: number[];
  spinAngle: number;
  ownerId: string | null;
}

interface GrappleState {
  active: boolean;
  anchorX: number;
  anchorY: number;
  length: number;
  angle: number;
  angularVel: number;
}

interface InputHijackState {
  active: boolean;
  entityKind: "bullet" | "missile" | "drone" | "prop";
  entityId: number;
  timer: number;
  maxDuration: number;
  abortOnHurt: boolean;
  restoreLockTimer: number;
}

type TargetLockKind = "enemy" | "boss" | "prop";

interface TargetLockEntry {
  targetId: number;
  kind: TargetLockKind;
  x: number;
  y: number;
  stacks: number;
  graceTimer: number;
}

interface TargetLockState {
  active: boolean;
  timer: number;
  scanTimer: number;
  targets: TargetLockEntry[];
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
  burnTimer: number;
  status: EntityStatusState;
  recoilState: PlayerRecoilState | null;
  grapple: GrappleState | null;
  releaseMomentumTimer: number;
  hijack: InputHijackState | null;
  restoreInputGrace: number;
  targetLocks: TargetLockState | null;
  weaponBloom: number;
  cookActive: boolean;
  cookElapsed: number;
  salvoRemaining: number;
  salvoTimer: number;
  salvoIdx: number;
  // Governator (M134 spin-up + T-800 endoskeleton)
  minigunSpin: number;
  t800Timer: number;
  // Robocop (Auto-9 burst/charge + Multi-Target Lock barrage)
  auto9Charging: boolean;
  auto9ChargeTime: number;
  auto9ChargeSfxTimer: number;
  auto9BurstRemaining: number;
  auto9BurstTimer: number;
  auto9BurstMode: "tap" | "ap";
  auto9BurstPower: number;
  lockScanActive: boolean;
  lockScanElapsed: number;
  lockScanTargets: TargetLockEntry[];
  lockSalvoQueue: TargetLockEntry[];
  lockSalvoTimer: number;
  // Wickbro (Mozambique 1-2-3 + Gun-Fu follow-up headshot)
  mozCount: number;
  mozWindowTimer: number;
  wickFollowupPending: boolean;
  wickTraceFx: Array<{ x0: number; y0: number; x1: number; y1: number; timer: number }>;
  // Indiana (Leather whip FX)
  whipFx: { x0: number; y0: number; x1: number; y1: number; dir: number; timer: number } | null;
  // Judge (Dual cadence semi-auto tap)
  judgeTapTimer: number;
  kills: number;
  rescues: number;
  deaths: number;
  damageDealt: number;
  anim: number;
  input: PlayerInput;
  prevJump: boolean;
  prevFire: boolean;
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
  fearTimer: number;
  stunTimer: number;
  hurtTimer: number;
  status: EntityStatusState;
  launched: EnemyLaunchedState | null;
  lastLaunchShotId?: number;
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
  rot?: number;
  vrot?: number;
  impactDetonate?: boolean;
  ownerId?: string | null;
}

interface ExplodeOpts {
  jaggedEdge?: number;
  coreClearRatio?: number;
  corpseImpulse?: number;
  corpseLiftVy?: number;
  barrelImpulse?: number;
  barrelLiftVy?: number;
  barrelChainFuse?: number;
  barrelExtraRadius?: number;
  selfDamage?: number;
  launchEnemies?: boolean;
  enemyLaunchSpeed?: number;
  enemyLaunchLiftVy?: number;
  enemyExtraRadius?: number;
  maxSmashTiles?: number;
  obliterateCorpses?: boolean;
}

interface CorpseEntity {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dir: number;
  rot: number;
  vrot: number;
  life: number;
  onGround: boolean;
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

interface HomingExtConfig {
  maxRange?: number;
  fovCos?: number;
  turnRateRad?: number;
  reacquireOnLost?: boolean;
  fallbackSpeed?: number;
  lockTargetId?: number | null;
  lockTargetKind?: TargetLockKind;
  preset?: string;
}

interface RicochetExtConfig {
  bouncesLeft: number;
  restitution?: number;
  speedDecay?: number;
  damageBonus?: number;
  bounceTileTypes?: number[];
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
  tileDmg?: number;
  tileDmgByType?: Record<number, number>;
  frozenTimer?: number;
  frozenVx?: number;
  frozenVy?: number;
  reflected?: boolean;
  homing?: HomingExtConfig | null;
  bouncesLeft?: number;
  ricochet?: RicochetExtConfig | null;
  controllable?: boolean;
  controllerPlayerId?: string | null;
  turnRateRad?: number;
  explodeRadius?: number;
  explodeDmg?: number;
  isBigExplosion?: boolean;
  explodeOpts?: ExplodeOpts;
  accel?: number;
  maxSpeed?: number;
  drag?: number;
  flutter?: number;
  barrelIgniteDelay?: number;
  shotGroupId?: number;
  launchEnemyVx?: number;
  launchEnemyVy?: number;
  launchDuration?: number;
  launchMaxSmashTiles?: number;
  launchWallSmashThreshold?: number;
  breachLeft?: number;
  breachRadius?: number;
  breachDmg?: number;
  targetY?: number;
  originX?: number;
  originY?: number;
  pierceCount?: number;
  wallPierceCount?: number;
  hitStunDuration?: number;
  hitstopOnHit?: number;
  isExecution?: boolean;
  obliterateCorpses?: boolean;
  falloffNearTiles?: number;
  falloffFarTiles?: number;
  dmgNear?: number;
  dmgFar?: number;
  boostOnCancel?: boolean;
  boostSpeedMult?: number;
  boostedRunaway?: boolean;
  ricochetLifeBonus?: number;
  noTileDamageOnBounce?: boolean;
}

interface GrenadeEntity {
  id: number;
  kind: "grenade" | "c4" | "molotov" | "flare";
  x: number;
  y: number;
  vx: number;
  vy: number;
  fuse: number;
  ownerId: string | null;
  sticky: boolean;
  stuck?: boolean;
  landed?: boolean;
  wallRestitution?: number;
  groundRestitution?: number;
  groundFriction?: number;
  blastRadius?: number;
  blastDmg?: number;
  jaggedEdge?: number;
  corpseImpulse?: number;
  barrelImpulse?: number;
  bouncedCount?: number;
  napalmWidthTiles?: number;
  napalmDuration?: number;
  napalmBurnDuration?: number;
  napalmFearDuration?: number;
  barrelIgniteDelay?: number;
  airstrikeDelay?: number;
  airstrikeCount?: number;
  airstrikeInterval?: number;
  airDir?: number;
}

interface AirstrikeEntity {
  id: number;
  targetX: number;
  targetY: number;
  dir: number;
  ownerId: string | null;
  remaining: number;
  timer: number;
  idx: number;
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
  tickTimer?: number;
  tickInterval?: number;
  dpsDamage?: number;
  applyFear?: boolean;
  fearDuration?: number;
  burnDuration?: number;
  barrelIgniteDelay?: number;
}

interface ScorchedTileEntry {
  tx: number;
  ty: number;
  timer: number;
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
  tileChip?: Map<number, number>;
  dirtyTiles: Map<number, [number, number]>;
  spawnX: number;
  spawnY: number;
  checkpoints: CheckpointInfo[];
  activeCheckpoint: number;
  players: PlayerEntity[];
  enemies: EnemyEntity[];
  corpses: CorpseEntity[];
  props: PropEntity[];
  boulders: BoulderEntity[];
  bullets: BulletEntity[];
  grenades: GrenadeEntity[];
  airstrikes: AirstrikeEntity[];
  firePools: FirePoolEntity[];
  scorchedTiles: ScorchedTileEntry[];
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
  explode(state: GameState, cx: number, centerY: number, radius: number, dmg: number, ownerId?: string | null, isBig?: boolean, opts?: ExplodeOpts): void;
  damageTile(state: GameState, tx: number, ty: number, dmg: number, isExplosion?: boolean): boolean;
  getTile(state: { cols: number; rows: number; tiles: Uint8Array }, tx: number, ty: number): number;
  setTile(state: GameState, tx: number, ty: number, val: number, hpVal?: number): void;
  getPlayerCameraFocus(state: GameState, p: any): { x: number; y: number; hijacked: boolean };
  statusEffects: BroStrikeStatusEffectsAPI;
  projectileExt: BroStrikeProjectileExtAPI;
  impulsePhysics: BroStrikeImpulsePhysicsAPI;
  grapplePhysics: BroStrikeGrappleAPI;
  inputHijack: BroStrikeInputHijackAPI;
  targetLocker: BroStrikeTargetLockerAPI;
  tuning: BroStrikeTuningAPI;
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
  spawnSmokePuff(x: number, y: number, vx: number, vy: number, size: number, life: number, colorOverride?: string): void;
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
    lowHp?: boolean,
    altMode?: boolean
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

interface BroStrikeTuningAPI {
  physics: {
    tileSize: number;
    gravity: number;
    maxFallSpeed: number;
    groundAccel: number;
    airAccel: number;
    coyoteTime: number;
    jumpBuffer: number;
    jumpCutThresholdVy: number;
    jumpCutDamping: number;
    dropThroughTime: number;
    ladderSpeed: number;
    ladderJumpCooldown: number;
    ladderVaultFactor: number;
    wallClimbSpeed: number;
    wallSlideMaxVy: number;
    wallFastSlideMaxVy: number;
    wallJumpFactor: number;
    wallJumpPushVx: number;
    ledgeMantleVx: number;
    ledgeMantleVy: number;
    specialRefillInterval: number;
    enemyGravity: number;
    enemyMaxFallSpeed: number;
    corpseMaxCount: number;
    corpseLife: number;
    corpseGravity: number;
    corpseGroundBounce: number;
    corpseGroundFriction: number;
    corpseAirDrag: number;
    corpseWallBounce: number;
    barrelGravity: number;
    barrelAirBounce: number;
    barrelFriction: number;
    barrelDefaultFlingVx: number;
    barrelDefaultFlingVy: number;
    grenadeGravity: number;
    grenadeDefaultWallBounce: number;
    grenadeDefaultGroundBounce: number;
    grenadeDefaultFriction: number;
    grenadeStopSpeedVy: number;
    grenadeStopSpeedVx: number;
  };
  status: {
    burning: {
      defaultDuration: number;
      surfaceFireLife: number;
      poolFireLife: number;
      tickInterval: number;
      dpsDamage: number;
      playerTickInterval: number;
      playerDamage: number;
      panicFlipInterval: number;
      panicMoveSpeed: number;
      spreadCheckInterval: number;
      spreadRadius: number;
      woodBurnChanceOnExpire: number;
      explodeIgniteExtraDist: number;
      woodIgniteProb: number;
      dirtIgniteProb: number;
      scorchDuration: number;
      maxFirePools: number;
      barrelIgniteFuse: number;
      enemySpreadCooldown: number;
      enemySpreadInterval: number;
    };
    fear: {
      minDuration: number;
      maxDuration: number;
      defaultDuration: number;
      speedMultiplier: number;
      minFleeSpeed: number;
      screamInterval: number;
      ledgeLookAheadPx: number;
      wallReverseLookAheadPx: number;
      bossDurationScale: number;
    };
    stun: {
      defaultDuration: number;
      diminishingFactor: number;
      resistanceWindow: number;
      interruptTelegraph: boolean;
      sparkInterval: number;
      bossDurationScale: number;
    };
  };
  projectile: {
    freezeReflect: {
      defaultFreezeDuration: number;
      hoverJitterPx: number;
      hoverJitterHz: number;
      reflectSpeedMultiplier: number;
      reflectVyMultiplier: number;
      reflectDamageMultiplier: number;
      minReflectedDamage: number;
      reflectOverrideKind: string;
      reflectLifeBonus: number;
    };
    homing: {
      defaultMaxRange: number;
      defaultFovDeg: number;
      defaultTurnRateRad: number;
      defaultFallbackSpeed: number;
      reacquireOnLost: boolean;
      presets: Record<string, {
        maxRange: number;
        fovCos: number;
        turnRateRad: number;
        reacquireOnLost: boolean;
        fallbackSpeed: number;
      }>;
    };
    ricochet: {
      defaultMaxBounces: number;
      restitution: number;
      speedDecayPerBounce: number;
      damageBonusPerBounce: number;
      minSpeedAfterBounce: number;
      wallNudgePx: number;
      bounceTileTypes: number[];
    };
  };
  impulse: {
    recoil: {
      defaultDuration: number;
      defaultDrag: number;
      maxSustainedSpeed: number;
      airHoverGravityScale: number;
      airLiftMaxVy: number;
      inputBlendFactor: number;
      presets: Record<string, {
        duration: number;
        vxImpulse: number;
        vyImpulse: number;
        airGravityScale: number;
        drag: number;
      }>;
    };
    launched: {
      enterSpeedThreshold: number;
      defaultDuration: number;
      gravity: number;
      airDrag: number;
      wallSmashSpeedThreshold: number;
      maxSmashTiles: number;
      smashableTileMaxHp: number;
      smashSpeedRetain: number;
      wallBounceRestitution: number;
      landVxRetain: number;
      wallImpactDamage: number;
      bowlingEnemyDamage: number;
      bowlingKnockback: number;
      bowlingVyLift: number;
      bowlingChainLaunchThreshold: number;
      bowlingSpeedRetain: number;
      bossImpactDamage: number;
      maxBounces: number;
      spinRateRad: number;
      groundExitSpeedThreshold: number;
      landImpactTrauma: number;
      smashTrauma: number;
      smashHitstop: number;
    };
  };
  grapple: {
    rayAnglesDeg: number[];
    rayStepPx: number;
    maxRange: number;
    minLength: number;
    maxLength: number;
    initialSlackFactor: number;
    reelSpeed: number;
    swingPumpAccel: number;
    pendulumGravity: number;
    angularDamping: number;
    maxAngularSpeed: number;
    tangentialReleaseBoost: number;
    releaseJumpVy: number;
    releaseMomentumDuration: number;
    maxDetachedSwingVx: number;
    originOffsetY: number;
    wallSkill: {
      defaultAllowPrimary: boolean;
      defaultAllowSpecial: boolean;
      defaultAllowMelee: boolean;
      defaultFireAwayFromWall: boolean;
    };
  };
  inputHijack: {
    maxDuration: number;
    abortOnHurt: boolean;
    allowCancelWithSpecial: boolean;
    allowCancelWithJump: boolean;
    restoreInputGrace: number;
    heroStandFriction: number;
    cameraLerpX: number;
    cameraLerpY: number;
    controllableDefaults: {
      missileSpeed: number;
      missileTurnRateRad: number;
      missileMaxTurnDegPerSec: number;
      missileExplodeRadius: number;
      missileDamage: number;
      missileRadius: number;
    };
  };
  targetLocker: {
    maxTargets: number;
    maxStacksPerTarget: number;
    maxRange: number;
    viewportPaddingX: number;
    viewportPaddingY: number;
    scanInterval: number;
    graceDuration: number;
    forwardConeCos: number;
    priorityMode: "distance" | "reticle_distance" | "threat";
    includeBoss: boolean;
    includeProps: string[];
    allowRepeatLockOnSingleTarget: boolean;
    defaultLockDuration: number;
  };
  camera: {
    followLerpX: number;
    followLerpY: number;
    leadOffsetX: number;
    focusOffsetY: number;
    coOpLeaderWeight: number;
  };
  heroes: {
    rambone: {
      speed: number;
      jumpVel: number;
      fireCd: number;
      specialCd: number;
      maxSpecial: number;
      meleeCd: number;
      meleeAnimDuration: number;
      primary: {
        bulletSpeed: number;
        bulletDamage: number;
        bulletLife: number;
        bulletRadius: number;
        minSpreadDeg: number;
        maxSpreadDeg: number;
        bloomPerShot: number;
        bloomDecayPerSec: number;
        recoilVx: number;
        recoilDuration: number;
        recoilDrag: number;
        recoilAirGravityScale: number;
        recoilInputBlend: number;
        shakeAmount: number;
        dirtTileDamage: number;
        woodTileDamage: number;
        stoneTileDamage: number;
        muzzleOffsetX: number;
        muzzleOffsetY: number;
        shellEjectOffsetX: number;
        shellEjectOffsetY: number;
      };
      special: {
        fuseSeconds: number;
        minReleaseFuse: number;
        throwVx: number;
        throwVy: number;
        throwInheritVxFactor: number;
        wallRestitution: number;
        groundRestitution: number;
        groundFriction: number;
        blastRadiusTiles: number;
        blastDamage: number;
        jaggedEdge: number;
        coreClearRatio: number;
        corpseImpulse: number;
        corpseLiftVy: number;
        barrelImpulse: number;
        barrelLiftVy: number;
        barrelChainFuse: number;
        overcookSelfDamage: number;
      };
      melee: {
        reachTiles: number;
        hitboxHeight: number;
        hitboxTopOffsetY: number;
        gruntDamage: number;
        turretDamage: number;
        bossDamage: number;
        crateScoreBonus: number;
        crateSpecialBonus: number;
        knockback: number;
        tileDamage: number;
        hitstopDuration: number;
        shakeOnHit: number;
      };
    };
    bazooker: {
      speed: number;
      jumpVel: number;
      fireCd: number;
      specialCd: number;
      maxSpecial: number;
      meleeCd: number;
      meleeAnimDuration: number;
      primary: {
        initSpeed: number;
        accel: number;
        maxSpeed: number;
        life: number;
        radius: number;
        blastRadiusTiles: number;
        blastDamage: number;
        isBigExplosion: boolean;
        recoilVx: number;
        recoilVy: number;
        recoilDuration: number;
        recoilDrag: number;
        recoilAirGravityScale: number;
        recoilInputBlend: number;
        shakeAmount: number;
        muzzleOffsetX: number;
        muzzleOffsetY: number;
        launchEnemies: boolean;
        enemyLaunchSpeed: number;
        enemyLaunchLiftVy: number;
        enemyExtraRadius: number;
        barrelExtraRadius: number;
        barrelImpulse: number;
        barrelLiftVy: number;
        barrelChainFuse: number;
        corpseImpulse: number;
        corpseLiftVy: number;
      };
      special: {
        salvoCount: number;
        salvoInterval: number;
        pitchAnglesDeg: number[];
        pitchJitterDeg: number;
        initSpeed: number;
        accel: number;
        maxSpeed: number;
        life: number;
        radius: number;
        blastRadiusTiles: number;
        blastDamage: number;
        recoilVx: number;
        recoilDuration: number;
        shakeAmount: number;
      };
      melee: {
        grabReachTiles: number;
        grabHeight: number;
        grabTopOffsetY: number;
        throwEnemyVx: number;
        throwEnemyVy: number;
        throwEnemyDuration: number;
        throwEnemyMaxSmashTiles: number;
        throwEnemyWallSmashThreshold: number;
        throwEnemyBounces: number;
        throwEnemyInheritVx: number;
        throwBarrelVx: number;
        throwBarrelVy: number;
        throwBarrelFuse: number;
        throwBarrelSpin: number;
        fallbackReachPx: number;
        fallbackDamage: number;
        fallbackTileDamage: number;
        hitstopOnGrab: number;
        shakeOnGrab: number;
      };
    };
    pyrobro: {
      speed: number;
      jumpVel: number;
      fireCd: number;
      specialCd: number;
      maxSpecial: number;
      meleeCd: number;
      meleeAnimDuration: number;
      primary: {
        streamCount: number;
        minSpeed: number;
        maxSpeed: number;
        life: number;
        lifeJitter: number;
        radius: number;
        coneSpreadDeg: number;
        gravityDrift: number;
        dragPerSec: number;
        flutterYSpeed: number;
        muzzleOffsetX: number;
        muzzleOffsetY: number;
        damage: number;
        burnDuration: number;
        fearMinDuration: number;
        fearMaxDuration: number;
        barrelIgniteDelay: number;
        surfaceFireLife: number;
        recoilVx: number;
      };
      special: {
        throwVx: number;
        throwVy: number;
        throwInheritVx: number;
        fuse: number;
        blastRadiusTiles: number;
        blastDamage: number;
        napalmWidthTiles: number;
        napalmVerticalScanUp: number;
        napalmVerticalScanDown: number;
        napalmDuration: number;
        napalmCoreRadius: number;
        napalmBurnDuration: number;
        napalmFearDuration: number;
        napalmTickInterval: number;
        napalmDpsDamage: number;
        barrelIgniteDelay: number;
      };
      melee: {
        reachTiles: number;
        hitboxHeight: number;
        hitboxTopOffsetY: number;
        throwVelocityMultiplier: number;
        punchDamage: number;
        turretDamage: number;
        bossDamage: number;
        tileDamage: number;
        throwBarrelFuse: number;
        throwBarrelSpin: number;
        throwDuration: number;
        throwMaxSmashTiles: number;
        throwWallSmashThreshold: number;
        throwBounces: number;
        hitstopOnHit: number;
        shakeOnHit: number;
        heavyKnockback: number;
      };
    };
    falcon: {
      speed: number;
      jumpVel: number;
      fireCd: number;
      specialCd: number;
      maxSpecial: number;
      meleeCd: number;
      meleeAnimDuration: number;
      primary: {
        pelletCount: number;
        coneSpreadDeg: number;
        jitterDeg: number;
        pelletSpeed: number;
        speedDropPerEdge: number;
        pelletLife: number;
        pelletRadius: number;
        pelletDamage: number;
        pelletTileDamage: number;
        recoilVx: number;
        recoilVy: number;
        recoilDuration: number;
        recoilDrag: number;
        recoilAirGravityScale: number;
        recoilInputBlend: number;
        shakeAmount: number;
        launchEnemyVx: number;
        launchEnemyVy: number;
        launchDuration: number;
        launchMaxSmashTiles: number;
        launchWallSmashThreshold: number;
        muzzleOffsetX: number;
        muzzleOffsetY: number;
      };
      special: {
        flareThrowVx: number;
        flareThrowVy: number;
        flareInheritVx: number;
        flareAirborneSafetyFuse: number;
        airstrikeDelay: number;
        missileCount: number;
        missileInterval: number;
        missileOffsetsX: number[];
        missileVx: number;
        missileVy: number;
        missileLife: number;
        missileRadius: number;
        missileBreachCount: number;
        missileBreachRadiusTiles: number;
        missileBreachDmg: number;
        missileBlastRadiusTiles: number;
        missileBlastDmg: number;
        missileBigExplosion: boolean;
        missileSpawnPadAboveCam: number;
      };
      melee: {
        reachTiles: number;
        hitboxHeight: number;
        hitboxTopOffsetY: number;
        damage: number;
        knockback: number;
        liftVy: number;
        stunDuration: number;
        tileDamage: number;
        barrelFlingVx: number;
        barrelFlingVy: number;
        barrelFuse: number;
        hitstop: number;
        shake: number;
      };
    };
    governator: {
      speed: number;
      jumpVel: number;
      fireCd: number;
      specialCd: number;
      maxSpecial: number;
      meleeCd: number;
      meleeAnimDuration: number;
      primary: {
        spinUpTime: number;
        spinDownRate: number;
        bulletSpeed: number;
        bulletDamage: number;
        bulletLife: number;
        bulletRadius: number;
        spreadDeg: number;
        dirtTileDamage: number;
        woodTileDamage: number;
        stoneTileDamage: number;
        recoilVx: number;
        recoilVy: number;
        recoilDuration: number;
        recoilDrag: number;
        recoilAirGravityScale: number;
        recoilInputBlend: number;
        shakeAmount: number;
        muzzleOffsetX: number;
        muzzleOffsetY: number;
      };
      special: {
        t800Duration: number;
        blinkWarnSec: number;
        shakeOnActivate: number;
      };
      melee: {
        reachTiles: number;
        hitboxHeight: number;
        hitboxTopOffsetY: number;
        gruntDamage: number;
        turretDamage: number;
        bossDamage: number;
        launchVx: number;
        launchVy: number;
        launchDuration: number;
        tileDamage: number;
        hitstop: number;
        shake: number;
      };
    };
    robocop: {
      speed: number;
      jumpVel: number;
      fireCd: number;
      specialCd: number;
      maxSpecial: number;
      meleeCd: number;
      meleeAnimDuration: number;
      primary: {
        chargeThreshold: number;
        maxChargeTime: number;
        chargeSpeedFactor: number;
        tapBurstCount: number;
        tapBurstInterval: number;
        tapBulletSpeed: number;
        tapDamage: number;
        tapLife: number;
        tapTileDmg: number;
        apMinCount: number;
        apMaxCount: number;
        apBurstInterval: number;
        apBulletSpeed: number;
        apDamage: number;
        apLife: number;
        apTileDmg: number;
        apRecoilVx: number;
        apShake: number;
      };
      special: {
        scanDuration: number;
        maxTargets: number;
        salvoInterval: number;
        missileSpeed: number;
        missileDamage: number;
        missileTurnRateRad: number;
        missileLife: number;
        missileRadius: number;
      };
      melee: {
        reachTiles: number;
        hitboxHeight: number;
        hitboxTopOffsetY: number;
        gruntDamage: number;
        armorDamage: number;
        turretDamage: number;
        bossDamage: number;
        knockback: number;
        tileDamage: number;
        hitstop: number;
        shake: number;
      };
    };
    wickbro: {
      speed: number;
      jumpVel: number;
      fireCd: number;
      execRecoveryCd: number;
      specialCd: number;
      maxSpecial: number;
      meleeCd: number;
      meleeAnimDuration: number;
      primary: {
        windowSec: number;
        bulletSpeed: number;
        bulletLife: number;
        baseDamage: number;
        hitStunSec: number;
        execDamageMult: number;
        execPierceEnemies: number;
        execPierceWalls: number;
        execHitstop: number;
        execShake: number;
        normalShake: number;
      };
      special: {
        dashSpeed: number;
        dashDuration: number;
        invulnPadding: number;
        followupRange: number;
        followupDamage: number;
        followupHitstop: number;
        followupShake: number;
      };
      melee: {
        reachTiles: number;
        hitboxHeight: number;
        hitboxTopOffsetY: number;
        gruntDamage: number;
        counterDamage: number;
        bossDamage: number;
        knockback: number;
        tileDamage: number;
        hitstop: number;
        counterHitstop: number;
        shake: number;
      };
    };
    indiana: {
      speed: number;
      jumpVel: number;
      fireCd: number;
      specialCd: number;
      maxSpecial: number;
      meleeCd: number;
      meleeAnimDuration: number;
      primary: {
        reachTiles: number;
        damage: number;
        bossDamage: number;
        fearMinDuration: number;
        fearMaxDuration: number;
        whipFxDuration: number;
        hitboxHeight: number;
        knockback: number;
      };
      special: {
        rangeTiles: number;
        bulletSpeed: number;
        nearTiles: number;
        midTiles: number;
        nearDamage: number;
        midDamage: number;
        farDamage: number;
        recoilVx: number;
        shake: number;
      };
      melee: {
        reachTiles: number;
        underfootDepthPx: number;
        damage: number;
        tileDamage: number;
        bossDamage: number;
        knockback: number;
        hitstop: number;
        shake: number;
      };
    };
    judge: {
      speed: number;
      jumpVel: number;
      holdFireCd: number;
      tapFireCd: number;
      specialCd: number;
      maxSpecial: number;
      meleeCd: number;
      meleeAnimDuration: number;
      primary: {
        rangeTiles: number;
        bulletSpeed: number;
        nearTiles: number;
        nearDamage: number;
        farDamage: number;
        maxBounces: number;
        ricochetLifeBonus: number;
        homingRange: number;
        homingTurnRateRad: number;
        shake: number;
      };
      special: {
        maxDuration: number;
        missileSpeed: number;
        turnRateRad: number;
        boostSpeedMult: number;
        blastRadiusPx: number;
        blastDamage: number;
        missileRadius: number;
        shakeOnLaunch: number;
      };
      melee: {
        reachTiles: number;
        hitboxHeight: number;
        hitboxTopOffsetY: number;
        damage: number;
        stunDuration: number;
        knockback: number;
        hitstop: number;
        shake: number;
      };
    };
  };
}

interface BroStrikeStatusEffectsAPI {
  createEmptyStatus(): EntityStatusState;
  syncLegacyTimers(ent: { burnTimer: number; fearTimer?: number; stunTimer?: number; status: EntityStatusState }): void;
  applyBurning(state: GameState, targetKind: "player" | "enemy", ent: PlayerEntity | EnemyEntity, opts?: { duration?: number; sourceId?: string | null; dps?: number }): void;
  applyFear(state: GameState, enemy: EnemyEntity, opts?: { duration?: number; sourceX?: number; fleeDir?: number }): void;
  applyStun(state: GameState, targetKind: "player" | "enemy", ent: PlayerEntity | EnemyEntity, opts?: { duration?: number; interruptTelegraph?: boolean }): void;
  isFlammableTile(t: number): boolean;
  igniteSurfaceFire(state: GameState, tx: number, ty: number, ownerId: string | null, life?: number, opts?: {
    radius?: number;
    applyFear?: boolean;
    fearDuration?: number;
    burnDuration?: number;
    dpsDamage?: number;
    tickInterval?: number;
    barrelIgniteDelay?: number;
  }): void;
  spawnNapalmCarpet(state: GameState, cx: number, cy: number, ownerId: string | null, opts: {
    widthTiles: number;
    scanUpTiles?: number;
    scanDownTiles?: number;
    duration: number;
    coreRadius?: number;
    burnDuration?: number;
    fearDuration?: number;
    dpsDamage?: number;
    tickInterval?: number;
    barrelIgniteDelay?: number;
  }, helpers: {
    getTile(st: GameState, tx: number, ty: number): number;
    isSupportTile(t: number): boolean;
    isDestructibleTile(t: number): boolean;
    emptyTile: number;
  }): void;
  spreadFromExplosion(state: GameState, cx: number, cy: number, radius: number, ownerId: string | null, helpers: {
    getTile(st: GameState, tx: number, ty: number): number;
    rngNext(st: GameState): number;
    emptyTile: number;
    woodTile: number;
    woodBridgeTile: number;
    dirtTile: number;
  }): void;
  igniteContacts(state: GameState, wx: number, wy: number, w: number, h: number, ownerId: string | null, helpers: {
    getTile(st: GameState, tx: number, ty: number): number;
    emit(st: GameState, ev: SimEvent): void;
    tileSize: number;
    emptyTile: number;
    woodTile: number;
    woodBridgeTile: number;
    dirtTile: number;
    stoneTile: number;
  }): void;
  updateFirePools(state: GameState, dt: number, helpers: {
    getTile(st: GameState, tx: number, ty: number): number;
    isDestructibleTile(t: number): boolean;
    damageTile(st: GameState, tx: number, ty: number, dmg: number, isExp?: boolean): boolean;
    checkUnsupportedBoulders(st: GameState): void;
    hurtEnemy(st: GameState, e: EnemyEntity, dmg: number, atk: PlayerEntity | null, dir: number, kb: number): void;
    breakCage(st: GameState, pr: PropEntity, rescuer: PlayerEntity | null): void;
    emit(st: GameState, ev: SimEvent): void;
    rngNext(st: GameState): number;
    woodTile: number;
    woodBridgeTile: number;
  }): void;
  updateEnemyStatuses(state: GameState, enemy: EnemyEntity, dt: number, helpers: {
    getTile(st: GameState, tx: number, ty: number): number;
    isSolidTile(t: number): boolean;
    isSupportTile(t: number): boolean;
    hurtEnemy(st: GameState, e: EnemyEntity, dmg: number, atk: PlayerEntity | null, dir: number, kb: number): void;
    emit(st: GameState, ev: SimEvent): void;
    tileSize: number;
    emptyTile: number;
    woodTile: number;
    woodBridgeTile: number;
    dirtTile: number;
    stoneTile: number;
  }): { skipAi: boolean };
  updatePlayerStatuses(state: GameState, player: PlayerEntity, dt: number, helpers: {
    getTile(st: GameState, tx: number, ty: number): number;
    hurtPlayer(st: GameState, p: PlayerEntity, dmg: number, dir: number): void;
    emit(st: GameState, ev: SimEvent): void;
    tileSize: number;
    emptyTile: number;
    woodTile: number;
    woodBridgeTile: number;
    dirtTile: number;
    stoneTile: number;
  }): { stunned: boolean };
}

interface BroStrikeProjectileExtAPI {
  freezeBulletsInRadius(state: GameState, cx: number, cy: number, radius: number, opts?: {
    freezeDuration?: number;
    ownerId?: string | null;
    fromPlayerFilter?: boolean;
  }): number;
  releaseFrozenBullet(state: GameState, b: BulletEntity, newOwnerId?: string | null, opts?: {
    speedMult?: number;
    overrideAngleRad?: number;
    overrideKind?: string;
  }): void;
  stepBulletExtensions(state: GameState, b: BulletEntity, dt: number): { frozen: boolean };
  tryRicochet(state: GameState, b: BulletEntity, prevX: number, prevY: number, hitTx: number, hitTy: number, hitTile: number, emit: (st: GameState, ev: SimEvent) => void): boolean;
}

interface BroStrikeImpulsePhysicsAPI {
  applyPlayerRecoil(player: PlayerEntity, dirX: number, dirY: number, presetOrCfg: string | {
    duration?: number;
    vxImpulse?: number;
    vyImpulse?: number;
    airGravityScale?: number;
    drag?: number;
    inputBlend?: number;
    replace?: boolean;
  }): void;
  stepPlayerRecoil(player: PlayerEntity, dt: number): { gravityScale: number; maxFallSpeed: number; inputBlend: number; active: boolean };
  launchEnemy(state: GameState, enemy: EnemyEntity, vx: number, vy: number, opts?: {
    duration?: number;
    maxSmashTiles?: number;
    wallSmashSpeedThreshold?: number;
    bouncesLeft?: number;
    ownerId?: string | null;
  }): void;
  stepLaunchedEnemy(state: GameState, enemy: EnemyEntity, dt: number, helpers: {
    getTile(st: GameState, tx: number, ty: number): number;
    isSolidTile(t: number): boolean;
    isDestructibleTile(t: number): boolean;
    damageTile(st: GameState, tx: number, ty: number, dmg: number, isExp?: boolean): boolean;
    checkUnsupportedBoulders(st: GameState): void;
    hurtEnemy(st: GameState, e: EnemyEntity, dmg: number, atk: PlayerEntity | null, dir: number, kb: number): void;
    hurtBoss(st: GameState, dmg: number, atk: PlayerEntity | null): void;
    breakCage(st: GameState, pr: PropEntity, rescuer: PlayerEntity | null): void;
    emit(st: GameState, ev: SimEvent): void;
    tileSize: number;
    woodBridgeTile: number;
  }): boolean;
}

interface BroStrikeGrappleAPI {
  castGrapple(state: GameState, player: PlayerEntity, aimDir?: number): boolean;
  releaseGrapple(state: GameState, player: PlayerEntity, withJumpBoost: boolean): void;
  stepGrapple(state: GameState, player: PlayerEntity, dt: number, helpers: {
    getTile(st: GameState, tx: number, ty: number): number;
    isSolidTile(t: number): boolean;
    moveAndCollide(st: GameState, ent: any, dt: number, allowDrop: boolean): void;
    emit(st: GameState, ev: SimEvent): void;
  }): boolean;
  canUseWallSkill(heroDef: HeroDef, slot: WallSkillSlot, player: PlayerEntity): boolean;
  getWallSkillDir(player: PlayerEntity, heroDef: HeroDef, slot: WallSkillSlot): number;
}

interface BroStrikeInputHijackAPI {
  startHijack(state: GameState, player: PlayerEntity, opts: {
    entityKind: "bullet" | "missile" | "drone" | "prop";
    entityId: number;
    maxDuration?: number;
    abortOnHurt?: boolean;
  }): void;
  endHijack(state: GameState, player: PlayerEntity, reason?: string): void;
  findControlledEntity(state: GameState, hijack: InputHijackState | null): { x: number; y: number; entity: any } | null;
  stepHijack(state: GameState, player: PlayerEntity, dt: number, helpers: {
    moveAndCollide(st: GameState, ent: any, dt: number, allowDrop: boolean): void;
    emit(st: GameState, ev: SimEvent): void;
  }): boolean;
  getPlayerCameraFocus(state: GameState, player: any): { x: number; y: number; hijacked: boolean };
}

interface BroStrikeTargetLockerAPI {
  setScanning(state: GameState, player: PlayerEntity, active: boolean, duration?: number, viewBounds?: { camX: number; camY: number; viewW: number; viewH: number }): void;
  scanTargets(state: GameState, player: PlayerEntity, viewBounds: { camX: number; camY: number; viewW: number; viewH: number }, opts?: {
    maxTargets?: number;
    maxRange?: number;
    maxStacksPerTarget?: number;
    allowRepeat?: boolean;
    includeBoss?: boolean;
    includeProps?: string[];
  }): TargetLockEntry[];
  stepLocks(state: GameState, player: PlayerEntity, dt: number, viewBounds: { camX: number; camY: number; viewW: number; viewH: number }): void;
  consumeLocks(player: PlayerEntity, clearAfter?: boolean): TargetLockEntry[];
}

interface BroAudioAPI {
  muted: boolean;
  active: boolean;
  ensure(): AudioContext | null;
  toggleMute(): boolean;
  play(name: string): void;
}

interface Window {
  BroStrikeTuning: BroStrikeTuningAPI;
  BroStrikeStatusEffects: BroStrikeStatusEffectsAPI;
  BroStrikeProjectileExt: BroStrikeProjectileExtAPI;
  BroStrikeImpulsePhysics: BroStrikeImpulsePhysicsAPI;
  BroStrikeGrapple: BroStrikeGrappleAPI;
  BroStrikeInputHijack: BroStrikeInputHijackAPI;
  BroStrikeTargetLocker: BroStrikeTargetLockerAPI;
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
