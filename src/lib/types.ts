// Kiểu dữ liệu dùng chung (an toàn cho client)
export type MediaFile = {
  id: string;
  name: string;
  type: "image" | "video";
  t: string; // giờ chụp dạng "YYYY-MM-DDTHH:mm:ss" (giờ địa phương)
  w: number;
  h: number;
  g: string; // key nhóm cấp 1 ("" = thư mục gốc)
  s: string; // key nhóm cấp 2 ("" = không có)
  u?: string; // suffix nén của lh3.googleusercontent.com (chỉ có ở album công khai)
};

export type Group = {
  key: string;
  name: string;
  count: number;
  subs: { key: string; name: string; count: number }[];
};

export type AlbumData = {
  cover: string | null;
  coverThumb?: string | null;
  files: MediaFile[];
  groups: Group[];
  total: number;
};

export const SESSIONS = ["Sáng", "Trưa", "Chiều", "Tối"] as const;

export function sessionOf(t: string): (typeof SESSIONS)[number] {
  const h = parseInt(t.slice(11, 13), 10);
  if (h < 11) return "Sáng";
  if (h < 14) return "Trưa";
  if (h < 18) return "Chiều";
  return "Tối";
}

const DRIVE_THUMB_PREFIX = "https://lh3.googleusercontent.com/drive-storage/";

/** Nén thumbnailLink Google CDN để tiết kiệm RAM/cache; trả undefined nếu không phải lh3. */
export function packThumb(link?: string | null): string | undefined {
  if (!link || !/^https:\/\/lh\d*\.googleusercontent\.com\//i.test(link)) return undefined;
  const base = link.replace(/=s\d+(-[a-z0-9-]+)?$/i, "");
  return base.startsWith(DRIVE_THUMB_PREFIX) ? base.slice(DRIVE_THUMB_PREFIX.length) : base;
}

export function unpackThumb(packed?: string | null): string | null {
  if (!packed) return null;
  const clean = packed.replace(/=s\d+(-[a-z0-9-]+)?$/i, "");
  return clean.startsWith("http") ? clean : `${DRIVE_THUMB_PREFIX}${clean}`;
}

export function proxyMediaUrl(slug: string, id: string, w = 1200): string {
  return `/api/media/${id}?a=${encodeURIComponent(slug)}&w=${w}`;
}

export function mediaUrl(slug: string, id: string, w = 1200, packedThumb?: string | null): string {
  const base = unpackThumb(packedThumb);
  if (base) return `${base}=w${w}-rw`;
  return proxyMediaUrl(slug, id, w);
}
