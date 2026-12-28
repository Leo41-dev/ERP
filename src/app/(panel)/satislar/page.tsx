import Link from "next/link";
import type { Prisma, SatisDurum, SatisTur } from "@prisma/client";
import { BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { Tus } from "@/components/Tus";
import { SATIS_DURUM_AD, SATIS_DURUM_RENK, satisDurumAd, tarih, tl } from "@/lib/bicim";
import { DurumTazele } from "@/components/FaturaKes";
import { SORUNLU } from "@/lib/efatura/durum";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { satisSuzgeci, yetkiVar } from "@/lib/yetki";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { FATURA_BEKLEYEN_SATIS, fisEngeli } from "@/lib/satis/belge";
import { fisSiniri } from "@/lib/satis/fatura";
import { TOPLU_FIS_FORMU } from "./topluFisFormu";
import { TopluFis } from "./TopluFis";


export default async function Satislar({ searchParams }: { searchParams: Promise<{ q?: string; durum?: string; tur?: string }> }) {
  const k = await yetkiIste("satis.gor", "satis.teslim");
  const p = await searchParams;
  const q = (p.q ?? "").trim();
  const where: Prisma.SatisWhereInput = {
    ...(p.durum === "FIS" ? { durum: "FATURALANDI", fisTarihi: { not: null } } : p.durum === "KAYITLI" ? FATURA_BEKLEYEN_SATIS : p.durum === "FATURALANDI" ? { durum: "FATURALANDI", fisTarihi: null } : p.durum ? { durum: p.durum as SatisDurum } : {}),
    ...(p.tur === "ARAC" || p.tur === "HIZLI" || p.tur === "SERVIS" ? { tur: p.tur as SatisTur } : {}),
    ...(q
      ? {
          OR: [
            ...(/^\d+$/.test(q) ? [{ formNo: Number(q) }] : []),
            { belgeNo: { contains: q.toLocaleUpperCase("tr-TR") } },
            { cari: { unvan: { contains: q.toLocaleUpperCase("tr-TR") } } },
            { kalemler: { some: { arac: { sase: { contains: q.toUpperCase() } } } } },
            { faturaNo: { contains: q.toUpperCase() } },
            { kalemler: { some: { aciklama: { contains: q.toLocaleUpperCase("tr-TR") } } } },
          ],
        }
      : {}),
    ...satisSuzgeci(k), // en sonda: adresteki süzgeçler yetki sınırını aşamaz
  };
  const tutar = yetkiVar(k, "satis.gor");
  const sorunlu = yetkiVar(k, "satis.fatura") ? await db.eBelge.count({ where: { kilit: { not: null }, durum: { in: SORUNLU } } }) : 0;
  const satislar = await db.satis.findMany({
    where,
    orderBy: { formNo: "desc" },
    take: 100,
    include: { cari: true, satici: true, kalemler: { include: { arac: true } } },
  });
  // fatura kesilecekler: fişi zaten verilmiş satışlar topluca listeden çıkarılabilir
  const toplu = p.durum === "KAYITLI" && yetkiVar(k, "satis.fatura") && satislar.length > 0;
  const sinir = toplu ? await fisSiniri() : null;
  const uygun = new Set(toplu ? satislar.filter((s) => !fisEngeli({ aracli: s.kalemler.some((x) => x.aracId), vkn: s.cari.vkn, tutar: Number(s.genelToplam), sinir })).map((s) => s.id) : []);
  return (
    <>
      <SayfaBaslik baslik={!tutar ? "Araç teslimleri" : yetkiVar(k, "satis.tumu") ? "Satışlar" : "Satışlarım"} sag={
          (
            <div className="flex gap-2">
              {yetkiVar(k, "satis.fatura") && p.durum !== "KAYITLI" && <BaglantiButon href="/satislar?durum=KAYITLI" className="!bg-white !text-zinc-800 border border-zinc-300 hover:!bg-zinc-50">Fatura kesilecekler</BaglantiButon>}
              {yetkiVar(k, "satis.arac", "satis.hizli") && <BaglantiButon href="/satislar/yeni">Yeni satış<Tus href="/satislar/yeni" /></BaglantiButon>}
            </div>
          )
        }
      />
      {yetkiVar(k, "satis.fatura") && <DurumTazele />}
      {sorunlu > 0 && <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{sorunlu} e-faturanın sonucuyla ilgilenmeniz gerekiyor. <Link href="/efatura/giden?durum=SORUNLU" className="underline">Göster</Link></p>}
      <form role="search" className="mb-4 grid gap-2 md:grid-cols-4">
        <Girdi name="q" defaultValue={q} placeholder="Form no, müşteri, şase, ürün, veya fatura no" className="md:col-span-2" />
        {tutar && <Secim name="tur" defaultValue={p.tur ?? ""}>
          <option value="">Tüm satışlar</option>
          <option value="ARAC">Araçlı satışlar</option>
          <option value="HIZLI">Parça ve hizmet</option>
          <option value="SERVIS">Servis</option>
        </Secim>}
        <Secim name="durum" defaultValue={p.durum ?? ""}>
          <option value="">Tüm durumlar</option>
          {Object.entries(SATIS_DURUM_AD).map(([kod, ad]) => <option key={kod} value={kod}>{kod === "KAYITLI" ? "Kayıtlı, faturası kesilmedi" : ad}</option>)}
          <option value="FIS">KDV&apos;li fiş verildi</option>
        </Secim>
        <button className="hidden" />
      </form>
      {toplu && <TopluFis uygun={uygun.size} />}
      <Tablo basliklar={[...(toplu ? [""] : []), "Form no", "Tarih", "Tür", "Müşteri", "Araç / kalemler", ...(tutar ? ["Tutar"] : []), "Durum", "Satıcı"]} bos={!satislar.length}>
        {satislar.map((s) => (
          <tr key={s.id} className="hover:bg-zinc-50">
            {toplu && <Hucre>{uygun.has(s.id) && <input type="checkbox" name="satis" value={s.id} form={TOPLU_FIS_FORMU} aria-label={`${belgeNoGoster(s.belgeNo, s.formNo)} seç`} />}</Hucre>}
            <Hucre><Link href={`/satislar/${s.id}`} className="font-medium hover:underline">{belgeNoGoster(s.belgeNo, s.formNo)}</Link></Hucre>
            <Hucre>{tarih(s.tarih)}</Hucre>
            <Hucre>{s.tur === "HIZLI" ? <Etiket renk="mavi">Parça / hizmet</Etiket> : s.tur === "SERVIS" ? <Etiket renk="sari">Servis</Etiket> : <Etiket>Araç</Etiket>}</Hucre>
            <Hucre>{s.cari.unvan}</Hucre>
            <Hucre className="max-w-72 truncate">{s.kalemler.map((x) => (x.arac ? `${x.aciklama} ${x.arac.sase}` : x.aciklama)).join(", ")}</Hucre>
            {tutar && <Hucre>{tl(s.genelToplam)}</Hucre>}
            <Hucre><Etiket renk={SATIS_DURUM_RENK[s.durum]}>{satisDurumAd(s)}</Etiket></Hucre>
            <Hucre>{s.satici?.adSoyad ?? "-"}</Hucre>
          </tr>
        ))}
      </Tablo>
    </>
  );
}
