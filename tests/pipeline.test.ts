// Runs the whole DM pipeline against a fake database and fake Meta, Gemini and Grok APIs.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { setDbForTests } from "../lib/db.js";
import { handleEvent } from "../lib/pipeline.js";
import { MESSAGES } from "../lib/format.js";
import type { MessagingEvent } from "../lib/types.js";

process.env.GEMINI_API_KEY = "test";
process.env.XAI_API_KEY = "test";
process.env.META_ACCESS_TOKEN = "test";
process.env.IG_ACCOUNT_ID = "OUR_ACCOUNT";
process.env.DAILY_LIMIT = "2";
delete process.env.DRY_RUN;
delete process.env.UNLIMITED_IGSIDS;

// ---------- Fake Supabase: just enough of the query builder for lib/db.ts ----------
type Row = Record<string, any>;
class FakeDb {
  tables: Record<string, Row[]> = { reel_checks: [], processed_messages: [], requests: [] };
  nextId = 1;
  failUpsert = false;
  from(table: string) {
    return new Query(this, table);
  }
}
class Query {
  private filters: ((r: Row) => boolean)[] = [];
  private op: "select" | "insert" | "update" | "upsert" = "select";
  private payload: Row = {};
  private head = false;
  private wantSingle = false;
  constructor(private db: FakeDb, private table: string) {}
  select(_cols?: string, opts?: { head?: boolean }) {
    if (this.op === "select") this.head = Boolean(opts?.head);
    return this;
  }
  insert(row: Row) { this.op = "insert"; this.payload = row; return this; }
  update(row: Row) { this.op = "update"; this.payload = row; return this; }
  upsert(row: Row) { this.op = "upsert"; this.payload = row; return this; }
  eq(c: string, v: any) { this.filters.push((r) => r[c] === v); return this; }
  in(c: string, vs: any[]) { this.filters.push((r) => vs.includes(r[c])); return this; }
  gte(c: string, v: any) { this.filters.push((r) => r[c] >= v); return this; }
  lte(c: string, v: any) { this.filters.push((r) => r[c] <= v); return this; }
  single() { this.wantSingle = true; return this; }
  maybeSingle() { this.wantSingle = true; return this; }
  then(resolve: (v: any) => void) { resolve(this.run()); }
  private run() {
    const rows = this.db.tables[this.table];
    if (this.op === "insert") {
      if (this.table === "processed_messages" && rows.some((r) => r.mid === this.payload.mid)) {
        return { error: { code: "23505" } };
      }
      const row = { id: this.db.nextId++, created_at: new Date().toISOString(), ...this.payload };
      rows.push(row);
      return { data: this.wantSingle ? row : [row], error: null };
    }
    if (this.op === "upsert") {
      if (this.db.failUpsert) return { error: { message: "database timeout" } };
      rows.push(this.payload);
      return { error: null };
    }
    const hits = rows.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "update") {
      hits.forEach((r) => Object.assign(r, this.payload));
      return { error: null };
    }
    if (this.head) return { count: hits.length, error: null };
    return { data: this.wantSingle ? hits[0] ?? null : hits, error: null };
  }
}

// ---------- Fake network ----------
let sent: string[] = [];
const extraction = {
  language: "en",
  summary: "Cold showers",
  transcript: "Cold showers burn 500 calories.",
  on_screen_text: "",
  claims: [{ claim: "Cold showers burn 500 calories", importance: 5 }],
};
const verdicts = {
  verdicts: [
    {
      claim: "Cold showers burn 500 calories",
      verdict: "false",
      explanation: "They burn far fewer.",
      sources: [{ title: "NHS", url: "https://www.nhs.uk/x" }],
    },
  ],
};
globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("https://cdn.example/")) {
    return new Response(new Uint8Array(10), { headers: { "content-type": "video/mp4" } });
  }
  if (url.includes("generativelanguage.googleapis.com")) {
    return Response.json({ candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(extraction) }] } }] });
  }
  if (url.startsWith("https://api.x.ai/")) {
    return Response.json({ output_text: JSON.stringify(verdicts) });
  }
  if (url.includes("graph.facebook.com")) {
    sent.push(JSON.parse(init.body).message.text);
    return Response.json({ message_id: "m" });
  }
  throw new Error(`Unexpected fetch ${url}`);
}) as typeof fetch;

let n = 0;
function reelEvent(sender = "PERSON"): MessagingEvent {
  n++;
  return {
    sender: { id: sender },
    recipient: { id: "OUR_ACCOUNT" },
    timestamp: Date.now(),
    message: {
      mid: `mid_${n}`,
      attachments: [{ type: "ig_reel", payload: { url: `https://cdn.example/${n}.mp4`, reel_video_id: `reel_${n}` } }],
    },
  };
}

let fake: FakeDb;
beforeEach(() => {
  fake = new FakeDb();
  setDbForTests(fake);
  sent = [];
});

test("a reel gets checking, then the verdict, and is cached", async () => {
  await handleEvent(reelEvent(), "OUR_ACCOUNT");
  assert.equal(sent.length, 2);
  assert.equal(sent[0], MESSAGES.checking);
  assert.match(sent[1], /ReelCheck verdict: FALSE/);
  assert.equal(fake.tables.reel_checks.length, 1);
  assert.deepEqual(fake.tables.requests.map((r) => r.status), ["ok"]);
});

test("a failed cache save after the reply sends no error message", async () => {
  fake.failUpsert = true;
  await handleEvent(reelEvent(), "OUR_ACCOUNT");
  assert.ok(!sent.includes(MESSAGES.failed), `sent: ${JSON.stringify(sent)}`);
  assert.match(sent.at(-1)!, /ReelCheck verdict/);
  assert.deepEqual(fake.tables.requests.map((r) => r.status), ["ok"]);
});

test("reels shared at the same moment can't get past the daily limit", async () => {
  await Promise.all([1, 2, 3, 4, 5].map(() => handleEvent(reelEvent(), "OUR_ACCOUNT")));
  const verdictReplies = sent.filter((t) => t.includes("ReelCheck verdict"));
  const limitReplies = sent.filter((t) => t === MESSAGES.limit(2));
  assert.equal(verdictReplies.length, 2);
  assert.equal(limitReplies.length, 3);
});

test("failed checks don't use up the daily limit", async () => {
  const failing = reelEvent();
  failing.message!.attachments![0].payload!.url = "https://not-a-cdn.example/broken.mp4";
  await handleEvent(failing, "OUR_ACCOUNT");
  await handleEvent({ ...failing, message: { ...failing.message!, mid: "retry_1" } }, "OUR_ACCOUNT");
  assert.equal(sent.filter((t) => t === MESSAGES.failed).length, 2);
  await handleEvent(reelEvent(), "OUR_ACCOUNT");
  await handleEvent(reelEvent(), "OUR_ACCOUNT");
  assert.equal(sent.filter((t) => t.includes("ReelCheck verdict")).length, 2);
  assert.deepEqual(fake.tables.requests.map((r) => r.status), ["error", "error", "ok", "ok"]);
});

test("the same webhook delivered twice is answered once", async () => {
  const event = reelEvent();
  await handleEvent(event, "OUR_ACCOUNT");
  await handleEvent(event, "OUR_ACCOUNT");
  assert.equal(sent.filter((t) => t.includes("ReelCheck verdict")).length, 1);
});
