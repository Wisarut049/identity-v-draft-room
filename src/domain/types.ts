/** Shared domain contracts. Times are server Unix timestamps in milliseconds. */
export type TeamId = "A" | "B";
export type Side = "survivor" | "hunter";
export type Action = "ban" | "pick";
export type Locale = "th" | "en";
export type TeamSelector = TeamId | "starting" | "other" | "survivor" | "hunter";
export type GamePhase = "waiting" | "ban" | "pick" | "locked";
export type MatchStatus = "waiting" | "in_progress" | "finished";
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

export interface Character {
  id: string;
  name: Record<Locale, string>;
  side: Side;
  roles: string[];
  imagePath: string;
}

export interface CharacterMedia {
  portraitPath: string;
  artworkPath: string;
  artworkFrame?: { viewBox: string; width: number; height: number };
  modelPath?: string;
  rotationY?: number;
  modelStatus: "available" | "unavailable" | "not_bundled";
  sourcePage: string;
}
export interface GameMap {
  id: string;
  name: Record<Locale, string>;
  competition: boolean;
  scenePath: string;
  layoutPath: string;
  floors: { name: Record<Locale, string>; imagePath: string }[];
  sourcePage: string;
}

/** One character per step; repeating a pick four times gives four survivors. */
export interface Step {
  id: string;
  team: TeamSelector;
  action: Action;
  characterSide: Side;
}

export interface ResolvedStep extends Omit<Step, "team"> { team: TeamId }

export interface GameRuleProfile {
  banCounts: Record<Side, number>;
  steps: Step[];
}
export interface Rules {
  /** Optional profiles keyed by one-based game number. Global policy and timer remain match-wide. */
  gameProfiles?: Record<string, GameRuleProfile> | undefined;
  schemaVersion: 1;
  id: string;
  name: Record<Locale, string>;
  /** Ban totals by TARGET character side, not by the team doing the banning. */
  banCounts: Record<Side, number>;
  steps: Step[];
  globalBan: { enabled: boolean; carryPicks: boolean; carryBans: boolean };
  timer: { enabled: boolean; seconds: number; onTimeout: "random" | "skip" | "wait_admin" };
}

export interface MatchConfig {
  teams: Record<TeamId, { name: string; roster?: BroadcastTeam | undefined }>;
  /** Spawn selection follows the draft; old rooms without this field remain compatible. */
  spawnSelection?: boolean | undefined;
  format: "Bo1" | "Bo3" | "Bo5" | "Custom";
  gameCount: number;
  startingTeam: TeamId;
  sides:
    | { mode: "alternate"; firstSurvivorTeam: TeamId }
    | { mode: "manual"; survivorTeams: TeamId[] };
}

export interface Preset { schemaVersion: 1; config: MatchConfig; rules: Rules }
export interface SideAssignment { survivor: TeamId; hunter: TeamId }

export interface Turn {
  stepIndex: number;
  startedAt: number;
  deadlineAt: number | null;
  awaitingAdmin: boolean;
  /** Private provisional choice; only that team and Admin may see it. */
  selection: { team: TeamId; characterId: string; characterIds?: string[] } | null;
}

export interface DraftRecord {
  eventId: string;
  stepId: string;
  stepIndex: number;
  team: TeamId;
  action: Action;
  characterSide: Side;
  characterId: string | null;
  outcome: "locked" | "skipped";
  source: "team" | "admin" | "timeout";
  at: number;
}

/** Display metadata only. W/D are referee-entered values, never match outcomes. */
export type MemberSlot = "survivor-1" | "survivor-2" | "survivor-3" | "survivor-4" | "survivor-reserve" | "hunter-main" | "hunter-reserve" | "coach";
export interface TeamMember { slot: MemberSlot; name: string; photoPath: string }

export interface BroadcastTeam {
  members?: TeamMember[] | undefined;
  logoPath: string;
  wins: number;
  draws: number;
  survivorNames: [string, string, string, string];
  hunterName: string;
  survivorPhotos?: [string, string, string, string] | undefined;
  hunterPhoto?: string | undefined;
}
export interface BroadcastSettings {
  scene?: BroadcastScene | undefined;
  spawnFloor?: number | undefined;
  eventName: string;
  roundLabel: string;
  mapName: string;
  mapImagePath: string;
  /** Optional for rooms saved before the built-in asset library was introduced. */
  mapId?: string | undefined;
  renderMode?: "3d" | "artwork" | undefined;
  backgroundPath: string;
  showScores: boolean;
  teams: Record<TeamId, BroadcastTeam>;
  /** Optional transparent PNG/WebP artwork, keyed by catalog character id. */
  characterArt: Record<string, string>;
}

export type BroadcastScene = "auto" | "draft" | "spawn" | "lineup";
export interface SpawnPosition { x: number; y: number; floor: number; zoneId?: string | undefined }
export interface SpawnDraft { mapId: string; layout?: "regions" | "grid" | "free"; phase: "selecting" | "locked"; positions: Record<string, SpawnPosition>; lockedTeams: TeamId[] }
/** Confirmed per-game character-to-player mapping; never tied to pick order. */
export interface PlayerAssignments {
  photos?: Record<string, string> | undefined; phase: "selecting" | "locked"; names: Record<string, string>; lockedTeams: TeamId[] }
export interface GameScore { A: number; B: number; recordedAt: number; note: string }

export interface Game {
  players?: PlayerAssignments;
  spawn?: SpawnDraft;
  score?: GameScore;
  number: number;
  phase: GamePhase;
  sides: SideAssignment;
  plan: ResolvedStep[];
  rulesSnapshot: Rules;
  records: DraftRecord[];
  turn: Turn | null;
  startedAt: number | null;
  completedAt: number | null;
  /** Optional so rooms persisted before broadcast support remain compatible. */
  broadcast?: BroadcastSettings;
}

export interface MatchSnapshot {
  status: MatchStatus;
  config: MatchConfig;
  rules: Rules;
  currentGameIndex: number;
  games: Game[];
}

export type Actor =
  | { role: "admin"; subject: string }
  | { role: "team"; teamId: TeamId; subject: string }
  | { role: "spectator"; subject: string }
  | { role: "system"; subject: string };

export interface AuditEvent {
  id: string;
  revision: number;
  at: number;
  actor: Actor;
  kind: string;
  gameNumber: number;
  data: JsonValue;
}

export interface UndoEntry { eventId: string; snapshot: MatchSnapshot }

/** Server-private. Never broadcast this directly: undo may contain private choices. */
export interface Match extends MatchSnapshot {
  id: string;
  catalog: Character[];
  revision: number;
  createdAt: number;
  updatedAt: number;
  audit: AuditEvent[];
  undoStack: UndoEntry[];
}

export type AccessRole = "admin" | "teamA" | "teamB" | "spectator";
export interface Room {
  id: string;
  createdAt: number;
  /** Store only SHA-256 hashes of high-entropy link secrets. */
  access: Record<AccessRole, { tokenHash: string; version: number }>;
  match: Match;
}

export type CommandPayload =
  | { type: "ASSIGN_PLAYERS"; gameNumber: number; teamId: TeamId; names: Record<string, string> }
  | { type: "REOPEN_PLAYERS"; gameNumber: number; reason: string }
  | { type: "START_MATCH" }
  | { type: "START_GAME" }
  | { type: "SELECT_CHARACTERS"; characterIds: string[] }
  | { type: "ADMIN_LOCK_BATCH"; characterIds: string[]; reason: string }
  | { type: "SET_SCENE"; scene: BroadcastScene; floor?: number | undefined }
  | { type: "SET_SPAWN_MAP"; gameNumber: number; mapId: string; reason: string }
  | { type: "PLACE_SPAWN"; gameNumber: number; characterId: string; position: SpawnPosition }
  | { type: "LOCK_SPAWNS"; gameNumber: number; teamId: TeamId }
  | { type: "SKIP_SPAWN"; gameNumber: number; reason: string }
  | { type: "RECORD_SCORE"; gameNumber: number; scores: Record<TeamId, number>; reason: string }
  | { type: "SELECT_CHARACTER"; characterId: string }
  | { type: "CONFIRM_SELECTION" }
  | { type: "NEXT_GAME" }
  | { type: "TIMEOUT" }
  | { type: "SKIP_TURN"; reason: string }
  | { type: "ADMIN_LOCK"; characterId: string; reason: string }
  | { type: "ADD_TIME"; seconds: number; reason: string }
  | { type: "EDIT_RULES"; rules: Rules; reason: string }
  | { type: "SET_SIDES"; survivorTeam: TeamId; reason: string }
  | { type: "SET_BROADCAST"; gameNumber: number; broadcast: BroadcastSettings; reason: string }
  | { type: "RESET_GAME"; reason: string }
  | { type: "UNDO"; reason: string };

/** Compare-and-swap guard: two clients acting on the same revision cannot both commit. */
export type Command = CommandPayload & { expectedRevision: number };

export interface EngineContext {
  now: number;
  /** Supplied by trusted server: e.g. crypto.randomInt. Never receive this from a client. */
  randomIndex?: (exclusiveUpperBound: number) => number;
}

export interface ValidationIssue { code: string; path: string; message: string }
export interface ValidationResult { valid: boolean; errors: ValidationIssue[]; warnings: ValidationIssue[] }

export type PublicMatch = Omit<Match, "undoStack" | "audit"> & { audit: Omit<AuditEvent, "actor">[] };
export interface RoomView { id: string; serverNow: number; match: PublicMatch }
