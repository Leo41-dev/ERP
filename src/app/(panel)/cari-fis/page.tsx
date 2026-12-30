import Link from "next/link";
import { DuzeltBagi } from "@/components/DuzeltBagi";
import { ExcelBagi, ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo, ToplamHucre } from "@/components/ui";
import { tarih, tl } from "@/lib/bicim";
import { FIS_AD, FIS_BAGLARI } from "@/lib/cariFisHesap";
import { db } from "@/lib/db";
import { dilimle, type Suzgecler } from "@/lib/liste";
import { fisListesi } from "@/lib/listeler/cariFis";
import { acikFaturalar } from "@/lib/faturaKapama";
import { cariBakiyeGorur, yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { FisIptalButonu } from "./Formlar";

export const metadata = { title: "Cari fişleri" };
const YOL = "/cari-fis";

export default async function CariFisleri({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("finans.gor");
  const p = await searchParams, islem = yetkiVar(k, "finans.islem"), duzelt = yetkiVar(k, "finans.duzelt"), cariGorur = yetkiVar(k, "cari.gor");
  const { q, tur, kategoriId, where, sira, orderBy } = fisListesi(p);
  const [adet, toplam, kategoriler] = await Promise.all([db.cariFisi.count({ where }), db.cariFisi.aggregate({ where: { AND: [where, { iptalZamani: null }] }, _sum: { tutar: true } }), db.finansKategori.findMany({ where: { cariFisler: { some: {} } }, orderBy: { ad: "asc" }, select: { id: true, ad: true } })]);
  const d = dilimle(adet, p.sayfa);
  const l = await db.cariFisi.findMany({ where, orderBy, skip: d.skip, take: d.take, include: FIS_BAGLARI });
  const borclu = cariBakiyeGorur(k) ? await acikFaturalar([...new Set(l.filter((x) => x.tur === "MASRAF" && !x.iptalZamani).map((x) => x.cariId))]) : null;
  const cari = (c?: { id: number; unvan: string } | null) => (!c ? "-" : cariGorur ? <Link href={`/musteriler/${c.id}`} className="hover:underline">{c.unvan}</Link> : c.unvan);
  return (
    <>
      <SayfaBaslik baslik="Cari fişleri" aciklama="Kasa ve banka oynamadan cari hesaba yazılanlar: dekont, cariler arası virman, sonra ödenecek masraf faturası" sag={islem && <BaglantiButon href="/cari-fis/yeni">Yeni fiş</BaglantiButon>} />
      <SuzgecFormu yol={YOL} p={p} suz={["q", "tur", "kategori"]} koru={["sira"]} tarih="Tarih" className="mb-3">
        <Girdi name="q" defaultValue={q} placeholder="Cari, fiş no, fatura no ya da açıklama" className="!w-auto min-w-64 flex-1" />
        <Secim name="tur" defaultValue={tur ?? ""} className="!w-44" aria-label="Fiş türü"><option value="">Bütün fişler</option>{Object.entries(FIS_AD).map(([a, ad]) => <option key={a} value={a}>{ad}</option>)}</Secim>
        {kategoriler.length > 0 && <Secim name="kategori" defaultValue={String(kategoriId ?? "")} className="!w-44" aria-label="Kategori"><option value="">Bütün kategoriler</option>{kategoriler.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}</Secim>}
      </SuzgecFormu>
      <ListeOzeti d={d} birim="fiş"><ExcelBagi ad="cari-fisleri" k={k} p={p} /></ListeOzeti>
      <Tablo
        basliklar={["Tarih", "Fiş", "Alacak yazılan", "Borç yazılan", "Kategori / açıklama", "Vade", "Tutar", ""]}
        sagaYasli={["Tutar"]}
        sirala={{ yol: YOL, p, secili: sira.secili, sutunlar: { Tarih: "tarih", Vade: "vade", Tutar: "tutar" } }}
        bos={!l.length}
        dip={<><ToplamHucre span={6}>Toplam ({adet.toLocaleString("tr-TR")} fiş)</ToplamHucre><ToplamHucre sag>{tl(toplam._sum.tutar ?? 0)}</ToplamHucre><ToplamHucre /></>}
      >
        {l.map((x) => {
          const borc = x.tur === "BORC" || x.tur === "VIRMAN", alt = [x.kategori && x.aciklama, x.faturaNo && `Fatura ${x.faturaNo}`].filter(Boolean).join(" · ");
          const kalan = !borclu || x.tur !== "MASRAF" || x.iptalZamani ? null : borclu.get(x.cariId)?.faturalar.find((f) => f.anahtar === `m${x.id}`)?.kalan ?? 0;
          return (
            <tr key={x.id} className={`hover:bg-zinc-50 ${x.iptalZamani ? "text-zinc-500" : ""}`}>
              <Hucre>{tarih(x.tarih)}</Hucre>
              <Hucre>{FIS_AD[x.tur]}{x.iptalZamani && <span className="ml-1.5"><Etiket renk="kirmizi">İptal</Etiket></span>}<span className="block text-xs text-zinc-500">{x.belgeNo}</span></Hucre>
              <Hucre className="max-w-56 truncate">{cari(borc ? x.karsiCari : x.cari)}</Hucre>
              <Hucre className="max-w-56 truncate">{borc ? cari(x.cari) : "-"}</Hucre>
              <Hucre className="max-w-64 truncate" baslik={[x.kategori?.ad, x.aciklama, x.iptalNedeni].filter(Boolean).join(" · ")}>{x.kategori?.ad ?? x.aciklama ?? "-"}{(x.iptalNedeni || alt) && <span className="block truncate text-xs text-zinc-500">{x.iptalNedeni ? `İptal: ${x.iptalNedeni}` : alt}</span>}</Hucre>
              <Hucre>{x.vade ? tarih(x.vade) : "-"}</Hucre>
              <Hucre className={`text-right font-medium tabular-nums ${x.iptalZamani ? "line-through" : ""}`}>{tl(x.tutar)}{kalan !== null && <span className={`block text-xs font-normal ${kalan ? "text-amber-700" : "text-zinc-500"}`}>{!kalan ? "Ödendi" : kalan < Number(x.tutar) ? `Kalan ${tl(kalan)}` : "Ödenmedi"}</span>}</Hucre>
              <Hucre>
                <div className="flex items-center gap-3">
                  {islem && !!kalan && <Link href={`/finans/hareket?tur=CIKIS&cari=${x.cariId}&fatura=m${x.id}`} className="text-xs text-blue-700 hover:underline">Öde</Link>}
                  <Link href={`/yazdir/cari-fis?id=${x.id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Yazdır</Link>
                  {!x.iptalZamani && <><DuzeltBagi href={duzelt ? `/cari-fis/${x.id}/duzelt` : null} />{islem && <FisIptalButonu id={x.id} />}</>}
                </div>
              </Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol={YOL} p={p} d={d} />
    </>
  );
}
