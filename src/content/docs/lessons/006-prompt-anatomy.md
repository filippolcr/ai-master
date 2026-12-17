---
title: "006 · Anatomy of a good prompt"
description: The parts of a prompt that change what you get back (context, task, input, constraints, output format), how to lay them out, and the habits that current models no longer need.
sidebar:
  order: 6
  label: "006 · Anatomy of a prompt"
---

**Module:** 2. Prompting & context · **Time:** about 40 minutes · **You'll need:** Node.js 20+, Ollama with `gemma4:e4b` from lesson 002 for the no-account path, and optionally an Anthropic Console account for the Claude path (a few cents).

## Why this matters for your job

"Review this code" and "fix this bug" are the prompts most developers type every day, and they get generic answers: style nits instead of the SQL injection, a fix that ignores how the rest of the service works. The model is not the bottleneck there; the briefing is. Every tool from lesson 005 (chat, IDE, CLI agent, API) runs on prompts, and a prompt you write well once becomes a reusable asset you can share with your team. This lesson gives you a structure you can apply in under a minute, so good prompts stop depending on luck.

## Explanation

### 1. A prompt is a briefing for a capable colleague with zero context

Anthropic's prompting guide gives a simple test: show your prompt to a colleague who knows nothing about the task and ask them to follow it. If they would be confused, the model will be too.

That framing fixes most bad prompts. The model is skilled, but it has never seen your codebase, your team's conventions, your users or the incident you had last week. Everything it knows about your situation is what you put in the request (lesson 001). When an answer is generic, the usual cause is that the prompt was generic.

### 2. The five parts

Most good prompts for work contain these parts. Short prompts can skip some; none of them is decoration.

| Part | Question it answers | Example |
| --- | --- | --- |
| **Context** | Who is this for, what system, what matters? | "Node API on Postgres via `node-postgres`. `page` comes from the client and is 1-based. Amounts are integer cents." |
| **Task** | What exactly should be produced? | "Find correctness and security bugs in this function." |
| **Input** | What material should it work on? | The code, diff, log lines, ticket text |
| **Constraints** | What's in and out of scope, and why? | "Ignore style and naming; the linter handles those." |
| **Output format** | What shape should the answer have? | "A table with Severity, Line, Problem, Fix. No intro." |

Two more parts appear often and get their own lessons: **examples** of good output (lesson 008) and a request to **reason before answering** (lesson 009).

A role ("You are a senior reviewer for a payments API") is a compact way to set context. The guide notes that even a single sentence of role in the system prompt makes a difference. It works because it implies a lot of context in a few words, not because it is magic: "senior reviewer for a payments API" tells the model what to care about.

### 3. Be specific, say what to do, and say why

Three habits produce most of the improvement:

- **Specific beats short.** "Make this faster" leaves the model to guess the target. "This endpoint takes 900 ms at p95; the budget is 200 ms; the query plan is below" gives it something to aim at. Current models follow instructions closely, so if you want more than the minimum, ask for it explicitly.
- **Say what to do, not only what to avoid.** "Don't use markdown" leaves the model to guess what you do want. "Write plain prose paragraphs; this goes into a Slack message" tells it.
- **Give the reason.** The guide's example: instead of "NEVER use ellipses", write "Your response will be read aloud by a text-to-speech engine, so never use ellipses since it won't know how to pronounce them." With the reason, the model can generalise to cases your rule didn't name (other symbols a speech engine can't read).

### 4. Lay it out: data first, instructions last, tags around each part

When a prompt has several parts, structure stops the model from mixing them up.

- **Wrap each part in tags.** Claude's docs recommend XML-style tags with consistent, descriptive names: `<context>`, `<code>`, `<instructions>`, `<output_format>`. Markdown headings work too. Tags make it clear where pasted data ends and your instructions start, and let you refer to parts by name ("using the function in `<code>`…").
- **Put long input at the top and the question at the end.** For long inputs (the docs say 20K+ tokens), placing documents above the instructions and query can improve quality by up to 30% in Anthropic's tests, especially with several documents. It's a good default at any length.
- **Separating data from instructions is clarity, not security.** Tags help the model tell your instructions apart from a pasted log, but text inside the data can still try to give instructions (prompt injection). Treat any output built from untrusted input as untrusted (lesson 040 covers this).

### 5. System prompt vs user message

On the API you have two places to write: the **system prompt** and the **user message**.

- Put **stable** things in the system prompt: role, team conventions, output rules that apply to every request. It's also the part you cache (lesson 003).
- Put the **per-task** things in the user message: this input, this question.

The tools you use daily have the same split under other names. Custom instructions in a chat app, `CLAUDE.md` in Claude Code, and rules files in IDE assistants are all system-level context that rides along with every request. Lesson 012 covers writing those.

### 6. Habits from older models you can drop

Prompting advice from 2023 and 2024 is still everywhere. Some of it now hurts:

- **SHOUTING.** "CRITICAL: You MUST…" was a workaround for models that ignored instructions. Current models are responsive enough that emphatic language makes them over-apply the rule. Anthropic's guide recommends plain phrasing: "Use this tool when…".
- **Hand-written step-by-step reasoning plans.** Current models think before answering (adaptive thinking), and depth is controlled by the `effort` setting. The guide notes that "think thoroughly" often produces better reasoning than a step-by-step plan you write yourself.
- **Prefilling the answer.** Starting the assistant's reply for it (for example with `{`) used to force a format. On Claude 4.6 and later models, a prefilled last assistant turn returns a 400 error. Ask for the format in the prompt, or use structured output (lesson 020).
- **Long lists of "don'ts".** Each one is a rule the model has to weigh on every answer. Keep the constraints that matter and explain them.

### 7. Treat a prompt like code

A prompt is a program in natural language, so the same discipline applies: run it on several real inputs, not one; change one thing at a time; keep the version that works. A prompt that worked once on one input has not been tested. Lesson 010 turns this into a personal prompt library, and lessons 038 and 039 turn it into proper evals.

## Tutorial

You'll run a vague prompt and a structured prompt on the same buggy function, compare the outputs with a few automatic checks, then use the model to find what your own prompt is missing.

### Part A: vague vs structured, side by side

Use the project folder from earlier lessons (or `mkdir prompt-anatomy && cd prompt-anatomy && npm init -y && npm pkg set type=module`). For the no-account path, make sure Ollama is running with `gemma4:e4b`. For the Claude path, authenticate as in lesson 001 (`ant auth login`, or set `ANTHROPIC_API_KEY`) and run `npm install @anthropic-ai/sdk`.

Create `prompt-ab.mjs`:

```js
// Runs a vague and a structured prompt on the same code and compares the answers.
// Usage: node prompt-ab.mjs           (local Ollama, no account)
//        node prompt-ab.mjs --claude  (Claude API)

const code = `export async function getUserOrders(db, userId, page) {
  const limit = 20;
  const offset = page * limit;
  const rows = await db.query(
    \`SELECT * FROM orders WHERE user_id = \${userId} LIMIT \${limit} OFFSET \${offset}\`
  );
  const total = rows.reduce((sum, r) => sum + r.amount, 0);
  return { orders: rows, total: total.toFixed(2) };
}`;

const vague = {
  system: "",
  user: `Review this code:\n\n${code}`,
};

const structured = {
  system:
    "You review TypeScript backend code for a team that runs a payments API. " +
    "You care about correctness and security first; style is handled by the linter.",
  user: `<context>
Runs on Node 22 with node-postgres. \`page\` comes from the query string and is 1-based.
\`amount\` is stored as integer cents. \`db.query\` returns the rows array directly.
The response is consumed by a mobile app that shows the order list and a "total spent" figure.
</context>

<code>
${code}
</code>

<instructions>
Find correctness and security bugs in the function in <code>.
Ignore naming and formatting; the linter covers those.
If something depends on information you don't have, say what you would need to know instead of guessing.
</instructions>

<output_format>
A markdown table with the columns Severity (high, medium or low), Problem, Fix.
Then one sentence: can this merge as it is? No introduction and no summary of the code.
</output_format>`,
};

async function askOllama({ system, user }) {
  const messages = system ? [{ role: "system", content: system }, { role: "user", content: user }] : [{ role: "user", content: user }];
  const res = await fetch("http://localhost:11434/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: "gemma4:e4b", messages, stream: false }),
  });
  return (await res.json()).message.content;
}

async function askClaude({ system, user }) {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic();
  const res = await client.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    ...(system ? { system } : {}),
    messages: [{ role: "user", content: user }],
  });
  if (res.stop_reason !== "end_turn") console.warn(`stop_reason: ${res.stop_reason}`);
  return res.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
}

// Things a good review of this function should catch, and the format we asked for.
const checks = {
  "SQL injection": /inject|parameteri[sz]ed|\$1/i,
  "1-based page offset": /1-based|off-by-one|page - 1|\(page - 1\)/i,
  "total is per page only": /(only|current) page|per page|whole|all orders|across/i,
  "toFixed on cents": /cents|\/ ?100|toFixed/i,
  "answer is a table": /^\|.*\|.*\|/m,
};

const ask = process.argv.includes("--claude") ? askClaude : askOllama;

for (const [name, prompt] of Object.entries({ vague, structured })) {
  const answer = await ask(prompt);
  console.log(`\n===== ${name} prompt (${answer.length} chars) =====\n${answer}\n`);
  for (const [label, re] of Object.entries(checks)) {
    console.log(`${re.test(answer) ? "✓" : "✗"} ${label}`);
  }
}
```

Run `node prompt-ab.mjs` (or `node prompt-ab.mjs --claude`). Read both answers, not only the checkmarks: the checks are crude regexes, a first taste of the automated evals in lessons 038 and 039.

What to look for:

- The vague prompt usually finds the SQL injection (it's famous) but often spends space on style, types and naming, and it can't know that `page` is 1-based or that amounts are cents. It has to guess, or it misses those bugs.
- The structured prompt gives the model the facts it needs to spot the off-by-one page, the per-page total and the cents formatting, and returns a table you can paste into a PR comment.
- A smaller local model shows the gap more clearly than a frontier model, which tends to ask about or hedge on the missing facts. Both get better with context.

Now change **one** part at a time and re-run: remove `<context>`, then remove `<output_format>`, then remove the "ignore naming" constraint. Note which change hurts the result most. That's the part you were relying on.

### Part B: a reusable template

Save this as `prompt-template.md` in your notes. It's the starting point for the prompt library in lesson 010.

```text
<context>
Who this is for, the system and stack, the facts the model can't know
(conventions, constraints, what "good" means here).
</context>

<input>
The material: code, diff, log lines, ticket, document. Long material goes here, above the instructions.
</input>

<instructions>
The task, in one or two plain sentences.
What's in and out of scope, and why.
What to do if information is missing.
</instructions>

<output_format>
Shape, length and destination (PR comment, Slack, JSON for a script).
</output_format>
```

For a quick chat question you won't use all of it. For anything you'll run more than twice, or hand to an agent, fill it in.

### Part C: let the model find the gaps

Before a large task, ask the model what's missing from your briefing. In any chat tool or Claude Code:

1. Paste a real prompt you're about to use, for example the description of a feature you want an agent to build.
2. Add: "Before doing this, list the questions a senior engineer new to this codebase would need answered to do it well. Don't start the task."
3. Answer the questions that matter by editing your prompt (not by replying in the chat), so the improved prompt can be reused.
4. Run the improved prompt in a fresh conversation and compare it with what the original would have produced.

This is the colleague test from section 1, done by the model. It's most useful for agent tasks, where a missing fact turns into twenty minutes of work in the wrong direction.

## Examples from daily work

| Situation | Weak prompt | What to add |
| --- | --- | --- |
| Asking an agent to fix a flaky test | "Fix the flaky test in `orders.spec.ts`" | Context: how it fails (the CI log), how often, what you already ruled out. Constraint: "Don't add retries or increase timeouts; find the cause." |
| Writing a PR description | "Write a PR description for this diff" | Context: the ticket and why the change exists. Format: your team's template and length. Audience: "reviewers who don't know the billing module". |
| Explaining a production error | Paste the stack trace alone | Context: service, version, what changed in the last deploy. Task: "List the three most likely causes, most likely first, and how to confirm each." |
| Generating test data | "Make some test users" | Format: JSON matching this type. Constraints: edge cases you need (unicode names, empty fields), how many, no real-looking emails. |
| Summarising a long incident thread for your manager | "Summarise this" | Audience and use: "for a manager deciding whether to fund a fix". Format: impact, cause, options, recommendation, under 150 words. |

## Practice

1. Take three prompts you sent to an AI tool this week. For each, mark which of the five parts it had. Rewrite the weakest one with the template and run both versions. Write down what changed in the answer.
2. Pick a review or analysis task from your real work and adapt `prompt-ab.mjs` to it: your input, your vague prompt, your structured prompt and two or three checks that define a good answer. Run it on at least two different inputs.
3. Find a prompt in your team's tools (a `CLAUDE.md`, a rules file, a shared snippet) with `CRITICAL`, `MUST` or a long list of don'ts. Rewrite three of those rules as plain instructions with a reason.

## Key takeaways

- Write prompts as briefings for a skilled colleague with no context: if a new teammate would be confused, the model will be too.
- Five parts cover most work prompts: context, task, input, constraints and output format. Context is the one most often missing and the one that changes answers most.
- Be specific, say what to do rather than only what to avoid, and give the reason behind each rule so the model can generalise.
- Put long input first and instructions last, and wrap each part in clear tags. Separating data from instructions helps clarity but is not a security boundary.
- Drop old habits: shouting, hand-written reasoning steps, prefilled answers (rejected on current Claude models) and long lists of don'ts.
- Test a prompt on several inputs and change one part at a time, like code.

## Go deeper

- [Claude docs: prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices) (clarity, context, XML tags, long-context layout, model-specific notes)
- [Claude docs: prompt engineering overview](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/overview) (success criteria and tests before you tune)
- [Claude docs: use XML tags to structure your prompts](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/use-xml-tags)
- [Claude blog: best practices for prompt engineering](https://claude.com/resources/articles/best-practices-for-prompt-engineering)

**Next:** 007 · Context engineering: what the model sees decides what it does.
