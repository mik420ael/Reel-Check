// Cache, deduplication and daily limits in Supabase.
// If SUPABASE_URL is not set, everything here quietly switches off so you can test without a database.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CheckResult } from "./types.js";

let client: SupabaseClient | null | undefined;

/** Tests only: swap in a fake database (or null to switch it off). */
export function setDbForTests(fake: unknown): void {
  client = fake as SupabaseClient | null;
}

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

/**
 * Records a new (not cached) check as "pending" before any paid work starts, and returns its row ID.
 * Returns null when Supabase is switched off.
 */
export async function startCheck(senderId: string, reelId: string): Promise<number | null> {
  const d = db();
  if (!d) return null;
  const { data, error } = await d
    .from("requests")
    .insert({ sender_id: senderId, reel_id: reelId, cached: false, status: "pending" })
    .select("id")
    .single();
  if (error) throw error;
  return (data as { id: number }).id;
}

/**
 * How many new checks this person started in the last 24 hours, up to and including row `upToId`.
 * Counting only rows up to our own means reels shared at the same moment can't all slip under the limit.
 * Failed and refused checks don't count.
 */
export async function checksUpTo(senderId: string, upToId: number): Promise<number> {
  const d = db();
  if (!d) return 0;
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error } = await d
    .from("requests")
    .select("id", { count: "exact", head: true })
    .eq("sender_id", senderId)
    .eq("cached", false)
    .in("status", ["pending", "ok"])
    .gte("created_at", since)
    .lte("id", upToId);
  if (error) throw error;
  return count ?? 0;
}

/** Sets the final status of a row from startCheck. Never throws: it's bookkeeping only. */
export async function finishCheck(id: number, status: string): Promise<void> {
  const d = db();
  if (!d) return;
  const { error } = await d.from("requests").update({ status }).eq("id", id);
  if (error) console.error("finishCheck failed", error);
}

export async function logRequest(senderId: string, reelId: string | null, cached: boolean, status: string): Promise<void> {
  const d = db();
  if (!d) return;
  const { error } = await d.from("requests").insert({ sender_id: senderId, reel_id: reelId, cached, status });
  if (error) console.error("logRequest failed", error);
}
