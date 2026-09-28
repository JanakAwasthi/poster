"use client";

import Link from "next/link";

/* Replaces the root layout when it itself fails, so it defines its own
   <html>/<body> and cannot rely on the layout's font variables — system
   stack only, one inline stylesheet, no client assets. */
export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "1.5rem",
          padding: "4rem 1.5rem",
          textAlign: "center",
          backgroundColor: "#e9eaec",
          color: "#1b1d20",
          fontFamily:
            "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
        }}
      >
        <p
          style={{
            margin: 0,
            fontSize: "0.8rem",
            fontWeight: 700,
            letterSpacing: "0.3em",
            textTransform: "uppercase",
            color: "#e5484d",
          }}
        >
          Error · the board lost power
        </p>
        <h1
          style={{
            margin: 0,
            fontSize: "clamp(2.25rem, 6vw, 4rem)",
            lineHeight: 1.05,
            fontWeight: 700,
          }}
        >
          The board went dark.
        </h1>
        <p style={{ margin: 0, maxWidth: "28rem", color: "#4a4d52" }}>
          An error in the page shell took the lights out. Reloading usually
          brings them back.
        </p>
        {error.digest ? (
          <p
            style={{
              margin: 0,
              fontSize: "0.75rem",
              letterSpacing: "0.08em",
              color: "#7a7d82",
            }}
          >
            Ref: {error.digest}
          </p>
        ) : null}
        <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => retry()}
            style={{
              border: "1px solid #14161a",
              backgroundColor: "#14161a",
              color: "#ffb020",
              padding: "0.7rem 1.4rem",
              fontSize: "0.9rem",
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              cursor: "pointer",
            }}
          >
            Try again
          </button>
          <Link
            href="/"
            style={{
              border: "1px solid #14161a",
              backgroundColor: "transparent",
              color: "#14161a",
              padding: "0.7rem 1.4rem",
              fontSize: "0.9rem",
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              textDecoration: "none",
            }}
          >
            Back to the landing
          </Link>
        </div>
      </body>
    </html>
  );
}
