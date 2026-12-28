import { redirect } from "next/navigation";
import { getVerifiedSessionProfile } from "@/lib/auth";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getVerifiedSessionProfile();

  if (!session) {
    redirect("/login");
  }

  if (session.profile.system_role !== "admin") {
    redirect("/mi-dia");
  }

  return <>{children}</>;
}
