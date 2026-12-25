---
title: "014 · Debugging with AI: logs, stack traces and hypotheses"
description: Debug with an agent without accepting the first plausible story. Shrink the logs, turn guesses into predictions, find a minimal reproduction, and prove the cause before you fix it.
sidebar:
  order: 14
  label: "014 · Debugging with AI"
---

**Module:** 3. AI in daily dev work · **Time:** about 45 minutes · **You'll need:** Node.js 22.17+, git, and the `agent-lab/` folder as you left it after lesson 013. For the agent: Claude Code, any chat app, or `agent.mjs` with Ollama (no account).

## Why this matters for your job

Paste a stack trace into an AI tool and you get an explanation in seconds. It's fluent and specific, and it often comes with a patch that makes the error disappear. That last part is the danger: making an error disappear and fixing a bug are different things, and the model can't tell which one it did unless something shows it. In this lesson you'll debug an incident where the obvious patch removes every error from the log and leaves the shop losing money. You'll use AI for what it does well, which is producing theories and experiments fast, and let evidence choose between them.

## Explanation

### 1. A stack trace shows where the problem was noticed

An error is the end of a chain:

```text
cause            →  wrong state          →  symptom
someone changes     a price is wrong        a check, somewhere else,
shared data         for the next hour       throws an error
```

The stack trace describes the last link: which functions were running when something complained. If the cause ran earlier, in another request or another process, it isn't in the trace at all.

Models are drawn to the last link too, because that's what you pasted. A 2026 study (Li et al., linked below) tested agents on finding the root-cause function for 200 Linux kernel bugs. The best model's first answer was right 53.5% of the time. In a separate probe on 15 selected cases, all four models mostly picked a function *downstream* of the cause. Kernel bugs are harder than most of what you'll meet, but the pattern is familiar: a null check added exactly where the null exploded.

### 2. Evidence first

An agent can read your code. It can't see what happened at runtime unless you show it. Before you ask for a cause, collect:

| Evidence | Why it helps |
| --- | --- |
| The exact error and full stack trace, as text | A paraphrase loses the detail that matters |
| What you expected instead | The model doesn't know which behaviour is wrong |
| The command or request that triggers it | With it, an agent can check itself (lesson 011) |
| When it started, and what changed around then | Deploys, config, data, dependencies |
| **When it doesn't happen** | The most useful and most forgotten. "Only some users", "gone after a restart" and "never locally" each rule out whole families of causes |

Keep your theory out of the first prompt, or label it as a guess. "The timezone handling is broken, find the bug" gets you a timezone bug, whether or not there is one.

### 3. A hypothesis has to predict something

"It might be a caching issue" can't be wrong, so it can't help. A useful hypothesis names a mechanism and predicts something you can check:

> **If** the minimum-order comparison is wrong, **then** replaying one failing order on its own fails every time.

One replay settles it. This is ordinary scientific debugging, and AI changes the economics. Writing several hypotheses and a script to test each one was tedious, so people tested their favourite. An agent drafts them all while you read the log.

Three rules make the exercise honest:

- **Ask for several.** One hypothesis gets defended. Four get compared.
- **Test the cheapest one that splits the field**, not the most likely one. A check that would come out the same under every theory teaches you nothing.
- **Write down what was ruled out, and by what.** It stops you and the agent from going in circles, and it's what you carry into a fresh session.

### 4. Shrink the log before you share it

A day of logs can be hundreds of thousands of tokens, nearly all of it healthy. Pasting everything costs money and buries the signal (lesson 003). Pasting only the error line hides what came before it. Prepare a digest with plain code:

- **Group** identical events and count them. Numbers and ids are what make them look different.
- **Show when** each kind happens. Gaps are clues.
- **Keep rare events**, such as restarts, deploys and config reloads. They're one line among thousands, and often the most important one.
- **Keep one full example** of each error, with its stack trace.
- **Mask personal data and secrets.** Production logs hold emails, tokens and names, and your company has rules about where those may go (lesson 041).

Logs also contain text written by strangers, such as user agents and form fields. An agent that reads logs reads that text too, and it might look like an instruction. Lesson 040 covers this; until then, analyse production logs with an agent that can't edit or send anything.

### 5. Let the agent observe, not only read

Reading code tells you what *could* happen. Running it tells you what did. Ways to give an agent eyes, roughly in order of effort:

- **A command that reproduces the problem.** Always the first choice.
- **Temporary logging**, placed to separate two hypotheses. Cursor built its Debug Mode around this idea, introduced in December 2025: the agent states hypotheses, adds log statements, asks you to reproduce, then removes them once it's fixed.
- **`git bisect run`** with a script, when it used to work and you don't know which commit broke it.
- **Browser tools**, for front-end bugs. The [Chrome DevTools MCP server](https://developer.chrome.com/blog/chrome-devtools-mcp) lets an agent inspect a live page and record performance traces.
- **A debugger.** In Microsoft's 2025 debug-gym experiments on SWE-bench Lite, giving agents Python's `pdb` raised Claude 3.7 Sonnet from 37.2% to 48.4% of issues solved, while GPT-4o went slightly down, from 19.1% to 17.2%. Those are old models, but the lesson holds: a tool helps an agent that knows what question to ask with it.

### 6. Symptom patches, and when to stop

Be suspicious when a proposed fix does one of these without explaining the cause:

- wraps the failing line in `try/catch`, or adds `?.` or a default value
- adds a retry, a delay or a longer timeout
- loosens the check or the test that complained
- clears a cache or restarts something

Each can be right as a deliberate, temporary measure during an incident. None is an explanation. Ask: **"Why was the value wrong in the first place, and what else did it affect?"**

Know when to stop a session, too. After two failed fixes, the context is full of wrong theories that the model keeps rereading. The Claude Code docs recommend `/clear` and a better prompt at that point. Bring your list of ruled-out hypotheses and leave the rest. And one naming trap: `/debug` in Claude Code troubleshoots Claude Code itself, not your program.

## Tutorial

The situation: it's December 25 and support forwards you this.

> Customers say the WELCOME5 coupon (€5 off orders from €40) is rejected, even though their order is €40. It worked when I tried it. It also seemed to go away after yesterday's 14:00 release, but now we have new complaints.

### Part A: the shop and its log

Start clean in `agent-lab/shop`:

```bash
cd agent-lab/shop
git status --short              # should print nothing
git switch -c fix/welcome-coupon
npm test                        # 9 pass
```

If you did lesson 013's practice task (AC7), you'll have more than 9 tests, so add the difference to the counts below. Your own version of `cart.mjs` is fine as long as its tests pass.

Add the part of the shop that this incident is about. Copy the files without studying them; pretend that a colleague wrote them. Create `shop/src/catalog.mjs`:

```js
import { ShopError } from "./errors.mjs";

// Loaded once when the server starts. memberPrice is optional.
export function loadCatalog() {
  return new Map([
    ["mug", { name: "Mug", price: 1250 }],
    ["poster", { name: "Poster", price: 2000, memberPrice: 1800 }],
    ["pen", { name: "Pen", price: 300 }],
    ["lamp", { name: "Lamp", price: 4900 }],
  ]);
}

export function findProduct(catalog, sku) {
  const product = catalog.get(sku);
  if (!product) throw new ShopError("CATALOG_UNKNOWN_SKU", `No product ${sku}`);
  return product;
}
```

Create `shop/src/checkout.mjs`:

```js
import { total } from "./cart.mjs";
import { findProduct } from "./catalog.mjs";

const coupons = {
  WELCOME5: { amount: 500, minSubtotal: 4000 },
  SPRING10: { percent: 10, expires: "2026-11-30" },
};

function priced(catalog, { sku, qty }, member) {
  const product = findProduct(catalog, sku);
  if (member && product.memberPrice) product.price = product.memberPrice;
  return { price: product.price, qty };
}

// order: { items: [{ sku, qty }], member, coupon }. Returns the total in cents.
export function checkout(catalog, order, now = new Date()) {
  const items = order.items.map((item) => priced(catalog, item, order.member));
  return total(items, coupons[order.coupon], now);
}
```

Now create `traffic.mjs` in `agent-lab/`. It stands in for production: it plays a day of orders through the real code and writes the log.

```js
// Plays one day of shop traffic and writes shop/logs/app.log. Same log every time.
import { mkdirSync, writeFileSync } from "node:fs";
import { loadCatalog } from "./shop/src/catalog.mjs";
import { checkout } from "./shop/src/checkout.mjs";

let seed = 14;
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const pick = (list) => list[Math.floor(random() * list.length)];

const lines = [];
const log = (time, level, msg, data = {}) => lines.push(JSON.stringify({ time: time.toISOString(), level, msg, ...data }));
const day = Date.parse("2026-12-24T00:00:00Z");
const deploys = new Map([[0, "1.8.0"], [840, "1.8.1"]]); // minute of the day → version
let catalog;

for (let minute = 0; minute < 1440; minute++) {
  const time = new Date(day + minute * 60_000);
  if (deploys.has(minute)) {
    catalog = loadCatalog();
    log(time, "info", "server started", { version: deploys.get(minute) });
  }
  if (random() < 0.05) log(time, "warn", `slow query: ${200 + Math.floor(random() * 900)} ms`, { table: "stock" });
  if (random() < 0.3) continue;

  const member = random() < 0.02;
  const items = [{ sku: pick(["mug", "poster", "pen", "lamp"]), qty: 1 + Math.floor(random() * 3) }];
  if (random() < 0.01) items[0].sku = "gift-card"; // an old link that still gets clicks
  const order = { items, member };
  if (!member && random() < 0.03) order.coupon = "SPRING10";
  if (!member && items[0].sku === "poster" && items[0].qty > 1 && random() < 0.4) order.coupon = "WELCOME5";

  const data = { orderId: `o-${10000 + minute}`, email: `customer${Math.floor(random() * 900)}@example.com`, ...order };
  try {
    log(time, "info", "order placed", { ...data, total: checkout(catalog, order, time) });
  } catch (e) {
    log(time, "error", "checkout failed", { ...data, code: e.code, stack: e.stack });
  }
}

mkdirSync("shop/logs", { recursive: true });
writeFileSync("shop/logs/app.log", lines.join("\n") + "\n");
console.log(`${lines.length} lines written to shop/logs/app.log`);
```

Commit the shop and generate the log:

```bash
echo "logs/" >> .gitignore
git add -A && git commit -m "Add catalog and checkout"
cd ..                           # stay in agent-lab from here on
node traffic.mjs                # 1088 lines written to shop/logs/app.log
```

The tests still pass, by the way. Nobody wrote one for `checkout`.

### Part B: digest the log

The log is about 230 KB, very roughly 58,000 tokens. Create `digest.mjs` in `agent-lab/`:

```js
// Shrinks a JSON-lines log to what a debugging session needs.
// Usage: node digest.mjs shop/logs/app.log
import { readFileSync } from "node:fs";

// Mask before anything is printed. Extend this list for your own logs.
const redact = (text) =>
  text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "<email>")
    .replace(/\bBearer\s+[\w.~+/=-]+/gi, "Bearer <token>")
    .replaceAll(process.cwd(), ".");

const events = redact(readFileSync(process.argv[2], "utf8")).trim().split("\n").map((line, i) => ({ line: i + 1, ...JSON.parse(line) }));
const groups = new Map();
for (const e of events) {
  // Same message apart from the numbers = same kind of event
  const key = [e.level, e.msg.replace(/\d+/g, "N"), e.code].filter(Boolean).join(" | ");
  groups.set(key, [...(groups.get(key) ?? []), e]);
}

function timeline(list) {
  const counts = Array(24).fill(0);
  for (const e of list) counts[Number(e.time.slice(11, 13))]++;
  return counts.map((n) => (n === 0 ? "." : n > 9 ? "+" : n)).join("");
}

console.log(`${events.length} events, ${events[0].time} to ${events.at(-1).time}\n`);
console.log("count  per hour, 00 to 23 UTC    kind");
for (const [key, list] of groups) console.log(`${String(list.length).padStart(5)}  ${timeline(list)}  ${key}`);

console.log("\nRare events:");
for (const [key, list] of groups) if (list.length <= 3 && !key.startsWith("error")) for (const e of list) console.log(JSON.stringify(e));

for (const [key, list] of groups) {
  if (!key.startsWith("error")) continue;
  const { stack, ...first } = list[0];
  const frames = (stack ?? "").split("\n").filter((l) => !/node:internal|node_modules/.test(l));
  console.log(`\n## ${key}\nFirst: ${JSON.stringify(first)}\n${frames.join("\n")}`);
  console.log(`Also on lines: ${list.slice(1, 9).map((e) => e.line).join(", ")}`);
}
```

```bash
node digest.mjs shop/logs/app.log > shop/logs/digest.txt
cat shop/logs/digest.txt
```

You're down to about 2.5 KB. This is the part to look at:

```text
count  per hour, 00 to 23 UTC    kind
    2  1.............1.........  info | server started
   59  232.14.3312444131253.335  warn | slow query: N ms
  974  ++++++++++++++++++++++++  info | order placed
   26  2.12.21121.11..21.2122.2  error | checkout failed | CART_COUPON_EXPIRED
   22  ......521321.1...111..22  error | checkout failed | CART_COUPON_MIN
    5  ......1.......11..1..1..  error | checkout failed | CATALOG_UNKNOWN_SKU
```

Before you read on, look at the `CART_COUPON_MIN` row for a minute and write down what you notice.

- `CART_COUPON_EXPIRED` is spread over the whole day. Probably people trying an old coupon: noise.
- `CART_COUPON_MIN` is different. Nothing for six hours, then many. Quiet again after the restart at 14:00, then back from 17:00.

The first failing order contains two posters at €20 each. That's exactly €40, the minimum, and lesson 013's tests say the minimum is inclusive.

### Part C: hypotheses before fixes

Save this as `agent-lab/debug.txt`:

```text
Customers report that coupon WELCOME5 (500 cents off, minimum 4000 cents) is rejected
although their order is 4000 cents. Support could not reproduce it.
Read logs/digest.txt. Do not read logs/app.log, it is too large. Do not propose a fix yet.

1. List the facts in the digest that any explanation has to account for,
   including when the error does NOT happen.
2. Give 4 hypotheses with different mechanisms. For each one: what it predicts that the
   others don't, and the cheapest experiment that could rule it out.
3. Say which experiment to run first because it separates the most hypotheses.

Mark anything you inferred rather than read. Use file:line references for code.
```

**Claude Code:** run `claude --permission-mode plan` in `shop/` and paste it.

**`agent.mjs`:** the `--plan` flag from lesson 013 removes its edit tool:

```bash
node agent.mjs "$(cat debug.txt)" --plan        # add --claude for the API path
```

**A chat app:** paste the prompt, the digest, `checkout.mjs`, `catalog.mjs` and `cart.mjs`.

A strong model may well name the bug at once, since this project is only a handful of small files. Good: that's hypothesis one, and you treat it like the others. In a codebase with thousands of files, a wrong first answer sounds just as confident.

Create a ledger in `agent-lab/DEBUG.md`. Use the agent's hypotheses, or start from these:

```markdown
# WELCOME5 rejected at exactly 4000 cents

| # | Hypothesis | Predicts | Result |
| - | - | - | - |
| 1 | The minimum check in cart.mjs is wrong | A failing order also fails when replayed alone | |
| 2 | Release 1.8.1 caused it | No failures before 14:00 | |
| 3 | Certain orders are special (product, quantity) | The same order always fails | |
| 4 | An earlier order leaves something behind | Fails only after some other order, and a restart clears it | |
```

Hypothesis 2 is already dead: the digest shows 15 failures before 14:00. You ruled it out without running anything, and without rolling back a release that had nothing to do with it.

### Part D: let experiments decide

The log holds every order, so you can run them again. Create `replay.mjs` in `agent-lab/`:

```js
// Runs logged orders again, against the code as it is now.
// Usage: node replay.mjs alone|shrink CODE    or    node replay.mjs impact
import { readFileSync } from "node:fs";
import { loadCatalog } from "./shop/src/catalog.mjs";
import { checkout } from "./shop/src/checkout.mjs";

const [mode, code] = process.argv.slice(2);
const events = readFileSync("shop/logs/app.log", "utf8").trim().split("\n").map((l) => JSON.parse(l));

function run(catalog, order) {
  try {
    return checkout(catalog, order, new Date(order.time));
  } catch (e) {
    return e.code ?? e.message;
  }
}

// Same start, same orders, same sequence. Does the last one still fail?
function lastFails(orders) {
  const catalog = loadCatalog();
  return orders.map((order) => run(catalog, order)).at(-1) === code;
}

const show = ({ time, items, member, coupon }) => console.log(" ", time.slice(11, 16), JSON.stringify({ items, member, coupon }));

if (mode === "impact") {
  let catalog, changed = 0, undercharged = 0, rejected = 0;
  for (const e of events) {
    if (e.msg === "server started") catalog = loadCatalog();
    if (!e.items) continue;
    const now = run(catalog, e);
    if (now === (e.total ?? e.code)) continue;
    changed++;
    if (e.total === undefined) rejected++;
    else undercharged += now - e.total;
  }
  console.log(`${changed} orders would end differently: ${rejected} wrongly rejected, ${changed - rejected} charged too little (${undercharged} cents)`);
} else {
  const failure = events.findIndex((e) => e.code === code);
  if (failure < 0) throw new Error(`no ${code} in the log`);
  const start = events.findLastIndex((e, i) => i < failure && e.msg === "server started");
  let orders = events.slice(start, failure + 1).filter((e) => e.items);
  if (mode === "alone") orders = orders.slice(-1);
  console.log(`${orders.length} order(s), last one fails: ${lastFails(orders)}`);

  if (mode === "shrink" && lastFails(orders)) {
    // Drop chunks as long as the failure survives, then try smaller chunks.
    for (let size = orders.length >> 1; size >= 1; size >>= 1) {
      for (let i = 0; i + size < orders.length; ) {
        const fewer = orders.toSpliced(i, size);
        if (lastFails(fewer)) orders = fewer;
        else i += size;
      }
    }
    console.log(`Smallest sequence that still fails:`);
    orders.forEach(show);
  }
}
```

First, the experiment that separates hypothesis 4 from hypotheses 1 and 3:

```bash
node replay.mjs alone CART_COUPON_MIN
```

```text
1 order(s), last one fails: false
```

The very order that failed in production succeeds on its own. The minimum check is fine, and so is the order. That also explains why support couldn't reproduce it. Now replay everything since the server started, and let the script remove whatever isn't needed:

```bash
node replay.mjs shrink CART_COUPON_MIN
```

```text
254 order(s), last one fails: true
Smallest sequence that still fails:
  05:39 {"items":[{"sku":"poster","qty":1}],"member":true}
  06:07 {"items":[{"sku":"poster","qty":2}],"member":false,"coupon":"WELCOME5"}
```

From 254 orders to two. A member buys a poster, and half an hour later a different customer's coupon is rejected. Hypothesis 4 survives, and it's now precise. The technique is called delta debugging. It needs no AI, and it works on anything you can replay: requests, test order, input files, config lines.

Fill in the result column. This table is now the best prompt you could give a fresh session.

### Part E: catch it in the act

You know *what* triggers the bug. Prove *where* it happens before you change anything. First, turn the two orders into a regression test, `shop/test/checkout.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadCatalog } from "../src/catalog.mjs";
import { checkout } from "../src/checkout.mjs";

const posters = (qty, member = false) => ({ items: [{ sku: "poster", qty }], member });

test("a member pays the member price", () => {
  assert.equal(checkout(loadCatalog(), posters(1, true)), 1800);
});

test("a member's order doesn't change the price for the next customer", () => {
  const catalog = loadCatalog();
  checkout(catalog, posters(1, true));
  assert.equal(checkout(catalog, posters(2)), 4000);
});
```

```bash
cd shop && npm test             # 10 pass, 1 fails: 3600 !== 4000
```

The second customer is billed the member price. So something changes the catalog. Rather than searching for it, make the change impossible and let the program point at whoever tries. In `src/catalog.mjs`, change the last line of `findProduct`:

```js
  return Object.freeze(product);
```

Run `npm test` again:

```text
TypeError: Cannot assign to read only property 'price' of object '#<Object>'
    at priced (file:///…/agent-lab/shop/src/checkout.mjs:11:52)
```

*Now* the stack trace shows the cause, because you moved the complaint to the moment the state goes wrong. That's worth more than any amount of staring at `cart.mjs`, which the original trace pointed to. The same trick in other settings: a database constraint, an assertion on entry, a stricter type.

Line 11 of `checkout.mjs`:

```js
  if (member && product.memberPrice) product.price = product.memberPrice;
```

It means to compute a price for one member. It overwrites the shared product for everyone, until the next restart.

### Part F: fix it, then measure the damage

First, look at the tempting fix. Undo the freeze with `git restore src`, then change WELCOME5's `minSubtotal` from `4000` to `3600` in `src/checkout.mjs`. Many people would accept that patch from an agent: "relaxes the threshold to account for member pricing". Then:

```bash
cd .. && node replay.mjs shrink CART_COUPON_MIN && cd shop && npm test
```

```text
254 order(s), last one fails: false
```

The error is gone from the replay, and it would be gone from production. The regression test still fails, because it describes the behaviour and not the error message. Undo the patch with `git restore src`.

Now have your agent do the real fix, with the evidence:

```text
Bug: a member's order changes the poster price for every later customer until restart.
Cause: src/checkout.mjs:11 assigns to the shared product object from the catalog.
The second test in test/checkout.test.mjs reproduces it.
Fix the cause without changing the tests, and make findProduct return a frozen object
so this can't come back silently. Add a line under Unreleased in CHANGELOG.md, run the tests,
then search src/ for other code that modifies objects it didn't create.
```

With `agent.mjs`, run it from `agent-lab/` without `--plan`. The change should be about this size:

```js
  const price = member ? (product.memberPrice ?? product.price) : product.price;
  return { price, qty };
```

Check it with the tests, then ask the question that a closed ticket usually skips: what did this bug do while nobody was looking? Your replay script can compare the log with what the fixed code would have charged. (Don't run `traffic.mjs` again first: it would overwrite the evidence with a healthy day.)

```bash
npm test                        # 11 pass
cd .. && node replay.mjs impact
```

```text
173 orders would end differently: 22 wrongly rejected, 151 charged too little (58200 cents)
```

**22 customers saw an error. 151 were undercharged, €582 in one day, and no log line said so.** The error was the small, visible part of the bug. The threshold patch would have silenced it and left the rest running.

Commit the fix, and put the cause, the proof and the impact in the message. That's the part the next person will search for:

```bash
cd shop && git add -A && git commit -m "Stop member orders from changing the shared poster price"
```

## Examples from daily work

| Situation | How to use AI on it |
| --- | --- |
| A test fails about once in twenty runs | Have the agent write a loop that runs it 200 times and saves the output of a pass and a fail, then compare the two. Order, time and shared state come first |
| "Works on my machine", fails in CI | Give it both environments (versions, env variable *names*, OS, time zone) and ask which differences could matter and how to test each locally |
| It worked last week | Let the agent write the check script, then run `git bisect run`. Ask it to explain the one commit that comes out, not the last fifty |
| A long stack trace from a framework you don't know | Ask for the first frame in your own code, and what the framework expected at that point. Check the answer in the docs for your version |
| Production is down right now | Restore service first: roll back, turn off the flag. Save the logs. Use AI read-only for the timeline, and debug when it's calm |
| The agent has "fixed" the same bug three times | New session, with the reproduction and the ruled-out list. If there's no reproduction yet, that's the task, not the fix |

## Practice

1. **Debug something real.** For your next bug, write the ledger *before* any fix: at least three hypotheses, each with a prediction. Note which one you believed at the start and which one survived.
2. **Adapt the digest.** Point `digest.mjs` at a log from your own project. You'll have to change the field names and the masking. Search the output for personal data before you share it with any tool.
3. **Plant a bug.** In `shop`, on a new branch, have an agent introduce a subtle bug with a cause and a symptom in different files, without telling you where. Find it with hypotheses and experiments, then compare your path with its answer.

## Key takeaways

- A stack trace shows where the problem was noticed. The cause may have run earlier, somewhere else.
- Give evidence, including when the bug doesn't happen. Keep your own theory out of the first prompt.
- Ask for several hypotheses with different predictions, and run the cheapest experiment that separates them.
- Shrink and mask logs with code before a model sees them. Keep the rare events.
- A minimal reproduction beats a clever explanation, and it becomes your regression test.
- After the fix, measure what the bug did while it was silent.

## Go deeper

- [Claude Code docs: fix bugs efficiently](https://code.claude.com/docs/en/common-workflows#fix-bugs-efficiently)
- [Cursor: introducing Debug Mode](https://cursor.com/blog/debug-mode) (hypotheses, instrumentation, reproduction)
- [Li et al.: Code agents don't understand root cause](https://aclanthology.org/2026.emnlp-main.2201/) (the Linux kernel study)
- [Yuan et al.: debug-gym](https://arxiv.org/abs/2503.21557) (what a debugger does for agents)

**Next:** 015 · Writing and fixing tests with AI.
