import { ETKIN_MAHSUP, mahsupToplami } from "@/lib/satis/mahsup";
import { notFound } from "next/navigation";
import { islemZamani, tarih, telefonGoster, tl, yuzde } from "@/lib/bicim";
import { DuzenleBagi } from "@/app/yazdir/BelgeSayfasi";
import { RuloGovdesi, deger } from "@/components/BelgeGovdesi";
import { RuloKimligi } from "@/components/KimlikGorunumu";
import { belgeDuzeni } from "@/lib/belgeDuzeni";
import { cariBakiye } from "@/lib/cari";
import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { belgeKimligi } from "@/lib/belgeKimligi";
import { db } from "@/lib/db";
import { cariBakiyeGorur, yetkiIste } from "@/lib/oturum";
import { indirimsiz } from "@/lib/satis/indirim";
import { satisKalani } from "@/lib/satis/iade";
import { kendiDisi } from "@/lib/yetki";
import { FisSecenek } from "./FisSecenek";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

export const metadata = { title: "Satış fişi" };

export default async function Fis({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("satis.gor");
  const id = Number((await params).id);
  const s = Number.isInteger(id)
    ? await db.satis.findUnique({ where: { id }, include: { cari: true, satici: true, iadeler: { where: { iptalZamani: null }, select: { tutar: true, kesintiToplam: true, geriOdemeler: { select: { tutar: true } } } }, kalemler: { orderBy: { id: "asc" }, include: { arac: { select: { sase: true } }, urun: { select: { kod: true } }, vergiler: { orderBy: { id: "asc" } } } }, mahsuplar: ETKIN_MAHSUP, tahsilatlar: { where: { iptalZamani: null }, orderBy: { tarih: "asc" }, include: { tanim: { select: { ad: true } } } } } })
    : null;
  if (!s || (kendiDisi(k, s.saticiId))) notFound();
  const [ayar, kimlik, duzen, bakiye] = await Promise.all([belgeAyarlari(), belgeKimligi(s.firmaId), belgeDuzeni("fis", k), cariBakiyeGorur(k) ? cariBakiye(s.cariId) : null]);
  const mahsup = mahsupToplami(s.mahsuplar);
  const odenen = s.tahsilatlar.reduce((t, x) => t + Number(x.tutar) - Number(x.kurFarki), 0) + mahsup;
  const borc = satisKalani({
    genelToplam: Number(s.genelToplam), kesinti: Number(s.kesintiToplam), tahsil: odenen,
    iade: s.iadeler.reduce((t, i) => t + Number(i.tutar), 0), iadeKesinti: s.iadeler.reduce((t, i) => t + Number(i.kesintiToplam), 0),
    geriOdeme: s.iadeler.flatMap((i) => i.geriOdemeler).reduce((t, g) => t + Number(g.tutar), 0),
  });
  const perakende = !s.cari.tckn && !s.cari.vkn && !s.cari.telefon;

  // KDV oranına göre özet
  const kdvOzet = new Map<string, { matrah: number; kdv: number }>();
  for (const x of s.kalemler) {
    const o = yuzde(x.kdvOrani);
    // KDV matrahına girmeyen ek vergiler (ör. ÖİV) KDV'nin dışında kalır
    const tutar = Number(x.tutar) - x.vergiler.filter((v) => !v.kesinti && !v.kdvMatrahina).reduce((t, v) => t + Number(v.tutar), 0);
    const matrah = tutar / (1 + Number(x.kdvOrani));
    const e = kdvOzet.get(o) ?? { matrah: 0, kdv: 0 };
    kdvOzet.set(o, { matrah: e.matrah + matrah, kdv: e.kdv + tutar - matrah });
  }

  // ek vergiler ve kesintiler belge altında adına göre toplanır
  const ekler = new Map<string, { ad: string; tutar: number; kesinti: boolean }>();
  for (const v of s.kalemler.flatMap((x) => x.vergiler)) {
    const a = `${v.ad}|${v.kesinti}`;
    const e = ekler.get(a) ?? { ad: v.ad, tutar: 0, kesinti: v.kesinti };
    e.tutar += Number(v.tutar);
    ekler.set(a, e);
  }
  const ekListe = [...ekler.values()];

  const ekSatirlari = (kesinti: boolean) => ekListe.filter((v) => v.kesinti === kesinti).map((v): [string, string] => [v.ad, `${kesinti ? "−" : ""}${tl(v.tutar)}`]);

  return (
    <main className="min-h-screen bg-zinc-100 font-mono print:bg-white">
      <div className="flex justify-center bg-white pt-3 font-sans print:hidden"><DuzenleBagi k={k} belge="fis" /></div>
      <FisSecenek>
        <RuloGovdesi
          duzen={duzen}
          kimlik={<RuloKimligi kimlik={kimlik} logo={duzen.logo} />}
          baslikEk={s.durum === "IPTAL" ? " · İPTAL" : ""}
          degerler={{
            ust: { alanlar: { no: belgeNoGoster(s.belgeNo, s.formNo), tarih: islemZamani(s.tarih) } },
            musteri: perakende ? undefined : { alanlar: { ad: s.cari.unvan, telefon: s.cari.telefon ? telefonGoster(s.cari.telefon) : undefined, bakiye: bakiye ? `${tl(Math.abs(bakiye.bakiye))}${bakiye.bakiye > 0.004 ? " (borç)" : bakiye.bakiye < -0.004 ? " (alacak)" : ""}` : undefined } },
            kalemler: { satirlar: s.kalemler.map((x) => ({ h: { aciklama: x.aciklama, kod: x.urun?.kod, sase: x.arac?.sase, ayrinti: `${Number(x.miktar).toLocaleString("tr-TR")} x ${tl(Number(x.tutar) / Number(x.miktar))}${Number(x.iskontoOrani) ? ` (${tl(indirimsiz(Number(x.tutar) / Number(x.miktar), Number(x.iskontoOrani)))} yerine, ${yuzde(x.iskontoOrani)} indirimli)` : ""} · KDV ${yuzde(x.kdvOrani)}`, tutar: tl(x.tutar) } })) },
            vergiler: { alanlar: {
              otv: Number(s.otvToplam) > 0 ? tl(s.otvToplam) : undefined, ekler: deger({ ciftler: ekSatirlari(false) }),
              kdv: deger({ ciftler: [...kdvOzet.entries()].map(([o, v]) => [`KDV ${o} (matrah ${tl(v.matrah)})`, tl(v.kdv)]) }),
            } },
            toplam: { alanlar: { genel: tl(s.genelToplam), ...(Number(s.kesintiToplam) > 0 ? { kesinti: deger({ ciftler: ekSatirlari(true) }), tahsil: tl(Number(s.genelToplam) - Number(s.kesintiToplam)) } : {}) } },
            odemeler: { alanlar: {
              liste: deger({ ciftler: [...s.tahsilatlar.map((t): [string, string] => [`${t.tanim.ad}${t.taksit ? ` · ${t.taksit} taksit` : ""}${t.aciklama ? ` · ${t.aciklama}` : ""}`, tl(t.tutar)]), ...(mahsup ? [["Önceki ödemesinden (kapora)", tl(mahsup)] as [string, string]] : [])] }),
              vade: borc >= 0.01 && s.vade ? tarih(s.vade) : undefined, kalan: borc >= 0.01 ? tl(borc) : undefined,
            } },
            not: { metin: s.not },
            satici: { alanlar: { satici: s.satici?.adSoyad ?? "-" } },
            imza: s.tahsilatlar.some((t) => t.yontem === "KART") ? { alanlar: { musteri: null } } : undefined,
            altmetin: { metin: ayar[s.fisTarihi ? "belge.fisliNotu" : "belge.fisNotu"] },
          }}
        />
      </FisSecenek>
    </main>
  );
}
