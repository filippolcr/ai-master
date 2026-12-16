---
title: "005 · Your AI tool map: chat, IDE, CLI agents, APIs"
description: The four shapes AI tools come in, what each one can see and do, and a simple rule for picking the right one for a given task, tried on the same real task in all four.
sidebar:
  order: 5
  label: "005 · Your AI tool map"
---

**Module:** 1. Foundations · **Time:** about 40 minutes · **You'll need:** a git repository with a small uncommitted change, Node.js 20+, any AI chat app, and optionally Claude Code (or another CLI agent), an Anthropic Console account, or Ollama with `gemma4:e4b` from lesson 002 for the no-account path.

## Why this matters for your job

Most developers use one AI tool for everything: usually a chat tab, sometimes an IDE assistant. Then they paste 400 lines of code into a chat and get an answer that ignores the other 40 files, or they let an agent loose on a one-line question and wait two minutes for it. The tools are not interchangeable. They differ in what they can **see**, what they can **do**, and **who drives the loop**. Once you can place a task on that map, you pick the right tool in seconds, and later in this course you will know where each technique (prompting, CLAUDE.md, tool use, RAG, MCP) plugs in.

> **Snapshot date:** product names, install commands and availability below were checked on the vendors' official pages in **mid-December 2026**. This market changes monthly; the four categories are the stable part.

## Explanation

### 1. Three questions that define any AI tool

Under the hood every tool in this lesson calls an LLM like the ones in lessons 001 to 003. What changes is the harness around it. Ask three questions:

1. **What can it see?** Only what you paste? The file open in your editor? Your whole repository, your shell, your browser, your ticket tracker?
2. **What can it do?** Only write text back to you? Suggest an edit you accept? Edit files, run commands and tests, open pull requests?
3. **Who drives the loop?** You, turn by turn? Or the tool, which plans, acts, reads the result and acts again until it decides it is done (an **agent**)?

More visibility and more autonomy mean more useful work per prompt, and also more risk and more need for review. Picking a tool is picking a point on that trade-off.

### 2. Chat apps: you are the integration

Examples: Claude (web, desktop and mobile apps), ChatGPT, Gemini, Microsoft Copilot.

- **Sees:** what you type, paste or upload, plus whatever connectors you have enabled (Google Drive, GitHub, Slack and similar), plus web search.
- **Does:** writes text, code blocks, documents and small interactive artifacts. Many chat apps can also run code in a sandbox to analyse a file you uploaded.
- **Loop:** you drive. You copy code in, copy answers out, and decide what to do next.

Best for: thinking out loud, explaining a concept, drafting a document or email, analysing a log or CSV you upload, reviewing a design idea before you touch code. Weak at anything that depends on code it hasn't seen, because you are the one choosing what to paste, and you will forget something.

### 3. IDE assistants: the editor is the context

Examples: GitHub Copilot in VS Code, JetBrains IDEs and others; Cursor; the Claude Code extensions for VS Code and JetBrains.

These come in three modes, often in the same product:

- **Completions:** ghost text as you type. Sees the current file and some neighbours. Fast, cheap, low risk, small scope.
- **Inline edit and chat:** select code, ask for a change, review a diff. Sees your selection, open files, and whatever files it decides to search.
- **Agent mode:** the assistant plans a multi-file change, edits files and runs terminal commands inside the editor, asking for approval on risky steps.

Best for: work you want to watch closely while it happens, with your normal diff view, debugger and test runner one click away.

### 4. CLI and cloud agents: the repository is the context

Examples, with install commands from each vendor's docs:

| Agent | Install | Sign-in |
| --- | --- | --- |
| Claude Code | `curl -fsSL https://claude.ai/install.sh \| bash` (also Homebrew, WinGet, Windows PowerShell) | Claude Pro, Max, Ultra, Team or Enterprise plan, or a Console API account |
| OpenAI Codex CLI (open source, Apache-2.0) | `npm install -g @openai/codex` (or the install script / Homebrew) | ChatGPT plan or API key |
| GitHub Copilot CLI | see GitHub's "Installing Copilot CLI" page; run `copilot` | Any Copilot plan (org policy must allow it) |

A note on churn: Google's Gemini CLI stopped serving consumer plans on 18 June 2026 and individual users were moved to its successor, Antigravity CLI. It still works with paid API keys and enterprise licences. Expect this kind of reshuffle every few months, which is one more reason to learn the categories rather than one product.

What makes this category different:

- **Sees:** your whole working directory. It searches and reads files itself, runs `git log`, reads test output. It also reads project instruction files such as `CLAUDE.md` (lesson 012).
- **Does:** edits files, runs shell commands, tests and builds, commits, and with integrations opens PRs. Permission modes decide which actions need your approval.
- **Loop:** the agent drives. You give a goal, it explores, plans, acts and verifies, and you review the result (lesson 011 goes deep on how this loop works).

Most of these agents also run **headless**: one command, no interactive session, output on stdout. That turns them into a building block for scripts and CI. Claude Code's `-p` flag, for example, reads stdin, so `git diff main | claude -p "..."` works like any other Unix filter. And most also have **cloud** versions (Claude Code on the web, Codex cloud, Copilot coding agent) where the agent runs in a sandbox on the vendor's infrastructure and keeps going after you close your laptop.

Best for: tasks that span many files, need running code to verify, or that you want to hand off and review later as a diff.

### 5. APIs and SDKs: you build the tool

Examples: the Claude API with `@anthropic-ai/sdk`, the OpenAI API, Gemini API, open-weight models through Ollama or a cloud host.

- **Sees:** exactly what your code sends. Nothing more. The model is stateless (lesson 001).
- **Does:** exactly what your code lets it do: return text, return JSON matching a schema, or call tools you define (module 4).
- **Loop:** your code drives.

Best for: anything repeatable that should run without you: classifying tickets, summarising every failed CI run, a feature inside your product. It is also the only option where you control cost, data flow and output format precisely. In between sits the **agent SDK** level (Claude Agent SDK, and the headless CLIs above): an agent loop you embed in your own program instead of building one from scratch.

### 6. The connective tissue: MCP

The **Model Context Protocol** (MCP) is an open standard for plugging tools and data sources into AI applications. An MCP server for Jira, Postgres, Sentry or your internal API works in any MCP-capable client: Claude's apps, Claude Code, Copilot, Cursor, Codex and many more. Anthropic created it in 2024 and donated it to the Linux Foundation's Agentic AI Foundation in December 2025, so it is now vendor-neutral.

For your map this means: the "what can it see" column is no longer fixed by the vendor. You can extend a chat app or a CLI agent with the same connector. Lessons 033 and 034 cover how MCP works and how to build your own server.

### 7. A rule for picking the tool

Ask, in order:

1. **Does it need to run without me, repeatedly?** Use the API (or a headless agent in a script or CI).
2. **Does it need to read or change more than a couple of files, or run code to check itself?** Use a CLI agent, or agent mode in your IDE if you want to watch.
3. **Is it a small change in the code I'm looking at right now?** Use the IDE assistant.
4. **Is it thinking, writing or analysis, not a change to the repo?** Use chat.

Two cross-cutting checks before you pick: **data policy** (is your company allowed to send this code or this customer data to that vendor, on that plan?) and **cost model** (a flat subscription seat vs pay-per-token API, lesson 003). A tool that is right technically but not approved by your company is the wrong tool.

## Tutorial

You'll do the same task in all four categories: **explain an uncommitted change and flag risks**. Then you'll compare what each tool saw and how much of the work you did yourself.

Make a small real change in a repository you know: rename a function, change a default value, add a parameter. Don't commit it. Check that `git diff` shows it.

### Part A: chat (no install)

1. Run `git diff` and copy the output.
2. Open any chat app and send:

   ```text
   Here is an uncommitted git diff from my project. Explain in 3 bullets what it changes,
   then list any risks: callers that might break, tests that should change, edge cases.
   Say "I can't tell from the diff" where you lack context.

   <paste the diff>
   ```

3. Note: did it ask about, or guess about, code it couldn't see (callers, tests)? That gap is the limit of chat.

### Part B: IDE assistant

1. Open the changed file in your editor with your AI assistant (Copilot, Cursor, or the Claude Code extension).
2. Open its chat panel and ask the same question, phrased for the editor: *"Explain my uncommitted changes in this repo and list risks, including callers of anything I changed."*
3. Note which files it opened or searched on its own. Most IDE assistants show this in the chat as "read file" or "searched" steps.

### Part C: CLI agent

With Claude Code installed and signed in, from the repository root:

```bash
# 1. Headless, as a Unix filter: the agent only sees the piped diff plus what it chooses to read
git diff | claude -p "Explain this diff in 3 bullets, then list risks: callers that may break, tests to update, edge cases."

# 2. Interactive: let it explore the repo itself
claude
```

In the interactive session, type:

```text
Review my uncommitted changes. Find every caller of anything I changed and tell me
which ones could break. Don't edit any files.
```

Watch the steps it takes: `git diff`, searching for the symbol, opening caller files, maybe reading tests. That is the agent driving the loop. Quit with `/exit`.

If you use another agent instead, the equivalent is `codex` (Codex CLI) or `copilot` (Copilot CLI) in the same directory with the same prompt.

### Part D: API (your own tool)

Now turn the task into a reusable command. Set up a scratch project:

```bash
mkdir diff-explainer && cd diff-explainer
npm init -y && npm pkg set type=module
npm install @anthropic-ai/sdk
```

Create `explain-diff.mjs`:

```js
import Anthropic from "@anthropic-ai/sdk";

// Read the diff from stdin: `git diff | node explain-diff.mjs`
let diff = "";
for await (const chunk of process.stdin) diff += chunk;
if (!diff.trim()) {
  console.error("No diff on stdin. Usage: git diff | node explain-diff.mjs");
  process.exit(1);
}

const system = `You review git diffs for a senior developer.
Reply with: 3 bullets on what changed, then a "Risks" list.
Only claim what the diff shows. Where you would need to see other files, say so.`;

const prompt = `<diff>\n${diff}\n</diff>`;

if (process.env.USE_OLLAMA) {
  // No-account path: a local model through Ollama (lesson 002)
  const res = await fetch("http://localhost:11434/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "gemma4:e4b",
      messages: [
        { role: "system", content: system },
        { role: "user", content: prompt },
      ],
      stream: false,
    }),
  });
  console.log((await res.json()).message.content);
} else {
  const client = new Anthropic(); // uses ant auth login or ANTHROPIC_API_KEY
  const res = await client.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 2000,
    output_config: { effort: "low" },
    system,
    messages: [{ role: "user", content: prompt }],
  });
  console.log(res.content.filter((b) => b.type === "text").map((b) => b.text).join(""));
  console.error(`\n[${res.usage.input_tokens} in / ${res.usage.output_tokens} out tokens]`);
}
```

Run it from your repository (adjust the path to the script):

```bash
git diff | node ../diff-explainer/explain-diff.mjs
# or, with no account:
git diff | USE_OLLAMA=1 node ../diff-explainer/explain-diff.mjs
```

A typical small diff costs well under a cent on the API. You now have a tool you could put in a git hook or a CI step, something none of the other three categories gives you by default. Notice what it *can't* do: it sees only the diff, exactly like the chat in part A, because you didn't give it any way to read other files. Giving it that ability is tool use (lesson 021), and at that point you are building an agent.

### Compare

Fill in this table from what you saw:

| | Chat | IDE | CLI agent | API script |
| --- | --- | --- | --- | --- |
| What it could see | | | | |
| Did it find callers on its own? | | | | |
| Your effort (copying, prompting) | | | | |
| Time to answer | | | | |
| Could it run unattended? | | | | |

## Examples from daily work

| Task | Best fit | Why |
| --- | --- | --- |
| "What's the difference between optimistic and pessimistic locking, for our case?" | Chat | Concept and reasoning, no repo access needed |
| Rename a prop in the component you're editing and fix the two usages in the same file | IDE inline edit | Small, local, you watch the diff |
| "Upgrade this service from Express 4 to 5 and get the tests green" | CLI agent (or cloud agent to review later) | Many files, needs to run tests to verify |
| Post a plain-English summary on every PR that touches the billing module | API or headless agent in CI | Repeatable, runs without you |
| Turn a 3,000-line production log into a timeline of the incident | Chat with file upload, or CLI agent if the log is on disk | Analysis, not a code change; pick the one that already has the file |
| Triage 40 Sentry errors and open tickets for the real ones | CLI agent with Sentry and Jira MCP servers | Needs external data and actions; MCP gives it both |

## Practice

1. List the AI tools you used in the last two weeks. For each, write one task you used it for and place it on the map (chat, IDE, CLI agent, API). Find one task where you used the wrong category and say which one would have been better.
2. Find out your company's rules: which AI tools and plans are approved for company code, and which data must never leave. If there are no rules, write down the three questions you would ask your security team. (Lessons 041 and 052 cover data handling and AI policy in depth.)
3. Turn one repetitive thing you do weekly into a one-line headless command or a small API script, like `explain-diff.mjs`. Keep it; it's the first entry in the prompt library you'll build in lesson 010.

## Key takeaways

- Every AI tool is the same kind of model inside a different harness. Compare tools by what they can see, what they can do, and who drives the loop.
- Chat: you are the integration. Best for thinking, writing and analysis.
- IDE assistants: best for small and medium changes you want to watch, with completions, inline edits and an agent mode.
- CLI and cloud agents: best for multi-file work that needs running code to verify, and for handing off a task to review later. Most also run headless for scripts and CI.
- APIs: best for anything repeatable or inside a product, with full control over cost, data and output format.
- MCP lets you extend what any of these tools can see and do with the same connectors. Check your company's data policy before you pick any of them.

## Go deeper

- [Claude Code docs: platforms and integrations](https://code.claude.com/docs/en/platforms) (CLI, desktop, IDE, web and mobile compared)
- [Claude Code docs: run Claude Code programmatically](https://code.claude.com/docs/en/headless) (`claude -p`, piping, JSON output)
- [Model Context Protocol: introduction](https://modelcontextprotocol.io/docs/getting-started/intro)
- [GitHub Docs: about GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/use-copilot-cli/overview)

**Next:** 006 · Anatomy of a good prompt.
