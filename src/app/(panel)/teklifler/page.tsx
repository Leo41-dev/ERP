import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { CariBagi } from "@/components/CariBagi";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { tarih, teklifDurum, telefonGoster, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { belgeNoAra, dilimle, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { buyukHarfler } from "@/lib/stokTanim";
import { yalnizKendi, yetkiVar } from "@/lib/yetki";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

export default async function Teklifler({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("teklif");
  const p = await searchParams;
  const q = (p.q ?? "").trim();
  const bugun = new Date(`${bugunTr()}T00:00:00Z`);
  const durumFiltre: Prisma.TeklifWhereInput =
    p.durum === "ACIK" ? { durum: "ACIK", gecerlilik: { gte: bugun } }
    : p.durum === "DOLDU" ? { durum: "ACIK", gecerlilik: { lt: bugun } }
    : p.durum === "KABUL" || p.durum === "RET" ? { durum: p.durum }
    : {};
  const teklifNo = belgeNoAra(q);
  const where: Prisma.TeklifWhereInput = {
    ...yalnizKendi(k),
    tarih: tarihKosulu(p),
    ...durumFiltre,
    ...(q
      ? {
          OR: [
            ...(teklifNo !== null ? [{ teklifNo }] : []),
            ...buyukHarfler(q).flatMap((b) => [{ belgeNo: { contains: b } }, { musteriAd: { contains: b } }, { kalemler: { some: { aciklama: { contains: b } } } }]),
            { telefon: { contains: q.replace(/\D/g, "").replace(/^0/, "") || q } },
          ],
        }
      : {}),
  };
  const suzulen = await db.teklif.aggregate({ where, _count: true, _sum: { genelToplam: true } });
  const sayfa = dilimle(suzulen._count, p.sayfa);
  const [teklifler, ozet] = await Promise.all([
    db.teklif.findMany({ where, orderBy: { teklifNo: "desc" }, skip: sayfa.skip, take: sayfa.take, include: { satici: true, kalemler: { orderBy: { sira: "asc" }, select: { aciklama: true } }, satis: { select: { id: true, formNo: true, belgeNo: true } } } }),
    db.teklif.groupBy({ by: ["durum"], where: { ...yalnizKendi(k), tarih: { gte: new Date(Date.now() - 90 * 86_400_000) } }, _count: true }),
  ]);
  const sayi = (d: string) => ozet.find((o) => o.durum === d)?._count ?? 0;
  const sonuclanan = sayi("KABUL") + sayi("RET");
  return (
    <>
      <SayfaBaslik
        baslik={yetkiVar(k, "satis.tumu") ? "Teklifler" : "Tekliflerim"}
        aciklama={`Son 90 gün: ${sayi("ACIK") + sonuclanan} teklif, ${sayi("KABUL")} satışa döndü${sonuclanan ? ` (sonuçlananların %${Math.round((sayi("KABUL") / sonuclanan) * 100)}'i)` : ""}`}
        sag={<BaglantiButon href="/teklifler/yeni">Yeni teklif</BaglantiButon>}
      />
      <SuzgecFormu yol="/teklifler" p={p} suz={["q", "durum"]} tarih="Teklif tarihi">
        <Girdi name="q" defaultValue={q} placeholder="Teklif no, müşteri, telefon ya da model" className="!w-auto min-w-64 flex-1" />
        <Secim name="durum" defaultValue={p.durum ?? ""} className="!w-44" aria-label="Durum">
          <option value="">Tüm teklifler</option>
          <option value="ACIK">Açık</option>
          <option value="DOLDU">Süresi dolmuş</option>
          <option value="KABUL">Satışa dönmüş</option>
          <option value="RET">Reddedilmiş</option>
        </Secim>
      </SuzgecFormu>
      <ListeOzeti d={sayfa} birim="teklif" toplamlar={[suzulen._sum.genelToplam && `Toplam ${tl(suzulen._sum.genelToplam)}`]} />
      <Tablo basliklar={["No", "Tarih", "Müşteri", "Kalemler", "Tutar", "Geçerlilik", "Durum", "Satıcı"]} bos={!teklifler.length}>
        {teklifler.map((t) => {
          const d = teklifDurum(t);
          return (
            <tr key={t.id} className="hover:bg-zinc-50">
              <Hucre><Link href={`/teklifler/${t.id}`} className="font-medium hover:underline">{belgeNoGoster(t.belgeNo, t.teklifNo)}</Link></Hucre>
              <Hucre>{tarih(t.tarih)}</Hucre>
              <Hucre><CariBagi id={t.cariId} unvan={t.musteriAd} />{t.telefon && <span className="block text-xs text-zinc-500">{telefonGoster(t.telefon)}</span>}</Hucre>
              <Hucre className="max-w-72 truncate">{t.kalemler.map((x) => x.aciklama).join(", ")}</Hucre>
              <Hucre>{tl(t.genelToplam)}</Hucre>
              <Hucre>{tarih(t.gecerlilik)}</Hucre>
              <Hucre>
                <Etiket renk={d.renk}>{d.ad}</Etiket>
                {t.satis && <Link href={`/satislar/${t.satis.id}`} className="ml-1 text-xs text-zinc-600 hover:underline">#{belgeNoGoster(t.satis.belgeNo, t.satis.formNo)}</Link>}
              </Hucre>
              <Hucre>{t.satici?.adSoyad ?? "-"}</Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/teklifler" p={p} d={sayfa} />
    </>
  );
}
