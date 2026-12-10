import type { Metadata } from "next";
import { SessionProvider } from "../lib/session";
import "./styles.css";

export const metadata: Metadata = {
  title: "HuntO",
  description: "Discover jobs, score them against your verified profile, and prepare accurate applications.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
