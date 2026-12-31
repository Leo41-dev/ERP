import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { CariBagi } from "@/components/CariBagi";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { OdemeNotlari } from "@/components/OdemeNotlari";
import { Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { islemZamani, tarihSaat, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { ONAY_BEKLEYEN, ONAY_ICIN, incelenecekNot, odemeninNotlari } from "@/lib/odemeOnay";
import { ONAY_AD, onayIzi } from "@/lib/odemeOnayHesap";
import { yetkiIste } from "@/lib/oturum";
import { buyukHarfler } from "@/lib/stokTanim";
import { yetkiVar } from "@/lib/yetki";
import { DuzeltBagi } from "@/components/DuzeltBagi";
import { NotGorulduButonu, OnayGeriAlButonu, OnaylaButonu, SorButonu, TopluOnay } from "./Islemler";

export const metadata = { title: "Ödeme onayı" };

const DURUMLAR = { BEKLEYEN: "Onay bekleyenler", SORU: "Soru sorulanlar", ONAYLANDI: "Onaylananlar", HEPSI: "Hepsi" } as const;

export default async function OdemeOnayi({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("tahsilat.onay");
  const p = await searchParams;
  const q = (p.q ?? "").trim(), durum = p.durum && p.durum in DURUMLAR ? (p.durum as keyof typeof DURUMLAR) : "BEKLEYEN";
  const where: Prisma.TahsilatWhereInput = {
    tarih: tarihKosulu(p),
    ...(q ? { OR: buyukHarfler(q).flatMap((b) => [{ belgeNo: { contains: b } }, { cari: { unvan: { contains: b } } }, { satis: { belgeNo: { contains: b } } }, { satis: { servis: { belgeNo: { contains: b } } } }, { servis: { belgeNo: { contains: b } } }]) } : {}),
    ...(durum === "BEKLEYEN" ? ONAY_BEKLEYEN : { iptalZamani: null, onay: durum === "HEPSI" ? { not: null } : durum }),
  };
  const [adet, yontemler, notlar] = await Promise.all([
    db.tahsilat.count({ where }),
    db.tahsilat.groupBy({ by: ["tanimId"], where, _sum: { tutar: true } }),
    db.odemeNotu.findMany({ where: incelenecekNot(k), orderBy: { id: "asc" }, take: 100, include: { servis: { select: { id: true, servisNo: true, belgeNo: true, satis: { select: { id: true, durum: true } }, cari: { select: { id: true, unvan: true } } } }, tahsilat: { select: { belgeNo: true, tutar: true, cari: { select: { id: true, unvan: true } }, tanim: { select: { ad: true } } } } } }),
  ]);
  const d = dilimle(adet, p.sayfa);
  const eski = durum === "BEKLEYEN" || durum === "SORU" ? "asc" : "desc"; // bekleyenin en eskisi üstte
  const [liste, tanimlar] = await Promise.all([
    db.tahsilat.findMany({ where, orderBy: [{ tarih: eski }, { id: eski }], skip: d.skip, take: d.take, include: { ...ONAY_ICIN, cari: { select: { id: true, unvan: true } }, tanim: { select: { ad: true } }, hesap: { select: { ad: true } } } }),
    db.odemeTanimi.findMany({ select: { id: true, ad: true } }),
  ]);
  const secilebilir = liste.filter((t) => t.onay === "BEKLIYOR").length, duzelt = yetkiVar(k, "tahsilat.duzelt");
  return (
    <>
      <SayfaBaslik baslik="Ödeme onayı" aciklama="Personelin aldığı ödemeler ve yazdığı notlar. Para, ödeme alındığı anda kasaya işlenir; onay incelediğinizi gösterir, kasayı değiştirmez." />
      <SuzgecFormu yol="/tahsilat/onay" p={p} suz={["q", "durum"]} tarih="Ödeme tarihi">
        <Girdi name="q" defaultValue={q} placeholder="Müşteri, makbuz, satış ya da servis no" className="!w-auto min-w-64 flex-1" />
        <Secim name="durum" defaultValue={durum} className="!w-48" aria-label="Durum">{Object.entries(DURUMLAR).map(([a, ad]) => <option key={a} value={a}>{ad}</option>)}</Secim>
      </SuzgecFormu>
      <ListeOzeti d={d} birim="ödeme" toplamlar={yontemler.map((y) => `${tanimlar.find((t) => t.id === y.tanimId)?.ad} ${tl(y._sum.tutar ?? 0)}`)} />
      {secilebilir > 0 && <TopluOnay adet={secilebilir} />}
      <Tablo basliklar={[" ", "Zaman", "Müşteri", "Kaynak", "Yöntem", "Tutar", "Alan", "Not", "Durum", ""]} sagaYasli={["Tutar"]} bos={!liste.length}>
        {liste.map((t) => {
          const n = odemeninNotlari(t), iz = onayIzi(t, n), servis = t.servis ?? t.satis?.servis;
          return (
            <tr key={t.id} className="align-top">
              <Hucre>{t.onay === "BEKLIYOR" && <input key={iz} type="checkbox" name="odeme" value={`${t.id}:${iz}`} aria-label={`${t.cari.unvan} ödemesini seç`} />}</Hucre>
              <Hucre>{islemZamani(t.tarih)}</Hucre>
              <Hucre className="max-w-36 truncate panelli:max-w-28 genis:max-w-56" baslik={t.cari.unvan}><CariBagi id={t.cari.id} unvan={t.cari.unvan} className="font-medium" /></Hucre>
              <Hucre>
                {servis ? <Link href={`/servis/${servis.id}`} className="hover:underline">Servis {belgeNoGoster(servis.belgeNo, servis.servisNo)}{t.servis && " · kapora"}</Link> : t.satis ? <Link href={`/satislar/${t.satis.id}`} className="hover:underline">Satış {belgeNoGoster(t.satis.belgeNo, t.satis.formNo)}</Link> : "Genel tahsilat"}
                <Link href={`/yazdir/makbuz?id=${t.id}`} target="_blank" className="block text-xs text-zinc-500 hover:underline">makbuz {t.belgeNo ?? t.id}</Link>
              </Hucre>
              <Hucre>{t.tanim.ad}{t.taksit ? ` · ${t.taksit} taksit` : ""}<span className="block text-xs text-zinc-500">{t.hesap?.ad ?? (t.vade ? "portföyde" : "hesaba işlenmedi")}</span></Hucre>
              <Hucre className="text-right font-medium tabular-nums">{tl(t.tutar)}</Hucre>
              <Hucre className="max-w-36 truncate panelli:max-w-24" baslik={t.kaydeden ?? undefined}>{t.kaydeden ?? "-"}</Hucre>
              <Hucre className="min-w-32 max-w-96 2xl:min-w-56 panelli:min-w-40 !whitespace-normal">{t.aciklama && <p className="mb-1 text-xs text-zinc-700">{t.aciklama}</p>}<OdemeNotlari notlar={n} />{!t.aciklama && !n.length && <span className="text-zinc-400">-</span>}</Hucre>
              <Hucre>{t.onay && <Etiket renk={ONAY_AD[t.onay].renk}>{ONAY_AD[t.onay].ad}</Etiket>}{t.onayZamani && <span className="block text-xs text-zinc-500">{t.onayEden}<br />{tarihSaat(t.onayZamani)}</span>}</Hucre>
              <Hucre><span className="flex items-center justify-end gap-3">{t.onay === "ONAYLANDI" ? <OnayGeriAlButonu id={t.id} /> : <><SorButonu id={t.id} iz={iz} /><DuzeltBagi href={duzelt ? `/tahsilat/${t.id}/duzelt` : null} /><OnaylaButonu key={iz} id={t.id} iz={iz} /></>}</span></Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/tahsilat/onay" p={p} d={d} />

      {notlar.length > 0 && (
        <>
          <h2 id="notlar" className="mb-1 mt-6 scroll-mt-24 text-sm font-semibold">İncelenecek ödeme notları ({notlar.length})</h2>
          <p className="mb-2 text-xs text-zinc-500">Ödemesi işlenmemiş ya da daha önce onaylanmış kayıtlara yazılan notlar. Faturası kesilmemiş servislerin notları Fatura kesilecekler listesindedir.</p>
          <Tablo basliklar={["Zaman", "Müşteri", "Kaynak", "Not", "Yazan", ""]}>
            {notlar.map((n) => {
              const cari = (n.servis ?? n.tahsilat)!.cari;
              return (
                <tr key={n.id} className="align-top">
                  <Hucre>{tarihSaat(n.zaman)}</Hucre>
                  <Hucre className="max-w-36 truncate genis:max-w-56" baslik={cari.unvan}><CariBagi id={cari.id} unvan={cari.unvan} className="font-medium" /></Hucre>
                  <Hucre>{n.servis ? <Link href={`/servis/${n.servis.id}`} className="hover:underline">Servis {belgeNoGoster(n.servis.belgeNo, n.servis.servisNo)}</Link> : `Makbuz ${n.tahsilat!.belgeNo ?? n.tahsilatId} · ${n.tahsilat!.tanim.ad} ${tl(n.tahsilat!.tutar)}`}</Hucre>
                  <Hucre className="!whitespace-pre-line">{n.metin}</Hucre>
                  <Hucre>{n.yazan}</Hucre>
                  <Hucre><span className="flex items-center justify-end gap-3">{n.servis?.satis && n.servis.satis.durum !== "IPTAL" && <Link href={`/tahsilat/yeni?satis=${n.servis.satis.id}`} className="text-xs text-blue-700 hover:underline">Ödemeyi işle</Link>}<NotGorulduButonu id={n.id} /></span></Hucre>
                </tr>
              );
            })}
          </Tablo>
        </>
      )}
    </>
  );
}
