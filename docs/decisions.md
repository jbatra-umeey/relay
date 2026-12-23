# Decision rules and engineering trade-offs

[Project home](../README.md) · [Execution trace](runtime.md) · [Operations](operations.md)

## Verification and bounded repair

~~~mermaid
flowchart TD
  A["Run original module"] --> B{"Any failed row?"}
  B -->|No| O["Keep original"]
  B -->|Yes| C{"Fault injection enabled?"}
  C -->|Yes| O
  C -->|No| D["Reverse order once and retest"]
  D --> E{"Every row passes?"}
  E -->|No| O
  E -->|Yes| R["Adopt reversed module"]
  O --> V["Collect both model votes"]
  R --> V
  V --> G{"All rows pass and score equals 100?"}
  G -->|Yes| H["Offer human review"]
  G -->|No| M["Block and record lesson"]
~~~

In checkout, a 10 dollar unit price should produce 15 dollars. Applying the coupon first produces 10 dollars. Reversing the composition yields 15. Relay adopts the reversal only when every supplied input passes. It retains the successful rows and a repair message, so you cannot reconstruct every original failure from the saved rows alone.

| Evidence | Test points | Model points | Outcome |
| --- | ---: | ---: | --- |
| 6/6 and two positive votes | 80 | 20 | Review |
| 6/6 and one positive vote | 80 | 10 | Block |
| 5/6 and two positive votes | 67 | 20 | Block |
| 0/6 and two positive votes | 0 | 20 | Block |

Test points are computed as `Math.round(80 * passed / total)`. The explicit all-pass condition keeps the gate independent of score rounding. A model error during grading stops execution. A human may reject any verified candidate.

## Review state transitions

~~~mermaid
stateDiagram-v2
    [*] --> running
    running --> review: Gate passed
    running --> blocked: Gate failed and lesson saved
    running --> error: Failure or restart
    review --> recording: Matching digest and decision
    recording --> approved: Approval persisted
    recording --> rejected: Rejection persisted
    approved --> [*]
    rejected --> [*]
    blocked --> [*]
    error --> [*]
~~~

A stale decision returns 409 and leaves state unchanged. A restart preserves pending reviews. If a decision was already stored in recording, restart completes it with a recovery tip. A review digest identifies the exact code shown, while any local client with the session token can submit a decision.

## Memory lifecycle

~~~mermaid
flowchart TD
  A["Blocked, approved or rejected"] --> B["Outcome and first two test rows"]
  B --> C{"Valid model selection?"}
  C -->|Yes| D["Allowlisted lesson"]
  C -->|No| E["Fixed fallback"]
  D --> S[("SQLite run record")]
  E --> S
  S --> F["Write temporary Markdown"]
  F --> G["Rename to CLAUDE.md"]
  S --> H["Read two recent tips for same key"]
  H --> I["Next planning request"]
~~~

SQLite owns the record. The generated Markdown contains the first mismatch when available, the repair summary and a lesson. Editing Markdown has no effect on subsequent prompts. To change durable guidance, update the tip choices in [engine.js](../engine.js) and test a fresh data directory.

## Why these choices

| Decision | Benefit | Cost and reason to revisit |
| --- | --- | --- |
| Fixed two-step plans | Easy to inspect and exhaust both orders | A third dependent step calls for an explicit dependency graph and a larger repair budget. |
| Restricted arithmetic compiler | Reconstructs code from known tokens | General code requires isolated execution and resource controls beyond worker threads. |
| One shared endpoint | Small local footprint | Reviewers can repeat one another’s mistakes. Measure false approvals before adding a second model. |
| Every test plus both votes | A persuasive model cannot bypass failures | Correct code may be blocked. Track false rejections separately from execution failures. |
| One active job and SQLite | Predictable local writes and restart recovery | Shared service use needs a durable queue, transactional claims and reviewer authentication. |
| Generated Markdown | Human-readable audit summary | Regeneration scans history. Large installations need retention and incremental export. |
