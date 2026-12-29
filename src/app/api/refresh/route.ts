import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { albums } from "@/config/albums";
import { getAlbum } from "@/lib/drive";

export const dynamic = "force-dynamic";

// POST /api/refresh?slug=ti-thu   (header: x-refresh-secret)
// Bỏ ?slug để làm mới tất cả album.
export async function POST(req: NextRequest) {
  const secret = process.env.REFRESH_SECRET;
  if (!secret || req.headers.get("x-refresh-secret") !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const slug = req.nextUrl.searchParams.get("slug");
  const slugs = slug ? [slug] : Object.keys(albums);
  if (slugs.some((s) => !albums[s])) {
    return NextResponse.json({ error: "Slug không tồn tại" }, { status: 404 });
  }
  for (const s of slugs) revalidateTag(`album-${s}`);
  const counts: Record<string, number> = {};
  for (const s of slugs) counts[s] = (await getAlbum(s)).total; // quét lại ngay
  return NextResponse.json({ ok: true, refreshed: counts });
}
