import { BaglantiButon, Kart, SayfaBaslik } from "@/components/ui";
import { SayiKutusu } from "@/components/Liste";
import { Tus } from "@/components/Tus";
import { tl } from "@/lib/bicim";
import { acikSatislar } from "@/lib/cari";
import { db } from "@/lib/db";
import { PORTFOYDE } from "@/lib/finans";
import { bugunTr } from "@/lib/dogrulama/teklif";
import type { Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { vadeDurumu } from "@/lib/satis/vade";
import { yalnizKendi, yetkiVar } from "@/lib/yetki";
import { ONAY_BEKLEYEN } from "@/lib/odemeOnay";
import { AlinanOdemeler } from "./AlinanOdemeler";
import { KalanSatislar } from "./KalanSatislar";
import { TahsilatSekmeleri } from "./Sekmeler";

export const metadata = { title: "Tahsilat" };

export default async function Tahsilat({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("tahsilat.al");
  const p = await searchParams;
  const kalan = p.bolum === "kalan", tumu = yetkiVar(k, "satis.tumu"), bugun = bugunTr();
  const [acik, evrak, bugunku, onayAdet] = await Promise.all([
    acikSatislar(yalnizKendi(k)),
    // evrakların tamamı yalnız yetkiliye; diğerleri kendi aldıklarını görür
    db.tahsilat.aggregate({ where: { ...PORTFOYDE, ...(yetkiVar(k, "tahsilat.yonet") ? {} : { kaydeden: k.adSoyad }) }, _sum: { tutar: true }, _count: true }),
    db.tahsilat.aggregate({ where: { iptalZamani: null, tarih: { gte: new Date(`${bugun}T00:00:00+03:00`) }, ...(tumu ? {} : { kaydeden: k.adSoyad }) }, _sum: { tutar: true }, _count: true }),
    yetkiVar(k, "tahsilat.onay") ? db.tahsilat.count({ where: ONAY_BEKLEYEN }) : 0,
  ]);
  const gecen = acik.filter((s) => vadeDurumu(s).durum === "Vadesi geçti"), topla = (l: { kalan: number }[]) => tl(l.reduce((t, s) => t + s.kalan, 0));
  return (
    <>
      <SayfaBaslik baslik="Tahsilat" aciklama="Müşterilerden alınan ödemeler ve ödemesi kalan satışlar" sag={
        <span className="flex flex-wrap gap-2">
          {yetkiVar(k, "tahsilat.onay") && <BaglantiButon tur="ikincil" href="/tahsilat/onay">Ödeme onayı{onayAdet > 0 && ` (${onayAdet})`}</BaglantiButon>}
          <BaglantiButon tur="ikincil" href="/cek-senet">Çek ve senet</BaglantiButon>
          <BaglantiButon href="/tahsilat/yeni">Tahsilat al<Tus href="/tahsilat/yeni" /></BaglantiButon>
        </span>
      } />
      {p.makbuz && (
        <Kart className="mb-4 border-green-300 bg-green-50">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-green-800">Tahsilat kaydedildi.</p>
            <BaglantiButon href={`/yazdir/makbuz?id=${p.makbuz}`} target="_blank">Makbuzu yazdır</BaglantiButon>
          </div>
        </Kart>
      )}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SayiKutusu ad={`Bugün alınan (${bugunku._count})`} deger={tl(bugunku._sum.tutar ?? 0)} href={`/tahsilat?bas=${bugun}&bit=${bugun}`} />
        <SayiKutusu ad={`Ödemesi kalan satış (${acik.length})`} deger={topla(acik)} href="/tahsilat?bolum=kalan" />
        <SayiKutusu ad={`Bunun vadesi geçeni (${gecen.length})`} deger={topla(gecen)} renk={gecen.length ? "text-red-600" : ""} href="/tahsilat?bolum=kalan&durum=gecti" />
        <SayiKutusu ad={`Parası beklenen çek / senet (${evrak._count})`} deger={tl(evrak._sum.tutar ?? 0)} href="/cek-senet?durum=bekleyen" />
      </div>
      <TahsilatSekmeleri k={k} secili={kalan ? "kalan" : "alinan"} />
      {kalan ? <KalanSatislar k={k} acik={acik} p={p} /> : <AlinanOdemeler k={k} p={p} />}
    </>
  );
}
