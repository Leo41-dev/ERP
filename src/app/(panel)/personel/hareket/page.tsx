import type { PersonelHareketTur } from "@prisma/client";
import { notFound } from "next/navigation";
import { Kart, SayfaBaslik } from "@/components/ui";
import { tarih, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { odemeHesapSecenekleri } from "@/lib/finans";
import { yetkiIste } from "@/lib/oturum";
import { personelBakiyeleri } from "@/lib/personel";
import { HAREKET_AD, ayAdi, ayYaz } from "@/lib/personelHesap";
import { HareketFormu } from "../Formlar";
import { numara } from "../secenek";

export const metadata = { title: "Avans ve ödeme" };

export default async function PersonelHareketi({ searchParams }: { searchParams: Promise<{ personel?: string; tur?: string }> }) {
  await yetkiIste("personel.maasIslem");
  const q = await searchParams;
  const x = await db.personel.findUnique({ where: { id: numara(q.personel) }, select: { id: true, adSoyad: true, gorev: true, hareketler: { where: { iptalZamani: null }, orderBy: [{ tarih: "desc" }, { id: "desc" }], take: 8 } } });
  if (!x) notFound();
  const [bakiyeler, { hesaplar }] = await Promise.all([personelBakiyeleri([x.id]), odemeHesapSecenekleri()]);
  const bakiye = bakiyeler.get(x.id) ?? 0;
  const tur = q.tur && q.tur in HAREKET_AD && q.tur !== "MAAS" ? (q.tur as PersonelHareketTur) : bakiye > 0 ? "ODEME" : "AVANS";
  return (
    <>
      <SayfaBaslik baslik={x.adSoyad} aciklama={x.gorev ?? "Avans ve ödeme"} />
      <div className="grid gap-4 md:grid-cols-2">
        <Kart baslik="Hesabı">
          <p className="text-xs text-zinc-500">{bakiye < 0 ? "Personelde avans" : "Ödenecek"}</p>
          <p className={`mb-3 text-2xl font-semibold tabular-nums ${bakiye < 0 ? "text-amber-700" : ""}`}>{tl(Math.abs(bakiye))}</p>
          <ul className="divide-y divide-zinc-100 text-sm">
            {x.hareketler.map((h) => (
              <li key={h.id} className="flex justify-between gap-3 py-1.5"><span>{tarih(h.tarih)} · {HAREKET_AD[h.tur]}{h.donem && ` (${ayAdi(ayYaz(h.donem))})`}</span><span className="tabular-nums">{Number(h.alacak) ? tl(h.alacak) : `-${tl(h.borc)}`}</span></li>
            ))}
            {!x.hareketler.length && <li className="text-zinc-500">Henüz hareket yok.</li>}
          </ul>
        </Kart>
        <Kart baslik="Yeni işlem"><HareketFormu personelId={x.id} bakiye={bakiye} ilkTur={tur} hesaplar={hesaplar.map((h) => ({ id: h.id, ad: h.ad }))} bugun={bugunTr()} /></Kart>
      </div>
    </>
  );
}
