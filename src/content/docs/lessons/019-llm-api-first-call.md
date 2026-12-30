---
title: "019 · Your first LLM API call"
description: Read a raw LLM request and response field by field, then build a small TypeScript program around it that notices incomplete answers, explains its failures and can be tested without calling a model.
sidebar:
  order: 19
  label: "019 · First API call"
---

**Module:** 4. Building with LLM APIs · **Time:** about 40 minutes · **You'll need:** Node.js 22.18+ and `curl`. For the model: a Claude Console account, or Ollama with `gemma4:e4b` from lesson 002 (no account).

## Why this matters for your job

You've already run scripts that call a model. You pasted them, they worked, and you looked at the answer. From here on you build things other people depend on, so the lines around the answer start to matter. What did you send? Did the model finish, or was it cut off? What did it cost? If it failed at 3 AM, would anyone know why? The call itself takes ten lines. This lesson is about the other fifty, which you'll reuse for the rest of the module.

## Explanation

### 1. It's one POST request

There's no session, no connection to keep open and no model object. You send JSON, wait, and get JSON back:

```text
POST https://api.anthropic.com/v1/messages

Authorization: Bearer …          who pays
anthropic-version: 2026-10-21    which version of the API you wrote your code for
content-type: application/json
```

The version header has nothing to do with the model. It pins the shape of requests and responses, so a change to the API doesn't break your code. The SDK sends it for you.

Three fields are required:

| Field | What it is |
| --- | --- |
| `model` | The exact model ID, such as `claude-opus-5-6` |
| `max_tokens` | A hard limit on the output. Thinking counts too |
| `messages` | The conversation so far, as a list of `{ role, content }` |

You'll nearly always want two more: `system` for the standing rules (lesson 006), and `output_config: { effort: "low" }` to control how much the model thinks (lesson 009).

`max_tokens` is a limit, not a target. The model doesn't know the number and doesn't plan its answer around it. If you want a short answer, ask for one in the prompt. You pay for the tokens produced, not for the limit, so leave plenty of room.

### 2. The answer is a list, not a string

Here is a response, shortened:

```json
{
  "id": "msg_01…",
  "model": "claude-opus-5-6",
  "role": "assistant",
  "content": [
    { "type": "thinking", "thinking": "", "signature": "…" },
    { "type": "text", "text": "Checkout was unavailable between …" }
  ],
  "stop_reason": "end_turn",
  "usage": { "input_tokens": 212, "output_tokens": 148 }
}
```

`content` is a list of blocks, and text is only one kind. Later you'll meet tool calls (lesson 021). Many examples online read `content[0].text`. With a model that thinks, the first block can be a thinking block, and that code gives you `undefined`. **Pick blocks by `type`, never by position.**

### 3. "200 OK" doesn't mean you got an answer

This is the part that surprises people who know HTTP well. An LLM call can fail in two different ways:

- **The request failed.** You get a 4xx or 5xx status, or no response at all. The SDK throws, and your `catch` runs.
- **The request worked, and the answer isn't usable.** The status is 200 and nothing is thrown. Only `stop_reason` tells you.

| `stop_reason` | What happened | What to do |
| --- | --- | --- |
| `end_turn` | The model finished | Use the answer |
| `max_tokens` | Your limit cut it off, perhaps while it was still thinking | Raise the limit. Don't show half an answer as a whole one |
| `refusal` | A safety check declined the request. Harmless requests can trigger it too | Read `stop_details`, then try another model or tell the user |
| `model_context_window_exceeded` | Input and output together filled the window | Treat it as cut off, and send less |
| `tool_use`, `pause_turn`, others | They belong to features you turn on yourself | Not expected here, so treat them as an error |

A truncated answer often looks fine. It's fluent, polite, and missing its last two paragraphs. Nobody notices unless your code does.

### 4. What the SDK does for you, and what it doesn't

You could write all of this with `fetch`. The official SDK adds types, credentials, the version header, and **retries**. By default it tries a failed request up to two more times, when trying again can help: connection problems, timeouts, 429 (too many requests) and 5xx. It doesn't retry a 400, because the same wrong request would be wrong again. So don't write a retry loop around it. Lesson 025 goes further into this.

It doesn't look at `stop_reason` for you. And its default timeout is 10 minutes, which is long if a person is waiting. Timeouts are retried too, so a limit of one minute can mean three minutes in total.

### 5. A key is a credit card

Whoever has your API key spends your money. On your own machine, the simplest protection is not to have one: `ant auth login` signs you in through the browser, and the SDK picks that up. Where you do need a key:

- **Never in the browser or a mobile app.** Everything you ship to users can be read by users. Your front end calls your back end, and your back end calls the model. The SDK refuses to run in a browser unless you override it with an option called `dangerouslyAllowBrowser`, and the name is fair.
- **Never in git.** Use an ignored `.env` file locally, and your platform's secret store everywhere else.
- **One key per app**, with an expiry date. When one leaks, you can disable it without stopping everything, and you know where it came from.

## Tutorial

You'll build `llm-app/`, which turns raw incident notes into an update you could send to customers. It's a real job with one input and one output, so one call is enough. First you'll see the raw request. Then you'll wrap it properly, break it in six ways, and test it without a model.

Every step works with Claude or with Ollama. Ollama offers the same API format on your own machine, so the code is identical and only the address changes.

### Part A: see the raw request

```bash
mkdir llm-app && cd llm-app
npm init -y && npm pkg set type=module
npm install @anthropic-ai/sdk
npm install -D typescript @types/node
printf 'node_modules/\n.env\n' > .gitignore
```

Create `request.json`:

```json
{
  "model": "claude-opus-5-6",
  "max_tokens": 1000,
  "messages": [
    { "role": "user", "content": "Explain an HTTP 409 to a junior developer in two sentences." }
  ]
}
```

**With Claude.** Install the `ant` command line tool using the [quickstart](https://platform.claude.com/docs/en/get-started), then:

```bash
ant auth login

curl -s https://api.anthropic.com/v1/messages \
  -H "content-type: application/json" \
  -H "anthropic-version: 2026-10-21" \
  -H "Authorization: Bearer $(ant auth print-credentials --access-token)" \
  -d @request.json
```

Both ways bill your Console organization, not a claude.ai plan. If Claude Code later says that its own login is about to expire, run `/login` there first. Otherwise it can switch to this sign-in and bill the same organization.

If you use a key instead of the sign-in, replace the `Authorization` line with `-H "x-api-key: $ANTHROPIC_API_KEY"`.

**With Ollama:**

```bash
sed 's/claude-opus-5-6/gemma4:e4b/' request.json | curl -s http://localhost:11434/v1/messages \
  -H "content-type: application/json" \
  -d @-
```

Find three things in the output: the text (which position in `content` is it at?), `stop_reason` and `usage`. Then change `max_tokens` to `10` and send it again. You still get a 200. Look at `stop_reason` and at what's left of the answer.

### Part B: one function you can rely on

Node 22.18 and later runs TypeScript files directly by removing the types. It doesn't check them, so you'll run the compiler separately for that. Create `tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "es2024",
    "module": "nodenext",
    "strict": true,
    "noEmit": true,
    "allowImportingTsExtensions": true,
    "erasableSyntaxOnly": true,
    "skipLibCheck": true,
    "types": ["node"]
  }
}
```

Create `llm.ts`. These are the other fifty lines from the introduction:

```ts
import Anthropic from "@anthropic-ai/sdk";

export const local = process.env.LLM === "local";
export const MODEL = local ? "gemma4:e4b" : "claude-opus-5-6";

// USD per million tokens, from the pricing page (December 2026).
const PRICE = local ? { input: 0, output: 0 } : { input: 4, output: 20 };

export const client = local
  ? new Anthropic({ baseURL: "http://localhost:11434", apiKey: "ollama", timeout: 180_000 })
  : new Anthropic({ timeout: 60_000 }); // finds your sign-in or ANTHROPIC_API_KEY

/** The request worked, but the model didn't finish its answer. */
export class IncompleteAnswer extends Error {
  readonly stopReason: string | null;
  readonly partial: string;

  constructor(stopReason: string | null, partial: string, detail = "") {
    super(`No complete answer: stop_reason is "${stopReason}"${detail && ` (${detail})`}`);
    this.name = "IncompleteAnswer";
    this.stopReason = stopReason;
    this.partial = partial;
  }
}

export type Ask = { system: string; prompt: string; maxTokens?: number };

export async function ask({ system, prompt, maxTokens = 4000 }: Ask, using = client): Promise<string> {
  const started = Date.now();
  const res = await using.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    output_config: { effort: "low" },
    system,
    messages: [{ role: "user", content: prompt }],
  });

  const { input_tokens, output_tokens } = res.usage;
  const cost = (input_tokens * PRICE.input + output_tokens * PRICE.output) / 1_000_000;
  // stderr, so the answer on stdout can still be piped into a file.
  console.error(
    `[llm] ${res.model} ${res.stop_reason} ${input_tokens} in, ${output_tokens} out, ` +
      `$${cost.toFixed(4)}, ${Date.now() - started} ms, ${res._request_id ?? res.id}`,
  );

  const text = res.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("")
    .trim();

  if (res.stop_reason !== "end_turn") {
    throw new IncompleteAnswer(res.stop_reason, text, res.stop_details?.category ?? "");
  }
  if (!text) throw new IncompleteAnswer(res.stop_reason, text, "the answer is empty");
  return text;
}
```

Four decisions in there are worth copying into your own projects:

- **Only `end_turn` counts as success.** The code doesn't list the bad cases, because new ones can appear. It names the good one.
- **The caller gets a string or an exception.** It can't forget to check a flag.
- **The log line is written before the check.** You pay for incomplete answers too, so they belong in the log.
- **The request ID is in the log.** If you ever contact support about one call, that's what they'll ask for.

### Part C: the program

Create `notes.txt`:

```text
29 Dec, checkout incident. Reported by Marta (Northwind Ltd) 09:12
09:05 deploy of payments-api 4.18 by Jonas
09:07 pg-prod-2 connection pool exhausted, 500s on POST /checkout
09:31 rolled back to 4.17, errors gone 09:34
carts kept, nobody charged twice (checked with Stripe export)
root cause: retry loop opened a new connection each time. fix not merged yet
```

Create `update.ts`:

```ts
import { readFile } from "node:fs/promises";
import { ask } from "./llm.ts";
import { explain } from "./explain.ts";

const system = `You turn internal incident notes into an update for customers.

Write at most 120 words of plain text, with no headings and no greeting.
Say what customers noticed, when it started and ended, whether their data or
money was affected, and what happens next.
Customers read this, so leave out names of people, other customers, servers,
services and versions.
Use only facts from the notes. If something customers will ask about is missing,
add a last line that starts with "MISSING:".`;

const file = process.argv[2];
if (!file) {
  console.error("Usage: node update.ts <notes file>");
  process.exit(2);
}

try {
  const notes = await readFile(file, "utf8");
  console.log(await ask({ system, prompt: `<notes>\n${notes}\n</notes>` }));
} catch (error) {
  console.error(explain(error));
  process.exitCode = 1;
}
```

And `explain.ts`, which turns an error into a sentence that says what to do:

```ts
import Anthropic from "@anthropic-ai/sdk";
import { IncompleteAnswer } from "./llm.ts";

// Specific classes first: a timeout is also a connection error,
// and everything with a status is also an APIError.
export function explain(error: unknown): string {
  if (error instanceof IncompleteAnswer) return error.message;
  if (error instanceof Anthropic.CredentialsError)
    return "No credentials found. Run `ant auth login`, or set ANTHROPIC_API_KEY.";
  if (error instanceof Anthropic.APIConnectionTimeoutError)
    return "The model took too long. Allow more time, or ask for less.";
  if (error instanceof Anthropic.APIConnectionError)
    return "Couldn't reach the API. Check the network, the proxy, or whether Ollama is running.";
  if (error instanceof Anthropic.AuthenticationError)
    return "The API doesn't accept this key. It may be mistyped, expired or disabled.";
  if (error instanceof Anthropic.NotFoundError)
    return `Not found. Usually the model name is wrong or not available to you: ${error.apiMessage}`;
  if (error instanceof Anthropic.RateLimitError)
    return "Too many requests, even after the SDK's retries. Slow down, or check your limits.";
  if (error instanceof Anthropic.APIError && error.status !== undefined) {
    const whose = error.status >= 500 ? "Problem on the API's side, try later" : "The request is wrong, fix the code";
    return `${whose}: ${error.status} ${error.type} ${error.apiMessage} (${error.requestID})`;
  }
  return error instanceof Error ? error.message : String(error); // not an API problem
}
```

Check the types, then run it:

```bash
npx tsc
node update.ts notes.txt              # Claude
LLM=local node update.ts notes.txt    # Ollama
```

If you use a key in a `.env` file, run `node --env-file=.env update.ts notes.txt`.

The call costs about a cent on Claude, or less. Now read the update as a customer would. Does it mention Marta, Northwind, Jonas or `pg-prod-2`? Does it claim that the cause is fixed, when the notes say the fix isn't merged? The rules are in the prompt, but nothing enforces them. That's why this program prints a draft and doesn't send anything.

### Part D: break it on purpose

You'll meet all of these failures sooner or later. It's better to see them now, one at a time. Create `break.ts`:

```ts
import Anthropic from "@anthropic-ai/sdk";
import { ask, client, local, MODEL } from "./llm.ts";
import { explain } from "./explain.ts";

const hello = { model: MODEL, max_tokens: 500, messages: [{ role: "user" as const, content: "Say hello." }] };

const cases: Record<string, () => Promise<unknown>> = {
  "wrong model name": () => client.messages.create({ ...hello, model: `${MODEL}-latest` }),

  // The compiler catches this one, so we have to silence it to see the API's answer.
  // @ts-expect-error max_tokens is required
  "no max_tokens": () => client.messages.create({ model: MODEL, messages: hello.messages }),

  "wrong key": () => client.withOptions({ apiKey: "sk-ant-wrong" }).messages.create(hello),

  "nobody is listening": () =>
    new Anthropic({ baseURL: "http://localhost:9", apiKey: "none" }).messages.create(hello),

  "impatient": () => client.messages.create(hello, { timeout: 5 }),

  "limit too low": () => ask({ system: "Be thorough.", prompt: "Explain DNS.", maxTokens: 20 }),
};

if (local) delete cases["wrong key"]; // Ollama doesn't check keys

for (const [name, run] of Object.entries(cases)) {
  const started = Date.now();
  let result = "worked, which is a surprise";
  try {
    await run();
  } catch (error) {
    result = explain(error);
  }
  console.log(`${name} (${Date.now() - started} ms)\n  ${result}\n`);
}
```

Run `node break.ts` (or `LLM=local node break.ts`). It costs almost nothing, since most of these never reach a model.

Compare the times. The wrong model name fails at once, because the SDK knows that asking again won't help. "Nobody is listening" takes a second or more: the SDK tried three times, with a pause in between. "Impatient" does the same, although each try was allowed only 5 milliseconds. Then look at the last case. It's the only one where the API reported success. If `ask` didn't check `stop_reason`, you'd have an empty or half-finished explanation of DNS and no error at all.

### Part E: test it without a model

You can't easily make a real model refuse or stop halfway, and tests shouldn't cost money. But the SDK lets you replace `fetch`, so you can hand it any response you like. Everything else in your code runs for real. Create `llm.test.ts`:

```ts
import test from "node:test";
import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import { ask, IncompleteAnswer } from "./llm.ts";
import { explain } from "./explain.ts";

// A client whose "API" always gives the same answer, and counts how often it was asked.
function fake(status: number, body: object) {
  const calls: any[] = [];
  const client = new Anthropic({
    apiKey: "test",
    maxRetries: 1,
    fetch: async (_url, init) => {
      calls.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json", "request-id": "req_test", "retry-after-ms": "1" },
      });
    },
  });
  return { client, calls };
}

const message = (stop_reason: string, content: object[], extra = {}) => ({
  id: "msg_test", type: "message", role: "assistant", model: "fake", content, stop_reason,
  usage: { input_tokens: 10, output_tokens: 5 }, ...extra,
});
const thinking = { type: "thinking", thinking: "", signature: "x" };
const question = { system: "Be brief.", prompt: "Hi" };

test("returns the text, also when a thinking block comes first", async () => {
  const { client, calls } = fake(200, message("end_turn", [thinking, { type: "text", text: "Hello." }]));
  assert.equal(await ask(question, client), "Hello.");
  assert.equal(calls[0].system, "Be brief.");
});

test("a cut-off answer is an error, and keeps the partial text", async () => {
  const { client } = fake(200, message("max_tokens", [{ type: "text", text: "Checkout was" }]));
  await assert.rejects(ask(question, client), (error) => {
    assert.ok(error instanceof IncompleteAnswer);
    assert.equal(error.partial, "Checkout was");
    return true;
  });
});

test("a refusal is an error that names the category", async () => {
  const stop_details = { type: "refusal", category: "cyber", explanation: null };
  const { client } = fake(200, message("refusal", [], { stop_details }));
  await assert.rejects(ask(question, client), /"refusal" \(cyber\)/);
});

test("an empty answer is an error", async () => {
  const { client } = fake(200, message("end_turn", [thinking]));
  await assert.rejects(ask(question, client), /empty/);
});

test("overload is retried, a wrong request isn't", async () => {
  const problem = (type: string) => ({ type: "error", error: { type, message: "no" }, request_id: "req_test" });

  const busy = fake(529, problem("overloaded_error"));
  const busyError = await ask(question, busy.client).catch((e) => e);
  assert.equal(busy.calls.length, 2);
  assert.match(explain(busyError), /try later: 529 overloaded_error/);

  const wrong = fake(400, problem("invalid_request_error"));
  const wrongError = await ask(question, wrong.client).catch((e) => e);
  assert.equal(wrong.calls.length, 1);
  assert.match(explain(wrongError), /fix the code: 400/);
});
```

```bash
npx tsc && node --test
```

All five should pass in about a second. To see that they protect you, delete the `if (res.stop_reason !== "end_turn")` block in `llm.ts` and run them again. Two of them fail. Put it back.

These tests cover *your* code. They say nothing about whether the updates are any good. That takes evals, in module 7.

Keep this folder. Lesson 020 replaces the free text with JSON your code can use.

## Examples from daily work

| Situation | What to check |
| --- | --- |
| A summary in your product sometimes ends in the middle of a sentence | Log `stop_reason`. It's almost certainly `max_tokens`, and thinking uses the same limit |
| Code that worked for months fails with "cannot read properties of undefined" after a model upgrade | Look for `content[0].text`. The newer model puts a thinking block first |
| Every call to `claude-opus-5-6` returns a 400, though the request looks right | Read the message. This model requires 30-day data retention, so an organization with zero data retention normally gets a 400. `claude-opus-5-5` doesn't have that requirement |
| A colleague wants to call the API from the React app "just for the demo" | The key would be in the browser's network tab. A small back-end route behind your login does the same job |
| The nightly job didn't write a report and nobody noticed | Exit with a code other than 0 on failure, as `update.ts` does, so the scheduler can raise the alarm |
| "What does this feature cost us?" | Add up the log lines. If there are none, that's the first thing to fix |

## Practice

1. **Add a check that isn't a prompt.** The update must not contain internal names. Write a function `leaks(text, words)` that returns the forbidden words it finds, give it `["Marta", "Northwind", "Jonas", "payments-api", "pg-prod-2", "4.18"]`, and make `update.ts` exit with an error if there are any. Write its test first. Which kinds of leak will it never find?
2. **Use it for a real job.** Swap in a system prompt for something you do each week, such as release notes from commit messages or a summary of a long ticket. Run it on five real inputs your company allows you to send. Write down what the call cost and what you had to correct.
3. **Read a call you already have.** Find an LLM call in a codebase you know, or in one of your scripts from earlier lessons. Does it check `stop_reason`? Does it pick blocks by type? What's its timeout? Fix the most important gap.

## Key takeaways

- An LLM call is one stateless POST. You send the model, a limit and the messages, and get back a list of blocks, a stop reason and the token usage.
- Pick content blocks by `type`, never by position.
- A 200 only means that the request worked. Accept `end_turn` and treat everything else as incomplete until you've decided otherwise.
- Let the SDK do the retries. Set a timeout that fits the person or job that's waiting.
- Log model, stop reason, tokens, cost, time and request ID for every call, from the first day.
- Keep credentials on the server. With a fake `fetch`, you can test every failure for free.

## Go deeper

- [Claude docs: Using the Messages API](https://platform.claude.com/docs/en/build-with-claude/working-with-messages), and the [TypeScript SDK](https://platform.claude.com/docs/en/cli-sdks-libraries/sdks/typescript)
- [Claude docs: Stop reasons](https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons), and [errors](https://platform.claude.com/docs/en/api/errors)
- [Ollama docs: Anthropic compatibility](https://docs.ollama.com/api/anthropic-compatibility), with the list of what isn't supported
- [Node.js docs: running TypeScript](https://nodejs.org/api/typescript.html)

**Next:** 020 · Structured output and JSON you can trust.
