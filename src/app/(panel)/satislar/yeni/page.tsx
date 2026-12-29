import Link from "next/link";
import { FaturaBolumu } from "@/components/FaturaBolumu";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { surecSuzgeci } from "@/lib/akis";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { SATIS_DURUM_AD, SATIS_DURUM_RENK, satisDurumAd, tarih, tarihSaat, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { odemeHesapSecenekleri } from "@/lib/finans";
import { yetkiIste } from "@/lib/oturum";
import { kdvOranlari, otvOranlariYazi } from "@/lib/vergi";
import { bugunTr, gunTr } from "@/lib/dogrulama/teklif";
import { fisSiniri } from "@/lib/satis/fatura";
import { URUN_VERGILERI, urunBulunan } from "@/lib/urunVergi";
import { depoluUrunler, depoSecimi } from "@/lib/depo";
import { yalnizKendi, yetkiVar } from "@/lib/yetki";
import { FaturaFormu } from "../[id]/Islemler";
import { faturaIsle, musteriBul } from "../eylem";
import { SatisFormu, type IlkKalem } from "../SatisFormu";

const virgul = (n: number, hane = 2) => n.toLocaleString("tr-TR", { maximumFractionDigits: hane, useGrouping: false });
const ikincil = "!bg-white !text-zinc-800 border border-zinc-300 hover:!bg-zinc-50";

/** Tek satış ekranı: araç, parça ve hizmet aynı satışta. Kaydedince aynı ekranda belge bağlantıları ve yetkisi olana fatura adımı görünür. */
export default async function YeniSatis({ searchParams }: { searchParams: Promise<{ arac?: string; teklif?: string; surec?: string; kayit?: string }> }) {
  const k = await yetkiIste("satis.arac", "satis.hizli");
  const p = await searchParams;
  const aracSatar = yetkiVar(k, "satis.arac"), urunSatar = yetkiVar(k, "satis.hizli");
  const kayitId = Number(p.kayit) || null;
  const [aracId, teklifId, surecId] = kayitId ? [null, null, null] : [Number(p.arac) || null, Number(p.teklif) || null, Number(p.surec) || null];
  // Türkiye saatiyle bugünün başı (UTC+3, yaz saati yok)
  const gunBasi = new Date(Math.floor((Date.now() + 3 * 3_600_000) / 86_400_000) * 86_400_000 - 3 * 3_600_000);
  const [araclar, otvOranlari, firmalar, t, s, kayit, bugun] = await Promise.all([
    aracSatar ? db.arac.findMany({ where: { durum: "STOKTA" }, include: { model: { include: { marka: true, tip: true } }, konum: true }, orderBy: { sase: "asc" } }) : [],
    otvOranlariYazi(db),
    db.firma.findMany({ where: { aktif: true }, orderBy: { id: "asc" }, select: { id: true, unvan: true, varsayilan: true } }),
    teklifId ? db.teklif.findFirst({ where: { id: teklifId, durum: "ACIK", ...yalnizKendi(k) }, include: { kalemler: { orderBy: { sira: "asc" }, include: { urun: { include: URUN_VERGILERI } } } } }) : null,
    surecId ? db.surec.findFirst({ where: { id: surecId, ...surecSuzgeci(k) } }) : null,
    kayitId ? db.satis.findFirst({ where: { id: kayitId, ...yalnizKendi(k) }, include: { cari: { select: { unvan: true } } } }) : null,
    db.satis.findMany({
      where: { tarih: { gte: gunBasi }, ...yalnizKendi(k) },
      orderBy: { tarih: "desc" },
      include: { cari: { select: { unvan: true } }, kalemler: { orderBy: { id: "asc" }, select: { aciklama: true, arac: { select: { sase: true } } } }, tahsilatlar: { where: { iptalZamani: null }, select: { tanim: { select: { ad: true } } } } },
    }),
  ]);
  const donus = kayit?.surecId && yetkiVar(k, "akis") ? await db.surec.findFirst({ where: { id: kayit.surecId, ...surecSuzgeci(k) }, select: { id: true } }) : null;
  const formAraclari = araclar.map((a) => ({
    id: a.id,
    modelId: a.modelId,
    sase: a.sase,
    ad: [a.model ? [a.model.marka.ad, a.model.model, a.model.altModel].filter(Boolean).join(" ") : null, a.renk, a.yil, a.konum?.ad].filter(Boolean).join(" · "),
    kdv: String(a.kdvOrani ? Number(a.kdvOrani) : 0.2),
    otv: a.otvOrani !== null ? String(Number(a.otvOrani)) : a.model?.tip?.varsayilanOtvOrani ? String(Number(a.model.tip.varsayilanOtvOrani)) : "",
  }));

  // teklifin bütün satırları gelir; araç satırında stoktaki araç seçilir. Fiyatsız satırlar ücretsiz verilenlere yazılır.
  const secili = formAraclari.find((a) => a.id === aracId);
  const ilkKalemler: IlkKalem[] = t
    ? t.kalemler.flatMap((x): IlkKalem[] => {
        const ortak = { fiyat: virgul(Number(x.birimFiyat)), kdv: String(Number(x.kdvOrani)), otv: String(Number(x.otvOrani)), tekliften: true };
        if (x.modelId) return Array.from({ length: Math.max(1, Math.round(Number(x.miktar))) }, () => ({ ...ortak, tur: "ARAC" as const, modelId: x.modelId, modelAd: x.aciklama }));
        return Number(x.birimFiyat) > 0 ? [{ ...ortak, tur: "URUN", urun: x.urun && urunBulunan(x.urun), aciklama: x.aciklama, miktar: virgul(Number(x.miktar), 3) }] : [];
      })
    : secili
      ? [{ tur: "ARAC", aracId: String(secili.id), kdv: secili.kdv, otv: secili.otv }]
      : [];
  const [depolar, ilkUrunler] = await Promise.all([urunSatar ? depoSecimi(k) : null, depoluUrunler(ilkKalemler.flatMap((x) => x.urun ?? []))]);
  for (const x of ilkKalemler) if (x.urun) x.urun = ilkUrunler.find((u) => u.id === x.urun!.id) ?? x.urun;
  const teklifNo = t && belgeNoGoster(t.belgeNo, t.teklifNo);
  const kaynak = t ?? s;
  const ilkMusteri = kaynak?.cariId ? await musteriBul({ id: kaynak.cariId }) : null;
  const ilkAlanlar: Record<string, string> = kaynak ? { unvan: kaynak.musteriAd, telefon: kaynak.telefon ?? "", eposta: kaynak.eposta ?? "", kimlikNo: t?.kimlikNo ?? "" } : {};
  const faturaKeser = yetkiVar(k, "satis.fatura");
  const gunToplam = bugun.filter((x) => x.durum !== "IPTAL").reduce((a, x) => a + Number(x.genelToplam), 0);

  return (
    <>
      <SayfaBaslik
        baslik={faturaKeser ? "Satış / fatura" : "Yeni satış"}
        aciklama={faturaKeser ? "Araç, parça ve hizmet aynı satışta. Kaydedince fatura adımı bu ekranda açılır." : "Araç, parça ve hizmet aynı satışta. Kaydettiğiniz satışın faturasını yetkili kişi keser."}
        sag={faturaKeser && <BaglantiButon href="/satislar?durum=KAYITLI" className={ikincil}>Fatura kesilecekler</BaglantiButon>}
      />
      {kayit && (
        <Kart className="mb-4 border-green-300 !bg-green-50">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-medium text-green-900">Satış {belgeNoGoster(kayit.belgeNo, kayit.formNo)} {gunTr(kayit.tarih) !== bugunTr() && `${tarih(kayit.tarih)} tarihiyle `}kaydedildi · {kayit.cari.unvan} · {tl(kayit.genelToplam)}{kayit.vade && ` · vade ${tarih(kayit.vade)}`}</p>
              <p className="mt-1 text-sm text-green-800">
                {kayit.fisTarihi ? "Fişli satış olarak kaydedildi, fatura kesilmeyecek." : kayit.durum === "FATURALANDI" ? kayit.faturaNo ? `Fatura ${kayit.faturaNo} işlendi.` : "Faturası kesildi." : kayit.durum !== "KAYITLI" ? SATIS_DURUM_AD[kayit.durum] : faturaKeser ? "Faturası kesilmedi. Sonra \"Fatura kesilecekler\" listesinden de işleyebilirsiniz." : "Muhasebeden fatura bekleniyor. Kesilince İş takibi listenizde haber verilir."}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {kayit.tur === "ARAC" && <BaglantiButon href={`/yazdir/satis/${kayit.id}`} target="_blank">Satış formu ve PDI yazdır</BaglantiButon>}
                <BaglantiButon href={`/yazdir/fis/${kayit.id}`} target="_blank" className={kayit.tur === "ARAC" ? ikincil : ""}>Fişi yazdır</BaglantiButon>
                <BaglantiButon href={`/satislar/${kayit.id}`} className={ikincil}>Satışı aç</BaglantiButon>
                {donus && <BaglantiButon href={`/akis/${donus.id}`} className={ikincil}>İş akışına dön</BaglantiButon>}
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
      )}
      {!!t?.kalemler.some((x) => x.modelId) && !aracSatar
        ? <Kart><p className="text-sm">Bu teklifte araç var; satışa dönüştürmek için araç satma yetkisi gerekir.</p></Kart>
        : (
          <SatisFormu
            key={[kayitId, teklifId, surecId, aracId].join("-")}
            araclar={formAraclari} aracSatar={aracSatar} urunSatar={urunSatar}
            otvOranlari={otvOranlari} kdvOranlari={await kdvOranlari(db)} hesaplar={await odemeHesapSecenekleri()} firmalar={firmalar} fisSiniri={await fisSiniri()}
            depolar={depolar} gecmisGirer={yetkiVar(k, "satis.gecmis")} bugun={bugunTr()}
            ilkKalemler={ilkKalemler} ilkMusteri={ilkMusteri} ilkAlanlar={ilkAlanlar}
            teklif={t ? { id: t.id, no: teklifNo! } : undefined}
            surec={s ? { id: s.id, ad: s.musteriAd } : undefined}
            ilkNot={t ? [t.odemeKosullari && `Ödeme koşulları: ${t.odemeKosullari}`, t.not].filter(Boolean).join("\n") : undefined}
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
