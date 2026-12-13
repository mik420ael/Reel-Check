// Meta calls this URL.
//   GET  = one time check when you save the webhook in the Meta dashboard
//   POST = every new DM to @reel.check.app
// We answer Meta within milliseconds and do the slow work in the background with waitUntil.

import { waitUntil } from "@vercel/functions";
import { env } from "../lib/env.js";
import { verifySignature } from "../lib/meta.js";
import { handleEvent } from "../lib/pipeline.js";
import type { WebhookBody } from "../lib/types.js";

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  if (params.get("hub.mode") === "subscribe" && params.get("hub.verify_token") === env("META_VERIFY_TOKEN")) {
    return new Response(params.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(request: Request): Promise<Response> {
  const raw = Buffer.from(await request.arrayBuffer());

  if (!verifySignature(raw, request.headers.get("x-hub-signature-256"), env("META_APP_SECRET"))) {
    return new Response("Bad signature", { status: 401 });
  }

  let body: WebhookBody;
  try {
    body = JSON.parse(raw.toString("utf8"));
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  if (body.object === "instagram") {
    for (const entry of body.entry ?? []) {
      for (const event of entry.messaging ?? []) {
        waitUntil(
          handleEvent(event, entry.id).catch((err) => console.error("handleEvent crashed", err)),
        );
      }
    }
  }

  return new Response("EVENT_RECEIVED", { status: 200 });
}
