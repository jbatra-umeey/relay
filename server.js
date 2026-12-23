import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { execute, create, decide, catalog } from "./engine.js";
import { openStore } from "./store.js";
import { model } from "./provider.js";

const port = Number(process.env.PORT || 3030);
const origin = "http://127.0.0.1:" + port;
const token = randomBytes(32).toString("hex");
const html = readFileSync(new URL("./web/index.html", import.meta.url), "utf8");
let store,
  busy = false;
const server = createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
  );
  const send = (code, obj) => {
    res.statusCode = code;
    res.end(JSON.stringify(obj));
  };
  if (req.headers.host !== origin.slice(7)) return send(403, "Invalid host");
  try {
    if (req.method === "GET") {
      if (req.url === "/") {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        return res.end(html);
      }
      if (req.url === "/api")
        return send(200, {
          token,
          model,
          catalog,
          busy,
          runs: store.list(50),
        });
      if (req.url === "/health") return send(200, { ok: true });
    }
    if (req.method !== "POST" || !["/run", "/review"].includes(req.url))
      return send(404, "Unknown route");
    if (
      req.headers.origin !== origin ||
      req.headers["x-relay"] !== token ||
      req.headers["content-type"] !== "application/json"
    )
      return send(403, "Invalid session");
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 2048) return send(413, "Request too large");
    }
    const body = JSON.parse(raw);
    if (busy) return send(409, "Another run is active");
    let run, job;
    if (req.url === "/run") {
      run = create(body.key, body.fault);
      store.save(run);
      job = execute(run, store.save, store.lessons(run.key));
    } else {
      run = store.get(body.id);
      if (
        !run ||
        run.state !== "review" ||
        run.digest !== body.digest ||
        !["approved", "rejected"].includes(body.decision)
      )
        return send(409, "Review conflict");
      job = decide(run, body.digest, body.decision, store.save);
    }
    busy = true;
    job
      .catch(() => console.error("Persistence failure. Check storage."))
      .finally(() => (busy = false));
    send(202, { id: run.id });
  } catch {
    send(400, "Invalid request or storage unavailable");
  }
});
server.requestTimeout = 10000;
server.listen(port, "127.0.0.1", () => {
  store = openStore(process.env.DATA_DIR || ".relay");
  console.log("Relay · " + origin);
});
