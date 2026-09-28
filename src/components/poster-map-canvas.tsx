"use client";

import L from "leaflet";
import { MapContainer, Marker, Popup, TileLayer } from "react-leaflet";

import { mapAttribution, mapTileUrl } from "@/lib/supabase/env";

import "leaflet/dist/leaflet.css";

export type PosterMapProps = {
  lat: number;
  lng: number;
  /** The poster's location label — shown in the pin popup. */
  place: string | null;
  /** Category initial rendered inside the pin bubble. */
  letter: string;
  /** Category colour for the pin bubble (crimson by default). */
  color?: string;
};

/**
 * One notice, one pin. Same divIcon trick as the old wall map: Leaflet's
 * default marker images 404 under webpack, and a coloured bubble wants
 * custom HTML. The pin drops in via `.map-pin` in globals.css; clicking it
 * opens a popup with an external maps link (the location stays one tap
 * away without shipping an in-app route for it).
 */
function pinIcon(letter: string, color: string): L.DivIcon {
  const safe = letter.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ] ?? char,
  );
  return L.divIcon({
    className: "",
    html: `<div class="map-pin" style="animation-delay:120ms"><div class="map-pin-bubble" style="background:${color}">${safe}</div></div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 32],
    popupAnchor: [0, -30],
  });
}

function mapsHref(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat},${lng}`;
}

export default function PosterMapCanvas({
  lat,
  lng,
  place,
  letter,
  color = "#c1121f",
}: PosterMapProps) {
  return (
    <MapContainer
      center={[lat, lng]}
      zoom={14}
      className="h-[240px] w-full border border-line-strong"
      scrollWheelZoom
    >
      <TileLayer url={mapTileUrl()} attribution={mapAttribution()} />
      <Marker position={[lat, lng]} icon={pinIcon(letter, color)}>
        <Popup maxWidth={240}>
          <div className="min-w-44">
            <p className="mono text-[0.65rem] font-semibold uppercase tracking-widest text-crimson">
              Notice location
            </p>
            <p className="mt-1 font-display text-base leading-snug text-ink">
              {place ?? "Kathmandu, Nepal"}
            </p>
            <a
              href={mapsHref(lat, lng)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-block rounded-md border border-line-strong px-2.5 py-1 text-xs font-semibold text-ink transition-colors hover:border-ink hover:text-crimson"
            >
              Open in maps →
            </a>
          </div>
        </Popup>
      </Marker>
    </MapContainer>
  );
}
