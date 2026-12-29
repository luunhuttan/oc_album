import { NextRequest, NextResponse } from "next/server";
import { albums } from "@/config/albums";
import { fetchThumbnail, getAlbum } from "@/lib/drive";

export const dynamic = "force-dynamic";

// Icon PWA = ảnh cover của album (album có mật khẩu dùng icon mặc định để không lộ ảnh).
export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const a = albums[params.slug];
  if (!a) return new NextResponse("Not found", { status: 404 });
  const fallback = () => NextResponse.redirect(new URL("/icon.svg", req.url));
  if (a.password) return fallback();
  const size = req.nextUrl.searchParams.get("s") === "512" ? 512 : 192;
  try {
    const { cover } = await getAlbum(params.slug);
    if (!cover) return fallback();
    const up = await fetchThumbnail(cover, size);
    if (!up) return fallback();
    return new NextResponse(up.body, {
      headers: { "Content-Type": up.headers.get("content-type") || "image/jpeg", "Cache-Control": "public, max-age=86400" },
    });
  } catch {
    return fallback();
  }
}
