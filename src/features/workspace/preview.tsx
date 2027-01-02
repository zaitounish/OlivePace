"use client";

import { useEffect, useState } from "react";
import type { Preferences } from "@/lib/preferences";
import { dataSchema } from "../data/schema";
import { migrateCategories } from "../planning/categories";
import { sampleData } from "./sample";
import { MacWorkspace as Workspace } from "../../../desktop/mac/shell";
import type { Data } from "./model";

const key = "olivepace:preview:v1";

export function Preview({ preferences }: { preferences: Preferences }) {
  const [data, setData] = useState<Data | null>(null);
  const [device, setDevice] = useState("");
  const [error, setError] = useState(false);
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    const load = () => {
      const deviceKey = key + ":device";
      try {
        const id = localStorage.getItem(deviceKey) ?? crypto.randomUUID();
        localStorage.setItem(deviceKey, id);
        setDevice(id);
      } catch {
        setDevice(crypto.randomUUID());
      }
      try {
        const raw = localStorage.getItem(key);
        const previous: Data = raw ? dataSchema.parse(JSON.parse(raw)) : sampleData(Date.now());
        const record = migrateCategories(previous, Date.now());
        if (!raw || record !== previous) localStorage.setItem(key, JSON.stringify(record));
        setData(record);
      } catch {
        setError(true);
        setData((previous) => previous ?? sampleData(Date.now()));
      }
    };
    load();
    const sync = (event: StorageEvent) => {
      if (event.key === key) load();
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  if (process.env.NODE_ENV !== "development") return null;
  const warning = error && (
    <p role="alert">
      {preferences.locale === "en"
        ? "Preview storage unavailable. Changes might not be saved."
        : "التخزين مش متاح. التغييرات ممكن ما تتحفظش."}
    </p>
  );
  if (!data) return warning || <main className="p-8">OlivePace…</main>;
  return (
    <Workspace
      data={data}
      device={device}
      preferences={preferences}
      preview
      sync={{ status: error ? "storage" : "offline", pending: false, message: error
        ? (preferences.locale === "en" ? "Preview storage unavailable" : "التخزين مش متاح")
        : (preferences.locale === "en" ? "Local preview · Sample data" : "معاينة محلية · بيانات تجريبية"), retry: () => location.reload() }}
      exit={() => location.assign("/sign-in")}
      canDelete={false}
      onChange={(patch, replace) => {
        const next = replace ? (patch as Data) : { ...data, ...patch };
        setData(next);
        if (error) return;
        try {
          localStorage.setItem(key, JSON.stringify(next));
          setError(false);
        } catch {
          setError(true);
        }
      }}
    />
  );
}
