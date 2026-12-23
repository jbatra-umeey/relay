# Model configuration and local deployment

[Project home](../README.md) · [Operator guide](operations.md) · [HTTP API](api.md)

## Provider boundary

~~~mermaid
flowchart TD
  R["Planner, worker, verifier, judge or memory"] --> I["infer in provider.js"]
  I --> S["Build JSON Schema for answer"]
  S --> T["POST chat completions"]
  T -->|Default| L["llama.cpp and Qwen GGUF"]
  T -->|Configured alternative| X["Compatible model service"]
  L --> V["Parse and validate answer"]
  X --> V
  V -->|Valid| E["Return answer and token count"]
  V -->|Invalid| F["Raise provider error"]
~~~

Choose one service at startup. The adapter sends the same model alias for every role. There is no automatic provider failover. A response must contain a JSON string under `choices[0].message.content`, for example `{"answer":"x * 1000"}`. Decisions are constrained to the supplied choices. Usage is optional and missing token counts display as zero.

| Setting | Default | Scope |
| --- | --- | --- |
| BASE_URL | http://127.0.0.1:8081/v1 | API root, without trailing slash. The adapter appends /chat/completions. |
| MODEL | relay | Alias served by llama.cpp or model ID on an existing service |
| API_KEY | Unset | Optional server-side bearer credential. Unset for local runs. |
| PORT | 3030 | Console and client port |
| DATA_DIR | .relay | Private directory for SQLite and generated Markdown |
| GGUF | .models/qwen.gguf | Launcher only. A custom file bypasses the default download and checksum. |
| LLAMA_SERVER | llama-server | Launcher executable |
| THREADS | 4 | Launcher CPU thread setting |

The adapter requests temperature zero and at most 100 output tokens. A 429, 502, 503 or 504 receives one retry after 500 ms. Each attempt has a 45 second timeout within the generation budget. A syntactically valid model answer outside the arithmetic grammar can trigger a separate worker retry. See [provider.js](../provider.js).

## Local deployment

~~~mermaid
flowchart TD
  subgraph Host["Single operator host"]
    UI["Browser or CLI"] <-->|Loopback 3030| A["Node.js 24"]
    A <-->|Worker messages| V["Verification thread"]
    A <-->|Loopback 8081| L["llama-server with two slots"]
    L --> W["GGUF weights"]
    A --> DB[("Private SQLite database")]
    DB --> M["Generated CLAUDE.md"]
  end
  HF["Hugging Face"] -->|First default download| W
~~~

### Option A — local launcher

From the repository root, run `bash local.sh`. The launcher starts a server on port 8081, waits for readiness and starts the console. For another trusted instruction model use the following command with your own file path.

~~~bash
GGUF=/absolute/path/model.gguf MODEL=local-coder THREADS=6 bash local.sh
~~~

### Option B — existing service

Use this path when the model is already running. Stop the launcher first. Configure the existing service with structured outputs and a matching alias. The example assumes a server on port 8090.

~~~bash
BASE_URL=http://127.0.0.1:8090/v1 MODEL=my-coder DATA_DIR=.relay-alt npm start
~~~

Alternatively copy [.env.example](../.env.example) to .env and edit it locally. The npm scripts load that file. The launcher uses exported variables and fixes BASE_URL to its local service. Only the local llama.cpp path was validated with real inference.

A remote model service receives task prompts, generated expressions, test summaries and selected rows. Use only an endpoint authorized for those data. Keep the console on loopback. Before shared deployment, add operator identities, access checks, secret management, durable job ownership and a retention policy. See [operational limits](operations.md).
