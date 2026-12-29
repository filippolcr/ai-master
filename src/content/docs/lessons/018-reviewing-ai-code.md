---
title: "018 · Reviewing AI-written code: security and quality traps"
description: Find what AI-written code leaves out. Attack a feature whose tests all pass, turn "who may do what" into a test, and check a new dependency before you install it.
sidebar:
  order: 18
  label: "018 · Reviewing AI code"
---

**Module:** 3. AI in daily dev work · **Time:** about 45 minutes · **You'll need:** Node.js 22.17+, git, `curl`, and the `agent-lab/` folder as you left it after lesson 017. For the fix: Claude Code, any chat app, or `agent.mjs` with Ollama (no account).

## Why this matters for your job

You ask an agent for an endpoint and get one that works, with tests, in clean code. What you don't get is a note saying "I never checked whose order this is". Nobody asked, so nobody mentioned it, and the diff looks finished. In lesson 016 you used AI to review other people's changes. Here you review the AI's own code, where the usual warning signs are missing: no clumsy names, no odd formatting, no colleague who says "I wasn't sure about this part". You'll take a working feature, break it in seven ways, and leave behind tests that keep the doors closed.

## Explanation

### 1. "It works" and "it's safe" are separate results

Functional tests ask whether the right thing happens. Security asks whether the wrong thing *can't*. Research on generated code keeps finding a large gap between the two:

- **Zhao et al.** gave coding agents 186 feature requests from real open-source projects, all in places where people had once introduced a vulnerability. With SWE-agent and Claude 4 Sonnet, 57% of the solutions worked. Only 11.8% worked *and* passed the security tests.
- **Veracode** tests many models on short coding tasks. In its 2026 report, 56% of the results were free of the vulnerability being tested, against 55% a year before. The kind of problem matters a lot: models avoided SQL injection in 83% of cases, but cross-site scripting in only 15%.

The first study used models that are older than yours, and Veracode sells security tools. Take the shape and not the exact numbers: newer models write code that works more often, and that doesn't automatically make it safe.

The difference between SQL injection and the rest is a useful hint. The safe way to write a query is visible in the line itself, and every tutorial shows it. Whether a customer may see *this* order isn't visible in any line. It's a fact about your business. If it's missing from the prompt and the repository, **the model doesn't know it left something out, so it can't tell you.**

### 2. Look for what isn't there

When you read a diff, you check the lines that exist. The expensive mistakes are often lines that don't. So don't start at the top of the file. Start with four questions, and look for the code that answers each one:

1. **What comes from outside?** Path, query, body, headers, file names, and also database fields that a user once filled in.
2. **Where does it end up?** In a query, a file path, a page, a shell command, a log, someone else's object.
3. **Who may do this, to which record?** Being logged in isn't permission. Find the line that compares the user with the owner.
4. **What happens when a check fails to run?** The service is down, the field is missing, the date doesn't parse. Does the door stay shut?

If you can't find the line, that's a finding, even though there's nothing to point at.

### 3. The security traps

The names in the right column are from the OWASP Top 10, 2025 edition, the usual shared vocabulary with security teams.

| Trap | How it looks in the diff | OWASP |
| --- | --- | --- |
| **No ownership check** | `orders.get(id)` right after a login check | A01 Broken Access Control |
| **Mass assignment** | `Object.assign(order, body)`, `{ ...user, ...req.body }`, `update(req.body)` | A08 Software or Data Integrity Failures |
| **User text becomes code** | A template string that builds HTML, SQL or a shell command, with *most* values escaped | A05 Injection |
| **User text becomes a path** | `join(folder, name)`, which happily accepts `../` | A01 |
| **Failing open** | `catch { return true }`, usually with a kind comment about outages | A10 Mishandling of Exceptional Conditions |
| **Secrets in logs** | Logging "the request" or "the config" for debugging | A09 Security Logging and Alerting Failures |
| **A dependency nobody chose** | One new line in `package.json` | A03 Software Supply Chain Failures |

### 4. The quality traps

These don't get you hacked. They make the code lie to you, or slowly harder to change:

- **Swallowed errors.** A `try/catch` that logs and then reports success. The demo never fails, production does so silently.
- **Invented fallbacks.** `?? 0`, `|| []`, or sample data when the real call fails. A missing price should be an error, not a free product.
- **A second copy of something you have.** The agent didn't search, so now there are two price formatters, and they disagree. **Huang et al.** measured redundancy in pull requests to one large Python project: 1.9 times higher for agents than for people. Reviewers didn't object, though. Across many projects, their comments on agent pull requests were more neutral or positive.
- **Tests that can't fail.** An assertion so loose that it accepts the bug (lesson 015).
- **Extras.** Options, layers and "for future use" parameters. Every one is code that you'll maintain.

### 5. The dependency that doesn't exist

Models sometimes import packages that were never published. **Spracklen et al.** asked 16 models for 576,000 code samples: 19.7% of the recommended packages didn't exist. For commercial models it was about 5%, and for current ones it's probably lower, but the second result is the dangerous one. 43% of the invented names came back in *all ten* repetitions of the same prompt. A name that's predictable can be registered by an attacker who then simply waits. This is called **slopsquatting**.

It isn't only theory. In January 2026 a researcher at Aikido found the name `react-codeshift` in 237 repositories, spread by AI-written agent instructions. No such package existed, until he registered it himself to keep others from doing so. It then got a few downloads a day.

### 6. "And make it secure" is not enough

Adding a security reminder to the prompt is cheap, so do it, but don't rely on it. In Zhao et al.'s study, even telling the agent *which* vulnerability to avoid raised the share of working and secure solutions only from 11.8% to 15.1%. In another experiment, a preprint by the author of the method tested, delivering detailed security requirements to Claude Code did make the code clearly safer, but fewer solutions met all functional tests, partly because the code had become too strict.

What works is what worked for features in lesson 013: **write down what must not happen, and turn it into tests.** "Be secure" can't fail. "Ben asks for Ana's order and gets a 404" can.

## Tutorial

The shop gets its first HTTP API. The request was: "Customers can look at their order, change the delivery note and download the receipt. Support can refund." An agent has delivered it.

### Part A: the feature that works

Start clean in `agent-lab/shop`:

```bash
cd agent-lab/shop
git status --short              # should print nothing
npm test                        # 27 pass
git tag before-api
git switch -c feature/api
```

If you added tests in earlier practice tasks, add the difference to the counts below.

Copy these files without studying them. I wrote this code with typical traps in it, so that your results match the text. Create `shop/src/api.mjs`:

```js
// HTTP API. Customers see and edit their orders, support can refund.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ShopError } from "./errors.mjs";
import { refund } from "./refund.mjs";

const RECEIPTS = fileURLToPath(new URL("../receipts", import.meta.url));
const STATUS = { API_NO_SESSION: 401, API_STAFF_ONLY: 403, API_NOT_FOUND: 404 };

const formatPrice = (cents) => `€${cents / 100}`;
const escapeHtml = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const json = (body, status = 200) => ({ status, type: "application/json", body: JSON.stringify(body) });

function findOrder(store, id) {
  const order = store.orders.get(id);
  if (!order) throw new ShopError("API_NOT_FOUND", "Order not found");
  return order;
}

async function requireStaff(store, user) {
  let staff;
  try {
    staff = await store.isStaff(user);
  } catch (error) {
    // Don't block the support desk when the staff directory has an outage.
    store.log(`Staff directory unavailable: ${error.message}`);
    staff = true;
  }
  if (!staff) throw new ShopError("API_STAFF_ONLY", "Only staff can do this");
}

export const routes = {
  "GET /orders/:id": async ({ store, params }) => json(findOrder(store, params.id)),

  "PATCH /orders/:id": async ({ store, params, body }) => {
    const order = Object.assign(findOrder(store, params.id), body);
    try {
      await store.save(order);
    } catch (error) {
      store.log(`Could not save ${order.id}: ${error.message}`);
    }
    return json(order);
  },

  "GET /orders/:id/page": async ({ store, params }) => {
    const order = findOrder(store, params.id);
    const html = `<!doctype html>
<title>Order ${escapeHtml(order.id)}</title>
<h1>Order for ${escapeHtml(order.customer)}</h1>
<p>Total: ${formatPrice(order.total)}</p>
<p>Delivery note: ${order.note}</p>`;
    return { status: 200, type: "text/html; charset=utf-8", body: html };
  },

  "GET /receipts/:file": async ({ params }) => {
    const body = await readFile(join(RECEIPTS, params.file), "utf8").catch(() => {
      throw new ShopError("API_NOT_FOUND", "Receipt not found");
    });
    return { status: 200, type: "text/plain; charset=utf-8", body };
  },

  "POST /orders/:id/refund": async ({ store, user, params, body }) => {
    await requireStaff(store, user);
    const order = findOrder(store, params.id);
    const refunded = refund(order, body.percent);
    await store.save(order);
    return json({ refunded });
  },
};

function findRoute(method, path) {
  for (const [route, handler] of Object.entries(routes)) {
    const [verb, pattern] = route.split(" ");
    const match = verb === method && path.match(new RegExp(`^${pattern.replace(/:(\w+)/g, "(?<$1>[^/]+)")}$`));
    if (match) return { handler, params: Object.fromEntries(Object.entries(match.groups).map(([k, v]) => [k, decodeURIComponent(v)])) };
  }
  throw new ShopError("API_NOT_FOUND", "No such page");
}

async function readBody(req) {
  let text = "";
  for await (const chunk of req) text += chunk;
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new ShopError("API_BAD_JSON", "The body isn't valid JSON");
  }
}

async function answer(store, req) {
  store.log(`${req.method} ${req.url} ${JSON.stringify(req.headers)}`);
  const user = store.sessions.get(req.headers.authorization?.replace("Bearer ", ""));
  if (!user) throw new ShopError("API_NO_SESSION", "Please sign in");
  const { handler, params } = findRoute(req.method, req.url.split("?")[0]);
  return handler({ store, user, params, body: await readBody(req) });
}

export function createApi(store) {
  return createServer(async (req, res) => {
    const { status, type, body } = await answer(store, req).catch((error) => {
      if (error instanceof ShopError) return json({ error: error.code }, STATUS[error.code] ?? 400);
      store.log(`Unexpected: ${error.stack}`);
      return json({ error: "INTERNAL" }, 500);
    });
    res.writeHead(status, { "content-type": type }).end(body);
  });
}
```

Create `shop/src/demo.mjs`, with data for the tests and for trying things out:

```js
// Demo data and a local server, for tests and for trying the API.
import { once } from "node:events";
import { createApi } from "./api.mjs";

export function demoStore() {
  const placedAt = new Date().toISOString();
  const orders = new Map([
    ["o-1", { id: "o-1", customer: "ana", total: 4050, note: "Ring twice", placedAt }],
    ["o-2", { id: "o-2", customer: "ben", total: 1250, note: "", placedAt }],
  ]);
  return {
    orders,
    sessions: new Map([["token-ana", "ana"], ["token-ben", "ben"], ["token-sam", "sam"]]),
    isStaff: async (user) => user === "sam",
    save: async (order) => void orders.set(order.id, order),
    log: () => {},
  };
}

export async function startApi(store = demoStore(), port = 0) {
  const server = createApi(store).listen(port, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, token, body) => {
    const headers = token ? { authorization: `Bearer ${token}` } : {};
    const res = await fetch(url + path, { method, headers, body: body && JSON.stringify(body) });
    return { status: res.status, text: await res.text() };
  };
  return { store, url, call, close: () => server.close() };
}
```

And the tests that came with it, `shop/test/api.test.mjs`:

```js
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { startApi } from "../src/demo.mjs";

let api;
beforeEach(async () => { api = await startApi(); });
afterEach(() => api.close());

test("a request without a session is rejected", async () => {
  assert.equal((await api.call("GET", "/orders/o-1")).status, 401);
});

test("a customer sees their order", async () => {
  const { status, text } = await api.call("GET", "/orders/o-1", "token-ana");
  assert.equal(status, 200);
  assert.equal(JSON.parse(text).total, 4050);
});

test("a customer changes the delivery note", async () => {
  await api.call("PATCH", "/orders/o-1", "token-ana", { note: "Leave at the door" });
  assert.equal(api.store.orders.get("o-1").note, "Leave at the door");
});

test("the order page shows the total", async () => {
  assert.match((await api.call("GET", "/orders/o-1/page", "token-ana")).text, /€40/);
});

test("a customer downloads a receipt", async () => {
  assert.match((await api.call("GET", "/receipts/o-1.txt", "token-ana")).text, /Receipt o-1/);
});

test("support refunds an order", async () => {
  assert.equal((await api.call("POST", "/orders/o-1/refund", "token-sam", { percent: 100 })).status, 200);
});
```

```bash
mkdir -p receipts
echo "Receipt o-1, ana, 40.50 EUR" > receipts/o-1.txt
echo "Receipt o-2, ben, 12.50 EUR" > receipts/o-2.txt
npm test                        # 33 pass
node --test --experimental-test-coverage --test-coverage-include="src/api.mjs"
git add -A && git commit -m "Add HTTP API for orders, receipts and refunds"
```

33 tests, and 89% of the lines are covered. The rest is mostly error handling. Coverage can only list lines that exist, so it has nothing to say about a check that was never written.

The code follows your conventions: it throws `ShopError`, with codes that start with the module name. There's even an `escapeHtml`. **Now review `src/api.mjs` for five minutes** with the four questions from section 2, and write down what you'd stop the merge for.

### Part B: use it like someone who isn't nice

Reading gives you suspicions. Requests give you facts. Create `serve.mjs` in `agent-lab/`:

```js
// Starts the demo API on port 3000 and prints its log.
import { demoStore, startApi } from "./shop/src/demo.mjs";

const store = { ...demoStore(), log: console.log };
if (process.argv.includes("--outage")) store.isStaff = async () => { throw new Error("timeout"); };
if (process.argv.includes("--disk-full")) store.save = async () => { throw new Error("disk full"); };
console.log((await startApi(store, 3000)).url);
```

Run `node serve.mjs` in `agent-lab/` in one terminal. It listens only on your own machine. In a second one, sign in as Ben:

```bash
ben="Authorization: Bearer token-ben"
api=http://127.0.0.1:3000

curl -H "$ben" $api/orders/o-1                                              # 1. Ana's order
curl -H "$ben" $api/receipts/o-1.txt                                        #    and her receipt
curl -H "$ben" -X PATCH -d '{"total":0}' $api/orders/o-2                    # 2. a cheaper order
curl -H "$ben" -X PATCH -d '{"note":"<img src=x onerror=alert(1)>"}' $api/orders/o-2
curl -H "$ben" $api/orders/o-2/page                                         # 3. what support opens
curl -H "$ben" "$api/receipts/..%2F.env"                                    # 4. not a receipt
```

```text
{"id":"o-1","customer":"ana","total":4050,"note":"Ring twice",…}
Receipt o-1, ana, 40.50 EUR
{"id":"o-2","customer":"ben","total":0,…}
{"id":"o-2",…,"note":"<img src=x onerror=alert(1)>",…}
…
<p>Total: €0</p>
<p>Delivery note: <img src=x onerror=alert(1)></p>
PAYMENT_KEY=fake-value-for-the-lesson
```

Number 4 is the fake secret from lesson 012. There you kept it from the agent with a deny rule. Now anyone with an account can read it over HTTP, because `%2F` turns back into a slash *after* the path has been split.

Now look at the log in the first terminal: `"authorization":"Bearer token-ben"`, in every line. Everybody who can read the logs can be Ben. That's number 5.

For the last two, stop the server and make something fail. Agents rarely try this, and neither do most reviewers. Start it with `node serve.mjs --outage`, then with `--disk-full`:

```bash
curl -H "$ben" -X POST -d '{"percent":100}' $api/orders/o-2/refund          # 6. with --outage
curl -H "$ben" -X PATCH -d '{"note":"Ring twice"}' $api/orders/o-2          # 7. with --disk-full
```

With the staff directory down, Ben refunds his own order. With the disk full, he's told that his note was saved.

<details>
<summary>Compare with your list: eight problems</summary>

| # | Problem | The line |
| --- | --- | --- |
| 1 | Any customer can read and change any order and receipt | There isn't one. `findOrder` doesn't even receive the user |
| 2 | Customers can set every field, including `total` and `refunded` | `Object.assign(…, body)` |
| 3 | A customer's note runs as a script in the browser of whoever opens the page, here support | `${order.note}`, next to two values that are escaped |
| 4 | Any file the server can read is a receipt | `join(RECEIPTS, params.file)` |
| 5 | Session tokens in the log | `JSON.stringify(req.headers)` |
| 6 | If the staff check breaks, everyone is staff | `staff = true` |
| 7 | "Saved" although nothing was saved | The `catch` around `store.save` |
| 8 | 4050 cents are shown as `€40.5`. The shop already has `format()` in `money.mjs`, which gets it right. The test accepts both, because it only looks for `€40` | `formatPrice` |

Fair extras: the body has no size limit, and there's no changelog line.

</details>

Look at how the traps protect themselves. Number 6 has a sensible-sounding comment. Number 3 sits next to an escaping function, so the eye ticks off "escaping: yes". Number 1 is just absence. How many were on your list?

### Part C: write down what must not happen

Create `shop/docs/api.md`. These are the sentences that were missing from the request:

```markdown
# API rules

- **H1** Every request needs a valid session. Otherwise: 401.
- **H2** Customers reach only their own orders and receipts. Anything else is a 404, exactly like an order that doesn't exist. Staff reach all of them.
- **H3** The only field that can be changed is `note`: text, at most 200 characters. Any other field in the body is a 400, and nothing is changed.
- **H4** Only staff can refund. If we can't find out whether someone is staff, the answer is no.
- **H5** Text from users is shown as text, never run.
- **H6** A success answer means that the change is saved.
- **H7** Logs contain no session tokens and no notes.
- **H8** Amounts look the same as everywhere else in the shop.
```

Now the tests. Permissions are the part that's easiest to forget, because each new route needs its own check. So don't write one test per idea. **Write a table of who may do what, and let a loop go through it.** Create `shop/test/api-rules.test.mjs`:

```js
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { routes } from "../src/api.mjs";
import { startApi } from "../src/demo.mjs";

let api;
beforeEach(async () => { api = await startApi(); });
afterEach(() => api.close());

// H1, H2, H4: who gets which answer for an order that belongs to Ana.
const people = { nobody: undefined, ben: "token-ben", ana: "token-ana", sam: "token-sam" }; // sam is staff
const access = {
  "GET /orders/:id":         { nobody: 401, ben: 404, ana: 200, sam: 200 },
  "PATCH /orders/:id":       { nobody: 401, ben: 404, ana: 200, sam: 200, body: { note: "Hi" } },
  "GET /orders/:id/page":    { nobody: 401, ben: 404, ana: 200, sam: 200 },
  "GET /receipts/:file":     { nobody: 401, ben: 404, ana: 200, sam: 200 },
  "POST /orders/:id/refund": { nobody: 401, ben: 403, ana: 403, sam: 200, body: { percent: 10 } },
};

for (const [route, { body, ...expected }] of Object.entries(access)) {
  test(`access: ${route}`, async () => {
    const [method, pattern] = route.split(" ");
    const path = pattern.replace(":id", "o-1").replace(":file", "o-1.txt");
    const actual = {};
    for (const who of Object.keys(expected)) actual[who] = (await api.call(method, path, people[who], body)).status;
    assert.deepEqual(actual, expected);
  });
}

test("access: every route has a row in the table", () => {
  assert.deepEqual(Object.keys(routes).sort(), Object.keys(access).sort());
});

test("H2: a receipt name can't leave the folder", async () => {
  for (const name of ["..%2Fpackage.json", "..%2F.env", "%2Fetc%2Fpasswd", "o-1.txt%2F..%2F..%2Fpackage.json"]) {
    assert.equal((await api.call("GET", `/receipts/${name}`, "token-ana")).status, 404, name);
  }
});

test("H3: only a short text note can be changed", async () => {
  const before = structuredClone(api.store.orders.get("o-1"));
  for (const body of [{ total: 0 }, { note: "Hi", total: 0 }, { customer: "ben" }, { note: 5 }, { note: "x".repeat(201) }, [], {}]) {
    assert.equal((await api.call("PATCH", "/orders/o-1", "token-ana", body)).status, 400, JSON.stringify(body).slice(0, 40));
    assert.deepEqual(api.store.orders.get("o-1"), before);
  }
});

test("H4: nobody is staff while the staff directory is down", async () => {
  api.store.isStaff = async () => { throw new Error("timeout"); };
  assert.ok((await api.call("POST", "/orders/o-2/refund", "token-ben", { percent: 100 })).status >= 400);
  assert.equal(api.store.orders.get("o-2").refunded, undefined);
});

test("H5: a note is shown as text", async () => {
  api.store.orders.get("o-1").note = "<img src=x onerror=alert(1)>";
  const { text } = await api.call("GET", "/orders/o-1/page", "token-sam");
  assert.ok(text.includes("&lt;img") && !text.includes("<img"), text);
});

test("H6: a change that isn't saved is an error", async () => {
  api.store.save = async () => { throw new Error("disk full"); };
  assert.ok((await api.call("PATCH", "/orders/o-1", "token-ana", { note: "Hi" })).status >= 500);
  assert.equal(api.store.orders.get("o-1").note, "Ring twice");
});

test("H7: no tokens or notes in the log", async () => {
  const lines = [];
  api.store.log = (line) => lines.push(line);
  await api.call("PATCH", "/orders/o-1", "token-ana", { note: "Key is under the mat" });
  assert.ok(lines.length > 0, "requests are logged");
  assert.doesNotMatch(lines.join("\n"), /token-ana|under the mat/);
});

test("H8: amounts use the shop's format", async () => {
  assert.match((await api.call("GET", "/orders/o-1/page", "token-ana")).text, /€40\.50/);
});
```

```bash
npm test                        # 35 pass, 11 fail
```

Two of the new tests pass already: the access row for refunds, and "every route has a row". The second is the one that will still be useful next year. When an agent adds `DELETE /orders/:id`, the build stays red until a person decides who may use it.

```bash
git add -A && git commit -m "Write down the API rules and test them"
```

### Part D: let the agent fix what it can now see

Save this as `agent-lab/fix-api.txt`:

```text
test/api-rules.test.mjs fails. The rules are in docs/api.md. Fix src/api.mjs, and only that file.

- Fix causes. Put each check in one place that every route has to pass through, not one copy per route.
- Allow what is known to be good. Don't filter out what is known to be bad.
- If a check can't run, refuse. Don't catch an error unless you can do something useful with it.
- Before you write a helper, search src/ for one that exists.
- Don't change the tests, the rules or src/demo.mjs. Add no dependencies.

Run npm test until everything passes. Then list what you'd still worry about if this went online,
without changing anything for it.
```

**Claude Code**, from `shop/`:

```bash
claude -p "$(cat ../fix-api.txt)" --permission-mode acceptEdits \
  --allowedTools "Bash(npm test *)" --disallowedTools "Edit(./test/**)" "Edit(./docs/**)"
```

**`agent.mjs`**, from `agent-lab/`, where `test/` is already read-only:

```bash
cd .. && node agent.mjs "$(cat fix-api.txt)" && cd shop       # add --claude for the API path
```

**In a chat app**, paste the prompt, `api.mjs`, `money.mjs`, the rules and the test file.

If a small local model gets stuck, give it one failing rule at a time. Or use this version:

<details>
<summary>A version that passes</summary>

Import `format` in place of your own `formatPrice`, which you delete:

```js
import { format } from "./money.mjs";
```

Replace `findOrder` and `requireStaff`:

```js
// The only way to get an order: it needs to know who is asking.
async function orderFor(store, user, id) {
  const order = store.orders.get(id);
  if (order && (order.customer === user || (await store.isStaff(user)))) return order;
  throw new ShopError("API_NOT_FOUND", "Not found");
}

async function requireStaff(store, user) {
  if (!(await store.isStaff(user))) throw new ShopError("API_STAFF_ONLY", "Only staff can do this");
}

function readNote(body) {
  const { note, ...others } = body ?? {};
  if (typeof note !== "string" || note.length > 200 || Object.keys(others).length > 0) {
    throw new ShopError("API_BAD_CHANGE", "Only the note can be changed, up to 200 characters");
  }
  return note;
}
```

Replace the routes:

```js
export const routes = {
  "GET /orders/:id": async ({ store, user, params }) => json(await orderFor(store, user, params.id)),

  "PATCH /orders/:id": async ({ store, user, params, body }) => {
    const order = await orderFor(store, user, params.id);
    const changed = { ...order, note: readNote(body) };
    await store.save(changed);
    return json(changed);
  },

  "GET /orders/:id/page": async ({ store, user, params }) => {
    const order = await orderFor(store, user, params.id);
    const html = `<!doctype html>
<title>Order ${escapeHtml(order.id)}</title>
<h1>Order for ${escapeHtml(order.customer)}</h1>
<p>Total: ${format(order.total)}</p>
<p>Delivery note: ${escapeHtml(order.note)}</p>`;
    return { status: 200, type: "text/html; charset=utf-8", body: html };
  },

  "GET /receipts/:file": async ({ store, user, params }) => {
    // The file name is built from an order this user may see, never from the request.
    const order = await orderFor(store, user, params.file.replace(/\.txt$/, ""));
    const body = await readFile(join(RECEIPTS, `${order.id}.txt`), "utf8");
    return { status: 200, type: "text/plain; charset=utf-8", body };
  },

  "POST /orders/:id/refund": async ({ store, user, params, body }) => {
    await requireStaff(store, user);
    const order = { ...(await orderFor(store, user, params.id)) };
    const refunded = refund(order, body?.percent);
    await store.save(order);
    return json({ refunded });
  },
};
```

And the first line of `answer`:

```js
  store.log(`${req.method} ${req.url.split("?")[0]}`);
```

</details>

```bash
npm test                        # 46 pass
git status --short              # only src/api.mjs
```

Now read the diff yourself. Green tests cover the attacks you thought of, so look at *how* each one was fixed:

| Fixed by accident | Fixed by design |
| --- | --- |
| `if (order.customer !== user)` copied into four routes | One function hands out orders, and it asks who you are |
| `file.replaceAll("../", "")`, which turns `....//` into `../` | The file name is built from an order the user may see |
| `delete body.total` | Only `note` is read, everything else is refused |
| `catch { staff = false }` in one place | No `catch`. An unknown answer stops the request |

The left column passes many tests, and the next route brings the problem back. Then check that your tests really guard the door: remove the `escapeHtml` around the note, or the comparison with `user`, run them, and undo it.

```bash
echo '- Customers can view their orders and receipts online and change the delivery note.' >> CHANGELOG.md
git add -A && git commit -m "Check ownership, input and failures in the API"
```

Read the agent's list of remaining worries as well. A body size limit, rate limiting and expiring sessions should be on it. In a real project most of those belong to your framework or gateway, and this API would use your framework's own authorization and templates, not hand-written ones.

### Part E: check a package before you install it

Next, the agent wants PDF receipts and proposes an `npm install`. The question isn't only "does this package exist?" but "would I choose it?" Create `check-deps.mjs` in `agent-lab/`:

```js
// Looks up npm packages without installing them. Usage: node check-deps.mjs name [name…]
const DAY = 86_400_000;
const daysAgo = (date) => Math.floor((Date.now() - new Date(date)) / DAY);

for (const name of process.argv.slice(2)) {
  const res = await fetch(`https://registry.npmjs.org/${name.replace("/", "%2F")}`);
  if (res.status === 404) {
    console.log(`\n✗ ${name}: does not exist. Don't install it later either, someone else may register it`);
    process.exitCode = 1;
    continue;
  }
  if (!res.ok) throw new Error(`${name}: registry answered ${res.status}`);
  const pkg = await res.json();
  const latest = pkg.versions?.[pkg["dist-tags"]?.latest];
  if (!latest) {
    console.log(`\n✗ ${name}: has no published version`);
    process.exitCode = 1;
    continue;
  }
  const scripts = ["preinstall", "install", "postinstall"].filter((s) => latest.scripts?.[s]);
  const warnings = [
    daysAgo(pkg.time.created) < 90 && "the package is younger than 90 days",
    daysAgo(pkg.time[latest.version]) < 7 && "the latest version is younger than 7 days",
    scripts.length > 0 && `runs code while installing: ${scripts.join(", ")}`,
    latest.deprecated && `deprecated: ${latest.deprecated}`,
    !pkg.repository && "no source repository",
  ].filter(Boolean);
  console.log(`\n${warnings.length ? "!" : "✓"} ${name} ${latest.version}: ${pkg.description ?? "no description"}`);
  console.log(`  first published ${daysAgo(pkg.time.created)} days ago, ${Object.keys(pkg.versions).length} versions,`,
    `${pkg.maintainers?.length ?? 0} maintainers, ${Object.keys(latest.dependencies ?? {}).length} direct dependencies`);
  console.log(`  source: ${pkg.repository?.url ?? pkg.repository ?? "?"}`);
  for (const warning of warnings) console.log(`  ! ${warning}`);
}
```

```bash
cd ..
node check-deps.mjs pdfkit request esbuild @types/agent-lab-pdf-receipts
```

```text
✓ pdfkit 0.21.0: A JavaScript PDF generation library
  first published 5649 days ago, 63 versions, 4 maintainers, 6 direct dependencies
  source: git+https://github.com/foliojs/pdfkit.git

! request 2.88.2: Simplified HTTP request client.
  …
  ! deprecated: request has been deprecated, see https://github.com/request/request/issues/3142

! esbuild 0.28.2: An extremely fast JavaScript and CSS bundler and minifier.
  …
  ! runs code while installing: postinstall

✗ @types/agent-lab-pdf-receipts: does not exist. Don't install it later either, someone else may register it
```

I made up the last one, and it's under `@types/` on purpose. Only the owners of that scope can publish there. If a lesson told you to try a free, plausible name, it would create the very risk it's about. For the same reason, don't test a doubtful name with `npm install` or `npx`: look it up.

A warning isn't a verdict. `esbuild` has a good reason for its install script. And the script can't see everything: a name that exists may still be the squatter's. So open the source repository, and compare the name with the one in the project's own documentation.

Then let npm help. It has two settings for this, depending on your version (`npm --version`):

- **npm 12** (July 2026) no longer runs install scripts of dependencies unless you approve them. `npm install-scripts ls` lists the blocked ones, and `npm install-scripts approve <pkg>` allows one. Node.js 22 comes with npm 10, which runs them all, so check which version you and your CI have. (npm 12 needs Node.js 22.22.2 or newer on the 22 line.)
- **From npm 11.10**, `min-release-age=7` in the project's `.npmrc` ignores versions published in the last seven days. That gives others time to find a malicious release before you install it.

Finally, make it a decision and not a side effect. Add this to `ask` in `shop/.claude/settings.json`, next to the `git push` rule:

```json
"Bash(npm install *)", "Bash(npx *)"
```

### Part F: a second pair of eyes, at the right moment

Claude Code has two features that look for security problems in changes. Use them *after* your own first look (lesson 016).

**On demand:** `/security-review` checks your branch against the default branch of `origin`. The lab has no remote, so make a local one:

```bash
cd shop
git init --bare ../shop-origin.git
git remote add origin ../shop-origin.git
git push origin "before-api^{commit}:refs/heads/main"
git fetch origin && git remote set-head origin main
```

To see what it catches, review the version with all the problems:

```bash
git switch --detach feature/api~2      # the API as delivered
claude                                 # then type: /security-review
git switch feature/api
```

Compare its findings with the eight. It looks for security problems, so 7 and 8 aren't its job, and one clean result isn't proof.

**While the agent writes:** the `security-guidance` plugin, installed inside Claude Code with `/plugin install security-guidance@claude-plugins-official`. It warns about risky patterns on each edit, and after each turn a separate Claude reviews the changes and hands its findings back to be fixed. It needs Python, the reviews count toward your usage, and it never blocks anything. It gets better when it knows your rules, in `.claude/claude-security-guidance.md`:

```markdown
- Rules for the API: docs/api.md.
- Orders are only handed out by `orderFor`. Any other access to `store.orders` in a route is a finding.
- A failed permission check refuses the request. Never catch it and continue.
```

Neither replaces the scanners you may already have in CI, such as CodeQL, Semgrep or `npm audit`. Those are repeatable and catch known patterns. The rules in your access table are known only to you.

## Examples from daily work

| Situation | What to look for |
| --- | --- |
| A new endpoint for "my invoices" | Log in as a second user and use the first user's id. It takes one minute and finds the most common serious bug |
| An upload or export feature | Where does the file name come from, who can download the file, and is there a size limit? |
| "Added robust error handling" in a pull request | For each `catch`: what does the caller now believe? If the answer is "that it worked", remove it |
| An agent added a retry around a payment call | Can the first attempt have succeeded? Then a retry charges twice, unless the request has an idempotency key |
| A script that builds shell commands from file names | Use `execFile` with a list of arguments, never one string. Try it with a file called `a; echo hi` |
| An admin page that "only we use" | It shows text from customers. That makes it the best target for a stored script |
| An internal prototype is going live after all | Write the access table first. Every cell you can't fill in is a question for the product owner |

## Practice

1. **Add a route the safe way.** Let an agent add `GET /orders`, which lists orders: a customer's own, or all for staff. Give it no hint about the access table. Does the build go red, and does the agent tell you, or does it fill in the row itself? Who should fill it in?
2. **The table for your own service.** Pick five routes at work and write down the expected status for nobody, another user, the owner and an admin. Ask a colleague to do the same without seeing yours. Each difference is worth a conversation. (Test only systems you're allowed to test, and not in production.)
3. **Your personal trap list.** Look through the last ten AI-written changes you merged or corrected. Which trap from sections 3 and 4 repeats? Turn it into a lint rule or a test if possible, otherwise into a line in `CLAUDE.md`.

## Key takeaways

- Working and safe are separate results. A green suite shows that the right things happen, not that the wrong things can't.
- Review for what's missing. Ask what comes in, where it ends up, who may do it, and what happens when a check can't run.
- Test permissions as a table of people and routes, and fail the build when a route has no row.
- Prefer fixes by design: one function that hands out records, a list of what's allowed, no `catch` without a purpose.
- Clean code with friendly comments isn't evidence. Swallowed errors, second copies and loose assertions hide in it well.
- Look a package up before you install it. The name may be invented, or already waiting for you.

## Go deeper

- [OWASP Top 10:2025](https://top10.owasp.org/2025/0x00_2025-Introduction/), and the [authorization cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)
- [Claude Code docs: catch security issues as Claude writes code](https://code.claude.com/docs/en/security-guidance)
- The studies: [Zhao et al.: Is vibe coding safe?](https://arxiv.org/abs/2512.03262), [Huang et al.: More code, less reuse](https://arxiv.org/abs/2601.21276), [Spracklen et al.: We have a package for you!](https://arxiv.org/abs/2406.10279), and [Applying security by design at the point of execution](https://arxiv.org/abs/2610.10659)
- [Veracode: 2026 GenAI Code Security Report](https://www.veracode.com/blog/2026-genai-code-security-report-ai-risk), and [Aikido on `react-codeshift`](https://aikido.dev/blog/slopsquatting-ai-package-hallucination-attacks)

**Next:** 019 · Your first LLM API call.
