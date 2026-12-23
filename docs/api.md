# Local HTTP API

[Project home](../README.md) · [Runnable client](../examples/client.mjs) · [Practical exercises](labs.md)

Start Relay with `bash local.sh`. Use a second terminal for the calls below. The default origin is `http://127.0.0.1:3030`. Use the exact address and port because the server validates Host and Origin. All API responses are JSON. The console itself is served as HTML at GET /.

## GET /health and GET /api

~~~bash
base=http://127.0.0.1:3030
curl -fsS "$base/health"
curl -fsS "$base/api" | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).runs.map(r=>[r.id,r.state])'
~~~

Health returns `{"ok":true}` when the HTTP server responds. Check model readiness separately. GET /api returns a snapshot. The example below abbreviates the catalog and redacts the token.

~~~json
{
  "token": "<process-specific token>",
  "model": "relay",
  "catalog": {"latency": {"title": "Mobile latency budget"}},
  "busy": false,
  "runs": []
}
~~~

The latest 50 updated runs appear first. Each has an id, key, fault flag, model, state, start timestamp in epoch milliseconds, events and cumulative token count. Events carry a stage number, message and elapsed milliseconds. Depending on progress, a run may also include order, repair, rows, score, source, digest, decision and lesson. A review-ready module can be inspected before approval. Anyone with local access to this endpoint can read the session token and evidence.

## POST /run

For both write routes, send the exact content type `application/json`, the server origin and the token from GET /api. In Bash, define this helper in the same shell as the base variable above. It reads the token at request time.

~~~bash
relay_post() {
  local token
  token=$(curl -fsS "$base/api" | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).token') || return 1
  curl -sS -i "$base/$1" -H "Origin: $base" -H "X-Relay: $token" \
    -H 'Content-Type: application/json' --data "$2"
}
relay_post run '{"key":"latency","fault":false}'
~~~

Choose a catalog key such as latency, checkout or fleet. The optional boolean fault defaults to false. True replaces the first expression and disables order repair. A successful admission returns HTTP 202 and a receipt like this one.

~~~json
{"id":"c06b394f-975d-4a58-847a-f38d7cee2fca"}
~~~

Poll GET /api by matching the receipt ID. The server has no separate run-detail route. Never use the first array position as identity. Here is an excerpt from the matching live response.

~~~json
{
  "id":"c06b394f-975d-4a58-847a-f38d7cee2fca",
  "state":"review",
  "score":100,
  "rows":[{"input":1.4,"expected":600,"actual":600,"pass":true}],
  "digest":"b342db2332ac50808b413fc4231c036ec14a48660130ff7f59c163bf9f10057d"
}
~~~

## POST /review

Inspect the source and rows for the same ID. Copy that run’s digest and ID into the request. The example uses a captured pair, which will not exist on a fresh installation.

~~~bash
relay_post review '{"id":"c06b394f-975d-4a58-847a-f38d7cee2fca","digest":"b342db2332ac50808b413fc4231c036ec14a48660130ff7f59c163bf9f10057d","decision":"rejected"}'
~~~

Allowed decisions are `approved` and `rejected`. The endpoint returns 202 with the same ID. Poll through recording to the final outcome. The example above finished rejected. Repeating the decision returned HTTP 409 with the JSON string `"Review conflict"`.

| Status | Meaning | Recovery |
| --- | --- | --- |
| 400 | Malformed JSON, invalid input or unavailable storage | Check the key, field types and directory permissions. |
| 403 | Host or session headers do not match | Use the loopback address and refresh the token after restarts. |
| 404 | Unknown method or route | Use the exact paths above without a query string. |
| 409 | Active job or stale review | Inspect busy, state and digest before acting. |
| 413 | Request exceeded 2,048 JavaScript string units | Send the minimal JSON fields. |

A 202 response can still lead to an error state if inference fails. A network timeout leaves admission uncertain. Inspect history before retrying because POST /run has no idempotency key. See [server.js](../server.js) for the full handler.
