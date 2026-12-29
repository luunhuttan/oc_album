import "server-only";
import { createHash } from "crypto";

export const ADMIN_COOKIE = "ocp_admin";
export const adminToken = () =>
  createHash("sha256").update(`admin:${process.env.REFRESH_SECRET || ""}`).digest("hex");
