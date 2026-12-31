import { NextRequest, NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import type { AlbumConfig } from "@/config/albums";
import { ADMIN_COOKIE, isAdminCookie } from "@/lib/admin";
import { extractFolderId, isValidSlug, slugifyTitle } from "@/lib/album-utils";
import { isDemoMode } from "@/lib/demo";
import { clearAlbumCache } from "@/lib/drive";
import { getStorageMode, loadAlbums, saveAlbums } from "@/lib/store";

export const dynamic = "force-dynamic";

type AlbumBody = {
  slug?: string;
  title?: string;
  subtitle?: string;
  category?: string;
  date?: string;
  location?: string;
  note?: string;
  driveInput?: string;
  password?: string;
  hidden?: boolean;
};

function parseAlbumBody(body: AlbumBody, fallbackSlug?: string) {
  const title = (body.title || "").trim();
  if (!title) return { error: "Vui lòng nhập tên album / tên cặp đôi." };

  const slug = (body.slug || "").trim().toLowerCase() || fallbackSlug || slugifyTitle(title);
  if (!isValidSlug(slug)) {
    return { error: "Đường dẫn (slug) chỉ gồm chữ thường không dấu, số và dấu gạch ngang (và không trùng đường dẫn hệ thống)." };
  }

  const rawDrive = (body.driveInput || "").trim();
  let rootFolderId = extractFolderId(rawDrive);
  if (!rootFolderId) {
    if (!rawDrive && isDemoMode()) {
      rootFolderId = `demo-${slug}`;
    } else {
      return { error: "Link Google Drive hoặc Folder ID không hợp lệ." };
    }
  }
  if (!isDemoMode() && rootFolderId.startsWith("demo-")) {
    return { error: "Vui lòng dán link thư mục Google Drive thật." };
  }

  const config: AlbumConfig = {
    rootFolderId,
    title,
    subtitle: (body.subtitle || "").trim() || "album ngày cưới của hai bạn",
    category: (body.category || "").trim() || undefined,
    date: (body.date || "").trim() || new Date().toISOString().slice(0, 10),
    location: (body.location || "").trim(),
    note: (body.note || "").trim() || "Album lưu trữ trên Drive — tải sớm để giữ bản gốc đầy đủ.",
    password: (body.password || "").trim() || undefined,
    hidden: Boolean(body.hidden) || undefined,
  };

  return { slug, config };
}

export async function GET(req: NextRequest) {
  if (!isAdminCookie(req.cookies.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const albums = await loadAlbums();
  return NextResponse.json({ ok: true, albums, storageMode: getStorageMode(), demoMode: isDemoMode() });
}

export async function POST(req: NextRequest) {
  if (!isAdminCookie(req.cookies.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as AlbumBody;
  const parsed = parseAlbumBody(body);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const catalog = await loadAlbums();
  if (catalog[parsed.slug]) {
    return NextResponse.json({ error: `Đường dẫn /${parsed.slug} đã tồn tại, hãy chọn slug khác.` }, { status: 409 });
  }

  try {
    const next = { [parsed.slug]: parsed.config, ...catalog };
    await saveAlbums(next);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Không lưu được album." }, { status: 500 });
  }

  clearAlbumCache([parsed.slug]);
  revalidateTag(`album-${parsed.slug}`);
  revalidatePath("/");
  revalidatePath("/albums");
  return NextResponse.json({ ok: true, slug: parsed.slug, album: parsed.config }, { status: 201 });
}
