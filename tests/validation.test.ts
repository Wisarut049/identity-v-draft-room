import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createMatch, exportPreset, importPreset, loadPreset, parseCatalog, sampleCatalog, validateDefinition } from "../src/domain/index.ts";
import type { Preset } from "../src/domain/index.ts";
import { expectCode, NOW } from "./helpers.ts";

function invalid(edit: (preset: Preset) => void, code: string): void {
  const preset = loadPreset("bo3");
  edit(preset);
  const result = validateDefinition(preset.config, preset.rules, sampleCatalog);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(issue => issue.code === code), JSON.stringify(result.errors));
}

describe("runtime and semantic rule validation", () => {
  it("accepts both sample presets and independent copies", () => {
    for (const name of ["bo1", "bo3"] as const) {
      const preset = loadPreset(name);
      assert.equal(validateDefinition(preset.config, preset.rules, sampleCatalog).valid, true);
      preset.rules.steps.reverse();
      assert.equal(loadPreset(name).rules.steps[0]!.action, "ban");
    }
  });

  it("accepts zero bans and rejects negative/fractional counts", () => {
    const preset = loadPreset("bo1");
    preset.rules.banCounts = { survivor: 0, hunter: 0 };
    preset.rules.steps = preset.rules.steps.filter(s => s.action === "pick");
    assert.equal(validateDefinition(preset.config, preset.rules, sampleCatalog).valid, true);
    invalid(p => { p.rules.banCounts.survivor = -1; }, "SCHEMA");
    invalid(p => { p.rules.banCounts.survivor = 1.5; }, "SCHEMA");
  });

  it("validates declared ban counts against actual steps", () => invalid(p => { p.rules.banCounts.survivor = 0; }, "BAN_COUNT"));
  it("requires exactly four survivor picks and one hunter pick", () => invalid(p => { p.rules.steps.pop(); }, "PICK_COUNT"));
  it("rejects duplicate step identifiers", () => invalid(p => { p.rules.steps[1]!.id = p.rules.steps[0]!.id; }, "DUPLICATE_STEP_ID"));
  it("rejects Bo1/Bo3/Bo5 game-count mismatches", () => invalid(p => { p.config.gameCount = 1; }, "FORMAT_COUNT"));
  it("rejects incomplete manual side schedules", () => invalid(p => { p.config.sides = { mode: "manual", survivorTeams: ["A"] }; }, "SIDE_SCHEDULE"));
  it("validates pick-team ownership across every game's side swap", () => invalid(p => { p.rules.steps[2]!.team = "A"; }, "PICK_OWNERSHIP"));
  it("rejects an unsupported schema version or unknown field", () => {
    const preset = loadPreset("bo1");
    assert.equal(validateDefinition(preset.config, { ...preset.rules, schemaVersion: 2 }, sampleCatalog).valid, false);
    assert.equal(validateDefinition(preset.config, { ...preset.rules, freeAdmin: true }, sampleCatalog).valid, false);
  });

  it("rejects duplicate character ids across the catalog", () => {
    const preset = loadPreset("bo1");
    const result = validateDefinition(preset.config, preset.rules, [...sampleCatalog, sampleCatalog[0]!]);
    assert.ok(result.errors.some(issue => issue.code === "DUPLICATE_CHARACTER_ID"));
  });

  it("rejects insufficient same-game pools even when the total catalog is large", () => {
    const preset = loadPreset("bo1");
    const pool = sampleCatalog.filter(c => c.side === "hunter" || Number(c.id.slice(-2)) <= 4);
    const result = validateDefinition(preset.config, preset.rules, pool);
    assert.ok(result.errors.some(issue => issue.code === "POOL_EXHAUSTED" && issue.path === "games.1.survivor"));
    expectCode("INVALID_RULES", () => createMatch({ id: "small-pool", ...preset, catalog: pool }, NOW));
  });

  it("counts global picks across all games: Bo3 needs 13 survivors, not merely five", () => {
    const preset = loadPreset("bo3");
    const pool = (max: number) => sampleCatalog.filter(c => c.side === "hunter" || Number(c.id.slice(-2)) <= max);
    assert.equal(validateDefinition(preset.config, preset.rules, pool(13)).valid, true);
    const result = validateDefinition(preset.config, preset.rules, pool(12));
    assert.ok(result.errors.some(issue => issue.code === "POOL_EXHAUSTED" && issue.path === "games.3.survivor"));
  });

  it("counts global bans too when enabled", () => {
    const preset = loadPreset("bo3");
    preset.rules.globalBan.carryBans = true;
    const pool = sampleCatalog.filter(c => c.side === "hunter" || Number(c.id.slice(-2)) <= 14);
    assert.equal(validateDefinition(preset.config, preset.rules, pool).valid, false);
  });

  it("does not apply global pool exhaustion in Bo1", () => {
    const preset = loadPreset("bo1");
    preset.rules.globalBan.enabled = true;
    const pool = sampleCatalog.filter(c => Number(c.id.slice(-2)) <= (c.side === "survivor" ? 5 : 2));
    const result = validateDefinition(preset.config, preset.rules, pool);
    assert.equal(result.valid, true);
    assert.ok(result.warnings.some(issue => issue.code === "GLOBAL_BAN_IGNORED"));
  });

  it("flags skipped pick slots as a visible validation warning", () => {
    const preset = loadPreset("bo1");
    preset.rules.timer.onTimeout = "skip";
    assert.ok(validateDefinition(preset.config, preset.rules, sampleCatalog).warnings.some(issue => issue.code === "SKIPPED_PICK"));
  });

  it("rejects script URLs and path traversal in editable image paths", () => {
    for (const imagePath of ["javascript:alert(1)", "/images/../secret.svg", "https://evil.example/pixel"]) {
      expectCode("INVALID_INPUT", () => parseCatalog([{ ...sampleCatalog[0], imagePath }, ...sampleCatalog.slice(1)]));
    }
  });

  it("rejects malformed config and catalog without crashing", () => {
    for (const input of [null, [], "hello", {}, 123]) {
      assert.equal(validateDefinition(input, {}, input).valid, false);
    }
  });
});

describe("preset import/export", () => {
  it("round-trips all rule and match settings", () => {
    const preset = loadPreset("bo3");
    assert.deepEqual(importPreset(exportPreset(preset, sampleCatalog), sampleCatalog), preset);
  });
  it("rejects invalid JSON, oversized input and semantically invalid presets", () => {
    expectCode("INVALID_JSON", () => importPreset("{", sampleCatalog));
    expectCode("PRESET_TOO_LARGE", () => importPreset(" ".repeat(100_001), sampleCatalog));
    const preset = loadPreset("bo1");
    preset.rules.steps.pop();
    expectCode("INVALID_RULES", () => importPreset(JSON.stringify(preset), sampleCatalog));
    expectCode("INVALID_RULES", () => exportPreset(preset, sampleCatalog));
  });
});
