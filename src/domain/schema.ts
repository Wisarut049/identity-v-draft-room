import { z } from "zod";
import { DomainError } from "./errors.ts";
import type { BroadcastSettings, Character, Command, MatchConfig, Preset, Rules } from "./types.ts";
import maps from "../data/maps.json" with { type: "json" };

const team = z.enum(["A", "B"]);
const side = z.enum(["survivor", "hunter"]);
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const names = z.strictObject({ th: z.string().trim().min(1).max(120), en: z.string().trim().min(1).max(120) });
const reason = z.string().trim().min(1).max(500);

// Public images are loaded by the browser, never fetched by the Worker.
const broadcastImage = z.string().trim().max(500).refine(value => {
  if (value === "") return true;
  if (/^\/images\/[a-zA-Z0-9_./-]+$/.test(value) && !value.includes("..")) return true;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password && !url.hash; }
  catch { return false; }
}, "Use a /images/ path or a public HTTPS image URL without credentials");
const playerName = z.string().trim().max(50);
export const membersSchema = z.array(z.strictObject({
  slot: z.enum(["survivor-1", "survivor-2", "survivor-3", "survivor-4", "survivor-reserve", "hunter-main", "hunter-reserve", "coach"]),
  name: playerName.min(1), photoPath: broadcastImage,
})).min(5).max(8).superRefine((members, ctx) => {
  const slots = members.map(m => m.slot);
  if (new Set(slots).size !== slots.length) ctx.addIssue({ code: "custom", message: "One member per roster slot" });
  for (const required of ["survivor-1", "survivor-2", "survivor-3", "survivor-4", "hunter-main"])
    if (!slots.includes(required as typeof slots[number])) ctx.addIssue({ code: "custom", message: `Missing starter: ${required}` });
  const names = members.map(m => m.name.normalize('NFKC').toLowerCase());
  if (new Set(names).size !== names.length) ctx.addIssue({ code: "custom", message: "Member names must be distinct" });
});
const broadcastTeam = z.strictObject({
  members: membersSchema.optional(),
  logoPath: broadcastImage, wins: z.int().min(0).max(99), draws: z.int().min(0).max(99),
  survivorNames: z.tuple([playerName, playerName, playerName, playerName]), hunterName: playerName,
  survivorPhotos: z.tuple([broadcastImage, broadcastImage, broadcastImage, broadcastImage]).optional(), hunterPhoto: broadcastImage.optional(),
});
export const broadcastSchema: z.ZodType<BroadcastSettings> = z.strictObject({
  scene: z.enum(["auto", "draft", "spawn", "lineup"]).optional(), spawnFloor: z.int().min(0).max(20).optional(),
  eventName: z.string().trim().max(100), roundLabel: z.string().trim().max(60),
  mapName: z.string().trim().max(80), mapImagePath: broadcastImage, backgroundPath: broadcastImage,
  mapId: id.refine(value => maps.some(map => map.id === value), "Unknown built-in map").optional(), renderMode: z.enum(["3d", "artwork"]).optional(),
  showScores: z.boolean(), teams: z.strictObject({ A: broadcastTeam, B: broadcastTeam }),
  characterArt: z.record(id, broadcastImage).refine(value => Object.keys(value).length <= 200, "At most 200 artwork overrides"),
});

export const characterSchema: z.ZodType<Character> = z.strictObject({
  id, name: names, side, roles: z.array(z.string().trim().min(1).max(40)).min(1).max(8),
  imagePath: z.string().regex(/^\/images\/[a-zA-Z0-9_./-]+$/).max(240)
    .refine(value => !value.includes(".."), "Image path cannot contain traversal"),
});

const profileSchema = z.strictObject({
  banCounts: z.strictObject({ survivor: z.int().min(0).max(100), hunter: z.int().min(0).max(100) }),
  steps: z.array(z.strictObject({ id, team: z.enum(["A", "B", "starting", "other", "survivor", "hunter"]), action: z.enum(["ban", "pick"]), characterSide: side })).min(1).max(205),
});
export const rulesSchema: z.ZodType<Rules> = z.strictObject({
  schemaVersion: z.literal(1), id, name: names,
  ...profileSchema.shape,
  gameProfiles: z.record(z.string().regex(/^[1-9][0-9]?$/), profileSchema).optional(),
  globalBan: z.strictObject({ enabled: z.boolean(), carryPicks: z.boolean(), carryBans: z.boolean() }),
  timer: z.strictObject({ enabled: z.boolean(), seconds: z.int().min(1).max(3600), onTimeout: z.enum(["random", "skip", "wait_admin"]) }),
});
const configTeam = z.strictObject({ name: z.string().trim().min(1).max(80), roster: broadcastTeam.optional() });
export const rosterEntrySchema = z.strictObject({ id, name: z.string().trim().min(1).max(80), roster: broadcastTeam });
// Incomplete library entries are local drafts, never valid match rosters.
const draftMember = z.strictObject({ slot: z.enum(["survivor-1", "survivor-2", "survivor-3", "survivor-4", "survivor-reserve", "hunter-main", "hunter-reserve", "coach"]), name: playerName, photoPath: broadcastImage });
const draftRoster = broadcastTeam.omit({ members: true }).extend({ members: z.array(draftMember).max(8).refine(m=>new Set(m.map(p=>p.slot)).size===m.length, "Duplicate roster slot").optional() });
export const draftRosterEntrySchema = z.strictObject({ id, name: z.string().trim().min(1).max(80), roster: draftRoster, draft: z.literal(true) });
export const rosterLibrarySchema = z.strictObject({ schemaVersion: z.literal(1), teams: z.array(z.union([rosterEntrySchema, draftRosterEntrySchema])).max(200).refine(teams=>new Set(teams.map(t=>t.id)).size===teams.length, "Duplicate team id") });

export const configSchema: z.ZodType<MatchConfig> = z.strictObject({
  teams: z.strictObject({ A: configTeam, B: configTeam }),
  spawnSelection: z.boolean().optional(),
  format: z.enum(["Bo1", "Bo3", "Bo5", "Custom"]), gameCount: z.int().min(1).max(99), startingTeam: team,
  sides: z.discriminatedUnion("mode", [
    z.strictObject({ mode: z.literal("alternate"), firstSurvivorTeam: team }),
    z.strictObject({ mode: z.literal("manual"), survivorTeams: z.array(team).min(1).max(99) }),
  ]),
});

export const presetSchema: z.ZodType<Preset> = z.strictObject({ schemaVersion: z.literal(1), config: configSchema, rules: rulesSchema });
const scene = z.enum(["auto", "draft", "spawn", "lineup"]);
const gameNumber = z.int().min(1).max(99);
const characterIds = z.array(id).min(1).max(205);
const mapId = id.refine(value => maps.some(map => map.id === value), "Unknown map");
const revision = { expectedRevision: z.int().min(0) };
export const commandSchema: z.ZodType<Command> = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("ASSIGN_PLAYERS"), gameNumber, teamId: team, names: z.record(id, playerName.min(1)).refine(v => Object.keys(v).length <= 4, "At most four player assignments"), ...revision }),
  z.strictObject({ type: z.literal("REOPEN_PLAYERS"), gameNumber, reason, ...revision }),
  z.strictObject({ type: z.literal("START_MATCH"), ...revision }),
  z.strictObject({ type: z.literal("START_GAME"), ...revision }),
  z.strictObject({ type: z.literal("SELECT_CHARACTERS"), characterIds: z.array(id).max(205), ...revision }),
  z.strictObject({ type: z.literal("ADMIN_LOCK_BATCH"), characterIds, reason, ...revision }),
  z.strictObject({ type: z.literal("SET_SCENE"), scene, floor: z.int().min(0).max(20).optional(), ...revision }),
  z.strictObject({ type: z.literal("SET_SPAWN_MAP"), gameNumber, mapId, reason, ...revision }),
  z.strictObject({ type: z.literal("PLACE_SPAWN"), gameNumber, characterId: id, position: z.strictObject({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), floor: z.int().min(0).max(20), zoneId: id.optional() }), ...revision }),
  z.strictObject({ type: z.literal("LOCK_SPAWNS"), gameNumber, teamId: team, ...revision }),
  z.strictObject({ type: z.literal("SKIP_SPAWN"), gameNumber, reason, ...revision }),
  z.strictObject({ type: z.literal("RECORD_SCORE"), gameNumber, scores: z.strictObject({ A: z.int().min(0).max(999), B: z.int().min(0).max(999) }), reason, ...revision }),
  z.strictObject({ type: z.literal("SELECT_CHARACTER"), characterId: id, ...revision }),
  z.strictObject({ type: z.literal("CONFIRM_SELECTION"), ...revision }),
  z.strictObject({ type: z.literal("NEXT_GAME"), ...revision }),
  z.strictObject({ type: z.literal("TIMEOUT"), ...revision }),
  z.strictObject({ type: z.literal("SKIP_TURN"), reason, ...revision }),
  z.strictObject({ type: z.literal("ADMIN_LOCK"), characterId: id, reason, ...revision }),
  z.strictObject({ type: z.literal("ADD_TIME"), seconds: z.int().min(1).max(3600), reason, ...revision }),
  z.strictObject({ type: z.literal("EDIT_RULES"), rules: rulesSchema, reason, ...revision }),
  z.strictObject({ type: z.literal("SET_SIDES"), survivorTeam: team, reason, ...revision }),
  z.strictObject({ type: z.literal("SET_BROADCAST"), gameNumber: z.int().min(1).max(99), broadcast: broadcastSchema, reason, ...revision }),
  z.strictObject({ type: z.literal("RESET_GAME"), reason, ...revision }),
  z.strictObject({ type: z.literal("UNDO"), reason, ...revision }),
]);

export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new DomainError("INVALID_INPUT", "Input failed runtime validation", result.error.issues.map(issue => ({
    code: "SCHEMA", path: issue.path.join("."), message: issue.message,
  })));
}

export function parseCatalog(input: unknown): Character[] { return parse(z.array(characterSchema).min(5).max(2000), input); }
