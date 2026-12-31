---
title: "020 · Structured output and JSON you can trust"
description: Get JSON that matches a schema from a model, know exactly what that guarantee covers, and add the checks in your own code that turn valid JSON into data you can act on.
sidebar:
  order: 20
  label: "020 · Structured output"
---

**Module:** 4. Building with LLM APIs · **Time:** about 40 minutes · **You'll need:** the `llm-app/` folder from lesson 019, and Claude or Ollama as set up there.

## Why this matters for your job

In lesson 019 a person read the answer. As soon as code reads it, "almost right" stops being good enough: a date in the wrong format breaks an import, and an invented number ends up in a report. Getting valid JSON from a model used to be the hard part, and today it's one request field. What remains is making sure that the values are true, and that part is yours. This lesson covers both.

## Explanation

### 1. Four questions, and the schema answers two

When a model returns data, four different things can be wrong with it:

| Question | Example of a failure | Who answers it |
| --- | --- | --- |
| Is it JSON? | A Markdown fence around it, or a missing `}` | Structured output |
| Does it have the right shape? | `"customers"` instead of `customersAffected`, a string instead of a number | Structured output |
| Does it follow your rules? | `"9.07 am"` where you need `09:07`, an end before the start | Your code |
| Is it true? | 340 customers, when the notes give no number | Your code in part, then a person |

A bug report that says "the AI returned bad JSON" can mean any of the four. Find out which one before you change anything.

### 2. How it works

You send a JSON Schema in `output_config.format`:

```json
{
  "model": "claude-opus-5-6",
  "max_tokens": 8000,
  "messages": [{ "role": "user", "content": "…" }],
  "output_config": {
    "format": {
      "type": "json_schema",
      "schema": {
        "type": "object",
        "properties": { "area": { "type": "string", "enum": ["checkout", "login", "other"] } },
        "required": ["area"],
        "additionalProperties": false
      }
    }
  }
}
```

This isn't a politely worded prompt. The API compiles your schema into a grammar and holds the output to it (lesson 001: generation picks one token at a time, so the choice can be limited to tokens that fit). The JSON arrives as normal text in a `text` block, and you still parse it. Thinking isn't affected by the schema.

The guarantee has three gaps:

- **The answer didn't finish.** With `max_tokens` or `refusal`, the text may not match the schema. Parse only when `stop_reason` is `end_turn`.
- **The model couldn't match the schema.** This is rare. On Claude Opus 5.6 you get a 200 with `stop_reason: "schema_enforcement_failed"`. Throw the answer away and send the request again. If it fails twice, the prompt and the schema probably ask for different things.
- **Part of your schema isn't enforced.** That's the next section.

### 3. The schema you write isn't the schema that's enforced

The API supports a subset of JSON Schema:

| Works | Returns a 400 | Accepted, but not enforced |
| --- | --- | --- |
| Basic types, `enum`, `const`, `anyOf`, `required` | `minimum`, `maximum`, `oneOf`, `not` | `minLength`, `maxLength` |
| Formats such as `date`, `email` and `uuid`, simple `pattern`s | Recursive schemas, `minItems` above 1 | |
| | `additionalProperties` other than `false` | |

Few people write JSON Schema by hand. In TypeScript you describe the data once with **Zod**, and get the schema, the type and a validator from it. The SDK's `zodOutputFormat()` converts the Zod schema and moves every rule it doesn't send as a constraint into the field's `description`. The model then reads `{minimum: 1}` as a hint, and nothing enforces it.

So **validate the answer with the original Zod schema, every time**. It isn't double work: it's the only place where those rules are applied.

The SDK also has `client.messages.parse()`, which does the call and the validation in one step. It's fine for a script. For anything you'll have to debug, note that it throws while parsing: a cut-off answer gives you "Unterminated string in JSON", without the `stop_reason` that explains it or the usage you paid for. That's why you'll keep `ask()` from lesson 019 and add the validation yourself.

### 4. Give the model a way to say "I don't know"

A schema is a form that has to be filled in. If a field is a required number and the input has no number, the model has to write one anyway, and it will look like all the others. You have caused the hallucination.

- **Make every field required, and allow `null`** where the input might not have the value. An optional field is worse: the model may leave it out even when the value is there, and you can't tell the difference.
- **Put `other` or `not_stated` in every enum** that doesn't cover all cases.
- **Say what each field means** in its description. "When it started" could be the deploy, the first error or the first complaint. "When customers could first notice it" is one moment.

Two more habits help. **Don't ask for what you can calculate**: ask for the start and the end, and let your code do the subtraction. And **don't add a "reasoning" field** so that the model thinks first. That trick comes from models without built-in thinking. Current ones think before they write the JSON, and Claude's docs warn that asking for step-by-step reasoning in a field can lead to a refusal.

### 5. Ask for evidence

You can't check in general whether a value is true. You can ask for something that's easy to check: **the exact words the value came from**. Your code then looks for those words in the input. If they aren't there, the value has no support.

This catches invented values and invented sources. It doesn't catch a real quote that was misunderstood. So the result of a failed check isn't an error message. It's a flag that sends the record to a person.

It's tempting to send failed checks back to the model with "fix this". For a wrong format, that's fine. For a missing fact it's a bad idea, because you're pressing the model for a value it doesn't have.

## Tutorial

You'll turn the incident notes from lesson 019 into a record for a database, with a list of reasons for a person to look at it. The notes don't say how many customers were affected, and that's the field to watch.

### Part A: describe the data once

In `llm-app/`:

```bash
npm install zod
```

Create `incident.ts`:

```ts
import { z } from "zod";

// null means "the notes don't say". Otherwise: the words from the notes, then the value.
const fact = <T extends z.ZodType>(value: T, meaning: string) =>
  z
    .object({ quote: z.string().describe("The words in the notes that say so, copied exactly"), value })
    .nullable()
    .describe(`${meaning} Null if the notes don't say.`);

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const Incident = z.object({
  area: z.enum(["checkout", "login", "search", "other"]).describe("What customers couldn't use."),
  startedAt: fact(time, "When customers could first notice it, HH:MM."),
  endedAt: fact(time, "When it worked again for customers, HH:MM."),
  customersAffected: fact(z.number().int().min(1), "How many customers were affected."),
  moneyAffected: fact(z.boolean(), "Whether any customer paid a wrong amount."),
  causeFixed: fact(z.boolean(), "Whether the root cause is fixed. A rollback alone is not a fix."),
});
export type Incident = z.infer<typeof Incident>;

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** Arithmetic is your job, not the model's. */
export function duration({ startedAt, endedAt }: Incident): number | null {
  return startedAt && endedAt && minutes(endedAt.value) - minutes(startedAt.value);
}

/** Reasons for a person to look at this record. An empty list means that no check failed. */
export function doubts(incident: Incident, notes: string): string[] {
  const flat = (text: string) => text.replace(/\s+/g, " ").trim();
  const found: string[] = [];

  for (const [field, fact] of Object.entries(incident)) {
    if (fact === null) {
      found.push(`${field}: the notes don't say`);
    } else if (typeof fact === "object") {
      const quote = flat(fact.quote);
      if (!quote || !flat(notes).includes(quote)) found.push(`${field}: "${quote}" is not in the notes`);
      else if (typeof fact.value !== "boolean" && !quote.includes(String(fact.value)))
        found.push(`${field}: the quote doesn't contain ${fact.value}`);
    }
  }
  const length = duration(incident);
  if (length !== null && length <= 0) found.push("endedAt: not after startedAt");
  return found;
}
```

The first half is the contract: `fact()` gives each value a quote and a way out. The second half holds the checks that no schema can express.

Look at what will be sent:

```bash
node --input-type=module -e '
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { Incident } from "./incident.ts";
console.log(JSON.stringify(zodOutputFormat(Incident).schema, null, 2));'
```

Find the time pattern and the minimum of 1. Both have become text in a `description`, even the pattern, which the API could enforce. That's section 3 in practice.

### Part B: a call that returns typed data

`ask()` already logs the call and checks `stop_reason`, so it only needs to pass the format on. Change three lines in `llm.ts`:

```ts
export type Ask = { system: string; prompt: string; maxTokens?: number; format?: Anthropic.JSONOutputFormat };

export async function ask({ system, prompt, maxTokens = 4000, format }: Ask, using = client): Promise<string> {

    output_config: { effort: "low", format },
```

Then create `json.ts`:

```ts
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { type Ask, ask, client, IncompleteAnswer, local, MODEL } from "./llm.ts";

/** The model finished, but what it wrote isn't what we asked for. */
export class InvalidAnswer extends Error {
  readonly text: string;

  constructor(reason: string, text: string) {
    super(`The answer doesn't fit the schema:\n${reason}`);
    this.name = "InvalidAnswer";
    this.text = text;
  }
}

type AskJson<S> = { system: string; prompt: string; schema: S; maxTokens?: number };

export async function askJson<S extends z.ZodType>(
  { schema, ...question }: AskJson<S>,
  using = client,
): Promise<z.infer<S>> {
  const request = { maxTokens: 8000, ...question, format: zodOutputFormat(schema) };
  const send = () => (local ? askOllama(request) : ask(request, using));

  const text = await send().catch((error) => {
    // The one stop reason where sending the same request again can help.
    if (error instanceof IncompleteAnswer && error.stopReason === "schema_enforcement_failed") return send();
    throw error;
  });

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new InvalidAnswer("It isn't JSON.", text);
  }
  const result = schema.safeParse(data);
  if (!result.success) throw new InvalidAnswer(z.prettifyError(result.error), text);
  return result.data;
}

// Ollama's Anthropic-compatible API doesn't list `format`, so this uses its own API.
async function askOllama({ system, prompt, maxTokens, format }: Ask): Promise<string> {
  const res = await fetch("http://localhost:11434/api/chat", {
    method: "POST",
    body: JSON.stringify({
      model: MODEL,
      stream: false,
      format: format?.schema,
      options: { num_predict: maxTokens },
      messages: [
        { role: "system", content: `${system}\n\nAnswer with JSON for this schema:\n${JSON.stringify(format?.schema)}` },
        { role: "user", content: prompt },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Ollama: ${res.status} ${await res.text()}`);
  const { message, done_reason } = (await res.json()) as { message: { content: string }; done_reason: string };
  if (done_reason !== "stop") throw new IncompleteAnswer(done_reason, message.content);
  return message.content;
}
```

The order of the checks matters. First `ask()` makes sure that the answer is complete. Then come JSON, the shape and your rules. Each step has its own error, so the log tells you which of the four questions failed.

Only `schema_enforcement_failed` is sent again, and only once. A cut-off answer would be cut off again.

Now the program, `extract.ts`:

```ts
import { readFile } from "node:fs/promises";
import { explain } from "./explain.ts";
import { doubts, duration, Incident } from "./incident.ts";
import { askJson } from "./json.ts";

const system = `You turn internal incident notes into a record for our incident database.
Use only what the notes say. If the notes don't say something, the value is null.`;

const file = process.argv[2];
if (!file) {
  console.error("Usage: node extract.ts <notes file>");
  process.exit(2);
}

try {
  const notes = await readFile(file, "utf8");
  const incident = await askJson({ system, prompt: `<notes>\n${notes}\n</notes>`, schema: Incident });
  const record = { ...incident, minutes: duration(incident), needsReview: doubts(incident, notes) };
  console.log(JSON.stringify(record, null, 2));
} catch (error) {
  console.error(explain(error));
  process.exitCode = 1;
}
```

```bash
npx tsc
node extract.ts notes.txt              # Claude, about a cent
LLM=local node extract.ts notes.txt    # Ollama
```

The end of the output should look something like this:

```json
  "customersAffected": null,
  …
  "minutes": 27,
  "needsReview": [
    "customersAffected: the notes don't say"
  ]
```

Compare the record with `notes.txt`:

- Is `startedAt` 09:07, the first errors? Or 09:05 (the deploy) or 09:12 (the first report)? All three are in the notes, so the quote check accepts all three. Only the field's description separates them.
- Is `causeFixed` false? The rollback ended the incident, but the fix isn't merged.
- Did a quote fail the check because the model tidied up the text? That's a false alarm, and a cheap one.

### Part C: take away the way out

Create `guess.ts`. It asks the same questions with two schemas, three times each:

```ts
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { explain } from "./explain.ts";
import { askJson } from "./json.ts";

const notes = await readFile("notes.txt", "utf8");
const question = { system: "Fill in the incident record from the notes.", prompt: notes };

const schemas = {
  "no way out": z.object({ customersAffected: z.number().int(), severity: z.enum(["low", "high"]) }),
  "a way out": z.object({
    customersAffected: z.number().int().nullable().describe("Null if the notes don't say."),
    severity: z.enum(["low", "high", "not_stated"]),
  }),
};

for (const [name, schema] of Object.entries(schemas)) {
  for (let i = 0; i < 3; i++) {
    console.log(name, await askJson({ ...question, schema }).catch(explain));
  }
}
```

Run `node guess.ts` (or `LLM=local node guess.ts`). The notes mention neither a number of customers nor a severity.

With "no way out", every answer that comes back is valid and typed, and has no basis in the notes. Do the three runs agree with each other? If they do, that's no proof either: a guess can be consistent. With "a way out", the honest answer is possible, and you should see it much more often. Only the schema changed.

### Part D: test it without a model

The bad cases are rare in real life, so you have to make them. Create `json.test.ts`:

```ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import Anthropic from "@anthropic-ai/sdk";
import { doubts, duration, Incident } from "./incident.ts";
import { askJson, InvalidAnswer } from "./json.ts";

const notes = await readFile("notes.txt", "utf8");
const good: Incident = {
  area: "checkout",
  startedAt: { quote: "09:07 pg-prod-2 connection pool exhausted", value: "09:07" },
  endedAt: { quote: "errors gone 09:34", value: "09:34" },
  customersAffected: null,
  moneyAffected: { quote: "nobody charged twice", value: false },
  causeFixed: { quote: "fix not merged yet", value: false },
};

// Gives the answers in order, one per request.
function fake(...answers: [stop_reason: string, text: string][]) {
  const calls: any[] = [];
  const client = new Anthropic({
    apiKey: "test",
    maxRetries: 0,
    fetch: async (_url, init) => {
      const [stop_reason, text] = answers[calls.length]!;
      calls.push(JSON.parse(String(init?.body)));
      return Response.json({
        id: "msg_test", type: "message", role: "assistant", model: "fake", stop_reason,
        content: [{ type: "text", text }], usage: { input_tokens: 10, output_tokens: 5 },
      });
    },
  });
  return { client, calls };
}
const question = { system: "Extract.", prompt: notes, schema: Incident };

test("sends the schema and returns typed data", async () => {
  const { client, calls } = fake(["end_turn", JSON.stringify(good)]);
  assert.deepEqual(await askJson(question, client), good);
  const { format } = calls[0].output_config;
  assert.equal(format.type, "json_schema");
  assert.deepEqual(format.schema.required, Object.keys(good));
});

test("our own rules are checked, even if the API lets the value through", async () => {
  const bad = { ...good, startedAt: { quote: "09:07", value: "9.07 am" } };
  const { client } = fake(["end_turn", JSON.stringify(bad)]);
  await assert.rejects(askJson(question, client), (error) => {
    assert.ok(error instanceof InvalidAnswer);
    assert.match(error.message, /startedAt\.value/);
    return true;
  });
});

test("a schema failure is sent again once, a cut-off answer isn't", async () => {
  const lucky = fake(["schema_enforcement_failed", ""], ["end_turn", JSON.stringify(good)]);
  assert.deepEqual(await askJson(question, lucky.client), good);

  const unlucky = fake(["schema_enforcement_failed", ""], ["schema_enforcement_failed", ""]);
  await assert.rejects(askJson(question, unlucky.client), /schema_enforcement_failed/);
  assert.equal(unlucky.calls.length, 2);

  const cut = fake(["max_tokens", '{"area":"check']);
  await assert.rejects(askJson(question, cut.client), /max_tokens/);
  assert.equal(cut.calls.length, 1);
});

test("doubts: a good record only reports what the notes don't say", () => {
  assert.deepEqual(doubts(good, notes), ["customersAffected: the notes don't say"]);
  assert.equal(duration(good), 27);
});

test("doubts: finds an invented quote, a value that isn't in its quote, and a wrong order", () => {
  const invented = { ...good, customersAffected: { quote: "about 340 customers", value: 340 } };
  assert.match(doubts(invented, notes).join(), /"about 340 customers" is not in the notes/);

  const moved = { ...good, endedAt: { quote: "errors gone 09:34", value: "09:31" } };
  assert.match(doubts(moved, notes).join(), /endedAt: the quote doesn't contain 09:31/);

  const swapped = { ...good, startedAt: good.endedAt, endedAt: good.startedAt };
  assert.match(doubts(swapped, notes).join(), /not after startedAt/);
});
```

```bash
npx tsc && node --test
```

All ten tests should pass, including the five from lesson 019. The second test is the important one: the value `"9.07 am"` satisfies the schema the API enforces, and your own validation stops it.

Then break a check to see that it's covered. In `doubts()`, replace `if (!quote || !flat(notes).includes(quote))` with `if (!quote)`. The last test fails. Put it back.

Keep the folder. In lesson 021 the model gets to choose which of your functions to call, and the same kind of schema describes their inputs.

## Examples from daily work

| Situation | What to do |
| --- | --- |
| Old code cuts the JSON out of the answer with a regex | Replace it with `output_config.format`, and keep the validation |
| Support emails become tickets with a priority | An enum that includes `not_stated`. If the priority is missing, a person decides |
| Invoices are read into the accounting system | Ask for the lines and the total, add up the lines in code, and flag any difference |
| Your schema from an OpenAPI file returns a 400 | Look for `nullable`, `oneOf` and `minimum`. Use `anyOf` with `null` instead of `nullable`, and move the limits into your own validation |
| An old example forces a tool call with `tool_choice` just to get JSON | Current Opus and Sonnet models reject forced tool use with a 400. Use `output_config.format` |
| An object with arbitrary keys always comes back as `{}` | Only the keys you list can be returned. Ask for a list of `{ key, value }` instead |

## Practice

1. **Add a field.** Add `reportedBy` to the record, with a quote. Decide what it should be when the notes say "a customer called". Write the test first, then run it on three notes of your own: one complete, one with half the facts missing, and one that isn't about an incident at all. What does the last one return, and what should it return?
2. **Use it at work.** Pick a text that someone copies into a form or a spreadsheet by hand. Write the Zod schema and at least two checks that compare values with each other or with the source. Run it on ten real cases that your company allows you to send. Count two things: how many records were flagged, and how many wrong ones were **not** flagged.
3. **Look for forms without a way out.** Find a schema or a JSON prompt in code you know. Which required fields could be missing from the input? What does the model return today when they are?

## Key takeaways

- Structured output settles whether the answer is JSON and has the right shape. Your rules and the truth of the values are still your job.
- Parse only when `stop_reason` is `end_turn`. Send the request again on `schema_enforcement_failed`, once.
- Describe the data once with Zod and validate every answer with it. Rules the API can't enforce are only hints to the model.
- Make fields required and allow `null`. A required field without a way out produces made-up values.
- Ask for the quote behind each value and look for it in the input. Calculate in code whatever can be calculated.
- A failed check should send the record to a person, not press the model for another answer.

## Go deeper

- [Claude docs: Structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs), with the [schema rules](https://platform.claude.com/docs/en/build-with-claude/structured-outputs/schema-rules) and [troubleshooting](https://platform.claude.com/docs/en/build-with-claude/structured-outputs/troubleshooting)
- [Zod docs: JSON Schema](https://zod.dev/json-schema)
- [Ollama docs: Structured outputs](https://docs.ollama.com/capabilities/structured-outputs)
- [Understanding JSON Schema](https://json-schema.org/understanding-json-schema/), the friendly reference

**Next:** 021 · Tool use (function calling).
