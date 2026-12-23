export const model = process.env.MODEL || "relay";
const base = process.env.BASE_URL || "http://127.0.0.1:8081/v1";
export async function infer(role, prompt, choices, signal) {
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["answer"],
    properties: {
      answer: choices ? { type: "string", enum: choices } : { type: "string" },
    },
  };
  const headers = { "Content-Type": "application/json" };
  if (process.env.API_KEY)
    headers.Authorization = "Bearer " + process.env.API_KEY;
  const body = JSON.stringify({
    model,
    temperature: 0,
    max_tokens: 100,
    messages: [
      {
        role: "system",
        content:
          "You are the " +
          role +
          '. Respond only in JSON with a single string field "answer".',
      },
      {
        role: "user",
        content:
          prompt + (choices ? " Choose one of " + JSON.stringify(choices) : ""),
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: "reply", strict: true, schema },
    },
  });
  for (let n = 0; n < 2; n++) {
    const response = await fetch(base + "/chat/completions", {
      method: "POST",
      headers,
      body,
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
    });
    if (!response.ok) {
      await response.body.cancel();
      if (!n && [429, 502, 503, 504].includes(response.status)) {
        await new Promise((done) => setTimeout(done, 500));
        continue;
      }
      throw Error("Model HTTP " + response.status);
    }
    let raw = "";
    for await (const bytes of response.body) {
      raw += Buffer.from(bytes).toString();
      if (raw.length > 65536) throw Error("Response too large");
    }
    const data = JSON.parse(raw);
    const answer = JSON.parse(data.choices[0].message.content).answer;
    if (
      typeof answer !== "string" ||
      answer.length > 240 ||
      (choices && !choices.includes(answer))
    )
      throw Error("Invalid model decision");
    return { answer, tokens: data.usage?.total_tokens || 0 };
  }
}
