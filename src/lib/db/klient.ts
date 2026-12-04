import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { krev } from "@/lib/env";

let klient: SupabaseClient | undefined;

/** Supabase-klient med full tilgang. Brukes bare på serveren. */
export function db(): SupabaseClient {
  klient ??= createClient(krev("NEXT_PUBLIC_SUPABASE_URL"), krev("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return klient;
}
