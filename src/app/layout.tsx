import { appearanceBoot } from "@/lib/appearance";
import type { ReactNode } from "react";
import { defaultPalette, directionFor } from "@/lib/preferences";
import { requestPreferences } from "@/lib/request-preferences";
import { OfflineSupport } from "@/features/sync/register";
import "./palettes.css";
import "../../desktop/mac/styles/base.css";
import "../../desktop/mac/styles/smart.css";
import "../../desktop/mac/styles/app.css";
import "../../desktop/mac/styles/scenes.css";
import "./portable.css";

export const metadata = {
  applicationName: "OlivePace",
  icons: { icon: "/olivepace.svg", apple: "/apple-touch-icon.png" },
};
export const viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f8f7" },
    { media: "(prefers-color-scheme: dark)", color: "#101816" },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { locale, theme, palette = defaultPalette } = await requestPreferences();
  return (
    <html lang={locale} dir={directionFor(locale)} data-theme={theme} data-palette={palette} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: appearanceBoot }} />
      </head>
      <body>
        <OfflineSupport locale={locale} />
        {children}
      </body>
    </html>
  );
}
