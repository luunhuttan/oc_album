import { NextRequest, NextResponse } from "next/server";
import { albumToken, cookieName, getAlbumConfig, safeEqual } from "@/lib/drive";

export async function POST(req: NextRequest) {
  const { slug, password } = (await req.json().catch(() => ({}))) as { slug?: string; password?: string };
  const album = slug ? await getAlbumConfig(slug) : undefined;
  if (!slug || !album || !album.password || !password || !safeEqual(password, album.password)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(cookieName(slug), albumToken(slug, album.password), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
