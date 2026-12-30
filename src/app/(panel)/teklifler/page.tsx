import Link from "next/link";
import { bosListe, BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { CariBagi } from "@/components/CariBagi";
import { ExcelBagi, ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { tarih, teklifDurum, telefonGoster, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { TEKLIF_ICERIK, teklifListesi } from "@/lib/listeler/teklif";
import { yalnizKendi, yetkiVar } from "@/lib/yetki";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

export default async function Teklifler({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("teklif");
  const p = await searchParams;
  const { where, sira, orderBy } = teklifListesi(k, p);
  const tumu = yetkiVar(k, "satis.tumu");
  const suzulen = await db.teklif.aggregate({ where, _count: true, _sum: { genelToplam: true } });
  const sayfa = dilimle(suzulen._count, p.sayfa);
  const [teklifler, ozet, saticilar] = await Promise.all([
    db.teklif.findMany({ where, orderBy, skip: sayfa.skip, take: sayfa.take, include: TEKLIF_ICERIK }),
    db.teklif.groupBy({ by: ["durum"], where: { ...yalnizKendi(k), tarih: { gte: new Date(Date.now() - 90 * 86_400_000) } }, _count: true }),
    tumu ? db.kullanici.findMany({ where: { teklifler: { some: {} } }, select: { id: true, adSoyad: true }, orderBy: { adSoyad: "asc" } }) : [],
  ]);
  const sayi = (d: string) => ozet.find((o) => o.durum === d)?._count ?? 0;
  const sonuclanan = sayi("KABUL") + sayi("RET");
  const satar = yetkiVar(k, "satis.arac", "satis.hizli");
  return (
    <>
      <SayfaBaslik
        baslik={tumu ? "Teklifler" : "Tekliflerim"}
        aciklama={`Son 90 gün: ${sayi("ACIK") + sonuclanan} teklif, ${sayi("KABUL")} satışa döndü${sonuclanan ? ` (sonuçlananların %${Math.round((sayi("KABUL") / sonuclanan) * 100)}'i)` : ""}`}
        sag={<BaglantiButon href="/teklifler/yeni">Yeni teklif</BaglantiButon>}
      />
      <SuzgecFormu yol="/teklifler" p={p} suz={["q", "durum", "satici"]} koru={["sira"]} tarih="Teklif tarihi">
        <Girdi name="q" defaultValue={p.q} placeholder="Teklif no, müşteri, telefon ya da model" className="!w-auto min-w-64 flex-1" />
        <Secim name="durum" defaultValue={p.durum ?? ""} className="!w-44" aria-label="Durum">
          <option value="">Tüm teklifler</option>
          <option value="ACIK">Açık</option>
          <option value="DOLDU">Süresi dolmuş</option>
          <option value="KABUL">Satışa dönmüş</option>
          <option value="RET">Reddedilmiş</option>
        </Secim>
        {saticilar.length > 1 && <Secim name="satici" defaultValue={p.satici ?? ""} className="!w-44" aria-label="Satıcı">
          <option value="">Tüm satıcılar</option>
          {saticilar.map((x) => <option key={x.id} value={x.id}>{x.adSoyad}</option>)}
        </Secim>}
      </SuzgecFormu>
      <ListeOzeti d={sayfa} birim="teklif" toplamlar={[suzulen._sum.genelToplam && `Toplam ${tl(suzulen._sum.genelToplam)}`]}><ExcelBagi ad="teklifler" k={k} p={p} /></ListeOzeti>
      <Tablo basliklar={["No", "Tarih", "Müşteri", "Kalemler", "Tutar", "Geçerlilik", "Durum", "Satıcı", "İşlem"]} sagaYasli={["Tutar"]}
        sirala={{ yol: "/teklifler", p, secili: sira.secili, sutunlar: { No: "no", Tarih: "tarih", "Müşteri": "musteri", Tutar: "tutar", "Geçerlilik": "gecerlilik", "Satıcı": "satici" } }} bos={!teklifler.length && bosListe(p, ["q", "durum", "satici"], "Henüz teklif yok.", { ad: "Yeni teklif", href: "/teklifler/yeni" })}>
        {teklifler.map((t) => {
          const d = teklifDurum(t);
          return (
            <tr key={t.id} className="hover:bg-zinc-50">
              <Hucre><Link href={`/teklifler/${t.id}`} className="font-medium hover:underline">{belgeNoGoster(t.belgeNo, t.teklifNo)}</Link></Hucre>
              <Hucre>{tarih(t.tarih)}</Hucre>
              <Hucre><CariBagi id={t.cariId} unvan={t.musteriAd} />{t.telefon && <span className="block text-xs text-zinc-500">{telefonGoster(t.telefon)}</span>}</Hucre>
              <Hucre className="max-w-72 truncate">{t.kalemler.map((x) => x.aciklama).join(", ")}</Hucre>
              <Hucre className="text-right tabular-nums">{tl(t.genelToplam)}</Hucre>
              <Hucre>{tarih(t.gecerlilik)}</Hucre>
              <Hucre>
                <Etiket renk={d.renk}>{d.ad}</Etiket>
                {t.satis && <Link href={`/satislar/${t.satis.id}`} className="ml-1 text-xs text-zinc-600 hover:underline">#{belgeNoGoster(t.satis.belgeNo, t.satis.formNo)}</Link>}
              </Hucre>
              <Hucre>{t.satici?.adSoyad ?? "-"}</Hucre>
              <Hucre>
                <span className="flex flex-col text-xs text-blue-700">
                  {t.durum === "ACIK" && satar && <Link href={`/satislar/yeni?teklif=${t.id}`} className="hover:underline">Satışa dönüştür</Link>}
                  <Link href={`/yazdir/teklif/${t.id}`} target="_blank" className="hover:underline">Yazdır</Link>
                </span>
              </Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/teklifler" p={p} d={sayfa} />
    </>
  );
}
