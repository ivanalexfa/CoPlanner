import { redirect } from "next/navigation";
import { getVerifiedSessionProfile } from "@/lib/auth";
import AppShell from "@/components/layout/AppShell";

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getVerifiedSessionProfile();

  if (!session) {
    redirect("/login");
  }

  return <AppShell initialProfile={session.profile}>{children}</AppShell>;
}
