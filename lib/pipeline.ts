import { checksUpTo, finishCheck, getCached, logRequest, markProcessed, saveCached, startCheck } from "./db.js";
import { envInt } from "./env.js";
import { formatReply, MESSAGES } from "./format.js";
import { extractClaims } from "./gemini.js";
import { verifyClaims } from "./grok.js";
import { downloadVideo, sendText } from "./meta.js";
import type { Attachment, CheckResult, MessagingEvent } from "./types.js";

const VIDEO_TYPES = new Set(["ig_reel", "reel", "video"]);
const MAX_CLAIMS = 3;

function isUnlimited(senderId: string): boolean {
  return (process.env.UNLIMITED_IGSIDS ?? "")
    .split(",")
    .map((s) => s.trim())
    .includes(senderId);
}

/** The whole job for one incoming DM. Runs in the background after we've answered Meta. */
export async function handleEvent(event: MessagingEvent, ourAccountId: string): Promise<void> {
  const msg = event.message;
  const senderId = event.sender?.id;
  if (!msg || !senderId) return; // reactions, read receipts etc.
  if (msg.is_echo || senderId === ourAccountId || msg.is_deleted) return; // our own replies

  if (!(await markProcessed(msg.mid))) return; // duplicate delivery

  if (msg.is_unsupported) {
    await sendText(senderId, MESSAGES.unsupported);
    await logRequest(senderId, null, false, "unsupported");
    return;
  }

  const video = msg.attachments?.find((a) => VIDEO_TYPES.has(a.type) && a.payload?.url);
  if (!video) {
    await sendText(senderId, msg.attachments?.length ? MESSAGES.noVideo : MESSAGES.help);
    return;
  }

  await checkReel(senderId, video, msg.mid);
}

async function checkReel(senderId: string, video: Attachment, mid: string): Promise<void> {
  const reelId = video.payload?.reel_video_id ?? `msg:${mid}`;
  let requestId: number | null = null;

  try {
    // 1. Already checked this reel for someone else? Answer instantly, free.
    const cached = await getCached(reelId);
    if (cached) {
      await sendText(senderId, formatReply(cached, MAX_CLAIMS));
      await logRequest(senderId, reelId, true, "ok");
      return;
    }

    // 2. Daily limit for new checks. The row is written first, so parallel shares can't all get through.
    requestId = await startCheck(senderId, reelId);
    const limit = envInt("DAILY_LIMIT", 10);
    if (requestId !== null && !isUnlimited(senderId) && (await checksUpTo(senderId, requestId)) > limit) {
      await finishCheck(requestId, "limited");
      requestId = null;
      await sendText(senderId, MESSAGES.limit(limit));
      return;
    }

    await sendText(senderId, MESSAGES.checking);

    // 3. Download straight away: the CDN link expires.
    const { data, mimeType } = await downloadVideo(video.payload!.url!);

    // 4. Gemini watches the reel and pulls out the claims.
    const extraction = await extractClaims(data, mimeType, video.payload?.title);
    const claims = extraction.claims.slice(0, MAX_CLAIMS).map((c) => c.claim);

    // 5. Grok checks each claim against the web.
    const verdicts = claims.length ? await verifyClaims(claims, extraction) : [];

    // 6. Our code formats the reply, so it always looks the same.
    const result: CheckResult = { summary: extraction.summary, verdicts };
    await sendText(senderId, formatReply(result, MAX_CLAIMS));

    // The person has their answer now. Nothing after this may send them an error message.
    if (requestId !== null) await finishCheck(requestId, "ok");
    else await logRequest(senderId, reelId, false, "ok");
    requestId = null;
    if (video.payload?.reel_video_id) {
      await saveCached(reelId, result).catch((err) => console.error("saveCached failed", { reelId, err }));
    }
  } catch (err) {
    console.error("checkReel failed", { reelId, err });
    if (requestId !== null) await finishCheck(requestId, "error");
    else await logRequest(senderId, reelId, false, "error");
    await sendText(senderId, MESSAGES.failed).catch(() => {});
  }
}
