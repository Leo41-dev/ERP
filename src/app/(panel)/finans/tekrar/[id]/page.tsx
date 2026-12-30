import { notFound } from "next/navigation";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { Kart, SayfaBaslik } from "@/components/ui";
import { paraYaz, tarih } from "@/lib/bicim";
import { db } from "@/lib/db";
import { kayitIzi } from "@/lib/duzeltme";
import { yetkiIste } from "@/lib/oturum";
import { ayAdi } from "@/lib/personelHesap";
import { DonemAtla, TekrarFormu } from "../Formlar";
import { tekrarListeleri } from "../veri";

export const metadata = { title: "Tekrarlayan gider" };

export default async function TekrarDuzelt({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("finans.islem");
  const id = Number((await params).id);
  const kayit = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await db.tekrarlayanGider.findUnique({ where: { id }, include: { cari: { select: { id: true, unvan: true, telefon: true } }, hareketler: { where: { iptalZamani: null }, orderBy: { tarih: "desc" }, take: 24, select: { id: true, tarih: true, cikis: true, tekrarDonem: true, hesap: { select: { ad: true, paraBirimi: true } } } } } }) : null;
  if (!kayit) notFound();
  const { cari, hareketler, ...t } = kayit;
  const gun = (d: Date | null) => d?.toISOString().slice(0, 10) ?? "";
  const kdv = t.kdvOrani ? String(Number(t.kdvOrani)) : null;
  return (
    <>
      <SayfaBaslik baslik={t.ad} aciklama="Değişiklik ödenmemiş dönemlere yansır; girilmiş ödemeler değişmez." />
      <Kart><TekrarFormu id={id} iz={kayitIzi(t)} {...(await tekrarListeleri({ kategoriId: t.kategoriId, hesapId: t.hesapId, kdvOrani: kdv }))} v={{ ad: t.ad, kategoriId: String(t.kategoriId ?? ""), cari, hesapId: String(t.hesapId ?? ""), tutar: t.tutar ? Number(t.tutar).toFixed(2).replace(".", ",") : "", kdvOrani: kdv ?? "", ilkTarih: gun(t.ilkTarih), ayAraligi: t.ayAraligi, bitis: gun(t.bitis), hatirlatGun: t.hatirlatGun, not: t.not ?? "", aktif: t.aktif }} /></Kart>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Kart baslik="Ödenen dönemler">
          {hareketler.length ? <ul className="divide-y divide-zinc-100 text-sm">{hareketler.map((x) => <li key={x.id} className="flex justify-between gap-3 py-1.5"><span>{x.tekrarDonem && ayAdi(x.tekrarDonem)}<span className="ml-2 text-xs text-zinc-500">{tarih(x.tarih)}, {x.hesap.ad}</span></span><span className="tabular-nums">{paraYaz(x.cikis, x.hesap.paraBirimi)}</span></li>)}</ul> : <p className="text-sm text-zinc-500">Henüz ödeme girilmedi.</p>}
        </Kart>
        {t.atlanan.length > 0 && <Kart baslik="Atlanan dönemler"><ul className="divide-y divide-zinc-100 text-sm">{[...t.atlanan].reverse().map((x) => <li key={x} className="flex items-center justify-between gap-3 py-1.5"><span>{ayAdi(x)}</span><DonemAtla id={id} donem={x} ad={`${t.ad}, ${ayAdi(x)}`} geri /></li>)}</ul></Kart>}
      </div>
      <KayitGecmisi tablo="TekrarlayanGider" id={id} degerler className="mt-4" />
    </>
  );
}
