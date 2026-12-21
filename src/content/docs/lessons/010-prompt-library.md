---
title: "010 · Build your personal prompt library"
description: Turn the prompts that work into versioned, tested Markdown files you can run from the terminal and reuse as Claude Code skills or Copilot prompt files.
sidebar:
  order: 10
  label: "010 · Prompt library"
---

**Module:** 2. Prompting & context · **Time:** about 40 minutes · **You'll need:** Node.js 20+, git, Ollama with `gemma4:e4b` from lesson 002 for the no-account path, optionally an Anthropic Console account for the Claude path, and Claude Code for Part D.

## Why this matters for your job

By now you have written a few prompts that work well: a commit message prompt, an "explain this stack trace" prompt, the template from lesson 006. Most developers keep these in chat history, which means retyping them from memory, getting a worse version, and never knowing whether last week's tweak made things better or worse. A prompt library fixes that. It's the same move as turning a shell one-liner you keep retyping into a script in `~/bin`: write it once, give it a name, put it in git, and run it in one command from wherever you work. Module 2 ends here because this is where the prompting skills from lessons 006 to 009 become something you keep.

## Explanation

### 1. What belongs in a library

Not every prompt. The rule from lesson 006 applies: anything you'll run **more than twice** or hand to an agent. In practice a developer's library has three kinds of entries:

| Kind | Example | How you run it |
| --- | --- | --- |
| **Task prompts** | commit message from a diff, PR description, explain an error, write test cases from a spec | With fresh input each time |
| **Review checklists** | "review this diff for our security rules", "check this migration is safe to run online" | On a diff or file, often before you push |
| **Context blocks** | your stack and conventions, the team's definition of done, the glossary of your domain | Pasted into other prompts or kept in `CLAUDE.md` (lesson 012) |

Start small. Five prompts you actually use beat fifty you collected from a "best prompts" list. Other people's prompts are written for their stack, their tone and their model; treat them as ideas, not entries.

### 2. One prompt, one plain text file

A good library entry is a **Markdown file with a small frontmatter header and named placeholders**:

```md
---
name: commit-message
description: Conventional Commits message for a diff
version: 1
inputs: diff, ticket?
---
<context>…your conventions…</context>
<input><diff>{{diff}}</diff></input>
<instructions>…</instructions>
<output_format>…</output_format>
```

Why this shape:

- **Plain text survives tool changes.** Chat apps, IDEs and agents come and go; a `.md` file can be pasted into any of them, read by any script and diffed in git.
- **The body is the lesson 006 template.** Context, input, instructions and output format, in XML-style tags, with the long material above the instructions.
- **Named placeholders make inputs explicit.** `{{diff}}` says what the prompt needs. A runner can refuse to run when a required input is missing instead of sending a prompt with a hole in it. A trailing `?` marks optional inputs.
- **`description` and `version` are for you.** The description is what you search when you can't remember the name. The version tells you which wording produced which output.

### 3. Test a prompt like code

Lesson 006 said a prompt that worked once on one input hasn't been tested. A library makes testing cheap because each prompt can sit next to:

- **Fixtures:** 3 to 10 real inputs, including awkward ones (a docs-only diff, a diff that mixes two changes, an error with no stack trace).
- **Checks:** simple, mechanical rules the output must follow, the kind you can write as a regex: "subject is 72 characters or fewer", "no code fence", "starts with a Conventional Commits type".

Checks catch format regressions; they can't tell you whether the summary is *good*. So you also **save every output** and read it, and when you change the prompt you compare the new outputs with the old ones. That's the whole loop: change one thing, bump the version, run the fixtures, read the diff. Lessons 038 and 039 grow this into proper evals with graders.

Rerun the tests when you change the **model**, too. A prompt is tuned to the model it was tested on, and a new model often follows instructions more literally, or adds things you never had to forbid before.

### 4. One source, several places to run it

You'll want the same prompt in different tools. Keep the Markdown file in your library as the source and copy it into each tool's format:

| Tool | Where the file goes | Placeholders | How you run it |
| --- | --- | --- | --- |
| **Your runner** (this lesson) | `prompts/<name>.md` | `{{name}}` | `node prompt.mjs run <name> --diff=…` |
| **Claude Code skill** | `~/.claude/skills/<name>/SKILL.md` (personal) or `.claude/skills/<name>/SKILL.md` (repo) | `$ARGUMENTS`, `$0`, `$1`, or named via `arguments:`; `` !`cmd` `` injects a command's output | `/<name>` |
| **GitHub Copilot in VS Code** | `.github/prompts/<name>.prompt.md` (workspace) or your user profile | `${input:name}`, `${selection}` | `/<name>` in chat |
| **Chat apps** | A project's instructions, or paste it | Fill in by hand | Paste |

Claude Code merged its old custom commands into **skills**: `.claude/commands/<name>.md` still works, but new entries should be `.claude/skills/<name>/SKILL.md`. A skill's `description` also lets Claude load it on its own when it looks relevant; set `disable-model-invocation: true` for prompts you only want to run yourself, like a commit message.

### 5. Keep it healthy

- **Name by job, not by technique.** `explain-error`, not `cot-debug-v2`.
- **Change one thing at a time** and bump `version`, so a run's outputs map to one wording.
- **No secrets, no customer data in prompts or fixtures.** The library goes in git; use made-up but realistic inputs, like the diffs in this lesson.
- **Prune.** If you haven't run an entry in a month, delete it. Git remembers.
- **Share what the team repeats.** A personal prompt that three colleagues ask you for belongs in the repo, as a project skill or prompt file, where code review can improve it.

## Tutorial

You'll build a small library with two prompts, a runner that fills placeholders and calls a model, a test command with fixtures and checks, and then turn one prompt into a Claude Code skill.

### Part A: the library layout

```bash
mkdir prompt-library && cd prompt-library
git init
npm init -y && npm pkg set type=module
mkdir -p prompts/fixtures/commit-message/{null-check,rename-env,docs-typo}
echo "runs/" > .gitignore
```

For the Claude path, also run `npm install @anthropic-ai/sdk` and authenticate as in lesson 001 (`ant auth login`, or set `ANTHROPIC_API_KEY`).

Create `prompts/commit-message.md`:

```md
---
name: commit-message
description: Conventional Commits message for a diff
version: 1
inputs: diff, ticket?
---
<context>
I work on a TypeScript monorepo. We use Conventional Commits: the subject is
"type(scope): summary", where type is one of feat, fix, refactor, perf, test,
docs, build, ci, chore, and scope is the package or folder that changed.
The subject line shows up in `git log --oneline` and in our generated changelog,
so it must be short and say what changed for a reader, not which files moved.
</context>

<input>
<diff>
{{diff}}
</diff>
<ticket>{{ticket}}</ticket>
</input>

<instructions>
Write the commit message for this diff.
- Subject: imperative mood ("add", not "added"), lowercase after the colon,
  72 characters or fewer, no trailing period.
- Add a body only if the diff needs a "why" that the subject can't carry.
  Separate it from the subject with one blank line and wrap it at 72 characters.
- If a ticket is provided, end with a footer line "Refs: <ticket>".
- If the diff mixes unrelated changes, still write one message, and add a body
  line suggesting how to split the commit.
</instructions>

<output_format>
Only the commit message, ready for `git commit -F -`. No code fence, no
explanation before or after.
</output_format>
```

Create `prompts/explain-error.md`:

```md
---
name: explain-error
description: Ranked hypotheses for an error or stack trace
version: 1
inputs: error, code?
---
<context>
Node.js 22 and TypeScript services, PostgreSQL, deployed in containers.
I'm the developer on call; I need where to look first, not a lecture.
</context>

<input>
<error>
{{error}}
</error>
<code>
{{code}}
</code>
</input>

<instructions>
Explain what this error means and list the most likely causes, most likely
first, with the one check that confirms or rules out each cause.
Say which facts you're inferring and which come from the error text.
If the code isn't provided, say what code you'd want to see.
</instructions>

<output_format>
Markdown, under 200 words: one sentence on what the error means, then a
numbered list "cause → how to check".
</output_format>
```

### Part B: the runner

Create `prompt.mjs` in the project root. It has no dependencies except the optional Claude SDK:

```js
// A small prompt library runner. Prompts live in ./prompts as Markdown files.
// Usage:
//   node prompt.mjs list
//   node prompt.mjs show <name> --input=value       print the filled prompt, no model call
//   node prompt.mjs run  <name> --input=value       run it (add --claude for the Claude API)
//   node prompt.mjs test <name>                     run every fixture and its checks
// Input values: --diff="text", --diff=@path/to/file, or --diff=- to read stdin.

import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = fileURLToPath(new URL("./prompts/", import.meta.url));

// ---- Loading and filling prompts ----

function parsePrompt(text, file) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!m) throw new Error(`${file}: missing --- frontmatter ---`);
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  const inputs = (meta.inputs ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => ({ name: s.replace(/\?$/, ""), optional: s.endsWith("?") }));
  return { meta, inputs, body: m[2] };
}

async function loadPrompt(name) {
  const file = join(DIR, `${name}.md`);
  return parsePrompt(await readFile(file, "utf8"), file);
}

function fill(prompt, values) {
  const declared = new Set(prompt.inputs.map((i) => i.name));
  const missing = prompt.inputs.filter((i) => !i.optional && values[i.name] === undefined);
  if (missing.length) throw new Error(`missing input: ${missing.map((i) => i.name).join(", ")}`);
  const unknown = Object.keys(values).filter((k) => !declared.has(k));
  if (unknown.length) throw new Error(`unknown input: ${unknown.join(", ")}`);
  return prompt.body
    .replace(/\{\{(\w+)\}\}/g, (_, name) => {
      if (!declared.has(name)) throw new Error(`{{${name}}} is not declared in inputs`);
      return values[name] ?? "(not provided)";
    })
    .trim();
}

// ---- Models ----

async function askOllama(prompt) {
  const res = await fetch("http://localhost:11434/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "gemma4:e4b",
      messages: [{ role: "user", content: prompt }],
      stream: false,
    }),
  });
  if (!res.ok) throw new Error(`Ollama: ${res.status} ${await res.text()}`);
  return (await res.json()).message.content;
}

let client;
async function askClaude(prompt) {
  if (!client) {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    client = new Anthropic();
  }
  const res = await client.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 2048,
    messages: [{ role: "user", content: prompt }],
    output_config: { effort: "low" },
  });
  if (res.stop_reason !== "end_turn") console.warn(`stop_reason: ${res.stop_reason}`);
  return res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
}

// ---- Checks ----

async function loadChecks(name) {
  try {
    return JSON.parse(await readFile(join(DIR, `${name}.checks.json`), "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
}

function runChecks(output, checks) {
  return checks.map((c) => {
    const found = new RegExp(c.pattern, c.flags ?? "").test(output);
    return { name: c.name, ok: found === (c.expect ?? true) };
  });
}

// ---- CLI ----

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function parseInputs(args) {
  const values = {};
  for (const arg of args) {
    const m = arg.match(/^--(\w+)=([\s\S]*)$/);
    if (!m) continue;
    const [, key, raw] = m;
    values[key] = raw === "-" ? await readStdin() : raw.startsWith("@") ? await readFile(raw.slice(1), "utf8") : raw;
  }
  return values;
}

const [command, name, ...rest] = process.argv.slice(2);
const ask = rest.includes("--claude") ? askClaude : askOllama;

async function main() {
  if (command === "list") {
    for (const f of (await readdir(DIR)).filter((f) => f.endsWith(".md")).sort()) {
      const p = parsePrompt(await readFile(join(DIR, f), "utf8"), f);
      const inputs = p.inputs.map((i) => i.name + (i.optional ? "?" : "")).join(", ");
      console.log(`${f.replace(/\.md$/, "").padEnd(18)} v${p.meta.version ?? "?"}  ${p.meta.description ?? ""}  [${inputs}]`);
    }
  } else if (command === "show" || command === "run") {
    const prompt = await loadPrompt(name);
    const filled = fill(prompt, await parseInputs(rest));
    console.log(command === "show" ? filled : (await ask(filled)).trim());
  } else if (command === "test") {
    const prompt = await loadPrompt(name);
    const checks = await loadChecks(name);
    const casesDir = join(DIR, "fixtures", name);
    const cases = (await readdir(casesDir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
    const outDir = join(DIR, "..", "runs", `${name}-v${prompt.meta.version ?? "0"}`);
    await mkdir(outDir, { recursive: true });
    let passed = 0;
    let total = 0;
    for (const c of cases) {
      const values = {};
      for (const f of await readdir(join(casesDir, c))) {
        values[f.replace(/\.[^.]+$/, "")] = await readFile(join(casesDir, c, f), "utf8");
      }
      const output = (await ask(fill(prompt, values))).trim();
      await writeFile(join(outDir, `${c}.txt`), output + "\n");
      const results = runChecks(output, checks);
      passed += results.filter((r) => r.ok).length;
      total += results.length;
      console.log(`\n--- ${c} ---\n${output}`);
      for (const r of results) console.log(`  ${r.ok ? "PASS" : "FAIL"}  ${r.name}`);
    }
    console.log(`\n${name} v${prompt.meta.version ?? "?"}: ${passed}/${total} checks passed. Outputs saved in ${outDir}`);
    process.exitCode = passed === total ? 0 : 1;
  } else {
    console.log("Usage: node prompt.mjs list | show <name> [--input=…] | run <name> [--input=…] [--claude] | test <name> [--claude]");
  }
}

main().catch((e) => {
  console.error(`error: ${e.message}`);
  process.exitCode = 1;
});
```

Try it without calling a model:

```bash
node prompt.mjs list
node prompt.mjs show explain-error --error="TypeError: Cannot read properties of undefined (reading 'id')"
node prompt.mjs show commit-message          # error: missing input: diff
```

`show` prints the exact text the model would get, which is the first thing to look at when output is off. Now run it on real work. In any repo with staged changes:

```bash
git diff --staged | node ~/prompt-library/prompt.mjs run commit-message --diff=- --ticket=ABC-123
git diff --staged | node ~/prompt-library/prompt.mjs run commit-message --diff=- --claude
```

And for an error you have in a file:

```bash
node ~/prompt-library/prompt.mjs run explain-error --error=@crash.log --code=@src/orders/sync.ts
```

### Part C: fixtures, checks and versions

Each fixture is a folder with one file per input, named after the input. Create three:

```bash
cat > prompts/fixtures/commit-message/null-check/diff.txt <<'EOF'
diff --git a/packages/billing/src/invoice.ts b/packages/billing/src/invoice.ts
index 3f2a1c4..9b7e0d2 100644
--- a/packages/billing/src/invoice.ts
+++ b/packages/billing/src/invoice.ts
@@ -41,7 +41,9 @@ export function invoiceTotal(invoice: Invoice): number {
-  return invoice.lines.reduce((sum, line) => sum + line.amount, 0);
+  // Draft invoices created before 2024 have no lines array.
+  const lines = invoice.lines ?? [];
+  return lines.reduce((sum, line) => sum + line.amount, 0);
 }
EOF

echo "BILL-431" > prompts/fixtures/commit-message/null-check/ticket.txt

cat > prompts/fixtures/commit-message/rename-env/diff.txt <<'EOF'
diff --git a/packages/api/src/config.ts b/packages/api/src/config.ts
index 1a2b3c4..5d6e7f8 100644
--- a/packages/api/src/config.ts
+++ b/packages/api/src/config.ts
@@ -3,6 +3,6 @@ export const config = {
-  dbUrl: requireEnv("DB_URL"),
+  dbUrl: requireEnv("DATABASE_URL"),
   port: Number(process.env.PORT ?? 3000),
 };
diff --git a/deploy/api.env.example b/deploy/api.env.example
index 7c8d9e0..1f2a3b4 100644
--- a/deploy/api.env.example
+++ b/deploy/api.env.example
@@ -1,2 +1,2 @@
-DB_URL=postgres://localhost:5432/app
+DATABASE_URL=postgres://localhost:5432/app
 PORT=3000
EOF

cat > prompts/fixtures/commit-message/docs-typo/diff.txt <<'EOF'
diff --git a/README.md b/README.md
index 0a1b2c3..4d5e6f7 100644
--- a/README.md
+++ b/README.md
@@ -12,7 +12,7 @@ Run the services locally:
-1. Install dependecies with `pnpm install`.
+1. Install dependencies with `pnpm install`.
 2. Start Postgres with `docker compose up -d db`.
EOF
```

Create `prompts/commit-message.checks.json`. Each check is a regex that must match (or, with `"expect": false`, must not match) the trimmed output:

```json
[
  { "name": "conventional subject", "pattern": "^(feat|fix|refactor|perf|test|docs|build|ci|chore)(\\([\\w./-]+\\))?!?: [a-z]" },
  { "name": "subject is 72 chars or fewer", "pattern": "^[^\\n]{1,72}(\\n|$)" },
  { "name": "no period at end of subject", "pattern": "^[^\\n]*\\.(\\n|$)", "expect": false },
  { "name": "blank line between subject and body", "pattern": "^[^\\n]+(\\n\\n[\\s\\S]+)?$" },
  { "name": "no code fence", "pattern": "```", "expect": false }
]
```

Run the tests:

```bash
node prompt.mjs test commit-message
node prompt.mjs test commit-message --claude
```

You get each output, PASS/FAIL per check, a total, and the outputs saved under `runs/commit-message-v1/`. The exit code is 1 when a check fails, so you can run it in a pre-commit hook or CI later.

Read the outputs, not only the score. Things to look for: a code fence or a capital letter after the colon (the checks catch those), a body on the docs-typo case that it doesn't need, a `Refs:` footer anywhere except the case that has a ticket, and a type that's wrong for the change (renaming an env var is a breaking change for whoever deploys it, which no regex will tell you). Now improve the prompt the disciplined way:

1. Commit the library as it is: `git add -A && git commit -m "prompt library v1"`.
2. Change **one** thing in `commit-message.md`, for example add to the instructions "A typo or wording fix in docs never needs a body." Set `version: 2`.
3. Run `node prompt.mjs test commit-message` again.
4. Compare: `diff -r runs/commit-message-v1 runs/commit-message-v2`.
5. Keep the change if the outputs got better, revert it if not. Either way, commit.

Run each version twice before you judge it. Outputs vary between runs (lesson 001), and a single run can make a useless change look like a fix.

### Part D: the same prompt as a Claude Code skill

Claude Code can fill the diff in itself with `` !`git diff --staged` ``, which runs before the prompt is sent and puts the command's output in its place. Create `~/.claude/skills/commit-message/SKILL.md`:

```md
---
description: Write a Conventional Commits message for the staged changes.
disable-model-invocation: true
argument-hint: "[ticket]"
---
<context>
I work on a TypeScript monorepo. We use Conventional Commits: the subject is
"type(scope): summary", where type is one of feat, fix, refactor, perf, test,
docs, build, ci, chore, and scope is the package or folder that changed.
The subject line shows up in `git log --oneline` and in our generated changelog,
so it must be short and say what changed for a reader, not which files moved.
</context>

<input>
<diff>
!`git diff --staged`
</diff>
<ticket>$ARGUMENTS</ticket>
</input>

<instructions>
Write the commit message for this diff.
- Subject: imperative mood ("add", not "added"), lowercase after the colon,
  72 characters or fewer, no trailing period.
- Add a body only if the diff needs a "why" that the subject can't carry.
  Separate it from the subject with one blank line and wrap it at 72 characters.
- If a ticket is provided, end with a footer line "Refs: <ticket>".
- If the diff mixes unrelated changes, still write one message, and add a body
  line suggesting how to split the commit.
</instructions>

<output_format>
Only the commit message. No code fence, no explanation before or after.
</output_format>
```

The context, instructions and format are copied from `prompts/commit-message.md`; only the placeholders changed. In a repo with staged changes, start `claude` and type `/commit-message ABC-123`. Without a ticket, `$ARGUMENTS` is empty and the instructions already say to skip the footer then.

If you use Copilot in VS Code too, the same context and instructions go in `.github/prompts/commit-message.prompt.md`, with `${input:ticket}` for the ticket. Prompt files don't have `!` command injection, so replace the diff block with an instruction to read the staged changes (`git diff --staged`) in agent mode. When you improve the prompt, test the change in your library first, then copy it to the skill and prompt files.

## Examples from daily work

| Situation | Library entry | Inputs | A check worth writing |
| --- | --- | --- | --- |
| Every commit | `commit-message` | staged diff, ticket | subject 72 chars or fewer, Conventional type |
| Opening a PR | `pr-description` | `git diff main...`, ticket text | has "How to test" heading, no invented ticket ids |
| On call, a stack trace in Slack | `explain-error` | error, suspect file | numbered list present, under 200 words |
| Before pushing a migration | `migration-review` | the SQL file, table sizes | mentions locks when it sees `ALTER TABLE` |
| Monday standup | `standup` | `git log --since="last friday" --author=you` | three sections, no commit hashes |
| Turning a ticket into work | `ticket-to-plan` | ticket text, relevant file list | ends with open questions, not with code |

## Practice

1. **Add `pr-description`.** Write it from a PR description you were happy with. Declare `diff` and `ticket?` inputs, add three fixtures from real (cleaned) PRs and at least three checks. Get it to pass on both Ollama and Claude, and note what you had to change for the small model.
2. **Run one improvement loop.** Pick the prompt whose output you liked least in Part C, change one thing, bump the version, run it twice, and diff the runs. Write one line in the commit message saying what changed and what it did to the outputs.
3. **Use it for a week.** Turn your most-used entry into a Claude Code skill or Copilot prompt file. Each time you edit its output by hand, write down what you changed; at the end of the week, fold the repeated edits back into the prompt.

## Key takeaways

- Save a prompt when you'll run it more than twice or hand it to an agent. A few prompts you use beat a big collection you don't.
- Store each prompt as a Markdown file with frontmatter (`name`, `description`, `version`, `inputs`) and named `{{placeholders}}`, in a git repo.
- Test prompts on fixtures with mechanical checks, save every output, and compare versions by reading the diff. Change one thing at a time and rerun when the model changes.
- Keep one source and copy it into each tool: Claude Code skills (`.claude/skills/<name>/SKILL.md`, `$ARGUMENTS`, `` !`cmd` ``), Copilot prompt files (`.github/prompts/*.prompt.md`), or a chat project.
- No secrets or customer data in prompts or fixtures, and move prompts the team repeats into the repo where they get reviewed.

## Go deeper

- [Claude Code docs: extend Claude with skills](https://code.claude.com/docs/en/skills) (frontmatter, arguments, dynamic context injection)
- [Claude docs: prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices)
- [VS Code docs: prompt files](https://code.visualstudio.com/docs/copilot/customization/prompt-files)
- [Anthropic prompt library](https://platform.claude.com/docs/en/resources/prompt-library/library) (read for ideas, then rewrite for your stack)

**Next:** 011 · Coding agents: how they work and when to use them.
