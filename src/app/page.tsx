import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { getDashboardPathForRole } from "@/lib/tenant-scope";

export default async function HomePage() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  redirect(getDashboardPathForRole(session.role));
}
