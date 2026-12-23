# Relay · Six-stage coding agent lab

Run a local coding workflow from task planning through human approval. Each worker writes one JavaScript expression. A constrained compiler assembles the functions into a downloadable ES module. A separate worker runs that exact module against a developer-owned test oracle.

**Download [the interactive replay](recordings/Relay.html)** with GitHub’s Download raw file button and open it in a desktop browser. Pick a run at top right, press **Replay run**, then inspect Activity, Tests, Code and Memory. The HTML embeds real traces and replays them at a fixed pace. It performs no inference or writes. The [35-second walkthrough](recordings/Relay-Walkthrough.mp4) shows a browser-driven approval and a blocked fault with edited timing, without audio.

## Explore the system

| Goal | Start here |
| --- | --- |
| Follow one request from the UI to memory | [Execution sequence, delegation and parallel timing](docs/runtime.md) |
| Understand the six stages or add a task | [Architecture and task schema](docs/architecture.md) |
| Run a guided experiment | [Four hands-on labs](docs/labs.md) |
| Drive Relay from a script | [HTTP reference](docs/api.md) · [Runnable client](examples/client.mjs) |
| Inspect repair, review and memory | [Decision rules and trade-offs](docs/decisions.md) |
| Switch models or deploy locally | [Provider and deployment diagrams](docs/deployment.md) · [Operations](docs/operations.md) |

~~~mermaid
flowchart TD
  UI["Browser console"] <-->|HTTP| API["Node server"]
  API --> E["Workflow engine"]
  C["Task catalog"] --> E
  E <-->|Role prompts| P["Model adapter"]
  P <--> L["Local or compatible LLM"]
  E <-->|Module and test cases| V["Verification worker"]
  E --> G{"All tests and both votes?"}
  G -->|Yes| H["Human decision"]
  H --> M["Memory"]
  G -->|No| M
  M --> DB[("SQLite")]
  DB --> F["CLAUDE.md"]
  DB -->|Recent lessons| E
~~~

## What the reviewer sees

This mobile startup module converts seconds to milliseconds and subtracts an 800 ms budget. At 1.4 seconds, the expected overrun is 600 ms. All six tests passed, so the operator can inspect the source and decide whether to approve it.

![Relay dashboard showing six passing tests, generated JavaScript and approval controls](docs/images/review.png)

**What happens when both model reviewers get it wrong?** The injected fault below earned both votes but failed every test. Relay blocked the module at 20/100. [Reproduce this failure](docs/labs.md#2-block-an-incorrect-module).

![Blocked run with expected and actual results for six failed startup latency cases](docs/images/blocked.png)

## Run real inference

Use Node.js 24+, Bash, curl and a CPU build of [llama.cpp](https://github.com/ggml-org/llama.cpp/releases) with llama-server on PATH. Tested with Node 24.24 and llama.cpp b13665 on Linux x64. No npm packages or paid keys are required. Clone the repository or use the extracted relay directory.

~~~bash
git clone https://github.com/jbatra-umeey/relay.git
cd relay
node --test
bash local.sh
~~~

Open **http://127.0.0.1:3030** using that exact host. The launcher downloads [Qwen2.5-Coder 0.5B Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-Coder-0.5B-Instruct-GGUF) once, checks its SHA-256, starts two llama.cpp slots on port 8081 and serves the console. Reserve approximately 500 MB for the model plus runtime memory. Stop with Ctrl+C. The archive excludes the weights. Windows users can use WSL.

1. Select **Mobile latency budget** and press **Run workflow**. Check Activity for two overlapping requests.
2. In Tests, look for 1.4 seconds producing 600 ms over budget. Open Code, inspect the generated functions and choose Approve or Reject. Approval makes calculate.mjs downloadable.
3. Open Memory and inspect .relay/CLAUDE.md. Run the same example again to see its earlier guidance in the planner event.
4. Enable **Inject a bug**. The first function becomes x + 999. Review stays closed even if both model reviewers vote yes.
5. Try Checkout or Fleet. If the planner reverses the order, Tests explains the one permitted repair.

To call a downloaded module from the directory where you saved it, run the following.

~~~bash
node --input-type=module -e "import {calculate} from './calculate.mjs'; console.log(calculate(1.4))"
~~~

## Choose a model

For a different instruction-tuned GGUF, supply a trusted local file. The default checksum applies only to the bundled download recipe. Use LLAMA_SERVER for a custom executable location.

~~~bash
GGUF=/absolute/path/model.gguf MODEL=my-coder THREADS=6 bash local.sh
~~~

For a running model service, copy .env.example to .env. Set BASE_URL to the API root ending in /v1, MODEL to the served identifier and optionally API_KEY. Run **npm start**. The server must support POST /chat/completions with strict JSON Schema output, string enums and concurrent requests. Only llama.cpp was tested here. Use a trusted endpoint since prompts include task descriptions, expressions and test evidence. The launcher reads shell variables. The npm commands also load .env.

## Batch demonstration

Stop the console before using the launcher again. Run **bash local.sh demo** to regenerate out/runs.json and out/Relay.html with fresh model calls. With an existing endpoint use **npm run demo**. The batch script deliberately rejects a verified checkout module to exercise memory. It never approves code or changes your live database. Inspect the JSON for model-dependent outcomes. A blocked run is a valid evaluation result.

| Recorded run | Test result | Score | Outcome |
| --- | --- | --- | --- |
| Mobile startup | 6/6 | 100 | Browser test clicked Approve |
| Mobile startup | 6/6 | 100 | Awaiting review |
| Checkout | 6/6 after repair | 100 | Scripted rejection |
| Fleet distance | 6/6 after repair | 100 | Awaiting review |
| Injected startup fault | 0/6 | 20 | Blocked despite both model votes |

The recordings show automated review interactions for demonstration. Fresh console runs require a decision from the operator. Model weights, hardware, runtime and prior memory can change outcomes.

## Project map

- [Architecture, contracts and extensions](docs/architecture.md)
- [Operations, boundaries and troubleshooting](docs/operations.md)
- [Example specifications and test oracles](examples/catalog.json)
- [Captured model outputs and timings](recordings/runs.json)
- [Automated tests](test/) and [CI](.github/workflows/ci.yml)

This is a single-operator reference implementation for bounded JavaScript transformations. It cannot edit arbitrary repositories, execute shell commands from a model or deploy changes.
