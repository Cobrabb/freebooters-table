import { parse } from "dotenv";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import lz from "lz-string";
import YAML from "yaml";
import { worldMap } from "../src/map/schema.ts";

const directory = String.raw`D:\Synced Files\Notes\newer\Booters\Booty\Places\Map`;
const read = file => readFileSync(path.join(directory, file), "utf8");

export function description(source) {
  const match = source.replace(/\r/g, "").trim().match(/^(?:```(?:yaml)?\s*\n)?---\s*\n([\s\S]*?)\n---[ \t]*\n([\s\S]*)$/i);
  if (!match) throw Error("Expected YAML front matter");
  const data = YAML.parse(match[1]);
  if (data?.publish !== true) return null;
  const body = match[2].split(/^\s*#{1,6}\s+Description\s*:?\s*$/im)[1];
  if (body == null) throw Error("Missing Description heading");
  const { poi_id, name, type, status, tags } = data;
  const publicName = Object.hasOwn(data, "common_name") ? data.common_name || type : name;
  return { poi_id, name: publicName, type, status, tags,
    description: body.split(/^[ \t]*(?:#{1,6}\s|(?:\*\*)?GM Notes\b|%%|```)/im)[0].trim() };
}

export function compile(source, load = read) {
  const block = source.match(/```(compressed-json|json)\s*([\s\S]+?)```/);
  if (!block) throw Error("Missing drawing");
  const scene = JSON.parse(block[1] === "json" ? block[2] :
    lz.decompressFromBase64(block[2].replace(/\s/g, "")));
  const elements = scene.elements.filter(e => !e.isDeleted);
  const places = [];
  for (const element of elements) {
    const link = element.link?.match(/^\[\[(?:Places\/Map\/)?(?:Descriptions\/)?([^/\\|#\]]+?)(?:\.md)?(?:[|#].*)?\]\]$/i);
    if (!link) continue;
    const info = description(load(path.join("Descriptions", link[1] + ".md")));
    if (!info) continue;
    const { x, y, width, height, angle } = element;
    places.push({ ...info, x, y, width, height, angle });
  }
  return worldMap.parse({ background: scene.appState.viewBackgroundColor, elements, places });
}

async function sync() {
  const map = compile(read("Map.excalidraw.md"));
  const args = process.argv.slice(2);
  const prod = args.includes("--prod");
  if (args.includes("--demo")) {
    if (prod) throw Error("The demo location is local only");
    map.places.push({
      poi_id: "local-demo-bridge", name: "Old Stone Bridge", type: "Crossing",
      x: -388, y: -410, width: 76, height: 50, angle: 0,
      tags: ["river", "local test"],
      description: "A narrow stone bridge spans the river east of Trefhalen. A rusted bell hangs from the far parapet.",
    });
  }
  const body = JSON.stringify(map);
  console.log(map.elements.length, "elements,", Buffer.byteLength(body), "bytes", map.places.map(p => p.name));
  if (args.includes("--dry-run")) return;
  const url = prod ? "https://freebooters-table.fly.dev" : "http://127.0.0.1:3000";
  const file = prod ? ".env.map-prod" : ".env.map-local";
  const token = parse(readFileSync(file)).MAP_SYNC_TOKEN;
  if (!/^[a-f0-9]{64}$/.test(token)) throw Error("Invalid token in " + file);
  const response = await fetch(url + "/api/map", {
    method: "PUT", body, redirect: "error",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
  });
  if (!response.ok) throw Error("Map upload failed: " + response.status);
  console.log("Synced to", url);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await sync();
