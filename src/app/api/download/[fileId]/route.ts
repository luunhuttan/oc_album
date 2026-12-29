import { NextRequest, NextResponse } from "next/server";
import { findFile, getAccessToken } from "@/lib/drive";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest, { params }: { params: { fileId: string } }) {
  const { fileId } = params;
  const found = await findFile(fileId, (n) => req.cookies.get(n)?.value);
  if (!found) return new NextResponse("Not found", { status: 404 });

  try {
    const token = await getAccessToken();
    const upstream = await fetch(
      `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media&supportsAllDrives=true`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!upstream.ok || !upstream.body) return new NextResponse("Download failed", { status: 502 });

    const ascii = found.name.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
    const headers: Record<string, string> = {
      "Content-Type": upstream.headers.get("content-type") || "application/octet-stream",
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(found.name)}`,
      "Cache-Control": "private, no-store",
    };
    const len = upstream.headers.get("content-length");
    if (len) headers["Content-Length"] = len;
    return new NextResponse(upstream.body, { headers });
  } catch {
    return new NextResponse("Upstream error", { status: 502 });
  }
}
