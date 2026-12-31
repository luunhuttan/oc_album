import { NextRequest, NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { ADMIN_COOKIE, isAdminCookie } from "@/lib/admin";
import { clearAlbumCache, getAlbum, getAllAlbums, safeEqual } from "@/lib/drive";

export const dynamic = "force-dynamic";

// POST /api/refresh?slug=ti-thu   (header: x-refresh-secret hoặc cookie admin)
// Bỏ ?slug để làm mới tất cả album.
export async function POST(req: NextRequest) {
  const secret = process.env.REFRESH_SECRET;
  const provided = req.headers.get("x-refresh-secret") || "";
  const okHeader = Boolean(secret && provided && safeEqual(provided, secret));
  const okAdmin = isAdminCookie(req.cookies.get(ADMIN_COOKIE)?.value);
  if (!okHeader && !okAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const catalog = await getAllAlbums();
  const slug = req.nextUrl.searchParams.get("slug");
  const slugs = slug ? [slug] : Object.keys(catalog);
  if (slugs.some((s) => !catalog[s])) {
    return NextResponse.json({ error: "Slug không tồn tại" }, { status: 404 });
  }
  for (const s of slugs) revalidateTag(`album-${s}`);
  revalidatePath("/");
  clearAlbumCache(slug ? slugs : undefined);
  const counts: Record<string, number> = {};
  for (const s of slugs) counts[s] = (await getAlbum(s)).total; // quét lại ngay
  return NextResponse.json({ ok: true, refreshed: counts });
}
