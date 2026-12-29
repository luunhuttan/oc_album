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
};

export type Group = {
  key: string;
  name: string;
  count: number;
  subs: { key: string; name: string; count: number }[];
};

export type AlbumData = {
  cover: string | null;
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
