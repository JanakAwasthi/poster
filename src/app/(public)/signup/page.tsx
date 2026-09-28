import type { Metadata } from "next";

import { AuthCard } from "@/components/auth-card";

export const metadata: Metadata = {
  title: "Create an account",
  description: "Create a Poster account.",
};

export default function SignupPage() {
  return (
    <main className="min-h-[60vh]">
      <AuthCard mode="signup" />
    </main>
  );
}
