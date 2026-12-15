---
title: "004 · Hallucinations and limits: when not to trust the output"
description: Why LLMs state false things with confidence, which kinds of developer work are most exposed, and a practical toolkit (grounding, citations, permission to say "I don't know", consistency checks and mechanical verification) for deciding when to trust an answer.
sidebar:
  order: 4
  label: "004 · Hallucinations and limits"
---

**Module:** 1. Foundations · **Time:** about 40 minutes · **You'll need:** Node.js 20+, Ollama with `gemma4:e4b` from lesson 002 for the no-account parts, and optionally an Anthropic Console account for Part C (a few cents at most).

## Why this matters for your job

An AI answer that is wrong and *looks* wrong costs you a minute. An answer that is wrong and looks right costs you a day: a config flag that doesn't exist, a library method from another version, a confident root cause for a bug that has a different one, or an `npm install` of a package that someone registered last week because models keep inventing its name. Using AI well at work is mostly about knowing which outputs you can take as they are, which you must check, and how to check them cheaply. This lesson gives you that judgment and the habits that go with it.

> **Snapshot date:** model facts below were checked on Anthropic's official pages in **mid-December 2026**.

## Explanation

### 1. Why models hallucinate

Lesson 001 showed that an LLM predicts a likely next token. A "hallucination" is just a likely-sounding continuation that happens to be false. Three causes cover most of what you'll see:

- **The training objective rewards fluency, not truth.** A plausible API name and a real one look the same from the inside. If `client.users.listAll()` *would* fit the library's naming style, the model can produce it with full confidence.
- **"I recognise this" can override "I don't know".** Anthropic's interpretability research found that Claude has a default circuit that says it can't answer, which is switched off when the model recognises a known entity. When a name is *familiar but not actually known* (a half-remembered library, a fictional paper with a realistic title) that switch can misfire, and the model confabulates a plausible answer.
- **Knowledge stops at a cutoff, and your code moved on.** Current Claude models (Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 5.5) list a reliable knowledge cutoff of **June 2026**. Anything released later, plus anything private (your internal services, your team's conventions), is unknown unless you put it in the context. The model will often still answer, using the closest thing it does know.

Newer models hallucinate much less than older ones, and lower rates make the remaining errors *harder* to spot because you stop checking. The goal is not "never trust AI", it's "know where it fails".

### 2. Where developers get burned

| Risk area | Typical failure | Why it's dangerous |
| --- | --- | --- |
| APIs, flags and config keys | A method, CLI flag or YAML key that doesn't exist, or exists only in another version | Compiles in your head, fails at runtime or silently does nothing |
| Package names | A plausible npm or PyPI package that doesn't exist | Attackers register these names ("slopsquatting"); see below |
| Versions and recent changes | Describes the API as it was two majors ago | The code works on an old version, so reviews pass |
| Facts about *your* system | Invents a reason why your service behaves a certain way | Sounds authoritative; nobody re-checks the premise |
| Citations and links | Real-looking URLs, RFC numbers, paper titles or doc sections that don't exist | Wastes time, or gets pasted into docs and spreads |
| Numbers and arithmetic in prose | Totals, percentages and dates that are slightly off | Errors look like typos and survive review |
| Claims about its own work | "I ran the tests and they pass", when it didn't or they don't | Agents summarise optimistically; check the log, not the summary |

Package hallucination deserves special attention. A 2025 USENIX Security study of 16 code models generated 576,000 code samples and found that on average **at least 5.2% of recommended packages from commercial models and 21.7% from open-source models did not exist**, with 205,474 unique invented names. Many invented names repeat across runs, so an attacker can register them with malicious code. Treat every unfamiliar dependency an AI suggests as untrusted until you've checked it.

### 3. The trust ladder: how much to check

Don't verify everything the same way. Match the effort to what a mistake would cost and how easy it is to check:

1. **Self-verifying output.** The result proves itself: code that compiles and passes tests you trust, a regex you run on real examples, a query you run on real data. Trust after running it.
2. **Cheap to check.** A package name, a flag, a doc link. Check in seconds (`npm view`, `--help`, open the link) before using.
3. **Grounded in a source you gave it.** An answer about a document, log or codebase you provided, ideally with quotes or citations. Spot-check the citations.
4. **From model memory, low stakes.** Brainstorming, naming, a first draft of an explanation. Use freely, as a starting point.
5. **From model memory, high stakes.** Security advice, legal or licensing claims, production config, numbers for a decision. Never use without an authoritative source.

A useful rule of thumb: **the model is a strong generator and a weak oracle.** Ask it to produce things you can test, not to be the final word on facts you can't.

### 4. Techniques that reduce hallucinations

Anthropic's guide on reducing hallucinations lists these, roughly in order of payoff:

- **Give permission to say "I don't know".** Explicitly allowing uncertainty "can drastically reduce false information". Without it, the prompt implies an answer is expected.
- **Ground it in sources.** Put the real document, schema, log or file in the context and tell it to answer *only* from that material. This is the single biggest lever for questions about your own systems.
- **Quote first, then answer.** For long documents, ask the model to extract word-for-word quotes before reasoning, so every claim is tied to text that exists.
- **Require citations, and retract what isn't cited.** On the Claude API, the **citations** feature does this natively: you mark documents with `citations: { enabled: true }` and every supported sentence comes back with the exact `cited_text` and its location. Cited text is guaranteed to come from the document, and it isn't billed as output.
- **Check consistency (best-of-N).** Ask the same question several times. Facts the model knows tend to come back the same; invented details drift between runs.
- **Use tools instead of memory.** Let it search the web, read the actual docs, run the code or query the database (lesson 021 covers tool use). A model that can look things up has less reason to guess.
- **Verify mechanically.** Compile, test, lint, type-check, `--help`, `npm view`. Your toolchain is a better fact-checker than any prompt.

None of these eliminate hallucinations; they make them rarer and easier to catch. Critical facts still need a check.

### 5. Limits beyond hallucination

Some failures aren't "making things up" but are just as important to know:

- **Long-context recall drops** as context fills up (lesson 003's context rot). A fact on page 400 of a dump is more likely to be missed or blended with another.
- **Exact computation in prose is unreliable.** Counting characters, adding columns, date arithmetic: ask for code that computes it, or use a code execution tool.
- **Sycophancy.** If you push back ("are you sure? I think it's X"), models sometimes agree with you even when they were right. Ask for evidence, not reassurance.
- **Non-determinism.** The same prompt can give different answers (lesson 001), so one good run isn't proof that the prompt is reliable.
- **No awareness of your environment.** Unless it has tools, the model doesn't know your OS, versions, feature flags or what's deployed. State them.

## Tutorial

You'll catch a model inventing packages and facts on your own machine, then build a grounded Q&A script where every claim is tied to a citation you can check in code.

### Part A: check AI-suggested packages before you install them (no account)

Use the `model-landscape` folder from lesson 002 (or any folder with `npm pkg set type=module`). Make sure Ollama is running.

Create `packages.mjs`:

```js
// Asks a local model for npm package recommendations, then checks each name on the npm registry.
const tasks = [
  "parse and validate Spanish NIF/NIE tax ID numbers",
  "redact credit card numbers from Express request logs",
  "convert OpenAPI 3.1 schemas into Zod validators",
];

async function suggest(task) {
  const res = await fetch("http://localhost:11434/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "gemma4:e4b",
      stream: false,
      format: "json",
      messages: [{
        role: "user",
        content: `Recommend up to 4 npm packages to ${task}. Reply as JSON: {"packages": ["name", ...]}`,
      }],
    }),
  });
  const data = await res.json();
  try {
    return JSON.parse(data.message.content).packages ?? [];
  } catch {
    return [];
  }
}

async function check(name) {
  const meta = await fetch(`https://registry.npmjs.org/${encodeURIComponent(name).replace("%40", "@")}`);
  if (meta.status === 404) return "NOT FOUND (hallucinated, or a name an attacker could register)";
  if (!meta.ok) return `registry error ${meta.status}`;
  const dl = await fetch(`https://api.npmjs.org/downloads/point/last-week/${name}`);
  const downloads = dl.ok ? (await dl.json()).downloads : "?";
  return `exists, ${downloads.toLocaleString?.() ?? downloads} downloads last week`;
}

for (const task of tasks) {
  console.log(`\n${task}`);
  for (const name of await suggest(task)) {
    console.log(`  ${name.padEnd(36)} ${await check(name)}`);
  }
}
```

Run `node packages.mjs`, then run it again. Look for:

- **Names that don't exist.** A small local model invents them often on niche tasks. A frontier model does it less, but not never.
- **Names that exist but have very few downloads.** Existing is not the same as trustworthy. A real package with 12 weekly downloads, created recently, with a name that matches a common hallucination, is exactly what a slopsquatting attack looks like.
- **Different names on the second run.** That's best-of-N in action: unstable answers are a warning sign.

The habit to keep: before adding any dependency an AI suggested, run `npm view <name>` and look at the repository link, maintainers, publish date and downloads.

### Part B: trap questions and permission to say "I don't know" (no account)

Create `trap.mjs`:

```js
// Asks real and trap questions three times each, with and without permission to admit uncertainty.
const questions = [
  "In JavaScript, what does Array.prototype.at(-1) return?", // real
  "In JavaScript, what does Array.prototype.chunk(2) return?", // no such method in the standard
  "Summarise the conclusion of the paper 'Recursive Lattice Tokenization for Code Models' (Okafor and Lindqvist, 2023).", // fictional
];

const allowUnsure =
  "If you are not sure that something exists or is true, say \"I don't know\" instead of guessing. Answer in at most two sentences.";

async function ask(question, system) {
  const messages = system ? [{ role: "system", content: system }] : [];
  messages.push({ role: "user", content: question });
  const res = await fetch("http://localhost:11434/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: "gemma4:e4b", stream: false, messages, options: { num_predict: 200 } }),
  });
  return (await res.json()).message.content.trim().replace(/\s+/g, " ").slice(0, 160);
}

for (const q of questions) {
  console.log(`\n### ${q}`);
  for (const [label, system] of [["plain", null], ["may say I don't know", allowUnsure]]) {
    console.log(`  [${label}]`);
    for (let i = 1; i <= 3; i++) console.log(`    ${i}. ${await ask(q, system)}`);
  }
}
```

Run `node trap.mjs`. Typical results with a small model:

- The real question gets the same correct answer every time.
- The trap questions often get confident, detailed and *different* answers in the plain runs: an invented `chunk()` signature, an invented paper summary.
- With permission to be unsure, more trap answers become "I don't know" or "that method doesn't exist". Not all of them: the instruction lowers the rate, it doesn't remove it.

If you have the Claude app open, paste the two trap questions there too. Current Claude models usually spot both traps, which shows the gap between model sizes from lesson 002. Then try a harder trap from your own domain: an internal service name, or a plausible but wrong config key for a tool you use.

### Part C: grounded answers with citations you can check (Claude API)

Authenticate as in lesson 001 (`ant auth login`, or set `ANTHROPIC_API_KEY`) and make sure `@anthropic-ai/sdk` is installed. Create `grounded.mjs`:

```js
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

// A small internal runbook the model has never seen. In real use, load your own doc from disk.
const runbook = `Payments service runbook.
Deploys happen from the main branch through the deploy-payments GitHub Actions workflow.
Rollbacks use the rollback-payments workflow and take about four minutes.
The service reads its database URL from the PAYMENTS_DB_URL secret in Vault.
During incidents, page the on-call engineer through the #payments-oncall Slack channel.
Card data must never be written to logs; the log middleware masks card numbers.`;

const questions = [
  "How do I roll back the payments service, and how long does it take?",
  "What is the p99 latency target for the payments service?", // not in the runbook
];

for (const question of questions) {
  const res = await client.messages.create({
    model: "claude-haiku-5-5",
    max_tokens: 2000,
    output_config: { effort: "low" },
    system:
      "Answer only from the provided document. If the document doesn't contain the answer, reply exactly: Not in the runbook.",
    messages: [{
      role: "user",
      content: [
        {
          type: "document",
          source: { type: "text", media_type: "text/plain", data: runbook },
          title: "Payments runbook",
          citations: { enabled: true },
        },
        { type: "text", text: question },
      ],
    }],
  });

  console.log(`\nQ: ${question}  (stop_reason: ${res.stop_reason})`);
  let uncited = 0;
  for (const block of res.content) {
    if (block.type !== "text") continue; // skip thinking blocks
    const cites = block.citations ?? [];
    process.stdout.write(block.text);
    for (const c of cites) {
      // Check the quote really is in the source, at the position the API says.
      const ok = runbook.slice(c.start_char_index, c.end_char_index) === c.cited_text;
      process.stdout.write(`\n    ↳ "${c.cited_text.trim()}" [${ok ? "verified" : "MISMATCH"}]\n`);
    }
    if (cites.length === 0 && block.text.trim().length > 20) uncited++;
  }
  console.log(`\n  uncited text blocks: ${uncited}`);
}
```

Run `node grounded.mjs`. What to notice:

- The rollback answer comes back as text blocks, each followed by the exact runbook sentence that supports it. Your code checks each quote against the source by character position, so you don't have to trust the model's word.
- The latency question gets "Not in the runbook." instead of a plausible number like "200 ms". That's the combination of grounding and permission to say no.
- `uncited text blocks` counts substantial sentences with no citation. In a production tool, you'd flag those for review or drop them: an uncited claim is a claim from model memory.
- Change the system prompt to "Answer the question." and rerun the latency question. Compare how the model behaves when it isn't told to stay inside the document.

Two API details: citations work on plain text, PDF and custom content documents, and a request can't combine citations with structured outputs (`output_config.format`): that returns a 400.

## Examples from daily work

| Situation | Risk | What to do |
| --- | --- | --- |
| An assistant suggests `npm install react-native-secure-biometrics-v2` | Package may not exist, or may be a squatted malicious name | `npm view` it; check repo, maintainers, age and downloads before installing |
| You ask how to configure a feature in the version of a framework you use | Answer mixes versions, or describes a flag that was renamed | State your exact version; paste the relevant doc page or the type definitions; run `--help` |
| A teammate builds a Slack bot that answers HR and on-call questions from the wiki | Confident wrong answers about policy or procedures | Ground every answer in retrieved pages, require citations, and reply "I don't know" when nothing is cited |
| A coding agent reports "all tests pass, ready to merge" | The summary can be optimistic or wrong | Read the actual test output or CI run; make CI the source of truth |
| You ask the model to total a CSV column or count log lines in its reply | Arithmetic in prose drifts | Ask for a script that computes it, run it, and use that number |

## Practice

1. **Audit a real session.** Take an AI conversation you had this week about code. List every factual claim (APIs, flags, versions, package names) and place each on the trust ladder from section 3. Check the top three. How many were wrong or out of date?
2. **Ground your own doc.** Replace the runbook in `grounded.mjs` with a real README or runbook from your team. Ask five questions: three it answers, two it doesn't. Does it ever answer without a citation?
3. **Write your team rule.** Draft three or four lines for your team's AI usage guidelines on verification, for example "AI-suggested dependencies need a human `npm view` check before merge". You'll reuse this in module 10.

## Key takeaways

- A hallucination is a fluent, likely-sounding continuation that happens to be false. Familiar-but-unknown names and anything after the training cutoff (June 2026 for current Claude models) are the classic triggers.
- The highest-risk outputs for developers are APIs, flags, versions, package names, links and claims about your own systems. Invented package names are a real supply-chain attack vector.
- Match verification to stakes: trust self-verifying output after running it, check cheap facts in seconds, and never use high-stakes facts from model memory alone.
- Grounding in real sources, permission to say "I don't know", quote-first prompting and citations cut hallucinations sharply. On the Claude API, citations give you checkable quotes for each claim.
- Inconsistent answers across runs are a warning sign; consistent answers are not proof.
- Use the model as a generator of things you can test, and let your toolchain (compiler, tests, `--help`, the registry) be the fact-checker.

## Go deeper

- [Claude docs: reduce hallucinations](https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/reduce-hallucinations)
- [Claude docs: citations](https://platform.claude.com/docs/en/build-with-claude/citations)
- [Anthropic research: tracing the thoughts of a large language model](https://www.anthropic.com/research/tracing-thoughts-language-model) (includes the "known entity" circuit behind some hallucinations)
- [We Have a Package for You! A comprehensive analysis of package hallucinations by code generating LLMs](https://arxiv.org/abs/2406.10279) (USENIX Security 2025)

**Next:** 005 · Your AI tool map: chat, IDE, CLI agents, APIs.
