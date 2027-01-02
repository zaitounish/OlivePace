import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignIn } from "@/features/sign-in/sign-in";
import { copy } from "@/features/sign-in/copy";
import { requestPreferences } from "@/lib/request-preferences";
import { publicPage, siteDescription, siteOrigin, siteTitle } from "@/lib/site";
import { publicConfig } from "@/lib/supabase/config";
import { verifiedUser } from "@/lib/supabase/server";

const pageTitles = { en: siteTitle, "ar-EG": copy["ar-EG"].heading + " · OlivePace" };
const image = {
  url: siteOrigin + "/olivepace-social.png",
  width: 1200,
  height: 630,
  alt: "OlivePace logo and “Grow at your own pace” above a sunlit olive grove by the sea.",
};

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await requestPreferences();
  const social = { title: siteTitle, description: siteDescription, images: [image] };
  return {
    title: { absolute: pageTitles[locale] },
    alternates: { canonical: publicPage },
    robots: { index: true, follow: true },
    openGraph: {
      ...social,
      url: publicPage,
      siteName: "OlivePace",
      type: "website",
      locale: "en_US",
      alternateLocale: ["ar_EG"],
    },
    twitter: { ...social, card: "summary_large_image" },
  };
}

// Only static product information belongs in the public structured data.
const software = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "OlivePace",
  url: publicPage,
  description: siteDescription,
  image: image.url,
  applicationCategory: "UtilitiesApplication",
  applicationSubCategory: "Productivity",
  operatingSystem: ["Web", "Windows", "macOS", "Linux"],
  featureList: ["Installable progressive web app (PWA)", "Focus timer", "Task planning", "Habit and goal tracking"],
  inLanguage: ["en", "ar-EG"],
  isAccessibleForFree: true,
  license: "https://opensource.org/license/MIT",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};
const jsonLd = JSON.stringify(software).replace(/</g, "\\u003c");

export default async function SignInPage({ searchParams }: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (await verifiedUser()) redirect("/today");
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <SignIn
        pageTitles={pageTitles}
        initialPreferences={await requestPreferences()}
        connected={!!publicConfig()}
        callbackFailed={(await searchParams).error === "callback"}
      />
    </>
  );
}
