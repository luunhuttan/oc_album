"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function Login() {
  const [key, setKey] = useState("");
  const [err, setErr] = useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = await fetch("/api/admin-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key }),
    });
    if (r.ok) router.refresh();
    else setErr(true);
  }

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-lg font-extrabold tracking-wide">Ốc Photography</p>
      <p className="text-sm opacity-60">Khu vực quản trị · nhập mã để xem danh sách album</p>
      <form onSubmit={submit} className="flex w-full max-w-xs flex-col gap-3">
        <input
          type="password"
          value={key}
          onChange={(e) => {
            setKey(e.target.value);
            setErr(false);
          }}
          placeholder="Mã quản trị"
          className="rounded-full border border-fg/40 bg-transparent px-5 py-3 text-center outline-none focus:border-fg"
        />
        {err && <p className="text-sm text-red-400">Sai mã.</p>}
        <button disabled={!key} className="rounded-full bg-accent py-3 font-semibold text-accent-fg disabled:opacity-50">
          Vào
        </button>
      </form>
    </main>
  );
}
