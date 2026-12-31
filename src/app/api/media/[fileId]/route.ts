import { NextRequest, NextResponse } from "next/server";
import { isDemoMode, renderDemoSvg } from "@/lib/demo";
import { fetchThumbnail, findFile } from "@/lib/drive";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: { fileId: string } }) {
  const { fileId } = params;
  const slug = req.nextUrl.searchParams.get("a");
  const found = await findFile(fileId, (n) => req.cookies.get(n)?.value, slug);
  if (!found) return new NextResponse("Not found", { status: 404 });

  const w = Math.min(2000, Math.max(200, parseInt(req.nextUrl.searchParams.get("w") || "1200", 10) || 1200));
  const webp = (req.headers.get("accept") || "").includes("image/webp");
  const cacheControl = found.isPrivate
    ? "private, max-age=86400"
    : "public, max-age=604800, s-maxage=2592000, immutable";

  if (isDemoMode() && fileId.startsWith("demo-")) {
    return new NextResponse(renderDemoSvg(fileId, w), {
      headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": cacheControl },
    });
  }

  try {
    const upstream = await fetchThumbnail(fileId, w, found.thumb, webp);
    if (!upstream) return new NextResponse("Thumbnail unavailable", { status: 404 });
    return new NextResponse(upstream.body, {
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "image/jpeg",
        "Cache-Control": cacheControl,
        Vary: "Accept",
      },
    });
  } catch {
    return new NextResponse("Upstream error", { status: 502 });
  }
}
