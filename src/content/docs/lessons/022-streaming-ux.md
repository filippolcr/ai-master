---
title: "022 · Streaming and good AI UX"
description: Stream a model's answer and its tool steps to a web page, and handle the cases that make AI features feel broken, such as silence, half answers, a Stop button that doesn't stop and approvals.
sidebar:
  order: 22
  label: "022 · Streaming and AI UX"
---

**Module:** 4. Building with LLM APIs · **Time:** about 45 minutes · **You'll need:** the `llm-app/` folder from lessons 019 to 021, a browser, and Claude or Ollama as set up there.

## Why this matters for your job

The assistant from lesson 021 works, but it says nothing until the last round is finished. In a terminal you wait. In a product, people click again, reload or leave. Streaming fixes the silence, and it also creates new problems: text is on the screen before anyone knows if the answer is complete, allowed or true. Showing words as they arrive takes five lines. This lesson is about those lines and the decisions around them.

## Explanation

### 1. The wait has two numbers

- **Time to first text**: how long the user looks at nothing.
- **Total time**: how long until the answer is complete.

Streaming improves only the first. The model doesn't write any faster. But people start reading at once, and they can stop a wrong answer early.

The classic limits for response times still help: up to 0.1 seconds feels instant, up to 1 second keeps the train of thought, and after about 10 seconds attention is gone. Few model calls make the 1-second limit, so **show that something is happening immediately, from your own code**, before the model has said a word.

Faster isn't always rated better, though. In a 2026 study with 240 people, answers that started after 2 seconds were rated as slightly *less* thoughtful than the same kind of answers after 9 seconds. That's no reason to add a delay. It does suggest that people accept a wait if they can tell what it's for.

Streaming isn't always useful. Nobody watches a nightly job, and half a JSON object can't be saved. There, you use it only because the SDK requires it for very long outputs, and you take the finished message.

### 2. What comes over the wire

With `"stream": true`, the API sends server-sent events (SSE): plain text lines over one HTTP response that stays open. The order is always the same:

```text
message_start            an empty message, with the input tokens
  content_block_start    a block begins: thinking, text or tool_use
  content_block_delta    a piece of it (many of these)
  content_block_stop     the block is complete
message_delta            stop_reason and the final usage
message_stop
```

Also expect `ping` events at any point, and ignore types you don't know, because new ones can be added. The SDK puts the pieces together for you: `.on("text", …)` gives you the words, and `finalMessage()` gives you the same message you'd get without streaming.

Two kinds of silence remain:

- **Thinking.** Current Opus and Sonnet models think first, and by default you get no text for it. On Claude Opus 5.6, even the optional summary arrives only after the thinking ends. If long thinking is normal in your app, look at [thinking titles](https://platform.claude.com/docs/en/build-with-claude/thinking/titles) (beta), which are short status lines made for this.
- **Tools.** While your code runs, the model writes nothing. But your code knows exactly what's going on, so say it.

### 3. Errors can arrive after the "200 OK"

In lesson 019, a 200 didn't mean you had an answer. With streaming it means even less, because it's sent before the first word. After that, three things can go wrong:

| What happens | What you see | What to do |
| --- | --- | --- |
| The API reports an error halfway, such as `overloaded_error` | The SDK throws, but without a status code like 529 | Look at `error.type` |
| The connection breaks | An exception, or a stream that simply ends | Treat "ended without a final event" as an error |
| The message ends with the wrong `stop_reason` | No exception at all | Check it, as always |

**The SDK retries only until the stream starts.** After that it's up to you, and a blind retry is risky: the user has already read half an answer, and an earlier round may have refunded a payment.

Your own server has the same problem with its own clients. It can't change its status code either, so it needs a last event that says "done" or "error". If neither arrives, the page knows that something broke.

What should happen to the text that's already on the screen? If the answer was cut off, keep it and say that it's incomplete. After a **refusal**, remove it: the safety check can stop an answer halfway, and Claude's docs say to discard what was shown.

### 4. Act on complete things only

Text can be shown in pieces because a person reads it. Everything your *code* acts on has to wait:

- **Tool calls**: run them after `stop_reason` is `tool_use`. Their input arrives as fragments of JSON, and half a tool call can look like a valid one.
- **Structured output**: validate and save it when it's finished.
- **Links, buttons and formatting**: half a Markdown link isn't a link. Use a renderer made for streaming, or format finished paragraphs only.

And it's still text from a model that may have read a hostile email. Put it on the page with `textContent`. If you render Markdown, sanitize the result.

### 5. What a good AI interface does

- **It reports facts from your code.** "Refund the duplicate payment ✓" should appear because your function returned, not because the model wrote that it did.
- **Stop really stops.** It has to reach the model, or you can end up paying for an answer nobody reads. It can't undo anything, so the steps that are done must stay visible.
- **Approvals show the real thing.** Put the amount, the customer and the ID from your database next to a button that says "Yes, refund". "OK" is a bad label. No answer means no.
- **It never loses the user's question.** After an error, it's still in the box.
- **It doesn't grab control.** Scroll along only if the user is already at the bottom.
- **It works with a screen reader.** Announcing every fragment is unusable. Announce that work has started, then the finished answer once.

## Tutorial

You'll put the support assistant on a web page, with no framework: a small Node server, one HTML file, and a test for each way it can fail.

### Part A: watch the raw stream

`request.json` is still there from lesson 019. Raise the limit, turn on streaming and look at what arrives:

```bash
# Claude
sed 's/"max_tokens": [0-9]*/"max_tokens": 1000, "stream": true/' request.json |
  curl -sN https://api.anthropic.com/v1/messages \
  -H "content-type: application/json" -H "anthropic-version: 2026-10-21" \
  -H "Authorization: Bearer $(ant auth print-credentials --access-token)" -d @-

# Ollama
sed 's/"max_tokens": [0-9]*/"max_tokens": 1000, "stream": true/; s/claude-opus-5-6/gemma4:e4b/' request.json |
  curl -sN http://localhost:11434/v1/messages -H "content-type: application/json" -d @-
```

`-N` stops `curl` from holding the output back. With a key, use `-H "x-api-key: $ANTHROPIC_API_KEY"` instead of the `Authorization` line. Find the first `text_delta` and the `stop_reason`. How many events come between them?

### Part B: teach `send()` to stream

In `llm.ts`, give the Claude client a second time limit:

```ts
  : new Anthropic({ timeout: 60_000, streamIdleTimeout: 60_000 }); // finds your sign-in or ANTHROPIC_API_KEY
```

For a stream, `timeout` only covers the wait until it starts. If it goes quiet later, `streamIdleTimeout` applies, and its default is five minutes.

Then replace `send()`. It streams if somebody passes `onText`, and returns the whole message either way, so `ask()` and all the old tests stay as they are:

```ts
export type Listen = { onText?: (text: string) => void; signal?: AbortSignal };

/** One request. Streams if somebody listens. Returns the whole message either way. */
export async function send(
  request: Request,
  using = client,
  { onText, signal }: Listen = {},
): Promise<Anthropic.Message> {
  const params = { ...request, model: MODEL };
  const started = Date.now();
  const ms = () => `${Date.now() - started} ms`;
  let firstText = "";

  try {
    let res: Anthropic.Message;
    let requestId: string | null | undefined;
    if (onText) {
      const stream = using.messages.stream(params, { signal });
      stream.on("text", (text) => {
        firstText ||= `first text after ${ms()}, `;
        onText(text);
      });
      res = await stream.finalMessage();
      requestId = stream.request_id;
    } else {
      const message = await using.messages.create(params, { signal });
      res = message;
      requestId = message._request_id;
    }

    const { input_tokens, output_tokens } = res.usage;
    const cost = (input_tokens * PRICE.input + output_tokens * PRICE.output) / 1_000_000;
    // stderr, so the answer on stdout can still be piped into a file.
    console.error(
      `[llm] ${res.model} ${res.stop_reason} ${input_tokens} in, ${output_tokens} out, ` +
        `$${cost.toFixed(4)}, ${firstText}${ms()}, ${requestId ?? res.id}`,
    );
    return res;
  } catch (error) {
    // No token counts here. What was written so far may still be on the bill.
    console.error(`[llm] no complete message, ${firstText}${ms()}`);
    throw error;
  }
}
```

Measure it with `wait.ts`:

```ts
import { client, send } from "./llm.ts";

const request = {
  max_tokens: 4000,
  output_config: { effort: "low" as const },
  messages: [{ role: "user" as const, content: "Explain DNS caching to a new developer in about 250 words." }],
};
const show = (text: string) => void process.stdout.write(text);

if (process.argv[2] === "stream") {
  await send(request, client, { onText: show });
} else {
  const res = await send(request);
  for (const block of res.content) if (block.type === "text") show(block.text);
}
console.log();
```

```bash
npx tsc
node wait.ts           # put LLM=local in front for Ollama
node wait.ts stream
```

Compare the two `[llm]` lines. The total should be about the same. What changes is how long you look at an empty terminal.

### Part C: let the loop report its steps

In `assistant.ts`, add `type Listen` to the import from `./llm.ts`, and replace `answer()`:

```ts
export type StepState = "running" | "done" | "failed";
export type Watch = Listen & { onStep?: (tool: string, state: StepState) => void };

export async function answer(
  question: string,
  approve: Approve,
  using = client,
  watch: Watch = {},
): Promise<string> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: question }];

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const res = await send(
      { max_tokens: 8000, output_config: { effort: "low" }, system, tools: definitions, messages },
      using,
      watch,
    );
    if (res.stop_reason !== "tool_use") return finalText(res);

    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of res.content) {
      if (block.type !== "tool_use") continue;
      watch.signal?.throwIfAborted(); // stopped: don't start anything new
      watch.onStep?.(block.name, "running");
      const result = await runTool(block, approve);
      watch.onStep?.(block.name, result.is_error ? "failed" : "done");
      results.push(result);
    }
    messages.push({ role: "assistant", content: res.content }, { role: "user", content: results });
  }
  throw new Error(`No answer after ${MAX_ROUNDS} rounds of tool calls`);
}
```

The loop is the same as before. It now passes `watch` on, reports each tool before and after it runs, and doesn't start another one after a stop. `runTool()` doesn't change.

One more fix, in `explain.ts`. An error halfway through a stream has a `type` but no status, so none of the old branches recognize it. Add this above the last `if`:

```ts
  if (error instanceof Anthropic.APIError && error.status === undefined && error.type)
    return `The stream broke off, try again: ${error.type} ${error.apiMessage} (${error.requestID})`;
```

### Part D: the server

The browser can't call the model, because the key stays on your side. So the server sits in between, and sends the page one JSON object per line. That's simpler than SSE here: the browser's built-in `EventSource` can only send GET requests, and this page has to send a question. Create `chat.ts`:

```ts
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import { json } from "node:stream/consumers";
import { z } from "zod";
import { answer, type StepState } from "./assistant.ts";
import { explain } from "./explain.ts";
import { client, IncompleteAnswer } from "./llm.ts";

/** What the page gets: one JSON object per line. */
export type Event =
  | { type: "text"; text: string }
  | { type: "step"; text: string; state: StepState }
  | { type: "approve"; id: string; question: string }
  | { type: "ping" }
  | { type: "done" }
  | { type: "error"; text: string; keep: boolean }; // keep: may the text so far stay on the screen?

const steps: Record<string, string> = {
  find_payments: "Look up payments",
  find_incidents: "Check for outages",
  refund_duplicate: "Refund the duplicate payment",
};

// Questions that a person hasn't answered yet.
const waiting = new Map<string, (yes: boolean) => void>();

function problem(error: unknown): Event {
  const reason = error instanceof IncompleteAnswer ? error.stopReason : "";
  if (reason === "refusal")
    return { type: "error", keep: false, text: "I can't answer this. Try to ask in a different way." };
  if (reason === "max_tokens")
    return { type: "error", keep: true, text: "The answer was too long and is cut off here." };
  return { type: "error", keep: true, text: "Something went wrong on our side, so this answer isn't complete." };
}

async function ask(question: string, res: ServerResponse, using: typeof client) {
  const stop = new AbortController();
  res.on("close", () => stop.abort()); // Stop button, closed tab, lost connection

  res.writeHead(200, {
    "content-type": "application/x-ndjson; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    "x-accel-buffering": "no", // nginx: pass everything on at once
  });
  const emit = (event: Event) => {
    if (!stop.signal.aborted) res.write(JSON.stringify(event) + "\n");
  };
  const pings = setInterval(() => emit({ type: "ping" }), 15_000);

  const approve = (question: string) =>
    new Promise<boolean>((resolve) => {
      const id = randomUUID();
      const settle = (yes: boolean) => {
        waiting.delete(id);
        resolve(yes);
      };
      waiting.set(id, settle);
      stop.signal.addEventListener("abort", () => settle(false)); // nobody there means no
      emit({ type: "approve", id, question });
    });

  try {
    await answer(question, approve, using, {
      signal: stop.signal,
      onText: (text) => emit({ type: "text", text }),
      onStep: (tool, state) => emit({ type: "step", text: steps[tool] ?? "Work on it", state }),
    });
    emit({ type: "done" });
  } catch (error) {
    console.error(stop.signal.aborted ? "[chat] stopped by the user" : `[chat] ${explain(error)}`);
    emit(problem(error));
  } finally {
    clearInterval(pings);
    res.end();
  }
}

const Question = z.object({ question: z.string().trim().min(1).max(2000) });
const Decision = z.object({ id: z.string(), yes: z.boolean() });

export const app = (using = client) =>
  createServer(async (req, res) => {
    const reply = (status: number, text = "") => void res.writeHead(status).end(text);
    try {
      const route = `${req.method} ${req.url}`;
      if (route === "GET /") {
        res.setHeader("content-type", "text/html; charset=utf-8");
        return reply(200, await readFile("index.html", "utf8"));
      }
      // Other websites can't send this type to us without asking first.
      if (req.headers["content-type"] !== "application/json") return reply(415);

      if (route === "POST /ask") {
        const body = Question.safeParse(await json(req));
        return body.success ? await ask(body.data.question, res, using) : reply(400);
      }
      if (route === "POST /approve") {
        const { id, yes } = Decision.parse(await json(req));
        const settle = waiting.get(id);
        settle?.(yes);
        return reply(settle ? 204 : 410); // 410: too late
      }
      reply(404);
    } catch (error) {
      console.error(error);
      if (!res.headersSent) reply(400);
    }
  });
```

Four places deserve a second look:

- **`res.on("close")`** covers the Stop button, a closed tab and a lost connection. All three end the request to the model through the same signal.
- **`approve()`** replaces the terminal question from lesson 021. The loop waits for a promise, and the second route settles it. The ID is random and works once.
- **`problem()`** has the sentences for users. `explain()` has the ones for you, and they go to the log.
- **The pings and headers** are for the proxies between you and the user. Some collect a response until it's complete, and some cut connections that are quiet while a person thinks about a refund.

And `serve.ts`:

```ts
import { app } from "./chat.ts";

// Only reachable from this computer.
app().listen(3000, "127.0.0.1", () => console.error("http://127.0.0.1:3000"));
```

This is for your own machine. In a real app, the user is signed in, and only that user's session may approve that user's refunds. With more than one server, `waiting` also has to live somewhere they all can reach.

### Part E: the page

Create `index.html`:

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Support assistant</title>
<style>
  body { font: 16px/1.5 system-ui; max-width: 42rem; margin: 2rem auto; padding: 0 1rem; }
  article { border-top: 1px solid #ccc; padding: 1rem 0; }
  p { white-space: pre-wrap; margin: .5rem 0; }
  .question { font-weight: 600; }
  .step, .note { color: #555; }
  .problem { color: #a40000; }
  .approve { border: 2px solid #a35c00; border-radius: 6px; padding: .75rem; }
  .approve button { margin-right: .5rem; }
  form { display: flex; gap: .5rem; position: sticky; bottom: 0; background: #fff; padding: 1rem 0; }
  input { flex: 1; }
  input, button { font: inherit; padding: .5rem .75rem; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>

<h1>Support assistant</h1>
<main id="log"></main>
<form id="form">
  <input id="question" aria-label="Your question" autocomplete="off" required maxlength="2000">
  <button id="ask">Ask</button>
  <button id="stop" type="button" hidden>Stop</button>
</form>
<div id="live" class="sr-only" role="status"></div>

<script type="module">
const [log, form, question, ask, stop, live] =
  ["log", "form", "question", "ask", "stop", "live"].map((id) => document.getElementById(id));
const marks = { running: "…", done: "✓", failed: "✗ not done" };

// textContent, never innerHTML: the model's text is input from outside.
function add(parent, tag, text = "", className = "") {
  const element = Object.assign(document.createElement(tag), { textContent: text, className });
  parent.append(element);
  return element;
}

const post = (url, body, signal) =>
  fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });

// A chunk from the network can hold half an event, or three.
async function* events(response) {
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  for (let rest = ""; ; ) {
    const { done, value } = await reader.read();
    if (done) return;
    const lines = (rest + value).split("\n");
    rest = lines.pop();
    for (const line of lines) yield JSON.parse(line);
  }
}

function askPerson(turn, { id, question }) {
  const box = add(turn, "div", "", "approve");
  add(box, "p", question);
  for (const [label, yes] of [["Yes, refund", true], ["No", false]]) {
    add(box, "button", label).onclick = async () => {
      for (const button of box.querySelectorAll("button")) button.remove();
      const { ok } = await post("/approve", { id, yes }).catch(() => ({ ok: false }));
      add(box, "p", ok ? `You said ${yes ? "yes" : "no"}.` : "Your answer didn't arrive.", "note");
    };
  }
  live.textContent = question;
}

async function run(text) {
  const turn = add(log, "article");
  add(turn, "p", text, "question");
  const status = add(turn, "p", "Thinking…", "note");
  live.textContent = "Thinking";

  const controller = new AbortController();
  stop.onclick = () => controller.abort();
  let paragraph, step, end;

  const handle = (event) => {
    if (event.type === "text") {
      paragraph ??= add(turn, "p", "", "answer");
      paragraph.append(event.text);
    } else if (event.type === "step") {
      if (event.state === "running") step = add(turn, "p", "", "step");
      step.textContent = `${event.text} ${marks[event.state]}`;
      paragraph = undefined; // what comes next is a new thought
    } else if (event.type === "approve") {
      askPerson(turn, event);
    } else if (event.type === "done" || event.type === "error") {
      end = event;
    } // ignore everything else, such as pings
    status.hidden = Boolean(paragraph) || event.type === "approve";
  };

  try {
    const response = await post("/ask", { question: text }, controller.signal);
    if (!response.ok) throw new Error(response.status);
    for await (const event of events(response)) {
      const atBottom = innerHeight + scrollY >= document.body.scrollHeight - 40;
      handle(event);
      if (atBottom) scrollTo(0, document.body.scrollHeight);
    }
    end ??= { type: "error", keep: true, text: "The connection was lost, so this answer isn't complete." };
  } catch {
    end = controller.signal.aborted
      ? { type: "error", keep: true, text: "You stopped this answer." }
      : { type: "error", keep: true, text: "The connection failed, so there is no complete answer. Your question is still in the box." };
  }

  status.remove();
  turn.querySelectorAll(".approve button").forEach((button) => button.remove());
  if (end.keep === false) turn.querySelectorAll(".answer").forEach((element) => element.remove());
  if (end.type === "error") add(turn, "p", end.text, "problem");
  live.textContent = [paragraph?.isConnected && paragraph.textContent, end.text].filter(Boolean).join("\n");
  return end.type === "done";
}

form.onsubmit = async (event) => {
  event.preventDefault();
  if (ask.disabled) return;
  ask.disabled = true;
  stop.hidden = false;
  const text = question.value.trim();
  if (text && (await run(text)) && question.value.trim() === text) question.value = "";
  ask.disabled = false;
  stop.hidden = true;
};
</script>
</html>
```

Start it and open http://127.0.0.1:3000:

```bash
npx tsc
node serve.ts              # Claude
LLM=local node serve.ts    # Ollama
```

Now be a difficult user. For steps 2 to 4, take the limit of four sentences out of `system` in `assistant.ts` and restart the server, so that the answers are long enough to interrupt:

1. Ask `Fabrikam says they paid twice on 29 December. If that's true, refund the second payment.` Click **No**. Ask again and click **Yes, refund**. Do the steps and the model's text say the same thing?
2. Ask `Explain in 500 words how to handle angry customers.` and click **Stop** halfway. The `[llm]` line in the terminal should say "no complete message" right away. If it appears much later, the model kept writing for nobody.
3. Ask it again, and stop the *server* with Ctrl+C while it writes. The page should admit that the answer isn't complete, and your question should still be in the box.
4. Scroll up while a long answer is being written. The page should leave you there.
5. Turn on your screen reader (VoiceOver, Narrator or Orca) and ask something short. You should hear "Thinking" and then the whole answer once.

### Part F: test the failures

The fake from lesson 021 sends a whole message at once. This one sends events, and can pause in the middle. Create `chat.test.ts`:

```ts
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import Anthropic from "@anthropic-ai/sdk";
import { app } from "./chat.ts";

async function until(ok: () => boolean) {
  for (let i = 0; i < 200 && !ok(); i++) await sleep(5);
  assert.ok(ok(), "it never happened");
}

type Part = object | Promise<unknown>;
const text = (text: string): Part[] => [
  { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
  { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } },
];
const refund: Part[] = [
  { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "t1", name: "refund_duplicate", input: {} } },
  { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: '{"paymentId":"P-204"}' } },
  { type: "content_block_stop", index: 0 },
];
const stop = (stop_reason: string): Part[] => [
  { type: "message_delta", delta: { stop_reason }, usage: { output_tokens: 5 } },
  { type: "message_stop" },
];

// Plays the API: one list of events per request. A promise in the list is a pause.
async function start(t: test.TestContext, ...replies: Part[][]) {
  const signals: AbortSignal[] = [];
  const using = new Anthropic({
    apiKey: "test",
    maxRetries: 0,
    fetch: async (_url, init) => {
      const parts = replies[signals.length]!;
      signals.push(init!.signal!);
      const message = { id: "msg_test", type: "message", role: "assistant", model: "fake", content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 1 } };
      async function* body() {
        for (const part of [{ type: "message_start", message }, ...parts]) {
          if (part instanceof Promise) await part;
          else yield Buffer.from(`event: ${(part as any).type}\ndata: ${JSON.stringify(part)}\n\n`);
        }
      }
      return new Response(Readable.toWeb(Readable.from(body())) as ReadableStream, {
        headers: { "content-type": "text/event-stream" },
      });
    },
  });
  const server = app(using).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => (server.closeAllConnections(), server.close()));

  const post = (path: string, body: object, signal?: AbortSignal) =>
    fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal,
    });
  const ask = async (signal?: AbortSignal) => {
    const res = await post("/ask", { question: "Did Fabrikam pay twice?" }, signal);
    const lines = createInterface({ input: Readable.fromWeb(res.body as any) })[Symbol.asyncIterator]();
    return {
      next: async () => JSON.parse((await lines.next()).value!),
      rest: async () => {
        const all: any[] = [];
        for await (const line of lines) all.push(JSON.parse(line));
        return all;
      },
    };
  };
  return { ask, post, signals };
}

test("the page gets the first words while the model is still writing", async (t) => {
  const { promise, resolve } = Promise.withResolvers();
  const { ask } = await start(t, [...text("Yes, "), promise, ...text("twice."), ...stop("end_turn")]);
  const events = await ask();
  assert.deepEqual(await events.next(), { type: "text", text: "Yes, " });
  resolve(null); // only now does the model go on
  assert.deepEqual(await events.rest(), [{ type: "text", text: "twice." }, { type: "done" }]);
});

test("a stream that fails halfway ends with an error, without internal details", async (t) => {
  const overloaded = { type: "error", error: { type: "overloaded_error", message: "internal detail" } };
  for (const ending of [[overloaded], [], stop("max_tokens")]) {
    const { ask } = await start(t, [...text("Checkout was"), ...ending]);
    const [first, last, ...more] = await (await ask()).rest();
    assert.equal(first.text, "Checkout was");
    assert.equal(last.type, "error");
    assert.equal(last.keep, true);
    assert.doesNotMatch(last.text, /internal|overloaded/);
    assert.equal(more.length, 0);
  }
});

test("after a refusal, the text has to go", async (t) => {
  const { ask } = await start(t, [...text("First you"), ...stop("refusal")]);
  assert.equal((await (await ask()).rest()).at(-1).keep, false);
});

test("Stop ends the request to the model", async (t) => {
  const { ask, signals } = await start(t, [...text("Once upon"), new Promise(() => {})]);
  const user = new AbortController();
  await (await ask(user.signal)).next();
  assert.equal(signals[0]!.aborted, false);
  user.abort();
  await until(() => signals[0]!.aborted);
});

test("Stop while we wait for a person means no", async (t) => {
  const { ask, post } = await start(t, [...refund, ...stop("tool_use")]);
  const user = new AbortController();
  const events = await ask(user.signal);
  await events.next(); // the step
  const { id } = await events.next();
  user.abort();
  await sleep(50);
  assert.equal((await post("/approve", { id, yes: true })).status, 410);
}); // the next test shows that P-204 is still paid

test("a yes in the browser refunds the payment, and the step comes from our code", async (t) => {
  const { ask, post } = await start(t, [...refund, ...stop("tool_use")], [...text("Refunded."), ...stop("end_turn")]);
  const events = await ask();
  assert.equal((await events.next()).state, "running");
  const { id, question } = await events.next();
  assert.match(question, /Refund 89\.00 EUR to Fabrikam/);
  assert.equal((await post("/approve", { id, yes: true })).status, 204);
  assert.deepEqual((await events.rest()).map((e) => e.state ?? e.type), ["done", "text", "done"]);
});
```

```bash
npx tsc && node --test
```

All 23 tests should pass: 17 old ones and six new ones. The first new one is the proof that you're streaming. The fake model goes on only after the page has received the first words, so a server that collects the answer would wait forever.

Then break something. In `problem()`, change `keep: false` to `keep: true`. The refusal test fails. Put it back.

Keep the folder. Each round still sends the instructions, the tools and the whole conversation again. Lesson 023 makes that cheaper and faster.

## Examples from daily work

| Situation | What to do |
| --- | --- |
| It streams on your laptop, but in production the text arrives all at once | Something in between is buffering: a proxy, compression or the hosting platform. Run `curl -N` against each layer to find it |
| The assistant is quiet for 20 seconds while it searches | Show the steps from your code. If one step is slow, say what it's waiting for |
| Support reports "the answer just stopped" | Look for a page that treats the end of the connection as success. It needs a "done" event, and your log needs the `stop_reason` |
| A form is filled in from a PDF by the model | Don't stream fields into the form. Show progress, validate, then fill everything in at once and mark the uncertain fields |
| A commit message generator in a git hook | No streaming. It's short, and the next program needs the complete text |
| Users click **Ask** three times | Show a status within 0.1 seconds and disable the button, but leave the text box usable |

## Practice

1. **Offer "Try again".** Add the button after an error. Think first: what if a refund was already done in the answer that failed? Show that case in the interface, and write a test for it.
2. **Check a tool you use.** Take an AI feature at work or a chat app. Press Stop, switch off the network halfway, and use only the keyboard. Write down what you know at each moment, and what you have to guess. Choose the one change that would help most.
3. **Measure your own feature.** Log time to first text and total time for 20 real questions. Look at the slowest ones, not the average. Is the wait in the thinking, in your tools or in the number of rounds?

## Key takeaways

- Streaming shortens the wait for the first words, not the total. Measure both.
- A stream can fail after the 200. End your own streams with "done" or "error", and treat a missing end as an error.
- The SDK doesn't retry once a stream has started. Before you do, check what has already been done.
- Show text early, but let code act only on complete, checked messages. Remove the text after a refusal.
- Report steps and results from your code. Ask for approval with the real data, and take silence as a no.
- Stop has to reach the model, and a screen reader needs the finished answer, not the fragments.

## Go deeper

- [Claude docs: Streaming messages](https://platform.claude.com/docs/en/build-with-claude/streaming), and [streaming refusals](https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/handle-streaming-refusals)
- [Claude docs: Handle errors](https://platform.claude.com/docs/en/api/handle-errors), with a section on errors in a stream
- [Nielsen Norman Group: Response times](https://www.nngroup.com/articles/website-response-times/), on the three limits, and the [2026 study on waiting for LLM answers](https://arxiv.org/abs/2604.06183)
- [Smashing Magazine: Making immersive LLM chat experiences more accessible](https://smashingmagazine.com/2026/11/making-immersive-llm-chat-experiences-more-accessible/)

**Next:** 023 · Prompt caching, cost and latency.
