import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { bosListe, BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { ExcelBagi, ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { OdemeNotlari } from "@/components/OdemeNotlari";
import { CariBagi } from "@/components/CariBagi";
import { Tus } from "@/components/Tus";
import { ODEME_AD, SATIS_DURUM_AD, SATIS_DURUM_RENK, satisDurumAd, tarih, tl } from "@/lib/bicim";
import { DurumTazele } from "@/components/FaturaKes";
import { SORUNLU } from "@/lib/efatura/durum";
import { db } from "@/lib/db";
import { dilimle, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { odemeYazisi, SATIS_ICERIK, satisListesi } from "@/lib/listeler/satis";
import { yetkiVar } from "@/lib/yetki";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { fisEngeli } from "@/lib/satis/belge";
import { fisSiniri } from "@/lib/satis/fatura";
import { TOPLU_FIS_FORMU } from "./topluFisFormu";
import { TopluFis } from "./TopluFis";


export default async function Satislar({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("satis.gor", "satis.teslim");
  const p = await searchParams;
  const { where, sira, orderBy, tutar, kalanlar } = await satisListesi(k, p);
  const sorunlu = yetkiVar(k, "satis.fatura") ? await db.eBelge.count({ where: { kilit: { not: null }, durum: { in: SORUNLU } } }) : 0;
  // toplam: süzülen satışların tutarı, iptal edilenler ve iadeler düşülmüş
  const gecerli: Prisma.SatisWhereInput = { AND: [where, { durum: { in: ["KAYITLI", "FATURALANDI"] } }] };
  const tumSaticilar = yetkiVar(k, "satis.tumu");
  const [adet, satilan, iade, kalanlilar, saticilar] = await Promise.all([
    db.satis.count({ where }),
    tutar ? db.satis.aggregate({ where: gecerli, _sum: { genelToplam: true } }) : null,
    tutar ? db.iade.aggregate({ where: { iptalZamani: null, satis: gecerli }, _sum: { tutar: true } }) : null,
    kalanlar.size ? db.satis.findMany({ where: { AND: [where, { id: { in: [...kalanlar.keys()] } }] }, select: { id: true } }) : [],
    tumSaticilar ? db.kullanici.findMany({ where: { satislar: { some: {} } }, select: { id: true, adSoyad: true }, orderBy: { adSoyad: "asc" } }) : [],
  ]);
  const toplam = Number(satilan?._sum.genelToplam ?? 0) - Number(iade?._sum.tutar ?? 0);
  const kalanToplam = kalanlilar.reduce((t, s) => t + kalanlar.get(s.id)!, 0);
  const d = dilimle(adet, p.sayfa);
  const satislar = await db.satis.findMany({ where, orderBy, skip: d.skip, take: d.take, include: SATIS_ICERIK });
  // fatura kesilecekler: fişi zaten verilmiş satışlar topluca listeden çıkarılabilir
  const faturaListesi = p.durum === "KAYITLI" && yetkiVar(k, "satis.fatura"), toplu = faturaListesi && satislar.length > 0;
  const sinir = toplu ? await fisSiniri() : null;
  const uygun = new Set(toplu ? satislar.filter((s) => !fisEngeli({ aracli: s.kalemler.some((x) => x.aracId), vkn: s.cari.vkn, tutar: Number(s.genelToplam), sinir })).map((s) => s.id) : []);
  return (
    <>
      <SayfaBaslik aciklama={faturaListesi ? "Kaydedilen satışlar ve teslim edilen servis işleri. Faturayı ve ödemeyi buradan işleyin; servis personelinin ödeme notu satırda yazar." : undefined} baslik={faturaListesi ? "Fatura kesilecekler" : !tutar ? "Araç teslimleri" : yetkiVar(k, "satis.tumu") ? "Satışlar" : "Satışlarım"} sag={
          (
            <div className="flex gap-2">
              {yetkiVar(k, "satis.fatura") && p.durum !== "KAYITLI" && <BaglantiButon href="/satislar?durum=KAYITLI" tur="ikincil">Fatura kesilecekler</BaglantiButon>}
              {yetkiVar(k, "satis.arac", "satis.hizli") && <BaglantiButon href="/satislar/yeni">Yeni satış<Tus href="/satislar/yeni" /></BaglantiButon>}
            </div>
          )
        }
      />
      {yetkiVar(k, "satis.fatura") && <DurumTazele />}
      {sorunlu > 0 && <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{sorunlu} e-faturanın sonucuyla ilgilenmeniz gerekiyor. <Link href="/efatura/giden?durum=SORUNLU" className="underline">Göster</Link></p>}
      <SuzgecFormu yol="/satislar" p={p} suz={["q", "tur", "durum", "satici", "odeme"]} koru={["sira"]} tarih="Satış tarihi">
        <Girdi name="q" defaultValue={p.q} placeholder="Belge no, müşteri, telefon, plaka, şase, ürün" className="!w-auto min-w-64 flex-1" />
        {tutar && <Secim name="tur" defaultValue={p.tur ?? ""} className="!w-40" aria-label="Tür">
          <option value="">Tüm satışlar</option>
          <option value="ARAC">Araçlı satışlar</option>
          <option value="HIZLI">Parça ve hizmet</option>
          <option value="SERVIS">Servis</option>
        </Secim>}
        <Secim name="durum" defaultValue={p.durum ?? ""} className="!w-44" aria-label="Durum">
          <option value="">Tüm durumlar</option>
          {Object.entries(SATIS_DURUM_AD).map(([kod, ad]) => <option key={kod} value={kod}>{kod === "KAYITLI" ? "Kayıtlı, faturası kesilmedi" : ad}</option>)}
          {tutar && <option value="KALAN">Ödemesi kalan</option>}
          {tutar && <option value="ODEME">Ödemesi şimdi istenecek</option>}
          <option value="HAZIRLIK">Teslime hazırlanacak</option>
          <option value="FIS">KDV&apos;li fiş verildi</option>
        </Secim>
        {tutar && <Secim name="odeme" defaultValue={p.odeme ?? ""} className="!w-40" aria-label="Ödeme şekli">
          <option value="">Tüm ödemeler</option>
          {Object.entries(ODEME_AD).map(([kod, ad]) => <option key={kod} value={kod}>{ad}</option>)}
        </Secim>}
        {saticilar.length > 1 && <Secim name="satici" defaultValue={p.satici ?? ""} className="!w-44" aria-label="Satıcı">
          <option value="">Tüm satıcılar</option>
          {saticilar.map((x) => <option key={x.id} value={x.id}>{x.adSoyad}</option>)}
        </Secim>}
      </SuzgecFormu>
      {toplu && <TopluFis uygun={uygun.size} />}
      <ListeOzeti d={d} birim={tutar ? "satış" : "araç satışı"} toplamlar={[tutar && toplam > 0 && `Toplam ${tl(toplam)} (iptal ve iadeler hariç)`, kalanToplam > 0 && <span key="k" className="font-medium text-amber-700">Kalan {tl(kalanToplam)}</span>]}><ExcelBagi ad="satislar" k={k} p={p} /></ListeOzeti>
      <Tablo
        basliklar={[...(toplu ? [""] : []), "Form no", "Tarih", "Tür", "Müşteri", "Araç / kalemler", ...(tutar ? ["Tutar", "Ödeme", "Kalan"] : []), ...(faturaListesi ? [] : ["Durum"]), "Satıcı", ...(tutar ? ["İşlem"] : [])]}
        sagaYasli={["Tutar", "Kalan"]}
        sirala={{ yol: "/satislar", p, secili: sira.secili, sutunlar: { "Form no": "no", Tarih: "tarih", "Müşteri": "musteri", ...(tutar ? { Tutar: "tutar" } : {}), "Satıcı": "satici" } }}
        bos={!satislar.length && bosListe(p, ["q", "tur", "durum", "satici", "odeme"], "Henüz satış yok.", yetkiVar(k, "satis.arac", "satis.hizli") && { ad: "İlk satışı yapın", href: "/satislar/yeni" })}
      >
        {satislar.map((s) => (
          <tr key={s.id} className="hover:bg-zinc-50">
            {toplu && <Hucre>{uygun.has(s.id) && <input type="checkbox" name="satis" value={s.id} form={TOPLU_FIS_FORMU} aria-label={`${belgeNoGoster(s.belgeNo, s.formNo)} seç`} />}</Hucre>}
            <Hucre><Link href={`/satislar/${s.id}`} className="font-medium hover:underline">{belgeNoGoster(s.belgeNo, s.formNo)}</Link></Hucre>
            <Hucre>{tarih(s.tarih)}</Hucre>
            <Hucre>{s.tur === "HIZLI" ? <Etiket renk="mavi">Parça / hizmet</Etiket> : s.tur === "SERVIS" ? <Etiket renk="sari">Servis</Etiket> : <Etiket>Araç</Etiket>}</Hucre>
            <Hucre className="max-w-44 truncate panelli:max-w-36 genis:max-w-64" baslik={s.cari.unvan}><CariBagi id={s.cariId} unvan={s.cari.unvan} /></Hucre>
            <Hucre className={`${faturaListesi ? "max-w-60 panelli:max-w-52" : "max-w-44 panelli:max-w-40 genis:max-w-72"} truncate`}>{s.kalemler.map((x) => (x.arac ? `${x.aciklama} ${x.arac.sase}` : x.aciklama)).join(", ")}{faturaListesi && !!s.servis?.odemeNotlari.length && <div className="mt-1"><OdemeNotlari notlar={s.servis.odemeNotlari} /></div>}</Hucre>
            {tutar && <Hucre className="text-right tabular-nums">{tl(s.genelToplam)}</Hucre>}
            {tutar && <Hucre className="max-w-28 truncate" baslik={odemeYazisi(s, kalanlar.has(s.id))}>{odemeYazisi(s, kalanlar.has(s.id)) || <span className="text-zinc-400">-</span>}</Hucre>}
            {tutar && <Hucre className="text-right tabular-nums">{kalanlar.has(s.id) ? <span className="text-amber-700">{tl(kalanlar.get(s.id)!)}</span> : <span className="text-zinc-400">-</span>}</Hucre>}
            {!faturaListesi && <Hucre baslik={s.faturaNo ?? undefined}><Etiket renk={SATIS_DURUM_RENK[s.durum]}>{satisDurumAd(s)}</Etiket>{s.faturaNo && <span className="block text-xs text-zinc-500">{s.faturaNo}</span>}</Hucre>}
            <Hucre className="max-w-32 truncate panelli:max-w-24" baslik={s.satici?.adSoyad}>{s.satici?.adSoyad ?? "-"}</Hucre>
            {tutar && <Hucre>
              <span className="flex flex-col text-xs text-blue-700">
                {faturaListesi && <Link href={`/satislar/${s.id}`} className="hover:underline">Fatura kes</Link>}
                {kalanlar.has(s.id) && yetkiVar(k, "tahsilat.al") && <Link href={`/tahsilat/yeni?satis=${s.id}`} className="hover:underline">{faturaListesi ? "Ödemeyi işle" : "Tahsil et"}</Link>}
                {!faturaListesi && s.durum !== "IPTAL" && s.durum !== "TASLAK" && <Link href={`/yazdir/fis/${s.id}`} target="_blank" className="hover:underline">Fiş yazdır</Link>}
              </span>
            </Hucre>}
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol="/satislar" p={p} d={d} />
    </>
  );
}
