import type { MetadataRoute } from "next";
import { publicPage } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: publicPage }];
}
