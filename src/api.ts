import { createClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
const db = url && anonKey ? createClient(url, anonKey) : null;

export async function rpc<T = any>(fn: string, args: object = {}): Promise<T> {
  if (!db) {
    throw new Error("Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env or .env.example, then restart Vite.");
  }
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}
export type Party = { id: number; name: string; leader: string; logo: string };
export type Info = { status: "ready" | "running" | "paused" | "stopped"; starts: string; ends: string; paused: string | null; now: string; parties: Party[] };
export type User = { token: string; role: "class" | "admin"; label: string };
