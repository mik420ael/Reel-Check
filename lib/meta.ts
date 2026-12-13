import crypto from "node:crypto";
import { env, isDryRun } from "./env.js";

/** Checks Meta's X-Hub-Signature-256 header against the raw request body. */
export function verifySignature(rawBody: Buffer, header: string | null, appSecret: string): boolean {
  if (!header || !header.startsWith("sha256=")) return false;
  const expected = crypto.createHmac("sha256", appSecret).update(rawBody).digest();
  const given = Buffer.from(header.slice("sha256=".length), "hex");
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

/** Instagram caps a text message at 1,000 bytes, so we split on paragraph breaks and keep a margin. */
export function splitForInstagram(text: string, maxBytes = 900): string[] {
  const bytes = (s: string) => Buffer.byteLength(s, "utf8");
  const chunks: string[] = [];
  let current = "";

  const pushHardSplit = (para: string) => {
    let piece = "";
    for (const ch of para) {
      if (bytes(piece + ch) > maxBytes) {
        chunks.push(piece);
        piece = "";
      }
      piece += ch;
    }
    if (piece) current = piece;
  };

  for (const para of text.split("\n\n")) {
    const candidate = current ? `${current}\n\n${para}` : para;
    if (bytes(candidate) <= maxBytes) {
      current = candidate;
      continue;
    }
    if (current) chunks.push(current);
    current = "";
    if (bytes(para) <= maxBytes) current = para;
    else pushHardSplit(para);
  }
  if (current) chunks.push(current);
  return chunks;
}

/** Sends a text DM to the person, split into as many bubbles as needed. */
export async function sendText(recipientId: string, text: string): Promise<void> {
  for (const chunk of splitForInstagram(text)) {
    if (isDryRun()) {
      console.log(`[DRY_RUN] to ${recipientId}:\n${chunk}\n`);
      continue;
    }
    const host = env("META_GRAPH_HOST", "graph.facebook.com");
    const version = env("META_API_VERSION", "v26.0");
    const url = `https://${host}/${version}/${env("IG_ACCOUNT_ID")}/messages`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env("META_ACCESS_TOKEN")}`,
      },
      body: JSON.stringify({ recipient: { id: recipientId }, message: { text: chunk } }),
    });
    if (!res.ok) {
      throw new Error(`Meta send failed (${res.status}): ${await res.text()}`);
    }
  }
}

/** Downloads the reel from Meta's CDN link. Links expire, so call this straight away. */
export async function downloadVideo(url: string, maxBytes = 50 * 1024 * 1024): Promise<{ data: Buffer; mimeType: string }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Video download failed (${res.status})`);
  const mimeType = (res.headers.get("content-type") ?? "video/mp4").split(";")[0].trim();
  if (!mimeType.startsWith("video/")) throw new Error(`Link did not return a video (got ${mimeType})`);
  const data = Buffer.from(await res.arrayBuffer());
  if (data.byteLength > maxBytes) throw new Error(`Video too large (${data.byteLength} bytes)`);
  return { data, mimeType };
}
