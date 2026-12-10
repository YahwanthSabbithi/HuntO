"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { Shell } from "../../components/chrome";
import { useSession } from "../../lib/session";

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const { ready, token, user } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (!ready) return;
    if (!token) router.replace("/login");
    else if (user && !user.onboardingCompleted && pathname !== "/onboarding") router.replace("/onboarding");
    else if (user?.onboardingCompleted && pathname === "/onboarding") router.replace("/dashboard");
  }, [ready, token, user, pathname, router]);
  if (!ready || !user) return <div className="boot">Loading HuntO…</div>;
  if (!user.onboardingCompleted && pathname !== "/onboarding") return <div className="boot">Opening onboarding…</div>;
  if (pathname === "/onboarding") return children;
  return <Shell>{children}</Shell>;
}
