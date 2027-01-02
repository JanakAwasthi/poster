import { ImageResponse } from "next/og";

export const alt = "Poster — the noticeboard for Nepal";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

/* Satori ships one default face, so Latin only here — the wordmark's
   Devanagari twin lives in the favicon instead. */
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#14161a",
          color: "#f6f6f4",
          padding: "72px",
          borderTop: "24px solid #f2f2ef",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              backgroundColor: "#f2f2ef",
              color: "#14161a",
              padding: "12px 28px",
              fontSize: 46,
              fontWeight: 700,
              letterSpacing: "10px",
            }}
          >
            POSTER
          </div>
          <div
            style={{
              fontSize: 28,
              color: "#9a9c9f",
              letterSpacing: "6px",
            }}
          >
            NOTICEBOARD · NEPAL
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 88, fontWeight: 700, lineHeight: 1.02 }}>
            Water cuts, rooms,
          </div>
          <div style={{ fontSize: 88, fontWeight: 700, lineHeight: 1.02 }}>
            lost things, notices.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 26,
            letterSpacing: "4px",
          }}
        >
          <span style={{ color: "#f2f2ef" }}>POST · REVIEW · READ</span>
          <span style={{ color: "#9a9c9f" }}>EVERYTHING ON YOUR STREET</span>
        </div>
      </div>
    ),
    { ...size },
  );
}
