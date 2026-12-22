"use server";

import { redirect } from "next/navigation";
import { clearAdminSessionCookie, requireAdminSession } from "@/lib/session";

/** Ends the admin session in this browser and returns to the login page. */
export async function logoutAction(): Promise<void> {
  await requireAdminSession();
  await clearAdminSessionCookie();
  redirect("/admin/login");
}
