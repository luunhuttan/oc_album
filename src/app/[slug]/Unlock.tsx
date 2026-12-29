"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";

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
    <main className="flex min-h-svh flex-col items-center justify-center gap-5 px-6 text-center">
      <p className="text-lg font-extrabold tracking-wide">Ốc Photography</p>
      <Lock size={22} className="opacity-60" />
      <h1 className="text-2xl font-extrabold">{title}</h1>
      <p className="text-sm opacity-60">Album được bảo vệ bằng mật khẩu</p>
      <form onSubmit={submit} className="flex w-full max-w-xs flex-col gap-3">
        <input
          type="password"
          value={pw}
          onChange={(e) => {
            setPw(e.target.value);
            setErr(false);
          }}
          placeholder="Mật khẩu"
          className="rounded-full border border-fg/40 bg-transparent px-5 py-3 text-center outline-none focus:border-fg"
        />
        {err && <p className="text-sm text-red-400">Sai mật khẩu, thử lại nhé.</p>}
        <button disabled={busy || !pw} className="rounded-full bg-accent py-3 font-semibold text-accent-fg disabled:opacity-50">
          Xem album
        </button>
      </form>
    </main>
  );
}
