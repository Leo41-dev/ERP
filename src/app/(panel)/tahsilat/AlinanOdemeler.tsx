import Link from "next/link";
import type { OdemeOnay, Prisma } from "@prisma/client";
import { DuzeltBagi } from "@/components/DuzeltBagi";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { OdemeNotlari } from "@/components/OdemeNotlari";
import { Etiket, Girdi, Hucre, Secim, Tablo, ToplamHucre } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { islemZamani, tarih, tl } from "@/lib/bicim";
import { evrakBilgisi } from "@/lib/cekSenetHesap";
import { db } from "@/lib/db";
import { duzeltilenler } from "@/lib/finansDuzelt";
import { belgeNoAra, dilimle, listeAdresi, siraOku, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { ONAY_ICIN, odemeninNotlari } from "@/lib/odemeOnay";
import { ONAY_AD } from "@/lib/odemeOnayHesap";
import type { OturumKullanici } from "@/lib/oturum";
import { buyukHarfler } from "@/lib/stokTanim";
import { yetkiVar } from "@/lib/yetki";
import { TahsilatIptalButonu } from "./Islemler";
import { OdemeNotuButonu } from "./onay/Islemler";

const YOL = "/tahsilat";

/** Alınan bütün ödemeler, en yeni üstte; üstte süzülenlerin ödeme yöntemine göre toplamları */
export async function AlinanOdemeler({ k, p }: { k: OturumKullanici; p: Suzgecler }) {
  const q = (p.q ?? "").trim(), yonet = yetkiVar(k, "tahsilat.yonet"), duzelt = yetkiVar(k, "tahsilat.duzelt");
  const formNo = belgeNoAra(q), yontem = Number(p.yontem) || null;
  const yontemsiz: Prisma.TahsilatWhereInput = {
    tarih: tarihKosulu(p),
    ...(p.onay && p.onay in ONAY_AD ? { onay: p.onay as OdemeOnay, iptalZamani: null } : {}),
    ...(q ? { OR: [...(formNo !== null ? [{ satis: { formNo } }] : []), ...buyukHarfler(q).flatMap((b) => [{ belgeNo: { contains: b } }, { evrakNo: { contains: b } }, { cari: { unvan: { contains: b } } }, { satis: { belgeNo: { contains: b } } }])] } : {}),
    ...(yetkiVar(k, "satis.tumu") ? {} : { kaydeden: k.adSoyad }), // en sonda: adresteki süzgeç yetki sınırını aşamaz
  };
  const where: Prisma.TahsilatWhereInput = { ...yontemsiz, ...(yontem ? { tanimId: yontem } : {}) };
  const sira = siraOku(p.sira, ["tarih", "tutar", "cari"] as const, "-tarih");
  const [adet, toplam, gruplar, tanimlar] = await Promise.all([
    db.tahsilat.count({ where }),
    db.tahsilat.aggregate({ where: { ...where, iptalZamani: null }, _sum: { tutar: true } }),
    db.tahsilat.groupBy({ by: ["tanimId"], where: { ...yontemsiz, iptalZamani: null }, _sum: { tutar: true } }),
    db.odemeTanimi.findMany({ orderBy: [{ sira: "asc" }, { id: "asc" }], select: { id: true, ad: true } }),
  ]);
  const d = dilimle(adet, p.sayfa);
  const l = await db.tahsilat.findMany({
    where, skip: d.skip, take: d.take,
    orderBy: [sira.kod === "tarih" ? { tarih: sira.yon } : sira.kod === "tutar" ? { tutar: sira.yon } : { cari: { unvan: sira.yon } }, { id: "desc" }],
    include: { ...ONAY_ICIN, tanim: { select: { ad: true } }, hesap: { select: { ad: true } }, cari: { select: { id: true, unvan: true } } },
  });
  const duzeltilmis = await duzeltilenler("Tahsilat", l.map((t) => t.id));
  const yontemler = tanimlar.flatMap((t) => { const g = gruplar.find((x) => x.tanimId === t.id); return g || t.id === yontem ? [{ ...t, tutar: Number(g?._sum.tutar ?? 0) }] : []; });
  return (
    <>
      <SuzgecFormu yol={YOL} p={p} suz={["q", "onay", "yontem"]} koru={["sira"]} tarih="Tarih" className="mb-3">
        <Girdi name="q" defaultValue={q} placeholder="Müşteri, makbuz, çek ya da satış no" className="!w-auto min-w-64 flex-1" />
        <Secim name="yontem" defaultValue={yontem ?? ""} className="!w-44" aria-label="Ödeme yöntemi"><option value="">Bütün yöntemler</option>{tanimlar.map((t) => <option key={t.id} value={t.id}>{t.ad}</option>)}</Secim>
        <Secim name="onay" defaultValue={p.onay ?? ""} className="!w-44" aria-label="Muhasebe onayı"><option value="">Onay: hepsi</option>{Object.entries(ONAY_AD).map(([a, x]) => <option key={a} value={a}>{x.ad}</option>)}</Secim>
      </SuzgecFormu>
      {yontemler.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2 text-xs">
          {yontemler.map((y) => <Link key={y.id} href={listeAdresi(YOL, p, { yontem: y.id === yontem ? "" : String(y.id), sayfa: "" })} aria-current={y.id === yontem ? "true" : undefined} title={y.id === yontem ? "Süzgeci kaldır" : "Yalnız bunları göster"} className={`rounded-md border px-2.5 py-1.5 ${y.id === yontem ? "border-marka bg-marka text-white" : "border-zinc-200 bg-white hover:border-zinc-400"}`}>{y.ad} <b className="tabular-nums">{tl(y.tutar)}</b></Link>)}
        </div>
      )}
      <ListeOzeti d={d} birim="ödeme" />
      <Tablo
        basliklar={["Tarih", "Makbuz", "Müşteri", "Yöntem", "Satış / servis", "Kaydeden", "Muhasebe", "Tutar", ""]}
        sagaYasli={["Tutar"]}
        sirala={{ yol: YOL, p, secili: sira.secili, sutunlar: { Tarih: "tarih", Müşteri: "cari", Tutar: "tutar" } }}
        bos={!l.length}
        dip={<><ToplamHucre span={7}>Toplam (iptaller hariç)</ToplamHucre><ToplamHucre sag>{tl(toplam._sum.tutar ?? 0)}</ToplamHucre><ToplamHucre /></>}
      >
        {l.map((t) => {
          const evrak = [t.vade && `vade ${tarih(t.vade)}`, evrakBilgisi(t)].filter(Boolean).join(" · "), yer = t.hesap?.ad ?? evrak;
          return (
            <tr key={t.id} className={`hover:bg-zinc-50 ${t.iptalZamani ? "text-zinc-400" : ""}`}>
              <Hucre>{islemZamani(t.tarih)}</Hucre>
              <Hucre>{t.belgeNo ?? "-"}</Hucre>
              <Hucre className="max-w-56 truncate" baslik={t.cari.unvan}><Link href={`/musteriler/${t.cari.id}`} className="font-medium hover:underline">{t.cari.unvan}</Link></Hucre>
              <Hucre className="max-w-44 truncate" baslik={[yer, t.aciklama].filter(Boolean).join(" · ")}>{t.tanim.ad}{t.taksit ? ` · ${t.taksit} taksit` : ""}{yer && <span className="block truncate text-xs text-zinc-500">{yer}</span>}</Hucre>
              <Hucre>{t.satis ? <Link href={`/satislar/${t.satis.id}`} className="hover:underline">{belgeNoGoster(t.satis.belgeNo, t.satis.formNo)}</Link> : t.servis ? <Link href={`/servis/${t.servis.id}`} className="hover:underline">{belgeNoGoster(t.servis.belgeNo, t.servis.servisNo)} kapora</Link> : "-"}</Hucre>
              <Hucre className="max-w-32 truncate" baslik={t.kaydeden ?? undefined}>{t.kaydeden ?? "-"}</Hucre>
              <Hucre className="max-w-56 !whitespace-normal">{t.onay && !t.iptalZamani ? <Etiket renk={ONAY_AD[t.onay].renk}>{ONAY_AD[t.onay].ad}</Etiket> : t.iptalZamani ? "" : "-"}{!t.iptalZamani && <OdemeNotlari notlar={odemeninNotlari(t)} />}</Hucre>
              <Hucre className={`text-right font-medium tabular-nums ${t.iptalZamani ? "line-through" : ""}`}>{tl(t.tutar)}</Hucre>
              <Hucre className={t.iptalZamani ? "max-w-56 truncate" : ""} baslik={t.iptalNedeni ?? undefined}>
                {t.iptalZamani ? <span className="text-xs">{t.evrakSonuc === "KARSILIKSIZ" ? "Karşılıksız" : t.evrakSonuc === "IADE" ? "Müşteriye iade" : "İptal"}: {t.iptalNedeni}</span> : (
                  <span className="flex gap-3">
                    <OdemeNotuButonu hedef={{ tahsilatId: t.id }} yazi={t.onay === "SORU" ? "Yanıtla" : "Not yaz"} />
                    <Link href={`/yazdir/makbuz?id=${t.id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Makbuz</Link>
                    <DuzeltBagi duzeltildi={duzeltilmis.has(t.id)} href={duzelt ? `/tahsilat/${t.id}/duzelt` : null} />
                    {t.ciroTarihi ? <span className="text-xs text-zinc-500">Ciro edildi</span> : yonet && <TahsilatIptalButonu id={t.id} />}
                  </span>
                )}
              </Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol={YOL} p={p} d={d} />
    </>
  );
}
