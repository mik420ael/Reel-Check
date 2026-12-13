# ReelCheck bot

Someone shares a reel with @reel.check.app → the bot replies in the same chat with a fact check.

```
Instagram DM ──► Meta webhook ──► api/webhook.ts (answers Meta instantly)
                                      │ background
                                      ▼
                     cache? ── yes ──► reply instantly (free)
                        │ no
                        ▼
              daily limit ► "Checking…" ► download reel
                        ▼
              Gemini: watch video → claims (JSON)
                        ▼
              Grok + web search: verdict per claim (JSON)
                        ▼
              lib/format.ts: fixed template ► reply ► save to cache
```

## Files

| File | What it does |
|---|---|
| `api/webhook.ts` | The URL Meta calls. Verifies the request really came from Meta, then hands each DM to the pipeline |
| `api/health.ts` | Shows which settings are filled in (never the values) |
| `lib/pipeline.ts` | The job for one DM: dedupe, cache, limits, download, Gemini, Grok, reply |
| `lib/gemini.ts` | Stage 1 prompt and schema: transcript, on screen text, claims |
| `lib/grok.ts` | Stage 2 prompt and schema: verdict, explanation, sources |
| `lib/format.ts` | **The reply template and every bot message.** Edit wording here |
| `lib/meta.ts` | Signature check, sending DMs (split under Instagram's 1,000 byte limit), video download |
| `lib/db.ts` | Supabase cache, dedupe and limits (switches off if Supabase isn't set) |
| `supabase/schema.sql` | Run once in Supabase |
| `scripts/test-webhook.mjs` | Sends a fake signed reel webhook to test without Instagram |
| `scripts/subscribe.mjs` | Connects @reel.check.app's DMs to the app (run once) |

## Deploy

### 1. Supabase (5 min)
1. supabase.com → New project (name: reelcheck, region: London)
2. SQL Editor → New query → paste `supabase/schema.sql` → Run
3. Project Settings → API: copy the **Project URL** and the **service_role** key

### 2. Vercel (10 min)
```bash
cd reelcheck-bot
npm install
npx vercel          # log in with checkreel.app@gmail.com, accept the defaults
```
Then in the Vercel dashboard → your project → Settings → Environment Variables, add everything from `.env.example`.
For `META_VERIFY_TOKEN`, make up a long random string (e.g. run `openssl rand -hex 24`).
Set `DRY_RUN=1` for the first test.

```bash
npx vercel --prod
```
Open `https://<project>.vercel.app/api/health` and check every setting says `true`.

### 3. Test without Instagram
```bash
META_APP_SECRET=<your app secret> node scripts/test-webhook.mjs https://<project>.vercel.app/api/webhook <public mp4 link>
```
Vercel → Logs should show `[DRY_RUN]` with the full fact check. Then set `DRY_RUN=0` and redeploy.

### 4. Connect Meta
1. developers.facebook.com → ReelCheck → Use cases → Instagram API → **Configure webhooks**
2. Callback URL: `https://<project>.vercel.app/api/webhook`
3. Verify token: the same `META_VERIFY_TOKEN`
4. Verify and save, then subscribe to the **messages** field
5. Run once: `META_ACCESS_TOKEN=<token> node scripts/subscribe.mjs`

### 5. Live test
Share a reel to @reel.check.app from your personal account. Add your own Instagram scoped ID (shown in the logs as `sender`) to `UNLIMITED_IGSIDS` so testing doesn't hit the daily limit.

## Tuning
* **Wording and layout:** `lib/format.ts`
* **How claims are picked:** the prompt in `lib/gemini.ts`
* **How strict verdicts are:** the prompt in `lib/grok.ts`
* **Models:** `GEMINI_MODEL`, `GROK_MODEL` environment variables
* **Claims per reply:** `MAX_CLAIMS` in `lib/pipeline.ts` (3 keeps replies short)

## Run the tests
```bash
npm test && npm run typecheck
```
