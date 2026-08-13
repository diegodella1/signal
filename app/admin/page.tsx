import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AdminConsole } from "@/components/admin/admin-console";
import { ADMIN_COOKIE, getAdminSession } from "@/lib/auth/admin-session";

export const metadata: Metadata = { title: "Owner console — SIGNAL", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!(await getAdminSession(token))) redirect("/admin/login");
  return <AdminConsole />;
}
