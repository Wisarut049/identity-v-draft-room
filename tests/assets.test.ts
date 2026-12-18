import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import path from "node:path";
import characters from "../src/data/characters.json" with { type: "json" };
import mediaData from "../src/data/character-media.json" with { type: "json" };
import maps from "../src/data/maps.json" with { type: "json" };
import type { CharacterMedia } from "../src/domain/types.ts";

const media = mediaData as Record<string, CharacterMedia>;
const root = path.resolve("public");
const local = (url: string) => {
  assert.match(url, /^\/(?:images|models)\/[a-zA-Z0-9_./-]+$/);
  assert.ok(!url.includes(".."));
  const file = path.join(root, url); assert.ok(existsSync(file), `Missing ${url}`);
  assert.ok(statSync(file).size < 25 * 1024 * 1024, `${url} exceeds Cloudflare's per-asset limit`);
  return file;
};
describe("Bundled character and map assets", () => {
  it("supplies a real portrait and full-body image for every catalog character", () => {
    assert.equal(characters.length, 89);
    assert.deepEqual(Object.keys(media).sort(), characters.map(c => c.id).sort());
    for (const c of characters) {
      const entry = media[c.id]!;
      assert.equal(c.imagePath, entry.portraitPath);
      for (const url of [entry.portraitPath, entry.artworkPath]) {
        const bytes = readFileSync(local(url)); assert.equal(bytes.subarray(1, 4).toString(), "PNG");
        assert.ok(bytes.readUInt32BE(16) >= 60 && bytes.readUInt32BE(20) >= 60, `${url} too small`);
        assert.ok(!url.includes("placeholder"));
      }
      const frame = entry.artworkFrame!;
      assert.ok(frame, `${c.id} needs framing for the source image's transparent padding`);
      const [x, y, w, h] = frame.viewBox.split(" ").map(Number) as [number, number, number, number];
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= frame.width && y + h <= frame.height);
    }
  });
  it("uses only 2D artwork in the shipped character catalog", () => {
    for (const entry of Object.values(media)) {
      assert.equal(entry.modelPath, undefined);
      assert.equal(entry.modelStatus, "not_bundled");
      local(entry.artworkPath);
    }
  });
  it("provides scenes, top-down layouts and local floor images for all 14 maps", () => {
    assert.equal(maps.length, 14); assert.equal(maps.filter(m => m.competition).length, 9);
    assert.equal(new Set(maps.map(m => m.id)).size, maps.length);
    for (const map of maps) {
      assert.ok(map.name.th && map.name.en && map.sourcePage);
      for (const url of [map.scenePath, map.layoutPath, ...map.floors.map(f => f.imagePath)]) local(url);
    }
    assert.equal(maps.find(m => m.id === "golden-cave")!.floors.length, 2);
  });
  it("matches every downloaded asset to its provenance and SHA-256 record", () => {
    const manifest = JSON.parse(readFileSync("public/asset-manifest.json", "utf8"));
    assert.equal(Object.keys(manifest.characters).length, characters.length);
    for (const record of [...Object.values(manifest.characters), ...Object.values(manifest.maps)] as { assets: { path: string; bytes: number; sha256: string; sourceUrl: string; sourcePage: string }[]; errors: unknown[] }[]) {
      assert.deepEqual(record.errors, []);
      for (const asset of record.assets) {
        const data = readFileSync(local(asset.path));
        assert.equal(data.length, asset.bytes); assert.equal(createHash("sha256").update(data).digest("hex"), asset.sha256);
        assert.match(asset.sourceUrl, /^https:\/\//); assert.match(asset.sourcePage, /^https:\/\//);
      }
    }
  });
});
