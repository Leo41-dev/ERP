import Link from "next/link";
import { bosListe, BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { CariBagi } from "@/components/CariBagi";
import { ExcelBagi, ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { ARAC_DURUM_AD, KONDISYON_AD, tarih, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, type Suzgecler } from "@/lib/liste";
import { aracIcerik, aracListesi, aracMaliyeti, aracSahibi, beklemeGunu } from "@/lib/listeler/arac";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { aracModelleri } from "@/lib/stokTanim";
import { yetkiVar } from "@/lib/yetki";

const DURUM_RENK = { STOKTA: "yesil", REZERVE: "sari", SATILDI: "gri", IADE: "kirmizi" } as const;

export default async function Araclar({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("arac.gor");
  const p = await searchParams;
  const maliyet = maliyetGorur(k);
  const { where, sira, orderBy } = aracListesi(p);
  // satılan ve iade edilen araç eldeki malın değerine girmez
  const eldeki = { AND: [where, { durum: { in: ["STOKTA" as const, "REZERVE" as const] } }] };
  const [adet, toplamlar, toplamMaliyet] = await Promise.all([
    db.arac.count({ where }),
    db.arac.aggregate({ where: eldeki, _sum: { satisFiyati: true } }),
    maliyet ? db.aracMaliyet.aggregate({ where: { arac: eldeki }, _sum: { tutar: true } }) : null,
  ]);
  const d = dilimle(adet, p.sayfa);
  const [araclar, konumlar, modeller, stokta] = await Promise.all([
    db.arac.findMany({ where, orderBy, skip: d.skip, take: d.take, include: aracIcerik(maliyet) }),
    db.konum.findMany({ orderBy: { ad: "asc" } }),
    aracModelleri(db),
    db.arac.groupBy({ by: ["modelId"], _count: { _all: true }, where: { durum: "STOKTA" } }),
  ]);
  const kullanilan = new Set((await db.arac.findMany({ distinct: ["modelId"], select: { modelId: true } })).map((x) => x.modelId));
  const stokAdedi = new Map(stokta.map((x) => [x.modelId, x._count._all]));
  const satar = yetkiVar(k, "satis.arac"), duzenler = yetkiVar(k, "arac.yonet");
  return (
    <>
      <SayfaBaslik baslik="Araçlar" sag={
          yetkiVar(k, "arac.yonet") && (
            <div className="flex gap-2">
              <BaglantiButon href="/araclar/yukle" tur="ikincil">Excel&apos;den yükle</BaglantiButon>
              <BaglantiButon href="/araclar/fatura" tur="ikincil">Fatura ile giriş</BaglantiButon>
              <BaglantiButon href="/araclar/yeni">Araç girişi</BaglantiButon>
            </div>
          )
        }
      />
      <SuzgecFormu yol="/araclar" p={p} suz={["q", "durum", "konum", "model"]} koru={["sira"]} tarih="Geliş tarihi">
        <Girdi name="q" defaultValue={p.q} placeholder="Şase, motor no, plaka, model, renk" className="!w-auto min-w-64 flex-1" />
        <Secim name="model" defaultValue={p.model ?? ""} className="!w-40" aria-label="Model">
          <option value="">Tüm modeller</option>
          {modeller.filter((x) => kullanilan.has(x.id)).map((x) => <option key={x.id} value={x.id}>{x.ad} ({stokAdedi.has(x.id) ? `${stokAdedi.get(x.id)} stokta` : "stokta yok"})</option>)}
        </Secim>
        <Secim name="durum" defaultValue={p.durum === "TUMU" ? "" : p.durum ?? ""} className="!w-36" aria-label="Durum">
          <option value="">Tüm durumlar</option>
          {Object.entries(ARAC_DURUM_AD).map(([kod, ad]) => <option key={kod} value={kod}>{ad}</option>)}
          <option value="TESCIL">Tescil işlenecek</option>
          <option value="FIYATSIZ">Satış fiyatı girilmemiş</option>
        </Secim>
        <Secim name="konum" defaultValue={p.konum ?? ""} className="!w-36" aria-label="Konum">
          <option value="">Tüm konumlar</option>
          {konumlar.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
        </Secim>
      </SuzgecFormu>
      <ListeOzeti d={d} birim="araç" toplamlar={[toplamlar._sum.satisFiyati && `Eldekilerin satış fiyatı ${tl(toplamlar._sum.satisFiyati)}`, toplamMaliyet?._sum.tutar && `eldekilerin maliyeti ${tl(toplamMaliyet._sum.tutar)}`]}>
        <div className="flex gap-4">
          <ExcelBagi ad="araclar" k={k} p={p} />
          <form id="etiket" action="/yazdir/etiket" target="_blank"><button className="hover:text-zinc-900 hover:underline">Seçilenlerin QR etiketini yazdır</button></form>
        </div>
      </ListeOzeti>
      <Tablo
        basliklar={["", "Şase", "Marka / model", "Yıl", "Renk", "Kondisyon", "Konum", "Durum", "Geliş", "Bekleme", "Satış fiyatı", ...(maliyet ? ["Maliyet"] : []), ...(satar ? ["İşlem"] : [])]}
        sagaYasli={["Satış fiyatı", "Maliyet"]}
        sirala={{ yol: "/araclar", p, secili: sira.secili, sutunlar: { "Şase": "sase", "Marka / model": "model", "Yıl": "yil", "Geliş": "gelis", "Satış fiyatı": "fiyat" } }}
        bos={!araclar.length && bosListe(p, ["q", "durum", "konum", "model"], "Henüz araç yok. Eldekileri ve yeni gelenleri buradan ekleyin.", yetkiVar(k, "arac.yonet") && { ad: "Araç girişi", href: "/araclar/yeni" }, yetkiVar(k, "arac.yonet") && { ad: "Excel'den yükle", href: "/araclar/yukle" })}
      >
        {araclar.map((a) => {
          const sahibi = aracSahibi(k, a), bekleme = beklemeGunu(a), ad = a.model ? `${a.model.marka.ad} ${a.model.altModel || a.model.model}` : "-";
          return (
            <tr key={a.id} className="hover:bg-zinc-50">
              <Hucre><input type="checkbox" name="id" value={a.id} form="etiket" aria-label={`${a.sase} etiketi`} /></Hucre>
              <Hucre><Link href={`/araclar/${a.id}`} className="font-mono font-medium hover:underline">{a.sase}</Link></Hucre>
              <Hucre className="max-w-48 truncate" baslik={ad}>{ad}</Hucre>
              <Hucre>{a.yil ?? "-"}</Hucre>
              <Hucre className="max-w-24 truncate" baslik={a.renk ?? undefined}>{a.renk ?? "-"}</Hucre>
              <Hucre>{KONDISYON_AD[a.kondisyon]}</Hucre>
              <Hucre className="max-w-28 truncate" baslik={a.konum?.ad}>{a.konum?.ad ?? "-"}</Hucre>
              <Hucre className="max-w-40 truncate" baslik={sahibi?.unvan}><Etiket renk={DURUM_RENK[a.durum]}>{ARAC_DURUM_AD[a.durum]}</Etiket>{sahibi && <span className="block truncate text-xs text-zinc-500"><CariBagi id={sahibi.id} unvan={sahibi.unvan} /></span>}</Hucre>
              <Hucre>{tarih(a.gelisTarihi)}</Hucre>
              <Hucre>{bekleme === null ? "-" : `${bekleme} gün`}</Hucre>
              <Hucre className="text-right tabular-nums">{a.satisFiyati ? tl(a.satisFiyati) : a.durum === "STOKTA" && duzenler ? <Link href={`/araclar/${a.id}/duzenle`} className="text-xs text-blue-700 hover:underline">Fiyat gir</Link> : "-"}</Hucre>
              {maliyet && <Hucre className="text-right tabular-nums">{tl(aracMaliyeti(a))}</Hucre>}
              {satar && <Hucre>{a.durum === "STOKTA" && <Link href={`/satislar/yeni?arac=${a.id}`} className="text-xs text-blue-700 hover:underline">Satış yap</Link>}</Hucre>}
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/araclar" p={p} d={d} />
    </>
  );
}
