import "server-only";
import { google, drive_v3 } from "googleapis";
import { unstable_cache } from "next/cache";
import { createHash } from "crypto";
import { albums } from "@/config/albums";
import type { AlbumData, Group, MediaFile } from "./types";

const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "video/quicktime",
]);
const RAW_EXT = /\.(cr2|cr3|crw|arw|sr2|srf|dng|nef|nrw|raf|orf|rw2|pef|raw|3fr|erf|kdc|mrw|x3f|xmp)$/i;
const COVER_NAMES = ["cover.jpg", "00-cover.jpg"];
export const CACHE_SECONDS = 300;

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

// Dùng lại access token (hết hạn sau ~1 giờ) thay vì xin token mới mỗi request
let tokenCache: { token: string; exp: number } | null = null;
export async function getAccessToken(): Promise<string> {
  if (tokenCache && tokenCache.exp > Date.now() + 60_000) return tokenCache.token;
  const { token } = await authClient().getAccessToken();
  if (!token) throw new Error("Không lấy được access token");
  tokenCache = { token, exp: Date.now() + 50 * 60_000 };
  return token;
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
        "nextPageToken, files(id,name,mimeType,createdTime,imageMediaMetadata(time,width,height,rotation),videoMediaMetadata(width,height))",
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

async function scanAlbum(slug: string): Promise<AlbumData> {
  const cfg = albums[slug];
  if (!cfg) throw new Error("Album không tồn tại");

  const root = await listChildren(cfg.rootFolderId);
  const rootMedia = root.filter(isMedia);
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
      const direct = kids.filter(isMedia).map((f) => toMedia(f, key, ""));
      const subFolders = kids
        .filter(isFolder)
        .sort((a, b) => a.name!.localeCompare(b.name!, "vi", { numeric: true }));

      // cấp 2 (cấp sâu hơn được gộp vào cấp 2)
      async function collect(id: string): Promise<DFile[]> {
        const items = await listChildren(id);
        const nested = await Promise.all(items.filter(isFolder).map((d) => collect(d.id!)));
        return [...items.filter(isMedia), ...nested.flat()];
      }
      const subs: Group["subs"] = [];
      const subFiles: MediaFile[] = [];
      for (const sf of subFolders) {
        const items = (await collect(sf.id!)).map((f) => toMedia(f, key, sf.id!));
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
  return { cover: coverId, files, groups: finalGroups, total: files.length };
}

export function getAlbum(slug: string): Promise<AlbumData> {
  return unstable_cache(() => scanAlbum(slug), ["album", slug], {
    revalidate: CACHE_SECONDS,
    tags: [`album-${slug}`],
  })();
}

// ---------- Mật khẩu & phân quyền ----------
export const cookieName = (slug: string) => `ocp_${slug}`;
export function albumToken(slug: string) {
  const pw = albums[slug]?.password || "";
  return createHash("sha256")
    .update(`${slug}:${pw}:${process.env.REFRESH_SECRET || ""}`)
    .digest("hex");
}
export function hasAccess(slug: string, cookieValue?: string) {
  const a = albums[slug];
  if (!a) return false;
  return !a.password || cookieValue === albumToken(slug);
}

/** Tìm file thuộc album nào (chỉ phục vụ file nằm trong album đã cấu hình). */
// Chỉ mục id -> tên file, giữ trong bộ nhớ 60s để không phải đọc lại cả cây thư mục mỗi request
const indexCache = new Map<string, { exp: number; names: Map<string, string>; cover: string | null }>();
async function getIndex(slug: string) {
  const c = indexCache.get(slug);
  if (c && c.exp > Date.now()) return c;
  const data = await getAlbum(slug);
  const entry = {
    exp: Date.now() + 60_000,
    names: new Map(data.files.map((f) => [f.id, f.name])),
    cover: data.cover,
  };
  indexCache.set(slug, entry);
  return entry;
}

export async function findFile(
  fileId: string,
  getCookie: (name: string) => string | undefined
): Promise<{ slug: string; name: string } | null> {
  for (const slug of Object.keys(albums)) {
    const idx = await getIndex(slug);
    const name = idx.names.get(fileId);
    if (!name && idx.cover !== fileId) continue;
    if (!name) return { slug, name: "cover.jpg" };
    if (!hasAccess(slug, getCookie(cookieName(slug)))) return null;
    return { slug, name };
  }
  return null;
}

const linkCache = new Map<string, { link: string; exp: number }>();

async function getThumbLink(fileId: string, token: string, force = false): Promise<string | null> {
  const c = linkCache.get(fileId);
  if (!force && c && c.exp > Date.now()) return c.link;
  const meta = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}?fields=thumbnailLink&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!meta.ok) return null;
  const { thumbnailLink } = (await meta.json()) as { thumbnailLink?: string };
  if (!thumbnailLink) return null;
  linkCache.set(fileId, { link: thumbnailLink, exp: Date.now() + 20 * 60_000 });
  return thumbnailLink;
}

export async function fetchThumbnail(fileId: string, width: number): Promise<Response | null> {
  const token = await getAccessToken();
  for (const force of [false, true]) {
    const link = await getThumbLink(fileId, token, force);
    if (!link) return null;
    const url = link.replace(/=s\d+(-[a-z0-9-]+)?$/i, `=w${width}`);
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) return res;
  }
  return null;
}
