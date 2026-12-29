import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { Lock } from "lucide-react";
import { albums } from "@/config/albums";
import { ADMIN_COOKIE, adminToken } from "@/lib/admin";
import { getAlbum } from "@/lib/drive";
import Login from "./Login";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Danh sách album · Ốc Photography",
  robots: { index: false, follow: false, nocache: true },
};

const nf = new Intl.NumberFormat("vi-VN");

export default async function AlbumsPage() {
  const secret = process.env.REFRESH_SECRET;
  if (!secret || cookies().get(ADMIN_COOKIE)?.value !== adminToken()) return <Login />;

  const items = await Promise.all(
    Object.entries(albums).map(async ([slug, a]) => {
      let total: number | null = null;
      let cover: string | null = null;
      try {
        const d = await getAlbum(slug);
        total = d.total;
        cover = d.cover;
      } catch {}
      return { slug, a, total, cover };
    })
  );

  return (
    <main className="mx-auto max-w-5xl px-5 py-10">
      <p className="text-xl font-extrabold tracking-wide">Ốc Photography</p>
      <h1 className="mt-1 font-serif text-3xl italic text-fg/80">danh sách album · {items.length}</h1>

      <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(({ slug, a, total, cover }) => (
          <li key={slug}>
            <Link href={`/${slug}`} className="group block overflow-hidden rounded-3xl border border-fg/20">
              <div className="relative aspect-[4/3] bg-fg/10">
                {cover && !a.password && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/media/${cover}?w=600`}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                )}
                {a.password && (
                  <span className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-black/60 px-3 py-1 text-xs text-white">
                    <Lock size={12} /> Có mật khẩu
                  </span>
                )}
              </div>
              <div className="p-4">
                <h2 className="text-lg font-extrabold uppercase tracking-wide">{a.title}</h2>
                <p className="mt-1 text-sm text-fg/70">
                  {[a.date, a.location, total !== null ? `${nf.format(total)} ảnh` : null].filter(Boolean).join(" · ")}
                </p>
                <p className="mt-2 truncate text-xs text-fg/50">/{slug}</p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
