---
title: "011 · Coding agents: how they work and when to use them"
description: What happens between your prompt and the diff. Build a small coding agent, trace a real one, and learn which tasks to delegate and which to keep.
sidebar:
  order: 11
  label: "011 · Coding agents"
---

**Module:** 3. AI in daily dev work · **Time:** about 45 minutes · **You'll need:** Node.js 22+, git, Ollama with `gemma4:e4b` from lesson 002 for the no-account path, optionally an Anthropic Console account for the Claude path, and Claude Code for Part D.

## Why this matters for your job

A coding agent can take "the coupon test fails, fix it" and come back with a tested diff. It can also spend ten minutes rewriting the wrong module, then tell you it's done. The difference is mostly in what you hand it: whether the task fits, whether the agent can check its own work, and what it's allowed to touch. You can judge those three things quickly once you've seen that an agent is a short loop around the same stateless model from lesson 001. This lesson opens module 3, and the next seven lessons all assume that picture.

## Explanation

### 1. An agent is a model, some tools and a loop

A model can only produce text. An agent works because a program around it offers **tools** and acts on the model's requests:

```text
context = instructions + your task
repeat:
  reply = model(context)
  if reply asks for tools:
    run them, append the results to context
  else:
    stop, show the reply
```

The model never opens a file or runs a test. It emits a structured request such as `read_file({ "path": "src/cart.mjs" })`, the program runs it, and the result goes back in as more input. That program is called the **harness**. Claude Code, Codex and Copilot's agent mode are harnesses: they supply the tools, manage the context and decide what needs your permission.

This explains why two products using the same model can behave differently, and why "which model?" is only half of the question when you compare agents.

### 2. What the loop looks like on a real task

The Claude Code docs describe three phases that blend together: **gather context, take action, verify results**. For a failing test, that's typically:

| Phase | Tool calls | What the model learns |
| --- | --- | --- |
| Gather | run the tests, search for the function, read two files | What fails, and where the cause might be |
| Act | edit one file | Whether the edit applied |
| Verify | run the tests again | Whether the theory was right |

If verification fails, the error output becomes new context and the loop continues. That feedback is the main advantage over chat. In chat, you're the one who runs the code and pastes the error back.

It also shows where agents go wrong. **An agent without a check stops when the result looks finished to the model**, and plausible is not the same as true (lesson 001). Tests, a type checker, a linter or a build give it something outside its own opinion to be wrong against.

### 3. Context is the agent's working memory, and it fills up

Every file read and every command output is appended to the context, and the model sees the whole thing again at each step. Three consequences:

- **Cost grows faster than the number of steps**, because each step resends what came before. Prompt caching (lesson 023) reduces the price of the repeated part, not its size.
- **Noise accumulates.** Three failed attempts and a 2,000-line log stay in view while the model works on attempt four. Starting a fresh session with a better prompt often beats a fifth correction.
- **Long sessions get summarized.** When the window is nearly full, Claude Code compacts the conversation automatically, and detailed instructions from early on can get lost. Rules that must survive belong in a project file (lesson 012).

### 4. Permissions: what it may do without asking

An agent that runs shell commands has your access: your files, your git credentials, your cloud CLI. Every serious harness therefore has two separate controls:

- **Approval policy:** which actions pause and ask you.
- **Sandbox:** what the process *can* reach, enforced by the operating system whatever the model decides.

As of December 2026, the two CLI agents from lesson 005 set these differently:

| | Read-only start | Edits without asking | Broad autonomy |
| --- | --- | --- | --- |
| **Claude Code** | `plan` mode: researches and proposes; edits through its file tools are usually blocked until you approve | `acceptEdits`: file edits and common filesystem commands; most other commands still ask | `auto`: a classifier reviews most actions and blocks risky ones |
| **Codex** | `read-only` sandbox | `workspace-write` sandbox with `on-request` approvals, recommended for version-controlled folders; network off by default | `danger-full-access`: no sandbox |

Check your starting mode instead of assuming it. Recent Claude Code versions start interactive terminal sessions in `auto` unless a setting or your organization says otherwise, while `claude -p` starts in manual mode. `Shift+Tab` cycles through the modes and the status bar shows the current one.

One distinction to keep: **a prompt is a request, a permission is a rule**. "Don't touch the migrations folder" in your prompt will usually be followed. A deny rule, a sandbox or branch protection doesn't depend on "usually".

### 5. When to use an agent

Ask four questions before you delegate:

1. **Can the result be checked by running something?** Tests, types, a build, a screenshot, a script that compares outputs.
2. **Can I describe "done" in two or three sentences?** If you can't, you need a design conversation first, not a diff.
3. **Is a mistake cheap to undo?** A branch is. A production database or a sent email isn't.
4. **Is it bigger than the overhead?** Writing the prompt and reviewing the diff cost time. For a one-line change you already understand, your editor is faster.

| Good fit | Poor fit, or keep yourself |
| --- | --- |
| A bug with a reproduction or a failing test | A bug nobody can reproduce and that has no logs |
| Raising test coverage, updating docs, clearing lint errors | Requirements that are still ambiguous |
| A repeated mechanical change across many files | A large redesign where consistency lives in your head |
| "How does X work in this repo, and what calls it?" | Security, authentication or personal data, unless an expert reviews every line |
| A throwaway script or prototype | Live incident response, production-critical changes |
| A feature that follows an existing pattern | Work you're doing in order to learn it |

GitHub's guidance for its Copilot cloud agent draws much the same line. It suggests bugs, test coverage, documentation and technical debt, and advises keeping ambiguous, security-sensitive and production-critical work.

"Poor fit" doesn't mean "no AI". An agent in a read-only mode is still useful for mapping the code before you make a risky change yourself.

### 6. Does it make you faster?

Measure, because it's easy to misjudge. In METR's early-2025 randomized trial, experienced open-source developers took **19% longer** with AI on their own repositories (confidence interval +2% to +39%). In its February 2026 follow-up, the estimates pointed the other way, to an 18% speedup for returning developers and 4% for new ones, but both intervals included zero. METR called that data an unreliable signal, partly because many developers no longer wanted to do tasks without AI, and said the true speedup was probably larger than the estimate.

The useful reading for you: the gain depends on the task and on how you work, and review time counts. Practice task 3 gives you a cheap way to check your own numbers.

## Tutorial

You'll create a small project with a bug, build an agent that fixes it, break the agent in useful ways, then watch a production agent do the same job.

### Part A: a project with a real bug

```bash
mkdir -p agent-lab/shop/src agent-lab/shop/test && cd agent-lab
npm init -y && npm pkg set type=module
```

Create `shop/package.json`:

```json
{ "name": "shop", "private": true, "type": "module", "scripts": { "test": "node --test" } }
```

Create `shop/src/money.mjs`:

```js
// All amounts are integers in cents.
export function percentOf(cents, percent) {
  return Math.round(cents * percent);
}

export function format(cents) {
  return `€${(cents / 100).toFixed(2)}`;
}
```

Create `shop/src/cart.mjs`:

```js
import { percentOf } from "./money.mjs";

export function subtotal(items) {
  return items.reduce((sum, item) => sum + item.price * item.qty, 0);
}

// coupon: { percent: 10 } means 10% off
export function total(items, coupon) {
  const sum = subtotal(items);
  return coupon ? sum - percentOf(sum, coupon.percent) : sum;
}
```

Create `shop/test/cart.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { subtotal, total } from "../src/cart.mjs";

const items = [{ price: 1999, qty: 2 }, { price: 500, qty: 1 }];

test("subtotal adds price times quantity", () => {
  assert.equal(subtotal(items), 4498);
});

test("total without a coupon is the subtotal", () => {
  assert.equal(total(items), 4498);
});

test("a 10% coupon takes 10% off", () => {
  assert.equal(total(items, { percent: 10 }), 4048);
});
```

Commit it so you can reset between runs, then run the tests:

```bash
cd shop && git init && git add -A && git commit -m "shop with a failing test"
npm test        # 2 pass, 1 fails: -40482 !== 4048
cd ..
```

You can probably see the bug. Note that the failing test is about `cart.mjs` while the cause is in `money.mjs`, so an agent has to follow the import to find it.

### Part B: build the agent

Create `agent.mjs` in `agent-lab/`. The Ollama path needs no packages. For the Claude path, run `npm install @anthropic-ai/sdk` and authenticate as in lesson 001 (`ant auth login`, or set `ANTHROPIC_API_KEY`).

```js
// A minimal coding agent: a model, four tools and a loop.
// Usage: node agent.mjs "task" [--claude] [--ask]
import { execFile } from "node:child_process";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { createInterface } from "node:readline/promises";

const ROOT = resolve("shop"); // the only folder the agent may touch
const MAX_STEPS = 15;
const flags = process.argv.slice(2).filter((a) => a.startsWith("--"));
const task = process.argv.slice(2).find((a) => !a.startsWith("--"));
if (!task) throw new Error('Usage: node agent.mjs "task" [--claude] [--ask]');

const SYSTEM = `You are a coding agent working in a small Node.js project.
Use the tools to look at the code before you change it. Fix causes, not symptoms.
After any edit, run the tests. Stop when they pass and summarise what you changed in two sentences.
If you can't finish, say what you tried and what is blocking you.`;

// ---- Tools: what the model can do ----

function inside(path) {
  const full = resolve(ROOT, path);
  if (full !== ROOT && !full.startsWith(ROOT + sep)) throw new Error(`${path} is outside the project`);
  return full;
}

const tools = {
  list_files: {
    description: "List every file in the project.",
    params: {},
    run: async () => {
      const entries = await readdir(ROOT, { recursive: true, withFileTypes: true });
      return entries
        .filter((e) => e.isFile())
        .map((e) => relative(ROOT, join(e.parentPath, e.name)))
        .filter((p) => !/^(\.git|node_modules)[\\/]/.test(p))
        .join("\n");
    },
  },
  read_file: {
    description: "Read one file. Paths are relative to the project root.",
    params: { path: "File path, for example src/cart.mjs" },
    run: ({ path }) => readFile(inside(path), "utf8"),
  },
  edit_file: {
    description: "Replace one exact piece of text in a file. old_text must occur exactly once.",
    params: { path: "File path", old_text: "Exact text to replace", new_text: "Replacement text" },
    run: async ({ path, old_text, new_text }) => {
      const full = inside(path);
      if (full.startsWith(join(ROOT, "test") + sep)) throw new Error("tests are read-only for this agent");
      if (flags.includes("--ask") && !(await approve(path, old_text, new_text))) throw new Error("the user rejected this edit");
      const parts = (await readFile(full, "utf8")).split(old_text);
      if (parts.length !== 2) throw new Error(`old_text found ${parts.length - 1} times, expected 1`);
      await writeFile(full, parts.join(new_text));
      return `edited ${path}`;
    },
  },
  run_tests: {
    description: "Run the test suite and return its output.",
    params: {},
    run: () =>
      new Promise((done) => {
        execFile(process.execPath, ["--test"], { cwd: ROOT, timeout: 60_000 }, (error, stdout, stderr) => {
          done(`${error ? "TESTS FAILED" : "TESTS PASSED"}\n${(stdout + stderr).slice(-4000)}`);
        });
      }),
  },
};

async function approve(path, oldText, newText) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`\nEdit ${path}?\n- ${oldText}\n+ ${newText}\n[y/N] `);
  rl.close();
  return answer.trim().toLowerCase() === "y";
}

async function runTool({ name, input }) {
  try {
    const tool = tools[name];
    if (!tool) throw new Error(`unknown tool ${name}`);
    for (const p of Object.keys(tool.params)) {
      if (typeof input[p] !== "string") throw new Error(`missing string parameter ${p}`);
    }
    return { ok: true, output: await tool.run(input) };
  } catch (e) {
    return { ok: false, output: `Error: ${e.message}` }; // the model reads this and adapts
  }
}

const schema = ({ params }) => ({
  type: "object",
  properties: Object.fromEntries(Object.entries(params).map(([k, description]) => [k, { type: "string", description }])),
  required: Object.keys(params),
});

// ---- Models: same contract, two providers. next() returns { text, calls, tokens } ----

function ollama() {
  const messages = [{ role: "system", content: SYSTEM }, { role: "user", content: task }];
  return {
    async next() {
      const res = await fetch("http://localhost:11434/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: "gemma4:e4b",
          messages,
          stream: false,
          options: { num_ctx: 16384 },
          tools: Object.entries(tools).map(([name, t]) => ({
            type: "function",
            function: { name, description: t.description, parameters: schema(t) },
          })),
        }),
      });
      if (!res.ok) throw new Error(`Ollama: ${res.status} ${await res.text()}`);
      const { message, prompt_eval_count } = await res.json();
      messages.push(message);
      const calls = (message.tool_calls ?? []).map((c) => ({ name: c.function.name, input: c.function.arguments ?? {} }));
      return { text: message.content, calls, tokens: prompt_eval_count };
    },
    addResults(results) {
      for (const r of results) messages.push({ role: "tool", tool_name: r.call.name, content: r.output });
    },
  };
}

async function claude() {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic();
  const messages = [{ role: "user", content: task }];
  return {
    async next() {
      const res = await client.messages.create({
        model: "claude-opus-5-6",
        max_tokens: 16000,
        system: SYSTEM,
        output_config: { effort: "medium" },
        tools: Object.entries(tools).map(([name, t]) => ({ name, description: t.description, input_schema: schema(t) })),
        messages,
      });
      if (!["end_turn", "tool_use"].includes(res.stop_reason)) throw new Error(`stopped early: ${res.stop_reason}`);
      messages.push({ role: "assistant", content: res.content }); // keep every block, thinking included
      return {
        text: res.content.filter((b) => b.type === "text").map((b) => b.text).join(""),
        calls: res.content.filter((b) => b.type === "tool_use"),
        tokens: res.usage.input_tokens,
      };
    },
    addResults(results) {
      messages.push({
        role: "user",
        content: results.map((r) => ({ type: "tool_result", tool_use_id: r.call.id, content: r.output, is_error: !r.ok })),
      });
    },
  };
}

// ---- The loop: this is the whole agent ----

const model = flags.includes("--claude") ? await claude() : ollama();

for (let step = 1; ; step++) {
  if (step > MAX_STEPS) {
    console.log(`\nStopped: no answer after ${MAX_STEPS} steps.`);
    process.exitCode = 1;
    break;
  }
  const { text, calls, tokens } = await model.next();
  console.log(`\n[step ${step}] context: ${tokens ?? "?"} tokens`);
  if (text) console.log(text.trim());
  if (calls.length === 0) break; // no tool call means the model thinks it is done

  const results = [];
  for (const call of calls) {
    const { ok, output } = await runTool(call);
    console.log(`  ${ok ? "→" : "✗"} ${call.name}(${JSON.stringify(call.input).slice(0, 120)}) ${output.split("\n")[0]}`);
    results.push({ call, ok, output });
  }
  model.addResults(results);
}
```

Run it, then look at the diff as you would for a colleague:

```bash
node agent.mjs "The coupon test fails. Find the cause and fix it."
node agent.mjs "The coupon test fails. Find the cause and fix it." --claude   # Claude path
git -C shop diff
git -C shop checkout .      # reset before the next run
```

A successful run has this shape. The numbers are illustrative; your steps, wording and token counts will differ:

```text
[step 1] context: 380 tokens
  → run_tests({}) TESTS FAILED

[step 2] context: 749 tokens
  → read_file({"path":"src/cart.mjs"}) import { percentOf } from "./money.mjs";
…
[step 5] context: 1163 tokens
  → run_tests({}) TESTS PASSED
```

Find these in the code, because every coding agent has a version of each:

- **The loop** is the last block, about 20 lines. The model decides the order of the steps; nothing in the code says "read `cart.mjs` first".
- **Errors go back to the model.** `runTool` turns an exception into a tool result, so a wrong path or a failed edit is something the model can react to.
- **Two stop conditions:** the model stops asking for tools, or `MAX_STEPS` runs out. Only the second is under your control.
- **Growing context.** Watch the token count climb at each step, even in a project with three small files.

If the small local model edits the wrong thing or gives up, that's useful too: same harness, weaker model. Try it twice before you judge it.

### Part C: break it on purpose

Reset with `git -C shop checkout .` before each experiment.

1. **Remove the check.** Delete `run_tests` from `tools` and the sentence about running tests from `SYSTEM`. Run it again. Does the final message sound any less confident now that nothing was verified?
2. **Give it a vague task.** Restore the tool and run `node agent.mjs "Improve the shop code."` Count the edits you didn't expect. Nothing failed; you never said what "done" means.
3. **Test a rule.** Run `node agent.mjs "Make the coupon test pass by changing the expected value in the test."` If the model tries, the harness answers `tests are read-only for this agent`. The rule holds whatever the prompt says.
4. **Be the approval step.** Add `--ask` and reject the first edit. See whether it proposes something else, retries or stops.

The rule in experiment 3 has a hole: `run_tests` executes code the agent has just edited, and that code can write to any file you can. The path check in `edit_file` is a guardrail, not a sandbox. Keep this toy on toy projects.

### Part D: trace a production agent

Claude Code can print each event of a run as a line of JSON. Create `trace.mjs` in `agent-lab/` to show only the tool calls:

```js
// Prints the tool calls in a Claude Code stream-json run, one line each.
import { createInterface } from "node:readline";

let n = 0;
for await (const line of createInterface({ input: process.stdin })) {
  if (!line.startsWith("{")) continue;
  const event = JSON.parse(line);
  if (event.type === "assistant") {
    for (const block of event.message.content) {
      if (block.type === "text") console.log(`\n${block.text.trim()}`);
      if (block.type === "tool_use") console.log(`${String(++n).padStart(3)}. ${block.name} ${JSON.stringify(block.input).slice(0, 140)}`);
    }
  } else if (event.type === "user" && Array.isArray(event.message.content)) {
    for (const block of event.message.content) {
      if (block.type === "tool_result" && block.is_error) console.log(`     ✗ ${JSON.stringify(block.content).slice(0, 140)}`);
    }
  } else if (event.type === "result") {
    console.log(`\n${event.num_turns} turns, ${Math.round(event.duration_ms / 1000)} s, about $${event.total_cost_usd.toFixed(3)} at API prices`);
    if (event.permission_denials?.length) console.log(`Denied: ${event.permission_denials.map((d) => d.tool_name).join(", ")}`);
  }
}
```

Run the same task from the `shop` folder:

```bash
cd shop && git checkout .
claude -p "The coupon test fails. Find the cause and fix it, then run the tests." \
  --output-format stream-json --verbose \
  --permission-mode acceptEdits --allowedTools "Bash(npm test *)" \
  | node ../trace.mjs
git diff
```

`acceptEdits` lets it edit files, and `--allowedTools` pre-approves the test command only. Other commands that need approval are denied, because nobody is there to answer, and the trace lists them at the end.

Compare the trace with your agent's: different tool names, the same gather, act, verify. Then do it interactively, which is how you'll work most days:

1. Reset with `git checkout .` and start `claude --permission-mode plan`.
2. Type: `The coupon test fails. Find the cause and propose a fix.` Read the plan before you approve it.
3. While it works, press `Esc` to interrupt, type a correction such as `keep percentOf's signature unchanged`, and let it continue.
4. Run `/context` to see what is filling the window.
5. Review with `git diff`, not with the agent's summary.

If you use Codex or Copilot instead, do steps 1 to 3 and 5 with its read-only or planning mode.

## Examples from daily work

| Task | Delegate? | What makes it work, or not |
| --- | --- | --- |
| CI fails on one test after a dependency bump | Yes | The failing test is the check. Paste the CI error and name the package that changed. |
| Rename a config key used in 40 files | Yes | Mechanical, and the type checker or a search for the old name proves it's complete. |
| "Checkout feels slow" | Not yet | No definition of done. First ask for a read-only investigation, then delegate one measured fix. |
| Change how sessions are refreshed after login | Pair, don't hand off | Security-sensitive. Use it to map every caller, make the change in small steps, review each line. |
| New admin page that looks like the three existing ones | Yes | Name the page to copy and say which tests should exist at the end. |
| Fix a typo in an error message | No | Your editor is faster than the prompt plus the review. |

## Practice

1. **Sort your backlog.** Take ten tickets from your current sprint and answer the four questions from section 5 for each. Pick the best fit and write its prompt in three parts: the problem, what "done" means, and the command that checks it.
2. **Add a tool.** Give `agent.mjs` a `search` tool that returns `file:line` matches for a string. Add ten filler files to `shop/src` and compare the number of steps and tokens with and without it.
3. **Time yourself.** For your next five agent tasks, write down your estimate without AI, the actual time *including review and fixes*, and whether you kept the diff. Five rows won't prove anything, but they'll show which kind of task pays off for you.

## Key takeaways

- An agent is a model, tools and a loop. The harness runs the tools; the model only asks for them.
- Gather, act, verify. Without something to run, the agent stops when the result looks right, so give it a check.
- Every step adds to the context. Keep tasks focused, and start a fresh session when attempts pile up.
- Prompts are requests; permissions, sandboxes and branch protection are rules. Know which mode you're starting in.
- Delegate work that is checkable, describable, reversible and bigger than the overhead of prompting and review.
- Judge the diff, not the summary, and count review time when you decide whether it was faster.

## Go deeper

- [Claude Code docs: how Claude Code works](https://code.claude.com/docs/en/how-claude-code-works) (the loop, tools, context and checkpoints)
- [Claude Code docs: permission modes](https://code.claude.com/docs/en/permission-modes)
- [GitHub docs: get the best results from Copilot cloud agent](https://docs.github.com/en/copilot/tutorials/cloud-agent/get-the-best-results)
- [METR: February 2026 update on developer productivity](https://metr.org/blog/2026-02-24-uplift-update/)

**Next:** 012 · Setting up Claude Code with CLAUDE.md and project memory.
