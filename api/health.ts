// Open https://<your-project>.vercel.app/api/health to see which settings are filled in (never shows values).

const KEYS = [
  "META_APP_SECRET",
  "META_VERIFY_TOKEN",
  "META_ACCESS_TOKEN",
  "IG_ACCOUNT_ID",
  "GEMINI_API_KEY",
  "XAI_API_KEY",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
];

export function GET(): Response {
  const settings = Object.fromEntries(KEYS.map((k) => [k, Boolean(process.env[k])]));
  return Response.json({ ok: true, dryRun: process.env.DRY_RUN === "1", settings });
}
