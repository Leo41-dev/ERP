import { SayfaBaslik } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { urunTalepleri } from "@/lib/musteriSiparis";
import { yetkiIste } from "@/lib/oturum";
import { ACIK_DURUMLAR, gecilebilir } from "@/lib/servisHesap";
import { yetkiVar } from "@/lib/yetki";
import { musteriSiparisKaydet } from "../eylem";
import { MusteriSiparisFormu } from "../MusteriSiparisFormu";

export const metadata = { title: "Yeni müşteri siparişi" };

const no = (s?: string) => { const n = Number(s); return Number.isInteger(n) && n > 0 ? n : 0; };

/** ?servis=<id> servisteki araç için, ?cari=<id> o müşteriyle, ?urun=<id> o ürünle dolu açılır */
export default async function YeniMusteriSiparisi({ searchParams }: { searchParams: Promise<{ servis?: string; cari?: string; urun?: string }> }) {
  const k = await yetkiIste("musteriSiparisi");
  const p = await searchParams;
  const alan = { id: true, unvan: true, telefon: true, il: true, ilce: true } as const;
  const [s, cari, u, talep] = await Promise.all([
    no(p.servis) && yetkiVar(k, "servis.islem") ? db.servisKaydi.findFirst({ where: { id: no(p.servis), durum: { in: ACIK_DURUMLAR } }, include: { cari: { select: alan } } }) : null,
    no(p.cari) ? db.cari.findUnique({ where: { id: no(p.cari), ...KULLANILABILIR }, select: alan }) : null,
    no(p.urun) ? db.urun.findFirst({ where: { id: no(p.urun), tur: { notIn: ["ARAC", "HIZMET"] } } }) : null,
    no(p.urun) ? urunTalepleri(db, [no(p.urun)]) : null,
  ]);
  return (
    <>
      <SayfaBaslik baslik={s ? "Servis için parça iste" : "Yeni müşteri siparişi"} aciklama="Elde olmayan parça ya da ürün. Mal gelince müşteriye ayrılır ve İş takibi'nde aranacaklara düşer." />
      <MusteriSiparisFormu
        eylem={musteriSiparisKaydet.bind(null, null)} bugun={bugunTr()} musteriSabit={!!s}
        servis={s ? { id: s.id, no: belgeNoGoster(s.belgeNo, s.servisNo), arac: [s.cihaz, s.marka, s.model, s.plaka].filter(Boolean).join(" "), beklenebilir: gecilebilir(s.durum).includes("PARCA_BEKLIYOR") } : undefined}
        veri={{ cari: s?.cari ?? cari, tarih: bugunTr(), sozTarihi: "", not: "", satirlar: u ? [{ id: null, urun: { id: u.id, kod: u.kod, ad: u.ad, birim: u.birim, miktar: Number(u.miktar), ayrilan: talep?.get(u.id)?.rafta ?? 0 }, ad: u.ad, birim: u.birim, miktar: 1, fiyat: u.satisFiyati === null ? null : Number(u.satisFiyati), not: "" }] : [] }}
      />
    </>
  );
}
