import { redirect } from "next/navigation";
import { getVerifiedSessionProfile } from "@/lib/auth";

export default async function HomePage() {
  const session = await getVerifiedSessionProfile();

  if (!session) {
    redirect("/login");
  }

  if (session.profile.system_role === "admin") {
    redirect("/admin/dashboard");
  }

  redirect("/mi-dia");
}
