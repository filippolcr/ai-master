---
title: "009 · Reasoning, extended thinking and breaking problems down"
description: What "thinking" models actually do, how to control thinking on current Claude models with adaptive thinking and effort, when it pays off, and how to break a problem into steps when one call isn't enough.
sidebar:
  order: 9
  label: "009 · Reasoning and thinking"
---

**Module:** 2. Prompting & context · **Time:** about 45 minutes · **You'll need:** Node.js 20+, Ollama with `gemma4:e4b` from lesson 002 for the no-account path, optionally an Anthropic Console account for the Claude path (a few cents on Haiku 5.5).

## Why this matters for your job

Some of your questions are lookups ("what's the flag for X?") and some are problems ("why does this retry loop sometimes take 40 seconds?"). Models answer both kinds by generating tokens, and for problems the quality of the answer depends heavily on whether the model gets to reason before it commits. Current models do this through **thinking**: hidden reasoning tokens before the visible answer. Thinking makes hard answers better, but it costs money and seconds, and on easy questions it buys nothing. Knowing how to turn it up, turn it down and split a big problem into steps is what separates "the AI gave me a confident wrong answer" from "the AI caught the edge case I missed".

## Explanation

### 1. Why reasoning before answering helps

Lesson 001's mental model: a model writes one token at a time, and each token can only use the computation that went into it plus what is already written. If the first token of the answer is "43", the model had to get there in one step. If it first writes "6 attempts × 2 s = 12 s, waits 1+2+4+8+16 = 31 s", the final number is built from intermediate results it can read back.

That's the whole idea behind **chain-of-thought (CoT)**. Two 2022 papers made it famous: Wei et al. showed that worked examples with reasoning steps improved results on maths and logic, and Kojima et al. showed that just adding "Let's think step by step" helped. Writing intermediate steps gives the model more computation per answer and a scratchpad to check against.

### 2. From prompt trick to built-in thinking

Today's frontier models are trained to reason before answering, and the reasoning goes in a separate channel:

- On the **Claude API**, thinking arrives as `thinking` content blocks before the `text` block. You pay for thinking tokens as **output** tokens.
- In **Ollama**, thinking-capable models return `message.thinking` next to `message.content` when you send `think: true`.
- In **chat apps and Claude Code**, you see a collapsed "thinking" section (in Claude Code, `Ctrl+O` shows it).

So you rarely need "think step by step" with a current model. You need to know how much thinking to ask for, and how to read and pay for it.

### 3. How thinking works on current Claude models

The API changed a lot in 2025 and 2026, so older tutorials are wrong here. On current models (Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 5.5):

- **Thinking is adaptive.** The model decides per request whether to think and how much. A simple factual question may get no thinking block at all. You enable it with `thinking: { type: "adaptive" }` or by leaving `thinking` out, which runs adaptive on all four.
- **There is no thinking budget anymore.** The old `thinking: { type: "enabled", budget_tokens: N }` returns a 400 error on all current models. Delete it when you see it in old code.
- **Effort is the control.** `output_config: { effort: "low" | "medium" | "high" | "xhigh" | "max" }` steers how readily and how deeply the model thinks, and also how verbose it is with tool calls. It's guidance, not a token cap; `max_tokens` is still the hard cap on thinking plus answer together.
- **You can't always turn thinking off.** On Opus 5.5 and Fable 5.2, `{ type: "disabled" }` is a 400: lower the effort instead. On Sonnet 5.5, `disabled` is also a 400, and `{ type: "between_tools" }` is the way to turn it off. On Haiku 5.5, `disabled` works at effort `high` or below.
- **You don't see the raw reasoning.** By default (`display: "omitted"`) thinking blocks arrive with empty text. `display: "summarized"` returns a readable summary. You're billed the same either way.
- **Thinking interleaves with tools.** In an agent loop, the model thinks between tool calls to evaluate each result. Pass thinking blocks back unchanged in the history, or it loses that reasoning.

Default effort and starting points from Anthropic's effort guide (December 2026):

| Model | API default effort | Where to start |
| --- | --- | --- |
| Fable 5.2 | `high` | `high`; `xhigh` for the hardest long coding and agent work |
| Opus 5.5 | `medium` | `medium`, then test on your tasks |
| Sonnet 5.5 | `high` | `medium` for well-specified agentic coding, `medium` or `low` for chat |
| Haiku 5.5 | `medium` | `low` for chat and simple high-volume calls, `high` for knowledge work |

To see what thinking cost you, read `usage.output_tokens_details.thinking_tokens`. It's part of `output_tokens`, which is why your bill can exceed the visible answer by a lot.

### 4. Thinking in the tools you use every day

In **Claude Code**, effort is set per session: `/effort` opens a slider, `/effort high` sets it directly, `/effort status` shows the current level, and `claude --effort high` sets it at start. The default for Fable 5.2, Opus 5.5, Sonnet 5.5 and Haiku 5.5 is `medium`. Writing `ultrathink` anywhere in a prompt asks for deeper reasoning on that turn only (and in recent versions raises that turn to `xhigh`). Phrases like "think hard" are just words, not keywords.

In **chat apps**, the effort or "extended thinking" setting works the same way: leave it at the default for quick questions, raise it for debugging, design trade-offs and anything with numbers.

### 5. When thinking pays off, and when it doesn't

Raise effort when the task has **steps that depend on each other**:

- Debugging from symptoms, especially concurrency, retries, caching and time zones.
- Estimates and arithmetic: capacity, cost, rate limits, pagination.
- Reviewing a non-trivial change for correctness, not style.
- Planning a migration or refactor with ordering constraints.

Keep effort low when the task is **pattern, not reasoning**: renaming, formatting, translating, summarising, boilerplate, "what's the command for…". Extra thinking there adds latency and cost and sometimes makes the answer worse, because the model second-guesses a simple request. Anthropic's advice: if the model thinks more than you want, **lower effort first** before you write prompt rules about it.

### 6. Prompting for better reasoning

From Anthropic's prompting guide, adapted to daily use:

- **Prefer general instructions over prescriptive steps.** "Think thoroughly about failure modes before answering" often beats a hand-written 8-step procedure. The model's reasoning frequently exceeds what you'd prescribe.
- **Give it a way to check.** "Before you finish, verify the answer against the test cases below" catches errors, especially in code and maths. (The guide notes that some newer models verify well on their own and over-verify if told to, so measure.)
- **Examples shape thinking too.** A few-shot example that shows a problem, the method and the answer (lesson 008) guides how the model reasons about similar problems.
- **When thinking is off or unavailable** (small local models, some APIs), fall back to classic CoT: ask it to reason first and put the final answer in `<answer>` tags so your code can extract it.
- **Ask for a final, parseable line.** Whatever happens in the reasoning, end with something like `ANSWER: 43` so you can check it.

### 7. Breaking problems down: when one call isn't enough

Adaptive thinking handles most multistep reasoning inside one call. Split the work into several calls (**prompt chaining**) when you need to:

- **Inspect or test intermediate results.** A plan you approve before code is written. A list of hypotheses you check before choosing a fix.
- **Use different settings per step.** Cheap, low-effort extraction first, expensive high-effort reasoning only on what survived.
- **Fit the context.** Summarise each of 30 log files separately, then reason over the summaries (lesson 007).
- **Self-correct.** The most common chain: **draft → critique against criteria → refine**, each a separate call you can log.

This is also how you should work with a coding agent on big tasks: ask for a plan first, review it, then let it execute step by step. One huge prompt ("migrate the whole service to the new ORM") leaves you nothing to check until it's too late.

## Tutorial

You'll measure what thinking does to accuracy, tokens and time on a set of small problems with known answers, run an effort sweep on Claude, and build a draft → critique → refine chain.

### Part A: thinking on vs off with a local model (no account)

Use the project folder from earlier lessons (or `mkdir reasoning && cd reasoning && npm init -y && npm pkg set type=module`). Make sure Ollama is running and `gemma4:e4b` is pulled. Gemma 4 supports a thinking mode and Ollama exposes it through the `think` request field.

Create `problems.mjs`. Each problem has one numeric answer, and some are built to tempt a quick wrong answer:

```js
// Small reasoning problems from everyday dev work, each with a known numeric answer.
export const problems = [
  {
    id: "backoff",
    question:
      "A client retries a failed request with exponential backoff: wait 1 s before the first retry, doubling each time, at most 5 retries. Every attempt times out after 2 s. In the worst case, how many seconds pass from the start of the first attempt to the final failure?",
    answer: 43, // 6 attempts × 2 s + (1+2+4+8+16) s of waiting
  },
  {
    id: "pagination",
    question:
      "An API returns 30 items per page, pages are numbered from 1, items are numbered from 1. On which page is item number 500?",
    answer: 17, // items 481-510
  },
  {
    id: "rate-limit",
    question:
      "You have 3 API keys, each limited to 50 requests per minute. You must make 20,000 requests. What is the minimum whole number of minutes this takes?",
    answer: 134, // 20000 / 150 = 133.3, rounded up
  },
  {
    id: "image-size",
    question:
      "A Docker image's own layers plus its base image total 1.1 GB. The image's own layers are 1 GB larger than the base image. How many MB is the base image? (1 GB = 1000 MB)",
    answer: 50, // the intuitive answer is 100
  },
  {
    id: "flaky",
    question:
      "A test suite has 400 tests. 1% of them are flaky, and each flaky test fails independently 10% of the time. All other tests always pass. What is the probability, in percent rounded to the nearest whole number, that a CI run is fully green?",
    answer: 66, // 0.9^4 = 0.6561
  },
];

export const instructions =
  "Solve the problem. End your reply with a final line in exactly this form: ANSWER: <number>";

// Reads the number from the last "ANSWER:" line, or null if there isn't one.
export function extractAnswer(text) {
  const matches = [...text.matchAll(/ANSWER:\s*\$?(-?[\d,.]+)/gi)];
  if (matches.length === 0) return null;
  return Number(matches.at(-1)[1].replace(/,/g, "").replace(/\.$/, ""));
}
```

Create `think-local.mjs`:

```js
// Runs every problem with thinking off and on, and compares accuracy, tokens and time.
import { problems, instructions, extractAnswer } from "./problems.mjs";

async function ask(question, think) {
  const started = Date.now();
  const res = await fetch("http://localhost:11434/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "gemma4:e4b",
      messages: [{ role: "user", content: `${question}\n\n${instructions}` }],
      think, // true: separate reasoning in message.thinking; false: answer directly
      stream: false,
    }),
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return {
    content: data.message.content,
    thinking: data.message.thinking ?? "",
    tokens: data.eval_count, // all generated tokens, thinking included
    seconds: (Date.now() - started) / 1000,
  };
}

for (const think of [false, true]) {
  let correct = 0, tokens = 0, seconds = 0;
  console.log(`\n=== think: ${think}`);
  for (const p of problems) {
    const r = await ask(p.question, think);
    const got = extractAnswer(r.content);
    const ok = got === p.answer;
    correct += ok; tokens += r.tokens; seconds += r.seconds;
    console.log(
      `${p.id.padEnd(11)} ${ok ? "✓" : "✗"} got ${String(got).padEnd(6)} want ${String(p.answer).padEnd(4)} ` +
        `${String(r.tokens).padStart(5)} tokens  ${r.seconds.toFixed(1)} s  thinking: ${r.thinking.length} chars`,
    );
  }
  console.log(`score ${correct}/${problems.length}, ${tokens} tokens, ${seconds.toFixed(0)} s`);
}
```

Run `node think-local.mjs`. Small models are noisy, so run it twice. What to look for:

- With `think: true`, `thinking` has content and token counts jump, often 5x to 20x. Time grows with them.
- Accuracy usually improves on the trap problems (`image-size`, `flaky`, `backoff`), not on the easy one (`pagination`).
- If `thinking: 0 chars` with `think: true`, update Ollama (`ollama -v`) and re-pull the model; thinking support depends on both.

Then print one `r.thinking` for a problem the model got wrong without thinking and right with it. Reading where the reasoning changed course is the fastest way to build intuition for when thinking matters.

### Part B: an effort sweep on Claude

Authenticate as in lesson 001 (`ant auth login`, or set `ANTHROPIC_API_KEY`) and install the SDK if needed: `npm install @anthropic-ai/sdk`. This runs 15 small requests on Haiku 5.5 and costs well under $0.05.

Create `effort-sweep.mjs`:

```js
// Same problems at three effort levels: accuracy, thinking tokens, total output and latency.
import Anthropic from "@anthropic-ai/sdk";
import { problems, instructions, extractAnswer } from "./problems.mjs";

const client = new Anthropic();
const model = "claude-haiku-5-5";
const price = { input: 0.1, output: 0.5 }; // USD per MTok, prompts under 100K tokens (Dec 2026)

for (const effort of ["low", "medium", "high"]) {
  let correct = 0, thinkingTokens = 0, outputTokens = 0, cost = 0, seconds = 0;
  console.log(`\n=== effort: ${effort}`);
  for (const p of problems) {
    const started = Date.now();
    const res = await client.messages.create({
      model,
      max_tokens: 16000,
      thinking: { type: "adaptive", display: "summarized" }, // summary instead of empty thinking text
      output_config: { effort },
      messages: [{ role: "user", content: `${p.question}\n\n${instructions}` }],
    });
    const elapsed = (Date.now() - started) / 1000;
    if (res.stop_reason !== "end_turn") console.log(`  (stop_reason: ${res.stop_reason})`);

    const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const summary = res.content.filter((b) => b.type === "thinking").map((b) => b.thinking).join(" ");
    const got = extractAnswer(text);
    const thought = res.usage.output_tokens_details?.thinking_tokens ?? 0;

    correct += got === p.answer;
    thinkingTokens += thought;
    outputTokens += res.usage.output_tokens;
    cost += (res.usage.input_tokens * price.input + res.usage.output_tokens * price.output) / 1e6;
    seconds += elapsed;
    console.log(
      `${p.id.padEnd(11)} ${got === p.answer ? "✓" : "✗"} got ${String(got).padEnd(6)} ` +
        `thinking ${String(thought).padStart(5)} / output ${String(res.usage.output_tokens).padStart(5)} tokens  ${elapsed.toFixed(1)} s` +
        (summary ? `\n             summary: ${summary.slice(0, 120).replace(/\s+/g, " ")}…` : ""),
    );
  }
  console.log(`score ${correct}/${problems.length}, thinking ${thinkingTokens}, output ${outputTokens}, $${cost.toFixed(5)}, ${seconds.toFixed(0)} s`);
}
```

Run `node effort-sweep.mjs`. Read the output:

- At `low`, some problems get **no thinking at all** (thinking 0). That's adaptive thinking deciding the question is easy enough.
- `thinking` is part of `output`; the difference is the visible answer. Most of the extra cost at higher effort is thinking.
- Current models often get all five right even at `low`. That's the point of the sweep: on your real tasks, the cheapest effort that holds quality is the one to use. If every level scores 5/5, your test set is too easy to decide anything; add a harder problem from your own work.

Optional: change `model` to `claude-sonnet-5-5` (default effort `high`) and compare. Don't add `budget_tokens` or `temperature`: both are rejected on current models.

### Part C: draft → critique → refine

This chain reviews a small function with a real bug. It works with Ollama by default and with Claude via `--claude`. Create `chain.mjs`:

```js
// A three-step self-correction chain. Each step is a separate call you can log and inspect.
const useClaude = process.argv.includes("--claude");
// Load the SDK only for the Claude path, so the local path needs no install.
const client = useClaude ? new (await import("@anthropic-ai/sdk")).default() : null;

async function ask(prompt, effort = "medium") {
  if (useClaude) {
    const res = await client.messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 16000,
      output_config: { effort },
      messages: [{ role: "user", content: prompt }],
    });
    return res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  }
  const res = await fetch("http://localhost:11434/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "gemma4:e4b",
      messages: [{ role: "user", content: prompt }],
      think: effort !== "low",
      stream: false,
    }),
  });
  return (await res.json()).message.content;
}

const code = `
// Returns the items for a 1-indexed page.
export function getPage<T>(items: T[], page: number, pageSize = 30): T[] {
  const start = page * pageSize;
  return items.slice(start, start + pageSize - 1);
}
`;

// Step 1: draft review.
const draft = await ask(
  `Review this TypeScript function for correctness bugs. List each finding with the line it concerns.\n\n${code}`,
);
console.log("=== DRAFT\n" + draft);

// Step 2: critique the draft against explicit criteria, with more effort.
const critique = await ask(
  `Here is a function and a review of it.\n\n<code>${code}</code>\n\n<review>${draft}</review>\n\n` +
    `Check the review against these criteria:\n` +
    `1. Is every finding real? Test it by tracing getPage(items, 1) and getPage(items, 2) on a 100-item array.\n` +
    `2. Did it miss any bug?\n3. Is anything stated without evidence?\n` +
    `List the problems with the review. Don't rewrite it yet.`,
  "high",
);
console.log("\n=== CRITIQUE\n" + critique);

// Step 3: refine using the critique.
const final = await ask(
  `<code>${code}</code>\n<review>${draft}</review>\n<critique>${critique}</critique>\n\n` +
    `Write the final review: only confirmed bugs, each with the line, a one-sentence explanation and the fixed code.`,
);
console.log("\n=== FINAL\n" + final);
```

Run `node chain.mjs` (local) or `node chain.mjs --claude`. The function has **two** bugs: `page * pageSize` skips the first page for 1-indexed pages (should be `(page - 1) * pageSize`), and `- 1` makes every page one item short because `slice`'s end is exclusive. Check:

- Did the draft find both? Small models often find one.
- Did the critique, which traces concrete inputs, catch what the draft missed or reject a false finding?
- Is the final review better than the draft? If the draft was already perfect, the chain cost you two extra calls for nothing: that's the trade-off to judge.

## Examples from daily work

| Situation | What to do with thinking |
| --- | --- |
| "Why does this job sometimes run twice after a deploy?" | Raise effort (or `ultrathink` in Claude Code). Give the logs, the scheduler config and the deploy steps, and ask for ranked hypotheses with how to confirm each, not a fix |
| Renaming a field across 40 files, or converting callbacks to `async/await` | Low effort. It's pattern work; thinking adds minutes and no quality |
| Sizing a migration: rows, batch size, rate limits, expected duration | High effort, and ask for the arithmetic to be shown and a final `ANSWER:` line, then check the numbers yourself |
| A production classifier that labels 50,000 support tickets a day | Run an effort sweep on a labelled sample. Often `low` matches `high`, and the difference in thinking tokens is your monthly saving |
| A big refactor with an agent | Chain it: ask for a plan, review and edit the plan, then execute one step per session or per commit, with tests between steps |

## Practice

1. Add two problems from your own work to `problems.mjs` (a capacity estimate, a date/time-zone question, an off-by-one), with answers you have verified. Re-run Part A or B. Did thinking change the result on *your* problems?
2. Pick a prompt you run often (in Claude Code, a chat app or a script). Try it at the lowest and highest effort you have access to. Note quality, time and, where you can see it, tokens. Decide on a default for that kind of task and write it down for your prompt library (lesson 010).
3. Take a task you'd normally give an agent in one go and write it as a three-step chain (plan → execute → review). Run both versions and compare what you had to fix afterwards.

## Key takeaways

- Reasoning before answering gives the model more computation and a scratchpad, which is why chain-of-thought and built-in thinking improve answers to multistep problems.
- On current Claude models thinking is adaptive and controlled with `output_config.effort`. `budget_tokens` is gone, and on Opus 5.5 and Fable 5.2 thinking can't be turned off: lower effort instead.
- Thinking is billed as output tokens and is hidden by default. Use `display: "summarized"` to read a summary and `usage.output_tokens_details.thinking_tokens` to see what it cost.
- Raise effort for debugging, estimates, correctness reviews and planning. Keep it low for pattern work, where thinking adds cost and latency without quality.
- Prefer a general "think thoroughly" plus a way to verify over a prescriptive step list, and always ask for a final parseable answer.
- Split work into a chain when you need to inspect intermediate results, use different settings per step or self-correct: draft → critique → refine, or plan → execute → review.

## Go deeper

- [Claude docs: adaptive thinking and steering thinking](https://platform.claude.com/docs/en/build-with-claude/adaptive-thinking)
- [Claude docs: effort](https://platform.claude.com/docs/en/build-with-claude/effort) (defaults and starting points per model)
- [Claude docs: prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices) (sections "Leverage thinking and interleaved thinking capabilities" and "Chain complex prompts")
- [Ollama docs: thinking](https://docs.ollama.com/capabilities/thinking)

**Next:** 010 · Build your personal prompt library.
