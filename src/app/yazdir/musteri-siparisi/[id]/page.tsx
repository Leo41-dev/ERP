import { notFound } from "next/navigation";
import { BelgeSayfasi } from "@/app/yazdir/BelgeSayfasi";
import { BelgeGovdesi } from "@/components/BelgeGovdesi";
import { BelgeKimligi } from "@/components/BelgeKimligi";
import { belgeDuzeni } from "@/lib/belgeDuzeni";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { miktar, tarih, telefonGoster, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { musteriSiparisOku } from "@/lib/musteriSiparis";
import { yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Müşteri siparişi" };

/** Müşteriye verilen sipariş fişi. Ödeme burada yazmaz: kaporanın makbuzu ayrı basılır. */
export default async function MusteriSiparisiYazdir({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("musteriSiparisi");
  const s = await musteriSiparisOku(db, Number((await params).id));
  if (!s) notFound();
  const duzen = await belgeDuzeni("musteri-siparisi", k);
  const fiyatli = s.satirlar.some((x) => x.fiyat !== null), eksik = s.satirlar.some((x) => x.fiyat === null);
  return (
    <BelgeSayfasi k={k} duzen={duzen}>
      <BelgeGovdesi
        duzen={duzen}
        kimlik={<BelgeKimligi firmaId={null} boy={duzen.kagit === "A5" ? "kucuk" : "normal"} logo={duzen.logo} />}
        baslikEk={s.iptalZamani ? " (İPTAL)" : ""}
        degerler={{
          ust: { alanlar: { no: s.belgeNo, tarih: tarih(s.tarih), gelis: s.sozTarihi ? tarih(s.sozTarihi) : undefined } },
          musteri: { alanlar: { unvan: s.cari.unvan, telefon: telefonGoster(s.cari.telefon), servis: s.servis ? `${belgeNoGoster(s.servis.belgeNo, s.servis.servisNo)} · ${[s.servis.cihaz, s.servis.marka, s.servis.model, s.servis.plaka].filter(Boolean).join(" ")}` : undefined } },
          satirlar: {
            yok: [...(s.satirlar.some((x) => x.not) ? [] : ["not"]), ...(fiyatli ? [] : ["birimFiyat", "tutar"])],
            satirlar: s.satirlar.map((x) => ({ h: { sira: x.sira, urun: x.ad, miktar: `${miktar(x.miktar)} ${x.birim}`, not: x.not, ...(fiyatli ? { birimFiyat: x.fiyat === null ? "-" : tl(x.fiyat), tutar: x.fiyat === null ? "-" : tl(x.miktar * x.fiyat) } : {}) } })),
          },
          toplamlar: fiyatli ? { alanlar: { genel: tl(s.satirlar.reduce((t, x) => t + x.miktar * (x.fiyat ?? 0), 0)) } } : undefined,
          not: { metin: <>{fiyatli && eksik && <span className="block">Fiyatı yazılmayan ürünler toplama dahil değildir.</span>}{s.not && <><b>Not:</b> {s.not}</>}</> },
          bilgi: { metin: "Ürün geldiğinde yukarıdaki telefondan aranırsınız." },
          imza: { alanlar: { alan: s.olusturan, musteri: s.cari.unvan } },
        }}
      />
    </BelgeSayfasi>
  );
}
