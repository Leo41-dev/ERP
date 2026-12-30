import Link from "next/link";
import type { OdemeOnay, Prisma } from "@prisma/client";
import { DuzeltBagi } from "@/components/DuzeltBagi";
import { BaglantiButon, Etiket, Girdi, Hucre, Kart, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { Tus } from "@/components/Tus";
import { islemZamani, tarih, telefonGoster, tl } from "@/lib/bicim";
import { acikSatislar, borcluCariler } from "@/lib/cari";
import { db } from "@/lib/db";
import { duzeltilenler } from "@/lib/finansDuzelt";
import { PORTFOYDE } from "@/lib/finans";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { belgeNoAra, dilimle, kes, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { cariBakiyeGorur, yetkiIste } from "@/lib/oturum";
import { buyukHarfler } from "@/lib/stokTanim";
import { yalnizKendi, yetkiVar } from "@/lib/yetki";
import { OdemeNotlari } from "@/components/OdemeNotlari";
import { ONAY_BEKLEYEN, ONAY_ICIN, odemeninNotlari } from "@/lib/odemeOnay";
import { ONAY_AD } from "@/lib/odemeOnayHesap";
import { SenetTahsilButonu, TahsilatIptalButonu } from "./Islemler";
import { OdemeNotuButonu } from "./onay/Islemler";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

export default async function Tahsilat({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("tahsilat.al");
  const p = await searchParams;
  const makbuz = p.makbuz;
  const q = (p.q ?? "").trim();
  const yonet = yetkiVar(k, "tahsilat.yonet");
  const bakiye = cariBakiyeGorur(k);
  const kendi = yalnizKendi(k);
  const bugun = new Date(bugunTr());
  const formNo = belgeNoAra(q);
  const sonKosul: Prisma.TahsilatWhereInput = {
    tarih: tarihKosulu(p),
    ...(p.onay && p.onay in ONAY_AD ? { onay: p.onay as OdemeOnay, iptalZamani: null } : {}),
    ...(q ? { OR: [...(formNo !== null ? [{ satis: { formNo } }] : []), ...buyukHarfler(q).flatMap((b) => [{ belgeNo: { contains: b } }, { cari: { unvan: { contains: b } } }, { satis: { belgeNo: { contains: b } } }])] } : {}),
    ...(yetkiVar(k, "satis.tumu") ? {} : { kaydeden: k.adSoyad }), // en sonda: adresteki süzgeç yetki sınırını aşamaz
  };
  const [sonAdet, alinan] = await Promise.all([db.tahsilat.count({ where: sonKosul }), db.tahsilat.aggregate({ where: { ...sonKosul, iptalZamani: null }, _sum: { tutar: true } })]);
  const onayAdet = yetkiVar(k, "tahsilat.onay") ? await db.tahsilat.count({ where: ONAY_BEKLEYEN }) : 0;
  const sonDilim = dilimle(sonAdet, p.sayfa);
  const [portfoy, acik, borclu, son] = await Promise.all([
    db.tahsilat.findMany({
      // portföyün tamamı yalnız yetkiliye; diğerleri kendi aldıkları senet ve çekleri görür
      where: { ...PORTFOYDE, ...(yonet ? {} : { kaydeden: k.adSoyad }) },
      orderBy: [{ vade: "asc" }, { id: "asc" }],
      include: { tanim: { select: { ad: true } }, cari: { select: { id: true, unvan: true, telefon: true } }, satis: { select: { id: true, formNo: true, belgeNo: true } } },
    }),
    acikSatislar(kendi),
    bakiye ? borcluCariler() : Promise.resolve([]),
    db.tahsilat.findMany({
      where: sonKosul,
      orderBy: [{ tarih: "desc" }, { id: "desc" }],
      skip: sonDilim.skip,
      take: sonDilim.take,
      include: { ...ONAY_ICIN, tanim: { select: { ad: true } }, cari: { select: { id: true, unvan: true } } },
    }),
  ]);
  const duzelt = yetkiVar(k, "tahsilat.duzelt"), duzeltilmis = await duzeltilenler("Tahsilat", son.map((t) => t.id));
  const acikDilim = dilimle(acik.length, p.acik, 25), portfoyDilim = dilimle(portfoy.length, p.portfoy, 25), borcluDilim = dilimle(borclu.length, p.borclu, 25);
  const vadesiGecen = portfoy.filter((t) => t.vade && t.vade < bugun);

  return (
    <>
      <SayfaBaslik baslik="Tahsilat" aciklama="Açık satışlar, senet/çek portföyü ve alınan tahsilatlar" sag={<span className="flex gap-2">{yetkiVar(k, "tahsilat.onay") && <BaglantiButon tur="ikincil" href="/tahsilat/onay">Ödeme onayı{onayAdet > 0 && ` (${onayAdet})`}</BaglantiButon>}<BaglantiButon href="/tahsilat/yeni">Tahsilat al<Tus href="/tahsilat/yeni" /></BaglantiButon></span>} />

      {makbuz && (
        <Kart className="mb-4 border-green-300 bg-green-50">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-green-800">Tahsilat kaydedildi.</p>
            <BaglantiButon href={`/yazdir/makbuz?id=${makbuz}`} target="_blank">Makbuzu yazdır</BaglantiButon>
          </div>
        </Kart>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kart><p className="text-xs text-zinc-500">Ödemesi kalan satış</p><p className="mt-1 text-xl font-semibold">{acik.length}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Kalan tutar</p><p className="mt-1 text-xl font-semibold">{tl(acik.reduce((t, s) => t + s.kalan, 0))}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Portföydeki senet/çek</p><p className="mt-1 text-xl font-semibold">{tl(portfoy.reduce((t, s) => t + Number(s.tutar), 0))}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Vadesi geçen</p><p className={`mt-1 text-xl font-semibold ${vadesiGecen.length ? "text-red-600" : ""}`}>{vadesiGecen.length} · {tl(vadesiGecen.reduce((t, s) => t + Number(s.tutar), 0))}</p></Kart>
      </div>

      <div className="@container">
      <div className="esit grid gap-6 @min-[106rem]:grid-cols-2">
      <div>
      <h2 id="acik" className="mb-2 scroll-mt-24 text-sm font-semibold">Ödemesi kalan satışlar</h2>
      <ListeOzeti d={acikDilim} birim="satış" />
      <Tablo basliklar={["Satış", "Tarih", "Vade", "Müşteri", "Tutar", "Tahsil edilen", "Kalan", ""]} bos={!acik.length}>
        {kes(acik, acikDilim).map((s) => (
          <tr key={s.id}>
            <Hucre><Link href={`/satislar/${s.id}`} className="font-medium hover:underline">{belgeNoGoster(s.belgeNo, s.formNo)}</Link></Hucre>
            <Hucre>{tarih(s.tarih)}</Hucre>
            <Hucre>{tarih(s.vade)}{s.vade && s.vade < bugun && <span className="ml-2"><Etiket renk="kirmizi">Geçti</Etiket></span>}</Hucre>
            <Hucre className="max-w-64 truncate" baslik={s.unvan}><Link href={`/musteriler/${s.cariId}`} className="hover:underline">{s.unvan}</Link></Hucre>
            <Hucre>{tl(s.genelToplam)}</Hucre>
            <Hucre>{tl(s.tahsil)}</Hucre>
            <Hucre className="font-medium">{tl(s.kalan)}</Hucre>
            <Hucre><Link href={`/tahsilat/yeni?satis=${s.id}`} className="text-xs text-zinc-600 hover:underline">Tahsilat al</Link></Hucre>
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol="/tahsilat" p={p} d={acikDilim} ad="acik" capa="acik" />
      </div>
      {bakiye && (
        <div>
          <h2 id="borclu" className="mb-2 scroll-mt-24 text-sm font-semibold">Alacaklar (cari bakiye)</h2>
          <ListeOzeti d={borcluDilim} birim="müşteri" toplamlar={[`Toplam ${tl(borclu.reduce((t, c) => t + c.bakiye, 0))}`]} />
          <Tablo basliklar={["Müşteri", "Telefon", "Bakiye", "Son hareket"]} bos={!borclu.length}>
            {kes(borclu, borcluDilim).map((c) => (
              <tr key={c.id}>
                <Hucre className="max-w-64 truncate" baslik={c.unvan}><Link href={`/musteriler/${c.id}`} className="hover:underline">{c.unvan}</Link></Hucre>
                <Hucre>{telefonGoster(c.telefon)}</Hucre>
                <Hucre className="font-medium">{tl(c.bakiye)}</Hucre>
                <Hucre>{tarih(c.son)}</Hucre>
              </tr>
            ))}
          </Tablo>
          <Sayfalar yol="/tahsilat" p={p} d={borcluDilim} ad="borclu" capa="borclu" />
        </div>
      )}
      <div>
      <div id="portfoy" className="mb-2 flex min-h-[2.375rem] scroll-mt-24 items-center justify-between">
        <h2 className="text-sm font-semibold">Senet ve çek portföyü</h2>
        {yetkiVar(k, "finans.gor") && <Link href="/cek-senet" className="text-sm text-zinc-600 hover:underline">Verdiğimiz çek ve senetler</Link>}
      </div>
      <ListeOzeti d={portfoyDilim} birim="senet / çek" />
      <Tablo basliklar={["Vade", "Tür", "Müşteri", "Telefon", "Tutar", "Satış", "Açıklama", ""]} bos={!portfoy.length}>
        {kes(portfoy, portfoyDilim).map((t) => (
          <tr key={t.id} className={t.vade && t.vade < bugun ? "bg-red-50" : ""}>
            <Hucre>{tarih(t.vade)}{t.vade && t.vade < bugun && <span className="ml-2"><Etiket renk="kirmizi">Geçti</Etiket></span>}</Hucre>
            <Hucre>{t.tanim.ad}</Hucre>
            <Hucre className="max-w-64 truncate" baslik={t.cari.unvan}><Link href={`/musteriler/${t.cari.id}`} className="hover:underline">{t.cari.unvan}</Link></Hucre>
            <Hucre>{telefonGoster(t.cari.telefon)}</Hucre>
            <Hucre>{tl(t.tutar)}</Hucre>
            <Hucre>{t.satis ? <Link href={`/satislar/${t.satis.id}`} className="hover:underline">{belgeNoGoster(t.satis.belgeNo, t.satis.formNo)}</Link> : "-"}</Hucre>
            <Hucre className="max-w-48 truncate">{t.aciklama ?? "-"}</Hucre>
            <Hucre><span className="flex items-center gap-3">{yonet && <SenetTahsilButonu id={t.id} />}<DuzeltBagi href={duzelt ? `/tahsilat/${t.id}/duzelt` : null} /></span></Hucre>
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol="/tahsilat" p={p} d={portfoyDilim} ad="portfoy" capa="portfoy" />
      </div>
      <div className={bakiye ? "" : "@min-[106rem]:col-span-2"}>
      <div id="alinan" className="mb-2 flex scroll-mt-24 flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Alınan tahsilatlar</h2>
        <SuzgecFormu yol="/tahsilat" p={p} suz={["q", "onay"]} tarih="Tarih" capa="alinan" className="">
          <Girdi name="q" defaultValue={q} placeholder="Müşteri, makbuz ya da satış no" className="!w-64" />
          <Secim name="onay" defaultValue={p.onay ?? ""} className="!w-44" aria-label="Muhasebe onayı"><option value="">Bütün ödemeler</option>{Object.entries(ONAY_AD).map(([a, x]) => <option key={a} value={a}>{x.ad}</option>)}</Secim>
        </SuzgecFormu>
      </div>
      <ListeOzeti d={sonDilim} birim="tahsilat" toplamlar={[`Toplam ${tl(alinan._sum.tutar ?? 0)} (iptaller hariç)`]} />
      <Tablo basliklar={["Zaman", "Müşteri", "Yöntem", "Tutar", "Satış", "Kaydeden", "Muhasebe", ""]} bos={!son.length}>
        {son.map((t) => (
          <tr key={t.id} className={t.iptalZamani ? "text-zinc-400 line-through" : ""}>
            <Hucre>{islemZamani(t.tarih)}</Hucre>
            <Hucre className="max-w-64 truncate" baslik={t.cari.unvan}><Link href={`/musteriler/${t.cari.id}`} className="hover:underline">{t.cari.unvan}</Link></Hucre>
            <Hucre>{t.tanim.ad}{t.taksit ? ` · ${t.taksit} taksit` : ""}</Hucre>
            <Hucre>{tl(t.tutar)}</Hucre>
            <Hucre>{t.satis ? <Link href={`/satislar/${t.satis.id}`} className="hover:underline">{belgeNoGoster(t.satis.belgeNo, t.satis.formNo)}</Link> : t.servis ? <Link href={`/servis/${t.servis.id}`} className="hover:underline">Servis {belgeNoGoster(t.servis.belgeNo, t.servis.servisNo)} kaporası</Link> : "-"}</Hucre>
            <Hucre>{t.kaydeden ?? "-"}</Hucre>
            <Hucre className="max-w-72 !whitespace-normal">{t.onay && !t.iptalZamani ? <Etiket renk={ONAY_AD[t.onay].renk}>{ONAY_AD[t.onay].ad}</Etiket> : "-"}{!t.iptalZamani && <OdemeNotlari notlar={odemeninNotlari(t)} />}</Hucre>
            <Hucre>
              {!t.iptalZamani && (
                <span className="flex gap-3">
                  <OdemeNotuButonu hedef={{ tahsilatId: t.id }} yazi={t.onay === "SORU" ? "Yanıtla" : "Not yaz"} />
                  <Link href={`/yazdir/makbuz?id=${t.id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Makbuz</Link>
                  <DuzeltBagi duzeltildi={duzeltilmis.has(t.id)} href={duzelt ? `/tahsilat/${t.id}/duzelt` : null} />
                  {t.ciroTarihi ? <span className="text-xs text-zinc-500">Ciro edildi</span> : yonet && <TahsilatIptalButonu id={t.id} />}
                </span>
              )}
              {t.iptalZamani && <span className="text-xs no-underline">İptal: {t.iptalNedeni}</span>}
            </Hucre>
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol="/tahsilat" p={p} d={sonDilim} capa="alinan" />
      </div>
      </div>
      </div>
    </>
  );
}
