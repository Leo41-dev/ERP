import { notFound } from "next/navigation";
import { BelgeSayfasi } from "@/app/yazdir/BelgeSayfasi";
import { BelgeGovdesi } from "@/components/BelgeGovdesi";
import { BelgeKimligi } from "@/components/BelgeKimligi";
import { belgeDuzeni } from "@/lib/belgeDuzeni";
import { tarih, telefonGoster, tl, yuzde } from "@/lib/bicim";
import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { teklifEkVergi } from "@/lib/satis/hesap";
import { kendiDisi } from "@/lib/yetki";
import { tutarYazi } from "@/lib/sayiYazi";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

export const metadata = { title: "Fiyat teklifi" };

export default async function TeklifYazdir({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("teklif");
  const id = Number((await params).id);
  const t = Number.isInteger(id) ? await db.teklif.findUnique({ where: { id }, include: { satici: true, kalemler: { orderBy: { sira: "asc" } } } }) : null;
  if (!t || (kendiDisi(k, t.saticiId))) notFound();
  const [ayar, duzen] = await Promise.all([belgeAyarlari(), belgeDuzeni("teklif", k)]);
  const ekVergi = teklifEkVergi(t);
  const otvVar = t.kalemler.some((x) => Number(x.otvOrani) > 0);

  const oran = (v: unknown) => (Number(v) ? yuzde(v as number) : "-");
  return (
    <BelgeSayfasi k={k} duzen={duzen}>
      <BelgeGovdesi
        duzen={duzen}
        kimlik={<BelgeKimligi firmaId={t.firmaId} boy={duzen.kagit === "A5" ? "kucuk" : "normal"} logo={duzen.logo} />}
        degerler={{
          ust: { alanlar: { no: belgeNoGoster(t.belgeNo, t.teklifNo), tarih: tarih(t.tarih), gecerlilik: tarih(t.gecerlilik) } },
          musteri: { alanlar: { ad: t.musteriAd, telefon: t.telefon ? telefonGoster(t.telefon) : null, eposta: t.eposta, kimlik: t.kimlikNo } },
          kalemler: {
            yok: otvVar ? [] : ["otv"],
            satirlar: t.kalemler.map((x, i) => ({ h: { sira: i + 1, aciklama: x.aciklama, adet: Number(x.miktar).toLocaleString("tr-TR"), birimFiyat: tl(x.birimFiyat), otv: oran(x.otvOrani), kdv: yuzde(x.kdvOrani), tutar: tl(x.tutar) } })),
          },
          toplamlar: { alanlar: { matrah: tl(t.araToplam), otv: otvVar ? tl(t.otvToplam) : undefined, ekVergi: ekVergi > 0 ? tl(ekVergi) : undefined, kdv: tl(t.kdvToplam), genel: tl(t.genelToplam) } },
          yaziyla: { metin: tutarYazi(Number(t.genelToplam)) },
          kosullar: { alanlar: { odeme: t.odemeKosullari, not: t.not, temsilci: t.satici?.adSoyad ?? null } },
          altmetin: { metin: ayar["belge.teklifNotu"] },
          imza: { alanlar: { veren: t.satici?.adSoyad ?? null, onay: t.musteriAd } },
        }}
      />
    </BelgeSayfasi>
  );
}
