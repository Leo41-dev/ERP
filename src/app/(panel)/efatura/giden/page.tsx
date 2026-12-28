import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { DurumDugmesi, DurumTazele } from "@/components/FaturaKes";
import { Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { EBELGE_DURUM_AD, EBELGE_DURUM_RENK, SONUCSUZ, SORUNLU } from "@/lib/efatura/durum";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

export const metadata = { title: "Kesilen e-faturalar" };

const SUZGEC: Record<string, { ad: string; kosul: Prisma.EBelgeWhereInput }> = {
  SORUNLU: { ad: "İlgilenilecekler", kosul: { kilit: { not: null }, durum: { in: SORUNLU } } },
  GECERLI: { ad: "Geçerli faturalar", kosul: { kilit: { not: null } } },
  DUSEN: { ad: "İptal ve gönderilmeyenler", kosul: { kilit: null } },
};

export default async function KesilenFaturalar({ searchParams }: { searchParams: Promise<{ q?: string; durum?: string }> }) {
  const k = await yetkiIste("satis.fatura");
  const p = await searchParams;
  const q = (p.q ?? "").trim();
  const liste = await db.eBelge.findMany({
    where: {
      ...(p.durum && Object.hasOwn(SUZGEC, p.durum) ? SUZGEC[p.durum].kosul : {}),
      ...(q ? { OR: [{ belgeNo: { contains: q.toUpperCase() } }, { aliciUnvan: { contains: q, mode: "insensitive" } }, { aliciUnvan: { contains: q.toLocaleUpperCase("tr-TR") } }, { aliciNo: q }] } : {}),
    },
    orderBy: { id: "desc" },
    take: 200,
    omit: { xml: true },
    include: { satis: { select: { id: true, belgeNo: true, formNo: true } }, alisIade: { select: { id: true, belgeNo: true } } },
  });
  return (
    <>
      <DurumTazele />
      <SayfaBaslik baslik="Kesilen e-faturalar" aciklama="Programdan gönderilen gerçek e-Fatura ve e-Arşiv faturaları. Durumlar ekran açılınca entegratörden tazelenir." />
      <form role="search" className="mb-4 grid gap-2 md:grid-cols-4">
        <Girdi name="q" defaultValue={q} placeholder="Fatura no, alıcı veya VKN/TCKN" className="md:col-span-2" />
        <Secim name="durum" defaultValue={p.durum ?? ""}><option value="">Hepsi</option>{Object.entries(SUZGEC).map(([kod, x]) => <option key={kod} value={kod}>{x.ad}</option>)}</Secim>
        <button className="justify-self-start rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-zinc-50">Listele</button>
      </form>
      <Tablo basliklar={["Tarih", "Fatura no", "Tür", "Alıcı", "Tutar", "Kaynak", "Durum", "Kesen", ""]} bos={!liste.length}>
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
    </>
  );
}
