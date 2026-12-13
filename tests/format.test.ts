import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { formatReply, overallVerdict } from "../lib/format.js";
import { splitForInstagram, verifySignature } from "../lib/meta.js";

test("overall verdict", () => {
  assert.equal(overallVerdict([]), "NO CHECKABLE CLAIMS");
  assert.equal(overallVerdict(["unverifiable"]), "UNVERIFIED");
  assert.equal(overallVerdict(["true", "true"]), "TRUE");
  assert.equal(overallVerdict(["false", "mostly_false"]), "FALSE");
  assert.equal(overallVerdict(["true", "false"]), "MIXED");
  assert.equal(overallVerdict(["mostly_false", "misleading"]), "MOSTLY FALSE");
});

test("reply fits Instagram limits and keeps the template", () => {
  const reply = formatReply({
    summary: "Cold showers and metabolism",
    verdicts: [
      {
        claim: "Cold showers burn 500 calories",
        verdict: "false",
        explanation: "Studies show cold exposure burns far fewer calories than this.",
        sources: [{ title: "NHS", url: "https://www.nhs.uk/x" }],
      },
      {
        claim: "Cold showers can improve alertness",
        verdict: "mostly_true",
        explanation: "Small studies report short term alertness gains.",
        sources: [{ title: "Healthline", url: "https://healthline.com/y" }],
      },
    ],
  });
  assert.match(reply, /^🔍 ReelCheck verdict: MOSTLY FALSE/);
  assert.match(reply, /Sources: nhs\.uk, healthline\.com/);
  for (const chunk of splitForInstagram(reply)) assert.ok(Buffer.byteLength(chunk) <= 1000);
});

test("long text is split under 1000 bytes", () => {
  const long = Array.from({ length: 20 }, (_, i) => `Paragraph ${i} ` + "x".repeat(150)).join("\n\n");
  const chunks = splitForInstagram(long);
  assert.ok(chunks.length > 1);
  for (const c of chunks) assert.ok(Buffer.byteLength(c) <= 900);
  const huge = "y".repeat(3000);
  for (const c of splitForInstagram(huge)) assert.ok(Buffer.byteLength(c) <= 900);
  assert.equal(splitForInstagram(huge).join(""), huge);
});

test("signature check", () => {
  const body = Buffer.from('{"object":"instagram"}');
  const sig = "sha256=" + crypto.createHmac("sha256", "secret").update(body).digest("hex");
  assert.equal(verifySignature(body, sig, "secret"), true);
  assert.equal(verifySignature(body, sig, "wrong"), false);
  assert.equal(verifySignature(body, null, "secret"), false);
});
