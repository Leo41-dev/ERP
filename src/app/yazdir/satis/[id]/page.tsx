import { ETKIN_MAHSUP, mahsupToplami } from "@/lib/satis/mahsup";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BelgeSayfasi, DuzenleBagi } from "@/app/yazdir/BelgeSayfasi";
import { BelgeGovdesi, deger } from "@/components/BelgeGovdesi";
import { KONDISYON_AD, TESCIL_AD, tarih, telefonGoster, tl, yuzde } from "@/lib/bicim";
import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { satisKalani } from "@/lib/satis/iade";
import { kendiDisi, yetkiVar } from "@/lib/yetki";
import { BelgeKimligi } from "@/components/BelgeKimligi";
import { belgeDuzeni } from "@/lib/belgeDuzeni";

export const metadata = { title: "Satış formu" };

export default async function SatisYazdir({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ belge?: string }> }) {
  const k = await yetkiIste("satis.gor", "satis.teslim");
  const id = Number((await params).id);
  const tutar = yetkiVar(k, "satis.gor");
  const secim = tutar ? (await searchParams).belge : "pdi"; // tutarlar satış formunda; teslim personeli yalnız PDI basar
  const s = Number.isInteger(id)
    ? await db.satis.findUnique({
        where: { id },
        include: {
          cari: true,
          satici: true,
          kalemler: { orderBy: { id: "asc" }, include: { arac: { include: { model: { include: { marka: true } } } } } },
          mahsuplar: ETKIN_MAHSUP, tahsilatlar: { where: { iptalZamani: null }, orderBy: { tarih: "asc" }, include: { tanim: { select: { ad: true } } } },
          teslimKontrol: true,
          iadeler: { where: { iptalZamani: null }, select: { tutar: true, kesintiToplam: true, geriOdemeler: { select: { tutar: true } } } },
        },
      })
    : null;
  if (!s || (tutar ? kendiDisi(k, s.saticiId) : s.tur !== "ARAC")) notFound();
  const [maddeler, ayar, form, pdiDuzeni] = await Promise.all([
    db.kontrolMaddesi.findMany({ where: { aktif: true }, orderBy: { sira: "asc" } }),
    belgeAyarlari(),
    belgeDuzeni("satis", k),
    belgeDuzeni("pdi", k),
  ]);
  // kontrol yapılmışsa o günkü liste basılır; maddeler sonradan değişse de belge değişmez
  const liste = s.teslimKontrol
    ? (s.teslimKontrol.maddeler as { ad: string; tamam: boolean }[])
    : maddeler.map((m) => ({ ad: m.ad, tamam: false }));
  const c = s.cari;
  const kimlik = c.vkn ? `${c.vkn}${c.vergiDairesi ? " / " + c.vergiDairesi : ""}` : c.tckn;
  const adres = [c.acikAdres, [c.ilce, c.il].filter(Boolean).join("/")].filter(Boolean).join(" ");
  const kontrolEden = s.teslimKontrol?.kontrolEden || ayar["belge.kontrolEden"];
  const mahsup = mahsupToplami(s.mahsuplar);
  const odenen = s.tahsilatlar.reduce((t, x) => t + Number(x.tutar) - Number(x.kurFarki), 0) + mahsup;
  const borc = satisKalani({
    genelToplam: Number(s.genelToplam), kesinti: Number(s.kesintiToplam), tahsil: odenen,
    iade: s.iadeler.reduce((t, i) => t + Number(i.tutar), 0), iadeKesinti: s.iadeler.reduce((t, i) => t + Number(i.kesintiToplam), 0),
    geriOdeme: s.iadeler.flatMap((i) => i.geriOdemeler).reduce((t, g) => t + Number(g.tutar), 0),
  });
  const satisFormu = secim !== "pdi";
  const pdi = secim !== "satis";
  const sekme = (deger: string | undefined, ad: string) => (
    <Link href={deger ? `?belge=${deger}` : "?"} className={`rounded px-2 py-1 ${secim === deger ? "bg-zinc-900 text-white" : "border border-zinc-300"}`}>{ad}</Link>
  );

  const digerKalemler = s.kalemler.filter((x) => !x.aracId);
  // oran yalnız bütün satırlarda aynıysa yazılır
  const oranEki = (l: string[]) => (new Set(l).size === 1 ? ` (${l[0]})` : "");
  const ust = { alanlar: { no: s.belgeNo ?? s.formNo, tarih: tarih(s.tarih) } };
  const alici = { unvan: c.unvan, kimlik, telefon: telefonGoster(c.telefon), adres };
  const araclar = {
    alanlar: s.kalemler.filter((x) => x.aracId).map((x) => {
      const a = x.arac;
      return {
        sase: a?.sase, motorNo: a?.motorNo ?? null, marka: a?.model?.marka.ad ?? x.aciklama, model: a?.model ? [a.model.model, a.model.altModel].filter(Boolean).join(" ") : null, yil: a?.yil ?? null, renk: a?.renk ?? null,
        kondisyon: a ? KONDISYON_AD[a.kondisyon] : null, tescil: a ? [TESCIL_AD[a.tescilDurum], a.plaka].filter(Boolean).join(" · ") : null, euro: a?.euroStandart ?? null, ruhsat: a?.ruhsatSeriNo ?? null,
      };
    }),
  };
  const [ilk, ikinci] = [satisFormu ? form : null, pdi ? pdiDuzeni : null];
  const teslimTarihi = s.teslimTarihi ? tarih(s.teslimTarihi) : null;

  return (
    <BelgeSayfasi k={k} duzen={(ilk ?? ikinci)!} secenek={tutar && <div className="flex gap-1">{sekme(undefined, "İkisi")}{sekme("satis", "Satış formu")}{sekme("pdi", "PDI")}</div>}>
      {ilk && (
        <section className="sayfa">
          <BelgeGovdesi
            duzen={ilk}
            kimlik={<BelgeKimligi firmaId={s.firmaId} logo={ilk.logo} />}
            uyari={s.durum === "IPTAL" && <p className="mb-2 border-2 border-red-700 p-1 text-center font-bold text-red-700">BU SATIŞ İPTAL EDİLDİ</p>}
            degerler={{
              ust,
              alici: { alanlar: { ...alici, tckkSeri: c.tckkSeriNo, dogum: c.dogumTarihi ? tarih(c.dogumTarihi) : null, eposta: c.eposta, eTebligat: null, telefon2: c.telefon2 ? telefonGoster(c.telefon2) : null } },
              arac: araclar,
              urunler: digerKalemler.length ? { satirlar: digerKalemler.map((x) => ({ h: { aciklama: x.aciklama, adet: Number(x.miktar).toLocaleString("tr-TR"), kdv: yuzde(x.kdvOrani), tutar: tl(x.tutar) } })) } : undefined,
              mali: { alanlar: {
                ...(Number(s.ekVergiToplam) > 0 || Number(s.kesintiToplam) > 0 ? { ekVergi: tl(s.ekVergiToplam), kesinti: tl(s.kesintiToplam) } : {}),
                matrah: tl(s.araToplam), otv: deger({ ek: oranEki(s.kalemler.map((x) => yuzde(x.otvOrani))), v: tl(s.otvToplam) }), kdv: deger({ ek: oranEki(s.kalemler.map((x) => yuzde(x.kdvOrani))), v: tl(s.kdvToplam) }), toplam: tl(s.genelToplam),
                faturaNo: s.faturaNo, faturaTarihi: s.faturaTarihi ? tarih(s.faturaTarihi) : null, odenen: tl(odenen), kalan: tl(Math.max(0, borc)),
              } },
              odeme: {
                bos: "Ödeme girilmemiş.",
                satirlar: [
                  ...s.tahsilatlar.map((t) => ({ h: { tarih: tarih(t.tarih), yontem: t.tanim.ad, taksit: t.taksit ?? "-", aciklama: t.aciklama, tutar: tl(t.tutar) } })),
                  ...(mahsup ? [{ h: { tarih: "-", yontem: "Önceki ödemesinden", taksit: "-", aciklama: "Kapora / alacak", tutar: tl(mahsup) } }] : []),
                ],
                alt: borc >= 0.01 && s.vade ? [{ ad: <><b>KALAN BORCUN VADESİ:</b> {tarih(s.vade)}</>, h: {} }] : [],
              },
              teslim: { alanlar: { aksesuarlar: s.aksesuarlar, hizmetler: s.hizmetler, teslimTarihi, temsilci: s.satici?.adSoyad ?? null } },
              not: { metin: s.not },
              altmetin: { metin: ayar["belge.satisFormuNotu"] },
              imza: { alanlar: { alici: c.unvan, satici: s.satici?.adSoyad ?? null } },
            }}
          />
        </section>
      )}

      {ikinci && (
        <section className="sayfa">
          {ilk && <div className="my-8 flex items-center gap-3 border-t border-dashed border-zinc-400 pt-3 text-xs print:hidden"><DuzenleBagi k={k} belge="pdi" /></div>}
          <BelgeGovdesi
            duzen={ikinci}
            kimlik={<BelgeKimligi firmaId={s.firmaId} logo={ikinci.logo} />}
            degerler={{
              ust,
              alici: { alanlar: alici },
              arac: araclar,
              kontrol: { satirlar: liste.map((m, i) => ({ h: { sira: i + 1, madde: m.ad, tamam: m.tamam ? "☑" : "☐" } })) },
              kontrolImza: { alanlar: { kontrolEden, teslimEden: s.satici?.adSoyad ?? null } },
              not: { metin: null },
              beyan: { metin: ayar["belge.teslimBeyani"] },
              teslimAlan: { alanlar: { unvan: c.unvan, teslimTarihi, imza: null } },
            }}
          />
        </section>
      )}
    </BelgeSayfasi>
  );
}
