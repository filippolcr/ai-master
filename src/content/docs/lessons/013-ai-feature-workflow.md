---
title: "013 · Explore, plan, code, verify: a feature with an agent"
description: Take a feature from a vague request to a checked diff with a coding agent, using a short spec, a plan you actually review, and checks the agent can't talk its way past.
sidebar:
  order: 13
  label: "013 · Feature workflow"
---

**Module:** 3. AI in daily dev work · **Time:** about 45 minutes · **You'll need:** Node.js 22.17+, git, and the `agent-lab/` folder from lessons 011 and 012. For the agent: Claude Code with a paid Claude plan or API account, or `agent.mjs` from lesson 011 with Ollama (no account).

## Why this matters for your job

"Let customers use fixed-amount coupons with an expiry date" is a normal ticket. It also leaves at least five questions open, and a coding agent will answer all of them without telling you. The code will run, the tests it wrote will pass, and in January support finds out that coupons die one day early. The agent didn't fail at coding; nobody decided what the feature was. This lesson gives you a workflow that brings those decisions forward, to a point where changing your mind costs one line of text instead of a rewritten diff.

## Explanation

### 1. Four phases, and what each one produces

| Phase | Question it answers | What you keep | Who decides |
| --- | --- | --- | --- |
| **Explore** | How does this work today, and what does the request leave open? | A list of facts and open questions | The agent reads, you answer |
| **Plan** | What exactly will be true afterwards, and what will change? | A short spec, then a plan | You |
| **Code** | Can it be built the way we said? | A diff on a branch | The agent |
| **Verify** | Is it what we agreed, and is it right? | Test output, a review, your own reading | Checks first, then you |

The agent's loop from lesson 011 (gather, act, verify) still runs inside each phase. The phases are your loop around it. They exist because mistakes get more expensive as you go: a wrong assumption is one sentence in a spec, a paragraph in a plan and two hundred lines in a diff.

### 2. Explore without letting it edit

Exploration has two goals. The first is facts: which functions are involved, who calls them, what the tests cover. The second is more valuable: **what the request doesn't say**. Ask for both, and ask for file and line references so that you can check the answers (lesson 004).

Use a planning mode, because an agent that can fix things tends to start fixing. In Claude Code that's plan mode, started with `claude --permission-mode plan`. In Codex it's `/plan`. Two details about Claude Code, as of December 2026:

- Plan mode usually blocks the **file tools** from editing until you approve. A shell command that runs during planning can still change files.
- In fullscreen mode on a wide terminal, `/plan` opens the plan in a sidebar and leaves you in your current permission mode, so edits are still possible. The `--permission-mode plan` flag gives you real plan mode.

### 3. The spec says what, the plan says how

People often mix these up, and then review neither.

- A **spec** describes behaviour someone outside the code could check. It survives a rewrite. You own it.
- A **plan** lists the files, the order of the steps and the approach. It's disposable. The agent drafts it, and you correct it.

The useful core of a spec is a numbered list of **acceptance criteria**, each one specific enough to become a test. Compare:

| Vague | Testable |
| --- | --- |
| Coupons can expire | A coupon with `expires: "2026-12-31"` works until 23:59:59 UTC that day, and throws `CART_COUPON_EXPIRED` afterwards |
| Handle edge cases | The total is never below 0 |
| Don't break existing coupons | `{ percent: 10 }` gives the same totals as today |

Add an **out of scope** line. Agents are generous, and an unrequested admin screen costs you review time.

If you don't know the answers yet, have the agent interview you: "Ask me one question at a time about anything in this request that would change the code. Stop when you could write the spec." You'll get better questions than from "any questions?", because you've told it which ones matter.

### 4. How to review a plan

A plan you approve without reading is worse than no plan, because now you believe someone checked. Read it for these five things:

1. **Assumptions.** Does it state something you never said? That's a decision being made for you.
2. **Files.** Is anything on the list surprising, or missing? A missing caller is the classic one.
3. **Reuse.** Does it write a helper that already exists?
4. **Order.** Can you stop after each step with working code?
5. **Proof.** For every criterion, which command or test will show it's met? "Test thoroughly" isn't an answer.

Correct the plan by editing it or by saying what's wrong. In Claude Code, `Ctrl+G` opens the proposed plan in your editor.

### 5. Don't let the author write the exam

If one agent, in one session, writes the code and then the tests, both contain the same misunderstanding. The tests pass because they describe what the code does.

Three ways to break that, from strongest to weakest:

- **You own the acceptance tests.** They come from the spec, exist before the code, and the agent may not change them. You can have an agent draft them, as long as you read the expected values.
- **Another context reviews the diff against the spec.** A fresh session hasn't seen the reasoning that led to the mistake. Tell it to report gaps that affect correctness and to skip style, because a reviewer asked to find problems always finds some.
- **The agent shows evidence.** Ask for the command and its output, not for "all tests pass".

### 6. What the research says, and when to skip all this

Two 2026 studies are worth knowing, both linked below:

- **Bad plans hurt.** Liu et al. analysed 16,991 runs of an agent fixing GitHub issues with four models. Without the standard workflow plan in the prompt, success dropped for all four. An *incomplete* plan did more damage than none.
- **Plans aren't contracts.** Felder et al. had 16 participants plan two features with coding agents. In the plans made with the agents' built-in plan mode, 11 of 18 specific requests that participants had put into the accepted plan were followed in the code. And all the runs, planned or not, passed the tests for the ticket.

The second study is small: two tasks in one web application. Still, it shows what planning is for. It wasn't what made the tests pass. It's how your decisions get in, and you have to check afterwards that they arrived. That's why this workflow ends with a comparison against the spec.

Planning also has a price: in that study, reviewing and revising a plan took about 8 minutes on average with the built-in mode. So scale it:

| The change | Workflow |
| --- | --- |
| You can describe the diff in one sentence | Just prompt, with the command that checks it |
| Follows an existing pattern, one or two files | Prompt with acceptance criteria, no separate plan |
| Several files, or open questions about behaviour | All four phases |
| You don't know if it's possible | A throwaway prototype first, then delete it and write the spec |

## Tutorial

You'll add the coupon feature to `shop` from start to finish. The no-account path uses the same files with your own agent.

### Part A: explore

Start from a clean branch. The coupon bug from lesson 011 should be fixed and lesson 012's `CLAUDE.md` committed.

```bash
cd agent-lab/shop
git status --short        # should print nothing
git switch -c feature/coupons
npm test                  # 3 pass
```

Here's the request, as it might reach you: *"Marketing wants fixed-amount coupons, like €5 off, with a minimum order and an expiry date."*

Before you ask an agent, write down the questions **you** think it leaves open. Then use this prompt:

```text
We want fixed-amount coupons (for example €5 off) with an optional minimum order and expiry date.
Don't propose a solution yet.
1. Explain how coupons work today, with file:line references, and list everything that calls that code.
2. List the questions this request leaves open where different answers would lead to different code.
   Most expensive to get wrong first. Skip anything you can answer from the repo.
```

**With Claude Code**, run `claude --permission-mode plan` and paste it.

**With `agent.mjs`**, first give your own agent a plan mode. Add this line to `agent.mjs`, directly above the `async function approve` line:

```js
if (flags.includes("--plan")) delete tools.edit_file; // the model can't call what it isn't offered
```

That's all it takes to build one: not a politer prompt, but a missing tool. Save the prompt above as `agent-lab/explore.txt`, then run it from `agent-lab/`:

```bash
cd ..
node agent.mjs "$(cat explore.txt)" --plan             # add --claude for the API path
cd shop
```

Compare its questions with yours. A good list includes most of these:

- What if the coupon is worth more than the cart?
- Is the minimum inclusive, and what happens below it: an error, or is the coupon silently ignored?
- Is the expiry date the last valid day or the first invalid one, and in which time zone?
- Can a coupon have both a percentage and an amount?

None of these can be answered from the code. They're product decisions, so in real life this is the moment to message the person who asked.

### Part B: write the spec

Say you got the answers. Create `shop/SPEC.md`:

```markdown
# Coupons: fixed amounts, minimum order, expiry

`total(items, coupon, now = new Date())` in `src/cart.mjs` accepts either
`{ percent }` or `{ amount }` (cents), plus optional `minSubtotal` (cents)
and `expires` ("YYYY-MM-DD", the last valid day, in UTC).

## Acceptance criteria

- **AC1** `{ percent: 10 }` gives the same total as before this change.
- **AC2** `{ amount: 500 }` takes 500 cents off.
- **AC3** The total is never below 0.
- **AC4** A subtotal below `minSubtotal` throws `ShopError` with code `CART_COUPON_MIN`. Exactly equal is accepted.
- **AC5** A coupon works until the end of its `expires` day in UTC. After that it throws `CART_COUPON_EXPIRED`.
- **AC6** A coupon with both `percent` and `amount`, or neither, throws `CART_COUPON_INVALID`.

## Out of scope

Combining coupons, storing them, any user interface.

## Files to change

- `src/cart.mjs`
- `CHANGELOG.md`
```

Notice `now` in the signature. Without it, nobody can test expiry without waiting or faking the clock. Testability is a design decision, and the spec is a cheap place to make it.

Now the exam. Create `shop/test/coupon.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { total } from "../src/cart.mjs";
import { ShopError } from "../src/errors.mjs";

const items = [{ price: 1999, qty: 2 }, { price: 500, qty: 1 }]; // 4498 cents
const throwsCode = (code, fn) => assert.throws(fn, (e) => e instanceof ShopError && e.code === code);

test("AC1: a percentage coupon still works", () => {
  assert.equal(total(items, { percent: 10 }), 4048);
});

test("AC2: a fixed coupon takes its amount off", () => {
  assert.equal(total(items, { amount: 500 }), 3998);
});

test("AC3: a coupon worth more than the cart makes it free, not negative", () => {
  assert.equal(total(items, { amount: 9000 }), 0);
});

test("AC4: the minimum order is inclusive", () => {
  assert.equal(total(items, { amount: 500, minSubtotal: 4498 }), 3998);
  throwsCode("CART_COUPON_MIN", () => total(items, { amount: 500, minSubtotal: 4499 }));
});

test("AC5: a coupon is valid through its last day in UTC", () => {
  const coupon = { amount: 500, expires: "2026-12-31" };
  assert.equal(total(items, coupon, new Date("2026-12-31T23:59:59Z")), 3998);
  throwsCode("CART_COUPON_EXPIRED", () => total(items, coupon, new Date("2027-01-01T00:00:00Z")));
});

test("AC6: a coupon needs exactly one of percent and amount", () => {
  throwsCode("CART_COUPON_INVALID", () => total(items, { percent: 10, amount: 500 }));
  throwsCode("CART_COUPON_INVALID", () => total(items, {}));
});
```

Run it, and check that it fails for the right reason:

```bash
npm test        # 4 pass, 5 fail
```

AC1 passes already, which is correct: it protects existing behaviour. The other five fail because the feature doesn't exist. A new test that passes too early is testing nothing.

Commit this state and tag it. The tag marks what you approved:

```bash
git add -A && git commit -m "Spec and acceptance tests for fixed coupons"
git tag approved
```

### Part C: plan

**Claude Code:** in the plan mode session, or a new one started the same way:

```text
Read SPEC.md and test/coupon.test.mjs, then plan the implementation.
For each acceptance criterion, name the change that satisfies it.
List anything in the spec that is ambiguous or that you'd have to assume.
```

**`agent.mjs`:** run the same prompt with `--plan` from `agent-lab/`.

Review it with the five points from section 4. For this feature, look for three things:

- **The expiry comparison.** `new Date("2026-12-31")` is midnight at the *start* of that day in UTC. A plan that says "compare `new Date(coupon.expires)` with `now`" expires coupons a day early. That's one line to fix now.
- **The order of the checks.** If a coupon is both expired and below the minimum, which error does the customer see? The spec doesn't say. Decide, or accept either on purpose.
- **Extra files.** A new `src/coupon.mjs` might be fine, but it isn't in the spec. Either you agree and add it to `SPEC.md`, or you say no.

### Part D: code

**Claude Code:** approve the plan. **Yes, manually approve edits** shows you each edit, which is worth it the first time. **Yes, and use auto mode** lets it run. If you started a new session after planning, use the prompt below.

**`agent.mjs`:** run this from `agent-lab/`:

```bash
node agent.mjs "Implement SPEC.md in src/cart.mjs. Use ShopError from src/errors.mjs. Don't change the tests. Add one line under Unreleased in CHANGELOG.md. Run the tests until they all pass."
```

While it works, watch the direction, not every line. Interrupt with `Esc` if it leaves the plan. If you've corrected the same thing twice, stop: go back to the tag with `git restore --source approved --staged --worktree .`, delete any new files that `git status` lists, and start a fresh session with a better prompt. You still have the spec and the tests, so a restart is cheap. That's a quiet benefit of writing them down.

If your local model can't finish, use this implementation in `src/cart.mjs` so that you can continue, and add a changelog line yourself:

<details>
<summary>A working implementation</summary>

```js
import { ShopError } from "./errors.mjs";
import { percentOf } from "./money.mjs";

export function subtotal(items) {
  return items.reduce((sum, item) => sum + item.price * item.qty, 0);
}

function discount(sum, coupon, now) {
  const { percent, amount, minSubtotal = 0, expires } = coupon;
  if ((percent === undefined) === (amount === undefined)) {
    throw new ShopError("CART_COUPON_INVALID", "A coupon needs either a percentage or an amount");
  }
  // Compare dates as text: "2026-12-31" is valid through the whole day in UTC.
  if (expires && now.toISOString().slice(0, 10) > expires) {
    throw new ShopError("CART_COUPON_EXPIRED", `This coupon expired on ${expires}`);
  }
  if (sum < minSubtotal) {
    throw new ShopError("CART_COUPON_MIN", `This coupon needs a subtotal of at least ${minSubtotal} cents`);
  }
  return amount ?? percentOf(sum, percent);
}

// coupon: { percent: 10 } or { amount: 500 }, optionally with minSubtotal and expires
export function total(items, coupon, now = new Date()) {
  const sum = subtotal(items);
  return coupon ? Math.max(0, sum - discount(sum, coupon, now)) : sum;
}
```

</details>

### Part E: verify

Go from cheap to expensive, and stop at the first failure.

**1. The gate.** Passing tests answer only one question. Create `gate.mjs` in `agent-lab/` to ask three more: is every criterion tested, did the exam change, and did the agent stay inside the agreed files?

```js
// Compares the work with what was approved. Run inside the project: node ../gate.mjs [ref]
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";

const ref = process.argv[2] ?? "approved";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).split("\n").filter(Boolean);

const spec = readFileSync("SPEC.md", "utf8");
const criteria = [...spec.matchAll(/^- \*\*(AC\d+)\*\*/gm)].map((m) => m[1]);
const section = spec.split(/^## Files to change$/m)[1]?.split(/^## /m)[0] ?? "";
const allowed = [...section.matchAll(/^- `([^`]+)`/gm)].map((m) => m[1]);

const changed = [...new Set([...git("diff", "--name-only", ref), ...git("ls-files", "--others", "--exclude-standard")])];
const approvedFiles = new Set(git("ls-tree", "-r", "--name-only", ref));
const isExam = (f) => f === "SPEC.md" || (f.startsWith("test/") && approvedFiles.has(f));
const isNewTest = (f) => f.startsWith("test/") && !approvedFiles.has(f);

const tests = readdirSync("test").map((f) => readFileSync(`test/${f}`, "utf8")).join("\n");
const run = spawnSync(process.execPath, ["--test"], { encoding: "utf8" });

const results = {
  "tests pass": run.status === 0 ? [] : ["run npm test to see why"],
  "every criterion has a test": criteria.length ? criteria.filter((ac) => !new RegExp(`test\\(["'\`]${ac}\\b`).test(tests)) : ["no criteria found in SPEC.md"],
  "spec and approved tests unchanged": changed.filter(isExam),
  "only agreed files changed": changed.filter((f) => !allowed.includes(f) && !isExam(f) && !isNewTest(f)),
  "every agreed file changed": allowed.filter((f) => !changed.includes(f)),
};

for (const [name, problems] of Object.entries(results)) {
  console.log(`${problems.length ? "✗" : "✓"} ${name}${problems.length ? `: ${problems.join(", ")}` : ""}`);
}
process.exitCode = Object.values(results).some((p) => p.length) ? 1 : 0;
```

```bash
cd shop          # if you're in agent-lab
node ../gate.mjs
```

You want five check marks. Then see it catch something: change `3998` to `3999` in the AC2 test, run it again, and undo with `git restore test`. A `✗` isn't always a fault. An extra file may be justified, but now someone has to say so.

**2. A fresh reviewer.** It gets the spec and the diff, not the conversation:

```bash
git add -A
git diff approved | claude -p "Review this diff against SPEC.md. For each acceptance criterion: met or not, with file:line. Then list inputs the spec doesn't cover where this code does something harmful. Only report problems that affect correctness, skip style." --tools "Read,Grep,Glob"
```

`--tools` limits it to reading, so the reviewer can't "helpfully" fix anything. In an interactive session, `/code-review` hunts for bugs in general; this prompt checks what you agreed. Without an account, paste the spec and the diff into any chat app, or run `agent.mjs --plan` with the same request and let it read `src/cart.mjs`.

**3. You.** Read the diff with `git diff approved`, then try to break it:

```bash
node -e '
import("./src/cart.mjs").then(({ total }) => {
  const items = [{ price: 1000, qty: 1 }];
  console.log(total(items, { amount: -500 }));
  console.log(total(items, { amount: 99.5 }));
});'
```

With the implementation above, this prints `1500` and `900.5`. A coupon that raises the price, and half a cent, with every test green and every criterion met. **The code matches the spec, and the spec has a hole.** No amount of checking against the spec finds that, which is why step 2 asks about inputs the spec doesn't cover, and why you're still in the loop.

Commit what you have. It does what was agreed:

```bash
git add -A && git commit -m "Add fixed-amount coupons with minimum order and expiry"
```

Closing the hole is the first practice task, and it's the same loop in miniature: spec, test, code, gate.

## Examples from daily work

| Situation | How the workflow changes |
| --- | --- |
| A ticket has two lines and a deadline | Run only the explore prompt and send the open questions to the author. Ten minutes, often the best return in this lesson |
| New endpoint that looks like three existing ones | Skip the plan. "Follow `orders.ts`", acceptance criteria, and the test command |
| A database migration plus code that reads the new column | Plan the order: each step must be deployable alone. Review that before anything else |
| User interface work | Criteria become states: empty, loading, error, long text. The check is a screenshot of each, next to the design |
| You don't know which library fits | Two throwaway prototypes on two branches. Keep the learning, delete the code, then write the spec |
| The agent's pull request is 900 lines | The plan had several steps. Ask for one pull request per step, each passing the tests |

## Practice

1. **Close the hole.** Add AC7 to `SPEC.md`: `amount` must be a positive whole number of cents and `percent` must be above 0 and at most 100, otherwise `CART_COUPON_INVALID`. Write the test and watch it fail. Set "Files to change" to `src/cart.mjs` only, commit, and move the tag with `git tag -f approved`. Then let the agent implement it and run the gate.
2. **Use it on a real ticket.** Pick one that touches at least two files. Write three to seven acceptance criteria and send them to whoever wrote the ticket *before* any code exists. Count how many they correct: each one is a review round you didn't have.
3. **Test the plan.** Take your next approved plan and, after the code is done, go through it line by line: followed, changed or dropped. Compare your numbers with the 11 of 18 from section 6.

## Key takeaways

- An agent fills every gap in a request without telling you. Explore to find the gaps, and answer them yourself.
- The spec says what and belongs to you. The plan says how, and the agent can draft it.
- Write criteria that can become tests, and get those tests in place before the code.
- An approved plan isn't a guarantee. Compare the result with the spec, using checks the agent can't edit unnoticed.
- Green tests and a met spec can still be wrong. Spend your own time on what nobody wrote down.
- Scale the process to the change. A one-sentence diff doesn't need a spec.

## Go deeper

- [Claude Code docs: best practices](https://code.claude.com/docs/en/best-practices) (specific prompts, specs by interview, checks and review)
- [Claude Code docs: plan mode](https://code.claude.com/docs/en/permission-modes#analyze-before-you-edit-with-plan-mode)
- [Felder et al.: Waypoint, collaborative planning with coding agents](https://arxiv.org/abs/2611.36197) (the study with 16 participants)
- [Liu et al.: How well do agents follow the plan?](https://arxiv.org/abs/2604.12147) (the study of 16,991 runs)

**Next:** 014 · Debugging with AI: logs, stack traces and hypotheses.
