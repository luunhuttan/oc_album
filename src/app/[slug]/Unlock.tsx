"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, Lock } from "lucide-react";

export default function Unlock({ slug, title }: { slug: string; title: string }) {
  const [pw, setPw] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await fetch("/api/unlock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, password: pw }),
    });
    setBusy(false);
    if (r.ok) router.refresh();
    else setErr(true);
  }

  return (
    <main className="flex min-h-svh flex-col items-center justify-center px-5 py-12">
      <div className="w-full max-w-sm rounded-3xl border border-fg/12 bg-surface p-7 text-center shadow-[0_24px_60px_-24px_rgba(0,0,0,0.55)] sm:p-8">
        <a
          href="https://ocphotography.vn/"
          className="text-[11px] font-bold uppercase tracking-[0.22em] text-muted transition-colors hover:text-fg"
        >
          Ốc Photography
        </a>
        <div className="mx-auto mt-5 flex h-12 w-12 items-center justify-center rounded-full border border-fg/15 bg-bg text-fg/85">
          <Lock size={19} aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-balance font-serif text-3xl font-medium tracking-tight">{title}</h1>
        <p className="mt-1.5 text-sm text-muted">Album riêng tư · nhập mật khẩu để mở xem ảnh</p>

        <form onSubmit={submit} className="mt-6 flex flex-col gap-3">
          <label htmlFor="album-password" className="sr-only">
            Mật khẩu album
          </label>
          <div className="relative">
            <input
              id="album-password"
              type={showPw ? "text" : "password"}
              autoComplete="current-password"
              value={pw}
              onChange={(e) => {
                setPw(e.target.value);
                setErr(false);
              }}
              aria-invalid={err}
              placeholder="Nhập mật khẩu"
              autoFocus
              className="w-full rounded-xl border border-fg/20 bg-bg/80 py-3 pl-4 pr-11 text-center text-base transition-colors placeholder:text-muted/65 focus:border-accent/70 focus:outline-none focus:ring-2 focus:ring-accent/25 sm:text-sm"
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              aria-label={showPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition-colors hover:text-fg"
            >
              {showPw ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            </button>
          </div>
          {err && (
            <p role="alert" className="text-xs font-medium text-red-400">
              Sai mật khẩu, bạn kiểm tra lại nhé.
            </p>
          )}
          <button
            disabled={busy || !pw}
            className="min-h-11 rounded-full bg-accent py-3 text-sm font-semibold text-accent-fg transition-opacity hover:opacity-90 active:scale-[0.99] disabled:opacity-45"
          >
            {busy ? "Đang mở..." : "Mở album"}
          </button>
        </form>
      </div>

      <Link href="/" className="mt-6 inline-flex min-h-11 items-center gap-1.5 px-3 text-xs text-muted transition-colors hover:text-fg">
        <ArrowLeft size={14} aria-hidden="true" /> Quay lại danh sách album
      </Link>
    </main>
  );
}
