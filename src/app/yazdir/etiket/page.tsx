import { headers } from "next/headers";
import { EtiketBaski } from "@/components/EtiketBaski";
import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { etiketSablonlari } from "@/lib/etiket";
import { aracEtiketi, sayfadaki, yerlestir } from "@/lib/etiketHesap";
import { EtiketPano } from "./EtiketPano";

export const metadata = { title: "QR etiket" };

/** "CANYON CANYON REDROCK" gibi baştaki tekrarı temizler */
function etiketAdi(s: string): string {
  let k = s.trim().split(/\s+/);
  for (let n = Math.floor(k.length / 2); n >= 1; n--) {
    if (k.slice(0, n).join(" ") === k.slice(n, 2 * n).join(" ")) {
      k = k.slice(n);
      break;
    }
  }
  return k.join(" ");
}

export default async function EtiketYazdir({ searchParams }: { searchParams: Promise<{ id?: string | string[]; s?: string; bos?: string }> }) {
  await yetkiIste("arac.gor");
  const p = await searchParams;
  // ?id=1,2,3 ya da listeden işaretlenenler: ?id=1&id=2
  const idler = [p.id ?? []]
    .flat()
    .join(",")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 300);
  const araclar = await db.arac.findMany({ where: { id: { in: idler } }, include: { model: { include: { marka: true } } }, orderBy: { id: "asc" } });

  // QR, aracın ERP sayfasını açar (konum değiştirme ve geçmiş oradan)
  const h = await headers();
  const kok = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const [sablonlar, firma] = await Promise.all([etiketSablonlari(), uygulamaAdi()]);
  const s = sablonlar.find((x) => x.id === Number(p.s)) ?? sablonlar.find((x) => x.aracVarsayilan) ?? sablonlar[0];
  if (!s || !araclar.length) return <main className="p-8 text-sm text-zinc-600">{s ? "Yazdırılacak araç seçilmedi." : "Etiket şablonu tanımlı değil; Ayarlar → Stok'tan eklenir."}</main>;
  const etiketler = araclar.map((a) => aracEtiketi({ id: a.id, sase: a.sase, adres: `${kok}/araclar/${a.id}`, ad: etiketAdi(a.model ? `${a.model.marka.ad} ${a.model.model} ${a.model.altModel}` : "") }));
  const uyari = etiketler.map((u) => yerlestir(s, u).uyari).find(Boolean);
  const bos = Math.min(sayfadaki(s) - 1, Math.max(0, Math.floor(Number(p.bos)) || 0));
  return (
    <EtiketBaski s={s} etiketler={etiketler} bos={bos} firma={firma}>
      <EtiketPano sablonlar={sablonlar} s={s} bos={bos} />
      {uyari && <span className="text-red-700">{uyari}</span>}
    </EtiketBaski>
  );
}
