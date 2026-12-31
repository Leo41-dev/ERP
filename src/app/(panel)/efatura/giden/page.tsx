import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { DurumDugmesi, DurumTazele } from "@/components/FaturaKes";
import { Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { EBELGE_DURUM_AD, EBELGE_DURUM_RENK, SONUCSUZ, SORUNLU } from "@/lib/efatura/durum";
import { dilimle, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

export const metadata = { title: "Kesilen e-faturalar" };

const SUZGEC: Record<string, { ad: string; kosul: Prisma.EBelgeWhereInput }> = {
  SORUNLU: { ad: "İlgilenilecekler", kosul: { kilit: { not: null }, durum: { in: SORUNLU } } },
  GECERLI: { ad: "Geçerli faturalar", kosul: { kilit: { not: null } } },
  DUSEN: { ad: "İptal ve gönderilmeyenler", kosul: { kilit: null } },
};

export default async function KesilenFaturalar({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("satis.fatura");
  const p = await searchParams;
  const q = (p.q ?? "").trim();
  const where: Prisma.EBelgeWhereInput = {
    gonderim: tarihKosulu(p),
    ...(p.durum && Object.hasOwn(SUZGEC, p.durum) ? SUZGEC[p.durum].kosul : {}),
    ...(q ? { OR: [{ belgeNo: { contains: q.toUpperCase() } }, { aliciUnvan: { contains: q, mode: "insensitive" } }, { aliciUnvan: { contains: q.toLocaleUpperCase("tr-TR") } }, { aliciNo: q }] } : {}),
  };
  const d = dilimle(await db.eBelge.count({ where }), p.sayfa);
  const liste = await db.eBelge.findMany({
    where,
    orderBy: { id: "desc" },
    skip: d.skip,
    take: d.take,
    omit: { xml: true },
    include: { satis: { select: { id: true, belgeNo: true, formNo: true } }, alisIade: { select: { id: true, belgeNo: true } } },
  });
  return (
    <>
      <DurumTazele />
      <SayfaBaslik baslik="Kesilen e-faturalar" aciklama="Programdan gönderilen gerçek e-Fatura ve e-Arşiv faturaları. Durumlar ekran açılınca entegratörden tazelenir." />
      <SuzgecFormu yol="/efatura/giden" p={p} suz={["q", "durum"]} tarih="Gönderim">
        <Girdi name="q" defaultValue={q} placeholder="Fatura no, alıcı veya VKN/TCKN" className="!w-auto min-w-64 flex-1" />
        <Secim name="durum" defaultValue={p.durum ?? ""} className="!w-56" aria-label="Durum"><option value="">Hepsi</option>{Object.entries(SUZGEC).map(([kod, x]) => <option key={kod} value={kod}>{x.ad}</option>)}</Secim>
      </SuzgecFormu>
      <ListeOzeti d={d} birim="fatura" />
      <Tablo basliklar={["Tarih", "Fatura no", "Tür", "Alıcı", "Tutar", "Kaynak", "Durum", "Kesen", ""]} sagaYasli={["Tutar"]} bos={!liste.length}>
        {liste.map((b) => (
          <tr key={b.id} className={b.kilit ? "hover:bg-zinc-50" : "text-zinc-400"}>
            <Hucre>{tarihSaat(b.gonderim)}</Hucre>
            <Hucre className="font-mono text-xs">{b.belgeNo ?? "-"}</Hucre>
            <Hucre>{b.eArsiv ? "e-Arşiv" : "e-Fatura"}{b.tip === "IADE" ? ", iade" : ""}</Hucre>
            <Hucre>{b.aliciUnvan}<span className="block text-xs text-zinc-500">{b.aliciNo}</span></Hucre>
            <Hucre className="text-right tabular-nums">{Number(b.tutar).toLocaleString("tr-TR", { style: "currency", currency: b.paraBirimi })}</Hucre>
            <Hucre>{b.satis ? <Link href={`/satislar/${b.satis.id}`} className="hover:underline">Satış {belgeNoGoster(b.satis.belgeNo, b.satis.formNo)}</Link> : b.alisIade && (yetkiVar(k, "alis.iade") ? <Link href={`/stok/alis-iade/${b.alisIade.id}`} className="hover:underline">Alış iadesi {b.alisIade.belgeNo}</Link> : `Alış iadesi ${b.alisIade.belgeNo}`)}</Hucre>
            <Hucre className="max-w-72"><Etiket renk={EBELGE_DURUM_RENK[b.durum]}>{EBELGE_DURUM_AD[b.durum]}</Etiket>{(b.iptalNedeni ?? b.aciklama) && <span className="mt-1 block whitespace-pre-line text-xs text-zinc-500">{b.iptalNedeni ?? b.aciklama}</span>}</Hucre>
            <Hucre>{b.gonderen}</Hucre>
            <Hucre><span className="flex flex-wrap items-center gap-3">{b.belgeNo && <a href={`/efatura/giden/${b.id}/pdf`} target="_blank" className="text-sm text-zinc-600 hover:underline">PDF</a>}{b.kilit && SONUCSUZ.includes(b.durum) && <DurumDugmesi id={b.id} sonucsuz />}</span></Hucre>
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol="/efatura/giden" p={p} d={d} />
    </>
  );
}
