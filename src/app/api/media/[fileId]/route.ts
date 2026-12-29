import { NextRequest, NextResponse } from "next/server";
import { fetchThumbnail, findFile } from "@/lib/drive";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: { fileId: string } }) {
  const { fileId } = params;
  const found = await findFile(fileId, (n) => req.cookies.get(n)?.value);
  if (!found) return new NextResponse("Not found", { status: 404 });

  const w = Math.min(2000, Math.max(200, parseInt(req.nextUrl.searchParams.get("w") || "1200", 10) || 1200));
  try {
    const upstream = await fetchThumbnail(fileId, w);
    if (!upstream) return new NextResponse("Thumbnail unavailable", { status: 404 });
    return new NextResponse(upstream.body, {
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "image/jpeg",
        "Cache-Control": "public, max-age=86400, s-maxage=86400",
      },
    });
  } catch {
    return new NextResponse("Upstream error", { status: 502 });
  }
}
