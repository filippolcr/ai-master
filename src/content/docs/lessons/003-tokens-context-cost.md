---
title: "003 · Tokens, context windows and cost"
description: How text becomes billable tokens, what really fills a context window, why agent loops get expensive, and how to measure and predict the cost of any AI task before you run it.
sidebar:
  order: 3
  label: "003 · Tokens, context and cost"
---

**Module:** 1. Foundations · **Time:** about 40 minutes · **You'll need:** Node.js 20+, Ollama with `gemma4:e4b` from lesson 002 for the no-account part, and optionally an Anthropic Console account for the API parts (the whole run costs well under $0.10).

## Why this matters for your job

Sooner or later someone asks "what will this AI feature cost per month?" or "why did our agent bill jump this week?", and a vague answer kills the project or the budget. Tokens are the unit behind price, speed, rate limits and the context window, so they are also the unit behind most AI design decisions: how much code to paste, whether to summarise a log first, whether a long conversation should be restarted. Lesson 001 introduced tokens. This lesson makes you able to count them, predict them and pay less for them.

> **Snapshot date:** prices and limits below were checked on Anthropic's official pages in **mid-December 2026**. Re-check the linked pages before you put numbers in a budget.

## Explanation

### 1. Tokenizers differ, so the same text has different token counts

Each model family has its own **tokenizer**: the table that splits text into tokens. Three practical consequences:

- **Counts are model-specific.** Anthropic's pricing page notes that Claude 4.7 and later models use a newer tokenizer that produces **about 30% more tokens** for the same text than earlier Claude models. Moving between model generations can change your bill even if the per-token price stays the same.
- **Never count Claude tokens with another vendor's tokenizer.** Libraries like `tiktoken` are OpenAI's tokenizer and give wrong numbers for Claude. Use the provider's own counting endpoint.
- **Content type changes the ratio.** Plain English is the cheapest per character. Code, JSON with lots of punctuation, minified files, long identifiers, UUIDs, base64 and non-English text all use more tokens per character. As a rough guide from Anthropic's docs, an average 10 kB web page is about 2,500 tokens, so about 4 bytes per token. Treat that as an order of magnitude, not a promise, and measure your own data.

### 2. What fills the context window

The context window is everything the model sees in one request **plus** what it writes back. On the Claude API that means:

| Counts toward the window | Notes |
| --- | --- |
| System prompt | Often thousands of tokens in real tools |
| Tool definitions | Names, descriptions and JSON schemas. Using any tool also adds a hidden tool-use system prompt (286 tokens on Opus 5.5, Sonnet 5.5 and Haiku 5.5) |
| Every message in the history | Including tool results, images and PDFs |
| Earlier thinking blocks | Current Claude models keep previous thinking in the history, so it counts again as input on later turns |
| The new output | Text, tool calls **and** thinking for this turn |

Current limits: all current Claude models (Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 5.5) have a **1M-token** context window, which is the default with no beta header, and up to **128K output tokens** per request.

What happens at the edge:

- If the **input alone** is bigger than the window, the API rejects the request with a 400 `invalid_request_error` ("prompt is too long").
- If input fits but the answer runs out of room, generation stops with `stop_reason: "model_context_window_exceeded"`. If it hits your own `max_tokens` first, you get `stop_reason: "max_tokens"`. In both cases the answer is cut off, so always check `stop_reason` in code.

### 3. Bigger windows don't mean you should fill them

Anthropic's docs say it plainly: as the token count grows, accuracy and recall degrade, which they call **context rot**. A 1M window lets you paste a whole service, but the model then has to find the three relevant functions among thousands. In practice:

- Put in what the task needs (the failing test, the function, the error), not the whole repo.
- Summarise or filter large inputs (logs, CSVs) before sending them.
- For long sessions, start fresh or use **compaction**, which summarises older turns so work can continue. Claude Code does this for you and has a `/compact` command; the API offers server-side compaction in beta.

Lesson 007 goes deep on choosing what goes into context. For now: a smaller, sharper context is usually both cheaper **and** better.

### 4. How a request is priced

A request's cost is the sum of a few lines, each with its own rate per million tokens (MTok):

```text
cost = input_tokens        × input price
     + cache_write_tokens  × (1.25 × input price)   # 5-minute cache
     + cache_read_tokens   × cache-hit price        # 0.025x to 0.1x of input, see below
     + output_tokens       × output price           # thinking tokens are billed here
```

Current standard prices (USD per MTok, December 2026):

| Model | Input | Output | Cache write (5 min) | Cache hit |
| --- | --- | --- | --- | --- |
| Fable 5.2 `claude-fable-5-2` | $8 | $40 | $10 | $0.20 |
| Opus 5.5 `claude-opus-5-5` | $4 | $20 | $5 | $0.20 |
| Sonnet 5.5 `claude-sonnet-5-5` | $2 | $10 | $2.50 | $0.10 |
| Haiku 5.5 `claude-haiku-5-5` (prompts up to 100K tokens) | $0.10 | $0.50 | $0.125 | $0.01 |
| Haiku 5.5 (prompts over 100K tokens) | $0.50 | $2.50 | $0.625 | $0.05 |

Details that change real bills:

- **Output is 5x input.** A request that writes a long answer or thinks a lot costs more than one that reads a big file.
- **Thinking is output.** On Opus 5.5 thinking is always on; the `effort` setting (default `medium` on Opus 5.5 and Haiku 5.5) is how you control how many thinking tokens you pay for.
- **Long context is not a surcharge on most models.** A 900K-token request on Opus or Sonnet is billed at the same per-token rate as a 9K one. Haiku 5.5 is the exception: if the prompt is over 100K tokens, the whole request is billed at the higher rate, cache hits included.
- **Batch API is half price** for input and output, for work that can wait (most batches finish within an hour; the limit is 24 hours).
- **Discounts stack.** Caching and batch combine. Data residency (`inference_geo: "us"`) multiplies everything by 1.1.

### 5. Why agent loops get expensive, and the main fix

The API is stateless, so every turn of a chat or an agent loop re-sends the whole history. A coding agent that reads files and runs tests adds tool results each turn, so turn 20 pays again for everything from turns 1 to 19. Total input grows roughly with the **square** of the number of turns.

Worked example on Opus 5.5: an agent starts with 20K tokens of context and adds 5K per turn for 20 turns.

- **Without caching:** total input is 20K + 25K + … + 115K = 1.35M tokens × $4 = **about $5.40**.
- **With prompt caching:** each turn reads the previous history from cache at $0.20/MTok and writes only the new part at $5/MTok. That's about 1.24M cached reads ($0.25) plus 115K written ($0.58), so **about $0.82**, before output.

That's why caching is the first cost lever for any multi-turn or repeated-prefix workload. The rules you need now: caching matches on an exact **prefix** (tools, then system, then messages), the prefix must be at least **512 tokens** on current models, and an entry lives 5 minutes by default (refreshed on every hit). Lesson 023 covers caching design in depth.

### 6. The levers, in the order to pull them

1. **Send less.** Trim context, filter logs, drop stale tool results. Free, and often improves quality.
2. **Cache the stable prefix.** System prompt, tool definitions, the big document you ask several questions about.
3. **Cap and shape output.** Ask for the format and length you need; set a sensible `max_tokens`; pick a lower `effort` for simple tasks.
4. **Batch what can wait.** Nightly classification, bulk summaries, evaluations: 50% off.
5. **Step down a model tier** once you have an eval that proves quality holds (lesson 002's method).

## Tutorial

You'll see token ratios for different content with a local model (no account), count exact Claude tokens and estimate cost before sending, then measure how a conversation's cost grows and what caching does to it.

### Part A: token ratios with a local model (no account)

Use the `model-landscape` project from lesson 002 (or create a new folder with `npm init -y && npm pkg set type=module`). Make sure Ollama is running.

Create `ratios.mjs`:

```js
// Measures how many tokens each kind of text uses with a local tokenizer.
const samples = {
  english: "The export button does nothing on Safari since yesterday's release. Users can't download reports.",
  italian: "Il pulsante di esportazione non fa nulla su Safari dall'aggiornamento di ieri. Gli utenti non scaricano i report.",
  code: "export const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1]; };",
  json: JSON.stringify({ id: "3f2b9c1e-8a4d-4e6f-9b7a-2c1d0e5f4a3b", status: "failed", retries: 3, tags: ["safari", "export"] }),
  base64: Buffer.from("The export button does nothing on Safari.").toString("base64"),
};

async function promptTokens(text) {
  const res = await fetch("http://localhost:11434/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "gemma4:e4b",
      messages: [{ role: "user", content: text }],
      stream: false,
      options: { num_predict: 1 }, // we only need the input count
      keep_alive: 0, // unload after each call so no cached prompt skews the count
    }),
  });
  return (await res.json()).prompt_eval_count;
}

// The chat template adds a few tokens to every prompt; measure and subtract it.
const overhead = await promptTokens("");

for (const [name, text] of Object.entries(samples)) {
  const tokens = (await promptTokens(text)) - overhead;
  console.log(`${name.padEnd(8)} ${String(text.length).padStart(4)} chars  ${String(tokens).padStart(3)} tokens  ${(text.length / tokens).toFixed(2)} chars/token`);
}
```

Run `node ratios.mjs`. You should see English with the most characters per token and JSON, base64 and often Italian with fewer. These are Gemma's counts, not Claude's: the absolute numbers differ by tokenizer, but the pattern is the lesson. The script unloads the model after each call (`keep_alive: 0`) so Ollama can't reuse a cached prompt and under-report the count; that makes it take a few seconds per sample.

### Part B: count Claude tokens and estimate cost before sending

Authenticate as in lesson 001 (`ant auth login`, or set `ANTHROPIC_API_KEY`), and install the SDK if needed: `npm install @anthropic-ai/sdk`.

The `count_tokens` endpoint is **free** (it has its own rate limit) and returns an estimate that is usually within a few tokens of the real request. Create `estimate.mjs`:

```js
import Anthropic from "@anthropic-ai/sdk";
import fs from "node:fs";

const client = new Anthropic();

// Standard USD prices per million tokens (Dec 2026). Haiku: prompts up to 100K tokens.
const prices = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-opus-5-5": { input: 4, output: 20 },
};

const file = process.argv[2] ?? "package-lock.json";
const content = fs.readFileSync(file, "utf8");
const expectedOutputTokens = 1500; // your guess for the answer length

const messages = [
  { role: "user", content: `Review this file and list the three biggest risks:\n\n${content}` },
];

console.log(`${file}: ${content.length.toLocaleString()} characters\n`);

for (const [model, price] of Object.entries(prices)) {
  const { input_tokens } = await client.messages.countTokens({ model, messages });
  const cost = (input_tokens * price.input + expectedOutputTokens * price.output) / 1_000_000;
  const note = model === "claude-haiku-5-5" && input_tokens > 100_000 ? " (over 100K: higher Haiku rate applies!)" : "";
  console.log(`${model.padEnd(18)} ${input_tokens.toLocaleString().padStart(9)} input tokens  ≈ $${cost.toFixed(4)} per call${note}`);
}
```

Run it on a few real files from your work, for example `node estimate.mjs src/some/big-file.ts`. Nothing is sent to a model, so this costs nothing. Notice:

- `package-lock.json` (the default) is huge and nearly useless to a model. Before you paste lock files, generated code or minified bundles into a prompt, count them.
- Multiply the per-call cost by your expected calls per day. That's your budget line.

### Part C: watch a conversation's cost grow, then cache it

This sends a few real requests (a few cents at most on Haiku). Create `growth.mjs`:

```js
import Anthropic from "@anthropic-ai/sdk";
import fs from "node:fs";

const client = new Anthropic();
const model = "claude-haiku-5-5";
const price = { input: 0.1, cacheWrite: 0.125, cacheRead: 0.01, output: 0.5 }; // USD per MTok

// A stable prefix over 512 tokens so it can be cached: a real source file.
const source = fs.readFileSync(process.argv[2] ?? "estimate.mjs", "utf8");
const system = `You are a code reviewer. Answer in at most three sentences.\n\nFile under review:\n${source}`;

const questions = [
  "What does this file do?",
  "What happens if the file argument doesn't exist?",
  "Name one performance concern.",
  "Suggest one test case.",
];

async function run(useCache) {
  const messages = [];
  let total = 0;
  console.log(`\n=== ${useCache ? "with" : "without"} caching`);
  for (const q of questions) {
    messages.push({ role: "user", content: q });
    const res = await client.messages.create({
      model,
      max_tokens: 2000,
      output_config: { effort: "low" },
      system,
      messages,
      ...(useCache ? { cache_control: { type: "ephemeral" } } : {}),
    });
    messages.push({ role: "assistant", content: res.content }); // keep the full content, thinking included
    const u = res.usage;
    const cost =
      (u.input_tokens * price.input +
        (u.cache_creation_input_tokens ?? 0) * price.cacheWrite +
        (u.cache_read_input_tokens ?? 0) * price.cacheRead +
        u.output_tokens * price.output) / 1_000_000;
    total += cost;
    console.log(
      `turn ${messages.length / 2}: input ${u.input_tokens}, cache write ${u.cache_creation_input_tokens ?? 0}, ` +
        `cache read ${u.cache_read_input_tokens ?? 0}, output ${u.output_tokens} (${res.stop_reason}) → $${cost.toFixed(6)}`,
    );
  }
  console.log(`total: $${total.toFixed(6)}`);
}

await run(false);
await run(true);
```

Run `node growth.mjs` (or pass a larger file of yours: `node growth.mjs src/some/big-file.ts`). Read the output:

- **Without caching**, `input_tokens` grows every turn: each turn re-sends the file and all previous answers.
- **With caching**, the first turn shows a cache write; later turns show most of the prompt as cache reads and only the newest message as plain input. The total is lower, and the gap widens with a bigger file or more turns.
- `output_tokens` includes thinking. Try `effort: "medium"` and compare.
- If `cache_read_input_tokens` stays 0, your prefix is under 512 tokens: pass a bigger file.

Your numbers will be small in absolute terms on Haiku. Re-run the totals mentally at Opus prices (40x higher) and at 10,000 conversations a day: that's the scale where these habits matter.

## Examples from daily work

| Situation | What tokens tell you | What to do |
| --- | --- | --- |
| You paste a 3 MB production log into a chat to find an error | Likely several hundred thousand tokens, slow, and context rot hides the one line that matters | `grep` for the error window and request IDs first; send 200 relevant lines |
| A teammate's "ask the docs" bot sends the same 40K-token handbook on every question | Most of each request is an identical prefix | Put the handbook first and cache it; cache hits cost 2.5% to 10% of the input price |
| An agent session in Claude Code feels slower and dumber after two hours | The context is full of old file reads and test output | Run `/compact` with a note on what matters, or start a fresh session with a short summary |
| Product wants AI summaries of 200,000 tickets for a quarterly report | Fixed, predictable volume; no one waits for results | Estimate with `count_tokens` on a sample, use Haiku 5.5 with the Batch API (half price) |
| Your bill jumped after moving from an older Claude model to a newer one at the same price | The newer tokenizer uses about 30% more tokens for the same text | Re-baseline with `count_tokens` on real prompts before and after any model migration |

## Practice

1. Take three prompts you used this week (one with code, one with a log or JSON, one in plain prose). Count them with `estimate.mjs` and compute characters per token for each. Write down your personal rule of thumb.
2. Estimate the monthly cost of one AI task your team runs or wants to run: tokens in, tokens out, calls per day, model. Then apply the levers from section 6 one at a time and write the new estimate next to each. Which lever saved the most?
3. In `growth.mjs`, add six more questions and plot (or just list) the per-turn cost with and without caching. At which turn does the cached run become cheaper in total?

## Key takeaways

- Token counts depend on the model's tokenizer and on the content: prose is cheap per character, code, JSON, base64 and non-English text less so. Count with the provider's own tool.
- The context window holds the system prompt, tools, full history, earlier thinking and the new output. Hitting the limit cuts answers off, so check `stop_reason`.
- More context is not better by default: accuracy degrades as context grows. Send what the task needs.
- Cost = input + cache writes + cache reads + output, and output (including thinking) is 5x input. Know the fine print, such as Haiku 5.5's over-100K rate.
- Multi-turn chats and agents re-send history every turn, so cost grows quickly. Prompt caching on a stable prefix is the first fix.
- Estimate before you build: `count_tokens` is free, and a per-call cost times daily volume is a budget line you can defend.

## Go deeper

- [Claude docs: pricing](https://platform.claude.com/docs/en/about-claude/pricing) (model, caching, batch and long-context prices)
- [Claude docs: context windows](https://platform.claude.com/docs/en/build-with-claude/context-windows)
- [Claude docs: token counting](https://platform.claude.com/docs/en/build-with-claude/token-counting)
- [Anthropic engineering: effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)

**Next:** 004 · Hallucinations and limits: when not to trust the output.
