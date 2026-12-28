import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return { id: "/", name: "AEC Guild", short_name: "AEC Guild", description: "Specialist recruitment for the built environment", start_url: "/", scope: "/", display: "standalone", background_color: "#f7f7f2", theme_color: "#192d29", icons: [
    { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ], shortcuts: [{ name: "Explore jobs", url: "/jobs" }, { name: "Hire talent", url: "/employers/hire" }] };
}
