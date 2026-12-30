import Link from "next/link";
import type { Prisma, SatisDurum, SatisTur } from "@prisma/client";
import { BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { OdemeNotlari } from "@/components/OdemeNotlari";
import { CariBagi } from "@/components/CariBagi";
import { Tus } from "@/components/Tus";
import { SATIS_DURUM_AD, SATIS_DURUM_RENK, satisDurumAd, tarih, tl } from "@/lib/bicim";
import { acikSatislar } from "@/lib/cari";
import { alinacakOdemeler, teslimBekleyenler } from "@/lib/isler";
import { DurumTazele } from "@/components/FaturaKes";
import { SORUNLU } from "@/lib/efatura/durum";
import { db } from "@/lib/db";
import { belgeNoAra, dilimle, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { buyukHarfler } from "@/lib/stokTanim";
import { satisSuzgeci, yalnizKendi, yetkiVar } from "@/lib/yetki";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { FATURA_BEKLEYEN_SATIS, fisEngeli } from "@/lib/satis/belge";
import { fisSiniri } from "@/lib/satis/fatura";
import { TOPLU_FIS_FORMU } from "./topluFisFormu";
import { TopluFis } from "./TopluFis";


export default async function Satislar({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("satis.gor", "satis.teslim");
  const p = await searchParams;
  const q = (p.q ?? "").trim();
  const formNo = belgeNoAra(q);
  const rakam = q.replace(/\D/g, "").replace(/^0/, "");
  const tutar = yetkiVar(k, "satis.gor");
  // kaydın sütununda durmayan, hesaplanan durumlar; tutar göremeyen kullanıcıda ödeme süzgeci yok sayılır
  const hesaplanan = p.durum === "HAZIRLIK" ? await teslimBekleyenler(k) : tutar && p.durum === "KALAN" ? await acikSatislar(yalnizKendi(k)) : tutar && p.durum === "ODEME" ? await alinacakOdemeler(k) : null;
  const where: Prisma.SatisWhereInput = {
    tarih: tarihKosulu(p),
    ...(p.durum === "FIS" ? { durum: "FATURALANDI", fisTarihi: { not: null } } : p.durum === "KAYITLI" ? FATURA_BEKLEYEN_SATIS : p.durum === "FATURALANDI" ? { durum: "FATURALANDI", fisTarihi: null } : hesaplanan ? { id: { in: hesaplanan.map((s) => s.id) } } : p.durum && p.durum in SATIS_DURUM_AD ? { durum: p.durum as SatisDurum } : {}),
    ...(p.tur === "ARAC" || p.tur === "HIZLI" || p.tur === "SERVIS" ? { tur: p.tur as SatisTur } : {}),
    ...(q
      ? {
          OR: [
            ...(formNo !== null ? [{ formNo }] : []),
            ...buyukHarfler(q).flatMap((b) => [{ belgeNo: { contains: b } }, { cari: { unvan: { contains: b } } }, { kalemler: { some: { aciklama: { contains: b } } } }]),
            { kalemler: { some: { arac: { sase: { contains: q.toUpperCase() } } } } },
            { faturaNo: { contains: q.toUpperCase() } },
            { kalemler: { some: { arac: { plaka: { contains: q.toLocaleUpperCase("tr-TR").replace(/\s/g, "") } } } } },
            ...(rakam.length >= 4 ? [{ cari: { telefon: { contains: rakam } } }] : []),
          ],
        }
      : {}),
    ...satisSuzgeci(k), // en sonda: adresteki süzgeçler yetki sınırını aşamaz
  };
  const sorunlu = yetkiVar(k, "satis.fatura") ? await db.eBelge.count({ where: { kilit: { not: null }, durum: { in: SORUNLU } } }) : 0;
  // toplam: süzülen satışların tutarı, iptal edilenler ve iadeler düşülmüş
  const gecerli: Prisma.SatisWhereInput = { AND: [where, { durum: { in: ["KAYITLI", "FATURALANDI"] } }] };
  const [adet, satilan, iade] = await Promise.all([
    db.satis.count({ where }),
    tutar ? db.satis.aggregate({ where: gecerli, _sum: { genelToplam: true } }) : null,
    tutar ? db.iade.aggregate({ where: { iptalZamani: null, satis: gecerli }, _sum: { tutar: true } }) : null,
  ]);
  const toplam = Number(satilan?._sum.genelToplam ?? 0) - Number(iade?._sum.tutar ?? 0);
  const d = dilimle(adet, p.sayfa);
  const satislar = await db.satis.findMany({
    where,
    orderBy: { formNo: "desc" },
    skip: d.skip,
    take: d.take,
    include: { cari: true, satici: true, kalemler: { include: { arac: true } }, servis: { select: { id: true, odemeNotlari: { orderBy: { id: "asc" } } } } },
  });
  const kalanlar = new Map(tutar && satislar.length ? (await acikSatislar({ idler: satislar.map((s) => s.id) })).map((s) => [s.id, s.kalan]) : []);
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
      <SuzgecFormu yol="/satislar" p={p} suz={["q", "tur", "durum"]} tarih="Satış tarihi">
        <Girdi name="q" defaultValue={q} placeholder="Belge no, müşteri, telefon, plaka, şase, ürün" className="!w-auto min-w-64 flex-1" />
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
      </SuzgecFormu>
      {toplu && <TopluFis uygun={uygun.size} />}
      <ListeOzeti d={d} birim={tutar ? "satış" : "araç satışı"} toplamlar={[tutar && toplam > 0 && `Toplam ${tl(toplam)} (iptal ve iadeler hariç)`]} />
      <Tablo basliklar={[...(toplu ? [""] : []), "Form no", "Tarih", "Tür", "Müşteri", "Araç / kalemler", ...(tutar ? ["Tutar", "Kalan"] : []), faturaListesi ? "İşlem" : "Durum", "Satıcı"]} bos={!satislar.length}>
        {satislar.map((s) => (
          <tr key={s.id} className="hover:bg-zinc-50">
            {toplu && <Hucre>{uygun.has(s.id) && <input type="checkbox" name="satis" value={s.id} form={TOPLU_FIS_FORMU} aria-label={`${belgeNoGoster(s.belgeNo, s.formNo)} seç`} />}</Hucre>}
            <Hucre><Link href={`/satislar/${s.id}`} className="font-medium hover:underline">{belgeNoGoster(s.belgeNo, s.formNo)}</Link></Hucre>
            <Hucre>{tarih(s.tarih)}</Hucre>
            <Hucre>{s.tur === "HIZLI" ? <Etiket renk="mavi">Parça / hizmet</Etiket> : s.tur === "SERVIS" ? <Etiket renk="sari">Servis</Etiket> : <Etiket>Araç</Etiket>}</Hucre>
            <Hucre className="max-w-64 truncate" baslik={s.cari.unvan}><CariBagi id={s.cariId} unvan={s.cari.unvan} /></Hucre>
            <Hucre className={`${faturaListesi ? "max-w-60" : "max-w-72"} truncate`}>{s.kalemler.map((x) => (x.arac ? `${x.aciklama} ${x.arac.sase}` : x.aciklama)).join(", ")}{faturaListesi && !!s.servis?.odemeNotlari.length && <div className="mt-1"><OdemeNotlari notlar={s.servis.odemeNotlari} /></div>}</Hucre>
            {tutar && <Hucre>{tl(s.genelToplam)}</Hucre>}
            {tutar && <Hucre>{kalanlar.has(s.id) ? <span className="text-amber-700">{tl(kalanlar.get(s.id)!)}</span> : <span className="text-zinc-400">-</span>}</Hucre>}
            <Hucre>{faturaListesi ? <span className="flex flex-col gap-1 text-xs"><Link href={`/satislar/${s.id}`} className="text-blue-700 hover:underline">Fatura kes</Link>{kalanlar.has(s.id) && yetkiVar(k, "tahsilat.al") && <Link href={`/tahsilat/yeni?satis=${s.id}`} className="text-blue-700 hover:underline">Ödemeyi işle</Link>}</span> : <Etiket renk={SATIS_DURUM_RENK[s.durum]}>{satisDurumAd(s)}</Etiket>}</Hucre>
            <Hucre>{s.satici?.adSoyad ?? "-"}</Hucre>
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol="/satislar" p={p} d={d} />
    </>
  );
}
