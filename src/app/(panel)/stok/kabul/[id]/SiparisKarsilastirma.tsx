import { Etiket, Hucre, Tablo } from "@/components/ui";
import { miktar, tl } from "@/lib/bicim";
import type { KarsilastirmaSatiri } from "@/lib/siparisHesap";

const durum = (x: KarsilastirmaSatiri) =>
  x.siparis === null ? ["sari", "Siparişte yok"] as const
  : x.kalan > 0 ? (x.buKabul > 0 ? ["kirmizi", "Eksik"] as const : ["gri", "Gelmedi"] as const)
  : x.kalan < 0 ? ["sari", "Fazla"] as const
  : ["yesil", "Tamam"] as const;

/** Kabulün siparişle farkı: sipariş edilen, daha önce gelen, bu kabulde gelen, kalan; e-faturayla açılan kabulde fiyat farkı */
export function SiparisKarsilastirma({ satirlar, siparisNo, sayildi, fiyat }: { satirlar: KarsilastirmaSatiri[]; siparisNo: string; sayildi: boolean; fiyat: boolean }) {
  const fiyatli = fiyat && satirlar.some((x) => x.faturaFiyati !== null);
  const fiyatFarki = (x: KarsilastirmaSatiri) => x.siparisFiyati !== null && x.faturaFiyati !== null && Math.abs(x.siparisFiyati - x.faturaFiyati) >= 0.005;
  const basliklar = ["Ürün", "Sipariş", "Önceden gelen", "Bu kabulde", "Kalan", ...(fiyatli ? ["Sipariş fiyatı", "Fatura fiyatı"] : [])];
  return (
    <section className="mt-6">
      <h2 className="mb-2 text-sm font-semibold">{siparisNo} siparişiyle karşılaştırma</h2>
      <Tablo basliklar={[...basliklar, "Sonuç"]} sagaYasli={basliklar.slice(1)}>
        {satirlar.map((x) => {
          const [renk, ad] = durum(x);
          return (
            <tr key={x.id}>
              <Hucre className="max-w-96 truncate">{x.ad}</Hucre>
              <Hucre className="text-right tabular-nums">{x.siparis === null ? "-" : `${miktar(x.siparis)} ${x.birim}`}</Hucre>
              <Hucre className="text-right tabular-nums text-zinc-500">{x.onceki ? miktar(x.onceki) : "-"}</Hucre>
              <Hucre className="text-right font-medium tabular-nums">{miktar(x.buKabul)}</Hucre>
              <Hucre className={`text-right tabular-nums ${x.kalan > 0 ? "text-red-700" : x.kalan < 0 ? "text-amber-700" : "text-zinc-400"}`}>{x.kalan < 0 ? `${miktar(-x.kalan)} fazla` : miktar(x.kalan)}</Hucre>
              {fiyatli && <Hucre className="text-right tabular-nums">{x.siparisFiyati === null ? "-" : tl(x.siparisFiyati)}</Hucre>}
              {fiyatli && <Hucre className={`text-right tabular-nums ${fiyatFarki(x) ? "font-medium text-red-700" : ""}`}>{x.faturaFiyati === null ? "-" : tl(x.faturaFiyati)}</Hucre>}
              <Hucre><Etiket renk={renk}>{ad}</Etiket>{fiyatli && fiyatFarki(x) && <span className="ml-1"><Etiket renk="kirmizi">Fiyat farklı</Etiket></span>}</Hucre>
            </tr>
          );
        })}
      </Tablo>
      <p className="mt-2 text-xs text-zinc-500">{sayildi ? "Kalan miktar siparişte beklemeye devam eder. Gelmeyecekse siparişi kapatın." : "Sayım sürerken güncellenir. Hasarlı ayrılan miktar gelmemiş sayılır."}</p>
    </section>
  );
}
