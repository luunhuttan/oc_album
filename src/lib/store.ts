import "server-only";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { albums as staticAlbums, type AlbumConfig } from "@/config/albums";
import { DEMO_ALBUMS, isDemoMode } from "./demo";

const REDIS_KEY = "ocp:albums";
const LOCAL_PATH = path.join(process.cwd(), "data", "albums.json");

export type StorageMode = "upstash" | "local" | "readonly";

function upstashConfig() {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL)?.replace(/\/$/, "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url, token } : null;
}

export function getStorageMode(): StorageMode {
  if (upstashConfig()) return "upstash";
  if (process.env.VERCEL) return "readonly";
  return "local";
}

function seedAlbums(): Record<string, AlbumConfig> {
  return isDemoMode() ? { ...staticAlbums, ...DEMO_ALBUMS } : { ...staticAlbums };
}

type StoreState = {
  cache: { exp: number; data: Record<string, AlbumConfig> } | null;
  inflight: Promise<Record<string, AlbumConfig>> | null;
};
const gStore = globalThis as typeof globalThis & { __ocpStore?: StoreState };
const state: StoreState = (gStore.__ocpStore ??= { cache: null, inflight: null });

export function invalidateStoreCache() {
  state.cache = null;
}

async function upstashCmd<T>(cmd: string[]): Promise<T | null> {
  const cfg = upstashConfig();
  if (!cfg) return null;
  const res = await fetch(cfg.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Upstash error (${res.status})`);
  const json = (await res.json()) as { result?: T | null };
  return json.result ?? null;
}

async function readStore(): Promise<Record<string, AlbumConfig>> {
  if (upstashConfig()) {
    const raw = await upstashCmd<string>(["GET", REDIS_KEY]);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, AlbumConfig>;
      if (parsed && typeof parsed === "object") return parsed;
    }
    return seedAlbums();
  }

  try {
    const raw = await readFile(LOCAL_PATH, "utf8");
    const parsed = JSON.parse(raw) as Record<string, AlbumConfig>;
    if (parsed && typeof parsed === "object") return parsed;
  } catch {
    // Chưa có file local → dùng danh sách mặc định
  }
  return seedAlbums();
}

export async function loadAlbums(): Promise<Record<string, AlbumConfig>> {
  if (state.cache && state.cache.exp > Date.now()) return state.cache.data;
  if (!state.inflight) {
    state.inflight = readStore()
      .then((data) => {
        state.cache = { exp: Date.now() + 10_000, data };
        return data;
      })
      .finally(() => {
        state.inflight = null;
      });
  }
  return state.inflight;
}

export async function saveAlbums(next: Record<string, AlbumConfig>): Promise<void> {
  if (upstashConfig()) {
    await upstashCmd(["SET", REDIS_KEY, JSON.stringify(next)]);
    state.cache = { exp: Date.now() + 10_000, data: next };
    return;
  }
  if (process.env.VERCEL) {
    throw new Error("Chưa cấu hình UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN để lưu trên Vercel.");
  }
  await mkdir(path.dirname(LOCAL_PATH), { recursive: true });
  await writeFile(LOCAL_PATH, JSON.stringify(next, null, 2), "utf8");
  state.cache = { exp: Date.now() + 10_000, data: next };
}
