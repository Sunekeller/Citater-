import { requireUser } from "@/lib/auth/session";

// Alt herunder kræver login og må aldrig caches på tværs af brugere.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  return <>{children}</>;
}
