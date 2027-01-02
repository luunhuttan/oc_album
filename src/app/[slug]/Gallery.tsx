"use client";
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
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
  ZoomIn,
  ZoomOut,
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
type GridZoom = 0 | 1 | 2 | 3;
// Số cột theo [mobile, tablet, desktop] cho từng mức thu phóng kiểu iPhone Photos
const GRID_COLS: Record<GridZoom, [number, number, number]> = {
  0: [5, 6, 8],
  1: [3, 4, 5],
  2: [2, 3, 3],
  3: [1, 2, 2],
};
const GRID_GAP_PX: Record<GridZoom, [number, number]> = {
  0: [2, 4],
  1: [4, 6],
  2: [6, 8],
  3: [8, 12],
};
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;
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
  const [showDock, setShowDock] = useState(false);
  const [zoom, setZoom] = useState<GridZoom>(1);
  const [hiResTiles, setHiResTiles] = useState(false);
  const [zoomHud, setZoomHud] = useState<string | null>(null);
  const bp = useBreakpoint();
  const cols = GRID_COLS[zoom][bp];
  const gapPx = bp === 0 ? GRID_GAP_PX[zoom][0] : GRID_GAP_PX[zoom][1];
  const bpRef = useRef(bp);
  bpRef.current = bp;
  const zoomRef = useRef<GridZoom>(zoom);
  zoomRef.current = zoom;
  const installPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const loaded = useRef(false);
  const heroRef = useRef<HTMLElement>(null);
  const gridRef = useRef<HTMLElement>(null);
  const gridWidth = useInnerWidth(gridRef);
  const flipRef = useRef<{
    before: Map<string, { left: number; top: number; width: number; height: number }>;
    anchor: { id: string; top: number } | null;
    dir: -1 | 1;
  } | null>(null);
  const runningAnimsRef = useRef<Animation[]>([]);
  const hudTimerRef = useRef<number | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Chỉ nâng ảnh lưới lên 800px sau khi hiệu ứng FLIP đáp xong để giữ trọn 60-120fps
  useEffect(() => {
    if (zoom < 2) {
      setHiResTiles(false);
      return;
    }
    const id = window.setTimeout(() => setHiResTiles(true), 420);
    return () => window.clearTimeout(id);
  }, [zoom]);

  const stepZoom = useCallback((delta: -1 | 1, focusX?: number, focusY?: number) => {
    const prev = zoomRef.current;
    const next = Math.max(0, Math.min(3, prev + delta)) as GridZoom;
    if (next === prev) return;

    const root = gridRef.current;
    if (root) {
      const vh = window.innerHeight;
      const fx = focusX ?? window.innerWidth * 0.5;
      const fy = focusY ?? vh * 0.45;
      const before = new Map<string, { left: number; top: number; width: number; height: number }>();
      let anchor: { id: string; top: number } | null = null;
      let bestDist = Infinity;

      // Đọc toạ độ thực trên màn hình (gồm cả scale lúc đang chụm tay/trackpad hoặc đang bay giữa chừng)
      const nodes = root.querySelectorAll<HTMLElement>("[data-flip]");
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        const r = node.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.bottom < -vh * 1.2 || r.top > vh * 2.2) continue;
        const key = node.dataset.flip;
        if (key) before.set(key, { left: r.left, top: r.top, width: r.width, height: r.height });
        const pid = node.dataset.pid;
        if (pid && r.bottom >= 0 && r.top <= vh) {
          const dist = Math.hypot((r.left + r.right) / 2 - fx, (r.top + r.bottom) / 2 - fy);
          if (dist < bestDist) {
            bestDist = dist;
            anchor = { id: pid, top: r.top };
          }
        }
      }

      // Huỷ animation cũ + trả khung ngoài về scale(1) ngay sau khi đã chụp vị trí thật
      for (const anim of runningAnimsRef.current) anim.cancel();
      runningAnimsRef.current = [];
      root.style.transition = "";
      root.style.transform = "";
      root.style.transformOrigin = "";

      flipRef.current = { before, anchor, dir: delta };
    }

    zoomRef.current = next;
    const nextCols = GRID_COLS[next][bpRef.current];
    setZoomHud(`${nextCols} cột`);
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    hudTimerRef.current = window.setTimeout(() => setZoomHud(null), 900);
    setZoom(next);
  }, []);

  useEffect(() => {
    return () => {
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
      for (const anim of runningAnimsRef.current) anim.cancel();
    };
  }, []);

  // FLIP từng khung ảnh & tiêu đề buổi bằng GPU (translate3d + scale) mượt kiểu iPhone Photos
  useIsoLayoutEffect(() => {
    const snap = flipRef.current;
    if (!snap) return;
    flipRef.current = null;
    const root = gridRef.current;
    if (!root) return;

    if (snap.anchor) {
      const safeId =
        typeof CSS !== "undefined" && CSS.escape
          ? CSS.escape(snap.anchor.id)
          : snap.anchor.id.replace(/"/g, '\\"');
      const anchorEl = root.querySelector<HTMLElement>(`[data-pid="${safeId}"]`);
      if (anchorEl) {
        const deltaY = anchorEl.getBoundingClientRect().top - snap.anchor.top;
        if (Math.abs(deltaY) > 1) {
          window.scrollTo({ top: Math.max(0, window.scrollY + deltaY), behavior: "instant" as ScrollBehavior });
        }
      }
    }

    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    // Gom toàn bộ phép đo vào 1 lượt đọc trước khi phát animation (tránh layout thrashing)
    const vh = window.innerHeight;
    const pending: { el: HTMLElement; keyframes: Keyframe[] }[] = [];
    const nodes = root.querySelectorAll<HTMLElement>("[data-flip]");
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      const key = el.dataset.flip;
      if (!key) continue;
      const after = el.getBoundingClientRect();
      if (after.width === 0 || after.height === 0) continue;
      if (after.bottom < -120 || after.top > vh + 120) continue;

      const prev = snap.before.get(key);
      const isTile = Boolean(el.dataset.pid);
      if (prev) {
        const dx = prev.left - after.left;
        const dy = prev.top - after.top;
        if (isTile) {
          const sx = prev.width / after.width;
          const sy = prev.height / after.height;
          if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.005 && Math.abs(sy - 1) < 0.005) {
            continue;
          }
          pending.push({
            el,
            keyframes: [
              { transformOrigin: "0 0", transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})` },
              { transformOrigin: "0 0", transform: "translate3d(0, 0, 0) scale(1, 1)" },
            ],
          });
        } else if (Math.abs(dy) >= 0.5) {
          pending.push({
            el,
            keyframes: [
              { transform: `translate3d(0, ${dy}px, 0)` },
              { transform: "translate3d(0, 0, 0)" },
            ],
          });
        }
      } else if (isTile) {
        pending.push({
          el,
          keyframes: [
            { opacity: 0, transform: `scale(${snap.dir < 0 ? 1.08 : 0.92})` },
            { opacity: 1, transform: "scale(1)" },
          ],
        });
      }
    }

    const anims: Animation[] = [];
    for (let i = 0; i < pending.length; i++) {
      const { el, keyframes } = pending[i];
      if (typeof el.animate !== "function") continue;
      const anim = el.animate(keyframes, { duration: 400, easing: SLIDE_EASE });
      anims.push(anim);
    }
    runningAnimsRef.current = anims;
  }, [zoom]);

  // Chụm/tách 2 ngón tay trên điện thoại & trackpad (Ctrl + wheel) có co giãn bám ngón liên tục
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;

    let pinchRefDist = 0;
    let wheelAcc = 0;
    let wheelResetTimer = 0;
    let wheelCooldownUntil = 0;

    const springReset = () => {
      if (!el.style.transform) return;
      el.style.transition = `transform 200ms ${SLIDE_EASE}`;
      el.style.transform = "";
      window.setTimeout(() => {
        if (!pinchRefDist && wheelAcc === 0) {
          el.style.transition = "";
          el.style.transformOrigin = "";
        }
      }, 210);
    };

    const distOf = (t: TouchList) =>
      Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      pinchRefDist = distOf(e.touches);
      const rect = el.getBoundingClientRect();
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
      el.style.transformOrigin = `${Math.max(0, midX)}px ${Math.max(0, midY)}px`;
      el.style.transition = "none";
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !pinchRefDist) return;
      e.preventDefault();
      const d = distOf(e.touches);
      const ratio = d / pinchRefDist;
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      if (ratio >= 1.22) {
        pinchRefDist = d;
        stepZoom(1, midX, midY);
        return;
      }
      if (ratio <= 0.82) {
        pinchRefDist = d;
        stepZoom(-1, midX, midY);
        return;
      }
      const previewScale = Math.max(0.92, Math.min(1.08, 1 + (ratio - 1) * 0.35));
      el.style.transform = `scale(${previewScale})`;
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2 && pinchRefDist) {
        pinchRefDist = 0;
        springReset();
      }
    };

    const onGesture = (e: Event) => {
      e.preventDefault();
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const now = performance.now();
      if (now < wheelCooldownUntil) return;
      if (wheelAcc === 0) {
        const rect = el.getBoundingClientRect();
        el.style.transformOrigin = `${Math.max(0, e.clientX - rect.left)}px ${Math.max(0, e.clientY - rect.top)}px`;
        el.style.transition = "none";
      }
      wheelAcc += e.deltaY;
      window.clearTimeout(wheelResetTimer);
      wheelResetTimer = window.setTimeout(() => {
        wheelAcc = 0;
        springReset();
      }, 180);

      if (wheelAcc <= -34) {
        wheelAcc = 0;
        wheelCooldownUntil = now + 320;
        stepZoom(1, e.clientX, e.clientY);
        return;
      }
      if (wheelAcc >= 34) {
        wheelAcc = 0;
        wheelCooldownUntil = now + 320;
        stepZoom(-1, e.clientX, e.clientY);
        return;
      }
      const previewScale = Math.max(0.9, Math.min(1.1, 1 - (wheelAcc / 34) * 0.085));
      el.style.transform = `scale(${previewScale})`;
    };

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchEnd, { passive: true });
    el.addEventListener("gesturestart", onGesture);
    el.addEventListener("gesturechange", onGesture);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.clearTimeout(wheelResetTimer);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
      el.removeEventListener("gesturestart", onGesture);
      el.removeEventListener("gesturechange", onGesture);
      el.removeEventListener("wheel", onWheel);
    };
  }, [stepZoom]);

  // Chỉ hiện thanh nổi ở đáy khi đã cuộn qua ảnh bìa để không che thanh thư mục
  useEffect(() => {
    const el = heroRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => setShowDock((entries[0]?.intersectionRatio ?? 1) < 0.35),
      { threshold: [0, 0.35, 1] }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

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
    const batch = zoom === 0 ? PAGE_SIZE * 2 : PAGE_SIZE;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) setLimit((n) => Math.min(visible.length, n + batch));
      },
      { rootMargin: "600px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, limit, visible.length, zoom]);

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
      <header ref={heroRef} className="relative flex h-[100svh] min-h-[560px] w-full flex-col justify-between overflow-hidden bg-[#0c0b0a] text-white">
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
        {/* Lớp phủ tối giúp chữ trắng luôn đạt độ tương phản cao trên mọi ảnh bìa */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-black/20 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-4/5 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />

        {/* Top bar */}
        <div className="relative mx-auto flex w-full max-w-[1600px] items-center justify-between gap-3 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-8">
          <a
            href="https://ocphotography.vn/"
            className="inline-flex min-h-11 items-center text-sm font-bold tracking-[0.04em] text-white/95 transition-opacity hover:opacity-75 sm:text-base"
          >
            Ốc Photography
          </a>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              aria-label="Chia sẻ album"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/30 bg-black/35 backdrop-blur-md transition-colors hover:border-white/80 hover:bg-black/55 active:scale-95"
            >
              <Share2 size={15} aria-hidden="true" />
            </button>
            {!isStandalone && (
              <button
                type="button"
                onClick={handleInstallClick}
                className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/35 bg-black/35 px-3.5 py-2 text-xs font-semibold tracking-wide backdrop-blur-md transition-colors hover:border-white/80 hover:bg-black/55 active:scale-95"
              >
                <Smartphone size={14} aria-hidden="true" />
                Lưu ra màn hình
              </button>
            )}
          </div>
        </div>

        {/* Editorial hero copy */}
        <div className="relative mx-auto w-full max-w-[1600px] px-5 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-8 sm:pb-12">
          <div className="max-w-3xl">
            <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.26em] text-white/80">
              <span>Ốc Photography</span>
              <span className="h-px w-8 bg-white/45" aria-hidden="true" />
            </div>
            <p className="mt-2 font-serif text-2xl italic leading-snug text-white/90 sm:text-3xl">{meta.subtitle}</p>
            <h1 className="mt-2 text-balance font-serif text-5xl font-medium uppercase leading-[1.03] tracking-[0.04em] text-white sm:text-7xl">
              {meta.title}
            </h1>
            <p className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium tracking-wide text-white/85 sm:text-sm">
              {[formatDisplayDate(meta.date), meta.location, `${nf.format(total)} ảnh`, "xếp theo giờ chụp"]
                .filter(Boolean)
                .map((part, i) => (
                  <span key={i} className="inline-flex items-center gap-2.5">
                    {i > 0 && <span className="h-1 w-1 rounded-full bg-white/50" aria-hidden="true" />}
                    {part}
                  </span>
                ))}
            </p>
          </div>

          <div className="mt-7 flex flex-wrap items-center gap-2.5">
            <a
              href="#grid"
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-6 py-2.5 text-sm font-semibold tracking-wide text-[#12100e] shadow-lg transition-transform hover:scale-[1.02] active:scale-[0.98]"
            >
              Xem bộ ảnh <ChevronDown size={16} aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={() => setDl({ title: "Tải cả album", ids: files.map((f) => f.id) })}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/30 bg-black/35 px-5 py-2.5 text-sm font-semibold tracking-wide text-white backdrop-blur-md transition-colors hover:border-white/75 hover:bg-black/55 active:scale-[0.98]"
            >
              <Download size={15} aria-hidden="true" /> Tải album
            </button>
          </div>
        </div>
      </header>

      {/* ---------------- TABS ---------------- */}
      <div id="grid" className="sticky top-0 z-30 border-b border-fg/10 bg-bg/95">
        <div className="mx-auto max-w-[1600px]">
          <div className="flex items-center gap-2 px-4 py-2.5 sm:px-8 sm:py-3">
            <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-2 overflow-x-auto whitespace-nowrap pr-6 [mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)]">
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
            </div>
            <div className="h-5 w-px shrink-0 bg-fg/15" aria-hidden="true" />
            <div className="hidden shrink-0 items-center rounded-full border border-fg/15 bg-surface/75 p-0.5 sm:inline-flex" role="group" aria-label="Thu phóng khung ảnh">
              <button
                type="button"
                onClick={() => stepZoom(-1)}
                disabled={zoom === 0}
                aria-label="Thu nhỏ khung ảnh"
                title="Thu nhỏ khung ảnh (nhiều cột hơn)"
                className="flex h-8 w-8 items-center justify-center rounded-full text-fg/85 transition-colors hover:bg-fg/10 hover:text-fg disabled:opacity-30"
              >
                <ZoomOut size={15} aria-hidden="true" />
              </button>
              <span className="min-w-[2.5rem] text-center text-[11px] font-semibold tabular-nums text-muted">
                {cols} cột
              </span>
              <button
                type="button"
                onClick={() => stepZoom(1)}
                disabled={zoom === 3}
                aria-label="Phóng to khung ảnh"
                title="Phóng to khung ảnh (ảnh lớn hơn)"
                className="flex h-8 w-8 items-center justify-center rounded-full text-fg/85 transition-colors hover:bg-fg/10 hover:text-fg disabled:opacity-30"
              >
                <ZoomIn size={15} aria-hidden="true" />
              </button>
            </div>
            <Pill active={onlySel} onClick={() => setOnlySel((v) => !v)}>
              <Heart size={14} aria-hidden="true" className={onlySel ? "fill-current" : "text-rose-500"} />
              <span>Đã chọn</span>
              <Num>{sel.size}</Num>
            </Pill>
          </div>
          {activeGroup && activeGroup.subs.length > 0 && (
            <div className="no-scrollbar flex gap-2 overflow-x-auto whitespace-nowrap border-t border-fg/[0.08] px-4 py-2 sm:px-8 sm:py-2.5">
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
        {sections.length > 0 && (
          <div className="flex items-center justify-between gap-2 px-4 pt-3 sm:hidden">
            <span className="text-[11px] text-muted">Chụm 2 ngón để thu phóng khung ảnh</span>
            <div className="inline-flex shrink-0 items-center rounded-full border border-fg/15 bg-surface/80 p-0.5" role="group" aria-label="Thu phóng khung ảnh">
              <button
                type="button"
                onClick={() => stepZoom(-1)}
                disabled={zoom === 0}
                aria-label="Thu nhỏ khung ảnh"
                className="flex h-8 w-8 items-center justify-center rounded-full text-fg/90 active:bg-fg/15 disabled:opacity-30"
              >
                <ZoomOut size={14} aria-hidden="true" />
              </button>
              <span className="min-w-[2.25rem] text-center text-[11px] font-semibold tabular-nums text-muted">
                {cols} cột
              </span>
              <button
                type="button"
                onClick={() => stepZoom(1)}
                disabled={zoom === 3}
                aria-label="Phóng to khung ảnh"
                className="flex h-8 w-8 items-center justify-center rounded-full text-fg/90 active:bg-fg/15 disabled:opacity-30"
              >
                <ZoomIn size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
        <main ref={gridRef} className="px-1 pt-2 sm:px-4">
          {renderedSections.map(({ label, items, total: secTotal, start, end }) => (
            <section
              key={label}
              className="pt-7 first:pt-4"
              style={{ contentVisibility: "auto", containIntrinsicSize: "auto 900px" }}
            >
              <div data-flip={`sec-${label}`} className="mb-3.5 flex items-center gap-3 px-4 sm:px-4">
                <h2 className="shrink-0 text-xs font-extrabold uppercase tracking-[0.18em]">Buổi {label}</h2>
                <span className="shrink-0 rounded-full border border-fg/12 bg-surface px-2.5 py-0.5 text-[11px] tabular-nums text-muted">
                  {start} – {end}
                </span>
                <div className="h-px flex-1 bg-fg/10" />
                <span className="shrink-0 text-xs tabular-nums text-muted">{nf.format(secTotal)} ảnh</span>
              </div>
              <Masonry
                slug={slug}
                items={items}
                cols={cols}
                containerWidth={gridWidth}
                gapPx={gapPx}
                tileWidth={hiResTiles ? 800 : 400}
                compact={zoom === 0}
                sel={sel}
                notes={notes}
                onToggle={toggle}
                onOpen={openById}
              />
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

      {zoomHud && (
        <div
          role="status"
          aria-live="polite"
          className="animate-fade-in pointer-events-none fixed left-1/2 top-20 z-40 -translate-x-1/2 rounded-full border border-white/20 bg-black/80 px-4 py-1.5 text-xs font-semibold tabular-nums text-white shadow-lg"
        >
          {zoomHud}
        </div>
      )}

      {/* ---------------- FLOATING BOTTOM DOCK ---------------- */}
      <div
        className={`pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 transition-all duration-200 ease-out motion-reduce:transition-none ${
          showDock ? "translate-y-0 opacity-100" : "translate-y-24 opacity-0"
        }`}
        aria-hidden={!showDock}
      >
        <div
          className={`mx-auto flex max-w-md items-center gap-1.5 rounded-full border border-fg/15 bg-surface/95 p-1.5 shadow-[0_14px_40px_-8px_rgba(0,0,0,0.55)] ${
            showDock ? "pointer-events-auto" : "pointer-events-none"
          }`}
        >
          <button
            type="button"
            tabIndex={showDock ? 0 : -1}
            onClick={() => setPanel(true)}
            className="flex min-h-11 flex-[1.2] items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-fg/[0.07] active:scale-[0.98]"
          >
            <Heart size={16} aria-hidden="true" className={sel.size ? "fill-rose-500 text-rose-500" : "text-muted"} />
            {sel.size ? (
              <span className="tabular-nums">
                Chọn chỉnh ({nf.format(sel.size)}){noteCount ? ` · ${noteCount} note` : ""}
              </span>
            ) : (
              "Chọn chỉnh & note"
            )}
          </button>
          <button
            type="button"
            tabIndex={showDock ? 0 : -1}
            onClick={() => setDl({ title: "Tải cả album", ids: files.map((f) => f.id) })}
            className="flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-fg transition-opacity hover:opacity-90 active:scale-[0.98]"
          >
            <Download size={16} aria-hidden="true" /> Tải album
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
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex shrink-0 items-center gap-1.5 rounded-full border font-semibold transition-colors active:scale-[0.98] ${
        small ? "min-h-9 px-3.5 py-1.5 text-xs" : "min-h-10 px-4 py-2 text-[13px]"
      } ${
        active
          ? "border-accent bg-accent text-accent-fg shadow-sm"
          : "border-fg/15 bg-surface/75 text-fg/90 hover:border-fg/40 hover:text-fg"
      }`}
    >
      {children}
    </button>
  );
}
const Num = ({ children }: { children: React.ReactNode }) => (
  <span className="font-medium tabular-nums opacity-70">{children}</span>
);

function useBreakpoint(): 0 | 1 | 2 {
  const [bp, setBp] = useState<0 | 1 | 2>(0);
  useEffect(() => {
    const sm = window.matchMedia("(min-width: 640px)");
    const lg = window.matchMedia("(min-width: 1024px)");
    const update = () => setBp(lg.matches ? 2 : sm.matches ? 1 : 0);
    update();
    sm.addEventListener("change", update);
    lg.addEventListener("change", update);
    return () => {
      sm.removeEventListener("change", update);
      lg.removeEventListener("change", update);
    };
  }, []);
  return bp;
}

function useInnerWidth(ref: React.RefObject<HTMLElement>) {
  const [width, setWidth] = useState(0);
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const cs = getComputedStyle(el);
      const inner = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      setWidth((prev) => (Math.abs(prev - inner) >= 0.5 ? inner : prev));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

type TileBox = { x: number; y: number; w: number; h: number };

const PhotoTile = memo(function PhotoTile({
  slug,
  file: f,
  box,
  tileWidth,
  compact,
  selected: on,
  hasNote,
  onToggle,
  onOpen,
}: {
  slug: string;
  file: MediaFile;
  box?: TileBox;
  tileWidth: number;
  compact: boolean;
  selected: boolean;
  hasNote: boolean;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  return (
    <div
      data-pid={f.id}
      data-flip={f.id}
      className={`group overflow-hidden bg-fg/[0.07] ${box ? "absolute" : "relative"} ${
        compact ? "rounded-[2px]" : "rounded-[4px]"
      } ${on ? "ring-2 ring-inset ring-rose-500/85" : ""}`}
      style={
        box
          ? { left: box.x, top: box.y, width: box.w, height: box.h, contain: "layout paint" }
          : { aspectRatio: `${f.w} / ${f.h}`, contain: "layout paint" }
      }
    >
      <button
        type="button"
        aria-label={`Xem ${f.type === "video" ? "video" : "ảnh"} ${f.name}`}
        onPointerDown={f.type === "image" ? () => preloadDecoded(mediaUrl(slug, f.id, 1600, f.u)) : undefined}
        onClick={() => onOpen(f.id)}
        className="absolute inset-0 block h-full w-full cursor-pointer overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={mediaUrl(slug, f.id, tileWidth, f.u)}
          referrerPolicy="no-referrer"
          onError={(e) => fallbackImg(e, slug, f.id, tileWidth)}
          alt={f.name}
          loading="lazy"
          decoding="async"
          fetchPriority="low"
          className="h-full w-full object-cover motion-reduce:transform-none sm:transition-transform sm:duration-500 sm:ease-out sm:group-hover:scale-[1.02]"
        />
      </button>
      {!compact && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/55 to-transparent" />}
      {f.type === "video" && (
        <span
          className={`pointer-events-none absolute left-1.5 top-1.5 flex items-center gap-1 rounded-full bg-black/75 font-medium text-white ${
            compact ? "p-1" : "px-2.5 py-0.5 text-[11px]"
          }`}
        >
          <Play size={compact ? 8 : 10} aria-hidden="true" className="fill-current" /> {!compact && "Video"}
        </span>
      )}
      {compact ? (
        on && (
          <span className="pointer-events-none absolute bottom-1 left-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-rose-500">
            <Heart size={11} aria-hidden="true" className="fill-rose-500" />
          </span>
        )
      ) : (
        <button
          type="button"
          aria-pressed={on}
          aria-label={on ? `Bỏ chọn ${f.name}` : `Chọn ảnh ${f.name}`}
          onClick={() => onToggle(f.id)}
          className={`absolute bottom-1.5 left-1.5 flex h-11 w-11 items-center justify-center rounded-full transition-transform active:scale-90 sm:bottom-2 sm:left-2 sm:h-9 sm:w-9 ${
            on ? "bg-black/70 text-rose-500" : "bg-black/40 text-white/95 hover:bg-black/60"
          }`}
        >
          <Heart size={19} strokeWidth={2} aria-hidden="true" className={on ? "fill-rose-500 text-rose-500" : ""} />
        </button>
      )}
      {hasNote && !compact && (
        <button
          type="button"
          aria-label="Xem ghi chú chỉnh ảnh"
          onPointerDown={f.type === "image" ? () => preloadDecoded(mediaUrl(slug, f.id, 1600, f.u)) : undefined}
          onClick={() => onOpen(f.id)}
          className="absolute bottom-2.5 right-2 flex items-center gap-1 rounded-full bg-black/80 px-2.5 py-1 text-[11px] font-semibold text-amber-300"
        >
          <MessageSquareText size={11} aria-hidden="true" /> Note
        </button>
      )}
    </div>
  );
});

const Masonry = memo(function Masonry({
  slug,
  items,
  cols,
  containerWidth,
  gapPx,
  tileWidth,
  compact,
  sel,
  notes,
  onToggle,
  onOpen,
}: {
  slug: string;
  items: MediaFile[];
  cols: number;
  containerWidth: number;
  gapPx: number;
  tileWidth: number;
  compact: boolean;
  sel: Set<string>;
  notes: Record<string, string>;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  // Trải phẳng toàn bộ PhotoTile dưới 1 container chung để đổi số cột KHÔNG unmount thẻ <img> (FLIP 0-nháy)
  const layout = useMemo(() => {
    if (containerWidth <= 0) return null;
    const colW = (containerWidth - gapPx * (cols - 1)) / cols;
    if (colW <= 0) return null;
    const hs = new Array<number>(cols).fill(0);
    const boxes: TileBox[] = new Array(items.length);
    for (let i = 0; i < items.length; i++) {
      const f = items[i];
      let ci = 0;
      for (let j = 1; j < cols; j++) if (hs[j] < hs[ci]) ci = j;
      const x = ci * (colW + gapPx);
      const y = hs[ci];
      const h = colW * (f.h / f.w);
      hs[ci] = y + h + gapPx;
      boxes[i] = { x, y, w: colW, h };
    }
    const totalH = Math.max(0, Math.max(...hs) - gapPx);
    return { boxes, totalH };
  }, [items, cols, containerWidth, gapPx]);

  return (
    <div
      className={layout ? "relative w-full" : "grid grid-cols-3 gap-1 sm:grid-cols-4 sm:gap-1.5 lg:grid-cols-5"}
      style={layout ? { height: layout.totalH } : undefined}
    >
      {items.map((f, i) => (
        <PhotoTile
          key={f.id}
          slug={slug}
          file={f}
          box={layout?.boxes[i]}
          tileWidth={tileWidth}
          compact={compact}
          selected={sel.has(f.id)}
          hasNote={sel.has(f.id) && Boolean(notes[f.id]?.trim())}
          onToggle={onToggle}
          onOpen={onOpen}
        />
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
      role="dialog"
      aria-modal="true"
      aria-label="Xem ảnh phóng to"
      className={`fixed inset-0 z-50 flex flex-col bg-[#080807] text-white transition-opacity duration-200 ease-out ${
        visiblePhase ? "opacity-100" : "opacity-0"
      }`}
    >
      <div className="flex items-center justify-between px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
        <div className="flex items-center gap-2.5 text-xs text-white/75">
          <span className="font-semibold tabular-nums text-white">
            {safeIndex + 1} / {items.length}
          </span>
          <span className="h-1 w-1 rounded-full bg-white/35" aria-hidden="true" />
          <span className="tabular-nums">{f.t.slice(11, 16)}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Ghi chú chỉnh ảnh"
            aria-expanded={editingNote}
            onClick={() => setEditingNote((v) => !v)}
            className={`flex min-h-10 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors active:scale-95 ${
              note.trim() || editingNote
                ? "bg-amber-300 text-[#12100e]"
                : "border border-white/25 bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            <MessageSquareText size={14} aria-hidden="true" /> {note.trim() ? "Sửa note" : "Ghi chú"}
          </button>
          <button
            type="button"
            aria-label={on ? "Bỏ chọn ảnh" : "Chọn ảnh chỉnh"}
            aria-pressed={on}
            onClick={() => onToggle(f.id)}
            className="flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-white/10 active:scale-90"
          >
            <Heart size={22} aria-hidden="true" className={on ? "fill-rose-500 text-rose-500" : ""} />
          </button>
          <a
            aria-label="Tải về"
            href={downloadUrl(slug, f.id)}
            download
            className="flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-white/10 active:scale-90"
          >
            <Download size={21} aria-hidden="true" />
          </a>
          <button
            type="button"
            aria-label="Đóng"
            onClick={requestClose}
            className="flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-white/10 active:scale-90"
          >
            <X size={24} aria-hidden="true" />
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
              type="button"
              aria-label="Ảnh trước"
              onClick={prev}
              className="absolute left-3 top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/65 transition-colors hover:bg-white/15 active:scale-95 md:flex"
            >
              <ChevronLeft size={24} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Ảnh sau"
              onClick={next}
              className="absolute right-3 top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/65 transition-colors hover:bg-white/15 active:scale-95 md:flex"
            >
              <ChevronRight size={24} aria-hidden="true" />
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
                className="min-w-0 flex-1 rounded-full border border-white/30 bg-white/10 px-4 py-2.5 text-base text-white placeholder:text-white/50 focus:border-white focus:outline-none focus:ring-2 focus:ring-white/30 sm:text-sm"
              />
              <button type="submit" className="min-h-11 shrink-0 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-[#12100e]">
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
  const titleId = useId();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="animate-fade-in fixed inset-0 z-[60] flex items-end justify-center bg-black/75 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`animate-slide-up flex w-full max-w-2xl flex-col border border-fg/12 bg-surface text-fg shadow-2xl ${
          full ? "h-full sm:h-[90svh] sm:rounded-3xl" : "max-h-[90svh] rounded-t-3xl sm:rounded-3xl"
        }`}
      >
        <div className="flex items-center justify-between border-b border-fg/10 px-5 py-3.5">
          <h3 id={titleId} className="text-base font-bold tracking-tight">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-10 w-10 items-center justify-center rounded-full text-muted transition-colors hover:bg-fg/10 hover:text-fg"
          >
            <X size={20} aria-hidden="true" />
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
                    className="mt-1.5 w-full rounded-xl border border-fg/15 bg-surface px-3 py-2 text-base placeholder:text-muted/65 focus:border-accent/70 focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-xs"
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
              className="w-full rounded-xl border border-fg/15 bg-bg/75 px-3.5 py-2.5 text-base placeholder:text-muted/65 focus:border-accent/70 focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-xs"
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
