import type { Metadata } from "next";

import { AuthCard } from "@/components/auth-card";

export const metadata: Metadata = {
  title: "Log in",
  description: "Log in to Poster.",
};

export default function LoginPage() {
  return (
    <main className="min-h-[60vh]">
      <AuthCard mode="login" />
    </main>
  );
}
