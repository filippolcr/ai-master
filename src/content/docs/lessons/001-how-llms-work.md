---
title: "001 · How LLMs actually work, for developers"
description: Next-token prediction, tokens, context windows and why the same prompt gives different answers. The mental model every other lesson builds on.
sidebar:
  order: 1
  label: "001 · How LLMs work"
---

**Module:** 1. Foundations · **Time:** about 40 minutes · **You'll need:** Node.js 20+, and optionally an Anthropic Console account for the API part.

## Why this matters for your job

Every surprise you will have with AI tools ("why did it invent that function?", "why did it forget what I said?", "why is the answer different this time?") comes from a few mechanics. Once you know them, you stop treating the model as magic or as broken, and start treating it like any other system with known properties: you design around them.

## Explanation

### 1. A language model predicts the next token

A large language model (LLM) is a neural network trained on huge amounts of text to answer one question, over and over: *given everything so far, what token is likely to come next?*

Generation is a loop:

```text
input:  "The capital of France is"
model → probabilities for the next token: " Paris" 0.92, " a" 0.03, " the" 0.01, …
pick one → " Paris"
append it and repeat with "The capital of France is Paris"
… until the model emits an end-of-turn token or hits max_tokens
```

Everything an LLM does, from writing code to calling tools, is this loop. A "chat" is the same thing: the conversation is turned into one long text with markers for who said what, and the model continues it.

Two consequences you'll feel every day:

- **The model has no database of facts.** It has patterns compressed into weights. When the pattern is strong ("capital of France") it's reliable. When it's weak (an internal API of your company, a library released last month) it will still produce *plausible-looking* text. That's a hallucination, and it's a feature of the mechanism, not a bug that will be patched away.
- **Output is shaped by input.** The model continues *your* text. Clear, specific context in means relevant output out. This is the whole basis of prompting and context engineering (module 2).

### 2. Tokens, not words or characters

Models don't see characters. Text is split into **tokens**: frequent chunks of characters. In English a token averages around 3 to 4 characters, so roughly 0.75 words. Code, other languages and unusual strings often take more tokens per word.

Tokens matter because:

- **Cost** is billed per input token and per output token (output usually costs about 5x more).
- **Limits** (context window, `max_tokens`) are counted in tokens.
- **Weird failures** like miscounting letters in a word happen because the model sees tokens, not letters.

Each model family has its own tokenizer, so always count with the provider's tool for the model you use.

### 3. The context window is the model's whole world

The **context window** is the maximum number of tokens the model can see at once: system prompt + conversation history + documents + tool results + its own answer. Current frontier models have windows up to about 1 million tokens.

Key facts:

- **The model is stateless.** It remembers nothing between API calls. A chat app "remembers" only because it re-sends the whole conversation every turn. When a tool "forgets" something, the information either fell out of the window or was summarized away.
- **Bigger isn't free.** You pay for every token you send on every call, and quality can drop when the important detail is buried in a huge context. Good AI usage is largely about putting the *right* things in the window, not *everything*.

### 4. Why answers vary: sampling

The model outputs probabilities, and the next token is *sampled* from them. That's why the same prompt can give different answers. Older APIs let you tune this with `temperature`; on the newest Claude models those sampling knobs have been removed and the provider tunes them. In practice:

- Don't rely on getting the identical answer twice.
- For tasks that need consistency (classification, extraction), use clear instructions, examples and **structured output** (lesson 020), then validate the result in code.

### 5. Training, then tuning, then "thinking"

How a model becomes an assistant, in three stages:

1. **Pre-training:** predict the next token on a massive text corpus. This gives knowledge and language, up to a **knowledge cutoff** date.
2. **Post-training:** fine-tuning and reinforcement learning to follow instructions, use tools, write good code and refuse harmful requests. This is why models feel like assistants rather than autocomplete.
3. **Reasoning at inference time:** modern models can "think" (produce internal reasoning tokens) before answering. More thinking usually means better results on hard problems, at the cost of time and tokens. Claude exposes this as an **effort** setting (`low` to `max`).

The knowledge cutoff explains why models don't know recent library versions. The fix is to give them the docs (in context) or a tool to search (lesson 021 and module 6).

## Tutorial

You'll see tokens, statelessness and variation with your own eyes. Part A needs no account. Parts B and C use the Claude API.

### Part A: think in tokens (no account)

1. Take a paragraph of your own code and a paragraph of English prose of similar length.
2. Estimate tokens with the rule of thumb: characters ÷ 4.
3. Notice which one is denser. Code with lots of symbols, indentation and long identifiers usually costs more tokens per line than prose.

Keep this rough estimator in your head: **1,000 tokens ≈ 750 English words ≈ 1.5 pages**.

### Part B: count real tokens with the API

Set up a scratch project:

```bash
mkdir llm-basics && cd llm-basics
npm init -y && npm pkg set type=module
npm install @anthropic-ai/sdk
```

Authenticate on your machine. The easiest way is the browser sign-in with the `ant` CLI (`ant auth login`), or set an `ANTHROPIC_API_KEY` from the Claude Console. Token counting is free.

Create `count.mjs`:

```js
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic(); // picks up ant auth login or ANTHROPIC_API_KEY

const samples = {
  prose: "The quick brown fox jumps over the lazy dog. It was a sunny afternoon.",
  code: "const users = await db.select().from(usersTable).where(eq(usersTable.id, id));",
  italian: "La volpe marrone salta sopra il cane pigro. Era un pomeriggio di sole.",
};

for (const [name, text] of Object.entries(samples)) {
  const { input_tokens } = await client.messages.countTokens({
    model: "claude-opus-5-5",
    messages: [{ role: "user", content: text }],
  });
  console.log(`${name.padEnd(8)} ${text.length} chars → ${input_tokens} tokens`);
}
```

Run `node count.mjs`. Compare the characters-per-token ratio across the three samples. (The count includes a few tokens of message formatting overhead, so short strings look slightly more expensive than they are.)

### Part C: see statelessness and variation

Create `stateless.mjs`:

```js
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();
const model = "claude-opus-5-5";

async function ask(messages) {
  const res = await client.messages.create({
    model,
    max_tokens: 300,
    output_config: { effort: "low" },
    messages,
  });
  return res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
}

// 1. Two separate calls: the second one knows nothing about the first.
await ask([{ role: "user", content: "My favourite language is Elixir. Just say OK." }]);
console.log("Without history:", await ask([{ role: "user", content: "What is my favourite language?" }]));

// 2. Same question, but we send the history ourselves. This is all "memory" is.
console.log(
  "With history:",
  await ask([
    { role: "user", content: "My favourite language is Elixir. Just say OK." },
    { role: "assistant", content: "OK." },
    { role: "user", content: "What is my favourite language?" },
  ]),
);

// 3. Same creative prompt three times: notice the variation.
for (let i = 1; i <= 3; i++) {
  console.log(`Run ${i}:`, await ask([{ role: "user", content: "Name a coffee shop for developers. One name only." }]));
}
```

Run `node stateless.mjs`. You should see that:

- Without history, the model can't know your favourite language.
- With history, it can, because *you* sent it.
- The three creative runs give different names.

This costs a fraction of a cent. If you don't have API access yet, do part C in any chat app: open a new chat and ask "What's my favourite language?" after telling it in a different chat.

## Examples from daily work

| Situation | What's happening | What to do |
| --- | --- | --- |
| The assistant invents a method that doesn't exist in your library | Weak pattern + knowledge cutoff → plausible guess | Paste the relevant docs or types into the context, or use a tool that can read your code |
| A long chat starts ignoring early instructions | Important text is far back in a long context, or was summarized away | Start a fresh session with a short summary, or put standing rules in a project file like `CLAUDE.md` (lesson 012) |
| The same review prompt flags different issues each time | Sampling variation | Make the checklist explicit in the prompt, ask for structured output, run it more than once for critical code |
| Your API bill is higher than expected | You resend the whole history and big documents on every call | Trim context, and use prompt caching (lesson 023) |
| The model miscounts characters in a string | It sees tokens, not characters | Let code do exact work (counting, math, parsing); let the model decide *what* code to run |

## Practice

1. Pick one AI tool you used this week. Write down one moment it surprised you and explain it with one of the five mechanics above (next-token prediction, tokens, context window, sampling, training/cutoff).
2. Count the tokens of a real file from your codebase with `count.mjs`. Estimate what it would cost to send it 100 times a day with the input price on the [pricing page](https://platform.claude.com/docs/en/about-claude/pricing).

## Key takeaways

- An LLM is a next-token predictor, looped. Plausible is not the same as true.
- Tokens are the unit of cost, limits and some odd failures.
- The model is stateless; the context window is everything it knows right now.
- Variation is normal. Design for it with clear instructions, structure and validation.
- Knowledge has a cutoff. Give the model the docs or a tool, don't trust its memory for recent things.

## Go deeper

- [Claude Developer Platform: intro](https://platform.claude.com/docs/en/intro)
- [Claude docs: token counting](https://platform.claude.com/docs/en/build-with-claude/token-counting)
- [Andrej Karpathy: Intro to Large Language Models (video)](https://www.youtube.com/watch?v=zjkBMFhNj_g)

**Next:** 002 · The model landscape: frontier, open-weight and small models.
