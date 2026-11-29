import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Guldkorn",
    short_name: "Guldkorn",
    description: "Familiens guldkorn – citater og billeder.",
    lang: "da",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fbf5ea",
    theme_color: "#fbf5ea",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Tilføj guldkorn", short_name: "Tilføj", url: "/ny" },
      { name: "Tilfældigt guldkorn", short_name: "Tilfældigt", url: "/tilfaeldig" },
    ],
  };
}
