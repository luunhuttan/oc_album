import { NextResponse } from "next/server";
import { getAlbumConfig } from "@/lib/drive";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: { slug: string } }) {
  const a = await getAlbumConfig(params.slug);
  if (!a) return new NextResponse("Not found", { status: 404 });
  const icon = (s: number) => ({
    src: `/api/icon/${params.slug}?s=${s}`,
    sizes: `${s}x${s}`,
    type: "image/png",
    purpose: "any",
  });
  return NextResponse.json(
    {
      name: `${a.title} · Ốc Photography`,
      short_name: a.title.slice(0, 12),
      description: a.subtitle,
      start_url: `/${params.slug}`,
      scope: `/${params.slug}`,
      display: "standalone",
      background_color: "#0d0d0d",
      theme_color: "#0d0d0d",
      icons: [icon(192), icon(512)],
    },
    { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } }
  );
}
