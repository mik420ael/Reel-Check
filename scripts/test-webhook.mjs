// Sends a fake, correctly signed "someone shared a reel" webhook to your deployment.
// Use it with DRY_RUN=1 on Vercel to test the whole pipeline without Instagram.
//
//   META_APP_SECRET=xxx node scripts/test-webhook.mjs https://your-project.vercel.app/api/webhook https://link-to-any.mp4
//
// Then open Vercel → your project → Logs to see the reply the bot would have sent.

import crypto from "node:crypto";

const [webhookUrl, videoUrl] = process.argv.slice(2);
const secret = process.env.META_APP_SECRET;
if (!webhookUrl || !videoUrl || !secret) {
  console.error("Usage: META_APP_SECRET=xxx node scripts/test-webhook.mjs <webhook url> <public mp4 url>");
  process.exit(1);
}

const now = Date.now();
const body = JSON.stringify({
  object: "instagram",
  entry: [
    {
      id: "17841453441223399",
      time: now,
      messaging: [
        {
          sender: { id: "TEST_SENDER_123" },
          recipient: { id: "17841453441223399" },
          timestamp: now,
          message: {
            mid: `test_${now}`,
            attachments: [
              {
                type: "ig_reel",
                payload: { url: videoUrl, reel_video_id: `test_reel_${now}`, title: "Test caption" },
              },
            ],
          },
        },
      ],
    },
  ],
});

const signature = "sha256=" + crypto.createHmac("sha256", secret).update(body).digest("hex");
const res = await fetch(webhookUrl, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-Hub-Signature-256": signature },
  body,
});
console.log(res.status, await res.text());
