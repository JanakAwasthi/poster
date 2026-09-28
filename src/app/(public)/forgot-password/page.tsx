import type { Metadata } from "next";

import { AuthCard } from "@/components/auth-card";

export const metadata: Metadata = {
  title: "Reset your password",
  description: "Request a password reset link for Poster.",
};

export default function ForgotPasswordPage() {
  return (
    <main className="min-h-[60vh]">
      <AuthCard mode="forgot" />
    </main>
  );
}
