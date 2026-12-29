"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Heart,
  Link2,
  Play,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { SESSIONS, sessionOf, type AlbumData, type MediaFile } from "@/lib/types";

type Meta = { title: string; subtitle: string; date: string; location: string; note: string };

const nf = new Intl.NumberFormat("vi-VN");
const thumb = (id: string, w = 1200) => `/api/media/${id}?w=${w}`;

function triggerDownloads(ids: string[]) {
  ids.forEach((id, i) =>
    setTimeout(() => {
      const a = document.createElement("a");
      a.href = `/api/download/${id}`;
      a.download = "";
      document.body.appendChild(a);
      a.click();
      a.remove();
    }, i * 900)
  );
}

/* ------------------------------ Gallery ------------------------------ */
export default function Gallery({ slug, meta, data }: { slug: string; meta: Meta; data: AlbumData }) {
  const { files, groups, cover, total } = data;
  const byId = useMemo(() => new Map(files.map((f) => [f.id, f])), [files]);

  const [theme, setTheme] = useState<"dark" | "paper">("dark");
  const [group, setGroup] = useState<string | null>(null); // null = Tất cả
  const [sub, setSub] = useState<string | null>(null);
  const [onlySel, setOnlySel] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [shared, setShared] = useState<string[] | null>(null);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [panel, setPanel] = useState(false);
  const [dl, setDl] = useState<{ title: string; ids: string[] } | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const loaded = useRef(false);

  // khởi tạo: theme, lựa chọn, danh sách được chia sẻ, service worker
  useEffect(() => {
    const t = localStorage.getItem("ocp:theme");
    if (t === "paper") setTheme("paper");
    try {
      const raw = JSON.parse(localStorage.getItem(`ocp:sel:${slug}`) || "[]") as string[];
      setSel(new Set(raw.filter((id) => byId.has(id))));
    } catch {}
    const q = new URLSearchParams(location.search).get("sel");
    if (q) setShared(q.split(".").filter((id) => byId.has(id)));
    loaded.current = true;
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, [slug, byId]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0d0d0d" : "#f5f2eb");
    if (loaded.current) localStorage.setItem("ocp:theme", theme);
  }, [theme]);

  useEffect(() => {
    if (loaded.current) localStorage.setItem(`ocp:sel:${slug}`, JSON.stringify([...sel]));
  }, [sel, slug]);

  const toggle = useCallback((id: string) => {
    setSel((p) => {
      const n = new Set(p);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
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

  // gom theo buổi
  const sections = useMemo(() => {
    return SESSIONS.map((label) => {
      const items = visible.filter((f) => sessionOf(f.t) === label);
      return { label, items };
    }).filter((s) => s.items.length);
  }, [visible]);

  const indexOf = useMemo(() => new Map(visible.map((f, i) => [f.id, i])), [visible]);

  const pickGroup = (k: string | null) => {
    setGroup(k);
    setSub(null);
  };

  const selectedFiles = useMemo(() => files.filter((f) => sel.has(f.id)), [files, sel]);
  const albumUrl = typeof window !== "undefined" ? `${location.origin}/${slug}` : "";

  return (
    <div className="pb-28">
      {/* ---------------- HERO ---------------- */}
      <header className="relative flex h-[88svh] min-h-[520px] w-full flex-col justify-between overflow-hidden text-white">
        {cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb(cover, 1600)} alt="" className="absolute inset-0 h-full w-full object-cover" fetchPriority="high" />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-bg via-bg/70 to-transparent" />

        <div className="relative flex items-start justify-between px-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
          <span className="text-[1.35rem] font-extrabold leading-none tracking-wide drop-shadow">
            Ốc Photography
          </span>
          <button
            onClick={() => setTheme(theme === "dark" ? "paper" : "dark")}
            className="rounded-full border border-white/90 px-5 py-2.5 text-[15px] font-semibold backdrop-blur-[2px]"
          >
            {theme === "dark" ? "Nền giấy" : "Nền tối"}
          </button>
        </div>

        <div className="relative px-5 pb-6">
          <p className="font-serif text-[1.7rem] italic leading-tight text-white/95">{meta.subtitle}</p>
          <h1 className="mt-2 text-[2.6rem] font-extrabold uppercase leading-[1.05] tracking-wide text-white sm:text-6xl">
            {meta.title}
          </h1>
          <p className="mt-4 text-[1.05rem] text-white/90">
            {[meta.date, meta.location, `${nf.format(total)} ảnh`, "xếp theo giờ chụp"].filter(Boolean).join(" · ")}
          </p>
          <a
            href="#grid"
            aria-label="Cuộn xuống xem ảnh"
            className="mx-auto mt-5 flex h-11 w-11 items-center justify-center rounded-full border border-white/70 text-white"
          >
            <ChevronDown size={22} className="animate-bounce" />
          </a>
        </div>
      </header>

      {/* ---------------- TABS ---------------- */}
      <div id="grid" className="sticky top-0 z-30 bg-bg/95 pt-3 backdrop-blur">
        <div className="no-scrollbar flex gap-3 overflow-x-auto whitespace-nowrap px-5 pb-3">
          <Pill active={group === null && !onlySel} onClick={() => { pickGroup(null); setOnlySel(false); }}>
            Tất cả <Num>{total}</Num>
          </Pill>
          {groups
            .filter(() => groups.length > 1 || groups[0]?.key !== "") // chỉ có file ở gốc → không hiện tab "Khác"
            .map((g) => (
            <Pill key={g.key || "root"} active={group === g.key} onClick={() => pickGroup(g.key)}>
              {g.name} <Num>{g.count}</Num>
            </Pill>
          ))}
          <Pill active={onlySel} onClick={() => setOnlySel((v) => !v)}>
            <Heart size={15} className={onlySel ? "fill-current" : ""} /> Đã chọn <Num>{sel.size}</Num>
          </Pill>
        </div>
        {activeGroup && activeGroup.subs.length > 0 && (
          <div className="no-scrollbar flex gap-2 overflow-x-auto whitespace-nowrap px-5 pb-3">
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

      {/* ---------------- NOTE ---------------- */}
      {meta.note && (
        <p className="px-5 pb-5 pt-3 text-[1.05rem] leading-relaxed text-fg/65">
          <strong className="font-bold text-fg">{meta.note.split(/(?<=\.)\s/)[0]}</strong>{" "}
          {meta.note.split(/(?<=\.)\s/).slice(1).join(" ")}
        </p>
      )}

      {shared && (
        <div className="mx-5 mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-fg/25 p-3 text-sm">
          <span className="flex-1">Danh sách được chia sẻ · {shared.length} ảnh</span>
          <button className="rounded-full bg-accent px-4 py-1.5 font-semibold text-accent-fg" onClick={() => setSel((p) => new Set([...p, ...shared]))}>
            Thêm vào ảnh đã chọn
          </button>
          <button className="rounded-full border border-fg/40 px-4 py-1.5" onClick={() => setShared(null)}>
            Xem cả album
          </button>
        </div>
      )}

      {/* ---------------- SESSIONS + MASONRY ---------------- */}
      <main>
        {sections.map(({ label, items }) => (
          <section key={label} className="border-t border-fg/15 pt-5">
            <h2 className="px-5 pb-3 text-[1.05rem]">
              <span className="font-extrabold uppercase tracking-wide">Buổi {label}</span>
              <span className="ml-3 text-fg/70">
                {items[0].t.slice(11, 16)} – {items[items.length - 1].t.slice(11, 16)} · {nf.format(items.length)} ảnh
              </span>
            </h2>
            <Masonry items={items} sel={sel} onToggle={toggle} onOpen={(id) => setLightbox(indexOf.get(id) ?? 0)} />
          </section>
        ))}
        {!sections.length && (
          <p className="px-5 py-16 text-center text-fg/60">
            {onlySel ? "Bạn chưa chọn ảnh nào. Bấm ♡ trên ảnh để chọn." : "Chưa có ảnh trong mục này."}
          </p>
        )}
      </main>

      {/* ---------------- STICKY BOTTOM BAR ---------------- */}
      <div className="fixed inset-x-0 bottom-0 z-40 bg-bg/95 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto flex max-w-3xl gap-3">
          <button
            onClick={() => setPanel(true)}
            className="flex-[1.1] whitespace-nowrap rounded-full border border-fg py-4 text-[1.05rem] font-semibold"
          >
            {sel.size ? `Đã chọn (${nf.format(sel.size)})` : "Chọn ảnh để tải"}
          </button>
          <button
            onClick={() => setDl({ title: "Tải cả album", ids: files.map((f) => f.id) })}
            className="flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-accent py-4 text-[1.05rem] font-semibold text-accent-fg"
          >
            <Download size={20} /> Tải cả album
          </button>
        </div>
      </div>

      {/* ---------------- OVERLAYS ---------------- */}
      {lightbox !== null && visible[lightbox] && (
        <Lightbox
          items={visible}
          index={lightbox}
          setIndex={setLightbox}
          sel={sel}
          onToggle={toggle}
          onClose={() => setLightbox(null)}
        />
      )}

      {panel && (
        <SelectedPanel
          files={selectedFiles}
          groups={groups}
          onClose={() => setPanel(false)}
          onToggle={toggle}
          onClear={() => setSel(new Set())}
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

      {dl && <DownloadModal title={dl.title} ids={dl.ids} byId={byId} onClose={() => setDl(null)} />}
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
      className={`flex shrink-0 items-center gap-2 rounded-full border font-semibold transition-colors ${
        small ? "px-4 py-1.5 text-sm" : "px-6 py-3 text-[1.05rem]"
      } ${active ? "border-accent bg-accent text-accent-fg" : "border-fg text-fg"}`}
    >
      {children}
    </button>
  );
}
const Num = ({ children }: { children: React.ReactNode }) => (
  <span className="font-medium opacity-60">{children}</span>
);

function useCols() {
  const [cols, setCols] = useState(3);
  useEffect(() => {
    const f = () => setCols(window.innerWidth < 640 ? 3 : window.innerWidth < 1024 ? 4 : 5);
    f();
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  return cols;
}

function Masonry({
  items,
  sel,
  onToggle,
  onOpen,
}: {
  items: MediaFile[];
  sel: Set<string>;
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
    <div className="flex gap-[2px]">
      {columns.map((col, ci) => (
        <div key={ci} className="flex min-w-0 flex-1 flex-col gap-[2px]">
          {col.map((f) => {
            const on = sel.has(f.id);
            return (
              <div key={f.id} className="relative bg-fg/10" style={{ aspectRatio: `${f.w} / ${f.h}` }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={thumb(f.id, 400)}
                  alt={f.name}
                  loading="lazy"
                  decoding="async"
                  onClick={() => onOpen(f.id)}
                  className="h-full w-full cursor-pointer object-cover"
                />
                {f.type === "video" && (
                  <span className="pointer-events-none absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white">
                    <Play size={10} className="fill-current" /> Video
                  </span>
                )}
                <button
                  aria-label={on ? "Bỏ chọn" : "Chọn ảnh"}
                  onClick={() => onToggle(f.id)}
                  className="absolute bottom-1 left-1 p-2 text-white drop-shadow-[0_1px_3px_rgba(0,0,0,.7)]"
                >
                  <Heart size={24} strokeWidth={2} className={on ? "fill-red-500 text-red-500" : ""} />
                </button>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/* ------------------------------ Lightbox ------------------------------ */
function Lightbox({
  items,
  index,
  setIndex,
  sel,
  onToggle,
  onClose,
}: {
  items: MediaFile[];
  index: number;
  setIndex: (i: number | null) => void;
  sel: Set<string>;
  onToggle: (id: string) => void;
  onClose: () => void;
}) {
  const f = items[index];
  const touch = useRef<number | null>(null);
  const prev = () => setIndex((index - 1 + items.length) % items.length);
  const next = () => setIndex((index + 1) % items.length);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") prev();
      if (e.key === "ArrowRight") next();
    };
    window.addEventListener("keydown", k);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", k);
    };
  });

  const on = sel.has(f.id);
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touch.current === null) return;
        const dx = e.changedTouches[0].clientX - touch.current;
        touch.current = null;
        if (Math.abs(dx) > 50) dx > 0 ? prev() : next();
      }}
    >
      <div className="flex items-center justify-between px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <span className="text-sm text-white/70">
          {index + 1} / {items.length}
        </span>
        <div className="flex items-center gap-1">
          <button aria-label="Chọn" onClick={() => onToggle(f.id)} className="p-2.5">
            <Heart size={26} className={on ? "fill-red-500 text-red-500" : ""} />
          </button>
          <a aria-label="Tải về" href={`/api/download/${f.id}`} download className="p-2.5">
            <Download size={26} />
          </a>
          <button aria-label="Đóng" onClick={onClose} className="p-2.5">
            <X size={28} />
          </button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        {f.type === "video" ? (
          <iframe
            key={f.id}
            src={`https://drive.google.com/file/d/${f.id}/preview`}
            allow="autoplay; fullscreen"
            allowFullScreen
            className="h-full max-h-[80svh] w-full max-w-4xl border-0"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={f.id} src={thumb(f.id, 1600)} alt={f.name} className="max-h-full max-w-full select-none object-contain" draggable={false} />
        )}
        <button aria-label="Trước" onClick={prev} className="absolute left-2 hidden rounded-full bg-black/50 p-2 md:block">
          <ChevronLeft size={28} />
        </button>
        <button aria-label="Sau" onClick={next} className="absolute right-2 hidden rounded-full bg-black/50 p-2 md:block">
          <ChevronRight size={28} />
        </button>
      </div>

      <div className="flex items-center justify-between gap-3 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 text-sm text-white/70">
        <span className="truncate">{f.name}</span>
        {f.type === "video" && (
          <a href={`/api/download/${f.id}`} download className="flex shrink-0 items-center gap-2 rounded-full bg-white px-4 py-2 font-semibold text-black">
            <Download size={16} /> Tải video gốc
          </a>
        )}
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
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 sm:items-center" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex w-full max-w-2xl flex-col bg-bg text-fg ${
          full ? "h-full sm:h-[90svh] sm:rounded-3xl" : "max-h-[90svh] rounded-t-3xl sm:rounded-3xl"
        }`}
      >
        <div className="flex items-center justify-between px-5 pb-3 pt-5">
          <h3 className="text-lg font-extrabold">{title}</h3>
          <button onClick={onClose} aria-label="Đóng" className="p-1">
            <X size={24} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ------------------------------ Selected panel ------------------------------ */
function SelectedPanel({
  files,
  groups,
  onClose,
  onToggle,
  onClear,
  onDownload,
  onShareAlbum,
  onOpen,
  slug,
}: {
  files: MediaFile[];
  groups: AlbumData["groups"];
  onClose: () => void;
  onToggle: (id: string) => void;
  onClear: () => void;
  onDownload: (ids: string[]) => void;
  onShareAlbum: () => void;
  onOpen: (id: string) => void;
  slug: string;
}) {
  const [g, setG] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const shown = g === null ? files : files.filter((f) => f.g === g);

  async function shareSelection() {
    const url = `${location.origin}/${slug}?sel=${files.map((f) => f.id).join(".")}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Ảnh đã chọn", url });
        return;
      } catch {}
    }
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Sheet title={`Ảnh đã chọn (${files.length})`} onClose={onClose} full>
      {files.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center text-fg/70">
          <Heart size={40} />
          <p>Bấm vào biểu tượng ♡ ở góc mỗi ảnh để chọn, sau đó quay lại đây để tải hoặc chia sẻ danh sách.</p>
          <button onClick={onClose} className="mt-2 rounded-full bg-accent px-6 py-3 font-semibold text-accent-fg">
            Tiếp tục chọn ảnh
          </button>
        </div>
      ) : (
        <>
          <div className="no-scrollbar flex gap-2 overflow-x-auto whitespace-nowrap px-5 pb-3">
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
          <div className="grid min-h-0 flex-1 grid-cols-3 gap-[2px] overflow-y-auto sm:grid-cols-4">
            {shown.map((f) => (
              <div key={f.id} className="relative aspect-square bg-fg/10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumb(f.id, 400)} alt={f.name} loading="lazy" onClick={() => onOpen(f.id)} className="h-full w-full object-cover" />
                <button onClick={() => onToggle(f.id)} aria-label="Bỏ chọn" className="absolute bottom-1 left-1 p-2 text-white drop-shadow">
                  <Heart size={22} className="fill-red-500 text-red-500" />
                </button>
              </div>
            ))}
          </div>
          <div className="space-y-3 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
            <div className="flex gap-3">
              <button onClick={() => onDownload(shown.map((f) => f.id))} className="flex flex-1 items-center justify-center gap-2 rounded-full bg-accent py-3.5 font-semibold text-accent-fg">
                <Download size={18} /> Tải {shown.length} ảnh
              </button>
              <button onClick={shareSelection} className="flex items-center gap-2 rounded-full border border-fg px-5 py-3.5 font-semibold">
                {copied ? <Check size={18} /> : <Share2 size={18} />} {copied ? "Đã chép" : "Chia sẻ"}
              </button>
            </div>
            <div className="flex justify-between text-sm text-fg/70">
              <button onClick={onShareAlbum} className="underline">Chia sẻ album / mã QR</button>
              <button onClick={onClear} className="flex items-center gap-1 underline">
                <Trash2 size={14} /> Xoá lựa chọn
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
  title,
  ids,
  byId,
  onClose,
}: {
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
    triggerDownloads(batches[i]);
    setDone((p) => new Set(p).add(i));
  };

  return (
    <Sheet title={title} onClose={onClose}>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
        <p className="text-sm leading-relaxed text-fg/70">
          {nf.format(ids.length)} file được chia thành từng đợt nhỏ để tải ổn định, tránh quá tải máy chủ. Nếu trình duyệt hỏi
          “cho phép tải nhiều file”, hãy chọn <b>Cho phép</b>.
        </p>
        <div className="my-4 flex items-center gap-2 text-sm">
          Mỗi đợt:
          {[5, 10].map((n) => (
            <button
              key={n}
              onClick={() => {
                setSize(n);
                setDone(new Set());
              }}
              className={`rounded-full border px-4 py-1.5 font-semibold ${size === n ? "border-accent bg-accent text-accent-fg" : "border-fg"}`}
            >
              {n} file
            </button>
          ))}
        </div>
        {nextIdx >= 0 && (
          <button onClick={() => run(nextIdx)} className="mb-4 flex w-full items-center justify-center gap-2 rounded-full bg-accent py-3.5 font-semibold text-accent-fg">
            <Download size={18} /> Tải đợt {nextIdx + 1}/{batches.length}
          </button>
        )}
        <ul className="space-y-2">
          {batches.map((b, i) => (
            <li key={i} className="flex items-center justify-between rounded-2xl border border-fg/20 px-4 py-3 text-sm">
              <span>
                Đợt {i + 1} · ảnh {i * size + 1}–{i * size + b.length}
                <span className="block max-w-[14rem] truncate text-xs text-fg/50">{byId.get(b[0])?.name}…</span>
              </span>
              <button onClick={() => run(i)} className="flex items-center gap-1.5 rounded-full border border-fg px-4 py-1.5 font-semibold">
                {done.has(i) ? <Check size={15} /> : <Download size={15} />} {done.has(i) ? "Tải lại" : "Tải"}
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
      <div className="flex flex-col items-center gap-4 px-5 pb-8">
        <div className="rounded-2xl bg-white p-4">
          <QRCodeSVG value={url} size={200} />
        </div>
        <p className="break-all text-center text-sm text-fg/70">{url}</p>
        <div className="flex gap-3">
          <button
            onClick={async () => {
              await navigator.clipboard.writeText(url).catch(() => {});
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="flex items-center gap-2 rounded-full border border-fg px-5 py-3 font-semibold"
          >
            {copied ? <Check size={18} /> : <Link2 size={18} />} {copied ? "Đã chép" : "Chép link"}
          </button>
          {typeof navigator !== "undefined" && "share" in navigator && (
            <button
              onClick={() => navigator.share({ title, url }).catch(() => {})}
              className="flex items-center gap-2 rounded-full bg-accent px-5 py-3 font-semibold text-accent-fg"
            >
              <Share2 size={18} /> Chia sẻ
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
}
