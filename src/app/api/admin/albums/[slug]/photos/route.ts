import { NextRequest, NextResponse } from "next/server";
import { ADMIN_COOKIE, isAdminCookie } from "@/lib/admin";
import { getAlbum, getAlbumConfig } from "@/lib/drive";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  if (!isAdminCookie(req.cookies.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cfg = await getAlbumConfig(params.slug);
  if (!cfg) return NextResponse.json({ error: "Album không tồn tại." }, { status: 404 });

  try {
    const data = await getAlbum(params.slug);
    const group = req.nextUrl.searchParams.get("g");
    const page = Math.max(0, parseInt(req.nextUrl.searchParams.get("page") || "0", 10) || 0);
    const limit = Math.min(96, Math.max(12, parseInt(req.nextUrl.searchParams.get("limit") || "48", 10) || 48));

    const images = data.files.filter((f) => f.type === "image" && (group === null || group === "all" || f.g === group));
    const slice = images.slice(page * limit, (page + 1) * limit).map((f) => ({
      id: f.id,
      name: f.name,
      w: f.w,
      h: f.h,
      u: f.u,
    }));

    return NextResponse.json({
      ok: true,
      cover: data.cover,
      coverThumb: data.coverThumb || null,
      customCoverId: cfg.coverId || null,
      groups: data.groups.map((g) => ({ key: g.key, name: g.name, count: g.count })),
      total: images.length,
      hasMore: (page + 1) * limit < images.length,
      items: slice,
    });
  } catch {
    return NextResponse.json({ error: "Không tải được danh sách ảnh từ Drive." }, { status: 502 });
  }
}
