import Link from "next/link";
import { CariBagi } from "@/components/CariBagi";
import { ExcelBagi, ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { bosListe, BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { tarih } from "@/lib/bicim";
import { db } from "@/lib/db";
import { GOREV_ICERIK, gorevKisisi, gorevSuzgeci } from "@/lib/gorev";
import { GOREV_DURUM, GOREV_RENK, gorevDurumu, gorevIzni } from "@/lib/gorevHesap";
import { dilimle, type Suzgecler } from "@/lib/liste";
import { GOREV_SIRA, gorevListesi } from "@/lib/listeler/gorev";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { GorevAc, GorevBitir, GorevIptal } from "./Formlar";

export const metadata = { title: "Görevler" };

export default async function Gorevler({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste(), p = await searchParams;
  const { where, sira, orderBy, durum, bugun, q } = await gorevListesi(k, p);
  const [adet, kisiler] = await Promise.all([
    db.gorev.count({ where }),
    // süzgeçte yalnız görebildiği görevlerin kişileri
    db.kullanici.findMany({ where: { gorevler: { some: gorevSuzgeci(k) } }, orderBy: { adSoyad: "asc" }, select: { id: true, adSoyad: true } }),
  ]);
  const d = dilimle(adet, p.sayfa);
  const l = await db.gorev.findMany({ where, orderBy, skip: d.skip, take: d.take, include: GOREV_ICERIK });
  return (
    <>
      <SayfaBaslik baslik="Görevler" aciklama={yetkiVar(k, "gorev.ver") ? "Verdiğiniz görev kişinin iş takibine düşer; yapınca size haber gelir." : "Size verilen işler ve kendinize yazdıklarınız."} sag={<BaglantiButon href="/gorevler/yeni">Yeni görev</BaglantiButon>} />
      <SuzgecFormu yol="/gorevler" p={p} suz={["q", "durum", "kisi"]} koru={["sira"]} tarih="Son gün">
        <Girdi name="q" defaultValue={q} placeholder="Görev, açıklama, müşteri" className="!w-60" aria-label="Ara" />
        <Secim name="durum" defaultValue={durum} className="!w-40" aria-label="Durum"><option value="HEPSI">Hepsi</option>{Object.entries(GOREV_DURUM).map(([a, ad]) => <option key={a} value={a}>{ad}</option>)}</Secim>
        {kisiler.length > 1 && <Secim name="kisi" defaultValue={p.kisi ?? ""} className="!w-44" aria-label="Kime"><option value="">Herkes</option>{kisiler.map((x) => <option key={x.id} value={x.id}>{x.adSoyad}</option>)}</Secim>}
      </SuzgecFormu>
      <ListeOzeti d={d} birim="görev"><ExcelBagi ad="gorevler" k={k} p={p} /></ListeOzeti>
      <Tablo basliklar={["Görev", "Müşteri", "Kime", "Veren", "Son gün", "Durum", ""]} sirala={{ yol: "/gorevler", p, sutunlar: GOREV_SIRA, secili: sira.secili }} bos={!l.length && bosListe(p, ["q", "durum", "kisi"], "Görev yok.", { ad: "Yeni görev", href: "/gorevler/yeni" })}>
        {l.map((g) => {
          const x = gorevDurumu(g, bugun), izin = gorevIzni(g, gorevKisisi(k)), acik = !g.bitis && !g.iptalZamani;
          return (
            <tr key={g.id} className="hover:bg-zinc-50">
              <Hucre className="max-w-72 truncate 2xl:max-w-lg" baslik={g.aciklama ?? g.konu}><Link href={`/gorevler/${g.id}`} className="font-medium hover:underline">{g.konu}</Link>{(g.iptalNedeni ?? g.sonuc ?? g.aciklama) && <span className="block truncate text-xs text-zinc-500">{g.iptalNedeni ?? g.sonuc ?? g.aciklama}</span>}</Hucre>
              <Hucre className="max-w-44 truncate" baslik={g.cari?.unvan}>{g.cari ? <CariBagi id={g.cari.id} unvan={g.cari.unvan} /> : "-"}</Hucre>
              <Hucre className="max-w-36 truncate">{g.kisi.adSoyad}</Hucre>
              <Hucre className="max-w-36 truncate">{g.verenId === g.kisiId ? <span className="text-zinc-500">kendisi</span> : g.veren.adSoyad}</Hucre>
              <Hucre className={x === "GECIKEN" ? "font-medium text-red-700" : ""}>{g.sonGun ? tarih(g.sonGun) : "-"}</Hucre>
              <Hucre><Etiket renk={GOREV_RENK[x]}>{GOREV_DURUM[x]}</Etiket>{g.bitis && <span className="mt-0.5 block text-xs text-zinc-500">{tarih(g.bitis)}</span>}</Hucre>
              <Hucre><div className="flex justify-end gap-3">{acik ? <><GorevBitir id={g.id} konu={g.konu} />{izin.yonetir && <GorevIptal id={g.id} />}</> : (g.bitis || izin.yonetir) && <GorevAc id={g.id} />}</div></Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/gorevler" p={p} d={d} />
    </>
  );
}
