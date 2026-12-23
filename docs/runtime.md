# From request to review

[Project home](../README.md) · [API reference](api.md) · [Decision rules](decisions.md)

## A complete request

The console polls the server. A 202 response confirms admission. The operator may leave and return while the run awaits review.

~~~mermaid
sequenceDiagram
    actor User
    participant API as Local server
    participant Engine
    participant Model
    participant Store as SQLite
    User->>API: GET /api
    API-->>User: Catalog and session token
    User->>API: POST /run
    API->>Store: Save running state
    API->>Engine: Start with previous lessons
    API-->>User: 202 and run ID
    Engine->>Model: Choose first task
    Model-->>Engine: First task key
    par Generate first expression
      Engine->>Model: First instruction
      Model-->>Engine: Expression A
    and Generate second expression
      Engine->>Model: Second instruction
      Model-->>Engine: Expression B
    end
    Engine->>Engine: Compile and execute in worker
    Engine->>Model: Verify source and test summary
    Model-->>Engine: Verifier vote
    Engine->>Model: Judge with verifier vote
    Model-->>Engine: Judge vote
    alt Gate passes
      Engine->>Store: Save review state and source digest
      User->>API: GET /api and inspect source
      User->>API: POST /review with digest and decision
      API->>Store: Save recording state
      API->>Engine: Record decision
      API-->>User: 202 and run ID
    else Gate fails
      Engine->>Engine: Skip human review
    end
    Engine->>Model: Choose a lesson
    Engine->>Store: Save terminal state and lesson
    Store->>Store: Rebuild CLAUDE.md
~~~

The storage layer also saves intermediate events. The diagram omits those writes and repeated polls for readability. If the memory call fails, a fixed lesson completes the run.

## Delegation and message boundaries

The catalog author defines the two tasks, valid retry choices and expected answers. The planner selects the first task. The engine derives the other task and assigns both jobs. Each role has a separate request context. All use the configured model.

~~~mermaid
flowchart TD
  B["Brief, task names and up to two tips"] --> P["Planner"]
  P -->|First task key| E["Engine"]
  E -->|Convert instruction| A["Convert role"]
  E -->|Budget instruction| B2["Overrun role"]
  A -->|Expression| J["Join by task key"]
  B2 -->|Expression| J
  J --> C["Compile in planned order"]
  T["Developer test vectors"] --> W["Execution worker"]
  C --> W
  W -->|Source and pass count| V["Verifier"]
  V -->|Vote| G["Judge"]
  W -->|Source and pass count| G
~~~

The coding roles receive no expected outputs. An invalid expression gets one constrained retry. A provider error follows the [transport policy](deployment.md). The verifier and judge see a test summary. The engine retains each row for the operator.

## Parallel execution measured in a real run

The second entry in [runs.json](../recordings/runs.json) shows the two requests overlapping. Times below are milliseconds from admission. Start times are inferred from completion minus reported duration, so rounding can move a boundary by 1 ms.

~~~mermaid
sequenceDiagram
    participant E as Engine
    participant A as Convert
    participant B as Overrun
    participant W as Test worker
    Note over E: Planner completes at 568 ms
    par Convert
      E->>A: Start around 569 ms
      A-->>E: x * 1000 at 1400 ms
    and Overrun
      E->>B: Start around 569 ms
      B-->>E: x - 800 at 1380 ms
    end
    E->>W: Join at 1400 ms
    W-->>E: Six passes at 1488 ms
    Note over E: Review opens at 2922 ms
~~~

The coding phase lasted **832 ms** from dispatch to join. The individual durations sum to 1,642 ms. The difference measures overlap on this run. It does not predict the speedup on another machine. A single-slot backend may queue concurrent requests. The first role to finish has no effect on the order of arithmetic operations.

Follow the code in [execute](../engine.js), [infer](../provider.js) and [compile](../verify.js).
