import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isAdminCookie, isDevDefaultPassword } from "@/lib/admin";
import { isDemoMode } from "@/lib/demo";
import { getAlbum, getAllAlbums } from "@/lib/drive";
import { getStorageMode } from "@/lib/store";
import AdminPanel, { type AdminAlbumItem } from "./AdminPanel";
import Login from "./Login";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Quản trị giao ảnh · Ốc Photography",
  robots: { index: false, follow: false, nocache: true },
};

export default async function AlbumsPage() {
  if (!isAdminCookie(cookies().get(ADMIN_COOKIE)?.value)) {
    return <Login devDefault={isDevDefaultPassword()} />;
  }

  const catalog = await getAllAlbums();
  const items: AdminAlbumItem[] = await Promise.all(
    Object.entries(catalog).map(async ([slug, a]) => {
      let total: number | null = null;
      let cover: string | null = null;
      let coverThumb: string | null = null;
      try {
        const d = await getAlbum(slug);
        total = d.total;
        cover = d.cover;
        coverThumb = d.coverThumb || null;
      } catch {}
      return { ...a, slug, total, cover, coverThumb };
    })
  );

  return <AdminPanel items={items} storageMode={getStorageMode()} demoMode={isDemoMode()} />;
}
