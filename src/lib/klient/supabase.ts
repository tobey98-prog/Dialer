"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let klient: SupabaseClient | undefined;

/** Supabase i nettleseren. Brukes bare til innlogging. Alle data hentes via dialerens API. */
export function supabase(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const nokkel = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !nokkel) throw new Error("Innlogging er ikke satt opp ennå.");
  klient ??= createClient(url, nokkel);
  return klient;
}
