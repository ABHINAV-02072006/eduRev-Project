import type { MetadataRoute } from "next";

// P (docs/modules/pwa.md): makes REVALANCHE installable ("Install app" / "Add to Home Screen"). It opens full screen
// on the dashboard (signed-out users land on the login page as usual). Served at /manifest.webmanifest.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "REVALANCHE: Institutional Earning OS",
    short_name: "REVALANCHE",
    description: "Train, bid on curated client work, deliver on time and keep a verified record of it.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#F7F7F6",
    theme_color: "#30343B",
    categories: ["education", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Find work", short_name: "Opportunities", url: "/opportunities", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Messages", url: "/messages", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Verify a certificate", short_name: "Verify", url: "/verify", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
