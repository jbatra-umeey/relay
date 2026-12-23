# Four hands-on labs

[Project home](../README.md) · [API](api.md) · [Execution trace](runtime.md)

Use Node 24 from the repository root. Labs 1–3 use the running console. Start it in one terminal with `bash local.sh` and keep that terminal open. Run commands in another terminal. If you only have the recordings, inspect the same examples in [the replay](../recordings/Relay.html) by downloading the raw HTML and opening it locally. Replay has no write controls.

## 1. Review a startup budget

1. Run `node examples/client.mjs run latency > candidate.json`. The CLI prints the admitted ID to stderr and writes the completed run snapshot to the file.
2. Inspect the code and all six rows with the command below. A negative value means the app finished under budget. Check 0.5 seconds for −300 ms, 0.8 for zero and 1.4 for +600.
3. If the state is review, open [the console](http://127.0.0.1:3030), match the ID prefix in history and select Code. Approve only after checking the source. Download calculate.mjs to the project root.
4. Use the second command below to test a new input. An input of 1.25 should return 450.

~~~bash
node -e 'const r=require("./candidate.json"); console.table(r.rows); console.log(r.state, r.source)'
node --input-type=module -e 'import {calculate} from "./calculate.mjs"; console.log(calculate(1.25))'
~~~

To practice a rejection instead, leave the run pending and execute the following once after review. Do not use this command after approving the same run.

~~~bash
node examples/client.mjs review "$(node -p 'require("./candidate.json").id')" "$(node -p 'require("./candidate.json").digest')" rejected
~~~

If the model blocks a correct module, read both votes in Activity. If the run ends in error, check the endpoint using the [operator guide](operations.md).

## 2. Block an incorrect module

1. Run `node examples/client.mjs run latency --fault > fault.json`.
2. Compare the test rows and model votes. Look for the fault injection event. If conversion came first, input zero becomes 999 before subtracting 800, yielding 199 instead of −800.
3. Check that no source or digest is available. The code below fails if the gate opens.

~~~bash
node -e 'const r=require("./fault.json"); console.table(r.rows); console.log(r.score,r.state); if(r.state!=="blocked"||r.source||r.digest) process.exit(1)'
~~~

The captured result is 20/100. Another model can give 0 or 10 if one or both reviewers catch the defect. The invariant is that failing tests cannot reach review.

## 3. Trace memory across requests

1. Inspect .relay/CLAUDE.md in the default data directory. Search for the blocked run ID and its first incorrect output.
2. Run latency again and inspect the first events. The memory event contains up to two recent lessons for the same key.
3. Compare the planner input for fleet. It may have fleet tips of its own. A generic tip can appear under both keys, so use the deterministic test below to verify filtering.

~~~bash
node examples/client.mjs run latency > repeat.json
node -e 'console.table(require("./repeat.json").events.filter(e=>e.stage===1))'
node --test --test-name-pattern="scoped memory" test/workflow.test.js
~~~

The lesson is prompt context. It does not retrain the model or guarantee a better next result.

## 4. Extend the task catalog

1. Stop the console. Copy the shipping entry from [Add a task](architecture.md#add-a-task) into the top-level object of [catalog.json](../examples/catalog.json). Preserve the other keys and add a comma between entries.
2. Run `node --test` to validate the catalog. Start a new session with `DATA_DIR=.relay-shipping bash local.sh`.
3. Run `node examples/client.mjs run shipping` in the second terminal. At 2.5 kg, multiplying by four and adding seven yields 17. Reversing the operations yields 38.
4. Inspect Tests for an order repair. A correct initial plan needs none. Exercise the reversal path independently with the deterministic command below.

~~~bash
node --test --test-name-pattern="bounded repair" test/workflow.test.js
~~~

Keep local snapshots, downloaded modules and private data directories out of commits. The batch demo uses an explicit scenario list in [demo.js](../demo.js). Adding a catalog entry alone exposes it to the console and CLI.
