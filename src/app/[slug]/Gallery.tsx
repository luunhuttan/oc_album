"use client";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Heart,
  Link2,
  MessageSquareText,
  Moon,
  Play,
  Share2,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { mediaUrl, proxyMediaUrl, SESSIONS, sessionOf, type AlbumData, type MediaFile } from "@/lib/types";

type Meta = { title: string; subtitle: string; date: string; location: string; note: string };

const PAGE_SIZE = 32;
const QUICK_NOTES = ["Xoá người nền", "Làm sáng da nhẹ", "Chỉnh gọn dáng", "In khổ lớn"];
const nf = new Intl.NumberFormat("vi-VN");
const downloadUrl = (slug: string, id: string) => `/api/download/${id}?a=${encodeURIComponent(slug)}`;

function fallbackImg(e: React.SyntheticEvent<HTMLImageElement>, slug: string, id: string, w: number) {
  const img = e.currentTarget;
  if (img.dataset.fb) return;
  img.dataset.fb = "1";
  img.srcset = "";
  img.src = proxyMediaUrl(slug, id, w);
}

function formatDisplayDate(raw: string) {
  const m = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  return m ? `${m[3].padStart(2, "0")}.${m[2].padStart(2, "0")}.${m[1]}` : raw;
}

function triggerDownloads(slug: string, ids: string[]) {
  ids.forEach((id, i) =>
    setTimeout(() => {
      const a = document.createElement("a");
      a.href = downloadUrl(slug, id);
      a.download = "";
      document.body.appendChild(a);
      a.click();
      a.remove();
    }, i * 900)
  );
}

/* ------------------------------ Gallery ------------------------------ */
export default function Gallery({ slug, meta, data }: { slug: string; meta: Meta; data: AlbumData }) {
  const { files, groups, cover, coverThumb, total } = data;
  const byId = useMemo(() => new Map(files.map((f) => [f.id, f])), [files]);

  const [theme, setTheme] = useState<"dark" | "paper">("dark");
  const [group, setGroup] = useState<string | null>(null); // null = Tất cả
  const [sub, setSub] = useState<string | null>(null);
  const [onlySel, setOnlySel] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [generalNote, setGeneralNote] = useState("");
  const [shared, setShared] = useState<string[] | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [panel, setPanel] = useState(false);
  const [dl, setDl] = useState<{ title: string; ids: string[] } | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const loaded = useRef(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // khởi tạo: theme, lựa chọn, ghi chú, danh sách được chia sẻ, service worker
  useEffect(() => {
    const t = localStorage.getItem("ocp:theme");
    if (t === "paper") setTheme("paper");
    try {
      const raw = JSON.parse(localStorage.getItem(`ocp:sel:${slug}`) || "[]") as string[];
      setSel(new Set(raw.filter((id) => byId.has(id))));
    } catch {}
    try {
      const rawNotes = JSON.parse(localStorage.getItem(`ocp:notes:${slug}`) || "{}") as Record<string, string>;
      const valid: Record<string, string> = {};
      for (const [id, text] of Object.entries(rawNotes)) {
        if (byId.has(id) && typeof text === "string" && text.trim()) valid[id] = text;
      }
      setNotes(valid);
    } catch {}
    const gn = localStorage.getItem(`ocp:gnote:${slug}`);
    if (gn) setGeneralNote(gn);
    const q = new URLSearchParams(location.search).get("sel");
    if (q) setShared(q.split(".").filter((id) => byId.has(id)));
    loaded.current = true;
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, [slug, byId]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0c0b0a" : "#f4f1ea");
    if (loaded.current) localStorage.setItem("ocp:theme", theme);
  }, [theme]);

  useEffect(() => {
    if (loaded.current) localStorage.setItem(`ocp:sel:${slug}`, JSON.stringify([...sel]));
  }, [sel, slug]);

  useEffect(() => {
    if (loaded.current) localStorage.setItem(`ocp:notes:${slug}`, JSON.stringify(notes));
  }, [notes, slug]);

  useEffect(() => {
    if (loaded.current) localStorage.setItem(`ocp:gnote:${slug}`, generalNote);
  }, [generalNote, slug]);

  useEffect(() => {
    setLimit(PAGE_SIZE);
  }, [group, sub, onlySel, shared]);

  const toggle = useCallback((id: string) => {
    setSel((p) => {
      const n = new Set(p);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  }, []);

  const updateNote = useCallback((id: string, text: string) => {
    setNotes((p) => {
      const next = { ...p };
      if (text.trim()) next[id] = text;
      else delete next[id];
      return next;
    });
    if (text.trim()) {
      setSel((p) => (p.has(id) ? p : new Set(p).add(id)));
    }
  }, []);

  const clearSelection = useCallback(() => {
    setSel(new Set());
    setNotes({});
    setGeneralNote("");
  }, []);

  const activeGroup = groups.find((g) => g.key === group);

  const visible = useMemo(() => {
    const shareSet = shared ? new Set(shared) : null;
    return files.filter(
      (f) =>
        (group === null || f.g === group) &&
        (sub === null || f.s === sub) &&
        (!onlySel || sel.has(f.id)) &&
        (!shareSet || shareSet.has(f.id))
    );
  }, [files, group, sub, onlySel, sel, shared]);

  const hasMore = limit < visible.length;
  useEffect(() => {
    if (!hasMore) return;
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) setLimit((n) => Math.min(visible.length, n + PAGE_SIZE));
      },
      { rootMargin: "400px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, limit, visible.length]);

  // gom theo buổi trong 1 lượt duyệt
  const sections = useMemo(() => {
    const buckets: Record<(typeof SESSIONS)[number], MediaFile[]> = { Sáng: [], Trưa: [], Chiều: [], Tối: [] };
    for (const f of visible) buckets[sessionOf(f.t)].push(f);
    return SESSIONS.map((label) => ({ label, items: buckets[label] })).filter((s) => s.items.length);
  }, [visible]);

  const renderedSections = useMemo(() => {
    let rem = limit;
    const out: { label: string; items: MediaFile[]; total: number; start: string; end: string }[] = [];
    for (const { label, items } of sections) {
      if (rem <= 0) break;
      const slice = items.length <= rem ? items : items.slice(0, rem);
      out.push({
        label,
        items: slice,
        total: items.length,
        start: items[0].t.slice(11, 16),
        end: items[items.length - 1].t.slice(11, 16),
      });
      rem -= slice.length;
    }
    return out;
  }, [sections, limit]);

  const indexOf = useMemo(() => new Map(visible.map((f, i) => [f.id, i])), [visible]);
  const openById = useCallback((id: string) => setLightbox(indexOf.get(id) ?? 0), [indexOf]);
  const closeLightbox = useCallback(() => setLightbox(null), []);

  const pickGroup = (k: string | null) => {
    setGroup(k);
    setSub(null);
  };

  const selectedFiles = useMemo(() => files.filter((f) => sel.has(f.id)), [files, sel]);
  const noteCount = useMemo(
    () => selectedFiles.reduce((acc, f) => acc + (notes[f.id]?.trim() ? 1 : 0), 0),
    [selectedFiles, notes]
  );
  const albumUrl = typeof window !== "undefined" ? `${location.origin}/${slug}` : "";
  const noteDot = meta.note ? meta.note.indexOf(". ") : -1;
  const noteLead = noteDot >= 0 ? meta.note.slice(0, noteDot + 1) : meta.note;
  const noteRest = noteDot >= 0 ? meta.note.slice(noteDot + 2) : "";

  return (
    <div className="pb-32">
      {/* ---------------- HERO ---------------- */}
      <header className="relative flex h-[90svh] min-h-[540px] w-full flex-col justify-between overflow-hidden bg-[#0c0b0a] text-white">
        {cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={mediaUrl(slug, cover, 1600, coverThumb)}
            srcSet={`${mediaUrl(slug, cover, 800, coverThumb)} 800w, ${mediaUrl(slug, cover, 1600, coverThumb)} 1600w`}
            sizes="100vw"
            referrerPolicy="no-referrer"
            onError={(e) => fallbackImg(e, slug, cover, 1600)}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            fetchPriority="high"
          />
        )}
        {/* Lớp phủ tối giúp chữ trắng luôn nổi rõ dù đang ở Nền giấy hay Nền tối */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/15 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-3/4 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />

        {/* Top bar */}
        <div className="relative mx-auto flex w-full max-w-[1600px] items-center justify-between gap-3 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-black/30 px-4 py-2 text-xs font-semibold tracking-wide backdrop-blur-md transition-colors hover:border-white/80 hover:bg-black/50"
          >
            <ArrowLeft size={14} /> Tất cả album
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              aria-label="Chia sẻ album"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/30 bg-black/30 backdrop-blur-md transition-colors hover:border-white/80 hover:bg-black/50"
            >
              <Share2 size={14} />
            </button>
            <button
              type="button"
              onClick={() => setTheme(theme === "dark" ? "paper" : "dark")}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/35 bg-black/30 px-4 py-2 text-xs font-semibold tracking-wide backdrop-blur-md transition-colors hover:border-white/80 hover:bg-black/50"
            >
              {theme === "dark" ? <Sun size={13} /> : <Moon size={13} />}
              {theme === "dark" ? "Nền giấy" : "Nền tối"}
            </button>
          </div>
        </div>

        {/* Editorial hero copy */}
        <div className="relative mx-auto w-full max-w-[1600px] px-5 pb-8 sm:px-8 sm:pb-12">
          <div className="max-w-3xl">
            <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.26em] text-white/75">
              <span>Ốc Photography</span>
              <span className="h-px w-8 bg-white/40" />
            </div>
            <p className="mt-2 font-serif text-2xl italic leading-snug text-white/90 sm:text-3xl">{meta.subtitle}</p>
            <h1 className="mt-2 font-serif text-5xl font-medium uppercase leading-[1.03] tracking-[0.04em] text-white sm:text-7xl">
              {meta.title}
            </h1>
            <p className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium tracking-wide text-white/80 sm:text-sm">
              {[formatDisplayDate(meta.date), meta.location, `${nf.format(total)} ảnh`, "xếp theo giờ chụp"]
                .filter(Boolean)
                .map((part, i) => (
                  <span key={i} className="inline-flex items-center gap-2.5">
                    {i > 0 && <span className="h-1 w-1 rounded-full bg-white/45" />}
                    {part}
                  </span>
                ))}
            </p>
          </div>

          <div className="mt-7 flex items-center justify-between">
            <a
              href="#grid"
              className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-semibold tracking-wide text-[#12100e] shadow-lg transition-transform hover:scale-[1.02]"
            >
              Xem bộ ảnh <ChevronDown size={15} />
            </a>
          </div>
        </div>
      </header>

      {/* ---------------- TABS ---------------- */}
      <div id="grid" className="sticky top-0 z-30 border-b border-fg/[0.08] bg-bg/95">
        <div className="mx-auto max-w-[1600px]">
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto whitespace-nowrap px-5 py-3 sm:px-8">
            <Pill active={group === null && !onlySel} onClick={() => { pickGroup(null); setOnlySel(false); }}>
              Tất cả <Num>{total}</Num>
            </Pill>
            {groups
              .filter(() => groups.length > 1 || groups[0]?.key !== "")
              .map((g) => (
                <Pill key={g.key || "root"} active={group === g.key} onClick={() => pickGroup(g.key)}>
                  {g.name} <Num>{g.count}</Num>
                </Pill>
              ))}
            <Pill active={onlySel} onClick={() => setOnlySel((v) => !v)}>
              <Heart size={13} className={onlySel ? "fill-current" : "text-rose-500"} /> Đã chọn <Num>{sel.size}</Num>
            </Pill>
          </div>
          {activeGroup && activeGroup.subs.length > 0 && (
            <div className="no-scrollbar flex gap-2 overflow-x-auto whitespace-nowrap border-t border-fg/[0.06] px-5 py-2.5 sm:px-8">
              <Pill small active={sub === null} onClick={() => setSub(null)}>
                Tất cả <Num>{activeGroup.count}</Num>
              </Pill>
              {activeGroup.subs.map((s) => (
                <Pill small key={s.key} active={sub === s.key} onClick={() => setSub(s.key)}>
                  {s.name} <Num>{s.count}</Num>
                </Pill>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-[1600px]">
        {/* ---------------- NOTE ---------------- */}
        {meta.note && (
          <div className="px-5 pb-4 pt-6 sm:px-8">
            <p className="max-w-3xl border-l-2 border-fg/20 pl-4 text-sm leading-relaxed text-muted">
              <strong className="font-semibold text-fg">{noteLead}</strong>
              {noteRest ? ` ${noteRest}` : null}
            </p>
          </div>
        )}

        {shared && (
          <div className="mx-5 mb-5 mt-3 flex flex-wrap items-center gap-2.5 rounded-2xl border border-fg/15 bg-surface px-4 py-3 text-sm sm:mx-8">
            <span className="flex-1 text-fg/85">Danh sách được chia sẻ · <b>{shared.length}</b> ảnh</span>
            <button
              className="rounded-full bg-accent px-4 py-1.5 text-xs font-semibold text-accent-fg"
              onClick={() => setSel((p) => new Set([...p, ...shared]))}
            >
              Thêm vào ảnh đã chọn
            </button>
            <button className="rounded-full border border-fg/25 px-4 py-1.5 text-xs font-semibold" onClick={() => setShared(null)}>
              Xem cả album
            </button>
          </div>
        )}

        {/* ---------------- SESSIONS + MASONRY ---------------- */}
        <main className="px-1 pt-2 sm:px-4">
          {renderedSections.map(({ label, items, total: secTotal, start, end }) => (
            <section
              key={label}
              className="pt-7 first:pt-4"
              style={{ contentVisibility: "auto", containIntrinsicSize: "auto 900px" }}
            >
              <div className="mb-3.5 flex items-center gap-3 px-4 sm:px-4">
                <h2 className="shrink-0 text-xs font-extrabold uppercase tracking-[0.18em]">Buổi {label}</h2>
                <span className="shrink-0 rounded-full border border-fg/12 bg-surface px-2.5 py-0.5 text-[11px] tabular-nums text-muted">
                  {start} – {end}
                </span>
                <div className="h-px flex-1 bg-fg/10" />
                <span className="shrink-0 text-xs tabular-nums text-muted">{nf.format(secTotal)} ảnh</span>
              </div>
              <Masonry slug={slug} items={items} sel={sel} notes={notes} onToggle={toggle} onOpen={openById} />
            </section>
          ))}
          {hasMore && (
            <div ref={sentinelRef} className="flex justify-center py-10">
              <button
                onClick={() => setLimit((n) => Math.min(visible.length, n + PAGE_SIZE))}
                className="rounded-full border border-fg/20 bg-surface px-6 py-2.5 text-xs font-semibold text-muted transition-colors hover:border-fg/50 hover:text-fg"
              >
                Xem thêm {nf.format(visible.length - limit)} ảnh
              </button>
            </div>
          )}
          {!sections.length && (
            <div className="mx-4 my-14 rounded-3xl border border-fg/12 bg-surface px-6 py-16 text-center">
              <p className="font-serif text-xl italic text-muted">
                {onlySel ? "Bạn chưa chọn ảnh nào. Bấm ♡ trên ảnh để chọn chỉnh." : "Chưa có ảnh trong mục này."}
              </p>
            </div>
          )}
        </main>
      </div>

      {/* ---------------- FLOATING BOTTOM DOCK ---------------- */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2">
        <div className="pointer-events-auto mx-auto flex max-w-md items-center gap-1.5 rounded-full border border-fg/15 bg-surface/95 p-1.5 shadow-[0_14px_40px_-8px_rgba(0,0,0,0.45)]">
          <button
            onClick={() => setPanel(true)}
            className="flex flex-[1.2] items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 py-3 text-sm font-semibold transition-colors hover:bg-fg/[0.06]"
          >
            <Heart size={16} className={sel.size ? "fill-rose-500 text-rose-500" : "text-muted"} />
            {sel.size ? (
              <span className="tabular-nums">
                Chọn chỉnh ({nf.format(sel.size)}){noteCount ? ` · ${noteCount} note` : ""}
              </span>
            ) : (
              "Chọn chỉnh & note"
            )}
          </button>
          <button
            onClick={() => setDl({ title: "Tải cả album", ids: files.map((f) => f.id) })}
            className="flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-accent px-5 py-3 text-sm font-semibold text-accent-fg transition-opacity hover:opacity-90"
          >
            <Download size={16} /> Tải album
          </button>
        </div>
      </div>

      {/* ---------------- OVERLAYS ---------------- */}
      {lightbox !== null && visible[lightbox] && (
        <Lightbox
          slug={slug}
          items={visible}
          index={lightbox}
          setIndex={setLightbox}
          sel={sel}
          note={notes[visible[lightbox].id] || ""}
          onChangeNote={updateNote}
          onToggle={toggle}
          onClose={closeLightbox}
        />
      )}

      {panel && (
        <SelectedPanel
          title={meta.title}
          files={selectedFiles}
          groups={groups}
          notes={notes}
          generalNote={generalNote}
          onChangeNote={updateNote}
          onChangeGeneralNote={setGeneralNote}
          onClose={() => setPanel(false)}
          onToggle={toggle}
          onClear={clearSelection}
          onDownload={(ids) => setDl({ title: "Tải ảnh đã chọn", ids })}
          onShareAlbum={() => setShareOpen(true)}
          onOpen={(id) => {
            setPanel(false);
            setOnlySel(true);
            setGroup(null);
            setSub(null);
            setTimeout(() => setLightbox(files.filter((f) => sel.has(f.id)).findIndex((f) => f.id === id)), 0);
          }}
          slug={slug}
        />
      )}

      {dl && <DownloadModal slug={slug} title={dl.title} ids={dl.ids} byId={byId} onClose={() => setDl(null)} />}
      {shareOpen && <ShareModal url={albumUrl} title={meta.title} onClose={() => setShareOpen(false)} />}
    </div>
  );
}

/* ------------------------------ UI bits ------------------------------ */
function Pill({
  active,
  onClick,
  children,
  small,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  small?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex shrink-0 items-center gap-1.5 rounded-full border font-semibold transition-all ${
        small ? "px-3.5 py-1.5 text-xs" : "px-4 py-2 text-[13px]"
      } ${
        active
          ? "border-accent bg-accent text-accent-fg shadow-sm"
          : "border-fg/15 bg-surface/60 text-fg/85 hover:border-fg/40 hover:text-fg"
      }`}
    >
      {children}
    </button>
  );
}
const Num = ({ children }: { children: React.ReactNode }) => (
  <span className="font-medium tabular-nums opacity-55">{children}</span>
);

function useCols() {
  const [cols, setCols] = useState(3);
  useEffect(() => {
    const sm = window.matchMedia("(min-width: 640px)");
    const lg = window.matchMedia("(min-width: 1024px)");
    const update = () => setCols(lg.matches ? 5 : sm.matches ? 4 : 3);
    update();
    sm.addEventListener("change", update);
    lg.addEventListener("change", update);
    return () => {
      sm.removeEventListener("change", update);
      lg.removeEventListener("change", update);
    };
  }, []);
  return cols;
}

const PhotoTile = memo(function PhotoTile({
  slug,
  file: f,
  selected: on,
  hasNote,
  onToggle,
  onOpen,
}: {
  slug: string;
  file: MediaFile;
  selected: boolean;
  hasNote: boolean;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  return (
    <div
      className={`relative overflow-hidden rounded-[3px] bg-fg/[0.07] ${
        on ? "ring-2 ring-inset ring-rose-500/80" : ""
      }`}
      style={{ aspectRatio: `${f.w} / ${f.h}`, contain: "layout paint" }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={mediaUrl(slug, f.id, 400, f.u)}
        referrerPolicy="no-referrer"
        onError={(e) => fallbackImg(e, slug, f.id, 400)}
        alt={f.name}
        loading="lazy"
        decoding="async"
        fetchPriority="low"
        onClick={() => onOpen(f.id)}
        className="h-full w-full cursor-pointer object-cover"
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/45 to-transparent" />
      {f.type === "video" && (
        <span className="pointer-events-none absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-0.5 text-[11px] font-medium text-white">
          <Play size={10} className="fill-current" /> Video
        </span>
      )}
      <button
        aria-label={on ? "Bỏ chọn" : "Chọn ảnh"}
        onClick={() => onToggle(f.id)}
        className={`absolute bottom-2 left-2 flex h-9 w-9 items-center justify-center rounded-full transition-transform active:scale-90 ${
          on ? "bg-black/65 text-rose-500" : "bg-black/35 text-white/95 hover:bg-black/55"
        }`}
      >
        <Heart size={19} strokeWidth={2} className={on ? "fill-rose-500 text-rose-500" : ""} />
      </button>
      {hasNote && (
        <button
          aria-label="Xem ghi chú chỉnh ảnh"
          onClick={() => onOpen(f.id)}
          className="absolute bottom-2.5 right-2 flex items-center gap-1 rounded-full bg-black/75 px-2.5 py-1 text-[11px] font-semibold text-amber-300"
        >
          <MessageSquareText size={11} /> Note
        </button>
      )}
    </div>
  );
});

function Masonry({
  slug,
  items,
  sel,
  notes,
  onToggle,
  onOpen,
}: {
  slug: string;
  items: MediaFile[];
  sel: Set<string>;
  notes: Record<string, string>;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  const cols = useCols();
  const columns = useMemo(() => {
    const c: MediaFile[][] = Array.from({ length: cols }, () => []);
    const hs = new Array(cols).fill(0);
    for (const f of items) {
      const i = hs.indexOf(Math.min(...hs));
      c[i].push(f);
      hs[i] += f.h / f.w;
    }
    return c;
  }, [items, cols]);

  return (
    <div className="flex gap-1 sm:gap-1.5">
      {columns.map((col, ci) => (
        <div key={ci} className="flex min-w-0 flex-1 flex-col gap-1 sm:gap-1.5">
          {col.map((f) => (
            <PhotoTile
              key={f.id}
              slug={slug}
              file={f}
              selected={sel.has(f.id)}
              hasNote={sel.has(f.id) && Boolean(notes[f.id]?.trim())}
              onToggle={onToggle}
              onOpen={onOpen}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/* ------------------------------ Lightbox ------------------------------ */
function Lightbox({
  slug,
  items,
  index,
  setIndex,
  sel,
  note,
  onChangeNote,
  onToggle,
  onClose,
}: {
  slug: string;
  items: MediaFile[];
  index: number;
  setIndex: React.Dispatch<React.SetStateAction<number | null>>;
  sel: Set<string>;
  note: string;
  onChangeNote: (id: string, text: string) => void;
  onToggle: (id: string) => void;
  onClose: () => void;
}) {
  const f = items[index];
  const touch = useRef<number | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [editingNote, setEditingNote] = useState(false);

  const prev = useCallback(() => setIndex((i) => (i === null ? null : (i - 1 + items.length) % items.length)), [items.length, setIndex]);
  const next = useCallback(() => setIndex((i) => (i === null ? null : (i + 1) % items.length)), [items.length, setIndex]);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  useEffect(() => {
    setEditingNote(false);
  }, [f.id]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") {
        if (e.key === "Escape") setEditingNote(false);
        return;
      }
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") prev();
      if (e.key === "ArrowRight") next();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose, prev, next]);

  useEffect(() => {
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) setLoadedId(f.id);
    if (items.length <= 1) return;
    for (const offset of [1, -1]) {
      const neighbor = items[(index + offset + items.length) % items.length];
      if (neighbor?.type === "image") {
        const img = new Image();
        img.referrerPolicy = "no-referrer";
        img.src = mediaUrl(slug, neighbor.id, 1600, neighbor.u);
      }
    }
  }, [f.id, index, items, slug]);

  const appendChip = (chip: string) => {
    const cur = note.trim();
    if (cur.toLowerCase().includes(chip.toLowerCase())) return;
    onChangeNote(f.id, cur ? `${cur}, ${chip.toLowerCase()}` : chip);
  };

  const on = sel.has(f.id);
  const ready = loadedId === f.id;
  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex flex-col bg-[#080807]/98 text-white backdrop-blur-md"
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touch.current === null || editingNote) return;
        const dx = e.changedTouches[0].clientX - touch.current;
        touch.current = null;
        if (Math.abs(dx) > 50) dx > 0 ? prev() : next();
      }}
    >
      <div className="flex items-center justify-between px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
        <div className="flex items-center gap-2.5 text-xs text-white/70">
          <span className="font-semibold tabular-nums text-white">
            {index + 1} / {items.length}
          </span>
          <span className="h-1 w-1 rounded-full bg-white/30" />
          <span className="tabular-nums">{f.t.slice(11, 16)}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            aria-label="Ghi chú chỉnh ảnh"
            onClick={() => setEditingNote((v) => !v)}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors ${
              note.trim() || editingNote
                ? "bg-amber-300 text-[#12100e]"
                : "border border-white/20 bg-white/5 text-white hover:bg-white/15"
            }`}
          >
            <MessageSquareText size={14} /> {note.trim() ? "Sửa note" : "Ghi chú"}
          </button>
          <button
            aria-label="Chọn"
            onClick={() => onToggle(f.id)}
            className="flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/10"
          >
            <Heart size={22} className={on ? "fill-rose-500 text-rose-500" : ""} />
          </button>
          <a
            aria-label="Tải về"
            href={downloadUrl(slug, f.id)}
            download
            className="flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/10"
          >
            <Download size={21} />
          </a>
          <button
            aria-label="Đóng"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/10"
          >
            <X size={24} />
          </button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 sm:px-14">
        {f.type === "video" ? (
          <iframe
            key={f.id}
            src={`https://drive.google.com/file/d/${f.id}/preview`}
            allow="autoplay; fullscreen"
            allowFullScreen
            className="h-full max-h-[80svh] w-full max-w-4xl rounded-xl border-0"
          />
        ) : (
          <div className="relative flex h-full w-full items-center justify-center">
            {!ready && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={mediaUrl(slug, f.id, 400, f.u)}
                referrerPolicy="no-referrer"
                onError={(e) => fallbackImg(e, slug, f.id, 400)}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute max-h-full max-w-full select-none object-contain"
              />
            )}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              key={f.id}
              src={mediaUrl(slug, f.id, 1600, f.u)}
              referrerPolicy="no-referrer"
              fetchPriority="high"
              onError={(e) => fallbackImg(e, slug, f.id, 1600)}
              alt={f.name}
              onLoad={() => setLoadedId(f.id)}
              className={`relative max-h-full max-w-full select-none object-contain transition-opacity duration-200 ${
                ready ? "opacity-100" : "opacity-0"
              }`}
              draggable={false}
            />
          </div>
        )}
        <button
          aria-label="Trước"
          onClick={prev}
          className="absolute left-3 hidden h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/50 backdrop-blur-md transition-colors hover:bg-white/15 md:flex"
        >
          <ChevronLeft size={24} />
        </button>
        <button
          aria-label="Sau"
          onClick={next}
          className="absolute right-3 hidden h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/50 backdrop-blur-md transition-colors hover:bg-white/15 md:flex"
        >
          <ChevronRight size={24} />
        </button>
      </div>

      <div className="space-y-2.5 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 text-sm sm:px-6">
        {editingNote ? (
          <div className="mx-auto max-w-2xl space-y-2">
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto whitespace-nowrap">
              {QUICK_NOTES.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => appendChip(chip)}
                  className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-medium text-white/85 hover:bg-white/20"
                >
                  + {chip}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setEditingNote(false);
              }}
              className="flex gap-2"
            >
              <input
                autoFocus
                type="text"
                value={note}
                onChange={(e) => onChangeNote(f.id, e.target.value)}
                placeholder="Ghi chú chỉnh ảnh này (vd: xoá người sau, làm sáng da)..."
                className="min-w-0 flex-1 rounded-full border border-white/30 bg-white/10 px-4 py-2.5 text-sm text-white outline-none placeholder:text-white/45 focus:border-white"
              />
              <button type="submit" className="shrink-0 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-[#12100e]">
                Xong
              </button>
            </form>
          </div>
        ) : note.trim() ? (
          <button
            type="button"
            onClick={() => setEditingNote(true)}
            className="mx-auto flex max-w-2xl items-center gap-2 rounded-full border border-amber-300/30 bg-amber-300/10 px-4 py-1.5 text-left text-xs text-amber-200 transition-colors hover:bg-amber-300/20"
          >
            <MessageSquareText size={13} className="shrink-0" />
            <span className="truncate">{note}</span>
          </button>
        ) : null}

        <div className="flex items-center justify-between gap-3 text-xs text-white/55">
          <span className="truncate font-mono">{f.name}</span>
          {f.type === "video" && (
            <a
              href={downloadUrl(slug, f.id)}
              download
              className="flex shrink-0 items-center gap-2 rounded-full bg-white px-4 py-2 font-sans text-xs font-semibold text-[#12100e]"
            >
              <Download size={14} /> Tải video gốc
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ Modal shell ------------------------------ */
function Sheet({ title, onClose, children, full }: { title: string; onClose: () => void; children: React.ReactNode; full?: boolean }) {
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);
  return (
    <div
      className="animate-fade-in fixed inset-0 z-[60] flex items-end justify-center bg-black/65 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`animate-slide-up flex w-full max-w-2xl flex-col border border-fg/10 bg-surface text-fg shadow-2xl ${
          full ? "h-full sm:h-[90svh] sm:rounded-3xl" : "max-h-[90svh] rounded-t-3xl sm:rounded-3xl"
        }`}
      >
        <div className="flex items-center justify-between border-b border-fg/[0.08] px-5 py-4">
          <h3 className="text-base font-bold tracking-tight">{title}</h3>
          <button
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-fg/10 hover:text-fg"
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ------------------------------ Selected panel ------------------------------ */
function SelectedPanel({
  title,
  files,
  groups,
  notes,
  generalNote,
  onChangeNote,
  onChangeGeneralNote,
  onClose,
  onToggle,
  onClear,
  onDownload,
  onShareAlbum,
  onOpen,
  slug,
}: {
  title: string;
  files: MediaFile[];
  groups: AlbumData["groups"];
  notes: Record<string, string>;
  generalNote: string;
  onChangeNote: (id: string, text: string) => void;
  onChangeGeneralNote: (text: string) => void;
  onClose: () => void;
  onToggle: (id: string) => void;
  onClear: () => void;
  onDownload: (ids: string[]) => void;
  onShareAlbum: () => void;
  onOpen: (id: string) => void;
  slug: string;
}) {
  const [g, setG] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedList, setCopiedList] = useState(false);
  const shown = g === null ? files : files.filter((f) => f.g === g);

  function buildSummaryText() {
    const url = `${location.origin}/${slug}?sel=${files.map((f) => f.id).join(".")}`;
    const lines = [`Album: ${title}`, `Đã chọn chỉnh: ${files.length} ảnh`];
    if (generalNote.trim()) lines.push(`Ghi chú chung: ${generalNote.trim()}`);
    lines.push("");
    files.forEach((f, i) => {
      const n = notes[f.id]?.trim();
      lines.push(n ? `${i + 1}. ${f.name} — ${n}` : `${i + 1}. ${f.name}`);
    });
    lines.push("", `Link xem nhanh: ${url}`);
    return lines.join("\n");
  }

  async function copySummaryForPhotographer() {
    await navigator.clipboard.writeText(buildSummaryText()).catch(() => {});
    setCopiedList(true);
    setTimeout(() => setCopiedList(false), 2500);
  }

  async function shareSelection() {
    const url = `${location.origin}/${slug}?sel=${files.map((f) => f.id).join(".")}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `Ảnh chọn chỉnh · ${title}`, text: buildSummaryText(), url });
        return;
      } catch {}
    }
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  return (
    <Sheet title={`Ảnh đã chọn chỉnh (${files.length})`} onClose={onClose} full>
      {files.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center text-muted">
          <span className="flex h-14 w-14 items-center justify-center rounded-full border border-fg/15 bg-bg">
            <Heart size={24} />
          </span>
          <p className="max-w-sm text-sm leading-relaxed">
            Bấm ♡ trên ảnh cần chỉnh sửa (hoặc mở ảnh để ghi chú trực tiếp), sau đó quay lại đây để chép danh sách & ghi chú gửi Ốc.
          </p>
          <button onClick={onClose} className="mt-2 rounded-full bg-accent px-6 py-2.5 text-sm font-semibold text-accent-fg">
            Tiếp tục chọn ảnh
          </button>
        </div>
      ) : (
        <>
          <div className="no-scrollbar flex gap-2 overflow-x-auto whitespace-nowrap px-5 py-3">
            <Pill small active={g === null} onClick={() => setG(null)}>
              Tất cả <Num>{files.length}</Num>
            </Pill>
            {groups
              .filter((x) => files.some((f) => f.g === x.key))
              .map((x) => (
                <Pill small key={x.key || "root"} active={g === x.key} onClick={() => setG(x.key)}>
                  {x.name} <Num>{files.filter((f) => f.g === x.key).length}</Num>
                </Pill>
              ))}
          </div>

          <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-5 pb-4">
            {shown.map((f, idx) => (
              <div key={f.id} className="flex items-start gap-3 rounded-2xl border border-fg/10 bg-bg/60 p-2.5">
                <button
                  type="button"
                  onClick={() => onOpen(f.id)}
                  className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-fg/10"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={mediaUrl(slug, f.id, 400, f.u)}
                    referrerPolicy="no-referrer"
                    onError={(e) => fallbackImg(e, slug, f.id, 400)}
                    alt={f.name}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute left-1.5 top-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white">
                    #{idx + 1}
                  </span>
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-xs text-muted">{f.name}</span>
                    <button
                      onClick={() => onToggle(f.id)}
                      aria-label="Bỏ chọn"
                      className="shrink-0 rounded-full p-1 text-rose-500 transition-colors hover:bg-fg/10"
                    >
                      <Heart size={17} className="fill-rose-500" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={notes[f.id] || ""}
                    onChange={(e) => onChangeNote(f.id, e.target.value)}
                    placeholder="Ghi chú chỉnh ảnh này (vd: xoá người nền, sáng da nhẹ)..."
                    className="mt-1.5 w-full rounded-xl border border-fg/15 bg-surface px-3 py-2 text-xs outline-none placeholder:text-muted/60 focus:border-fg/50"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-3 border-t border-fg/10 bg-surface px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3.5">
            <input
              type="text"
              value={generalNote}
              onChange={(e) => onChangeGeneralNote(e.target.value)}
              placeholder="Ghi chú chung cho Ốc (vd: giữ tone ấm tự nhiên, in khung 60×90...)"
              className="w-full rounded-xl border border-fg/15 bg-bg/70 px-3.5 py-2.5 text-xs outline-none placeholder:text-muted/65 focus:border-fg/50"
            />
            <div className="flex gap-2">
              <button
                onClick={copySummaryForPhotographer}
                className="flex flex-1 items-center justify-center gap-2 rounded-full bg-accent py-3 text-sm font-semibold text-accent-fg transition-opacity hover:opacity-90"
              >
                {copiedList ? <Check size={16} /> : <Copy size={16} />}{" "}
                {copiedList ? "Đã chép gửi Ốc" : "Chép danh sách & note gửi Ốc"}
              </button>
              <button
                onClick={() => onDownload(shown.map((f) => f.id))}
                className="flex items-center gap-1.5 rounded-full border border-fg/25 px-4 py-3 text-sm font-semibold transition-colors hover:border-fg"
              >
                <Download size={16} /> Tải ({shown.length})
              </button>
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-xs text-muted">
              <div className="flex gap-4">
                <button onClick={shareSelection} className="inline-flex items-center gap-1 underline hover:text-fg">
                  {copiedLink ? <Check size={13} /> : <Share2 size={13} />} {copiedLink ? "Đã chép link" : "Chia sẻ link chọn"}
                </button>
                <button onClick={onShareAlbum} className="underline hover:text-fg">Mã QR album</button>
              </div>
              <button onClick={onClear} className="flex items-center gap-1 underline hover:text-red-400">
                <Trash2 size={13} /> Xoá lựa chọn
              </button>
            </div>
          </div>
        </>
      )}
    </Sheet>
  );
}

/* ------------------------------ Download (batch) ------------------------------ */
function DownloadModal({
  slug,
  title,
  ids,
  byId,
  onClose,
}: {
  slug: string;
  title: string;
  ids: string[];
  byId: Map<string, MediaFile>;
  onClose: () => void;
}) {
  const [size, setSize] = useState(10);
  const [done, setDone] = useState<Set<number>>(new Set());
  const batches = useMemo(() => {
    const out: string[][] = [];
    for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
    return out;
  }, [ids, size]);
  const nextIdx = batches.findIndex((_, i) => !done.has(i));

  const run = (i: number) => {
    triggerDownloads(slug, batches[i]);
    setDone((p) => new Set(p).add(i));
  };

  return (
    <Sheet title={title} onClose={onClose}>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <p className="text-xs leading-relaxed text-muted">
          {nf.format(ids.length)} file được chia thành từng đợt nhỏ để tải ổn định. Nếu trình duyệt hỏi “cho phép tải nhiều file”, hãy chọn <b className="text-fg">Cho phép</b>.
        </p>
        <div className="my-4 flex items-center gap-2 text-xs text-muted">
          Mỗi đợt:
          {[5, 10].map((n) => (
            <button
              key={n}
              onClick={() => {
                setSize(n);
                setDone(new Set());
              }}
              className={`rounded-full border px-4 py-1.5 font-semibold transition-colors ${
                size === n ? "border-accent bg-accent text-accent-fg" : "border-fg/20 text-fg hover:border-fg/50"
              }`}
            >
              {n} file
            </button>
          ))}
        </div>
        {nextIdx >= 0 && (
          <button
            onClick={() => run(nextIdx)}
            className="mb-4 flex w-full items-center justify-center gap-2 rounded-full bg-accent py-3 text-sm font-semibold text-accent-fg"
          >
            <Download size={16} /> Tải đợt {nextIdx + 1}/{batches.length}
          </button>
        )}
        <ul className="space-y-2">
          {batches.map((b, i) => (
            <li key={i} className="flex items-center justify-between rounded-2xl border border-fg/10 bg-bg/60 px-4 py-3 text-sm">
              <span>
                <span className="font-semibold">Đợt {i + 1}</span> · ảnh {i * size + 1}–{i * size + b.length}
                <span className="block max-w-[14rem] truncate font-mono text-[11px] text-muted">{byId.get(b[0])?.name}…</span>
              </span>
              <button
                onClick={() => run(i)}
                className="flex items-center gap-1.5 rounded-full border border-fg/25 px-3.5 py-1.5 text-xs font-semibold transition-colors hover:border-fg"
              >
                {done.has(i) ? <Check size={14} /> : <Download size={14} />} {done.has(i) ? "Tải lại" : "Tải"}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}

/* ------------------------------ Share + QR ------------------------------ */
function ShareModal({ url, title, onClose }: { url: string; title: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Sheet title="Chia sẻ album" onClose={onClose}>
      <div className="flex flex-col items-center gap-4 px-5 py-6">
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-black/5">
          <QRCodeSVG value={url} size={200} />
        </div>
        <p className="break-all text-center font-mono text-xs text-muted">{url}</p>
        <div className="flex gap-2.5">
          <button
            onClick={async () => {
              await navigator.clipboard.writeText(url).catch(() => {});
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="flex items-center gap-2 rounded-full border border-fg/25 px-5 py-2.5 text-sm font-semibold transition-colors hover:border-fg"
          >
            {copied ? <Check size={16} /> : <Link2 size={16} />} {copied ? "Đã chép" : "Chép link"}
          </button>
          {typeof navigator !== "undefined" && "share" in navigator && (
            <button
              onClick={() => navigator.share({ title, url }).catch(() => {})}
              className="flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-fg"
            >
              <Share2 size={16} /> Chia sẻ
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
}
