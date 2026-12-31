"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Lock } from "lucide-react";

export default function Unlock({ slug, title }: { slug: string; title: string }) {
  const [pw, setPw] = useState("");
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
      <div className="w-full max-w-sm rounded-3xl border border-fg/12 bg-surface p-8 text-center shadow-[0_20px_50px_-24px_rgba(0,0,0,0.4)]">
        <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-muted">Ốc Photography</p>
        <div className="mx-auto mt-5 flex h-12 w-12 items-center justify-center rounded-full border border-fg/15 bg-bg text-fg/80">
          <Lock size={19} />
        </div>
        <h1 className="mt-4 font-serif text-3xl font-medium tracking-tight">{title}</h1>
        <p className="mt-1.5 text-xs text-muted">Album riêng tư · nhập mật khẩu để mở xem ảnh</p>

        <form onSubmit={submit} className="mt-6 flex flex-col gap-3">
          <input
            type="password"
            value={pw}
            onChange={(e) => {
              setPw(e.target.value);
              setErr(false);
            }}
            placeholder="Nhập mật khẩu"
            autoFocus
            className="rounded-xl border border-fg/20 bg-bg/70 px-4 py-3 text-center text-sm outline-none transition-colors placeholder:text-muted/60 focus:border-fg/60"
          />
          {err && <p className="text-xs font-medium text-red-400">Sai mật khẩu, bạn kiểm tra lại nhé.</p>}
          <button
            disabled={busy || !pw}
            className="rounded-full bg-accent py-3 text-sm font-semibold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-45"
          >
            {busy ? "Đang mở..." : "Mở album"}
          </button>
        </form>
      </div>

      <Link href="/" className="mt-6 inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-fg">
        <ArrowLeft size={14} /> Quay lại danh sách album
      </Link>
    </main>
  );
}
