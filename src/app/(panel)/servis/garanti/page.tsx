import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { CariBagi } from "@/components/CariBagi";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { Etiket, Girdi, Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { tarih, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { TALEPSIZ } from "@/lib/garanti";
import { GARANTI_TALEP_DURUM, YANIT_GUNU } from "@/lib/garantiHesap";
import { belgeNoAra, dilimle, listeAdresi, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { gunFarki } from "@/lib/panoHesap";
import { servisToplam } from "@/lib/servisHesap";
import { talepEdilmeyecek } from "./eylem";

export const metadata = { title: "Garanti talepleri" };

const SEKMELER = { acilacak: "Talep açılacak", bekleyen: "Yanıt bekleyen", sonuc: "Sonuçlanan" } as const;
const KISA = "whitespace-nowrap text-sm text-blue-700 hover:underline";

export default async function GarantiTalepleri({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  await yetkiIste("servis.garanti");
  const p = await searchParams;
  const q = (p.q ?? "").trim(), no = belgeNoAra(q);
  const metin = { contains: q, mode: "insensitive" as const };
  const servisAra: Prisma.ServisKaydiWhereInput = q ? { OR: [{ belgeNo: metin }, ...(no ? [{ servisNo: no }] : []), { seriNo: metin }, { plaka: metin }, { cari: { unvan: metin } }] } : {};
  const gun = tarihKosulu(p, true);
  const acilacak: Prisma.ServisKaydiWhereInput = { ...TALEPSIZ, ...servisAra, teslimTarihi: tarihKosulu(p) };
  const talepAra: Prisma.GarantiTalebiWhereInput = q ? { OR: [{ servis: servisAra }, { talepNo: metin }, { cari: { unvan: metin } }] } : {};
  const bekleyen: Prisma.GarantiTalebiWhereInput = { iptalZamani: null, durum: "GONDERILDI", tarih: gun, ...talepAra };
  const sonuc: Prisma.GarantiTalebiWhereInput = { iptalZamani: null, durum: { not: "GONDERILDI" }, tarih: gun, ...talepAra };
  const [n1, n2, n3] = await Promise.all([db.servisKaydi.count({ where: acilacak }), db.garantiTalebi.count({ where: bekleyen }), db.garantiTalebi.count({ where: sonuc })]);
  const sekme = p.durum && p.durum in SEKMELER ? (p.durum as keyof typeof SEKMELER) : n1 || !n2 ? "acilacak" : "bekleyen";
  const adet = { acilacak: n1, bekleyen: n2, sonuc: n3 };
  const d = dilimle(adet[sekme], p.sayfa);
  const talepler = sekme === "acilacak" ? [] : await db.garantiTalebi.findMany({ where: sekme === "bekleyen" ? bekleyen : sonuc, orderBy: sekme === "bekleyen" ? [{ tarih: "asc" }, { id: "asc" }] : [{ sonucTarihi: { sort: "desc", nulls: "last" } }, { id: "desc" }], skip: d.skip, take: d.take, include: { cari: { select: { id: true, unvan: true } }, servis: { select: { id: true, belgeNo: true, servisNo: true, cihaz: true, marka: true, model: true, seriNo: true } } } });
  const servisler = sekme === "acilacak" ? await db.servisKaydi.findMany({ where: acilacak, orderBy: [{ teslimTarihi: "desc" }, { id: "desc" }], skip: d.skip, take: d.take, include: { cari: { select: { id: true, unvan: true } }, kalemler: { where: { garanti: true }, orderBy: { id: "asc" } } } }) : [];
  const bekleyenTutar = sekme === "bekleyen" ? Number((await db.garantiTalebi.aggregate({ where: bekleyen, _sum: { tutar: true } }))._sum.tutar ?? 0) : 0;
  const cihaz = (s: { cihaz: string; marka: string | null; model: string | null; seriNo: string | null }) => <>{[s.marka, s.model].filter(Boolean).join(" ") || s.cihaz}{s.seriNo && <span className="block font-mono text-xs text-zinc-500">{s.seriNo}</span>}</>;
  const simdi = new Date();
  return (
    <>
      <SayfaBaslik baslik="Garanti talepleri" aciklama="Garantiden yaptığınız işin bedelini üretici ya da distribütörden isteyin, yanıtını buradan izleyin." />
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Garanti talepleri">
        {(Object.keys(SEKMELER) as (keyof typeof SEKMELER)[]).map((x) => (
          <Link key={x} href={listeAdresi("/servis/garanti", p, { durum: x, sayfa: undefined })} aria-current={x === sekme ? "page" : undefined} className={`rounded-md border px-3 py-1.5 text-sm ${x === sekme ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white hover:bg-zinc-50"}`}>{SEKMELER[x]} ({adet[x]})</Link>
        ))}
      </nav>
      <SuzgecFormu yol="/servis/garanti" p={p} suz={["q"]} koru={["durum"]} tarih={sekme === "acilacak" ? "Teslim tarihi" : "Talep tarihi"}>
        <Girdi name="q" defaultValue={q} placeholder="Servis no, müşteri, firma, talep no, şase" className="!w-auto min-w-64 flex-1" />
      </SuzgecFormu>
      <ListeOzeti d={d} birim={sekme === "acilacak" ? "servis kaydı" : "talep"} toplamlar={[sekme === "bekleyen" && `İstenen ${tl(bekleyenTutar)}`]} />
      {sekme === "acilacak" ? (
        <Tablo basliklar={["Servis no", "Teslim", "Müşteri", "Araç / cihaz", "Garantiden yapılan", "Tutar", ""]} sagaYasli={["Tutar"]} bos={!servisler.length}>
          {servisler.map((s) => (
            <tr key={s.id} className="hover:bg-zinc-50">
              <Hucre><Link href={`/servis/${s.id}`} className="font-medium hover:underline">{belgeNoGoster(s.belgeNo, s.servisNo)}</Link></Hucre>
              <Hucre>{tarih(s.teslimTarihi)}</Hucre>
              <Hucre className="max-w-56 truncate" baslik={s.cari.unvan}><CariBagi id={s.cari.id} unvan={s.cari.unvan} /></Hucre>
              <Hucre>{cihaz(s)}</Hucre>
              <Hucre className="max-w-72 truncate" baslik={s.kalemler.map((x) => x.aciklama).join(", ")}>{s.kalemler.map((x) => x.aciklama).join(", ")}</Hucre>
              <Hucre className="text-right tabular-nums">{tl(servisToplam(s.kalemler.map((x) => ({ miktar: Number(x.miktar), birimFiyat: Number(x.birimFiyat), garanti: true }))).garanti)}</Hucre>
              <Hucre><span className="flex items-center justify-end gap-3"><Link href={`/servis/garanti/yeni?servis=${s.id}`} className={KISA}>Bedelini iste</Link><NedenPenceresi dugme="İstenmeyecek" baslik="Garanti bedeli istenmeyecek" aciklama="Bedel size kalır ve kayıt bu listeden düşer. Sonradan Sonuçlanan sekmesinden iptal edip talep açabilirsiniz." eylem={talepEdilmeyecek.bind(null, s.id)} bitti="Kayıt listeden düştü." /></span></Hucre>
            </tr>
          ))}
        </Tablo>
      ) : (
        <Tablo basliklar={["Servis no", "Talep tarihi", "Firma", "Talep no", "Araç / cihaz", "İstenen", ...(sekme === "sonuc" ? ["Kabul edilen"] : []), "Durum", ""]} sagaYasli={["İstenen", "Kabul edilen"]} bos={!talepler.length}>
          {talepler.map((t) => {
            const bekledi = gunFarki(t.tarih, simdi);
            return (
              <tr key={t.id} className="hover:bg-zinc-50">
                <Hucre><Link href={`/servis/${t.servis.id}`} className="font-medium hover:underline">{belgeNoGoster(t.servis.belgeNo, t.servis.servisNo)}</Link></Hucre>
                <Hucre>{tarih(t.tarih)}</Hucre>
                <Hucre className="max-w-56 truncate" baslik={t.cari?.unvan}>{t.cari ? <CariBagi id={t.cari.id} unvan={t.cari.unvan} /> : "-"}</Hucre>
                <Hucre>{t.talepNo ?? "-"}</Hucre>
                <Hucre>{cihaz(t.servis)}</Hucre>
                <Hucre className="text-right tabular-nums">{t.durum === "EDILMEYECEK" ? "-" : tl(t.tutar)}</Hucre>
                {sekme === "sonuc" && <Hucre className="text-right tabular-nums">{t.kabulTutar === null ? "-" : tl(t.kabulTutar)}</Hucre>}
                <Hucre>{sekme === "bekleyen" ? <span className={bekledi >= YANIT_GUNU ? "font-medium text-red-700" : "text-zinc-600"}>{bekledi ? `${bekledi} gündür yanıt yok` : "Bugün gönderildi"}</span> : <Etiket renk={GARANTI_TALEP_DURUM[t.durum].renk}>{GARANTI_TALEP_DURUM[t.durum].ad}</Etiket>}</Hucre>
                <Hucre><Link href={`/servis/garanti/${t.id}`} className={KISA}>{sekme === "bekleyen" ? "Yanıtı işle" : "Aç"}</Link></Hucre>
              </tr>
            );
          })}
        </Tablo>
      )}
      <Sayfalar yol="/servis/garanti" p={p} d={d} />
    </>
  );
}
