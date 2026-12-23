# Operator guide

## Process model

Use one process per private data directory. Relay binds to 127.0.0.1, admits one active workflow or decision at a time and makes two concurrent inference requests in the generation stage. Review can wait across restarts. Interrupted generation becomes an error. An interrupted decision restores the recorded outcome with a recovery tip. The console shows the latest 50 updated runs. The database retains history until you archive it.

Use a dedicated DATA_DIR. Relay owns runs.db, its WAL files and CLAUDE.md there. Never point it at a directory containing a hand-maintained CLAUDE.md. Stop the server before copying the complete directory for backup. Restore the directory with the same catalog. Keep it private because traces contain model outputs and code.

| Interface | Behavior |
| --- | --- |
| GET /health | Process liveness only |
| GET /api | Recent runs, model alias, scenario definitions, busy flag and session token |
| POST /run | JSON key and boolean fault, returns HTTP 202 and run id |
| POST /review | JSON id, digest and decision of approved or rejected |
| HTTP 403 | Wrong host, origin, session token or content type |
| HTTP 409 | Busy workflow or stale decision |

Writes require application/json, exact session Origin and X-Relay from GET /api. There is no user login. Never expose the console or inference port through a public tunnel. A local client can read the token and generated source. Approval gates the console download, not access to source bytes. Production team deployments need authenticated reviewers, durable authorization, protected audit storage, independent backups, retention controls and external monitoring.

## Diagnose a run

- Check .models/server.log if startup fails. Confirm ports 8081 and 3030 are free. Run curl http://127.0.0.1:8081/health while llama.cpp is running.
- If a custom model fails, check the served alias, chat template, response_format support and output length. Model calls allow 100 output tokens and 45 seconds per attempt. HTTP 429, 502, 503 or 504 gets one delayed retry. The run inference budget is 180 seconds. Verification has a 5-second worker watchdog.
- If a score is low, compare Tests against Activity. Fix incorrect task wording or oracle data in source control. Never promote a failed run by editing the database.
- If a page reports a stale session, reload after restarting the server. For storage errors check permissions and free space, then restart to regenerate the Markdown projection.
- Token counts come from provider usage fields when available. Event times include review wait. They are elapsed wall time, not a throughput benchmark.

## Release checks

Run node --test with Node 24 and bash -n local.sh. Then run bash local.sh demo and inspect each outcome. In the live console verify one approval, one rejection, a blocked fault and memory reuse. CI runs the deterministic suite without downloading weights. Live model quality and service capacity must be assessed separately for each deployment.
