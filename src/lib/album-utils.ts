// Tiện ích dùng chung cho cả client và server (không phụ thuộc Node API)

export const RESERVED_SLUGS = new Set([
  "admin",
  "albums",
  "api",
  "_next",
  "favicon.ico",
  "robots.txt",
  "sw.js",
  "icon.svg",
]);

export function normalizeVi(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

export function slugifyTitle(title: string): string {
  return normalizeVi(title)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length <= 64 && !RESERVED_SLUGS.has(slug);
}

/** Tách folderId từ link Google Drive hoặc trả nguyên ID hợp lệ. */
export function extractFolderId(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const fromPath = s.match(/\/folders\/([a-zA-Z0-9_-]{10,128})/);
  if (fromPath) return fromPath[1];
  const fromQuery = s.match(/[?&]id=([a-zA-Z0-9_-]{10,128})/);
  if (fromQuery) return fromQuery[1];
  if (/^[a-zA-Z0-9_-]{10,128}$/.test(s) || /^demo-[a-z0-9-]{1,64}$/.test(s)) return s;
  return null;
}

export function parseAlbumDate(raw: string) {
  const iso = raw.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/);
  if (iso) {
    const [, y, m, d] = iso;
    const mm = m.padStart(2, "0");
    const dd = d ? d.padStart(2, "0") : "";
    return {
      sortKey: `${y}-${mm}-${dd || "00"}`,
      display: dd ? `${dd}.${mm}.${y}` : `${mm}.${y}`,
      monthKey: `${y}-${mm}`,
      monthLabel: `THÁNG ${mm}/${y}`,
    };
  }
  const dmy = raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    const mm = m.padStart(2, "0");
    const dd = d.padStart(2, "0");
    return {
      sortKey: `${y}-${mm}-${dd}`,
      display: `${dd}.${mm}.${y}`,
      monthKey: `${y}-${mm}`,
      monthLabel: `THÁNG ${mm}/${y}`,
    };
  }
  const year = raw.match(/\b(\d{4})\b/)?.[1];
  return {
    sortKey: year ? `${year}-00-00` : "0000-00-00",
    display: raw,
    monthKey: year ? `${year}-00` : "0000-00",
    monthLabel: year ? `NĂM ${year}` : "KHÁC",
  };
}
