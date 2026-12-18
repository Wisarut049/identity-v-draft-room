import bo1Json from "../data/presets/bo1-standard.json" with { type: "json" };
import bo3Json from "../data/presets/bo3-standard.json" with { type: "json" };
import charactersJson from "../data/characters.json" with { type: "json" };
import { parse, parseCatalog, presetSchema } from "./schema.ts";
import { assertValid, validateDefinition } from "./validation.ts";
import { DomainError } from "./errors.ts";
import type { Character, Preset } from "./types.ts";

export const sampleCatalog: Character[] = parseCatalog(charactersJson);
export function loadPreset(name: "bo1" | "bo3"): Preset { return parse(presetSchema, name === "bo1" ? bo1Json : bo3Json); }

export function importPreset(json: string, catalog: Character[]): Preset {
  if (json.length > 100_000) throw new DomainError("PRESET_TOO_LARGE", "Preset JSON exceeds 100,000 characters");
  let input: unknown;
  try { input = JSON.parse(json); }
  catch { throw new DomainError("INVALID_JSON", "Preset is not valid JSON"); }
  const preset = parse(presetSchema, input);
  assertValid(validateDefinition(preset.config, preset.rules, catalog));
  return preset;
}

export function exportPreset(preset: Preset, catalog: Character[]): string {
  const validated = parse(presetSchema, preset);
  assertValid(validateDefinition(validated.config, validated.rules, catalog));
  return JSON.stringify(validated, null, 2);
}
