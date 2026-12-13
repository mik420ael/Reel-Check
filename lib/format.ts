// The models never write the reply. They return data; this file turns it into the DM.
// Change wording or layout here and every reply changes with it.

import type { CheckResult, Verdict } from "./types.js";

const LABEL: Record<Verdict, string> = {
  true: "✅ True",
  mostly_true: "✅ Mostly true",
  misleading: "⚠️ Misleading",
  mostly_false: "❌ Mostly false",
  false: "❌ False",
  unverifiable: "❓ Unverified",
};

const SCORE: Partial<Record<Verdict, number>> = {
  true: 1,
  mostly_true: 0.75,
  misleading: 0.4,
  mostly_false: 0.25,
  false: 0,
};

export function overallVerdict(verdicts: Verdict[]): string {
  const scores = verdicts.map((v) => SCORE[v]).filter((s): s is number => s !== undefined);
  if (verdicts.length === 0) return "NO CHECKABLE CLAIMS";
  if (scores.length === 0) return "UNVERIFIED";
  const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
  if (avg >= 0.85) return "TRUE";
  if (avg >= 0.6) return "MOSTLY TRUE";
  if (avg >= 0.4) return "MIXED";
  if (avg >= 0.15) return "MOSTLY FALSE";
  return "FALSE";
}

function domain(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function formatReply(result: CheckResult, maxClaims = 3): string {
  const verdicts = result.verdicts.slice(0, maxClaims);
  const lines: string[] = [`🔍 ReelCheck verdict: ${overallVerdict(verdicts.map((v) => v.verdict))}`];

  if (verdicts.length === 0) {
    lines.push(
      `This reel is about: ${result.summary}`,
      "I couldn't find any factual claims to check. It looks like opinion, entertainment or personal experience.",
    );
  } else {
    verdicts.forEach((v, i) => {
      lines.push(`${i + 1}. "${v.claim}"\n${LABEL[v.verdict]}. ${v.explanation}`);
    });
    const domains = [...new Set(verdicts.flatMap((v) => v.sources.map((s) => domain(s.url))).filter(Boolean))];
    if (domains.length) lines.push(`Sources: ${domains.slice(0, 4).join(", ")}`);
  }

  lines.push("Automated check, it can be wrong. Verify anything important.");
  return lines.join("\n\n");
}

export const MESSAGES = {
  checking: "🔍 Checking this reel… give me about 30 seconds.",
  help:
    "👋 I'm ReelCheck. Share any reel with me (tap the paper plane under the reel, then pick @reel.check.app) and I'll fact check its claims right here in the chat.",
  unsupported:
    "😕 I couldn't open that one. It might be from a private account or blocked for sharing. Try another reel.",
  failed: "😕 Something went wrong checking that reel. Please try again in a minute.",
  limit: (n: number) => `⏳ You've used your ${n} checks for today. Come back tomorrow and I'll be ready.`,
  noVideo: "I can only check reels and videos for now. Share a reel with me and I'll take a look.",
};
