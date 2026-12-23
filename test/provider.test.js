import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";

test("compatible endpoint receives structured requests and cannot bypass enums", async (t) => {
  let calls = 0,
    request;
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    request = JSON.parse(raw);
    if (++calls === 1) {
      res.writeHead(503);
      res.end("Retry");
      return;
    }
    const content = JSON.stringify({
      answer: calls === 2 ? "accept" : "unexpected",
    });
    res.end(
      JSON.stringify({
        choices: [{ message: { content } }],
        usage: { total_tokens: 20 },
      }),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  process.env.BASE_URL = "http://127.0.0.1:" + server.address().port + "/v1";
  process.env.MODEL = "test-model";
  const { infer } = await import("../provider.js");
  const ask = () =>
    infer("Judge", "Verify", ["accept", "reject"], AbortSignal.timeout(5000));
  assert.deepEqual(await ask(), { answer: "accept", tokens: 20 });
  assert.equal(request.model, "test-model");
  assert.equal(request.response_format.type, "json_schema");
  await assert.rejects(ask(), /Invalid model decision/);
});
