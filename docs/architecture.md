# How a run works

~~~mermaid
flowchart TD
  L[(SQLite lessons)] --> P[Planner]
  P --> A[Worker A]
  P --> B[Worker B]
  A --> C[Canonical compiler]
  B --> C
  C --> T[Execute test vectors]
  T --> R{Failed and eligible?}
  R -->|Yes| F[Try reversed order once]
  F --> V[Verifier model]
  R -->|No| V
  V --> J[Judge and hard gate]
  J -->|100 and every test passed| H[Human review]
  J -->|Blocked| M[Memory]
  H -->|Approve or reject| M
  M --> L
  M --> D[CLAUDE.md]
~~~

## Six responsibilities

1. **Orchestration.** The catalog supplies two task contracts. The planner reads the brief, up to two recent lessons for this example and the available task names. It chooses the first function. The engine assigns both jobs and derives the remaining order.
2. **Parallel generation.** Each independent request sees its own instruction. Promise.allSettled waits for both jobs. A malformed expression gets one constrained retry using the catalog alternatives. The model never supplies identifiers or executable function bodies.
3. **Verification.** The compiler reconstructs arithmetic from an exact grammar. A fresh Node worker imports the resulting ES module and runs all test vectors. A finite result within absolute error 1e-8 passes. One reversed composition may replace a failing candidate only when it passes every test. Fault injection disables repair. A separate model call sees the brief, source and pass count.
4. **Judgment.** The score is round(80 × passed / total), plus 10 for a positive verifier and 10 for a positive judge. The judge sees the verifier verdict. All tests must pass and the score must equal 100. All roles share one model by default. Correlated errors are possible. In the fault trace both model judgments were wrong.
5. **Review.** A verified source string and its SHA-256 are persisted together. The console submits the run ID, digest and decision. The server checks state and digest before recording a decision. A stale or duplicate review gets HTTP 409. This is a local review workflow. A digest identifies bytes and provides no reviewer identity.
6. **Memory.** The model chooses an allowlisted tip from the outcome and examples. A fixed tip handles model failure. SQLite is authoritative. CLAUDE.md is an atomically regenerated projection with the first mismatch, repair and lesson. The planner reads tips from SQLite. Manual Markdown edits do not feed the model.

## Add a task

Add an entry like this to examples/catalog.json, restart the server and select the new example. Use a fresh DATA_DIR when changing existing task semantics. Keep lowercase alphabetic identifiers and exactly two steps. Each step begins with prose followed by valid retry options. Inputs and expectations are finite numbers. Provide 2–100 independently calculated cases, including cases where reversed composition differs.

~~~json
{
  "shipping": {
    "title": "Shipping estimate",
    "brief": "Multiply kilograms by 4, then add a flat fee of 7.",
    "unit": "kg",
    "steps": {
      "weight": ["Multiply x by 4", "x * 4", "x + 4"],
      "fee": ["Add 7 to x", "x + 7", "x - 7"]
    },
    "tests": [[0,7],[1,11],[2.5,17],[10,47]]
  }
}
~~~

Expressions use x, one of + - * / and an unsigned decimal literal of up to six integer digits and five fractional digits. The compiler enforces this grammar independently of the prompt. Do not relax it to allow arbitrary text. A Node worker is a resource boundary and does not sandbox hostile programs. Arbitrary code requires an isolated execution environment, controlled network access, ephemeral storage and separate permission review.
