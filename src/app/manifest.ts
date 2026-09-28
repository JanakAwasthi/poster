import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Poster — the noticeboard",
    short_name: "Poster",
    description:
      "Notices for Nepal: water cuts, road diversions, lost and found, rooms to rent, local events. One public board, pasted up by the people actually there.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#e9eaec",
    theme_color: "#14161a",
    icons: [
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
      {
        src: "/icon.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/apple-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  };
}
