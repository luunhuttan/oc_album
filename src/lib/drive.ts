import "server-only";
import { google, drive_v3 } from "googleapis";
import { unstable_cache } from "next/cache";
import { createHash } from "crypto";
import type { AlbumConfig } from "@/config/albums";
import { ADMIN_COOKIE, isAdminCookie, safeEqual } from "./admin";
import { buildDemoAlbum, isDemoMode } from "./demo";
import { invalidateStoreCache, loadAlbums } from "./store";
import { packThumb, unpackThumb, type AlbumData, type Group, type MediaFile } from "./types";

export { safeEqual };

export function getAllAlbums(): Promise<Record<string, AlbumConfig>> {
  return loadAlbums();
}

export async function getAlbumConfig(slug: string): Promise<AlbumConfig | undefined> {
  return (await loadAlbums())[slug];
}

const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "video/quicktime",
]);
const RAW_EXT = /\.(cr2|cr3|crw|arw|sr2|srf|dng|nef|nrw|raf|orf|rw2|pef|raw|3fr|erf|kdc|mrw|x3f|xmp)$/i;
const COVER_NAMES = ["cover.jpg", "00-cover.jpg"];
const FILE_ID_RE = /^[a-zA-Z0-9_-]{3,128}$/;
export const CACHE_SECONDS = 3600;

function privateKey() {
  return (process.env.GOOGLE_PRIVATE_KEY || "").replace(/\\n/g, "\n");
}

function authClient() {
  return new google.auth.JWT({
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: privateKey(),
    scopes: ["https://www.googleapis.com/auth/drive.readonly"],
  });
}

let driveClient: drive_v3.Drive | null = null;
export function getDrive() {
  if (!driveClient) driveClient = google.drive({ version: "v3", auth: authClient() });
  return driveClient;
}

// Dùng lại access token (~50 phút) + gộp request song song lúc cold start
let tokenCache: { token: string; exp: number } | null = null;
let tokenInflight: Promise<string> | null = null;
export async function getAccessToken(): Promise<string> {
  if (tokenCache && tokenCache.exp > Date.now() + 60_000) return tokenCache.token;
  if (!tokenInflight) {
    tokenInflight = authClient()
      .getAccessToken()
      .then(({ token }) => {
        if (!token) throw new Error("Không lấy được access token");
        tokenCache = { token, exp: Date.now() + 50 * 60_000 };
        return token;
      })
      .finally(() => {
        tokenInflight = null;
      });
  }
  return tokenInflight;
}

type DFile = drive_v3.Schema$File;

async function listChildren(folderId: string): Promise<DFile[]> {
  const drive = getDrive();
  const out: DFile[] = [];
  let pageToken: string | undefined;
  do {
    const res = await drive.files.list({
      q: `'${folderId}' in parents and trashed = false`,
      fields:
        "nextPageToken, files(id,name,mimeType,createdTime,thumbnailLink,imageMediaMetadata(time,width,height,rotation),videoMediaMetadata(width,height))",
      pageSize: 1000,
      pageToken,
      orderBy: "name",
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });
    out.push(...(res.data.files || []));
    pageToken = res.data.nextPageToken || undefined;
  } while (pageToken);
  return out;
}

const isFolder = (f: DFile) => f.mimeType === "application/vnd.google-apps.folder";
const isMedia = (f: DFile) =>
  !!f.name &&
  !f.name.startsWith(".") &&
  !RAW_EXT.test(f.name) &&
  ALLOWED_MIME.has(f.mimeType || "");

/** "01_May 1" -> "May 1" */
export function stripPrefix(name: string) {
  const s = name.replace(/^\s*\d+\s*[_\-.]+\s*/, "").trim();
  return s || name;
}

const pad = (n: number) => String(n).padStart(2, "0");

function takenAt(f: DFile): string {
  const exif = f.imageMediaMetadata?.time; // "2026:12:06 07:15:32" (giờ máy ảnh, không múi giờ)
  if (exif && /^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/.test(exif)) {
    return exif.replace(/^(\d{4}):(\d{2}):(\d{2}) /, "$1-$2-$3T");
  }
  const c = new Date(f.createdTime || 0);
  const l = new Date(c.getTime() + 7 * 3600 * 1000); // UTC+7
  return `${l.getUTCFullYear()}-${pad(l.getUTCMonth() + 1)}-${pad(l.getUTCDate())}T${pad(
    l.getUTCHours()
  )}:${pad(l.getUTCMinutes())}:${pad(l.getUTCSeconds())}`;
}

function toMedia(f: DFile, g: string, s: string): MediaFile {
  const isVideo = (f.mimeType || "").startsWith("video/");
  const m = isVideo ? f.videoMediaMetadata : f.imageMediaMetadata;
  let w = m?.width || 3;
  let h = m?.height || 2;
  const rot = (f.imageMediaMetadata as { rotation?: number } | undefined)?.rotation;
  if (!isVideo && (rot === 1 || rot === 3)) [w, h] = [h, w];
  return { id: f.id!, name: f.name!, type: isVideo ? "video" : "image", t: takenAt(f), w, h, g, s };
}

type ScannedAlbum = AlbumData & { thumbs: Record<string, string> };

async function scanAlbum(slug: string): Promise<ScannedAlbum> {
  const cfg = await getAlbumConfig(slug);
  if (!cfg) throw new Error("Album không tồn tại");
  if (isDemoMode() || (process.env.NODE_ENV !== "production" && cfg.rootFolderId.startsWith("demo-"))) {
    return { ...buildDemoAlbum(slug), thumbs: {} };
  }

  const thumbs: Record<string, string> = {};
  const rememberThumb = (f: DFile) => {
    const packed = packThumb(f.thumbnailLink);
    if (f.id && packed) thumbs[f.id] = packed;
  };

  const root = await listChildren(cfg.rootFolderId);
  const rootMedia = root.filter(isMedia);
  rootMedia.forEach(rememberThumb);
  const cover =
    COVER_NAMES.map((n) => rootMedia.find((f) => f.name!.toLowerCase() === n)).find(Boolean) ||
    rootMedia.find((f) => (f.mimeType || "").startsWith("image/"));

  const files: MediaFile[] = [];
  for (const f of rootMedia) {
    if (f.id === cover?.id && COVER_NAMES.includes(f.name!.toLowerCase())) continue;
    files.push(toMedia(f, "", ""));
  }

  const level1 = root.filter(isFolder).sort((a, b) => a.name!.localeCompare(b.name!, "vi", { numeric: true }));
  const groups: Group[] = [];

  await Promise.all(
    level1.map(async (folder, idx) => {
      const key = folder.id!;
      const kids = await listChildren(key);
      const directRaw = kids.filter(isMedia);
      directRaw.forEach(rememberThumb);
      const direct = directRaw.map((f) => toMedia(f, key, ""));
      const subFolders = kids
        .filter(isFolder)
        .sort((a, b) => a.name!.localeCompare(b.name!, "vi", { numeric: true }));

      // cấp 2 (cấp sâu hơn được gộp vào cấp 2)
      async function collect(id: string): Promise<DFile[]> {
        const items = await listChildren(id);
        const nested = await Promise.all(items.filter(isFolder).map((d) => collect(d.id!)));
        return [...items.filter(isMedia), ...nested.flat()];
      }
      const subResults = await Promise.all(
        subFolders.map(async (sf) => {
          const raw = await collect(sf.id!);
          raw.forEach(rememberThumb);
          return { sf, items: raw.map((f) => toMedia(f, key, sf.id!)) };
        })
      );
      const subs: Group["subs"] = [];
      const subFiles: MediaFile[] = [];
      for (const { sf, items } of subResults) {
        if (items.length) {
          subs.push({ key: sf.id!, name: stripPrefix(sf.name!), count: items.length });
          subFiles.push(...items);
        }
      }
      const all = [...direct, ...subFiles];
      if (!all.length) return;
      files.push(...all);
      groups[idx] = { key, name: stripPrefix(folder.name!), count: all.length, subs };
    })
  );

  const rootCount = files.filter((f) => f.g === "").length;
  const finalGroups = groups.filter(Boolean);
  if (rootCount) finalGroups.push({ key: "", name: "Khác", count: rootCount, subs: [] });

  files.sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : a.name.localeCompare(b.name, undefined, { numeric: true })));

  const coverId = cover?.id || files.find((f) => f.type === "image")?.id || null;
  return { cover: coverId, files, groups: finalGroups, total: files.length, thumbs };
}

function getAlbumInternal(slug: string): Promise<ScannedAlbum> {
  if (isDemoMode()) return scanAlbum(slug);
  return unstable_cache(() => scanAlbum(slug), ["album-v2", slug], {
    revalidate: CACHE_SECONDS,
    tags: [`album-${slug}`],
  })();
}

function resolveCover(data: ScannedAlbum, customCoverId?: string): string | null {
  if (customCoverId && (data.cover === customCoverId || data.files.some((f) => f.id === customCoverId))) {
    return customCoverId;
  }
  return data.cover;
}

export async function getAlbum(slug: string): Promise<AlbumData> {
  const [raw, cfg] = await Promise.all([getAlbumInternal(slug), getAlbumConfig(slug)]);
  const cover = resolveCover(raw, cfg?.coverId);
  const direct = !cfg?.password;
  const files = direct
    ? raw.files.map((f) => {
        const u = raw.thumbs[f.id];
        return u ? { ...f, u } : f;
      })
    : raw.files;
  return {
    cover,
    coverThumb: direct && cover ? raw.thumbs[cover] || null : null,
    files,
    groups: raw.groups,
    total: raw.total,
  };
}

export async function getCoverInfo(slug: string): Promise<{ cover: string | null; thumb?: string }> {
  const [data, cfg] = await Promise.all([getAlbumInternal(slug), getAlbumConfig(slug)]);
  const cover = resolveCover(data, cfg?.coverId);
  return { cover, thumb: cover ? data.thumbs[cover] : undefined };
}

// ---------- Mật khẩu & phân quyền ----------
export const cookieName = (slug: string) => `ocp_${slug}`;
export function albumToken(slug: string, password = "") {
  return createHash("sha256")
    .update(`${slug}:${password}:${process.env.REFRESH_SECRET || ""}`)
    .digest("hex");
}
export async function hasAccess(slug: string, cookieValue?: string) {
  const a = await getAlbumConfig(slug);
  if (!a) return false;
  return !a.password || (!!cookieValue && safeEqual(cookieValue, albumToken(slug, a.password)));
}

/** Tìm file thuộc album nào (chỉ phục vụ file nằm trong album đã cấu hình). */
type IndexEntry = { exp: number; names: Map<string, string>; cover: string | null; thumbs: Record<string, string> };
type DriveCaches = {
  indexCache: Map<string, IndexEntry>;
  indexInflight: Map<string, Promise<IndexEntry>>;
  linkCache: Map<string, { link: string; exp: number }>;
  linkInflight: Map<string, Promise<string | null>>;
};
const gDrive = globalThis as typeof globalThis & { __ocpDrive?: DriveCaches };
const { indexCache, indexInflight, linkCache, linkInflight } = (gDrive.__ocpDrive ??= {
  indexCache: new Map(),
  indexInflight: new Map(),
  linkCache: new Map(),
  linkInflight: new Map(),
});

async function getIndex(slug: string): Promise<IndexEntry> {
  const c = indexCache.get(slug);
  if (c && c.exp > Date.now()) return c;
  const pending = indexInflight.get(slug);
  if (pending) return pending;
  const p = getAlbumInternal(slug)
    .then((data) => {
      const entry: IndexEntry = {
        exp: Date.now() + 60_000,
        names: new Map(data.files.map((f) => [f.id, f.name])),
        cover: data.cover,
        thumbs: data.thumbs,
      };
      indexCache.set(slug, entry);
      return entry;
    })
    .finally(() => {
      indexInflight.delete(slug);
    });
  indexInflight.set(slug, p);
  return p;
}

export function clearAlbumCache(slugs?: string[]) {
  invalidateStoreCache();
  if (!slugs) {
    indexCache.clear();
    linkCache.clear();
    return;
  }
  for (const s of slugs) indexCache.delete(s);
}

export async function findFile(
  fileId: string,
  getCookie: (name: string) => string | undefined,
  hintSlug?: string | null
): Promise<{ slug: string; name: string; isPrivate: boolean; thumb?: string } | null> {
  if (!FILE_ID_RE.test(fileId)) return null;
  const catalog = await getAllAlbums();
  const candidates = hintSlug ? (catalog[hintSlug] ? [hintSlug] : []) : Object.keys(catalog);
  for (const slug of candidates) {
    const idx = await getIndex(slug);
    const name = idx.names.get(fileId);
    const isCover = idx.cover === fileId;
    if (!name && !isCover) continue;
    const cfg = catalog[slug];
    if (cfg.password) {
      const cv = getCookie(cookieName(slug));
      const okClient = Boolean(cv && safeEqual(cv, albumToken(slug, cfg.password)));
      const okAdmin = isAdminCookie(getCookie(ADMIN_COOKIE));
      if (!okClient && !okAdmin) return null;
    }
    return {
      slug,
      name: name || "cover.jpg",
      isPrivate: Boolean(cfg.password),
      thumb: idx.thumbs[fileId],
    };
  }
  return null;
}

async function getThumbLink(fileId: string, token: string, force = false, preloaded?: string): Promise<string | null> {
  if (!force) {
    const c = linkCache.get(fileId);
    if (c && c.exp > Date.now()) return c.link;
    const expanded = unpackThumb(preloaded);
    if (expanded) return expanded;
  }
  const pending = linkInflight.get(fileId);
  if (pending) return pending;
  const p = fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}?fields=thumbnailLink&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }
  )
    .then(async (meta) => {
      if (!meta.ok) return null;
      const { thumbnailLink } = (await meta.json()) as { thumbnailLink?: string };
      if (!thumbnailLink) return null;
      linkCache.set(fileId, { link: thumbnailLink, exp: Date.now() + 20 * 60_000 });
      return thumbnailLink;
    })
    .finally(() => {
      linkInflight.delete(fileId);
    });
  linkInflight.set(fileId, p);
  return p;
}

export async function fetchThumbnail(
  fileId: string,
  width: number,
  preloaded?: string,
  webp = false
): Promise<Response | null> {
  const token = await getAccessToken();
  const suffix = webp ? `=w${width}-rw` : `=w${width}`;
  for (const force of [false, true]) {
    const link = await getThumbLink(fileId, token, force, preloaded);
    if (!link) return null;
    const url = /=s\d+(-[a-z0-9-]+)?$/i.test(link)
      ? link.replace(/=s\d+(-[a-z0-9-]+)?$/i, suffix)
      : `${link}${suffix}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (res.ok) return res;
  }
  return null;
}
