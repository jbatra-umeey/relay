import { readFileSync, writeFileSync } from "node:fs";
import { catalog } from "./engine.js";
import { model } from "./provider.js";

export function exportReplay(runs, path, label = model) {
  const html = readFileSync(
    new URL("./web/index.html", import.meta.url),
    "utf8",
  );
  const data = JSON.stringify({ model, catalog, runs, label }).replaceAll(
    "<",
    "\\u003c",
  );
  const marker = /null;?\s*\/\*TRACE\*\//;
  if (!marker.test(html)) throw Error("Missing trace marker");
  writeFileSync(
    path,
    html.replace(marker, () => data),
  );
}
