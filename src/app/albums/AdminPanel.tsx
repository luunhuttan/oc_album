"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Image as ImageIcon,
  Link2,
  Lock,
  LogOut,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import type { AlbumConfig } from "@/config/albums";
import { extractFolderId, normalizeVi, parseAlbumDate, slugifyTitle } from "@/lib/album-utils";
import type { StorageMode } from "@/lib/store";
import { mediaUrl, proxyMediaUrl } from "@/lib/types";

export type AdminAlbumItem = AlbumConfig & {
  slug: string;
  cover: string | null;
  coverThumb?: string | null;
  total: number | null;
};

function fallbackImg(e: React.SyntheticEvent<HTMLImageElement>, slug: string, id: string, w: number) {
  const img = e.currentTarget;
  if (img.dataset.fb) return;
  img.dataset.fb = "1";
  img.src = proxyMediaUrl(slug, id, w);
}

type SortKey = "newest" | "oldest" | "name";
type CardSize = "lg" | "md" | "sm";

const CATEGORIES = ["Ngày Cưới", "Tiệc Báo Hỷ", "Pre-wedding", "Lễ Gia Tiên"];
const nf = new Intl.NumberFormat("vi-VN");

const GRID_CLASS: Record<CardSize, string> = {
  lg: "grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3",
  md: "grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4",
  sm: "grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5",
};

const STORAGE_LABEL: Record<StorageMode, string> = {
  upstash: "Upstash Redis",
  local: "Local JSON",
  readonly: "Chỉ đọc (chưa nối Upstash)",
};

export default function AdminPanel({
  items,
  storageMode,
  demoMode,
}: {
  items: AdminAlbumItem[];
  storageMode: StorageMode;
  demoMode: boolean;
}) {
  const router = useRouter();
  const [theme, setTheme] = useState<"paper" | "dark">("paper");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("newest");
  const [size, setSize] = useState<CardSize>("lg");
  const [modal, setModal] = useState<{ mode: "create" } | { mode: "edit"; item: AdminAlbumItem } | null>(null);
  const [coverModal, setCoverModal] = useState<AdminAlbumItem | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const stored = localStorage.getItem("ocp:theme");
    if (stored === "dark" || stored === "paper") setTheme(stored);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0c0b0a" : "#f4f1ea");
  }, [theme]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3000);
  };

  const toggleTheme = () => {
    const next = theme === "paper" ? "dark" : "paper";
    setTheme(next);
    localStorage.setItem("ocp:theme", next);
  };

  async function logout() {
    await fetch("/api/admin-logout", { method: "POST" });
    router.refresh();
  }

  async function copyLink(slug: string) {
    const url = `${location.origin}/${slug}`;
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopiedSlug(slug);
    showToast(`Đã chép link /${slug}`);
    setTimeout(() => setCopiedSlug((cur) => (cur === slug ? null : cur)), 2000);
  }

  async function refreshAlbum(slug: string) {
    setRefreshing(slug);
    try {
      const r = await fetch(`/api/refresh?slug=${encodeURIComponent(slug)}`, { method: "POST" });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; refreshed?: Record<string, number>; error?: string };
      if (!r.ok || !j.ok) showToast(j.error || "Không làm mới được.");
      else {
        const count = j.refreshed?.[slug];
        showToast(count !== undefined ? `Đã làm mới /${slug} (${nf.format(count)} ảnh)` : `Đã làm mới /${slug}`);
        router.refresh();
      }
    } finally {
      setRefreshing(null);
    }
  }

  async function toggleHidden(item: AdminAlbumItem) {
    const r = await fetch(`/api/admin/albums/${encodeURIComponent(item.slug)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hidden: !item.hidden }),
    });
    if (r.ok) {
      showToast(item.hidden ? `Đã hiện /${item.slug} trên trang chủ` : `Đã ẩn /${item.slug} khỏi trang chủ`);
      router.refresh();
    } else {
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      showToast(j.error || "Không cập nhật được trạng thái.");
    }
  }

  async function removeAlbum(slug: string) {
    const r = await fetch(`/api/admin/albums/${encodeURIComponent(slug)}`, { method: "DELETE" });
    setConfirmDel(null);
    if (r.ok) {
      showToast(`Đã xoá /${slug} khỏi web (ảnh trên Drive giữ nguyên)`);
      router.refresh();
    } else {
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      showToast(j.error || "Không xoá được album.");
    }
  }

  const enriched = useMemo(
    () =>
      items.map((a) => ({
        ...a,
        parsed: parseAlbumDate(a.date),
        haystack: normalizeVi(`${a.title} ${a.subtitle} ${a.category || ""} ${a.location} ${a.date} ${a.slug}`),
      })),
    [items]
  );

  const filtered = useMemo(() => {
    const q = normalizeVi(query.trim());
    const list = q ? enriched.filter((a) => a.haystack.includes(q)) : [...enriched];
    list.sort((a, b) => {
      if (sort === "newest") return b.parsed.sortKey.localeCompare(a.parsed.sortKey) || a.title.localeCompare(b.title, "vi");
      if (sort === "oldest") return a.parsed.sortKey.localeCompare(b.parsed.sortKey) || a.title.localeCompare(b.title, "vi");
      return a.title.localeCompare(b.title, "vi");
    });
    return list;
  }, [enriched, query, sort]);

  const grouped = useMemo(() => {
    if (sort === "name") return null;
    const out: { key: string; label: string; items: typeof filtered }[] = [];
    const map = new Map<string, { key: string; label: string; items: typeof filtered }>();
    for (const item of filtered) {
      let b = map.get(item.parsed.monthKey);
      if (!b) {
        b = { key: item.parsed.monthKey, label: item.parsed.monthLabel, items: [] };
        map.set(item.parsed.monthKey, b);
        out.push(b);
      }
      b.items.push(item);
    }
    return out;
  }, [filtered, sort]);

  const hiddenCount = items.filter((i) => i.hidden).length;

  const renderGrid = (list: typeof filtered) => (
    <ul className={`grid ${GRID_CLASS[size]}`}>
      {list.map((a) => {
        const isDemo = a.rootFolderId.startsWith("demo-");
        return (
          <li
            key={a.slug}
            className="flex flex-col overflow-hidden rounded-2xl border border-fg/[0.09] bg-surface shadow-[0_2px_14px_-8px_rgba(0,0,0,0.16)] transition-shadow hover:shadow-[0_12px_28px_-14px_rgba(0,0,0,0.28)]"
          >
            <Link href={`/${a.slug}`} className="group block">
              <div className="relative aspect-[3/2] overflow-hidden bg-fg/[0.06]">
                {a.cover ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={mediaUrl(a.slug, a.cover, 600, a.coverThumb)}
                    referrerPolicy="no-referrer"
                    onError={(e) => fallbackImg(e, a.slug, a.cover!, 600)}
                    alt={a.title}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full border border-fg/15 bg-bg">
                      <ImageIcon size={16} />
                    </span>
                    <span className="text-xs font-medium">Chưa có ảnh</span>
                  </div>
                )}

                <span
                  className={`absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    a.hidden ? "bg-black/80 text-amber-300" : "bg-white/95 text-[#1c1917] shadow-sm"
                  }`}
                >
                  {a.hidden ? (
                    "Đang ẩn"
                  ) : (
                    <>
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Đang mở
                    </>
                  )}
                </span>

                <div className="absolute right-3 top-3 flex gap-1">
                  {a.password && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/75 px-2.5 py-1 text-[11px] text-white">
                      <Lock size={10} /> Mật khẩu
                    </span>
                  )}
                  {isDemo && (
                    <span className="rounded-full bg-amber-300 px-2.5 py-1 text-[11px] font-semibold text-[#1c1917]">
                      Chưa gắn Drive
                    </span>
                  )}
                </div>
              </div>
            </Link>

            <div className="flex flex-1 flex-col p-4">
              <div className="flex items-baseline justify-between gap-2">
                <Link href={`/${a.slug}`} className="min-w-0 flex-1 hover:opacity-80">
                  <h3 className="truncate text-[15px] font-bold tracking-[-0.01em]">{a.title}</h3>
                </Link>
                <span className="shrink-0 font-mono text-[11px] text-muted">/{a.slug}</span>
              </div>
              <p className="mt-0.5 truncate text-xs text-muted">
                {[a.category || a.subtitle, a.parsed.display, a.location].filter(Boolean).join(" · ")}
              </p>
              <p className="mt-1 text-xs tabular-nums text-muted/80">
                {a.total !== null ? `${nf.format(a.total)} ảnh` : "Chưa đọc được từ Drive"}
              </p>

              {/* Action bar */}
              <div className="mt-3.5 flex flex-wrap items-center gap-1.5 border-t border-fg/[0.08] pt-3 text-xs">
                <button
                  type="button"
                  onClick={() => copyLink(a.slug)}
                  className="inline-flex items-center gap-1 rounded-full border border-fg/15 bg-bg/60 px-2.5 py-1 font-medium transition-colors hover:border-fg/50"
                >
                  {copiedSlug === a.slug ? <Check size={12} /> : <Link2 size={12} />}
                  {copiedSlug === a.slug ? "Đã chép" : "Link"}
                </button>
                <button
                  type="button"
                  onClick={() => setModal({ mode: "edit", item: a })}
                  className="inline-flex items-center gap-1 rounded-full border border-fg/15 bg-bg/60 px-2.5 py-1 font-medium transition-colors hover:border-fg/50"
                >
                  <Pencil size={12} /> Sửa
                </button>
                <button
                  type="button"
                  onClick={() => setCoverModal(a)}
                  title="Chọn ảnh nền / ảnh bìa cho album"
                  className="inline-flex items-center gap-1 rounded-full border border-fg/15 bg-bg/60 px-2.5 py-1 font-medium transition-colors hover:border-fg/50"
                >
                  <ImageIcon size={12} /> Ảnh bìa
                </button>
                <button
                  type="button"
                  onClick={() => toggleHidden(a)}
                  title={a.hidden ? "Hiện trên trang chủ" : "Ẩn khỏi trang chủ"}
                  className="inline-flex items-center gap-1 rounded-full border border-fg/15 bg-bg/60 px-2.5 py-1 font-medium text-muted transition-colors hover:border-fg/50 hover:text-fg"
                >
                  {a.hidden ? <Eye size={12} /> : <EyeOff size={12} />}
                  {a.hidden ? "Hiện" : "Ẩn"}
                </button>
                <button
                  type="button"
                  onClick={() => refreshAlbum(a.slug)}
                  disabled={refreshing === a.slug}
                  title="Quét lại ảnh mới từ Google Drive"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-fg/15 bg-bg/60 text-muted transition-colors hover:border-fg/50 hover:text-fg disabled:opacity-45"
                >
                  <RefreshCw size={12} className={refreshing === a.slug ? "animate-spin" : ""} />
                </button>
                {!isDemo && (
                  <a
                    href={`https://drive.google.com/drive/folders/${a.rootFolderId}`}
                    target="_blank"
                    rel="noreferrer"
                    title="Mở thư mục Google Drive"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-fg/15 bg-bg/60 text-muted transition-colors hover:border-fg/50 hover:text-fg"
                  >
                    <FolderOpen size={13} />
                  </a>
                )}

                <div className="ml-auto">
                  {confirmDel === a.slug ? (
                    <span className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => removeAlbum(a.slug)}
                        className="rounded-full bg-red-600 px-2.5 py-1 font-semibold text-white"
                      >
                        Xoá?
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDel(null)}
                        className="rounded-full border border-fg/20 px-2 py-1"
                      >
                        Huỷ
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDel(a.slug)}
                      title="Xoá khỏi web (không xoá trên Drive)"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted transition-colors hover:bg-red-500/10 hover:text-red-500"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="min-h-svh">
      {/* Top admin bar */}
      <header className="sticky top-0 z-30 border-b border-fg/[0.08] bg-bg/95">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-8">
          <div className="flex items-center gap-2.5">
            <span className="text-base font-extrabold tracking-[0.04em]">Ốc Photography</span>
            <span className="font-serif text-base italic text-muted">quản trị</span>
            <span
              className={`hidden rounded-full border px-2.5 py-0.5 text-[11px] font-medium sm:inline-block ${
                storageMode === "readonly"
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-600"
                  : "border-fg/12 bg-surface text-muted"
              }`}
            >
              {STORAGE_LABEL[storageMode]}
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-fg/15 bg-surface px-3.5 py-1.5 transition-colors hover:border-fg/45"
            >
              Trang khách <ExternalLink size={12} />
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 rounded-full border border-fg/15 bg-surface px-3 py-1.5 transition-colors hover:border-fg/45"
            >
              {theme === "paper" ? <Moon size={13} /> : <Sun size={13} />}
              <span className="hidden sm:inline">{theme === "paper" ? "Nền tối" : "Nền giấy"}</span>
            </button>
            <button
              type="button"
              onClick={logout}
              title="Đăng xuất"
              className="inline-flex items-center gap-1 rounded-full border border-fg/15 bg-surface px-3 py-1.5 text-muted transition-colors hover:border-fg/45 hover:text-fg"
            >
              <LogOut size={13} /> Thoát
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-24 pt-10 sm:px-8">
        {storageMode === "readonly" && (
          <div className="mb-6 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed">
            <strong>Lưu ý khi chạy trên Vercel:</strong> Hãy nối <b>Upstash Redis (Free)</b> trong mục <i>Storage</i> của Vercel để lưu được album tạo mới từ trang quản trị.
          </div>
        )}

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">Studio Dashboard</p>
            <h1 className="mt-1 font-serif text-4xl font-medium sm:text-5xl">Giao ảnh</h1>
            <p className="mt-2 text-xs text-muted sm:text-sm">
              Up ảnh lên Google Drive (đã share Viewer cho Service Account), sau đó bấm <b className="text-fg">+ Tạo album mới</b> và dán link thư mục vào đây.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModal({ mode: "create" })}
            className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-fg shadow-md transition-opacity hover:opacity-90"
          >
            <Plus size={17} /> Tạo album mới
          </button>
        </div>

        {/* Filter bar */}
        <div className="mt-7 rounded-2xl border border-fg/[0.09] bg-surface p-3.5 shadow-[0_2px_16px_-8px_rgba(0,0,0,0.12)] sm:p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label htmlFor="admin-search" className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                Tìm album
              </label>
              <div className="relative">
                <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  id="admin-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tên cặp đôi, loại album, nơi cưới, slug..."
                  className="w-full rounded-xl border border-fg/15 bg-bg/70 py-2.5 pl-10 pr-9 text-sm outline-none placeholder:text-muted/65 focus:border-fg/50 focus:bg-surface"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Xoá tìm kiếm"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted hover:text-fg"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-3 sm:flex-nowrap">
              <div className="flex-1 sm:w-52 sm:flex-none">
                <label htmlFor="admin-sort" className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Sắp xếp
                </label>
                <select
                  id="admin-sort"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortKey)}
                  className="w-full rounded-xl border border-fg/15 bg-bg/70 px-3 py-2.5 text-sm outline-none focus:border-fg/50"
                >
                  <option value="newest">Ngày chụp: mới nhất</option>
                  <option value="oldest">Ngày chụp: cũ nhất</option>
                  <option value="name">Tên A → Z</option>
                </select>
              </div>

              <div>
                <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted">Cỡ ảnh</span>
                <div className="inline-flex rounded-xl border border-fg/15 bg-bg/70 p-0.5 text-xs font-semibold">
                  {(
                    [
                      ["lg", "Lớn"],
                      ["md", "Vừa"],
                      ["sm", "Nhỏ"],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setSize(k)}
                      className={`rounded-[10px] px-3.5 py-2 transition-all ${
                        size === k ? "bg-accent text-accent-fg shadow-sm" : "text-muted hover:text-fg"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <p className="mt-3 border-t border-fg/[0.06] pt-2.5 text-xs tabular-nums text-muted">
            {filtered.length} album{hiddenCount ? ` · ${hiddenCount} đang ẩn` : ""}
          </p>
        </div>

        {filtered.length === 0 ? (
          <div className="mt-10 rounded-3xl border border-fg/12 bg-surface px-6 py-16 text-center font-serif text-xl italic text-muted">
            {items.length === 0 ? "Chưa có album nào. Bấm + Tạo album mới để bắt đầu." : "Không tìm thấy album phù hợp."}
          </div>
        ) : grouped ? (
          <div className="mt-10 space-y-12">
            {grouped.map((sec) => (
              <section key={sec.key}>
                <div className="mb-5 flex items-center gap-4">
                  <h2 className="shrink-0 text-xs font-bold uppercase tracking-[0.18em] text-fg/80">{sec.label}</h2>
                  <div className="h-px flex-1 bg-fg/12" />
                  <span className="shrink-0 text-[11px] tabular-nums text-muted">{sec.items.length} album</span>
                </div>
                {renderGrid(sec.items)}
              </section>
            ))}
          </div>
        ) : (
          <div className="mt-10">{renderGrid(filtered)}</div>
        )}
      </main>

      {modal && (
        <AlbumFormModal
          mode={modal.mode}
          initial={modal.mode === "edit" ? modal.item : undefined}
          demoMode={demoMode}
          onClose={() => setModal(null)}
          onPickCover={
            modal.mode === "edit"
              ? () => {
                  const target = modal.item;
                  setModal(null);
                  setCoverModal(target);
                }
              : undefined
          }
          onSaved={(msg) => {
            setModal(null);
            showToast(msg);
            router.refresh();
          }}
        />
      )}

      {coverModal && (
        <CoverPickerModal
          item={coverModal}
          onClose={() => setCoverModal(null)}
          onSaved={(msg) => {
            setCoverModal(null);
            showToast(msg);
            router.refresh();
          }}
        />
      )}

      {toast && (
        <div className="animate-slide-up fixed bottom-5 right-5 z-[70] rounded-full bg-accent px-4 py-2.5 text-xs font-semibold text-accent-fg shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Create / Edit Modal ------------------------------ */
function AlbumFormModal({
  mode,
  initial,
  demoMode,
  onClose,
  onPickCover,
  onSaved,
}: {
  mode: "create" | "edit";
  initial?: AdminAlbumItem;
  demoMode: boolean;
  onClose: () => void;
  onPickCover?: () => void;
  onSaved: (msg: string) => void;
}) {
  const [title, setTitle] = useState(initial?.title || "");
  const [slug, setSlug] = useState(initial?.slug || "");
  const [slugEdited, setSlugEdited] = useState(mode === "edit");
  const [driveInput, setDriveInput] = useState(
    initial && !initial.rootFolderId.startsWith("demo-") ? initial.rootFolderId : ""
  );
  const [category, setCategory] = useState(initial?.category || "Ngày Cưới");
  const [date, setDate] = useState(
    initial?.date && /^\d{4}-\d{2}-\d{2}$/.test(initial.date) ? initial.date : new Date().toISOString().slice(0, 10)
  );
  const [location, setLocation] = useState(initial?.location || "Sài Gòn");
  const [subtitle, setSubtitle] = useState(initial?.subtitle || "album ngày cưới của hai bạn");
  const [note, setNote] = useState(initial?.note || "Album lưu trữ trên Drive — tải sớm để giữ bản gốc đầy đủ.");
  const [password, setPassword] = useState(initial?.password || "");
  const [hidden, setHidden] = useState(Boolean(initial?.hidden));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  const extractedId = extractFolderId(driveInput);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const endpoint = mode === "create" ? "/api/admin/albums" : `/api/admin/albums/${encodeURIComponent(initial!.slug)}`;
      const method = mode === "create" ? "POST" : "PATCH";
      const payload =
        mode === "create"
          ? { title, slug, driveInput, category, date, location, subtitle, note, password, hidden }
          : { title, newSlug: slug, driveInput, category, date, location, subtitle, note, password, hidden };

      const r = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; slug?: string; error?: string };
      if (!r.ok || !j.ok) {
        setErr(j.error || "Không lưu được album.");
        return;
      }
      onSaved(mode === "create" ? `Đã tạo album /${j.slug}` : `Đã cập nhật album /${j.slug}`);
    } finally {
      setBusy(false);
    }
  }

  const inputCls =
    "w-full rounded-xl border border-fg/15 bg-bg/70 px-3.5 py-2.5 text-sm outline-none transition-colors placeholder:text-muted/60 focus:border-fg/55 focus:bg-surface";

  return (
    <div
      className="animate-fade-in fixed inset-0 z-[60] flex items-end justify-center bg-black/65 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-slide-up flex max-h-[92svh] w-full max-w-xl flex-col rounded-t-3xl border border-fg/10 bg-surface text-fg shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between border-b border-fg/[0.08] px-5 py-4">
          <h2 className="text-base font-bold tracking-tight">
            {mode === "create" ? "Tạo album giao ảnh mới" : `Chỉnh sửa · ${initial?.title}`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-fg/10 hover:text-fg"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={submit} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {mode === "edit" && initial && onPickCover && (
            <div className="flex items-center gap-3 rounded-2xl border border-fg/12 bg-bg/60 p-2.5">
              <div className="h-14 w-20 shrink-0 overflow-hidden rounded-xl bg-fg/10">
                {initial.cover ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={mediaUrl(initial.slug, initial.cover, 400, initial.coverThumb)}
                    referrerPolicy="no-referrer"
                    onError={(e) => fallbackImg(e, initial.slug, initial.cover!, 400)}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-muted">
                    <ImageIcon size={16} />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold">Ảnh nền / Ảnh bìa</p>
                <p className="text-[11px] text-muted">
                  {initial.coverId ? "Đang dùng ảnh bìa tự chọn" : "Đang dùng ảnh bìa mặc định"}
                </p>
              </div>
              <button
                type="button"
                onClick={onPickCover}
                className="shrink-0 rounded-full border border-fg/20 bg-surface px-3.5 py-1.5 text-xs font-semibold transition-colors hover:border-fg"
              >
                Đổi ảnh bìa
              </button>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-fg/80">Tên cặp đôi / Album *</label>
            <input
              required
              type="text"
              value={title}
              onChange={(e) => {
                const v = e.target.value;
                setTitle(v);
                if (!slugEdited) setSlug(slugifyTitle(v));
              }}
              placeholder="vd: Minh Anh & Quốc Bảo"
              className={inputCls}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-fg/80">Đường dẫn (slug) *</label>
            <div className="flex items-center rounded-xl border border-fg/15 bg-bg/70 px-3.5 focus-within:border-fg/55">
              <span className="text-xs text-muted">/</span>
              <input
                required
                type="text"
                value={slug}
                onChange={(e) => {
                  setSlugEdited(true);
                  setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
                }}
                placeholder="minh-anh-quoc-bao"
                className="w-full bg-transparent py-2.5 pl-1 font-mono text-sm outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-fg/80">
              Link thư mục Google Drive (hoặc Folder ID){demoMode ? " · tuỳ chọn khi test" : " *"}
            </label>
            <input
              required={!demoMode}
              type="text"
              value={driveInput}
              onChange={(e) => setDriveInput(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/1CLtQDv..."
              className={inputCls}
            />
            {driveInput.trim() ? (
              extractedId ? (
                <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
                  ✓ Đã nhận Folder ID: <code className="font-mono">{extractedId}</code>
                </p>
              ) : (
                <p className="mt-1 text-xs text-red-500">Không nhận diện được Folder ID từ đường dẫn này.</p>
              )
            ) : demoMode ? (
              <p className="mt-1 text-xs text-muted">
                Đang chạy chế độ demo: có thể bỏ trống để xem thử bằng ảnh mẫu, sau đó bấm <b>Sửa</b> để dán link Drive thật.
              </p>
            ) : (
              <p className="mt-1 text-xs text-muted">
                Dán link thư mục Google Drive (đã chia sẻ Viewer cho Service Account) — hệ thống tự tách Folder ID.
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-fg/80">Loại album</label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    category === c ? "border-accent bg-accent text-accent-fg" : "border-fg/15 bg-bg/60 text-muted hover:text-fg"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Ngày Cưới, Tiệc Báo Hỷ, Pre-wedding..."
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-fg/80">Ngày chụp</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-fg/80">Địa điểm</label>
              <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Sài Gòn" className={inputCls} />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-fg/80">Dòng mô tả nhỏ (Hero)</label>
            <input type="text" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} className={inputCls} />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-fg/80">Ghi chú cho khách</label>
            <input type="text" value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-fg/80">Mật khẩu (bỏ trống = công khai)</label>
              <div className="relative">
                <input
                  type="text"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Không đặt mật khẩu"
                  className={`${inputCls} ${password ? "pr-9" : ""}`}
                />
                {password && (
                  <button
                    type="button"
                    onClick={() => setPassword("")}
                    title="Gỡ mật khẩu"
                    aria-label="Gỡ mật khẩu"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted hover:bg-fg/10 hover:text-fg"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>
            <label className="flex cursor-pointer items-center gap-2.5 self-end rounded-xl border border-fg/15 bg-bg/60 px-3.5 py-2.5 text-xs font-medium">
              <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} className="h-4 w-4 accent-current" />
              Ẩn khỏi trang chủ (chỉ vào bằng link)
            </label>
          </div>

          {err && <p className="rounded-xl bg-red-500/15 px-3.5 py-2.5 text-xs font-medium text-red-500">{err}</p>}

          <div className="flex justify-end gap-2.5 pt-2">
            <button type="button" onClick={onClose} className="rounded-full border border-fg/20 px-5 py-2.5 text-sm font-semibold">
              Huỷ
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-full bg-accent px-6 py-2.5 text-sm font-semibold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-45"
            >
              {busy ? "Đang lưu..." : mode === "create" ? "Tạo album" : "Lưu thay đổi"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ------------------------------ Cover Picker Modal ------------------------------ */
type PickerPhoto = { id: string; name: string; w: number; h: number; u?: string };
type PickerGroup = { key: string; name: string; count: number };

function CoverPickerModal({
  item,
  onClose,
  onSaved,
}: {
  item: AdminAlbumItem;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [group, setGroup] = useState<string>("all");
  const [groups, setGroups] = useState<PickerGroup[]>([]);
  const [photos, setPhotos] = useState<PickerPhoto[]>([]);
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [activeCover, setActiveCover] = useState<string | null>(item.cover);
  const [activeCoverThumb, setActiveCoverThumb] = useState<string | null>(item.coverThumb || null);
  const [customCoverId, setCustomCoverId] = useState<string | null>(item.coverId || null);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  useEffect(() => {
    let alive = true;
    async function load() {
      setLoading(true);
      setErr("");
      try {
        const qs = new URLSearchParams({ g: group, page: String(page), limit: "36" });
        const r = await fetch(`/api/admin/albums/${encodeURIComponent(item.slug)}/photos?${qs}`);
        const j = (await r.json().catch(() => ({}))) as {
          ok?: boolean;
          cover?: string | null;
          coverThumb?: string | null;
          customCoverId?: string | null;
          groups?: PickerGroup[];
          total?: number;
          hasMore?: boolean;
          items?: PickerPhoto[];
          error?: string;
        };
        if (!alive) return;
        if (!r.ok || !j.ok) {
          setErr(j.error || "Không tải được ảnh trong album.");
          return;
        }
        setGroups(j.groups || []);
        setTotal(j.total || 0);
        setHasMore(Boolean(j.hasMore));
        if (j.cover !== undefined) setActiveCover(j.cover);
        if (j.coverThumb !== undefined) setActiveCoverThumb(j.coverThumb);
        if (j.customCoverId !== undefined) setCustomCoverId(j.customCoverId);
        setPhotos((prev) => (page === 0 ? j.items || [] : [...prev, ...(j.items || [])]));
      } finally {
        if (alive) setLoading(false);
      }
    }
    load();
    return () => {
      alive = false;
    };
  }, [item.slug, group, page]);

  async function selectCover(fileId: string | null) {
    setSavingId(fileId ?? "__reset__");
    setErr("");
    try {
      const r = await fetch(`/api/admin/albums/${encodeURIComponent(item.slug)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coverId: fileId ?? "" }),
      });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!r.ok || !j.ok) {
        setErr(j.error || "Không lưu được ảnh bìa.");
        return;
      }
      onSaved(fileId ? `Đã cập nhật ảnh bìa cho /${item.slug}` : `Đã đặt lại ảnh bìa mặc định cho /${item.slug}`);
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div
      className="animate-fade-in fixed inset-0 z-[60] flex items-end justify-center bg-black/65 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-slide-up flex h-[92svh] w-full max-w-4xl flex-col rounded-t-3xl border border-fg/10 bg-surface text-fg shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between border-b border-fg/[0.08] px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold tracking-tight">Chọn ảnh nền / ảnh bìa · {item.title}</h2>
            <p className="text-xs text-muted">
              Bấm trực tiếp vào tấm ảnh bạn muốn làm nền trang bìa và ảnh đại diện trên trang chủ.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-fg/10 hover:text-fg"
          >
            <X size={20} />
          </button>
        </div>

        {/* Current cover strip + group filter */}
        <div className="space-y-3 border-b border-fg/[0.08] px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-12 w-18 aspect-[3/2] overflow-hidden rounded-lg bg-fg/10 ring-1 ring-fg/10">
                {activeCover && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={mediaUrl(item.slug, activeCover, 400, activeCoverThumb)}
                    referrerPolicy="no-referrer"
                    onError={(e) => fallbackImg(e, item.slug, activeCover, 400)}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                )}
              </div>
              <div className="text-xs">
                <p className="font-semibold">{customCoverId ? "Đang dùng ảnh bìa tự chọn" : "Đang dùng ảnh mặc định"}</p>
                <p className="text-muted tabular-nums">{nf.format(total)} ảnh trong mục này</p>
              </div>
            </div>
            {customCoverId && (
              <button
                type="button"
                disabled={savingId !== null}
                onClick={() => selectCover(null)}
                className="rounded-full border border-fg/20 bg-bg/70 px-3.5 py-1.5 text-xs font-semibold transition-colors hover:border-fg disabled:opacity-50"
              >
                {savingId === "__reset__" ? "Đang đặt lại..." : "Dùng ảnh mặc định"}
              </button>
            )}
          </div>

          {groups.length > 1 && (
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto whitespace-nowrap">
              <button
                type="button"
                onClick={() => {
                  setGroup("all");
                  setPage(0);
                }}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  group === "all" ? "border-accent bg-accent text-accent-fg" : "border-fg/15 bg-bg/60 text-muted hover:text-fg"
                }`}
              >
                Tất cả
              </button>
              {groups.map((g) => (
                <button
                  key={g.key || "root"}
                  type="button"
                  onClick={() => {
                    setGroup(g.key);
                    setPage(0);
                  }}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    group === g.key ? "border-accent bg-accent text-accent-fg" : "border-fg/15 bg-bg/60 text-muted hover:text-fg"
                  }`}
                >
                  {g.name} <span className="opacity-60">{g.count}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Photo grid */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {err && <p className="mb-3 rounded-xl bg-red-500/15 px-3.5 py-2.5 text-xs font-medium text-red-500">{err}</p>}

          {loading && photos.length === 0 ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="aspect-[3/2] animate-pulse rounded-xl bg-fg/10" />
              ))}
            </div>
          ) : photos.length === 0 ? (
            <p className="py-16 text-center text-sm text-muted">Không có ảnh nào trong mục này.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                {photos.map((p) => {
                  const isCurrent = activeCover === p.id;
                  const isSaving = savingId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={savingId !== null}
                      onClick={() => selectCover(p.id)}
                      className={`group relative aspect-[3/2] overflow-hidden rounded-xl bg-fg/10 text-left transition-all ${
                        isCurrent ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : "ring-1 ring-fg/10 hover:ring-fg/40"
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={mediaUrl(item.slug, p.id, 400, p.u)}
                        referrerPolicy="no-referrer"
                        onError={(e) => fallbackImg(e, item.slug, p.id, 400)}
                        alt={p.name}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-6">
                        <span className="block truncate font-mono text-[10px] text-white/85">{p.name}</span>
                      </div>
                      {(isCurrent || isSaving) && (
                        <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-[10px] font-bold text-accent-fg shadow">
                          <Check size={11} /> {isSaving ? "Đang lưu..." : "Ảnh bìa"}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {hasMore && (
                <div className="mt-6 flex justify-center">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => setPage((n) => n + 1)}
                    className="rounded-full border border-fg/20 bg-bg/70 px-5 py-2 text-xs font-semibold transition-colors hover:border-fg disabled:opacity-50"
                  >
                    {loading ? "Đang tải thêm..." : `Xem thêm ảnh (còn ${nf.format(total - photos.length)} ảnh)`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
