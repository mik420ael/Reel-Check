// Tells Meta to send @reel.check.app's DMs to the ReelCheck app. Run once after the webhook is saved.
//
//   META_ACCESS_TOKEN=xxx node scripts/subscribe.mjs
//
// Prints the current subscription so you can confirm "messages" is listed.

const token = process.env.META_ACCESS_TOKEN;
const igId = process.env.IG_ACCOUNT_ID ?? "17841453441223399";
const host = process.env.META_GRAPH_HOST ?? "graph.facebook.com";
const version = process.env.META_API_VERSION ?? "v26.0";
if (!token) {
  console.error("Set META_ACCESS_TOKEN first.");
  process.exit(1);
}

const base = `https://${host}/${version}/${igId}/subscribed_apps`;
const headers = { Authorization: `Bearer ${token}` };

const post = await fetch(`${base}?subscribed_fields=messages`, { method: "POST", headers });
console.log("Subscribe:", post.status, await post.text());

const get = await fetch(base, { headers });
console.log("Current subscriptions:", get.status, await get.text());
