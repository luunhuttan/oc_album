import { NextRequest, NextResponse } from "next/server";
import { albums } from "@/config/albums";
import { albumToken, cookieName } from "@/lib/drive";

export async function POST(req: NextRequest) {
  const { slug, password } = (await req.json().catch(() => ({}))) as { slug?: string; password?: string };
  const album = slug ? albums[slug] : undefined;
  if (!slug || !album || !album.password || password !== album.password) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(cookieName(slug), albumToken(slug), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
