---
title: "008 · Few-shot examples and output formats"
description: How a few well-chosen examples teach a model the style and edge-case decisions that instructions can't express, how to pick the right output format for whoever consumes the answer, and how to get that format reliably on current models.
sidebar:
  order: 8
  label: "008 · Examples and formats"
---

**Module:** 2. Prompting & context · **Time:** about 40 minutes · **You'll need:** Node.js 20+, Ollama with `gemma4:e4b` from lesson 002 for the no-account path, optionally an Anthropic Console account for the Claude path (a few cents).

## Why this matters for your job

A lot of your AI use ends in something with a fixed shape: a changelog entry, a ticket title, a JSON payload your code reads, a review comment in your team's style. You can write paragraphs of rules about that shape and still get output that is *almost* right: one extra sentence, a ticket id where it shouldn't be, JSON wrapped in a Markdown code fence that breaks `JSON.parse`. Two habits fix most of this: show the model a few examples of exactly what you want, and choose (and, where code reads it, enforce) the output format on purpose.

## Explanation

### 1. Examples show what instructions can't say

A prompt with no examples is **zero-shot**, one example is **one-shot**, several are **few-shot** (Anthropic's docs also call it **multishot**). The term comes from the GPT-3 paper, which showed that a large model could pick up a task from a handful of examples in the prompt, with no retraining.

Current models follow instructions well, so you don't need examples for "summarise this". You need them when the target is hard to describe:

- **Style and tone.** "Customer-facing, short, benefit first" means different things to different people. Two real entries from your changelog settle it.
- **Granularity.** How much detail goes in a summary, how many findings in a review, how long a commit subject is.
- **Edge decisions.** Is a dependency bump a "fix" or "internal"? Is a performance gain "changed" or "fixed"? One example per tricky case beats a paragraph of policy.

Anthropic's prompting guide puts it plainly: examples are "one of the most reliable ways to steer Claude's output format, tone, and structure."

### 2. What makes a good example set

The Claude prompting guide asks for examples that are:

- **Relevant:** they mirror your real inputs. Toy examples teach toy behaviour.
- **Diverse:** they cover edge cases and vary enough that the model doesn't pick up patterns you didn't intend.
- **Structured:** each one wrapped in `<example>` tags, all of them inside `<examples>`, so the model can tell them apart from your instructions and from the real input.

It suggests **3 to 5 examples** for best results. Some practical rules on top of that:

- **Models copy surface features.** If all your examples are two sentences long, start with "This change", or use the scope `api`, expect the output to do the same. Vary length, wording and subject on purpose.
- **Include the boring and the empty case.** If the right answer is sometimes "nothing to report" or an empty string, show one example of it, or the model will invent something to say.
- **Balance the labels.** For classification, three examples of `fixed` and one of `added` tilts the model towards `fixed`.
- **Keep examples and rules consistent.** When they disagree, the examples usually win. A rule that says "under 80 characters" next to an example of 110 characters teaches 110.
- **Let the model help.** The guide suggests asking Claude to critique your examples for relevance and diversity, or to generate more from your first few. Review what it generates; it's your spec.

### 3. Where examples live

- **In the prompt, in tags.** The default for one-off chat use and for API calls.
- **In the system prompt** (or a reusable prompt file), when the same examples apply to every call. On the API this part rarely changes, which makes it a good candidate for prompt caching (lesson 023).
- **As earlier conversation turns.** On the API you can send example user/assistant pairs as previous messages. That's still allowed on current Claude models; what's gone is *prefill*, a partial assistant message as the **last** turn (see section 5).
- **In your codebase, for coding agents.** "Add an endpoint following the pattern in `src/routes/projects.ts`" is a one-shot prompt with the best example you have: real code that already passed review. A short snippet of the preferred pattern in `CLAUDE.md` or your rules file works the same way for every session (lesson 012).

### 4. Choose the format for whoever reads the output

Before you ask for a format, ask who or what consumes the answer.

| Consumer | Good format | Ask for it like this |
| --- | --- | --- |
| You, reading in a chat | Short prose, Markdown only where it helps | "Answer in two or three short paragraphs." |
| A PR comment or a ticket | Markdown table or checklist in your team's layout | "A table with File, Line, Problem, Fix. No intro sentence." |
| Your code | JSON that matches a schema | Structured output (below), then validate |
| A tool that applies changes | A unified diff, or the full file | "Return only a unified diff against the file in `<code>`." |
| Your code, extracting several free-text parts | XML-style tags | "Put the commit subject in `<subject>` and the body in `<body>`." |

Tags are an underrated format: they're easy to pull out with a regex, they don't break when the content contains quotes or newlines, and models use them reliably.

### 5. Getting the format reliably

From the Claude prompting guide, the techniques that work best:

1. **Say what to do, not what not to do.** Instead of "Do not use Markdown", write "Your response should be composed of smoothly flowing prose paragraphs."
2. **Use format indicators.** "Write the summary in `<summary>` tags."
3. **Match your prompt's style to the output.** A prompt full of Markdown headings and bullets invites Markdown back. Removing Markdown from the prompt reduces Markdown in the output.
4. **Show it.** An example of the exact output (section 2) is the strongest format instruction there is.

Two things changed on recent models:

- **Prefill is gone.** Starting the assistant's reply for it (for example with `{`) used to force JSON. On Claude 4.6 and later models, a prefilled last assistant turn returns a 400 error. Ask for the format in the prompt, or use structured output.
- **Structured outputs are stable.** On the Claude API you send a JSON Schema in `output_config.format` with `type: "json_schema"`, and the response text is guaranteed to parse and match the schema. The TypeScript SDK also has a `zodOutputFormat()` helper with `client.messages.parse()`; lesson 020 covers this in depth. Ollama has the same idea: pass a JSON Schema as `format` in `/api/chat`.

A schema guarantees **shape**, not **correctness**. The `type` field will be one of your enum values; it won't necessarily be the *right* one. Examples teach the right decision, the schema guarantees a parseable answer, and your code still validates the content. Also check `stop_reason`: the docs say to parse only when it's `end_turn`, because a refusal or hitting `max_tokens` can end a response that doesn't match the schema.

## Tutorial

You'll turn raw commit messages into customer-facing changelog entries three ways (rules only, rules plus examples, rules plus examples plus a schema) and score each output with simple checks.

### Part A: rules vs examples vs schema

Use the project folder from earlier lessons (or `mkdir examples-formats && cd examples-formats && npm init -y && npm pkg set type=module`). For the no-account path, make sure Ollama is running with `gemma4:e4b`. For the Claude path, authenticate as in lesson 001 (`ant auth login`, or set `ANTHROPIC_API_KEY`) and run `npm install @anthropic-ai/sdk`.

Create `fewshot.mjs`:

```js
// Changelog entries from commit messages: rules only vs rules + examples vs + schema.
// Usage: node fewshot.mjs           (local Ollama, no account)
//        node fewshot.mjs --claude  (Claude API)

const rules = `You turn one git commit message into one changelog entry for our customers.
Return a JSON object with exactly two keys:
- "type": one of "added", "changed", "fixed", "internal".
- "summary": one sentence a customer understands, under 80 characters, no ticket ids,
  no file, function or endpoint names, no trailing period. Use "" when type is "internal".
"internal" means customers can't notice the change: refactors, CI, tests, and
dependency bumps with no visible effect.`;

// Diverse on purpose: four types, different scopes, lengths and wordings,
// and one "empty" case.
const examples = [
  {
    commit: "feat(billing): BILL-212 add VAT number field to invoice PDF header",
    entry: { type: "added", summary: "Invoices now show your company's VAT number" },
  },
  {
    commit: "fix: off-by-one in paginate() dropped last item on export (SUP-88)",
    entry: { type: "fixed", summary: "CSV exports no longer miss the last row" },
  },
  {
    commit: "chore(ci): cache node_modules between workflow runs",
    entry: { type: "internal", summary: "" },
  },
  {
    commit: "perf(search): switch to trigram index, p95 900ms -> 120ms",
    entry: { type: "changed", summary: "Search results load several times faster" },
  },
];

// The real inputs, with the type a careful human would pick.
const tests = [
  ["feat(auth): AUTH-41 support passkeys on login page (webauthn.ts)", "added"],
  ["fix(notifications): emails sent twice when user had two devices registered, NOTIF-310", "fixed"],
  ["refactor: extract RetryPolicy class from deliver.ts", "internal"],
  ["build(deps): bump typescript from 5.8 to 5.9", "internal"],
  ["feat(reports)!: monthly report now defaults to calendar month instead of last 30 days", "changed"],
  ["fix(api): return 404 instead of 500 for unknown project id in GET /projects/:id", "fixed"],
];

const schema = {
  type: "object",
  properties: {
    type: { type: "string", enum: ["added", "changed", "fixed", "internal"] },
    summary: { type: "string" },
  },
  required: ["type", "summary"],
  additionalProperties: false,
};

function buildPrompt(commit, withExamples) {
  const exampleBlock = examples
    .map((e) => `<example>\n<commit>${e.commit}</commit>\n<entry>${JSON.stringify(e.entry)}</entry>\n</example>`)
    .join("\n");
  return [
    `<instructions>\n${rules}\n</instructions>`,
    withExamples && `<examples>\n${exampleBlock}\n</examples>`,
    `<commit>${commit}</commit>`,
    "Reply with the JSON object only.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

async function askOllama(prompt, useSchema) {
  const res = await fetch("http://localhost:11434/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "gemma4:e4b",
      messages: [{ role: "user", content: prompt }],
      stream: false,
      ...(useSchema && { format: schema }),
    }),
  });
  return (await res.json()).message.content;
}

let client;
async function askClaude(prompt, useSchema) {
  if (!client) {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    client = new Anthropic();
  }
  const res = await client.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 1024,
    messages: [{ role: "user", content: prompt }],
    output_config: {
      effort: "low",
      ...(useSchema && { format: { type: "json_schema", schema } }),
    },
  });
  if (res.stop_reason !== "end_turn") console.warn(`stop_reason: ${res.stop_reason}`);
  return res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
}

// Crude checks for what the rules ask. Read the summaries too.
function score(text, expectedType) {
  let entry = null;
  let raw = true;
  try {
    entry = JSON.parse(text);
  } catch {
    raw = false; // e.g. wrapped in a ```json fence: JSON.parse in your app would throw
    try { entry = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? ""); } catch {}
  }
  const s = typeof entry?.summary === "string" ? entry.summary : "";
  const leaks = /[A-Z]+-\d+|\w+\.(ts|js|tsx)\b|\w+\(\)|GET \/|\/\w+\//.test(s);
  const styleOk =
    s.length <= 80 && !leaks && !s.endsWith(".") && (entry?.type === "internal" ? s === "" : s !== "");
  return {
    entry,
    checks: {
      "raw JSON": raw,
      "exact keys": !!entry && Object.keys(entry).sort().join() === "summary,type",
      "right type": entry?.type === expectedType,
      "summary style": !!entry && styleOk,
    },
  };
}

const ask = process.argv.includes("--claude") ? askClaude : askOllama;
const variants = {
  "rules only": { withExamples: false, useSchema: false },
  "rules + examples": { withExamples: true, useSchema: false },
  "rules + examples + schema": { withExamples: true, useSchema: true },
};

for (const [name, { withExamples, useSchema }] of Object.entries(variants)) {
  console.log(`\n===== ${name} =====`);
  let passed = 0;
  let total = 0;
  for (const [commit, expected] of tests) {
    const text = await ask(buildPrompt(commit, withExamples), useSchema);
    const { entry, checks } = score(text, expected);
    const marks = Object.entries(checks).map(([label, ok]) => `${ok ? "✓" : "✗"} ${label}`).join("  ");
    console.log(`\n${commit}\n  → ${entry ? `${entry.type}: "${entry.summary}"` : text.slice(0, 120)}\n  ${marks}`);
    passed += Object.values(checks).filter(Boolean).length;
    total += Object.keys(checks).length;
  }
  console.log(`\n${name}: ${passed}/${total} checks passed`);
}
```

Run `node fewshot.mjs` (or `node fewshot.mjs --claude`). It makes 18 calls; on Claude that's a few cents at most.

What to look for. Results vary between runs and models (lesson 001), so read the actual summaries, not only the score:

- **rules only:** the rules are all there, yet the output usually drifts somewhere. Common misses, especially on a small local model: JSON wrapped in a code fence (fails "raw JSON"), a ticket id or `webauthn.ts` leaking into the summary, a developer-facing summary ("Extracted RetryPolicy class") for a refactor that should be `internal`, or a trailing period.
- **rules + examples:** summaries start to sound like the examples: short, customer benefit first ("You can now sign in with a passkey"). Dependency bumps and refactors more often land in `internal` with an empty summary, because one example showed that case. The style check improves most.
- **rules + examples + schema:** "raw JSON" and "exact keys" can't fail anymore. "right type" and "summary style" can, because a schema guarantees shape, not judgment. Whatever still fails here is what you'd fix with a better example or a validation step in code.

Look at the breaking change (`feat(reports)!: …`). The test expects `changed`, because existing behaviour changed for customers; a model might reasonably pick `added`. None of the examples covers a breaking change, so the model has nothing to copy. That's practice task 1.

Then break the examples on purpose to see the copying effect: change all four example summaries to start with "We" and re-run the examples variant. Count how many outputs now start with "We".

### Part B: format in your daily tools

No code. Do this in the chat app or coding agent you use most.

1. Paste a real diff and ask for a review "as a Markdown table with File, Line, Problem, Fix, at most five rows, no intro". Then ask for the same review "as a short message to the author, in prose, no lists". Same content, two consumers.
2. Ask for a commit message for that diff. Then ask again, but first paste three real commit messages from your repo's `git log` inside `<examples>` tags. Compare which one you would actually commit.
3. In your coding agent, ask for a new test "following the pattern in" a specific existing test file. Check whether it copied the setup, naming and assertion style. If it copied something you didn't want (an outdated helper), that's the copying effect working against you: pick a better example file.

## Examples from daily work

| Situation | Without examples or format | With them |
| --- | --- | --- |
| Release notes from merged PRs | Developer jargon, ticket ids, uneven length | 3 to 4 past entries in `<examples>`, one of them an "internal, skip" case; schema with an enum for the section |
| Ticket triage by a script | Free-text labels like "bug-ish", "UI problem" that don't match your board | Enum schema of real labels plus one example per label, balanced; log low-confidence cases for a human |
| PR review comments posted by CI | A wall of Markdown with an intro and a conclusion | "A table with File, Line, Problem, Fix. No intro." plus one example row in your team's tone |
| An agent writing new API endpoints | Works, but ignores your error-handling and validation conventions | "Follow `src/routes/projects.ts`" and a short reference snippet in `CLAUDE.md` |
| Extracting fields from support emails | JSON that sometimes arrives in a code fence and breaks `JSON.parse` | Structured output with a schema, `stop_reason` check, then validate values in code |

## Practice

1. Add a fifth example to `fewshot.mjs` that covers a breaking change (a commit with `!`) and decide what its type should be. Re-run and check whether the `feat(reports)!` test now comes out the way you want. Then check that you didn't tip the balance: did any `added` commits turn into `changed`?
2. Pick one repetitive output you produce at work (release notes, standup update, ticket titles, commit messages). Collect 3 to 5 real examples you consider good, check them for variety (length, wording, edge cases), and save them with the prompt in your notes. You'll put them in your prompt library in lesson 010.
3. Take a script or integration where you parse model output with a regex or `JSON.parse`. Write down which consumer reads it and whether a schema, tags or a different format would make it more robust. If it's JSON, try the structured output version.

## Key takeaways

- Use examples when the target is hard to describe: style, tone, granularity and edge decisions. They are among the most reliable ways to steer output.
- Make examples relevant, diverse and tagged (`<example>` inside `<examples>`); 3 to 5 is the usual sweet spot. Include the empty or "skip" case.
- Models copy surface features of examples, and examples beat rules when the two disagree. Vary them on purpose and keep them consistent with your instructions.
- Choose the format for the consumer: prose for people, tables for PRs, tags for extracting parts, JSON with a schema for code.
- Prefill no longer works on current Claude models. Ask for the format, show it, or use structured output (`output_config.format`).
- A schema guarantees shape, not correctness. Check `stop_reason` and validate the values in code.

## Go deeper

- [Claude docs: prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices) (sections "Use examples effectively", "Control the format of responses" and "Migrating away from prefilled responses")
- [Claude docs: structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)
- [Ollama docs: structured outputs](https://docs.ollama.com/capabilities/structured-outputs)
- [Brown et al.: Language Models are Few-Shot Learners (the GPT-3 paper)](https://arxiv.org/abs/2005.14165)

**Next:** 009 · Reasoning, extended thinking and breaking problems down.
