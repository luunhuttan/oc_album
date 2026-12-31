import { NextRequest, NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import type { AlbumConfig } from "@/config/albums";
import { ADMIN_COOKIE, isAdminCookie } from "@/lib/admin";
import { extractFolderId, isValidSlug } from "@/lib/album-utils";
import { isDemoMode } from "@/lib/demo";
import { clearAlbumCache } from "@/lib/drive";
import { loadAlbums, saveAlbums } from "@/lib/store";

export const dynamic = "force-dynamic";

type PatchBody = {
  newSlug?: string;
  title?: string;
  subtitle?: string;
  category?: string;
  date?: string;
  location?: string;
  note?: string;
  driveInput?: string;
  password?: string;
  hidden?: boolean;
  coverId?: string | null;
};

export async function PATCH(req: NextRequest, { params }: { params: { slug: string } }) {
  if (!isAdminCookie(req.cookies.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const oldSlug = params.slug;
  const catalog = await loadAlbums();
  const existing = catalog[oldSlug];
  if (!existing) return NextResponse.json({ error: "Album không tồn tại." }, { status: 404 });

  const body = (await req.json().catch(() => ({}))) as PatchBody;
  const title = (body.title ?? existing.title).trim();
  if (!title) return NextResponse.json({ error: "Tên album không được để trống." }, { status: 400 });

  const targetSlug = (body.newSlug ?? oldSlug).trim().toLowerCase();
  if (!isValidSlug(targetSlug)) {
    return NextResponse.json({ error: "Đường dẫn (slug) không hợp lệ." }, { status: 400 });
  }
  if (targetSlug !== oldSlug && catalog[targetSlug]) {
    return NextResponse.json({ error: `Đường dẫn /${targetSlug} đã tồn tại.` }, { status: 409 });
  }

  let rootFolderId = existing.rootFolderId;
  if (body.driveInput !== undefined) {
    const raw = body.driveInput.trim();
    if (!raw && isDemoMode()) {
      rootFolderId = `demo-${targetSlug}`;
    } else {
      const parsedId = extractFolderId(raw);
      if (!parsedId) return NextResponse.json({ error: "Link Google Drive hoặc Folder ID không hợp lệ." }, { status: 400 });
      if (!isDemoMode() && parsedId.startsWith("demo-")) {
        return NextResponse.json({ error: "Vui lòng dán link thư mục Google Drive thật." }, { status: 400 });
      }
      rootFolderId = parsedId;
    }
  }

  let coverId = existing.coverId;
  if (body.coverId !== undefined) {
    const rawCover = (body.coverId || "").trim();
    if (!rawCover) {
      coverId = undefined;
    } else if (/^[a-zA-Z0-9_-]{3,128}$/.test(rawCover)) {
      coverId = rawCover;
    } else {
      return NextResponse.json({ error: "Mã ảnh bìa không hợp lệ." }, { status: 400 });
    }
  }
  if (rootFolderId !== existing.rootFolderId && body.coverId === undefined) {
    coverId = undefined; // đổi thư mục Drive mới → reset ảnh bìa cũ
  }

  const updated: AlbumConfig = {
    rootFolderId,
    title,
    subtitle: (body.subtitle ?? existing.subtitle).trim(),
    category: (body.category ?? existing.category ?? "").trim() || undefined,
    date: (body.date ?? existing.date).trim(),
    location: (body.location ?? existing.location).trim(),
    note: (body.note ?? existing.note).trim(),
    password: (body.password ?? existing.password ?? "").trim() || undefined,
    hidden: (body.hidden !== undefined ? body.hidden : existing.hidden) ? true : undefined,
    coverId,
  };

  const next: Record<string, AlbumConfig> = {};
  for (const [k, v] of Object.entries(catalog)) {
    if (k === oldSlug) next[targetSlug] = updated;
    else next[k] = v;
  }

  try {
    await saveAlbums(next);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Không lưu được thay đổi." }, { status: 500 });
  }

  const folderChanged = rootFolderId !== existing.rootFolderId || targetSlug !== oldSlug;
  clearAlbumCache(folderChanged ? [oldSlug, targetSlug] : []);
  if (folderChanged) {
    revalidateTag(`album-${oldSlug}`);
    if (targetSlug !== oldSlug) revalidateTag(`album-${targetSlug}`);
  }
  revalidatePath("/");
  revalidatePath("/albums");
  revalidatePath(`/${oldSlug}`);
  revalidatePath(`/${targetSlug}`);
  return NextResponse.json({ ok: true, slug: targetSlug, album: updated });
}

export async function DELETE(req: NextRequest, { params }: { params: { slug: string } }) {
  if (!isAdminCookie(req.cookies.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { slug } = params;
  const catalog = await loadAlbums();
  if (!catalog[slug]) return NextResponse.json({ error: "Album không tồn tại." }, { status: 404 });

  const next = { ...catalog };
  delete next[slug];

  try {
    await saveAlbums(next);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Không xoá được album." }, { status: 500 });
  }

  clearAlbumCache([slug]);
  revalidateTag(`album-${slug}`);
  revalidatePath("/");
  revalidatePath("/albums");
  revalidatePath(`/${slug}`);
  return NextResponse.json({ ok: true });
}
