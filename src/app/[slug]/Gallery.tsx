"use client";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Heart,
  Link2,
  MessageSquareText,
  MoreHorizontal,
  MoreVertical,
  Play,
  Share,
  Share2,
  Smartphone,
  SquarePlus,
  Trash2,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { mediaUrl, proxyMediaUrl, SESSIONS, sessionOf, type AlbumData, type MediaFile } from "@/lib/types";

type Meta = { title: string; subtitle: string; date: string; location: string; note: string };

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type InstallEnv = "inapp-ios" | "inapp-android" | "ios-safari" | "ios-other" | "android" | "desktop";

function detectInstallEnv(): InstallEnv {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent || "";
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isInApp = /Zalo|FBAN|FBAV|FBIOS|Messenger|Line|Instagram|TikTok/i.test(ua);

  if (isInApp) return isIOS ? "inapp-ios" : "inapp-android";
  if (isIOS) return /CriOS|FxiOS|EdgiOS|OPiOS|coc_coc_browser/i.test(ua) ? "ios-other" : "ios-safari";
  if (isAndroid) return "android";
  return "desktop";
}

const PAGE_SIZE = 32;
const QUICK_NOTES = ["Xoá người nền", "Làm sáng da nhẹ", "Chỉnh gọn dáng", "In khổ lớn"];
const MAX_DECODED_CACHE = 24;
const SLIDE_GAP = 24;
const SLIDE_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const nf = new Intl.NumberFormat("vi-VN");
const downloadUrl = (slug: string, id: string) => `/api/download/${id}?a=${encodeURIComponent(slug)}`;

// Giữ bitmap ảnh đã giải mã gần đây trong bộ nhớ để chuyển ảnh 0ms không giật khung hình
const decodedImages = new Map<string, HTMLImageElement>();

function markDecoded(url: string, img: HTMLImageElement) {
  decodedImages.delete(url);
  decodedImages.set(url, img);
  if (decodedImages.size > MAX_DECODED_CACHE) {
    const oldest = decodedImages.keys().next().value;
    if (oldest) decodedImages.delete(oldest);
  }
}

function preloadDecoded(url: string) {
  if (decodedImages.has(url)) return;
  const img = new Image();
  img.referrerPolicy = "no-referrer";
  img.decoding = "async";
  img.src = url;
  const finish = () => markDecoded(url, img);
  if (typeof img.decode === "function") {
    img.decode().then(finish).catch(() => {
      if (img.complete && img.naturalWidth > 0) finish();
    });
  } else {
    img.onload = finish;
  }
}

function useLockBodyScroll() {
  useEffect(() => {
    const body = document.body;
    const scrollbarW = window.innerWidth - document.documentElement.clientWidth;
    const prevOverflow = body.style.overflow;
    const prevPad = body.style.paddingRight;
    body.style.overflow = "hidden";
    if (scrollbarW > 0) body.style.paddingRight = `${scrollbarW}px`;
    return () => {
      body.style.overflow = prevOverflow;
      body.style.paddingRight = prevPad;
    };
  }, []);
}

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
  const [installOpen, setInstallOpen] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const installPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const loaded = useRef(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Phát hiện đã mở từ shortcut màn hình chính hoặc Chrome cho phép cài 1 chạm
  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    if (standalone) setIsStandalone(true);

    const onPrompt = (e: Event) => {
      e.preventDefault();
      installPromptRef.current = e as BeforeInstallPromptEvent;
    };
    const onInstalled = () => {
      installPromptRef.current = null;
      setIsStandalone(true);
      setInstallOpen(false);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    const prompt = installPromptRef.current;
    if (prompt) {
      try {
        await prompt.prompt();
        const { outcome } = await prompt.userChoice;
        installPromptRef.current = null;
        if (outcome === "accepted") setIsStandalone(true);
        return;
      } catch {
        installPromptRef.current = null;
      }
    }
    setInstallOpen(true);
  };

  // khởi tạo: lựa chọn, ghi chú, danh sách được chia sẻ, service worker
  useEffect(() => {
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
        {/* Lớp phủ tối giúp chữ trắng luôn nổi rõ */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/15 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-3/4 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />

        {/* Top bar */}
        <div className="relative mx-auto flex w-full max-w-[1600px] items-center justify-between gap-3 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-8">
          <a
            href="https://ocphotography.vn/"
            className="text-sm font-bold tracking-[0.04em] text-white/95 transition-opacity hover:opacity-75 sm:text-base"
          >
            Ốc Photography
          </a>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              aria-label="Chia sẻ album"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/30 bg-black/30 backdrop-blur-md transition-colors hover:border-white/80 hover:bg-black/50"
            >
              <Share2 size={14} />
            </button>
            {!isStandalone && (
              <button
                type="button"
                onClick={handleInstallClick}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/35 bg-black/30 px-3.5 py-2 text-xs font-semibold tracking-wide backdrop-blur-md transition-colors hover:border-white/80 hover:bg-black/50"
              >
                <Smartphone size={13} />
                Lưu ra màn hình
              </button>
            )}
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
      {lightbox !== null && visible.length > 0 && (
        <Lightbox
          slug={slug}
          items={visible}
          initialIndex={Math.min(lightbox, visible.length - 1)}
          sel={sel}
          notes={notes}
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
      {installOpen && <InstallModal url={albumUrl} title={meta.title} onClose={() => setInstallOpen(false)} />}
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
      className={`flex shrink-0 items-center gap-1.5 rounded-full border font-semibold transition-colors ${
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
        onPointerDown={f.type === "image" ? () => preloadDecoded(mediaUrl(slug, f.id, 1600, f.u)) : undefined}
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
          onPointerDown={f.type === "image" ? () => preloadDecoded(mediaUrl(slug, f.id, 1600, f.u)) : undefined}
          onClick={() => onOpen(f.id)}
          className="absolute bottom-2.5 right-2 flex items-center gap-1 rounded-full bg-black/75 px-2.5 py-1 text-[11px] font-semibold text-amber-300"
        >
          <MessageSquareText size={11} /> Note
        </button>
      )}
    </div>
  );
});

const Masonry = memo(function Masonry({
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
});

/* ------------------------------ Lightbox ------------------------------ */
const SlideMedia = memo(function SlideMedia({
  slug,
  file,
  active,
}: {
  slug: string;
  file: MediaFile;
  active: boolean;
}) {
  const fullUrl = mediaUrl(slug, file.id, 1600, file.u);
  const thumbUrl = mediaUrl(slug, file.id, 400, file.u);
  const initiallyReady = file.type === "image" && decodedImages.has(fullUrl);
  const [ready, setReady] = useState(initiallyReady);
  const [hideThumb, setHideThumb] = useState(initiallyReady);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (file.type !== "image" || ready) return;
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      if (!img.dataset.fb) markDecoded(fullUrl, img);
      setReady(true);
    }
  }, [file.type, fullUrl, ready]);

  useEffect(() => {
    if (!ready || hideThumb) return;
    const id = window.setTimeout(() => setHideThumb(true), 170);
    return () => window.clearTimeout(id);
  }, [ready, hideThumb]);

  if (file.type === "video") {
    return active ? (
      <iframe
        key={file.id}
        src={`https://drive.google.com/file/d/${file.id}/preview`}
        allow="autoplay; fullscreen"
        allowFullScreen
        className="h-full max-h-[80svh] w-full max-w-4xl rounded-xl border-0"
      />
    ) : (
      <div className="relative h-full w-full">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={thumbUrl}
          referrerPolicy="no-referrer"
          onError={(e) => fallbackImg(e, slug, file.id, 400)}
          alt=""
          decoding="async"
          className="absolute inset-0 h-full w-full select-none object-contain opacity-75"
          draggable={false}
        />
        <span className="pointer-events-none absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/70 text-white">
          <Play size={22} className="ml-0.5 fill-current" />
        </span>
      </div>
    );
  }

  const handleLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    const commit = () => {
      if (!img.dataset.fb) markDecoded(fullUrl, img);
      setReady(true);
    };
    if (typeof img.decode === "function") {
      img.decode().then(commit).catch(commit);
    } else {
      commit();
    }
  };

  return (
    <div className="relative h-full w-full">
      {!hideThumb && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={thumbUrl}
          referrerPolicy="no-referrer"
          onError={(e) => fallbackImg(e, slug, file.id, 400)}
          alt=""
          aria-hidden="true"
          decoding="async"
          className="pointer-events-none absolute inset-0 h-full w-full select-none object-contain"
          draggable={false}
        />
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={fullUrl}
        referrerPolicy="no-referrer"
        decoding="async"
        fetchPriority={active ? "high" : "low"}
        onError={(e) => fallbackImg(e, slug, file.id, 1600)}
        alt={file.name}
        onLoad={handleLoad}
        className={`absolute inset-0 h-full w-full select-none object-contain ${
          initiallyReady ? "" : "transition-opacity duration-150 ease-out"
        } ${ready ? "opacity-100" : "opacity-0"}`}
        draggable={false}
      />
    </div>
  );
});

function Lightbox({
  slug,
  items,
  initialIndex,
  sel,
  notes,
  onChangeNote,
  onToggle,
  onClose,
}: {
  slug: string;
  items: MediaFile[];
  initialIndex: number;
  sel: Set<string>;
  notes: Record<string, string>;
  onChangeNote: (id: string, text: string) => void;
  onToggle: (id: string) => void;
  onClose: () => void;
}) {
  useLockBodyScroll();

  const [index, setIndex] = useState(initialIndex);
  const [phase, setPhase] = useState<"enter" | "open" | "closing">("enter");
  const [editingNote, setEditingNote] = useState(false);

  const safeIndex = Math.min(index, items.length - 1);
  const f = items[safeIndex];
  const note = notes[f.id] || "";

  const overlayRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const closingRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const animRef = useRef<{ dir: -1 | 1; timer: number } | null>(null);
  const dragRef = useRef<{
    x0: number;
    y0: number;
    t0: number;
    dx: number;
    dy: number;
    axis: "x" | "y" | null;
  } | null>(null);

  useEffect(() => {
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setPhase("open"));
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (animRef.current) window.clearTimeout(animRef.current.timer);
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setEditingNote(false);
  }, [f.id]);

  // Reset vị trí track cùng frame với commit đổi index để bàn giao slide không bị nháy
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    track.style.transition = "none";
    track.style.transform = "translate3d(0, 0, 0)";
  }, [safeIndex]);

  const commitInflight = useCallback(() => {
    const cur = animRef.current;
    if (!cur) return 0;
    window.clearTimeout(cur.timer);
    animRef.current = null;
    return cur.dir;
  }, []);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    commitInflight();
    setPhase("closing");
    closeTimerRef.current = window.setTimeout(onClose, 180);
  }, [commitInflight, onClose]);

  const slideTo = useCallback(
    (dir: -1 | 1, durationMs = 240) => {
      if (items.length <= 1 || closingRef.current) return;
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const pendingDir = commitInflight();
      const track = trackRef.current;

      if (reduced || !track || pendingDir !== 0) {
        if (track) {
          track.style.transition = "none";
          track.style.transform = "translate3d(0, 0, 0)";
        }
        setIndex((i) => (Math.min(i, items.length - 1) + pendingDir + dir + items.length) % items.length);
        return;
      }

      const w = stageRef.current?.clientWidth || window.innerWidth;
      const targetX = dir === 1 ? -(w + SLIDE_GAP) : w + SLIDE_GAP;
      track.style.transition = `transform ${durationMs}ms ${SLIDE_EASE}`;
      track.style.transform = `translate3d(${targetX}px, 0, 0)`;

      const timer = window.setTimeout(() => {
        const d = commitInflight();
        if (d) setIndex((i) => (Math.min(i, items.length - 1) + d + items.length) % items.length);
      }, durationMs + 50);
      animRef.current = { dir, timer };
    },
    [items.length, commitInflight]
  );

  const prev = useCallback(() => slideTo(-1), [slideTo]);
  const next = useCallback(() => slideTo(1), [slideTo]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") {
        if (e.key === "Escape") setEditingNote(false);
        return;
      }
      if (e.key === "Escape") requestClose();
      if (e.key === "ArrowLeft") prev();
      if (e.key === "ArrowRight") next();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [requestClose, prev, next]);

  useEffect(() => {
    if (items.length <= 1) return;
    const offsets = items.length >= 5 ? [1, -1, 2, -2] : [1, -1];
    for (const offset of offsets) {
      const neighbor = items[(safeIndex + offset + items.length) % items.length];
      if (neighbor?.type === "image") {
        preloadDecoded(mediaUrl(slug, neighbor.id, 1600, neighbor.u));
      }
    }
  }, [safeIndex, items, slug]);

  const slides = useMemo(() => {
    const len = items.length;
    if (len <= 1) return [{ slot: 0 as const, file: items[0], key: items[0].id }];
    const prevIdx = (safeIndex - 1 + len) % len;
    const nextIdx = (safeIndex + 1) % len;
    return [
      { slot: -1 as const, file: items[prevIdx], key: len === 2 ? `${items[prevIdx].id}-l` : items[prevIdx].id },
      { slot: 0 as const, file: items[safeIndex], key: items[safeIndex].id },
      { slot: 1 as const, file: items[nextIdx], key: len === 2 ? `${items[nextIdx].id}-r` : items[nextIdx].id },
    ];
  }, [items, safeIndex]);

  const onTrackTransitionEnd = (e: React.TransitionEvent<HTMLDivElement>) => {
    if (e.target !== trackRef.current || e.propertyName !== "transform") return;
    const d = commitInflight();
    if (d) setIndex((i) => (Math.min(i, items.length - 1) + d + items.length) % items.length);
  };

  const snapBack = () => {
    const track = trackRef.current;
    const overlay = overlayRef.current;
    if (track) {
      track.style.transition = `transform 200ms ${SLIDE_EASE}`;
      track.style.transform = "translate3d(0, 0, 0)";
    }
    if (overlay) {
      overlay.style.transition = "opacity 200ms ease-out";
      overlay.style.opacity = "";
    }
  };

  const onTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (editingNote || closingRef.current || e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, a, input, textarea, iframe")) return;
    const d = commitInflight();
    if (d) setIndex((i) => (Math.min(i, items.length - 1) + d + items.length) % items.length);
    const t = e.touches[0];
    dragRef.current = { x0: t.clientX, y0: t.clientY, t0: performance.now(), dx: 0, dy: 0, axis: null };
  };

  const onTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (e.touches.length !== 1) {
      dragRef.current = null;
      snapBack();
      return;
    }
    const t = e.touches[0];
    const dx = t.clientX - drag.x0;
    const dy = t.clientY - drag.y0;
    drag.dx = dx;
    drag.dy = dy;

    if (!drag.axis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) >= Math.abs(dy) && items.length > 1) drag.axis = "x";
      else if (dy > 0) drag.axis = "y";
      else {
        dragRef.current = null;
        return;
      }
    }

    const track = trackRef.current;
    if (!track) return;
    if (drag.axis === "x") {
      track.style.transition = "none";
      track.style.transform = `translate3d(${dx}px, 0, 0)`;
    } else {
      const clampedY = Math.max(0, dy);
      const progress = Math.min(1, clampedY / 320);
      track.style.transition = "none";
      track.style.transform = `translate3d(0, ${clampedY}px, 0) scale(${1 - progress * 0.12})`;
      const overlay = overlayRef.current;
      if (overlay) {
        overlay.style.transition = "none";
        overlay.style.opacity = String(1 - progress * 0.65);
      }
    }
  };

  const onTouchEnd = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || !drag.axis) return;
    const dt = Math.max(1, performance.now() - drag.t0);

    if (drag.axis === "x") {
      const w = stageRef.current?.clientWidth || window.innerWidth;
      const vx = drag.dx / dt;
      if (Math.abs(drag.dx) > 20 && (Math.abs(drag.dx) > w * 0.18 || Math.abs(vx) > 0.35)) {
        slideTo(drag.dx < 0 ? 1 : -1, 210);
      } else {
        snapBack();
      }
      return;
    }

    const vy = drag.dy / dt;
    if (drag.dy > 110 || (drag.dy > 45 && vy > 0.45)) {
      closingRef.current = true;
      const track = trackRef.current;
      const overlay = overlayRef.current;
      if (track) {
        track.style.transition = `transform 180ms ${SLIDE_EASE}`;
        track.style.transform = `translate3d(0, ${drag.dy + 140}px, 0) scale(0.86)`;
      }
      if (overlay) {
        overlay.style.transition = "opacity 180ms ease-out";
        overlay.style.opacity = "0";
      }
      closeTimerRef.current = window.setTimeout(onClose, 180);
    } else {
      snapBack();
    }
  };

  const appendChip = (chip: string) => {
    const cur = note.trim();
    if (cur.toLowerCase().includes(chip.toLowerCase())) return;
    onChangeNote(f.id, cur ? `${cur}, ${chip.toLowerCase()}` : chip);
  };

  const on = sel.has(f.id);
  const visiblePhase = phase === "open";

  return (
    <div
      ref={overlayRef}
      className={`fixed inset-0 z-50 flex flex-col bg-[#080807] text-white transition-opacity duration-200 ease-out ${
        visiblePhase ? "opacity-100" : "opacity-0"
      }`}
    >
      <div className="flex items-center justify-between px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
        <div className="flex items-center gap-2.5 text-xs text-white/70">
          <span className="font-semibold tabular-nums text-white">
            {safeIndex + 1} / {items.length}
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
            onClick={requestClose}
            className="flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/10"
          >
            <X size={24} />
          </button>
        </div>
      </div>

      <div
        ref={stageRef}
        className={`relative min-h-0 flex-1 overflow-hidden transition-transform duration-200 ease-out ${
          visiblePhase ? "scale-100" : "scale-[0.97]"
        }`}
        style={{ touchAction: "pinch-zoom" }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
      >
        <div
          ref={trackRef}
          onTransitionEnd={onTrackTransitionEnd}
          className="relative h-full w-full will-change-transform"
        >
          {slides.map(({ slot, file, key }) => (
            <div
              key={key}
              className="absolute inset-0 flex items-center justify-center px-2 sm:px-14"
              style={
                slot === 0
                  ? undefined
                  : { transform: `translate3d(calc(${slot * 100}% + ${slot * SLIDE_GAP}px), 0, 0)` }
              }
            >
              <SlideMedia slug={slug} file={file} active={slot === 0} />
            </div>
          ))}
        </div>
        {items.length > 1 && (
          <>
            <button
              aria-label="Trước"
              onClick={prev}
              className="absolute left-3 top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/60 transition-colors hover:bg-white/15 md:flex"
            >
              <ChevronLeft size={24} />
            </button>
            <button
              aria-label="Sau"
              onClick={next}
              className="absolute right-3 top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/60 transition-colors hover:bg-white/15 md:flex"
            >
              <ChevronRight size={24} />
            </button>
          </>
        )}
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
  useLockBodyScroll();
  return (
    <div
      className="animate-fade-in fixed inset-0 z-[60] flex items-end justify-center bg-black/75 sm:items-center sm:p-4"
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
                  onPointerDown={f.type === "image" ? () => preloadDecoded(mediaUrl(slug, f.id, 1600, f.u)) : undefined}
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

/* ------------------------------ Install / Shortcut guide ------------------------------ */
function StepRow({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3 rounded-2xl border border-fg/10 bg-bg/60 px-4 py-3 text-[15px] leading-relaxed text-fg/90">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-fg">
        {n}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </li>
  );
}

const InlineIcon = ({ children }: { children: React.ReactNode }) => (
  <span className="mx-1 inline-flex h-6 w-6 items-center justify-center rounded-md border border-fg/20 bg-surface align-middle text-fg">
    {children}
  </span>
);

function InstallModal({ url, title, onClose }: { url: string; title: string; onClose: () => void }) {
  const env = useMemo(() => detectInstallEnv(), []);
  const [copied, setCopied] = useState(false);

  const copyLink = async () => {
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Sheet title="Lưu album ra màn hình chính" onClose={onClose}>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5">
        {/* Xem trước biểu tượng ngoài màn hình điện thoại */}
        <div className="flex items-center gap-3.5 rounded-2xl border border-fg/10 bg-bg/70 p-3.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/apple-touch-icon.png"
            alt="Ốc Photography"
            className="h-14 w-14 shrink-0 rounded-[14px] shadow-md ring-1 ring-white/10"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-fg">{title}</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              Tạo biểu tượng ngay ngoài màn hình điện thoại để mở xem lại bất cứ lúc nào, không cần tìm lại tin nhắn.
            </p>
          </div>
        </div>

        {(env === "inapp-ios" || env === "inapp-android") && (
          <>
            <p className="rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm leading-relaxed text-amber-200">
              Bạn đang mở trong <b>Zalo / Facebook</b> nên chưa lưu thẳng ra màn hình được. Hãy mở sang trình duyệt theo 2 bước:
            </p>
            <ol className="space-y-2.5">
              <StepRow n={1}>
                Bấm dấu
                <InlineIcon>{env === "inapp-ios" ? <MoreHorizontal size={15} /> : <MoreVertical size={15} />}</InlineIcon>
                ở góc trên bên phải màn hình.
              </StepRow>
              <StepRow n={2}>
                Chọn <b>{env === "inapp-ios" ? "Mở bằng Safari" : "Mở bằng trình duyệt (Chrome)"}</b>, rồi bấm lại nút <b>Lưu ra màn hình</b> là xong.
              </StepRow>
            </ol>
            <button
              type="button"
              onClick={copyLink}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-fg/25 py-3 text-sm font-semibold transition-colors hover:border-fg"
            >
              {copied ? <Check size={16} /> : <Link2 size={16} />} {copied ? "Đã chép link album" : "Chép link để dán vào trình duyệt"}
            </button>
          </>
        )}

        {env === "ios-safari" && (
          <ol className="space-y-2.5">
            <StepRow n={1}>
              Bấm nút <b>Chia sẻ</b>
              <InlineIcon><Share size={14} /></InlineIcon>
              ở thanh dưới cùng màn hình.
            </StepRow>
            <StepRow n={2}>
              Kéo xuống chọn <b>Thêm vào MH chính</b>
              <InlineIcon><SquarePlus size={14} /></InlineIcon>.
            </StepRow>
            <StepRow n={3}>
              Bấm chữ <b>Thêm</b> ở góc trên bên phải là xong.
            </StepRow>
          </ol>
        )}

        {env === "ios-other" && (
          <>
            <ol className="space-y-2.5">
              <StepRow n={1}>
                Bấm nút <b>Chia sẻ</b>
                <InlineIcon><Share size={14} /></InlineIcon>
                ở góc trên bên phải thanh địa chỉ.
              </StepRow>
              <StepRow n={2}>
                Chọn <b>Thêm vào màn hình chính</b>
                <InlineIcon><SquarePlus size={14} /></InlineIcon>
                rồi bấm <b>Thêm</b>.
              </StepRow>
            </ol>
            <button
              type="button"
              onClick={copyLink}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-fg/25 py-3 text-sm font-semibold transition-colors hover:border-fg"
            >
              {copied ? <Check size={16} /> : <Link2 size={16} />} {copied ? "Đã chép link" : "Chép link để mở bằng Safari"}
            </button>
          </>
        )}

        {env === "android" && (
          <ol className="space-y-2.5">
            <StepRow n={1}>
              Bấm dấu <b>ba chấm</b>
              <InlineIcon><MoreVertical size={15} /></InlineIcon>
              ở góc trên bên phải trình duyệt.
            </StepRow>
            <StepRow n={2}>
              Chọn <b>Thêm vào màn hình chính</b> (hoặc <b>Cài đặt ứng dụng</b>).
            </StepRow>
            <StepRow n={3}>
              Bấm <b>Cài đặt / Thêm</b> là xong.
            </StepRow>
          </ol>
        )}

        {env === "desktop" && (
          <div className="flex flex-col items-center gap-3.5 py-2 text-center">
            <div className="rounded-2xl bg-white p-3.5 shadow-sm">
              <QRCodeSVG value={url} size={180} />
            </div>
            <p className="max-w-xs text-sm leading-relaxed text-muted">
              Quét mã QR bằng camera điện thoại để mở album và bấm <b className="text-fg">Lưu ra màn hình</b>.
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-full bg-accent py-3 text-sm font-semibold text-accent-fg transition-opacity hover:opacity-90"
        >
          Đã hiểu
        </button>
      </div>
    </Sheet>
  );
}
