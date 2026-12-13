---
title: "002 · The model landscape: frontier, open-weight and small models"
description: Who makes which models, how tiers and prices compare, what open-weight really means, and a practical way to pick the right model for a task.
sidebar:
  order: 2
  label: "002 · The model landscape"
---

**Module:** 1. Foundations · **Time:** about 40 minutes · **You'll need:** Node.js 20+, [Ollama](https://ollama.com) and about 10 GB of free disk for the local part, and optionally an Anthropic Console account for the API part.

## Why this matters for your job

"Which model should we use?" is the first question in every AI discussion at work, and the usual answers ("the newest one", "whatever ChatGPT is") waste money or quality. Picking a model is an engineering trade-off like picking a database: capability against cost, latency and control over your data. Once you can map the landscape, you can defend a choice in a design review, and you can change it cheaply when the landscape moves, which it does every few weeks.

> **Snapshot date:** names and prices below were checked on the providers' official pages in **mid-December 2026**. They will change. The *method* in this lesson won't, so always re-check the linked pages before you commit to a model.

## Explanation

### 1. Three axes for every model

Forget leaderboards for a moment. Every model sits somewhere on three axes:

- **Capability:** how well it handles hard reasoning, long code changes, ambiguous instructions and agentic work (many tool calls in a row).
- **Cost and latency:** price per million tokens (MTok) in and out, and how fast the first and last tokens arrive.
- **Control:** where it runs and who sees your data. A hosted API, the same model through your cloud provider (AWS Bedrock, Google Vertex AI, Azure), or weights you run on your own hardware.

You almost never get the top of all three. The skill is knowing which axis matters for *this* task.

### 2. Frontier closed models: three big families, each with tiers

"Closed" means you can only use the model through the provider's API or apps; the weights are not published. Each major lab ships a family with a large, a medium and a small tier. Current flagship lineups (standard API prices per MTok, input / output):

| Provider | Top tier | Workhorse | Fast and cheap |
| --- | --- | --- | --- |
| Anthropic (Claude) | Fable 5.2 `claude-fable-5-2`: $8 / $40 · Opus 5.5 `claude-opus-5-5`: $4 / $20 | Sonnet 5.5 `claude-sonnet-5-5`: $2 / $10 | Haiku 5.5 `claude-haiku-5-5`: $0.10 / $0.50 (prompts up to 100K tokens) |
| OpenAI (GPT) | `gpt-6.3-astra`: $8 / $40 | `gpt-6.2-sol`: $2 / $10 · `gpt-6.1-terra`: $1 / $5 | `gpt-6-luna`: $0.10 / $0.50 |
| Google (Gemini) | Gemini 4 Neon: $3 / $15 | Gemini 4 Hydrogen: $1.50 / $7.50 | Gemini 3.x Flash and Flash-Lite: from $0.25 / $1.50 |

Things to notice:

- **Tiers span roughly 80x in price.** Haiku 5.5 input is $0.10 per MTok; Fable 5.2 is $8. A task that runs a million times a month is a very different budget on each.
- **Output costs about 5x input** across the board. Long answers are where the bill grows.
- **The families leapfrog each other.** On independent leaderboards the top models from the three labs are usually within a few points of each other, and the order changes with each release. Don't marry a vendor based on one benchmark.
- **Details hide in the fine print.** Haiku 5.5, for example, charges more for prompts over 100K tokens ($0.50 / $2.50), while the other current Claude models price the full 1M-token window at the standard rate. Batch APIs typically halve the price for work that can wait. Read the pricing page, not a blog summary.

All current Claude models have a 1M-token context window and 128K max output, with a reliable knowledge cutoff of June 2026.

### 3. Open-weight models: you get the weights, not necessarily the recipe

An **open-weight** model publishes its trained weights so you can download and run it yourself. That is not the same as **open source**: the training data and code are usually not released, and the license decides what you may do with it. Some use permissive licenses (Google's Gemma 4 and Alibaba's Qwen4-35B-A3B are Apache 2.0); others add usage restrictions. Check the license before you ship a product on one.

The landscape has two very different groups:

- **Large open-weight models** (for example Moonshot's Kimi, DeepSeek, Z.ai's GLM, MiniMax, Qwen's largest models). They approach frontier quality; independent trackers put the best of them a few months to half a year behind the top closed models on aggregate benchmarks. But they have hundreds of billions to trillions of parameters, so "running it yourself" means a multi-GPU server, not your laptop. Most teams use them through a hosting provider, which brings you back to an API.
- **Small and medium open-weight models** that run on one machine. Gemma 4 comes in sizes from E2B and E4B ("effective" 2B and 4B parameters, made for phones and laptops) up to 26B and 31B. The 4-bit E4B needs about 4.5 GB of memory for its weights; the 31B needs about 17.5 GB.

Why bother with open weights at all?

- **Data never leaves your machine or network.** This is often the deciding factor for regulated data, customer PII or code your company won't send to a third party.
- **No per-token bill**, only hardware and electricity. Good for high-volume, simple tasks.
- **Offline and pinned.** The model doesn't change under you; you upgrade when you decide.
- **Fine-tuning** is possible on the weights themselves (lesson 029 covers when that's worth it).

The costs: you own the ops (GPUs, scaling, updates), and a model you can run locally is far behind the frontier on hard reasoning and long agentic tasks.

### 4. Reading model names: size, "active" parameters and MoE

Names now carry useful hints:

- **Parameter count** (`31b`, `12b`): roughly how big the model is. More parameters usually means more capability and more memory.
- **Mixture of experts (MoE)**: the model is split into many "expert" sub-networks and only some run for each token. `qwen4:35b-a3b` means about 35B parameters in total but only about **3B active** per token. You need memory for all of them, but each token costs compute like a 3B model, so it's fast for its quality. Gemma 4 26B A4B is the same idea.
- **Quantization** (`q4_K_M`, `4-bit`, `fp8`): weights stored with fewer bits. 4-bit cuts memory to roughly a quarter of 16-bit at a modest quality loss. It's what makes local models practical.

Rule of thumb for local use: memory needed ≈ parameters × bits ÷ 8, plus 20% or more for runtime overhead and the context (KV cache), which grows with prompt length.

### 5. How to choose: start strong, then step down

A practical method that works for most tasks:

1. **Prototype with a top-tier model.** If the best model can't do the task well, no cheaper one will, and you've learned the task needs redesign (better context, smaller steps), not a different model.
2. **Build a small eval set:** 10 to 30 real inputs with what a good output looks like. Module 7 goes deep on this; for now a spreadsheet is fine.
3. **Step down a tier and re-run.** If quality holds, keep the cheaper, faster model. Repeat until quality drops.
4. **Check the constraints:** data policy (can this data go to a vendor? which region?), latency budget, volume and budget, and whether your company already has a contract or a cloud-provider route.
5. **Re-evaluate on a schedule.** New releases often give you the same quality one tier cheaper.

Typical landing spots:

| Task | Usual fit |
| --- | --- |
| Hard debugging, architecture, long agentic coding sessions | Top tier (Fable, Opus, Astra, Neon) |
| Everyday coding help, summarizing PRs, drafting docs | Workhorse tier (Sonnet, Sol, Hydrogen) |
| Classifying tickets, extracting fields, routing, high-volume batch | Small tier (Haiku, Luna, Flash-Lite), or a small local model |
| Anything with data that must not leave your network | Open-weight model on your own infrastructure |

## Tutorial

You'll run a small open-weight model on your laptop, then send the same task to a small and a large Claude model and compare quality, speed and cost. Part A needs no account.

### Part A: run an open-weight model locally (no account)

1. Install Ollama from [ollama.com](https://ollama.com) (macOS, Windows, Linux).
2. Pull and try Gemma 4 E4B (about a 6.6 GB download):

   ```bash
   ollama run gemma4:e4b
   ```

   Ask it something from your work, for example "Explain what this regex does: `^(?=.*\d)(?=.*[a-z]).{8,}$`". Type `/bye` to exit.
3. Ollama also serves a local HTTP API on port 11434. Set up a scratch project:

   ```bash
   mkdir model-landscape && cd model-landscape
   npm init -y && npm pkg set type=module
   npm install @anthropic-ai/sdk
   ```

4. Create `local.mjs`:

   ```js
   const task = `Classify this support ticket as one of: bug, feature_request, question, billing.
   Answer with the label only.

   Ticket: "Since yesterday's update the export button does nothing on Safari."`;

   const started = Date.now();
   const res = await fetch("http://localhost:11434/api/chat", {
     method: "POST",
     headers: { "content-type": "application/json" },
     body: JSON.stringify({
       model: "gemma4:e4b",
       messages: [{ role: "user", content: task }],
       stream: false,
     }),
   });
   const data = await res.json();

   console.log("Answer:", data.message.content.trim());
   console.log("Tokens in/out:", data.prompt_eval_count, "/", data.eval_count);
   console.log("Time:", Date.now() - started, "ms · Cost: $0 (your hardware)");
   ```

5. Run `node local.mjs`. The first call is slower while the model loads into memory; run it twice.

Nothing left your machine. Now try a harder prompt (paste a 50-line function and ask for the bug). You'll usually see the limits of a 4B model quickly. That's the point: it's great for narrow, simple tasks and weak on deep reasoning.

### Part B: compare a small and a large hosted model

Authenticate as in lesson 001 (`ant auth login`, or `ANTHROPIC_API_KEY`). Create `compare.mjs`:

```js
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

// Standard prices in USD per million tokens, from the pricing page (Dec 2026).
// Haiku 5.5's price applies to prompts up to 100K tokens.
const models = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-opus-5-5": { input: 4, output: 20 },
};

const tasks = {
  classify: `Classify this support ticket as one of: bug, feature_request, question, billing.
Answer with the label only.

Ticket: "Since yesterday's update the export button does nothing on Safari."`,
  reason: `This TypeScript function should return the median of an array but is wrong for some inputs.
Find every bug and give a fixed version.

function median(xs: number[]) {
  const s = xs.sort();
  return s[Math.floor(s.length / 2)];
}`,
};

for (const [taskName, prompt] of Object.entries(tasks)) {
  for (const [model, price] of Object.entries(models)) {
    const started = Date.now();
    const res = await client.messages.create({
      model,
      max_tokens: 1500,
      messages: [{ role: "user", content: prompt }],
    });
    const ms = Date.now() - started;
    const { input_tokens, output_tokens } = res.usage;
    const cost = (input_tokens * price.input + output_tokens * price.output) / 1_000_000;
    const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");

    console.log(`\n=== ${taskName} · ${model} · ${ms} ms · ${input_tokens}/${output_tokens} tokens · $${cost.toFixed(5)}`);
    console.log(text.slice(0, 800));
  }
}
```

Run `node compare.mjs` and look at three things for each task:

- **Quality:** both models should get `bug` on the ticket. On the median function, check whether each one catches all three problems: `sort()` without a comparator sorts numbers as strings, `sort()` mutates the caller's array, and even-length arrays need the average of the two middle values (plus empty input).
- **Speed:** the small model is usually noticeably faster.
- **Cost per call:** multiply by your real daily volume. A cent per call is nothing for 20 calls a day and serious for 2 million.

The whole run costs a few cents at most. If you don't have API access, do Part B by hand: paste both prompts into a chat app, once with the smallest model it offers and once with the largest, and compare.

### Part C: write your own model map

Make a one-page note (keep it next to your prompt library from lesson 010) with:

1. The models your company allows, and through which route (direct API, Bedrock, Vertex, Azure, internal gateway).
2. For each, the price per MTok and one task you'd use it for.
3. Your default local model and what it's good for.
4. A "last checked" date, and the links in Go deeper to re-check.

## Examples from daily work

| Situation | Good choice | Why |
| --- | --- | --- |
| Triage 50,000 support tickets a day into 6 categories | Small tier (Haiku 5.5, gpt-6-luna) via batch API, validated against a labelled sample | Simple task, huge volume; the 80x price gap dominates |
| A multi-hour refactor across 40 files with an agent | Top tier (Opus 5.5 or Fable 5.2) | Long agentic runs fail on small mistakes; one failed run costs more than the price difference |
| Summarizing internal logs that contain customer emails | Local open-weight model, or a vendor approved by your security team | The data policy decides before quality or price |
| An autocomplete-style feature in your product with a 300 ms budget | Small hosted model, short prompts, streaming | Latency is the constraint; the big model can't meet it |
| Your team says "we've standardised on vendor X" | Fine, but keep calls behind a thin wrapper and keep your eval set | Switching later becomes a config change plus an eval run, not a rewrite |

## Practice

1. Pick one AI-powered task you or your team already do (or want to do). Write down which axis dominates (capability, cost/latency, control) and which tier you'd start with. Justify it in two sentences.
2. Extend `compare.mjs` with `claude-sonnet-5-5` (price on the pricing page) and one real prompt from your work. Is the middle tier good enough? What's the monthly cost difference at your expected volume?
3. Try the median prompt from Part B on `gemma4:e4b` with `local.mjs`. Which bugs does it find? Would you trust it for code review?

## Key takeaways

- Judge models on three axes: capability, cost/latency, and control over where they run. You rarely get all three.
- Every big lab ships tiers. Prices span about 80x from the smallest to the largest, and output costs about 5x input.
- Open-weight means downloadable weights under a license, not open source. Large ones need servers; small ones run on a laptop and keep data local.
- Names tell you a lot: total vs active parameters (MoE) and quantization decide memory and speed.
- Start with a strong model, build a small eval set, then step down tiers until quality drops.
- The landscape changes monthly. Keep a dated model map and re-check official pages, not memory or blog posts.

## Go deeper

- [Claude docs: models overview](https://platform.claude.com/docs/en/about-claude/models/overview)
- [Claude docs: pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- [OpenAI API pricing](https://developers.openai.com/api/docs/pricing) and [Google Vertex AI generative AI pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing)
- [Gemma 4 model overview (sizes and memory)](https://ai.google.dev/gemma/docs/core) and [Ollama: gemma4](https://ollama.com/library/gemma4)

**Next:** 003 · Tokens, context windows and cost.
