"use client";

import { createBrowserClient } from "@supabase/ssr";
import { getPublicSupabaseEnv, isSupabaseConfigured } from "./env";

let browserClient: ReturnType<typeof createBrowserClient> | null = null;

export function createSupabaseBrowserClient() {
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase URL atau Anon Key belum dikonfigurasi.");
  }
  if (!browserClient) {
    const { url, anonKey } = getPublicSupabaseEnv();
    browserClient = createBrowserClient(url, anonKey);
  }
  return browserClient;
}
