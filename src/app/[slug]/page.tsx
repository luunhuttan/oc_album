import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cookieName, getAlbum, getAlbumConfig, hasAccess } from "@/lib/drive";
import Gallery from "./Gallery";
import Unlock from "./Unlock";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const a = await getAlbumConfig(params.slug);
  if (!a) return {};
  return {
    title: `${a.title} · Ốc Photography`,
    description: a.subtitle,
    manifest: `/api/manifest/${params.slug}`,
    appleWebApp: { capable: true, title: a.title, statusBarStyle: "black-translucent" },
    icons: {
      icon: [
        { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    },
    robots: { index: false, follow: false },
  };
}

export default async function AlbumPage({ params }: { params: { slug: string } }) {
  const cfg = await getAlbumConfig(params.slug);
  if (!cfg) notFound();

  const ok = await hasAccess(params.slug, cookies().get(cookieName(params.slug))?.value);
  if (!ok) return <Unlock slug={params.slug} title={cfg.title} />;

  let data;
  try {
    data = await getAlbum(params.slug);
  } catch (e) {
    console.error(e);
    return (
      <main className="flex min-h-svh items-center justify-center px-6 text-center text-sm opacity-70">
        Không tải được album lúc này. Vui lòng thử lại sau ít phút.
      </main>
    );
  }

  const { password: _pw, rootFolderId: _id, ...meta } = cfg; // không gửi bí mật xuống client
  return <Gallery slug={params.slug} meta={meta} data={data} />;
}
