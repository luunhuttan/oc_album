"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Heart, Lock, MessageSquareText, Moon, Search, Sun, X } from "lucide-react";
import { normalizeVi, parseAlbumDate } from "@/lib/album-utils";
import { mediaUrl, proxyMediaUrl } from "@/lib/types";

export type AlbumCard = {
  slug: string;
  title: string;
  subtitle: string;
  category: string;
  date: string;
  location: string;
  hasPassword: boolean;
  cover: string | null;
  coverThumb?: string | null;
  total: number | null;
};

type SortKey = "newest" | "oldest" | "name" | "most";
type CardSize = "lg" | "md" | "sm";

const nf = new Intl.NumberFormat("vi-VN");

const GRID_CLASS: Record<CardSize, string> = {
  lg: "grid-cols-1 gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3",
  md: "grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4",
  sm: "grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-4 lg:grid-cols-5",
};

export default function AlbumDirectory({ items }: { items: AlbumCard[] }) {
  const [theme, setTheme] = useState<"paper" | "dark">("paper");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("newest");
  const [size, setSize] = useState<CardSize>("lg");
  const [saved, setSaved] = useState<Record<string, { sel: number; notes: number }>>({});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem("ocp:theme");
    if (stored === "dark" || stored === "paper") setTheme(stored);
    const map: Record<string, { sel: number; notes: number }> = {};
    for (const item of items) {
      try {
        const s = JSON.parse(localStorage.getItem(`ocp:sel:${item.slug}`) || "[]") as string[];
        const n = JSON.parse(localStorage.getItem(`ocp:notes:${item.slug}`) || "{}") as Record<string, string>;
        const selSet = new Set(Array.isArray(s) ? s : []);
        const selCount = selSet.size;
        const noteCount =
          n && typeof n === "object"
            ? Object.entries(n).filter(([id, v]) => selSet.has(id) && typeof v === "string" && v.trim()).length
            : 0;
        if (selCount || noteCount) map[item.slug] = { sel: selCount, notes: noteCount };
      } catch {}
    }
    setSaved(map);
    setReady(true);
  }, [items]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0c0b0a" : "#f4f1ea");
  }, [theme]);

  const toggleTheme = () => {
    const next = theme === "paper" ? "dark" : "paper";
    setTheme(next);
    localStorage.setItem("ocp:theme", next);
  };

  const enriched = useMemo(
    () =>
      items.map((a) => ({
        ...a,
        parsed: parseAlbumDate(a.date),
        haystack: normalizeVi(`${a.title} ${a.subtitle} ${a.category} ${a.location} ${a.date} ${a.slug}`),
      })),
    [items]
  );

  const filtered = useMemo(() => {
    const q = normalizeVi(query.trim());
    const list = q ? enriched.filter((a) => a.haystack.includes(q)) : [...enriched];
    list.sort((a, b) => {
      if (sort === "newest") return b.parsed.sortKey.localeCompare(a.parsed.sortKey) || a.title.localeCompare(b.title, "vi");
      if (sort === "oldest") return a.parsed.sortKey.localeCompare(b.parsed.sortKey) || a.title.localeCompare(b.title, "vi");
      if (sort === "name") return a.title.localeCompare(b.title, "vi");
      return (b.total ?? -1) - (a.total ?? -1) || b.parsed.sortKey.localeCompare(a.parsed.sortKey);
    });
    return list;
  }, [enriched, query, sort]);

  const grouped = useMemo(() => {
    if (sort !== "newest" && sort !== "oldest") return null;
    const out: { key: string; label: string; items: typeof filtered }[] = [];
    const byKey = new Map<string, { key: string; label: string; items: typeof filtered }>();
    for (const item of filtered) {
      let bucket = byKey.get(item.parsed.monthKey);
      if (!bucket) {
        bucket = { key: item.parsed.monthKey, label: item.parsed.monthLabel, items: [] };
        byKey.set(item.parsed.monthKey, bucket);
        out.push(bucket);
      }
      bucket.items.push(item);
    }
    return out;
  }, [filtered, sort]);

  const renderGrid = (list: typeof filtered) => (
    <ul className={`grid ${GRID_CLASS[size]}`}>
      {list.map((a) => {
        const local = ready ? saved[a.slug] : undefined;
        return (
          <li key={a.slug}>
            <Link href={`/${a.slug}`} className="group block">
              <div className="relative aspect-[3/2] overflow-hidden rounded-2xl bg-fg/[0.06] ring-1 ring-inset ring-fg/10 transition-shadow duration-300 group-hover:shadow-[0_14px_34px_-16px_rgba(0,0,0,0.35)]">
                {a.cover && !a.hasPassword ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={mediaUrl(a.slug, a.cover, 600, a.coverThumb)}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (img.dataset.fb) return;
                      img.dataset.fb = "1";
                      img.src = proxyMediaUrl(a.slug, a.cover!, 600);
                    }}
                    alt={a.title}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-fg/[0.04] to-fg/[0.09] text-muted">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full border border-fg/15 bg-surface/80">
                      <Lock size={18} />
                    </span>
                    <span className="text-xs font-medium tracking-wide">Album bảo vệ bằng mật khẩu</span>
                  </div>
                )}

                {/* Subtle hover veil + open cue */}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/15 opacity-0 transition-opacity duration-300 group-hover:opacity-100" />

                <span
                  className={`absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide ${
                    a.hasPassword ? "bg-black/75 text-white" : "bg-white/95 text-[#1c1917] shadow-sm"
                  }`}
                >
                  {a.hasPassword ? (
                    <>
                      <Lock size={10} /> Có mật khẩu
                    </>
                  ) : (
                    <>
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Đang mở
                    </>
                  )}
                </span>

                {local && (
                  <span className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white">
                    <Heart size={10} className="fill-rose-400 text-rose-400" /> {local.sel}
                    {local.notes > 0 && (
                      <>
                        <span className="opacity-45">·</span>
                        <MessageSquareText size={10} className="text-amber-300" /> {local.notes}
                      </>
                    )}
                  </span>
                )}

                <span className="pointer-events-none absolute bottom-3 right-3 inline-flex translate-y-1 items-center gap-1 rounded-full bg-white/92 px-3 py-1 text-[11px] font-semibold text-[#1c1917] opacity-0 shadow-sm transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100">
                  Mở album <ArrowUpRight size={12} />
                </span>
              </div>

              <div className="px-0.5 pt-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="truncate text-[16px] font-bold tracking-[-0.01em] transition-opacity group-hover:opacity-80">
                    {a.title}
                  </h3>
                  {a.total !== null && (
                    <span className="shrink-0 text-[11px] font-medium tabular-nums text-muted">
                      {nf.format(a.total)} ảnh
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-xs text-muted">
                  {[a.category || a.subtitle, a.parsed.display, a.location].filter(Boolean).join(" · ")}
                </p>
                {local && (
                  <p className="mt-1 truncate text-[11px] font-medium text-fg/70">
                    {[local.sel ? `♡ ${local.sel} ảnh chọn chỉnh` : null, local.notes ? `${local.notes} ghi chú` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="flex min-h-svh flex-col">
      {/* ---------------- HEADER ---------------- */}
      <header className="sticky top-0 z-30 border-b border-fg/[0.08] bg-bg/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5 sm:px-8">
          <div className="flex items-baseline gap-2.5">
            <span className="text-base font-extrabold tracking-[0.04em] sm:text-lg">Ốc Photography</span>
            <span className="hidden font-serif text-lg italic text-muted sm:inline">client gallery</span>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Đổi màu nền"
            className="inline-flex items-center gap-1.5 rounded-full border border-fg/15 bg-surface px-3.5 py-1.5 text-xs font-semibold transition-colors hover:border-fg/40"
          >
            {theme === "paper" ? <Moon size={13} /> : <Sun size={13} />}
            {theme === "paper" ? "Nền tối" : "Nền giấy"}
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pb-24 pt-10 sm:px-8 sm:pt-14">
        {/* ---------------- EDITORIAL MASTHEAD ---------------- */}
        <div className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">Client Gallery · Archive</p>
          <h1 className="mt-2 font-serif text-4xl font-medium tracking-[-0.01em] sm:text-5xl">
            Giao ảnh <span className="italic text-muted">tới hai bạn</span>
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted sm:text-[15px]">
            Tìm tên album bên dưới, mở để xem lại trọn vẹn khoảnh khắc, đánh dấu ♡ ảnh cần chỉnh sửa và ghi chú trực tiếp cho Ốc.
          </p>
        </div>

        {/* ---------------- FILTER BAR ---------------- */}
        <div className="mt-8 rounded-2xl border border-fg/[0.09] bg-surface p-3.5 shadow-[0_2px_16px_-8px_rgba(0,0,0,0.12)] sm:p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label htmlFor="album-search" className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                Tìm album
              </label>
              <div className="relative">
                <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  id="album-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tên cặp đôi, loại album, nơi cưới..."
                  className="w-full rounded-xl border border-fg/15 bg-bg/70 py-2.5 pl-10 pr-9 text-sm outline-none transition-colors placeholder:text-muted/65 focus:border-fg/50 focus:bg-surface"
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
                <label htmlFor="album-sort" className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Sắp xếp
                </label>
                <select
                  id="album-sort"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortKey)}
                  className="w-full rounded-xl border border-fg/15 bg-bg/70 px-3 py-2.5 text-sm outline-none transition-colors focus:border-fg/50"
                >
                  <option value="newest">Ngày chụp: mới nhất</option>
                  <option value="oldest">Ngày chụp: cũ nhất</option>
                  <option value="name">Tên A → Z</option>
                  <option value="most">Nhiều ảnh nhất</option>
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

          <div className="mt-3 flex items-center justify-between border-t border-fg/[0.06] pt-2.5 text-xs text-muted">
            <span className="tabular-nums">
              {query.trim() ? `Tìm thấy ${filtered.length} / ${items.length} album` : `${items.length} album đang mở`}
            </span>
            {query.trim() && (
              <button type="button" onClick={() => setQuery("")} className="font-medium underline hover:text-fg">
                Xoá lọc
              </button>
            )}
          </div>
        </div>

        {/* ---------------- ALBUM LIST ---------------- */}
        {filtered.length === 0 ? (
          <div className="mt-12 rounded-3xl border border-fg/12 bg-surface px-6 py-16 text-center">
            <p className="font-serif text-xl italic text-muted">
              {items.length === 0 ? "Chưa có album nào được mở." : `Không tìm thấy album phù hợp với “${query.trim()}”.`}
            </p>
            {query.trim() && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="mt-4 rounded-full bg-accent px-5 py-2 text-xs font-semibold text-accent-fg"
              >
                Xem tất cả album
              </button>
            )}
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

      <footer className="border-t border-fg/[0.08]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-6 text-xs text-muted sm:px-8">
          <span>
            <strong className="font-semibold text-fg/80">Ốc Photography</strong> · lưu giữ khoảnh khắc chân thật
          </span>
          <Link href="/albums" className="transition-colors hover:text-fg">
            Quản trị
          </Link>
        </div>
      </footer>
    </div>
  );
}
