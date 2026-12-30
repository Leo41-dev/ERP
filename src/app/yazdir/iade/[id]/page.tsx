import { notFound } from "next/navigation";
import { BelgeSayfasi } from "@/app/yazdir/BelgeSayfasi";
import { BelgeGovdesi, deger } from "@/components/BelgeGovdesi";
import { BelgeKimligi } from "@/components/BelgeKimligi";
import { belgeDuzeni } from "@/lib/belgeDuzeni";
import { tarih, tarihSaat, kimlikTelefon, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { kendiDisi } from "@/lib/yetki";
import { tutarYazi } from "@/lib/sayiYazi";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

export const metadata = { title: "İade belgesi" };

export default async function IadeBelgesi({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("satis.gor");
  const id = Number((await params).id);
  const x = Number.isInteger(id)
    ? await db.iade.findUnique({
        where: { id },
        include: { satis: { include: { cari: true } }, kalemler: { include: { satisKalemi: { include: { arac: true } } } }, geriOdemeler: { include: { tanim: { select: { ad: true } } } } },
      })
    : null;
  if (!x || (kendiDisi(k, x.satis.saticiId))) notFound();
  const duzen = await belgeDuzeni("iade", k);
  const s = x.satis;
  const c = s.cari;
  const kesinti = Number(x.kesintiToplam);
  const geri = x.geriOdemeler.reduce((t, g) => t + Number(g.tutar), 0);

  const kalemTutari = x.kalemler.reduce((t, y) => t + Number(y.tutar), 0);
  const kalan = Number(x.tutar) - kesinti - geri;

  return (
    <BelgeSayfasi k={k} duzen={duzen}>
      <BelgeGovdesi
        duzen={duzen}
        kimlik={<BelgeKimligi firmaId={s.firmaId} boy="kucuk" logo={duzen.logo} />}
        baslikEk={x.iptalZamani ? " (İPTAL)" : ""}
        degerler={{
          ust: { alanlar: { no: belgeNoGoster(x.belgeNo, x.iadeNo), tarih: tarihSaat(x.tarih) } },
          musteri: { alanlar: {
            unvan: c.unvan, kimlik: kimlikTelefon(c),
            satis: `Form no ${belgeNoGoster(s.belgeNo, s.formNo)} · ${tarih(s.tarih)}${s.faturaNo ? ` · fatura ${s.faturaNo}` : s.fisTarihi ? ` · KDV'li fiş, ${tarih(s.fisTarihi)}` : ""}`,
            iadeFatura: x.faturaNo ?? undefined, neden: x.neden, iptal: x.iptalZamani ? `${tarihSaat(x.iptalZamani)} · ${x.iptalEden}: ${x.iptalNedeni}` : undefined,
          } },
          kalemler: {
            satirlar: x.kalemler.map((y) => ({ h: { aciklama: <>{y.satisKalemi.aciklama}{y.satisKalemi.arac && <span className="block font-mono text-[0.91em]">Şase {y.satisKalemi.arac.sase}</span>}</>, adet: Number(y.miktar).toLocaleString("tr-TR"), tutar: tl(y.tutar) } })),
            alt: [
              ...(kalemTutari - Number(x.tutar) >= 0.01 ? [{ ad: "Kesinti", h: { tutar: `−${tl(kalemTutari - Number(x.tutar))}` } }] : []),
              { ad: "İADE TUTARI", h: { tutar: tl(x.tutar) }, kalin: true },
              ...(kesinti > 0 ? [{ ad: "Alıcıda kalan tevkifat / stopaj", h: { tutar: `−${tl(kesinti)}` } }, { ad: "Cari hesaba yazılan", h: { tutar: tl(Number(x.tutar) - kesinti) }, kalin: true }] : []),
            ],
          },
          yaziyla: { metin: tutarYazi(Number(x.tutar)) },
          geriOdeme: {
            bos: "Para iadesi yapılmadı; tutar müşterinin cari hesabına alacak yazıldı.",
            satirlar: x.geriOdemeler.map((g) => ({ h: { yontem: g.tanim.ad, aciklama: g.aciklama, tutar: tl(g.tutar) } })),
            alt: geri > 0 && kalan >= 0.01 ? [{ ad: "Cari hesaba alacak kalan", h: { tutar: tl(kalan) } }] : [],
          },
          imza: { alanlar: { firma: x.kaydeden, musteri: deger({ ad: geri > 0 ? undefined : "TESLİM EDEN (MÜŞTERİ)", v: c.unvan }) } },
        }}
      />
    </BelgeSayfasi>
  );
}
