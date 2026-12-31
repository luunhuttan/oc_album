import "server-only";
import { createHash, timingSafeEqual } from "crypto";

export const ADMIN_COOKIE = "ocp_admin";

export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

// shortcut: in local dev without ADMIN_PASSWORD/REFRESH_SECRET, fallback "admin123" so admin can be tested immediately; strictly disabled in production
export function isDevDefaultPassword(): boolean {
  return process.env.NODE_ENV !== "production" && !process.env.ADMIN_PASSWORD && !process.env.REFRESH_SECRET;
}

export function getAdminPassword(): string {
  return process.env.ADMIN_PASSWORD || process.env.REFRESH_SECRET || (isDevDefaultPassword() ? "admin123" : "");
}

export function adminToken(): string {
  const secret = getAdminPassword();
  return createHash("sha256").update(`admin:${secret}:${process.env.REFRESH_SECRET || ""}`).digest("hex");
}

export function verifyAdminPassword(input?: string): boolean {
  const secret = getAdminPassword();
  return Boolean(secret && input && safeEqual(input, secret));
}

export function isAdminCookie(cookieValue?: string): boolean {
  const secret = getAdminPassword();
  return Boolean(secret && cookieValue && safeEqual(cookieValue, adminToken()));
}
