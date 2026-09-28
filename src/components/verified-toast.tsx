"use client";

import { useEffect } from "react";
import { toast } from "sonner";

/**
 * One-shot "email verified" celebration. Mounted only when the proxy has just
 * exchanged the signup confirmation code (`?verified=1`), then strips the
 * flag from the URL so a refresh doesn't repeat it. The toast auto-dismisses
 * like every other success message.
 */
export function VerifiedToast() {
  useEffect(() => {
    toast.success("✓ Email verified — welcome to Poster", {
      id: "email-verified",
    });
    window.history.replaceState(null, "", "/onboarding");
  }, []);

  return null;
}
