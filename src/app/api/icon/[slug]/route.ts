import { NextRequest, NextResponse } from "next/server";

// Giữ route cũ để manifest đã cache trên máy khách tự chuyển sang icon logo mới.
export function GET(req: NextRequest) {
  const s = req.nextUrl.searchParams.get("s") === "512" ? 512 : 192;
  return NextResponse.redirect(new URL(`/icon-${s}.png`, req.url), 308);
}
