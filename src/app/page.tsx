import type { Metadata } from "next";
import { getAlbum, getAllAlbums } from "@/lib/drive";
import AlbumDirectory, { type AlbumCard } from "./AlbumDirectory";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Giao ảnh · Ốc Photography",
  description: "Tìm album của bạn, xem ảnh, chọn ảnh chỉnh sửa và gửi ghi chú cho Ốc Photography.",
  robots: { index: false, follow: false },
};

export default async function Home() {
  const entries = Object.entries(await getAllAlbums()).filter(([, a]) => !a.hidden);

  const items: AlbumCard[] = await Promise.all(
    entries.map(async ([slug, a]) => {
      let total: number | null = null;
      let cover: string | null = null;
      let coverThumb: string | null = null;
      try {
        const d = await getAlbum(slug);
        total = d.total;
        cover = d.cover;
        coverThumb = d.coverThumb || null;
      } catch {}
      return {
        slug,
        title: a.title,
        subtitle: a.subtitle,
        category: a.category || "",
        date: a.date,
        location: a.location,
        hasPassword: Boolean(a.password),
        cover: a.password ? null : cover,
        coverThumb: a.password ? null : coverThumb,
        total,
      };
    })
  );

  return <AlbumDirectory items={items} />;
}
