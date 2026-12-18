---
title: "007 · Context engineering: what the model sees decides what it does"
description: Why the context you assemble matters more than the wording of your prompt, how too much or stale context makes answers worse, and the techniques (curate, load just in time, compact, take notes, delegate) that keep the window useful in chat, coding agents and API code.
sidebar:
  order: 7
  label: "007 · Context engineering"
---

**Module:** 2. Prompting & context · **Time:** about 45 minutes · **You'll need:** Node.js 20+, Ollama with `gemma4:e4b` from lesson 002 for the no-account path, optionally an Anthropic Console account for the Claude path (a few cents), and optionally Claude Code for part B.

## Why this matters for your job

Lesson 006 was about how you phrase a request. In real work the phrasing is a small part of what the model reads: a coding agent's window is mostly files it opened, command output, tool results and the conversation so far. When an agent "ignores" your team's convention, follows an outdated doc, or gets worse an hour into a session, the cause is usually what was in its context, not the model or the prompt. Choosing what goes into the window, what stays out and what gets dropped is a skill you can practise, and it pays off in every tool you use.

## Explanation

### 1. Context is everything the model sees, not only your prompt

On every call the model receives one sequence of tokens (lesson 001). In a real tool that sequence is built from many sources:

| Source | Examples | Who controls it |
| --- | --- | --- |
| System instructions | The tool's own prompt, `CLAUDE.md`, rules files, custom instructions | The tool vendor, then you |
| Tool definitions | The list of tools and MCP servers the agent can call, with their descriptions | You, by what you install |
| Conversation history | Every earlier message, including the ones you've forgotten about | You, by when you start fresh |
| Retrieved material | Files the agent opened, search results, pasted logs and docs | You and the agent |
| Tool results | Test output, `grep` hits, API responses | The agent's actions |
| Memory | Notes carried over from earlier sessions | You and the agent |

**Prompt engineering** is writing one good request. **Context engineering** is deciding what fills the whole window, on every turn. Anthropic's engineering team describes the goal as finding "the smallest set of high-signal tokens that maximize the likelihood of some desired outcome". Both halves matter: *smallest* and *high-signal*.

### 2. More context is not free, even when it fits

Current frontier models have windows of about 1 million tokens. That does not mean you should fill them.

- **Attention is a budget.** Anthropic's post describes an "attention budget": every token added competes with every other token for the model's attention, and performance degrades as the window fills. They call this **context rot** and note that it shows up across all models, more gently on some than others.
- **Buried facts get missed.** Research on long inputs has repeatedly found that models use information at the start and end of a long context more reliably than information in the middle. The exact effect varies by model and task, so don't memorise numbers; remember the direction.
- **You pay for every token, on every call** (lesson 003). A 50K-token paste carried through a 40-turn session is billed 40 times, minus whatever caching saves.

The practical rule: add context because the task needs it, not because it might help.

### 3. Wrong context is worse than missing context

Missing context makes a model guess, and a good model will often tell you it's guessing. Wrong context makes it confidently wrong, because it is doing exactly what you asked: answering from what it was given.

Common sources of wrong context in a developer's day:

- **Stale docs.** An ADR, README or wiki page that the code has outgrown.
- **Leftovers from an earlier task.** You debugged the billing service an hour ago; now you ask about the auth service in the same session and the agent keeps reaching for billing code.
- **Failed attempts.** Three wrong fixes and their error output are still in the history. The model sees them as part of the story and can repeat or build on them.
- **Similar-but-different code.** Two `retry.ts` files in different services, and the agent opened the wrong one.

The fix is not a cleverer prompt. It's removing or marking the bad context: tell the model which source is authoritative ("the code is the source of truth; ADRs may be outdated"), start a fresh session, or don't load the file at all.

### 4. Five techniques

These come from how Anthropic builds its own agents, and you can apply all of them by hand in the tools you already use.

1. **Curate.** Choose the few files, the relevant log lines, the one doc that matters. A stack trace plus the two functions it names beats the whole repo.
2. **Load just in time.** Instead of pasting everything up front, give the model *pointers* (file paths, a `grep` command, a URL) and let it fetch what it needs when it needs it. This is how Claude Code works: it uses `glob` and `grep` to find files rather than having the codebase dropped into its window, which also avoids stale indexes.
3. **Compact.** When a long session nears its limit, summarise it and continue from the summary. The art is deciding what to keep: decisions, open problems, file paths. The safest light form is clearing old tool results, since the agent rarely needs the raw output of a command it ran 30 turns ago.
4. **Take notes.** Have the agent write progress and decisions to a file outside the window (a `NOTES.md`, a to-do list, a memory tool) and read it back later. Notes survive compaction and session restarts.
5. **Delegate to a clean window.** A sub-agent explores in its own context, which may use tens of thousands of tokens, and returns only a short summary to the main session. The noise of the search never reaches the window where the real work happens. Lessons 035 and 036 cover this in depth.

Which one to reach for: compaction for long back-and-forth sessions, notes for multi-step work with clear milestones, sub-agents for broad research or exploration that would flood the main window.

### 5. What this looks like in your daily tools

You don't need an API to do context engineering. Each tool exposes the same levers under different names.

| Lever | Chat apps | Claude Code | IDE assistants |
| --- | --- | --- | --- |
| Standing context | Project instructions, custom instructions | `CLAUDE.md` (lesson 012), skills | Rules files |
| Curate | Attach the specific file, not the folder | Mention files with `@path` | `@`-mention files and symbols |
| See what's in the window | Not usually shown | `/context` | Varies by tool |
| Start fresh | New chat | `/clear` | New chat or session |
| Compact | Automatic in long chats in some apps | Automatic, or `/compact Focus on …` | Varies by tool |
| Delegate | Not usually available | Ask it to use a subagent | Some agents support it |

Two habits cover most of the gain: **one task per session** (clear or open a new chat when the topic changes), and **keep standing context short** (every line in `CLAUDE.md` or a rules file is loaded into every session; move rarely used instructions into skills or docs that load only when needed).

### 6. What the Claude API gives you

If you build your own tools (module 4 onwards), you get the same techniques as API features. The ones to know exist now; you'll use them later:

- **Prompt caching** makes a stable prefix (system prompt, tools, big documents) cheaper to resend (lessons 003 and 023).
- **Compaction** (beta) summarises earlier turns on the server when the input passes a threshold, and returns a `compaction` block you send back on the next call.
- **Context editing** (beta) clears old tool results or thinking blocks before the model sees them, without summarising:

```js
const res = await client.beta.messages.create({
  model: "claude-opus-5-5",
  max_tokens: 16000,
  betas: ["context-management-2025-06-27"],
  context_management: { edits: [{ type: "clear_tool_uses_20250919" }] },
  tools,
  messages,
});
```

- **The memory tool** (`memory_20250818`) gives the model a file-like store you host, for notes that outlive a conversation.

All four are the techniques from section 4, done by the platform instead of by you.

## Tutorial

You'll ask the same question about a small fake codebase with three different contexts (none, everything, curated), compare token cost and answer quality, then apply the same ideas in a coding agent.

### Part A: none vs dump vs curated

Use the project folder from earlier lessons (or `mkdir context-eng && cd context-eng && npm init -y && npm pkg set type=module`). For the no-account path, make sure Ollama is running with `gemma4:e4b`. For the Claude path, authenticate as in lesson 001 (`ant auth login`, or set `ANTHROPIC_API_KEY`) and run `npm install @anthropic-ai/sdk`.

The scenario: a customer says your webhook to them failed with HTTP 409 and you retried it three times. Is that expected? The fake repo has the real retry code, an outdated ADR that describes the old policy, and a lot of unrelated files and logs.

Create `context-ab.mjs`:

```js
// Same question, three contexts: none, everything, curated.
// Usage: node context-ab.mjs           (local Ollama, no account)
//        node context-ab.mjs --claude  (Claude API)

const files = {
  "src/webhooks/retry.ts": `// Retry policy for outgoing webhooks. Source of truth.
export const MAX_ATTEMPTS = 6; // first try + 5 retries
export const BASE_DELAY_MS = 2_000;
export const MAX_DELAY_MS = 10 * 60_000;

export function shouldRetry(status: number | "timeout"): boolean {
  if (status === "timeout") return true;
  if (status === 429) return true;   // rate limited by the receiver
  return status >= 500;              // other 4xx are the receiver's answer: never retry
}

export function delayFor(attempt: number): number {
  return Math.min(BASE_DELAY_MS * 2 ** (attempt - 1), MAX_DELAY_MS);
}`,
  "src/webhooks/deliver.ts": `import { MAX_ATTEMPTS, shouldRetry, delayFor } from "./retry";

export async function deliver(endpoint: string, payload: unknown, send: Sender) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const status = await send(endpoint, payload);
    if (status !== "timeout" && status < 300) return { ok: true, attempt };
    if (!shouldRetry(status) || attempt === MAX_ATTEMPTS) return { ok: false, attempt, status };
    await sleep(delayFor(attempt));
  }
}`,
  "docs/adr/004-webhook-retries.md": `# ADR 004: Webhook retries (2023-03)
Status: Accepted
We retry every failed webhook delivery 3 times, at a fixed 30 second interval,
whatever the HTTP status code. This keeps the worker simple.`,
  "src/users/service.ts": `export class UserService {
  constructor(private db: Db) {}
  async byId(id: string) { return this.db.users.findUnique({ where: { id } }); }
  async deactivate(id: string) { return this.db.users.update({ where: { id }, data: { active: false } }); }
}`,
  "src/billing/invoice.ts": `export function invoiceTotal(lines: { cents: number; qty: number }[]) {
  return lines.reduce((sum, l) => sum + l.cents * l.qty, 0);
}`,
  "README.md": `# notifications-service
Sends emails, push notifications and webhooks. Run \`npm run dev\`. See docs/adr for design decisions.`,
  // A pasted log: the kind of thing people dump into a chat "just in case".
  "logs/worker.log": Array.from({ length: 300 }, (_, i) =>
    `2026-12-17T10:${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}Z INFO job=${
      ["email", "push", "webhook"][i % 3]
    } id=${100000 + i} queue=default latency_ms=${(i * 37) % 900} status=done`,
  ).join("\n"),
};

const question = `A customer says our webhook to their endpoint failed with HTTP 409 and we retried it 3 times.
Is that the expected behaviour? Answer briefly: how many attempts we make, which failures we retry,
and which file defines the policy. If you don't have enough information, say so instead of guessing.`;

const asFiles = (paths) =>
  paths.map((p) => `<file path="${p}">\n${files[p]}\n</file>`).join("\n\n");

const variants = {
  none: question,
  dump: `${asFiles(Object.keys(files))}\n\n${question}`,
  curated: `${asFiles(["src/webhooks/retry.ts", "src/webhooks/deliver.ts"])}\n\n${question}`,
};

async function askOllama(content) {
  const res = await fetch("http://localhost:11434/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "gemma4:e4b",
      messages: [{ role: "user", content }],
      stream: false,
      // Ollama's default context length can be smaller than the model's maximum.
      // Set it explicitly, or a big prompt is silently cut.
      options: { num_ctx: 32768 },
    }),
  });
  const data = await res.json();
  return { text: data.message.content, tokens: data.prompt_eval_count };
}

let client;
async function askClaude(content) {
  if (!client) {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    client = new Anthropic();
  }
  const res = await client.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    messages: [{ role: "user", content }],
  });
  if (res.stop_reason !== "end_turn") console.warn(`stop_reason: ${res.stop_reason}`);
  const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
  return { text, tokens: res.usage.input_tokens };
}

// What a correct answer contains, according to the code.
const checks = {
  "6 attempts": /\b6\b|six|5 retries|five retries/i,
  "4xx (409) is not retried": /(4xx|409)[^.]*(not|never|n't|no) (be )?retr|(not|never|n't) (be )?retr[^.]*(4xx|409)/i,
  "cites retry.ts": /retry\.ts/,
  "flags the outdated ADR": /ADR|outdated|stale|out of date|superseded/i,
};

const ask = process.argv.includes("--claude") ? askClaude : askOllama;

for (const [name, content] of Object.entries(variants)) {
  const { text, tokens } = await ask(content);
  console.log(`\n===== ${name}: ${tokens} input tokens =====\n${text}\n`);
  for (const [label, re] of Object.entries(checks)) {
    console.log(`${re.test(text) ? "✓" : "✗"} ${label}`);
  }
}
```

Run `node context-ab.mjs` (or `node context-ab.mjs --claude`). Read the answers, not only the checkmarks; the regexes are crude.

What to look for:

- **none:** the model can't know your policy. A good answer says so; a weaker one invents a plausible policy. Either way it's useless for the customer.
- **dump:** roughly 20 times the input tokens of the curated variant, almost all of them log lines. The model has the right code *and* the outdated ADR. Watch whether it reports "3 retries every 30 seconds" from the ADR, mixes the two, or notices the conflict. Smaller models are more likely to be pulled by the doc, which states the policy in plain English.
- **curated:** a fraction of the tokens and the clearest answer: 6 attempts, 409 is never retried, so three retries on a 409 means the customer is seeing something other than this code (an older deploy, or a different service).

The "flags the outdated ADR" check can only pass in the dump variant, and that's the point: if you must include material that may be stale, tell the model how to rank it. Add this line above the question in the dump variant and run again:

```text
The code is the source of truth. ADRs record past decisions and may be outdated; if they conflict with the code, say so.
```

Then try one more variant yourself: curated plus the ADR plus that line. That's usually the best of both: few tokens, and an answer that tells you the docs need fixing.

### Part B: context hygiene in a coding agent

This part uses Claude Code in any repo you work on. The same ideas apply to other agents, with the commands from the table in section 5.

1. Start a session and run `/context`. It shows how the window is split between the system prompt, tools, MCP servers, memory files like `CLAUDE.md`, and messages. Note how much is used before you've typed anything. If MCP servers or a long `CLAUDE.md` take a large share, that's a cost on every session.
2. Ask a question about a specific file the "dump" way: "Read the whole `src` folder and tell me how X works." Run `/context` again and note the jump.
3. Run `/clear`. Ask the same question the curated way: "How does X work? Start from `@src/path/to/file.ts` and only open other files if you need them." Compare the answer and the `/context` usage.
4. For a broad question ("where do we handle retries across the codebase?"), ask: "Use a subagent to find every place that implements retries and report back only file paths and a one-line description of each." The search happens in the subagent's window; your session receives the summary.
5. Before switching to an unrelated task, try `/compact Keep the decisions we made and the files we changed; drop the exploration.` and look at what the summary kept.

Write down one thing from `/context` you'd change in your setup (a server to disable, a section of `CLAUDE.md` to move into a doc).

## Examples from daily work

| Situation | Context problem | What to do |
| --- | --- | --- |
| The agent keeps using a deprecated internal helper | An old example in `CLAUDE.md` or a doc it read shows the old helper | Fix the standing context; state which helper is current and why |
| An hour into debugging, the suggestions get worse and repeat failed fixes | The window is full of failed attempts and long command output | Write a short summary of what you learned, `/clear` (or a new chat), and start from the summary |
| You paste a 5,000-line log and get a vague answer | The relevant 20 lines are buried in noise | `grep` for the request id or error first, paste those lines plus 10 lines of surrounding context |
| A question about the auth service gets an answer about billing | Leftover context from the previous task in the same session | One task per session; clear when the topic changes |
| Answers in a big monorepo cite the wrong `config.ts` | Similar-but-different files, no pointer to the right one | Name the exact path (`@services/auth/config.ts`), or tell it which package you're in |

## Practice

1. Run part A with both the local model and Claude if you can. For each variant, write down the input tokens and whether the answer would have been safe to send to the customer. Then build the "curated plus ADR plus ranking line" variant and record the same.
2. Take a real question from your week that you answered with an AI tool. Write down what context you gave it, then list what you would cut, what you would add, and which source you would mark as authoritative. Ask the question again with the new context and compare.
3. Run `/context` (or your tool's equivalent) in your main repo and reduce the always-loaded context by at least 20%: disable an MCP server you rarely use, or move a rarely needed section of `CLAUDE.md` or your rules file into a doc that's loaded on demand.

## Key takeaways

- The model works from what's in its window. Context engineering is choosing what goes in, what stays out and what gets dropped, on every turn.
- Aim for the smallest set of high-signal tokens. More context costs money on every call and can make answers worse.
- Wrong or stale context is worse than missing context. Remove it, or tell the model which source is authoritative.
- Five techniques cover most cases: curate, load just in time, compact, take notes, delegate to a sub-agent.
- In daily tools: one task per session, keep standing context short, and check what's in the window (`/context` in Claude Code).
- The Claude API offers the same techniques as features: caching, compaction, context editing and the memory tool.

## Go deeper

- [Anthropic engineering: effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) (attention budget, context rot, just-in-time retrieval, compaction, notes, sub-agents)
- [Claude docs: context windows](https://platform.claude.com/docs/en/build-with-claude/context-windows)
- [Claude docs: context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing) and [compaction](https://platform.claude.com/docs/en/build-with-claude/compaction)
- [Claude Code docs: manage costs effectively](https://code.claude.com/docs/en/costs) (clearing, compacting, subagents and keeping `CLAUDE.md` lean in practice)

**Next:** 008 · Few-shot examples and output formats.
