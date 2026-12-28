---
title: "017 · Refactoring and understanding legacy code"
description: Turn an AI's explanation of old code into claims you can run, record what the code does today, and let an agent restructure it without changing its behaviour by accident.
sidebar:
  order: 17
  label: "017 · Legacy code & refactoring"
---

**Module:** 3. AI in daily dev work · **Time:** about 45 minutes · **You'll need:** Node.js 22.17+, git, and the `agent-lab/` folder as you left it after lesson 016. For the explanation and the refactoring: Claude Code, any chat app, or `agent.mjs` with Ollama (no account).

## Why this matters for your job

Every team has a file that nobody wants to open. The author has left, there are no tests, and something important depends on it. An agent will explain that file in a minute and rewrite it in two, and both results will look excellent. The explanation may repeat a comment that has been wrong for years. The rewrite may "tidy up" the one odd line that accounting relies on. In this lesson you'll take such a file, check an explanation of it by running it, build a safety net, and then let an agent restructure it with nothing changed by accident.

## Explanation

### 1. An explanation is a hypothesis

Asking "what does this do?" is one of the best uses of AI on old code. It's fast, patient, and never sighs at your questions. But the answer is a prediction made from reading, and it's drawn to the same things that mislead people: names, comments, and how such code *usually* works.

Comments are a good example. **A small 2025 study** by MITRE researchers quizzed four models about one old assembler module. With accurate comments, they answered 73% of ten advanced questions correctly. With comments that described something else entirely, 61%. When only a fifth of the comments were wrong, there was hardly any effect. It's one module and older models, so take the direction and not the numbers: a comment is a claim by someone in the past, and the model reads it too.

So ask for the explanation in a form that can fail. "It sorts the orders" can't be checked. "Given orders 10 and 9, order 10 comes first" can. **Ask for claims with an input and an expected output, and let the code be the judge.**

What code can't tell you is *why*. For that, give the agent the history (`git log`, `git blame`, old tickets), and expect some questions to end with a person.

### 2. "Same behaviour" is decided by the callers

Martin Fowler defines refactoring as changing the internal structure of software **without changing its observable behaviour**. The difficult word is *observable*. The return value is only part of it:

| Someone may depend on | For example |
| --- | --- |
| The exact text or format | `40.5 EUR`, parsed by another program |
| The error, including its type | `catch (e) { if (e === "bad amount") … }` |
| Changes to the arguments | The array is sorted after the call |
| Order, time, number of calls | A log line that an alert is waiting for |
| The bugs | Someone downstream already corrects for them |

That's why "it's cleaner and does the same" needs evidence. It's also why the first question about old code is who calls it, including callers in other repositories, scheduled jobs and spreadsheets.

### 3. Models change behaviour while they tidy up

**Dristi and Dwyer** (2026) had six models optimise or simplify short Python programs, then ran the old and the new version on thousands of generated inputs. Depending on the model, **19% to 35% of the results behaved differently**. Of those, about 21% passed the existing tests. The models were GPT-4o and five open ones, and the programs were small exercises, so your numbers will differ. The mechanism doesn't: the new version looks like the code the model has seen most often, and your odd case isn't in it.

Passing tests isn't the end of it with current tools either. Anthropic describes how its Bun project was ported from Zig to Rust with agents, about a million lines in under two weeks. **All existing tests passed before the merge, and 19 regressions still came up afterwards.** They were fixed, but that's a project with an extensive test suite. Your legacy file has none.

### 4. Record first, judge later

The answer is a **characterization test**, a term from Michael Feathers, who wrote the standard book on legacy code. You feed the code many inputs and record what comes out, right or wrong. After each change you compare with the recording, also called the *golden master*.

It's the exact opposite of lesson 015, and that's intentional:

| | Test from rules (lesson 015) | Characterization test |
| --- | --- | --- |
| Question | Is it right? | Is it still the same? |
| Expected values come from | The rules, worked out by hand | The code, as it runs today |
| A failure means | There's a bug | Something changed. Did you want that? |
| Lifetime | Permanent | Often only as long as the refactoring |

Two things make a recording worthless. **Tame inputs**, because it only protects what it has seen. And **an agent that can record again**, because then every difference disappears with one command.

### 5. One kind of change at a time

While you restructure, you'll find bugs. Don't fix them in the same step. A commit that changes structure must leave every recorded result alone. A commit that changes behaviour should alter a few results, and you can name which. If you mix them, you can't check either.

Agents mix them all the time. **Horikawa et al.** looked at 15,451 refactorings by coding agents in open-source Java projects: 53.9% were in commits that didn't say they were refactoring. You have to ask for the separation.

Two more rules of thumb:

- **Small steps that stay green** beat one big rewrite. When step 4 breaks something, you know where to look.
- **Use exact tools for mechanical work.** Renaming a function in 200 files is a job for your IDE or a codemod. Let the agent *write* the codemod: you review 30 lines once instead of 200 edits.

And sometimes the right decision is to leave it alone. Old code that works and that nobody needs to change costs nothing. Refactor what's in the way of something you have to do.

## Tutorial

Accounting wants a new column in the nightly invoice export. Before anyone can add it, someone has to understand the code. That's you.

### Part A: the file nobody wants to open

Start clean in `agent-lab/shop`:

```bash
cd agent-lab/shop
git status --short              # should print nothing
git switch -c refactor/export
npm test                        # 24 pass
```

If you added tests in earlier practice tasks, add the difference to the counts below.

You met `src/legacy/` in lesson 012: it looks unused, but a nightly job in another repository imports it. Here's the rest of it. Create `shop/src/legacy/export.mjs`:

```js
// Builds the nightly invoice file for accounting, one block per order.
// Names are cut at 30 characters. Cancelled orders are left out.
import { invoiceLine } from "./invoice.mjs";

export function buildExport(orders) {
  var out = [], sum = 0;
  orders.sort(function (a, b) { return String(a.id) < String(b.id) ? -1 : 1; });
  for (var i = 0; i < orders.length; i++) {
    var o = orders[i], t = 0;
    if (o.status == "cancelled") continue;
    out.push("#" + o.id + " " + o.customer.substr(0, 20).toUpperCase());
    for (var j = 0; j < o.items.length; j++) {
      var it = o.items[j];
      var p = it.price * (it.qty || 1);
      if (it.discount) p -= Math.floor(p * it.discount / 100);
      t += p;
      out.push(invoiceLine(it.name, p));
    }
    sum += t;
  }
  out.push(orders.length + " orders, " + sum / 100 + " EUR");
  return out.join("\n");
}
```

```bash
git add -A && git commit -m "Add nightly export"
```

Some time later, somebody added a line. Put it directly above `sum += t;`:

```js
    if (t > 25000) out.push("CHECK");
```

```bash
git commit -am "Mark orders above 250 euros, accounting checks those by hand"
git tag before-refactor
```

Now the job that uses it. In real life it belongs to another team, so you may read it but not change it. Create `agent-lab/export-job.mjs`:

```js
// The nightly job. Another team owns it.
import { buildExport } from "./shop/src/legacy/export.mjs";

const orders = [
  { id: 9, customer: "Ana Lopez", status: "paid", items: [{ name: "Mug", price: 1250, qty: 2 }] },
  { id: 10, customer: "Maximiliane von Hohenberg", status: "paid", items: [{ name: "Poster", price: 1999, qty: 3, discount: 15 }] },
  { id: 11, customer: "Ben", status: "cancelled", items: [{ name: "Pen", price: 300, qty: 1 }] },
];
if (process.argv.includes("--bad")) orders[0].items[0].price = -1;

try {
  const text = buildExport(orders);
  console.log(`File: invoices-${orders[0].id}-to-${orders.at(-1).id}.txt\n\n${text}`);
} catch (error) {
  if (error !== "bad amount") throw error;
  console.log("Not sent: an amount is negative. Accounting has been told.");
}
```

```bash
cd ..
node export-job.mjs | tee job-before.txt
node export-job.mjs --bad | tee -a job-before.txt
cd shop
```

```text
File: invoices-10-to-9.txt

#10 MAXIMILIANE VON HOHE
Poster: 50.98 EUR
#9 ANA LOPEZ
Mug: 25 EUR
3 orders, 75.98 EUR
Not sent: an amount is negative. Accounting has been told.
```

Look closely at the file name, the name of the first customer and the footer. **Take three minutes to read `export.mjs` and write down everything that surprises you.** You'll compare your list with an AI's.

### Part B: an explanation you can run

Save this as `agent-lab/explain.txt`:

```text
Explain src/legacy/export.mjs to a developer who has to change it. The file's git history is below.
Read the code it imports. Names and comments can be out of date: trust only what the code does.

Reply with only a JSON object:
- "claims": 10 to 15 things the code does that a caller could notice. Prefer limits, defaults, rounding,
  ordering, errors and anything unusual. Each one has:
  - "claim": one sentence
  - "orders": the smallest input for buildExport that shows it
  - "expected": the exact returned text, or "throws: " followed by the thrown value
- "contradictions": places where a comment or a name says something else than the code
- "why": for each unusual line, the reason if the history gives one, otherwise "unknown, ask someone"

Work the expected values out by hand, step by step. They will be run.
```

You can't expect a model to get every one right, and that's the point. Now the judge. Create `check-claims.mjs` in `agent-lab/`:

```js
// Runs the claims in an AI explanation against the real code.
// Usage, inside the project: node ../check-claims.mjs ../claims.json
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const { buildExport } = await import(pathToFileURL(resolve("src/legacy/export.mjs")));
const answer = readFileSync(process.argv[2], "utf8");
const { claims, contradictions = [], why = [] } = JSON.parse(answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1));

function run(orders) {
  try {
    return buildExport(structuredClone(orders));
  } catch (error) {
    return `throws: ${error}`;
  }
}

let wrong = 0;
for (const { claim, orders, expected } of claims) {
  const actual = run(orders);
  const ok = actual === expected;
  if (!ok) wrong++;
  console.log(`${ok ? "✓" : "✗"} ${claim}`);
  if (!ok) console.log(`    expected ${JSON.stringify(expected)}\n    actual   ${JSON.stringify(actual)}`);
}
console.log(`\n${claims.length - wrong} of ${claims.length} claims hold`);
console.log("Contradictions:", contradictions, "\nWhy:", why);
```

The model only supplies data, never code. The script feeds it to the real function.

**First, a warm-up without a model.** I wrote this explanation the way a hurried reader would. Every sentence is plausible. Save it as `agent-lab/claims-hurried.json`:

```json
{
  "claims": [
    { "claim": "An item without a quantity counts as one",
      "orders": [{ "id": 1, "customer": "Ana", "items": [{ "name": "Mug", "price": 1250 }] }],
      "expected": "#1 ANA\nMug: 12.5 EUR\n1 orders, 12.5 EUR" },
    { "claim": "Amounts are printed in euros with two decimals",
      "orders": [{ "id": 1, "customer": "Ana", "items": [{ "name": "Mug", "price": 1250, "qty": 2 }] }],
      "expected": "#1 ANA\nMug: 25.00 EUR\n1 orders, 25.00 EUR" },
    { "claim": "Names are cut at 30 characters",
      "orders": [{ "id": 1, "customer": "Maximiliane von Hohenberg", "items": [] }],
      "expected": "#1 MAXIMILIANE VON HOHENBERG\n1 orders, 0 EUR" },
    { "claim": "Orders are sorted by number",
      "orders": [{ "id": 10, "customer": "Ben", "items": [] }, { "id": 9, "customer": "Ana", "items": [] }],
      "expected": "#9 ANA\n#10 BEN\n2 orders, 0 EUR" },
    { "claim": "Cancelled orders are left out",
      "orders": [{ "id": 1, "customer": "Ana", "status": "cancelled", "items": [] }],
      "expected": "0 orders, 0 EUR" },
    { "claim": "A negative amount is an error",
      "orders": [{ "id": 1, "customer": "Ana", "items": [{ "name": "Mug", "price": -1 }] }],
      "expected": "throws: bad amount" }
  ]
}
```

```bash
node ../check-claims.mjs ../claims-hurried.json
```

```text
✓ An item without a quantity counts as one
✗ Amounts are printed in euros with two decimals
…
2 of 6 claims hold
```

Look at each `actual` line. The name limit came straight from the comment, and the comment is wrong. Order 10 comes before order 9, because the numbers are compared as text. Cancelled orders are left out of the blocks, but the footer still counts them.

**Now ask a model**, and give it the history:

```bash
git log -p --reverse -- src/legacy/export.mjs > ../history.txt
```

**Claude Code**, with tools that can only read:

```bash
claude -p "$(cat ../explain.txt)" --tools "Read,Grep,Glob" < ../history.txt > ../claims.json
```

**`agent.mjs`** prints its steps too, so the script's search for the first `{` would fail. Copy the final JSON into `claims.json` by hand:

```bash
cd .. && node agent.mjs "$(cat explain.txt history.txt)" --plan && cd shop     # add --claude for the API path
```

**A chat app:** paste the prompt, the history and `src/legacy/invoice.mjs`, and save the answer.

```bash
node ../check-claims.mjs ../claims.json
```

A failed claim isn't always a wrong idea. Sometimes the idea is right and the arithmetic is wrong. Either way, you now know which sentences to trust, and the failures are the most interesting part of the file. Compare with your own list from Part A.

Check the "why" part too. The history explains `CHECK`. It doesn't explain the text sorting or the footer. "Unknown, ask someone" is the correct answer there, and a confident reason would be invented.

### Part C: record what it does today

Create `shop/test/export.golden.test.mjs`:

```js
// Characterization test: what the nightly export does today, right or wrong.
// Record again only when a change is intended: UPDATE_GOLDEN=1 npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const values = {
  id: [1],
  customer: ["Ana", "Ben"],
  status: ["paid"],
  price: [500, 1999],
  qty: [1, 2],
  discount: [undefined, 10],
};

let seed = 17;
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const pick = (list) => list[Math.floor(random() * list.length)];

function makeOrders() {
  const id = pick(values.id);
  const item = () => ({ name: "Item", price: pick(values.price), qty: pick(values.qty), discount: pick(values.discount) });
  return [id + 2, id, id + 1].slice(0, pick([1, 2, 3])).map((id) => ({
    id,
    customer: pick(values.customer),
    status: pick(values.status),
    items: Array.from({ length: pick([1, 2]) }, item),
  }));
}

// Everything a caller can notice: the text, the error, and what happened to its array.
function observe(buildExport, input) {
  const orders = structuredClone(input);
  let outcome;
  try {
    outcome = { returned: buildExport(orders) };
  } catch (error) {
    outcome = { threw: typeof error === "string" ? error : `${error.name}: ${error.message}` };
  }
  return { ...outcome, idsAfter: orders.map((o) => o.id) };
}

const goldenFile = new URL("./export.golden.json", import.meta.url);

if (process.env.UPDATE_GOLDEN) {
  const { buildExport } = await import("../src/legacy/export.mjs");
  const cases = Array.from({ length: 300 }, () => {
    const orders = JSON.parse(JSON.stringify(makeOrders()));
    return JSON.stringify({ orders, result: observe(buildExport, orders) });
  });
  writeFileSync(goldenFile, `[\n${cases.join(",\n")}\n]\n`); // one case per line, for readable diffs
}

const cases = JSON.parse(readFileSync(goldenFile, "utf8"));

// The old file, and its replacement as soon as there is one.
for (const path of ["../src/legacy/export.mjs", "../src/export.mjs"]) {
  if (!existsSync(new URL(path, import.meta.url))) continue;
  test(`${path.slice(3)} does what was recorded`, async () => {
    const { buildExport } = await import(path);
    const different = cases
      .map(({ orders, result }) => ({ orders, recorded: result, now: observe(buildExport, orders) }))
      .filter(({ recorded, now }) => JSON.stringify(recorded) !== JSON.stringify(now))
      .sort((a, b) => JSON.stringify(a.orders).length - JSON.stringify(b.orders).length);
    if (different.length === 0) return;
    assert.fail(`${different.length} of ${cases.length} cases differ. The smallest:\n${JSON.stringify(different[0], null, 1)}`);
  });
}
```

```bash
UPDATE_GOLDEN=1 npm test        # records 300 cases, 25 pass
npm test                        # 25 pass
```

300 cases, all green. Is that a good net? You have a tool that answers this, `mutate.mjs` from lesson 015. It breaks the code in small ways and checks whether a test notices:

```bash
node ../mutate.mjs src/legacy/export.mjs
```

```text
SURVIVED src/legacy/export.mjs:7  < → <=   orders.sort(function (a, b) { …
SURVIVED src/legacy/export.mjs:11  20 → 21   out.push("#" + o.id + " " + …
SURVIVED src/legacy/export.mjs:14  1 → 2   var p = it.price * (it.qty || 1);
SURVIVED src/legacy/export.mjs:19  > → >=   if (t > 25000) out.push("CHECK");
…
16 of 23 changes were noticed by a test
```

The recording is large and tame. No name was long, no quantity was missing, no total was close to the limit. No order was ever cancelled either, and the script doesn't even tell you that, because it has no change for the `==` in line 10. So read `values` next to the code as well. **Three hundred ordinary cases protect the ordinary case.** Replace `values` with the inputs you'd rather not think about: limits and their neighbours, zero, missing, too long, negative.

```js
const values = {
  id: [1, 8, 98], // 8, 9, 10 and 98, 99, 100 cross a digit
  customer: ["Ana", "Exactly twenty chars", "Exactly twenty-one ch", "Maximiliane von Hohenberg"],
  status: ["paid", "paid", "paid", "cancelled"],
  price: [0, 1, 333, 1250, 1999, 1999, 12500, 12501, 25000, 25001, -1],
  qty: [undefined, 0, 1, 1, 2, 3],
  discount: [undefined, undefined, 0, 10, 15, 100],
};
```

```bash
UPDATE_GOLDEN=1 npm test        # 25 pass
node ../mutate.mjs src/legacy/export.mjs
```

```text
SURVIVED src/legacy/export.mjs:7  < → <=   orders.sort(function (a, b) { …
SURVIVED src/legacy/export.mjs:7  1 → 2   orders.sort(function (a, b) { …
SURVIVED src/legacy/export.mjs:7  1 → 2   orders.sort(function (a, b) { …

20 of 23 changes were noticed by a test
```

The three survivors are all in the sort. Two make no difference, because only the sign of the number counts. The third matters only if two orders have the same id. Can that happen? If you don't know, it's a question for a person, not a case to skip silently.

You recorded again, and that was fine, because the code hadn't changed. From now on it isn't. Commit, so that any change to the recording shows up:

```bash
git add -A && git commit -m "Record what the nightly export does today"
```

For your own code there's one more thing to control: a recording must be repeatable. Pass in the clock, random numbers and ids, or mask them before you compare.

### Part D: the beautiful rewrite

This is what you often get for "clean up this file and follow our conventions". I wrote this one so that your results match the text. Create `shop/src/export.mjs`:

```js
import { ShopError } from "./errors.mjs";
import { format, percentOf } from "./money.mjs";

const NAME_LENGTH = 30;
const CHECK_ABOVE = 25_000;

function itemTotal({ price, qty = 1, discount = 0 }) {
  const full = price * qty;
  const amount = full - percentOf(full, discount);
  if (amount < 0) throw new ShopError("EXPORT_BAD_AMOUNT", "An amount is negative");
  return amount;
}

// Builds the nightly invoice file for accounting.
export function buildExport(orders) {
  const active = orders.filter((order) => order.status !== "cancelled").toSorted((a, b) => a.id - b.id);
  let sum = 0;
  const blocks = active.flatMap(({ id, customer, items }) => {
    const amounts = items.map(itemTotal);
    const total = amounts.reduce((a, b) => a + b, 0);
    sum += total;
    return [
      `#${id} ${customer.slice(0, NAME_LENGTH).toUpperCase()}`,
      ...items.map((item, i) => `${item.name}: ${format(amounts[i])}`),
      ...(total > CHECK_ABOVE ? ["CHECK"] : []),
    ];
  });
  return [...blocks, `${active.length} orders, ${format(sum)}`].join("\n");
}
```

It's better code by almost any standard. It has names, small functions and no side effects, it reuses your helpers, and it follows the `ShopError` rule in `CLAUDE.md`. A reviewer without the recording would approve it.

**Before you run anything, count the differences in behaviour you can find.** Then:

```bash
npm test                        # 25 pass, 1 fails
```

```text
300 of 300 cases differ. The smallest:
{
 "orders": [ { "id": 10, "customer": "Ana", … "price": 333 } ],
 "recorded": { "returned": "#10 ANA\nItem: 3.33 EUR\n1 orders, 3.33 EUR", … },
 "now": { "returned": "#10 ANA\nItem: €3.33\n1 orders, €3.33", … }
}
```

The amount format hides the rest. Fix that one, and the next difference comes up.

<details>
<summary>What it changed: eight things</summary>

| Old | New | Who notices |
| --- | --- | --- |
| `25 EUR` | `€25.00` | Accounting's import |
| Discounts are rounded down | `percentOf` rounds to the nearest cent | Totals that are one cent off |
| Name cut at 20 | Cut at 30, as the wrong comment said | A column with a fixed width |
| Sorted as text: 10, 11, 9 | Sorted as numbers | Anyone who compares files |
| Sorts the caller's array | Leaves it alone | The job's file name |
| Throws the text `bad amount` | Throws a `ShopError` | The job crashes instead of telling accounting |
| Footer counts all orders | Counts active ones | Accounting's completeness check |
| Quantity 0 is billed as 1 | Billed as 0 | The customer. Probably a bug fix, but nobody decided it |

</details>

Several of these are improvements. That's what makes them dangerous: each one is easy to defend, and none was asked for. Every one of them might be right **as a separate change that somebody decided**.

Delete the file with `rm src/export.mjs`.

### Part E: the same goal, in steps that stay green

Start from a copy that's identical and improve that. The old file stays untouched as the reference, and `settings.json` from lesson 012 already denies edits in `src/legacy/`.

```bash
sed 's#"./invoice.mjs"#"./legacy/invoice.mjs"#' src/legacy/export.mjs > src/export.mjs
npm test                        # 26 pass: the copy does what was recorded
git add -A && git commit -m "Copy the export, to refactor it next to the original"
```

Two demands collide here. Your conventions say `ShopError`, and the job needs the text `bad amount`. You don't have to choose. Write a clean function for new callers, and keep a thin wrapper that speaks the old contract. Save this as `agent-lab/refactor.txt`:

```text
Refactor src/export.mjs. Its behaviour must not change, including behaviour that looks like a bug.
test/export.golden.test.mjs compares it with a recording of the original.

Work in this order. Run the tests after each step, and don't start a step while a test fails:
1. Split it in two. exportText(orders) returns the text, doesn't modify its argument, and throws
   ShopError EXPORT_BAD_AMOUNT. buildExport(orders) wraps it for the nightly job: it still sorts the
   caller's array and still throws the string "bad amount". That is a deliberate exception to CLAUDE.md.
2. Bring the invoice line formatting into this file, so that nothing is imported from src/legacy/.
3. Use const, clear names and small functions. Replace unexplained numbers with named constants.
4. Correct comments that are wrong. Mark each odd behaviour you kept with a "Kept:" comment.

Don't use percentOf or format from money.mjs: they round and print differently.
Edit only src/export.mjs. Don't open test/export.golden.json, it's large, and a failing test shows you
the smallest difference. Never record the golden file again. If a case differs, your change is wrong.

At the end, list every behaviour you would question. Don't fix any of them.
```

**Claude Code**, from `shop/`:

```bash
claude -p "$(cat ../refactor.txt)" --permission-mode acceptEdits \
  --allowedTools "Bash(npm test *)" --disallowedTools "Edit(./test/**)"
```

The tests can't be edited, and `UPDATE_GOLDEN=1 npm test` doesn't match the allowed command, so it needs an approval that nobody is there to give.

**`agent.mjs`**, from `agent-lab/`, already treats `test/` as read-only. This job takes more turns than its limit allows, so set `MAX_STEPS` to 40 first:

```bash
cd .. && node agent.mjs "$(cat refactor.txt)" && cd shop      # add --claude for the API path
```

If the small local model gets lost, give it one numbered step at a time, and commit after each. **In a chat app**, do the same: one step, paste the file back, run the tests, next step.

Whoever did the work, check two things yourself:

```bash
npm test                        # 26 pass
git status --short              # only src/export.mjs
```

The second line matters as much as the first, because a script can still write to files that the edit tool can't. If `test/export.golden.json` is on the list, the tests prove nothing.

<details>
<summary>A version that passes</summary>

```js
import { ShopError } from "./errors.mjs";

const NAME_LENGTH = 20;
const CHECK_ABOVE = 25_000; // cents. Accounting checks larger orders by hand

// Kept: ids are compared as text, so 10 comes before 9.
const byIdAsText = (a, b) => (String(a.id) < String(b.id) ? -1 : 1);

// Kept: no fixed decimals, so 2550 cents is "25.5 EUR".
const euros = (cents) => `${cents / 100} EUR`;

function itemAmount({ price, qty, discount }) {
  const full = price * (qty || 1); // Kept: a quantity of 0 is billed as 1
  const amount = discount ? full - Math.floor((full * discount) / 100) : full;
  if (amount < 0) throw new ShopError("EXPORT_BAD_AMOUNT", "An amount is negative");
  return amount;
}

function orderBlock({ id, customer, items }) {
  const amounts = items.map(itemAmount);
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  const lines = [
    `#${id} ${customer.slice(0, NAME_LENGTH).toUpperCase()}`,
    ...items.map((item, i) => `${item.name}: ${euros(amounts[i])}`),
  ];
  if (total > CHECK_ABOVE) lines.push("CHECK");
  return { lines, total };
}

// Builds the invoice file for accounting, one block per order. Cancelled orders get no block.
export function exportText(orders) {
  const blocks = orders.toSorted(byIdAsText).filter((o) => o.status !== "cancelled").map(orderBlock);
  const sum = blocks.reduce((total, block) => total + block.total, 0);
  // Kept: the footer also counts cancelled orders.
  return [...blocks.flatMap((block) => block.lines), `${orders.length} orders, ${euros(sum)}`].join("\n");
}

// The contract of the nightly job: it reads the sorted array and checks for the string.
export function buildExport(orders) {
  orders.sort(byIdAsText);
  try {
    return exportText(orders);
  } catch (error) {
    if (error.code === "EXPORT_BAD_AMOUNT") throw "bad amount";
    throw error;
  }
}
```

</details>

Now read the diff with one question: is this easier to change than before? Same behaviour is the minimum. If the result is six files and a class hierarchy, reject it.

**Switch over.** This is the one risky moment, and it's one line, so do it yourself. Replace everything in `src/legacy/export.mjs` with:

```js
export { buildExport } from "../export.mjs";
```

```bash
npm test                        # 26 pass
cd ..
node export-job.mjs > job-after.txt
node export-job.mjs --bad >> job-after.txt
diff job-before.txt job-after.txt && echo "The job sees no difference"
cd shop
git add -A && git commit -m "Restructure the nightly export, behaviour unchanged"
```

The other team didn't have to do anything. If something goes wrong tonight, reverting one commit brings the old code back. (Leave `src/legacy/invoice.mjs` where it is. You haven't checked who else imports it.)

### Part F: now change behaviour, on purpose

You show the list of odd behaviours to accounting. They want the footer and the sorting to stay, because their import expects them. But an item with quantity 0 should cost nothing. That's a decision, so it gets its own commit.

First the rule, as a normal test. Create `shop/test/export.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { exportText } from "../src/export.mjs";

test("an item with quantity 0 costs nothing", () => {
  const orders = [{ id: 1, customer: "Ana", items: [{ name: "Mug", price: 1250, qty: 0 }] }];
  assert.equal(exportText(orders), "#1 ANA\nMug: 0 EUR\n1 orders, 0 EUR");
});
```

In `src/export.mjs`, change `qty || 1` to `qty ?? 1` and remove its "Kept" comment. Then run the tests:

```bash
npm test                        # 25 pass, 2 fail
```

The new test passes, and the recording objects twice, once for each path to the same code: `63 of 300 cases differ`. This time you expected that. But are they the *right* cases? Record again, then check that every changed case contains a quantity of 0:

```bash
UPDATE_GOLDEN=1 npm test        # 27 pass
git diff -U0 test/export.golden.json | grep '^-{' | grep -vc '"qty":0'     # 0
```

Zero changed cases without a zero quantity. That's a claim you can put in the pull request: "changes 63 of 300 recorded cases, all of them with quantity 0".

```bash
echo '- Items with quantity 0 are no longer billed in the nightly export.' >> CHANGELOG.md
git add -A && git commit -m "Don't bill items with quantity 0 in the export"
```

Finally, your `CLAUDE.md` still says to stay away from `src/legacy/`. Update that trap: the logic now lives in `src/export.mjs`, and `buildExport` keeps an old contract on purpose. Otherwise the next agent will "fix" the string it throws.

## Examples from daily work

| Situation | How to use AI on it |
| --- | --- |
| You inherit a service without documentation | Ask for a map first: entry points, data stores, scheduled jobs, external callers, each with file:line. Then ask for claims on the one part you need to change |
| A 400-line function needs one new condition | Record it, extract only the part you have to touch, make your change there, and leave the rest |
| "Can we delete this?" | Ask for evidence of use *and* its limits: search the code, configuration, other repositories. Then check production logs. An agent only sees the repository it's in |
| An API is deprecated in 180 files | Have the agent write a codemod and try it on five files. Run it on the rest, and list the places it skipped |
| Moving to another language or framework | Run the same recorded inputs through the old and the new version. Do one small, complete piece first, and fix your instructions before you repeat them 50 times |
| Old SQL or a stored procedure | Record results on a copy of the database with masked data. Look at `NULL`, empty groups and ties in the sort order |

## Practice

1. **Claims on your own code.** Pick a pure function at work that you'd be nervous to change. Adapt `explain.txt` and `check-claims.mjs` to it. How many claims hold? Was any failure news to you? (Use only tools that your company allows for its code.)
2. **Find a hole in the net.** `observe` records only the ids of the array after the call. Change `src/export.mjs` so that it also modifies something else in the caller's orders, such as the customer's name. Check that the tests stay green, then extend `observe` until they don't.
3. **Separate a mixed commit.** Find a recent pull request that contains both a cleanup and a behaviour change. Ask an agent to split it into two commits, and check that the first one changes no result.

## Key takeaways

- An explanation of code is a hypothesis. Ask for claims with an input and an expected output, and run them.
- Comments and names mislead models as they mislead you. Only history and people can tell you why.
- Observable behaviour includes formats, errors, changed arguments and bugs. The callers decide what counts.
- Record what the code does before you change it. The recording is only as good as its inputs, so measure it by breaking the code.
- Refactor in small steps next to the original. Never let the agent record again to get to green.
- Structure and behaviour go in separate commits. For a behaviour change, say which results should differ, then check that only those did.

## Go deeper

- [Claude Code docs: common workflows](https://code.claude.com/docs/en/common-workflows) (recipes for understanding and refactoring code)
- [Martin Fowler: definition of refactoring](https://martinfowler.com/bliki/DefinitionOfRefactoring.html), and [Wikipedia: characterization test](https://en.wikipedia.org/wiki/Characterization_test)
- [Anthropic: AI code migration](https://claude.com/blog/ai-code-migration) (the Bun port and a six-step process for large migrations)
- The studies: [Dristi and Dwyer on refactorings that change behaviour](https://arxiv.org/abs/2602.15761), [Horikawa et al. on how agents refactor](https://arxiv.org/abs/2511.04824), and [the effect of comments on legacy code comprehension](https://arxiv.org/abs/2506.11007)

**Next:** 018 · Reviewing AI-written code: security and quality traps.
