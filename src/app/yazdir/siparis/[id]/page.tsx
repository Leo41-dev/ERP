import Link from "next/link";
import { notFound } from "next/navigation";
import { BelgeSayfasi } from "@/app/yazdir/BelgeSayfasi";
import { BelgeGovdesi } from "@/components/BelgeGovdesi";
import { BelgeKimligi } from "@/components/BelgeKimligi";
import { belgeDuzeni } from "@/lib/belgeDuzeni";
import { miktar, tarih, telefonGoster, tl, yuzde } from "@/lib/bicim";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { siparisOku, tedarikciyeKod } from "@/lib/siparis";
import { siparisToplami } from "@/lib/siparisHesap";

export const metadata = { title: "Satın alma siparişi" };

/** Tedarikçiye verilecek sipariş formu. ?fiyat=0 fiyatsız basar; alış fiyatını göremeyene hep fiyatsız gelir. */
export default async function SiparisYazdir({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ fiyat?: string }> }) {
  const k = await yetkiIste("stok.siparis");
  const s = await siparisOku(Number((await params).id));
  if (!s) notFound();
  const duzen = await belgeDuzeni("siparis", k);
  const secilen = (await searchParams).fiyat !== "0", fiyatli = maliyetGorur(k) && secilen && s.satirlar.some((x) => x.birimFiyat !== null);
  const t = siparisToplami(s.satirlar), c = s.tedarikci;
  const notlu = s.satirlar.some((x) => x.not);
  return (
    <BelgeSayfasi k={k} duzen={duzen} secenek={maliyetGorur(k) && <Link href={`/yazdir/siparis/${s.id}${secilen ? "?fiyat=0" : ""}`} className="text-sm underline">{secilen ? "Fiyatsız göster" : "Fiyatlı göster"}</Link>}>
      <BelgeGovdesi
        duzen={duzen}
        kimlik={<BelgeKimligi firmaId={null} boy={duzen.kagit === "A5" ? "kucuk" : "normal"} logo={duzen.logo} />}
        baslikEk={s.durum === "IPTAL" ? " (İPTAL)" : ""}
        degerler={{
          ust: { alanlar: { no: s.belgeNo, tarih: tarih(s.tarih), teslim: s.beklenenTarih ? tarih(s.beklenenTarih) : undefined } },
          tedarikci: { alanlar: { unvan: c.unvan, vergiNo: [c.vergiDairesi, c.vkn ?? c.tckn].filter(Boolean).join(" / ") || "-", adres: [c.acikAdres, c.ilce, c.il].filter(Boolean).join(", ") || "-", telefon: telefonGoster(c.telefon) } },
          satirlar: {
            yok: [...(notlu ? [] : ["not"]), ...(fiyatli ? [] : ["birimFiyat", "kdv", "tutar"])],
            satirlar: s.satirlar.map((x) => ({ h: { sira: x.sira, kod: tedarikciyeKod(x) || "-", urun: x.ad, miktar: `${miktar(x.miktar)} ${x.birim}`, not: x.not, ...(fiyatli ? { birimFiyat: tl(x.birimFiyat), kdv: yuzde(x.kdvOrani), tutar: x.birimFiyat === null ? "-" : tl(x.miktar * x.birimFiyat) } : {}) } })),
          },
          toplamlar: fiyatli ? { alanlar: { ara: tl(t.ara), kdv: tl(t.kdv), genel: tl(t.genel) } } : undefined,
          not: { metin: <>{fiyatli && t.fiyatsiz > 0 && <span className="block">{t.fiyatsiz} kalemin fiyatı yazılmamıştır, toplama dahil değildir.</span>}{s.not && <><b>Not:</b> {s.not}</>}</> },
          imza: { alanlar: { veren: s.olusturan, onay: null } },
        }}
      />
    </BelgeSayfasi>
  );
}
