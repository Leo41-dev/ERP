import Link from "next/link";
import type { IzinTur, Prisma } from "@prisma/client";
import { izinRengi, kanalYazisi } from "@/components/IzinListesi";
import { BaglantiButon, Etiket, Girdi, Hucre, Kart, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { IZIN_TUR_AD, iysBekleyen, izinYazisi } from "@/lib/akisHesap";
import { tarih, tarihSaat, telefonGoster } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { trKunye } from "@/lib/panoHesap";
import { servisAyarlari } from "@/lib/servis";
import { isGunuEkle } from "@/lib/servisHesap";
import { yetkiVar } from "@/lib/yetki";
import { IysListesi } from "./IysListesi";

export const metadata = { title: "İzinler ve İYS" };

export default async function Izinler({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("izin.yonet");
  const p = await searchParams;
  const q = (p.q ?? "").trim();
  const rakam = q.replace(/\D/g, "").replace(/^0/, "");
  const where: Prisma.IzinKaydiWhereInput = {
    zaman: tarihKosulu(p),
    ...(p.tur && p.tur in IZIN_TUR_AD ? { tur: p.tur as IzinTur } : {}),
    ...(p.durum === "gecerli" ? { onay: true, geriZamani: null } : p.durum === "ret" ? { onay: false } : p.durum === "geri" ? { geriZamani: { not: null } } : {}),
    ...(q ? { OR: [{ adSoyad: { contains: q.toLocaleUpperCase("tr-TR") } }, { cari: { unvan: { contains: q.toLocaleUpperCase("tr-TR") } } }, ...(rakam.length >= 4 ? [{ telefon: { contains: rakam } }] : [])] } : {}),
  };
  const d = dilimle(await db.izinKaydi.count({ where }), p.sayfa);
  const [liste, bekleyen, izinliSayisi, iletiVar, eksikMusteri, { tatiller }] = await Promise.all([
    db.izinKaydi.findMany({ where, orderBy: [{ zaman: "desc" }, { id: "desc" }], skip: d.skip, take: d.take, omit: { imza: true, belge: true, icerik: true }, include: { cari: { select: { id: true, unvan: true } }, surec: { select: { id: true, musteriAd: true } } } }),
    db.izinKaydi.findMany({ where: { tur: "TICARI_ILETI", onay: true, OR: [{ iysZamani: null, geriZamani: null }, { iysZamani: { not: null }, geriZamani: { not: null }, iysGeriZamani: null }] }, omit: { imza: true, belge: true, icerik: true }, orderBy: { zaman: "asc" } }),
    db.izinKaydi.count({ where: { tur: "TICARI_ILETI", onay: true, geriZamani: null } }),
    db.izinKaydi.count({ where: { tur: "TICARI_ILETI", onay: true } }),
    db.cari.count({ where: { satislar: { some: { tur: "ARAC", durum: { in: ["KAYITLI", "FATURALANDI"] } } }, izinler: { none: { tur: "AYDINLATMA" } } } }),
    servisAyarlari(),
  ]);
  const bugun = trKunye(new Date());
  const iys = bekleyen.flatMap((i) => {
    const b = iysBekleyen(i);
    if (!b) return [];
    const son = isGunuEkle(trKunye(b.bas), 3, tatiller);
    return [{ id: i.id, islem: b.islem, ad: i.adSoyad, iletisim: [i.telefon && telefonGoster(i.telefon), i.eposta].filter(Boolean).join(" · "), kanallar: kanalYazisi(i.kanallar), tarih: tarih(b.bas), son: tarih(son), gecti: son < bugun, sira: son.getTime() }];
  }).sort((a, b) => a.sira - b.sira);
  return (
    <>
      <SayfaBaslik baslik="İzinler ve İYS" aciklama="Müşterilerden alınan KVKK bilgilendirmeleri, açık rızalar, ticari ileti izinleri ve beyanlar." sag={yetkiVar(k, "rapor.aktar") && <BaglantiButon href="/raporlar/izinler" className="!bg-white !text-zinc-800 border border-zinc-300 hover:!bg-zinc-50">Rapor ve Excel</BaglantiButon>} />
      <div className="mb-4 grid gap-3 md:grid-cols-3">
        <Kart><p className="text-xs text-zinc-500">İYS&apos;ye işlenmeyi bekleyen</p><p className={`text-xl font-semibold ${iys.some((x) => x.gecti) ? "text-red-600" : ""}`}>{iys.length}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Geçerli ticari ileti izni</p><p className="text-xl font-semibold">{izinliSayisi}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Araç almış, aydınlatma kaydı olmayan müşteri</p><p className="text-xl font-semibold">{eksikMusteri}</p></Kart>
      </div>
      {iletiVar > 0 && (
        <Kart baslik="İYS'ye işlenecekler" className="mb-4" sag={<a href="https://iys.org.tr" target="_blank" rel="noreferrer" className="text-sm text-zinc-600 hover:underline">iys.org.tr</a>}>
          <p className="mb-3 text-sm text-zinc-600">Alınan onay ve ret 3 iş günü içinde İleti Yönetim Sistemi&apos;ne kaydedilmeli; süresinde kaydedilmeyen onay geçersiz sayılır. Program İYS&apos;ye kendisi göndermez: işlemi İYS&apos;de yapıp burada işaretleyin.</p>
          <IysListesi satirlar={iys.map((x) => ({ id: x.id, islem: x.islem, ad: x.ad, iletisim: x.iletisim, kanallar: x.kanallar, tarih: x.tarih, son: x.son, gecti: x.gecti }))} />
        </Kart>
      )}
      <SuzgecFormu yol="/izinler" p={p} suz={["q", "tur", "durum"]} tarih="Tarih">
        <Girdi name="q" defaultValue={q} placeholder="Ad ya da telefon" className="!w-64" />
        <Secim name="tur" defaultValue={p.tur ?? ""} className="!w-48" aria-label="Tür"><option value="">Bütün türler</option>{Object.entries(IZIN_TUR_AD).map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Secim>
        <Secim name="durum" defaultValue={p.durum ?? ""} className="!w-48" aria-label="Durum"><option value="">Bütün cevaplar</option><option value="gecerli">Geçerli onaylar</option><option value="ret">Olumsuz cevaplar</option><option value="geri">Geri çekilen / yenilenen</option></Secim>
      </SuzgecFormu>
      <ListeOzeti d={d} birim="izin kaydı" />
      <Tablo basliklar={["Tarih", "Kişi", "Müşteri / süreç", "Metin", "Cevap", "Kanallar", "Yöntem", "Alan", ""]} bos={!liste.length}>
        {liste.map((i) => (
          <tr key={i.id}>
            <Hucre>{tarihSaat(i.zaman)}</Hucre>
            <Hucre className="font-medium">{i.adSoyad}</Hucre>
            <Hucre>{i.cari ? (yetkiVar(k, "cari.gor") ? <Link href={`/musteriler/${i.cari.id}`} className="hover:underline">{i.cari.unvan}</Link> : i.cari.unvan) : i.surec ? (yetkiVar(k, "akis.tumu") ? <Link href={`/akis/${i.surec.id}`} className="hover:underline">{i.surec.musteriAd} (görüşme)</Link> : i.surec.musteriAd) : "-"}</Hucre>
            <Hucre>{i.baslik} <span className="text-xs text-zinc-500">sürüm {i.surum}</span></Hucre>
            <Hucre><Etiket renk={izinRengi(i)}>{izinYazisi({ ...i, geri: !!i.geriZamani })}</Etiket></Hucre>
            <Hucre>{kanalYazisi(i.kanallar) || "-"}</Hucre>
            <Hucre>{i.yontem === "EKRAN" ? "Ekran" : "Kâğıt"}</Hucre>
            <Hucre>{i.alan}</Hucre>
            <Hucre><Link href={`/yazdir/izin/${i.id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Belge</Link></Hucre>
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol="/izinler" p={p} d={d} />
    </>
  );
}
