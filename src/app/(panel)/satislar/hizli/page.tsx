import { redirect } from "next/navigation";

/** Hızlı satış ayrı ekran değil; eski bağlantı ve yer imleri tek satış ekranına gider */
export default async function EskiHizliSatis({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const p = await searchParams;
  const q = new URLSearchParams(["kayit", "teklif", "surec"].flatMap((a) => (typeof p[a] === "string" ? [[a, p[a]]] : [])));
  redirect(`/satislar/yeni${q.size ? `?${q}` : ""}`);
}
