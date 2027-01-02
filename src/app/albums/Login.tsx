"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, Lock } from "lucide-react";

export default function Login({ devDefault }: { devDefault?: boolean }) {
  const [key, setKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await fetch("/api/admin-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key }),
    });
    setBusy(false);
    if (r.ok) router.refresh();
    else setErr(true);
  }

  return (
    <main className="flex min-h-svh flex-col items-center justify-center px-5 py-12">
      <div className="w-full max-w-sm rounded-3xl border border-fg/12 bg-surface p-7 text-center shadow-[0_24px_60px_-24px_rgba(0,0,0,0.55)] sm:p-8">
        <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-muted">Ốc Photography</p>
        <div className="mx-auto mt-5 flex h-12 w-12 items-center justify-center rounded-full border border-fg/15 bg-bg text-fg/85">
          <Lock size={19} aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-balance font-serif text-3xl font-medium">Quản trị giao ảnh</h1>
        <p className="mt-1.5 text-sm text-muted">Đăng nhập để tạo và quản lý album khách hàng</p>
        {devDefault && (
          <p className="mt-3 rounded-xl border border-fg/15 bg-bg/70 px-3 py-1.5 text-xs text-muted">
            Mật khẩu test local: <strong className="text-fg">admin123</strong>
          </p>
        )}

        <form onSubmit={submit} className="mt-6 flex flex-col gap-3">
          <label htmlFor="admin-password" className="sr-only">
            Mật khẩu quản trị
          </label>
          <div className="relative">
            <input
              id="admin-password"
              type={showKey ? "text" : "password"}
              autoComplete="current-password"
              value={key}
              onChange={(e) => {
                setKey(e.target.value);
                setErr(false);
              }}
              aria-invalid={err}
              placeholder="Mật khẩu quản trị"
              autoFocus
              className="w-full rounded-xl border border-fg/20 bg-bg/80 py-3 pl-4 pr-11 text-center text-base transition-colors placeholder:text-muted/65 focus:border-accent/70 focus:outline-none focus:ring-2 focus:ring-accent/25 sm:text-sm"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              aria-label={showKey ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition-colors hover:text-fg"
            >
              {showKey ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            </button>
          </div>
          {err && (
            <p role="alert" className="text-xs font-medium text-red-400">
              Sai mật khẩu, thử lại nhé.
            </p>
          )}
          <button
            disabled={busy || !key}
            className="min-h-11 rounded-full bg-accent py-3 text-sm font-semibold text-accent-fg transition-opacity hover:opacity-90 active:scale-[0.99] disabled:opacity-45"
          >
            {busy ? "Đang đăng nhập..." : "Vào quản trị"}
          </button>
        </form>
      </div>

      <Link href="/" className="mt-6 inline-flex min-h-11 items-center gap-1.5 px-3 text-xs text-muted transition-colors hover:text-fg">
        <ArrowLeft size={14} aria-hidden="true" /> Về trang danh sách album
      </Link>
    </main>
  );
}
