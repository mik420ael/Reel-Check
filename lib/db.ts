// Cache, deduplication and daily limits in Supabase.
// If SUPABASE_URL is not set, everything here quietly switches off so you can test without a database.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CheckResult } from "./types.js";

let client: SupabaseClient | null | undefined;

function db(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  client = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
  return client;
}

/** Returns true the first time we see a message ID. Meta can deliver the same webhook more than once. */
export async function markProcessed(mid: string): Promise<boolean> {
  const d = db();
  if (!d) return true;
  const { error } = await d.from("processed_messages").insert({ mid });
  if (!error) return true;
  if (error.code === "23505") return false; // duplicate key: already handled
  throw error;
}

export async function getCached(reelId: string): Promise<CheckResult | null> {
  const d = db();
  if (!d) return null;
  const { data, error } = await d.from("reel_checks").select("result").eq("reel_id", reelId).maybeSingle();
  if (error) throw error;
  return (data?.result as CheckResult) ?? null;
}

export async function saveCached(reelId: string, result: CheckResult): Promise<void> {
  const d = db();
  if (!d) return;
  const { error } = await d.from("reel_checks").upsert({ reel_id: reelId, result });
  if (error) throw error;
}

export async function checksInLastDay(senderId: string): Promise<number> {
  const d = db();
  if (!d) return 0;
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error } = await d
    .from("requests")
    .select("id", { count: "exact", head: true })
    .eq("sender_id", senderId)
    .eq("cached", false)
    .gte("created_at", since);
  if (error) throw error;
  return count ?? 0;
}

export async function logRequest(senderId: string, reelId: string | null, cached: boolean, status: string): Promise<void> {
  const d = db();
  if (!d) return;
  const { error } = await d.from("requests").insert({ sender_id: senderId, reel_id: reelId, cached, status });
  if (error) console.error("logRequest failed", error);
}
