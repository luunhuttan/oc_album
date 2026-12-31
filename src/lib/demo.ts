import "server-only";
import type { AlbumConfig } from "@/config/albums";
import type { AlbumData, Group, MediaFile } from "./types";

// shortcut: dev-only demo data when GOOGLE_SERVICE_ACCOUNT_EMAIL is unset; auto-disables once .env.local is configured or in production
export function isDemoMode() {
  return process.env.NODE_ENV !== "production" && !process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
}

export const DEMO_ALBUMS: Record<string, AlbumConfig> = {
  "thien-phuong": {
    rootFolderId: "demo-thien-phuong",
    title: "Thiên & Phương",
    subtitle: "tiệc báo hỷ ấm cúng",
    category: "Tiệc Báo Hỷ",
    date: "2026-12-05",
    location: "Sài Gòn",
    note: "Chọn những tấm hai bạn ưng ý và để lại ghi chú chỉnh sửa cho Ốc nhé.",
  },
  "anh-alex": {
    rootFolderId: "demo-anh-alex",
    title: "Ánh & Alex",
    subtitle: "một ngày tháng mười một đầy nắng",
    category: "Ngày Cưới",
    date: "2026-11-29",
    location: "Đà Lạt",
    note: "Chọn ảnh cần chỉnh và ghi chú chi tiết ngay trong từng tấm.",
  },
  "trang-hoang": {
    rootFolderId: "demo-trang-hoang",
    title: "Trang & Hoàng",
    subtitle: "lễ gia tiên & tiệc tối",
    category: "Ngày Cưới",
    date: "2026-11-22",
    location: "Sài Gòn",
    note: "Album được bảo vệ bằng mật khẩu (mật khẩu demo: 123456).",
    password: "123456",
  },
  "vinh-nhi": {
    rootFolderId: "demo-vinh-nhi",
    title: "Vinh & Nhi",
    subtitle: "chuyện tình trên phố",
    category: "Pre-wedding",
    date: "2026-11-10",
    location: "Hội An",
    note: "Album lưu trữ trên Drive — chọn ảnh làm khung và để lại ghi chú cho Ốc.",
  },
  "hau-nhi": {
    rootFolderId: "demo-hau-nhi",
    title: "Hậu & Nhi",
    subtitle: "lễ thành hôn",
    category: "Ngày Cưới",
    date: "2026-10-18",
    location: "Cần Thơ",
    note: "Album lưu trữ trên Drive — tải sớm để giữ bản gốc đầy đủ.",
  },
};

const DEMO_COUNTS: Record<string, number> = {
  "khai-anh": 150,
  "thien-phuong": 96,
  "anh-alex": 120,
  "trang-hoang": 84,
  "vinh-nhi": 72,
  "hau-nhi": 60,
};

const PALETTES = [
  ["#2c2520", "#8b6f5c", "#e8dfd5"],
  ["#1f2933", "#627d98", "#d9e2ec"],
  ["#2d2a32", "#7e6b8f", "#e8dff0"],
  ["#223026", "#5f7a66", "#dde8df"],
  ["#332421", "#a36754", "#f0dfd8"],
  ["#262420", "#9c8867", "#ede6d6"],
];

const RATIOS: [number, number][] = [
  [3, 2],
  [2, 3],
  [4, 5],
  [3, 2],
  [2, 3],
  [4, 3],
];

function slugHash(slug: string): number {
  let h = 0;
  for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function buildDemoAlbum(slug: string): AlbumData {
  const files: MediaFile[] = [];
  const g1 = `demo-${slug}-g1`;
  const g1s1 = `demo-${slug}-g1s1`;
  const g1s2 = `demo-${slug}-g1s2`;
  const g2 = `demo-${slug}-g2`;
  const seed = slugHash(slug) % PALETTES.length;

  const total = DEMO_COUNTS[slug] || 90;
  const g1Count = Math.round(total * 0.7);
  const g1s1Count = Math.round(g1Count * 0.52);

  for (let i = 1; i <= total; i++) {
    const [w, h] = RATIOS[(i + seed) % RATIOS.length];
    const hour = 7 + Math.floor(((i - 1) / total) * 15);
    const min = (i * 7) % 60;
    const sec = (i * 13) % 60;
    const pad = (n: number) => String(n).padStart(2, "0");
    const t = `2026-12-06T${pad(hour)}:${pad(min)}:${pad(sec)}`;
    const isG1 = i <= g1Count;
    const g = isG1 ? g1 : g2;
    const s = isG1 ? (i <= g1s1Count ? g1s1 : g1s2) : "";
    const isVideo = i === Math.min(48, total - 1);
    files.push({
      id: `demo-${slug}-${String(i).padStart(3, "0")}`,
      name: isVideo ? `OCP_${String(i).padStart(4, "0")}.mp4` : `OCP_${String(i).padStart(4, "0")}.jpg`,
      type: isVideo ? "video" : "image",
      t,
      w: w * 400,
      h: h * 400,
      g,
      s,
    });
  }

  const groups: Group[] = [
    {
      key: g1,
      name: "Máy 1",
      count: g1Count,
      subs: [
        { key: g1s1, name: "Lễ gia tiên", count: g1s1Count },
        { key: g1s2, name: "Tiệc cưới", count: g1Count - g1s1Count },
      ],
    },
    { key: g2, name: "Máy 2", count: total - g1Count, subs: [] },
  ];

  return { cover: `demo-${slug}-cover`, files, groups, total: files.length };
}

export function renderDemoSvg(fileId: string, width: number): string {
  const isCover = fileId.endsWith("-cover");
  const numMatch = fileId.match(/(\d+)$/);
  const num = numMatch ? parseInt(numMatch[1], 10) : 0;
  const hSeed = slugHash(fileId.replace(/-\d+$/, "").replace(/-cover$/, ""));
  const [c1, c2, c3] = PALETTES[(num + hSeed) % PALETTES.length];
  const [rw, rh] = isCover ? [16, 10] : RATIOS[(num + hSeed) % RATIOS.length];
  const w = Math.min(1600, Math.max(200, width));
  const h = Math.round((w * rh) / rw);
  const label = isCover ? "COVER · DEMO" : `#${String(num).padStart(3, "0")}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="55%" stop-color="${c2}"/>
      <stop offset="100%" stop-color="${c1}"/>
    </linearGradient>
    <radialGradient id="r" cx="50%" cy="38%" r="55%">
      <stop offset="0%" stop-color="${c3}" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="${c1}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
  <rect width="100%" height="100%" fill="url(#r)"/>
  <circle cx="${Math.round(w * 0.5)}" cy="${Math.round(h * 0.42)}" r="${Math.round(Math.min(w, h) * 0.22)}" fill="none" stroke="${c3}" stroke-opacity="0.25" stroke-width="${Math.max(1, Math.round(w / 240))}"/>
  <text x="50%" y="50%" text-anchor="middle" fill="${c3}" fill-opacity="0.88" font-family="Georgia,serif" font-style="italic" font-size="${Math.round(Math.min(w, h) * 0.085)}">${label}</text>
  <text x="50%" y="58%" text-anchor="middle" fill="${c3}" fill-opacity="0.5" font-family="system-ui,sans-serif" font-size="${Math.round(Math.min(w, h) * 0.036)}">Ốc Photography · w=${w}px</text>
</svg>`;
}
