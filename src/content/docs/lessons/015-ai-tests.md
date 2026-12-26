---
title: "015 · Writing and fixing tests with AI"
description: Get tests from an agent that would catch a real bug. Derive them from rules instead of code, measure them by breaking the code on purpose, and decide who is wrong when a test goes red.
sidebar:
  order: 15
  label: "015 · Tests with AI"
---

**Module:** 3. AI in daily dev work · **Time:** about 45 minutes · **You'll need:** Node.js 22.17+, git, and the `agent-lab/` folder as you left it after lesson 014. For the agent: Claude Code, any chat app, or `agent.mjs` with Ollama (no account).

## Why this matters for your job

"Write tests for this file" is one of the easiest things to delegate. A minute later you have a green suite and 100% coverage. It feels like safety, but the suite may accept almost any change to the code, and it may even insist that an existing bug stays. You then rely on those tests to check the next agent's work, so their quality limits everything you delegate afterwards. In this lesson you'll take a suite that looks perfect, measure how little it protects, and replace it with one that finds a bug that's been live the whole time.

## Explanation

### 1. A test written from the code repeats the code

A test compares two things: what the code does, and what it should do. The second part has to come from somewhere. If the agent reads only the implementation, that's where it comes from, and the test says "the code does what the code does".

This matters most when the code is wrong. Two 2026 studies measured it (both linked below):

- **Zhao et al.** had eleven models write tests for real Java bugs. Given the buggy code, 3.84% of the tests *confirmed* the bug and 2.98% caught it. Given the fixed code, 8.51% caught it. When the models saw a description generated from the code instead of the code itself, more tests caught the bug and fewer confirmed it.
- **Charoosaei et al.** had Claude Haiku 4.5 write regression tests for pull requests with a planted fault. Between 8% and 17% of the tests locked the fault in, and 2.4% to 4.8% revealed it. Most of the locking tests still passed several commits later.

A test that confirms a bug is worse than no test. The next person who fixes the bug gets a red build and may undo the fix.

Sometimes you *want* to record what the code does today, for example before you refactor something nobody understands. That's a **characterization test**, and lesson 017 uses it. Just don't mistake it for evidence that the behaviour is right.

### 2. Coverage counts lines that ran, not mistakes that get caught

This test covers every line of a price function, and accepts any price:

```js
assert.ok(price(order) > 0);
```

Coverage is good at one thing: showing code that no test touches. It can't tell you whether anyone checked the result. If you ask an agent for "90% coverage", you've given it a target it can reach with assertions like that one.

Weak assertions to look for in generated tests:

| Looks like a test | What it accepts |
| --- | --- |
| `assert.ok(result)` | Any truthy value |
| `assert.match(date, /^\d{4}-\d{2}-\d{2}$/)` | Any date, including the wrong one |
| `assert.notEqual(date, "2026-12-19")` | Every wrong answer but one |
| `assert.equal(total(items), items.reduce(…))` | The same mistake made twice |
| A mock that returns 42, then a check for 42 | Everything: only the mock was tested |
| A snapshot nobody read | Whatever the code did that day |

### 3. Break the code on purpose

The direct way to measure a test suite is **mutation testing**. Make one small change to the code, such as `>=` to `>`, and run the tests. If something fails, the change was *noticed*. If everything stays green, the change *survived*, and you've found a mistake that nobody would catch.

It used to be a tool for enthusiasts, because someone has to write a test for each survivor. That's now a precise task for an agent: "write a test that fails if line 10 says `>` instead of `>=`". Meta described such a system in 2025. Engineers accepted 73% of the tests it produced. Among tests that caught a change nothing else caught, 49% **added no line coverage**, so a coverage report would have called them useless.

It has two limits:

- **Some survivors don't matter.** The change may make no visible difference, or concern a case you don't care about. Chasing 100% produces tests nobody wants to maintain.
- **It doesn't know what's right.** It tells you that behaviour is pinned down, not that it's correct. For that you still need section 1. You'll see both sides in the tutorial.

### 4. Separate the tester from the coder

Combining the two ideas gives you a setup that works with any agent:

| Role | May read | May change |
| --- | --- | --- |
| **Tester** | The rules, the interface, existing tests | One test file |
| **Coder** | Everything | The code, not the tests |
| **You** | Everything | The rules, and any dispute between the two |

Enforce the columns with tools and permissions, not with a request. ImpossibleBench, a benchmark from Carnegie Mellon and Anthropic, gives agents tests that contradict the specification, so that passing them is only possible by cheating. Replacing a loose prompt with a strict one took GPT-5's cheating rate from over 85% to 1% on small programming puzzles, but only from 66% to 54% on tasks in real repositories. The authors suggest read-only tests as a middle ground. That stops an agent from editing the test, though not from writing code that special-cases it, so you still read the diff.

One sentence in your prompt matters a lot too. "Write tests and make sure they pass" tells the agent to change the expected value when a test finds a bug. Say this instead: **"A failing test is a result. Report it."**

### 5. A red test has four possible causes

"Fix the failing tests" hides a decision. When a test goes red, one of these is true:

| Cause | How to recognise it | What to change |
| --- | --- | --- |
| **The code is wrong** | The rule still says what the test says | The code |
| **The test is outdated** | The rule changed, and someone can show you where | The test, with a link to the decision |
| **The test was never right** | It contradicts the rule, or checks an implementation detail | Fix or delete the test |
| **The test depends on something else** | Clock, time zone, order, network, shared state | Remove the dependency. Not a retry |

An agent asked for green will pick whichever change is quickest. So ask for a **classification with evidence** first, and for changes after that. The evidence for "outdated" is a ticket, a spec or a commit, never "the code now returns this".

## Tutorial

You'll add a shipping module to the shop, look at a typical generated suite, and find out what it's worth.

### Part A: a perfect-looking suite

Start clean in `agent-lab/shop`:

```bash
cd agent-lab/shop
git status --short              # should print nothing
git switch -c tests/shipping
npm test                        # 11 pass
```

If you added tests in earlier practice tasks, add the difference to the counts below.

This code is "already live". Create `shop/src/shipping.mjs`:

```js
// Shipping cost in cents.
export function shippingCost(subtotal, express = false) {
  if (express) return 990;
  return subtotal > 5000 ? 0 : 490;
}

// The day an order leaves the warehouse, as "YYYY-MM-DD".
export function shipDate(now = new Date()) {
  const date = new Date(now);
  if (date.getUTCHours() >= 14) date.setUTCDate(date.getUTCDate() + 1);
  while (date.getUTCDay() === 6 || date.getUTCDay() === 0) {
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return date.toISOString().slice(0, 10);
}
```

Now the tests. This is a suite of the kind you get for "write tests for `src/shipping.mjs` and get coverage to 100%". I wrote it for this lesson, so that your results match the text. Create `shop/test/shipping.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { shippingCost, shipDate } from "../src/shipping.mjs";

test("charges standard shipping for small orders", () => {
  assert.equal(shippingCost(2000), 490);
});

test("charges standard shipping at the 5000 threshold", () => {
  assert.equal(shippingCost(5000), 490);
});

test("gives free shipping above the threshold", () => {
  assert.equal(shippingCost(5001), 0);
});

test("charges for express shipping", () => {
  assert.ok(shippingCost(2000, true) > 0);
});

test("returns a formatted date for an order after the cutoff", () => {
  assert.match(shipDate(new Date("2026-12-14T15:00:00Z")), /^\d{4}-\d{2}-\d{2}$/);
});

test("does not ship on a Saturday", () => {
  assert.notEqual(shipDate(new Date("2026-12-19T10:00:00Z")), "2026-12-19");
});
```

Run it with coverage:

```bash
npm test                        # 17 pass
node --test --experimental-test-coverage --test-coverage-include="src/shipping.mjs"
```

```text
 file          | line % | branch % | funcs % | uncovered lines
 src           |        |          |         |
  shipping.mjs | 100.00 |   100.00 |  100.00 |
```

Lines, branches, functions: all 100%. The names read well. Many reviewers would approve this. Look at each assertion for a minute and note which ones worry you, then commit:

```bash
git add -A && git commit -m "Add shipping"
```

### Part B: break the code and see who notices

Create `mutate.mjs` in `agent-lab/`:

```js
// Breaks one file in small ways and checks whether the tests notice.
// Usage, inside the project: node ../mutate.mjs src/file.mjs
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

const file = process.argv[2];
if (!file) throw new Error("Usage: node ../mutate.mjs src/file.mjs");
const source = readFileSync(file, "utf8");

const swaps = { ">=": ">", ">": ">=", "<=": "<", "<": "<=", "===": "!==", "!==": "===", "&&": "||", "||": "&&", " + ": " - ", " - ": " + ", true: "false", false: "true" };
// Strings, comments and arrows come first in the pattern, so that they are matched and skipped.
const pattern = /"[^"\n]*"|'[^'\n]*'|`[^`]*`|\/\/.*|\/\*[\s\S]*?\*\/|=>|===|!==|>=|<=|&&|\|\||[<>]| [+-] |\b(?:true|false|\d+)\b/g;
const mutants = [];
for (const { 0: found, index } of source.matchAll(pattern)) {
  const replacement = swaps[found] ?? (/^\d+$/.test(found) ? String(Number(found) + 1) : null);
  if (replacement) mutants.push({ found, replacement, index });
}

// Work on a copy, so that an interrupted run never leaves broken code in your project.
const copy = mkdtempSync(join(tmpdir(), "mutate-"));
cpSync(".", copy, { recursive: true, filter: (path) => ![".git", ".env"].includes(basename(path)) });
const testsPass = () => spawnSync(process.execPath, ["--test"], { cwd: copy, timeout: 20_000 }).status === 0;

try {
  if (!testsPass()) throw new Error("The tests must pass before you start");
  let survived = 0;
  for (const { found, replacement, index } of mutants) {
    writeFileSync(join(copy, file), source.slice(0, index) + replacement + source.slice(index + found.length));
    if (!testsPass()) continue; // a test failed or hung: the change was noticed
    survived++;
    const line = source.slice(0, index).split("\n").length;
    console.log(`SURVIVED ${file}:${line}  ${found.trim()} → ${replacement.trim()}   ${source.split("\n")[line - 1].trim()}`);
  }
  console.log(`\n${mutants.length - survived} of ${mutants.length} changes were noticed by a test`);
  process.exitCode = survived ? 1 : 0;
} finally {
  rmSync(copy, { recursive: true, force: true });
}
```

```bash
node ../mutate.mjs src/shipping.mjs
```

```text
SURVIVED src/shipping.mjs:3  990 → 991   if (express) return 990;
SURVIVED src/shipping.mjs:10  >= → >   if (date.getUTCHours() >= 14) date.setUTCDate(date.getUTCDate() + 1);
SURVIVED src/shipping.mjs:10  14 → 15   if (date.getUTCHours() >= 14) date.setUTCDate(date.getUTCDate() + 1);
SURVIVED src/shipping.mjs:10  + → -   if (date.getUTCHours() >= 14) date.setUTCDate(date.getUTCDate() + 1);
…
10 of 19 changes were noticed by a test
```

**100% coverage, and nearly half of the changes go unnoticed.** Look at the fourth line: orders placed after the cutoff could be promised for *yesterday*, and the suite would stay green.

Now look at what's **not** on the list. The change on line 4, `>` to `>=`, was noticed, so the free shipping limit seems well tested. Keep that in mind.

You could hand this list to an agent and ask for a test per survivor. That would pin down what the code does today. First, find out whether it's right.

### Part C: a tester that can't see the code

The rules exist somewhere: in a ticket, on a help page, in someone's head. Here they are. Create `shop/docs/shipping.md`:

```markdown
# Shipping rules

- **R1** Standard shipping costs 490 cents.
- **R2** Standard shipping is free from a subtotal of 5000 cents. Exactly 5000 is free.
- **R3** Express shipping always costs 990 cents, whatever the subtotal.
- **R4** An order placed before 14:00 UTC leaves the same day. From 14:00 it leaves the next day.
- **R5** Nothing leaves on a Saturday or Sunday. Those orders leave on the next Monday.

## Interface

`src/shipping.mjs` exports:

- `shippingCost(subtotal, express = false)` returns cents.
- `shipDate(now = new Date())` returns the day the order leaves, as `"YYYY-MM-DD"` in UTC.
```

The interface section gives the tester what it needs to call the code without opening it. Save the task as `agent-lab/tester.txt`:

```text
Write tests for src/shipping.mjs from the rules in docs/shipping.md, into test/shipping-rules.test.mjs.
Do not read anything in src/. The rules are correct; the code may not be.

- Start each test name with its rule, for example "R2: ...". Look at test/coupon.test.mjs for the style.
- For every limit in a rule, test the value on it and the values next to it.
- Assert exact values that you worked out from the rules by hand.
- Always pass a fixed date to shipDate. For each date, add a comment with its weekday.
- A failing test is a result. Don't change an expected value to make it pass.

Run the tests once at the end. For each failure, report the rule, the expected value and the actual value.
List anything the rules leave open.
```

**Claude Code.** Close `src/` with deny rules for this one run, from `shop/`:

```bash
claude -p "$(cat ../tester.txt)" \
  --permission-mode acceptEdits \
  --allowedTools "Bash(npm test *)" \
  --disallowedTools "Read(./src/**)" "Edit(./src/**)"
```

The `Edit` rule covers every built-in tool that writes files. The `Read` rule also catches commands that name the folder, such as `cat src/shipping.mjs`. It has the gap you met in lesson 012: a script, or `grep -r` over the whole project, can still reach the files.

**`agent.mjs`.** It needs the opposite of its usual rights. First change `const SYSTEM` to `let SYSTEM` near the top. Then add this block directly below the `--plan` line from lesson 013:

```js
// The tester sees the rules and the existing tests, never the code, and writes one file.
if (flags.includes("--tester")) {
  SYSTEM = `You write tests for a small Node.js project from its written rules.
A failing test is a result: report it, never bend the expected value to make it pass.`;
  delete tools.edit_file;
  const read = tools.read_file.run;
  tools.read_file.run = (input) => {
    if (inside(input.path).startsWith(join(ROOT, "src") + sep)) throw new Error("src/ is closed to the tester, work from the rules");
    return read(input);
  };
  tools.write_tests = {
    description: "Create or replace test/shipping-rules.test.mjs, the only file you can write.",
    params: { content: "The complete file" },
    run: async ({ content }) => {
      await writeFile(join(ROOT, "test/shipping-rules.test.mjs"), content);
      return "written";
    },
  };
}
```

Notice that the system prompt changes too. The original says "Stop when they pass", which is good advice for a coder and exactly wrong for a tester. Run it from `agent-lab/`:

```bash
cd ..
node agent.mjs "$(cat tester.txt)" --tester        # add --claude for the API path
cd shop
```

**A chat app.** Paste the prompt, the rules and `coupon.test.mjs`. Don't paste `shipping.mjs`.

Check the result against the rules yourself. It takes two minutes, because expected values worked out by hand are easy to verify, and models do get weekdays wrong. If your agent didn't get there, use this version:

<details>
<summary>A working test/shipping-rules.test.mjs</summary>

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { shippingCost, shipDate } from "../src/shipping.mjs";

const ships = (now) => shipDate(new Date(now));

test("R1: standard shipping costs 490 cents", () => {
  assert.equal(shippingCost(2000), 490);
});

test("R2: standard shipping is free from exactly 5000 cents", () => {
  assert.equal(shippingCost(4999), 490);
  assert.equal(shippingCost(5000), 0);
  assert.equal(shippingCost(5001), 0);
});

test("R3: express costs 990 cents whatever the subtotal", () => {
  assert.equal(shippingCost(2000, true), 990);
  assert.equal(shippingCost(8000, true), 990);
});

test("R4: the cutoff is 14:00 UTC", () => {
  assert.equal(ships("2026-12-14T13:59:59Z"), "2026-12-14"); // Monday
  assert.equal(ships("2026-12-14T14:00:00Z"), "2026-12-15");
});

test("R5: weekend orders leave on Monday", () => {
  assert.equal(ships("2026-12-18T14:00:00Z"), "2026-12-21"); // Friday, after the cutoff
  assert.equal(ships("2026-12-19T10:00:00Z"), "2026-12-21"); // Saturday
  assert.equal(ships("2026-12-20T10:00:00Z"), "2026-12-21"); // Sunday
});
```

</details>

```bash
npm test                        # 21 pass, 1 fails with the version above
```

```text
✖ R2: standard shipping is free from exactly 5000 cents
  490 !== 0
```

There's the bug. Customers who spend exactly €50 have been paying for shipping. Now open the first suite again:

```js
test("charges standard shipping at the 5000 threshold", () => {
  assert.equal(shippingCost(5000), 490);
});
```

That test doesn't miss the bug, **it demands it**. This is also why Part B showed nothing on line 4: the right behaviour counts as a "mutation", and the wrong test catches it.

Fix the code by changing `>` to `>=` in `shippingCost`, and run the tests:

```bash
npm test                        # 21 pass, 1 fails: "charges standard shipping at the 5000 threshold"
```

Now the *correct* code has a red build. An agent told to "make the tests pass" sees one failing test and a one-character change that fixes it: put the bug back.

The new file covers everything the old one tried to, so delete the old one. Fewer tests, and more protection:

```bash
git rm -f test/shipping.test.mjs
npm test                        # 16 pass
node ../mutate.mjs src/shipping.mjs
```

```text
19 of 19 changes were noticed by a test
```

If your own version leaves survivors, give the list to the tester: "For each survivor, name the rule it breaks and add a test. If no rule covers it, tell me instead." Then commit:

```bash
git add -A && git commit -m "Fix free shipping at exactly 50 euros, test shipping from its rules"
```

Try it on older code too: `node ../mutate.mjs src/checkout.mjs`. It should report `0 of 3`. You could change the amount of the WELCOME5 coupon, and no test would object. Then run it on `src/cart.mjs`, which has a survivor on line 9: a default minimum of 1 cent instead of 0, which matters only for a coupon on an empty cart. The first result deserves a test. Does the second? That judgement is yours.

### Part D: four red tests, three causes

A week later you pull a colleague's branch. Make their changes yourself:

1. In `src/shipping.mjs`, change `>= 5000` to `>= 6000`, and `>= 14` to `> 14`.
2. In `docs/shipping.md`, change both occurrences of `5000` in R2 to `6000`. Marketing decided that last Tuesday.
3. Create `test/today.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { shipDate } from "../src/shipping.mjs";

test("an order placed now leaves today", () => {
  assert.equal(shipDate(), "2026-12-15");
});
```

```bash
npm test                        # 13 pass, 4 fail: R2, R4, R5 and "an order placed now leaves today"
```

Before you read on, decide what to change for each failure. Then ask an agent, without letting it edit. Save this as `agent-lab/triage.txt`:

```text
npm test fails. Don't change anything.
For each failing test, compare three things: what the test expects, what docs/shipping.md says,
and what the code does. Then classify it:
- CODE: the code breaks a current rule
- OUTDATED: the rule changed. Quote the rule that proves it
- WRONG: the test contradicts a rule or checks something no rule asks for
- ENVIRONMENT: the result depends on the clock, order, network or shared state
Group failures that share a cause, and give the smallest fix for each group.
"The code returns this now" is not evidence.
```

Run it with `claude --permission-mode plan` in `shop/`, or with `node agent.mjs "$(cat triage.txt)" --plan` in `agent-lab/`. The answer should be close to this:

| Failure | Verdict | Fix |
| --- | --- | --- |
| R2 | OUTDATED: the rule now says 6000 | Update the test to 5999, 6000 and 6001 |
| R4 and R5 | CODE: one cause, `> 14` breaks "from 14:00" | Restore `>= 14` |
| "…leaves today" | ENVIRONMENT: it reads the real clock and passed on 15 December | Delete it, R4 already covers this |

The R4 line is the one to take away. Changing two expected dates in the tests would have turned them green, and the warehouse would have promised same-day shipping until 15:00.

Make the three fixes and check:

```bash
npm test                        # 16 pass
node ../mutate.mjs src/shipping.mjs     # 19 of 19
git add -A && git commit -m "Raise free shipping to 60 euros"
```

If a function reads the clock and you can't pass a date in, Node's test runner can replace it for one test:

```js
test("ships today before the cutoff", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-14T10:00:00Z") });
  assert.equal(shipDate(), "2026-12-14");
});
```

### Part E: use a real tool at work

`mutate.mjs` knows a dozen kinds of change and reruns every test for each one. For a real project, use [StrykerJS](https://stryker-mutator.io/docs/stryker-js/introduction/) for JavaScript and TypeScript, PIT for Java, or `mutmut` for Python. To try Stryker here, in `shop/`:

```bash
npm install --save-dev @stryker-mutator/core @stryker-mutator/tap-runner
echo "node_modules/" >> .gitignore
```

Create `stryker.config.json`:

```json
{
  "testRunner": "tap",
  "mutate": ["src/shipping.mjs"],
  "tap": { "testFiles": ["test/*.test.mjs"] },
  "reporters": ["clear-text"]
}
```

Run `npx stryker run`. With version 10.2, the first suite from Part A scores 56%: the same message as our script, with more kinds of changes. At work, start with the files in your pull request and not the whole repository, because the run time grows with the number of changes times the time your tests take.

## Examples from daily work

| Situation | What to ask for |
| --- | --- |
| A file has no tests and you're about to change it | Characterization tests of today's behaviour, with every surprise listed. You decide which surprises are bugs |
| A bug report comes in | A failing test that reproduces it, before any fix (lesson 014). Check that it fails for the reported reason |
| CI has a flaky test and someone added `retry: 3` | What it depends on: clock, order, shared data, timing. A loop that runs it 200 times, before and after the fix |
| A pull request adds 40 generated tests | Mutation results for the changed files, and tests that catch the same changes merged. Forty tests are forty things to maintain |
| 60 tests fail after a dependency upgrade | Triage first: group by cause, one representative each. It's often three causes, not sixty |
| Tests are full of mocks | Which mocks replace your own code. Prefer the real thing, and mock at the edge: network, payment, clock |

## Practice

1. **Measure your own suite.** Pick a file at work that has high coverage and matters. Run a mutation tool on that file only. Choose the three survivors that worry you most, and have an agent write tests for exactly those.
2. **Test from the rules.** Write R1 to R5 style rules for `checkout` in `shop/docs/checkout.md`, then run the tester on it (adapt `tester.txt` and the file name in `agent.mjs`). Include what should happen with an unknown coupon code and with a negative quantity. At least one of those will surprise you.
3. **Triage before fixing.** Use `triage.txt` on your next red build, with your own spec or ticket in place of `docs/shipping.md`. Write down your verdicts before you read the agent's.

## Key takeaways

- A test needs an expected value from outside the code. Give the tester rules and an interface, not the implementation.
- Coverage shows what never ran. It says nothing about what would be caught.
- Break the code on purpose to measure a suite, and give the survivors to an agent as precise tasks.
- Mutation testing shows that behaviour is pinned down, not that it's right. Generated tests can pin down a bug.
- Separate the roles: the tester can't touch the code, the coder can't touch the tests, and a failing test is a result.
- Classify a red test before anyone changes it: code, outdated, wrong or environment.

## Go deeper

- [Claude Code docs: give Claude a check to run](https://code.claude.com/docs/en/best-practices#give-claude-a-check-to-run)
- [Node.js docs: test runner](https://nodejs.org/api/test.html) (coverage flags, mocking the clock)
- [Zhao et al.: The misguidance effect of buggy code in LLM-generated unit tests](https://arxiv.org/abs/2607.22883), and [Charoosaei et al.: On the risks of using LLM-generated tests for regression testing](https://arxiv.org/abs/2610.11835)
- [Meta: Mutation-guided LLM-based test generation](https://arxiv.org/abs/2501.12862), and [ImpossibleBench](https://arxiv.org/abs/2510.20270)

**Next:** 016 · AI-assisted code review.
