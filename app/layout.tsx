import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "localhost:3001";
  const protocol = requestHeaders.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const origin = `${protocol}://${host}`;

  return {
    metadataBase: new URL(origin),
    title: "Wuhu Island Explorer",
    description: "Walk, swim, drive, and fly across Wuhu Island in an immersive 3D expedition.",
    openGraph: {
      title: "Wuhu Island Explorer",
      description: "Walk, swim, drive, and fly across the island.",
      type: "website",
      url: origin,
      images: [{ url: `${origin}/og.png`, width: 1672, height: 940, alt: "Wuhu Island Explorer" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "Wuhu Island Explorer",
      description: "Walk, swim, drive, and fly across the island.",
      images: [`${origin}/og.png`],
    },
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
