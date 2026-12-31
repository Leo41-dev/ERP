import { korunan } from "@/components/pencereSayfa";
import Link from "next/link";
import { FaturaBolumu } from "@/components/FaturaBolumu";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { surecSuzgeci } from "@/lib/akis";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { SATIS_DURUM_AD, SATIS_DURUM_RENK, satisDurumAd, tarih, tarihSaat, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { odemeHesapSecenekleri } from "@/lib/finans";
import { irsaliyeDepolari, SATISA_BAGLANABILIR } from "@/lib/irsaliye";
import { urunToplami } from "@/lib/irsaliyeHesap";
import { musteriSiparisOku } from "@/lib/musteriSiparis";
import { talepKalani } from "@/lib/musteriSiparisHesap";
import { yetkiIste } from "@/lib/oturum";
import { kdvOranlari, otvOranlariYazi } from "@/lib/vergi";
import { bugunTr, gunTr } from "@/lib/dogrulama/teklif";
import { perakendeMi } from "@/lib/satis/perakende";
import { fisSiniri } from "@/lib/satis/fatura";
import { URUN_VERGILERI, urunBulunan } from "@/lib/urunVergi";
import { depoluUrunler, depoSecimi } from "@/lib/depo";
import { taslakOku } from "@/lib/satis/bekleyen";
import { bekleyenSuzgeci, yalnizKendi, yetkiVar } from "@/lib/yetki";
import { FaturaFormu } from "../[id]/Islemler";
import { faturaIsle, musteriBul } from "../eylem";
import { SatisFormu, type IlkKalem } from "../SatisFormu";
import { Bekleyenler, YarimSatis } from "./Bekleyenler";

const virgul = (n: number, hane = 2) => n.toLocaleString("tr-TR", { maximumFractionDigits: hane, useGrouping: false });

/** Tek satış ekranı: araç, parça ve hizmet aynı satışta. Kaydedince aynı ekranda belge bağlantıları ve yetkisi olana fatura adımı görünür. */
export default korunan(YeniSatis);
async function YeniSatis({ searchParams }: { searchParams: Promise<{ arac?: string; teklif?: string; surec?: string; kayit?: string; urun?: string; irsaliye?: string; cari?: string; tekrar?: string; musteriSiparis?: string; bekleyen?: string; bekletildi?: string }> }) {
  const k = await yetkiIste("satis.arac", "satis.hizli");
  const p = await searchParams;
  const aracSatar = yetkiVar(k, "satis.arac"), urunSatar = yetkiVar(k, "satis.hizli");
  const kayitId = Number(p.kayit) || null;
  const [aracId, teklifId, surecId] = kayitId ? [null, null, null] : [Number(p.arac) || null, Number(p.teklif) || null, Number(p.surec) || null];
  const irsaliyeIdler = kayitId || !yetkiVar(k, "irsaliye") ? [] : [...new Set((p.irsaliye ?? "").split(",").map(Number))].filter((x) => Number.isInteger(x) && x > 0);
  const irsaliyeler = irsaliyeIdler.length ? await db.irsaliye.findMany({ where: { id: { in: irsaliyeIdler }, ...SATISA_BAGLANABILIR }, orderBy: { id: "asc" }, include: { kalemler: { orderBy: { sira: "asc" }, include: { urun: { include: URUN_VERGILERI } } } } }) : [];
  const irsaliyeHata = irsaliyeler.length !== irsaliyeIdler.length ? "İrsaliye satışa bağlanmış ya da kapatılmış; Sevk irsaliyeleri listesinden bakın." : new Set(irsaliyeler.map((x) => x.cariId)).size > 1 ? "Farklı müşterilerin irsaliyeleri tek satışa çevrilemez." : null;
  const urunId = kayitId || !urunSatar ? null : Number(p.urun) || null; // ürün kartından "Sat"
  const ilkUrun = urunId ? await db.urun.findFirst({ where: { id: urunId, aktif: true, tur: { not: "ARAC" } }, include: URUN_VERGILERI }) : null;
  // satış kartından "Tekrarla": aynı müşteri, ürün ve hizmetler bugünkü fiyatla; araçlar gelmez
  const tekrarId = kayitId || !urunSatar ? null : Number(p.tekrar) || null;
  const tekrar = tekrarId ? await db.satis.findFirst({ where: { id: tekrarId, ...yalnizKendi(k) }, select: { cariId: true, cari: { select: { unvan: true, tckn: true, vkn: true } }, kalemler: { where: { aracId: null }, orderBy: { id: "asc" }, include: { urun: { include: URUN_VERGILERI } } } } }) : null;
  const giden = irsaliyeHata ? [] : irsaliyeler.flatMap((i) => i.kalemler.map((x) => ({ ...x, miktar: Number(x.miktar) - Number(x.donen) }))).filter((x) => x.miktar > 0);
  // Türkiye saatiyle bugünün başı (UTC+3, yaz saati yok)
  const gunBasi = new Date(Math.floor((Date.now() + 3 * 3_600_000) / 86_400_000) * 86_400_000 - 3 * 3_600_000);
  const [araclar, otvOranlari, firmalar, t, s, kayit, bugun] = await Promise.all([
    aracSatar ? db.arac.findMany({ where: { OR: [{ durum: "STOKTA" }, { durum: "REZERVE", id: { in: giden.flatMap((x) => x.aracId ?? []) } }] }, include: { model: { include: { marka: true, tip: true } }, konum: true }, orderBy: { sase: "asc" } }) : [],
    otvOranlariYazi(db),
    db.firma.findMany({ where: { aktif: true }, orderBy: { id: "asc" }, select: { id: true, unvan: true, varsayilan: true } }),
    teklifId ? db.teklif.findFirst({ where: { id: teklifId, durum: "ACIK", ...yalnizKendi(k) }, include: { kalemler: { orderBy: { sira: "asc" }, include: { urun: { include: URUN_VERGILERI } } } } }) : null,
    surecId ? db.surec.findFirst({ where: { id: surecId, ...surecSuzgeci(k) } }) : null,
    kayitId ? db.satis.findFirst({ where: { id: kayitId, ...yalnizKendi(k) }, include: { cari: { select: { unvan: true, tckn: true, vkn: true } }, _count: { select: { irsaliyeler: { where: { durum: "GECERLI" } } } } } }) : null,
    db.satis.findMany({
      where: { tarih: { gte: gunBasi }, ...yalnizKendi(k) },
      orderBy: { tarih: "desc" },
      include: { cari: { select: { unvan: true } }, kalemler: { orderBy: { id: "asc" }, select: { aciklama: true, arac: { select: { sase: true } } } }, tahsilatlar: { where: { iptalZamani: null }, select: { tanim: { select: { ad: true } } } } },
    }),
  ]);
  const donus = kayit?.surecId && yetkiVar(k, "akis") ? await db.surec.findFirst({ where: { id: kayit.surecId, ...surecSuzgeci(k) }, select: { id: true } }) : null;
  const irsaliyeOlur = !!kayit && yetkiVar(k, "irsaliye") && (kayit.durum === "KAYITLI" || kayit.durum === "FATURALANDI") && !perakendeMi(kayit.cari) && !kayit._count.irsaliyeler;
  const formAraclari = araclar.map((a) => ({
    id: a.id,
    modelId: a.modelId,
    sase: a.sase,
    fiyat: a.satisFiyati ? virgul(Number(a.satisFiyati)) : "",
    ad: [a.model ? [a.model.marka.ad, a.model.model, a.model.altModel].filter(Boolean).join(" ") : null, a.renk, a.yil, a.konum?.ad].filter(Boolean).join(" · "),
    kdv: String(a.kdvOrani ? Number(a.kdvOrani) : 0.2),
    otv: a.otvOrani !== null ? String(Number(a.otvOrani)) : a.model?.tip?.varsayilanOtvOrani ? String(Number(a.model.tip.varsayilanOtvOrani)) : "",
  }));

  // teklifin bütün satırları gelir; araç satırında stoktaki araç seçilir. Fiyatsız satırlar ücretsiz verilenlere yazılır.
  const secili = formAraclari.find((a) => a.id === aracId);
  // irsaliyeyle giden mal: aynı ürün tek satırda toplanır; çıkışı satışa geçeceği için eldeki stoğa eklenmiş görünür
  const gidenToplam = urunToplami(giden);
  const irsaliyeKalemleri = giden.filter((x, i) => !x.urunId || giden.findIndex((y) => y.urunId === x.urunId) === i).map((x): IlkKalem => {
    const a = x.aracId ? formAraclari.find((y) => y.id === x.aracId) : null;
    if (x.aracId) return { tur: "ARAC", aracId: a ? String(a.id) : "", modelAd: x.aciklama, kdv: a?.kdv, otv: a?.otv, fiyat: a?.fiyat };
    const u = x.urun && urunBulunan(x.urun), m = x.urunId ? gidenToplam.get(x.urunId)! : x.miktar;
    return { tur: "URUN", aciklama: x.aciklama, miktar: virgul(m, 3), ...(u ? { urun: { ...u, miktar: u.miktar + m }, kdv: String(u.kdvOrani), otv: String(u.otvOrani), fiyat: u.satisFiyati ? virgul(u.satisFiyati) : "" } : {}) };
  });
  // müşteri siparişinden: gelen mal varsa yalnız o, hiçbiri gelmediyse kalanın tamamı; fiyat müşteriye söylenen fiyat
  const ms = !kayitId && p.musteriSiparis && yetkiVar(k, "musteriSiparisi") ? await musteriSiparisOku(db, Number(p.musteriSiparis)) : null;
  const msAcik = ms && !ms.iptalZamani ? ms.satirlar.filter((x) => talepKalani(x) > 0) : [], msGelen = msAcik.filter((x) => x.rafta > 0);
  const msUrunler = new Map((await db.urun.findMany({ where: { id: { in: msAcik.flatMap((x) => x.urunId ?? []) } }, include: URUN_VERGILERI })).map((u) => [u.id, urunBulunan(u)]));
  const msKalemleri = (msGelen.length ? msGelen : msAcik).map((x): IlkKalem => {
    const u = x.urunId ? msUrunler.get(x.urunId) : null, fiyat = x.fiyat ?? u?.satisFiyati;
    return { tur: "URUN", aciklama: x.ad, miktar: virgul(msGelen.length ? x.rafta : talepKalani(x), 3), fiyat: fiyat ? virgul(fiyat) : "", ...(u ? { urun: u, kdv: String(u.kdvOrani), otv: String(u.otvOrani) } : {}) };
  });
  // beklemeden dönülen satış: ürün ve araç bugünkü kaydından okunur, yazılan fiyat ve miktar durur
  const [bekleyenler, bekleyenKaydi] = await Promise.all([
    db.bekleyenSatis.findMany({ where: bekleyenSuzgeci(k), orderBy: { id: "asc" }, select: { id: true, ad: true, tutar: true, olusturma: true, kullaniciId: true, kullanici: { select: { adSoyad: true } } } }),
    !kayitId && Number(p.bekleyen) ? db.bekleyenSatis.findFirst({ where: { id: Number(p.bekleyen), ...bekleyenSuzgeci(k) }, select: { id: true, veri: true } }) : null,
  ]);
  const bekleyen = bekleyenKaydi && { id: bekleyenKaydi.id, taslak: taslakOku(bekleyenKaydi.veri) };
  const bekleyenUrunler = new Map((bekleyen ? await db.urun.findMany({ where: { id: { in: bekleyen.taslak.kalemler.flatMap((x) => x.urunId ?? []) } }, include: URUN_VERGILERI }) : []).map((u) => [u.id, urunBulunan(u)]));
  // satıştan sonra başka kartla birleştirilen ürünün yerine kalan kart gelir
  const birlesen = async (idler: number[]) => new Map((idler.length ? await db.urun.findMany({ where: { id: { in: idler }, birlestigiUrun: { aktif: true } }, select: { id: true, birlestigiUrun: { include: URUN_VERGILERI } } }) : []).map((u) => [u.id, urunBulunan(u.birlestigiUrun!)]));
  const kalanKart = await birlesen([...(bekleyen?.taslak.kalemler ?? []), ...(tekrar?.kalemler ?? []), ...(t?.kalemler ?? [])].flatMap((x) => x.urunId ?? []));
  const bekleyenKalemleri = (bekleyen?.taslak.kalemler ?? []).filter((x) => (x.tur === "ARAC" ? aracSatar : urunSatar)).map(({ urunId: uid, aracId: aid, ...x }): IlkKalem => {
    if (x.tur === "ARAC") return { ...x, aracId: formAraclari.some((a) => String(a.id) === aid) ? aid : "", modelAd: x.modelAd };
    const u = uid ? (kalanKart.get(uid) ?? bekleyenUrunler.get(uid)) : null;
    return { ...x, urun: u, ...(u ? { otv: String(u.otvOrani) } : {}) };
  });
  const gidenArac = bekleyen?.taslak.kalemler.some((x) => x.aracId && !formAraclari.some((a) => String(a.id) === x.aracId));
  const ilkKalemler: IlkKalem[] = bekleyenKalemleri.length ? bekleyenKalemleri : irsaliyeKalemleri.length ? irsaliyeKalemleri : msKalemleri.length ? msKalemleri : t
    ? t.kalemler.flatMap((x): IlkKalem[] => {
        const ortak = { fiyat: virgul(Number(x.birimFiyat)), kdv: String(Number(x.kdvOrani)), otv: String(Number(x.otvOrani)), tekliften: true };
        if (x.modelId) return Array.from({ length: Math.max(1, Math.round(Number(x.miktar))) }, () => ({ ...ortak, /* teklifte ÖTV seçilmemişse satışta seçtirilir; sessizce %0 geçmez */ otv: Number(x.otvOrani) ? ortak.otv : "", tur: "ARAC" as const, modelId: x.modelId, modelAd: x.aciklama }));
        return Number(x.birimFiyat) > 0 ? [{ ...ortak, tur: "URUN", urun: kalanKart.get(x.urunId ?? 0) ?? (x.urun && urunBulunan(x.urun)), aciklama: x.aciklama, miktar: virgul(Number(x.miktar), 3) }] : [];
      })
    : secili
      ? [{ tur: "ARAC", aracId: String(secili.id), kdv: secili.kdv, otv: secili.otv, fiyat: secili.fiyat }]
      : tekrar
        ? tekrar.kalemler.map((x): IlkKalem => {
            const u = kalanKart.get(x.urunId ?? 0) ?? (x.urun?.aktif ? urunBulunan(x.urun) : null);
            return { tur: "URUN", urun: u, aciklama: u?.ad ?? x.aciklama, miktar: virgul(Number(x.miktar), 3), kdv: String(u?.kdvOrani ?? Number(x.kdvOrani)), otv: String(u?.otvOrani ?? 0), fiyat: u?.satisFiyati ? virgul(u.satisFiyati) : virgul(Number(x.tutar) / (Number(x.miktar) || 1)) };
          })
      : ilkUrun
        ? [{ tur: "URUN", urun: urunBulunan(ilkUrun), aciklama: ilkUrun.ad, miktar: "1", kdv: String(Number(ilkUrun.kdvOrani)), otv: String(Number(ilkUrun.otvOrani)), fiyat: ilkUrun.satisFiyati ? virgul(Number(ilkUrun.satisFiyati)) : "" }]
        : [];
  const [depolar, ilkUrunler] = await Promise.all([urunSatar ? depoSecimi(k) : null, depoluUrunler(ilkKalemler.flatMap((x) => x.urun ?? []))]);
  // birden fazla depoda satış, malın irsaliyeyle çıktığı depoyla açılır; dönecek mal o depoya sayılır
  if (depolar && giden.length) {
    const cikis = await irsaliyeDepolari(db, irsaliyeler.map((x) => x.id));
    for (const x of giden) {
      const d = cikis.get(x.irsaliyeId), u = ilkUrunler.find((y) => y.id === x.urunId);
      if (d && u?.depolar) u.depolar[d] = (u.depolar[d] ?? 0) + x.miktar;
    }
    const ilk = [...cikis.values()].find((d) => depolar.depolar.some((y) => y.id === d));
    if (ilk) depolar.secili = ilk;
  }
  for (const x of ilkKalemler) if (x.urun) x.urun = ilkUrunler.find((u) => u.id === x.urun!.id) ?? x.urun;
  const teklifNo = t && belgeNoGoster(t.belgeNo, t.teklifNo);
  const kaynak = t ?? s;
  // müşteri kartından gelindiyse o müşteri dolu açılır
  const ilkCariId = giden.length ? irsaliyeler[0].cariId : kaynak ? kaynak.cariId : kayitId ? null : tekrar ? (perakendeMi(tekrar.cari) ? null : tekrar.cariId) : msKalemleri.length ? ms!.cariId : bekleyen ? bekleyen.taslak.cariId : Number(p.cari) || null;
  const ilkMusteri = ilkCariId ? await musteriBul({ id: ilkCariId }) : null;
  const ilkAlanlar: Record<string, string> = kaynak ? { unvan: kaynak.musteriAd, telefon: kaynak.telefon ?? "", eposta: kaynak.eposta ?? "", kimlikNo: t?.kimlikNo ?? "" } : bekleyen ? bekleyen.taslak.alanlar : {};
  const faturaKeser = yetkiVar(k, "satis.fatura");
  const gunToplam = bugun.filter((x) => x.durum !== "IPTAL").reduce((a, x) => a + Number(x.genelToplam), 0);

  return (
    <>
      <SayfaBaslik
        baslik={faturaKeser ? "Satış / fatura" : "Yeni satış"}
        aciklama={faturaKeser ? "Araç, parça ve hizmet aynı satışta. Kaydedince fatura adımı bu ekranda açılır." : "Araç, parça ve hizmet aynı satışta. Kaydettiğiniz satışın faturasını yetkili kişi keser."}
        sag={faturaKeser && <BaglantiButon href="/satislar?durum=KAYITLI" tur="ikincil">Fatura kesilecekler</BaglantiButon>}
      />
      {kayit && (
        <div data-is-disi>
        <Kart className="mb-4 border-green-300 !bg-green-50">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-medium text-green-900">Satış {belgeNoGoster(kayit.belgeNo, kayit.formNo)} {gunTr(kayit.tarih) !== bugunTr() && `${tarih(kayit.tarih)} tarihiyle `}kaydedildi · {kayit.cari.unvan} · {tl(kayit.genelToplam)}{kayit.vade && ` · vade ${tarih(kayit.vade)}`}</p>
              <p className="mt-1 text-sm text-green-800">
                {kayit.fisTarihi ? "Fişli satış olarak kaydedildi, fatura kesilmeyecek." : kayit.durum === "FATURALANDI" ? kayit.faturaNo ? `Fatura ${kayit.faturaNo} işlendi.` : "Faturası kesildi." : kayit.durum !== "KAYITLI" ? SATIS_DURUM_AD[kayit.durum] : faturaKeser ? "Faturası kesilmedi. Sonra \"Fatura kesilecekler\" listesinden de işleyebilirsiniz." : "Muhasebeden fatura bekleniyor. Kesilince İş takibi listenizde haber verilir."}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {kayit.tur === "ARAC" && <BaglantiButon href={`/yazdir/satis/${kayit.id}`} target="_blank">Satış formu ve PDI yazdır</BaglantiButon>}
                <BaglantiButon href={`/yazdir/fis/${kayit.id}`} target="_blank" tur={kayit.tur === "ARAC" ? "ikincil" : "ana"}>Fişi yazdır</BaglantiButon>
                <BaglantiButon href={`/satislar/${kayit.id}`} tur="ikincil">Satışı aç</BaglantiButon>
                {irsaliyeOlur && <BaglantiButon href={`/irsaliye/yeni?satis=${kayit.id}`} tur="ikincil">İrsaliye hazırla</BaglantiButon>}
                {yetkiVar(k, "cari.gor") && !perakendeMi(kayit.cari) && <BaglantiButon href={`/musteriler/${kayit.cariId}`} tur="ikincil">Müşteri kartı</BaglantiButon>}
                {donus && <BaglantiButon href={`/akis/${donus.id}`} tur="ikincil">İş akışına dön</BaglantiButon>}
              </div>
            </div>
            {faturaKeser && kayit.durum === "KAYITLI" && (
              <div className="w-full max-w-sm rounded-md border border-green-200 bg-white p-3">
                <FaturaBolumu kaynak={{ tur: "SATIS", id: kayit.id }} kesilebilir dugme="Fatura kes"><FaturaFormu eylem={faturaIsle.bind(null, kayit.id)} /></FaturaBolumu>
                <Link href={`/satislar/${kayit.id}/efatura`} className="mt-2 inline-block text-sm text-zinc-600 underline">E-fatura önizleme</Link>
              </div>
            )}
          </div>
        </Kart>
        </div>
      )}
      <Bekleyenler acik={bekleyen?.id ?? null} yeni={Number(p.bekletildi) || null} liste={bekleyenler.map((b) => ({ id: b.id, ad: b.ad, tutar: Number(b.tutar), zaman: gunTr(b.olusturma) === bugunTr() ? tarihSaat(b.olusturma).split(" ").pop()! : tarih(b.olusturma), kim: b.kullaniciId === k.id ? null : b.kullanici.adSoyad }))} />
      {!bekleyen && <YarimSatis key={`${kayitId}-${p.bekletildi}`} kullaniciId={k.id} temizle={!!kayit || !!p.bekletildi} />}
      {Number(p.bekleyen) > 0 && !bekleyen && !kayitId && <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">Bu bekleyen satış tamamlanmış ya da silinmiş.</p>}
      {gidenArac && <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">Beklettiğiniz satıştaki araç artık stokta değil; aracı yeniden seçin.</p>}
      {irsaliyeHata && <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{irsaliyeHata}</p>}
      {giden.some((x) => (x.aracId ? !aracSatar : !urunSatar))
        ? <Kart><p className="text-sm">Bu irsaliyedeki malı satma yetkiniz yok; satışa yetkili biri çevirmeli.</p></Kart>
        : !!t?.kalemler.some((x) => x.modelId) && !aracSatar
        ? <Kart><p className="text-sm">Bu teklifte araç var; satışa dönüştürmek için araç satma yetkisi gerekir.</p></Kart>
        : (
          <SatisFormu
            kullaniciId={k.id} bekleyen={bekleyen}
            key={[kayitId, bekleyen ? `b${bekleyen.id}` : "", p.bekletildi ? `t${p.bekletildi}` : "", teklifId, surecId, aracId, urunId, tekrarId, ilkMusteri?.id, msKalemleri.length ? `ms${ms!.id}` : "", ...irsaliyeIdler].join("-")}
            araclar={formAraclari} aracSatar={aracSatar} urunSatar={urunSatar}
            otvOranlari={otvOranlari} kdvOranlari={await kdvOranlari(db)} hesaplar={await odemeHesapSecenekleri()} firmalar={firmalar} fisSiniri={await fisSiniri()}
            maliyetGorur={yetkiVar(k, "maliyet")} depolar={depolar} gecmisGirer={yetkiVar(k, "satis.gecmis")} bugun={bugunTr()}
            ilkKalemler={ilkKalemler} ilkMusteri={ilkMusteri} ilkAlanlar={ilkAlanlar}
            teklif={t ? { id: t.id, no: teklifNo! } : undefined}
            irsaliyeler={giden.length ? irsaliyeler.map((x) => ({ id: x.id, no: x.belgeNo })) : undefined}
            surec={s ? { id: s.id, ad: s.musteriAd } : undefined}
            ilkNot={msKalemleri.length ? `Müşteri siparişi ${ms!.belgeNo}` : t ? [t.odemeKosullari && `Ödeme koşulları: ${t.odemeKosullari}`, t.not].filter(Boolean).join("\n") : undefined}
            ilkAksesuar={t?.kalemler.filter((x) => !x.modelId && !(Number(x.birimFiyat) > 0)).map((x) => `${x.aciklama}${Number(x.miktar) !== 1 ? ` x${virgul(Number(x.miktar), 3)}` : ""}`).join(", ")}
          />
        )}

      <h2 className="mb-2 mt-8 text-sm font-semibold">{yetkiVar(k, "satis.tumu") ? "Bugünkü satışlar" : "Bugünkü satışlarım"} · {tl(gunToplam)}</h2>
      <Tablo basliklar={["No", "Saat", "Müşteri", "Araç / kalemler", "Ödeme", "Tutar", "Durum", ""]} bos={!bugun.length}>
        {bugun.map((x) => (
          <tr key={x.id} className={x.durum === "IPTAL" ? "text-zinc-400 line-through" : ""}>
            <Hucre><Link href={`/satislar/${x.id}`} className="hover:underline">{belgeNoGoster(x.belgeNo, x.formNo)}</Link></Hucre>
            <Hucre>{tarihSaat(x.tarih).split(" ").pop()}</Hucre>
            <Hucre className="max-w-56 truncate">{x.cari.unvan}</Hucre>
            <Hucre className="max-w-80 truncate">{x.kalemler.map((y) => (y.arac ? `${y.aciklama} ${y.arac.sase}` : y.aciklama)).join(", ")}</Hucre>
            <Hucre>{[...new Set(x.tahsilatlar.map((y) => y.tanim.ad))].join(", ") || "-"}</Hucre>
            <Hucre>{tl(x.genelToplam)}</Hucre>
            <Hucre><Etiket renk={SATIS_DURUM_RENK[x.durum]}>{satisDurumAd(x)}</Etiket></Hucre>
            <Hucre><Link href={`/yazdir/fis/${x.id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Fiş</Link></Hucre>
          </tr>
        ))}
      </Tablo>
    </>
  );
}
