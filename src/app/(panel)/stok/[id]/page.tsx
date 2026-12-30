import { CariBagi } from "@/components/CariBagi";
import { SilButonu } from "@/components/SilButonu";
import Link from "next/link";
import { notFound } from "next/navigation";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { ExcelBagi, ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { STOK_HAREKET_AD, miktar, tarih, tarihSaat, tl, yuzde } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, type Suzgecler } from "@/lib/liste";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { HAREKET_ICERIK, hareketBelgesi, hareketFiyatlari, hareketKosulu } from "@/lib/listeler/stok";
import { yetkiVar } from "@/lib/yetki";
import { parcaDurumu, fiyattanKarOrani } from "@/lib/stokHesap";
import { URUN_VERGILERI, ekVergi } from "@/lib/urunVergi";
import { vergiEtiketi } from "@/lib/vergiHesap";
import { depoDagilimi, depoSecimi } from "@/lib/depo";
import { urunTalepleri } from "@/lib/musteriSiparis";
import { yoldakiler } from "@/lib/siparis";
import { stokDuzelt } from "../eylem";
import { modelAdi } from "@/lib/stokTanim";
import { ResimGalerisi } from "./ResimGalerisi";
import { StokDuzeltFormu } from "./StokDuzeltFormu";
import { BarkodDugmesi } from "./BarkodDugmesi";
import { DigerIslemler } from "@/components/DigerIslemler";
import { TedarikciTablosu } from "./TedarikciTablosu";
import { fiyatsizTedarikciler } from "@/lib/tedarikciHesap";
import { tedarikciFiyatlari } from "@/lib/urunTedarikci";

const DURUM = { eksi: ["kirmizi", "Eksi stok"], yok: ["gri", "Stokta yok"], kritik: ["sari", "Kritik seviyede"], normal: ["yesil", "Stokta"], degisti: ["gri", "Yerine yenisi geçti"] } as const;

export default async function UrunKarti({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("stok.gor");
  const id = Number((await params).id);
  const p = await searchParams;
  const u = Number.isInteger(id) ? await db.urun.findUnique({ where: { id }, include: { grup: true, marka: true, yeniUrun: { select: { id: true, kod: true, ad: true } }, birlestigiUrun: { select: { id: true, kod: true, ad: true } }, birlesenler: { orderBy: { id: "asc" }, select: { id: true, kod: true } }, eskiler: { where: { birlestigiUrunId: null }, orderBy: { id: "desc" }, select: { id: true, kod: true, ad: true, miktar: true, birim: true } }, ozellikler: { orderBy: { sira: "asc" } }, uyumlar: { include: { model: { include: { marka: true } } } }, resimler: { orderBy: { sira: "asc" }, select: { id: true } }, ...URUN_VERGILERI } }) : null;
  if (!u || u.tur === "ARAC") notFound();
  const maliyet = maliyetGorur(k);
  const yonetebilir = yetkiVar(k, "stok.kart") && !u.birlestigiUrun;
  const kartlar = [id, ...u.birlesenler.map((x) => x.id)]; // birleştirilen kartların geçmişi de bu parçanındır
  const siparisVerir = yetkiVar(k, "stok.siparis") && !u.birlestigiUrun;
  const kosul = hareketKosulu(id, p);
  const sayfa = dilimle(await db.stokHareketi.count({ where: kosul }), p.sayfa);
  const [hareketler, cikis90, yolda, sonAlislar, talepler, giris, cikis, turler, tedarikci] = await Promise.all([
    db.stokHareketi.findMany({
      where: kosul,
      orderBy: { id: "desc" },
      skip: sayfa.skip,
      take: sayfa.take,
      include: HAREKET_ICERIK,
    }),
    db.stokHareketi.aggregate({ where: { urunId: { in: kartlar }, OR: [{ satisId: { not: null } }, { servisId: { not: null } }], tarih: { gte: new Date(Date.now() - 90 * 86_400_000) } }, _sum: { miktar: true } }),
    yoldakiler(db, id),
    maliyet ? db.stokGirisKalemi.findMany({ where: { urunId: { in: kartlar }, giris: { iptalZamani: null } }, orderBy: [{ giris: { tarih: "desc" } }, { id: "desc" }], take: 5, select: { id: true, miktar: true, birimFiyat: true, giris: { select: { id: true, tarih: true, tedarikci: { select: { id: true, unvan: true } } } } } }) : [],
    urunTalepleri(db, [id]),
    db.stokHareketi.aggregate({ where: { AND: [kosul, { miktar: { gt: 0 } }] }, _sum: { miktar: true } }),
    db.stokHareketi.aggregate({ where: { AND: [kosul, { miktar: { lt: 0 } }] }, _sum: { miktar: true } }),
    db.stokHareketi.groupBy({ by: ["tur"], where: { urunId: id } }),
    !u.birlestigiUrun && (yonetebilir || maliyet || siparisVerir) ? tedarikciFiyatlari(db, [id]) : null,
  ]);
  const m = Number(u.miktar), talep = talepler.get(id);
  const talepYazi = talep && [talep.rafta && `${miktar(talep.rafta)} ${u.birim} müşteriye ayrıldı`, talep.eksik && `${miktar(talep.eksik)} ${u.birim} bekleniyor`].filter(Boolean).join(", ");
  const dagilim = k.cokluDepo && u.tur !== "HIZMET" ? ((await depoDagilimi([id])).get(id) ?? []) : null;
  const d = u.tur === "HIZMET" ? null : DURUM[parcaDurumu(m, u.kritikStok === null ? null : Number(u.kritikStok), { yeni: !!u.yeniUrunId, eskiStok: u.eskiler.reduce((t, x) => t + Math.max(0, Number(x.miktar)), 0) })];
  // stok durum raporundaki "90 günde çıkan" ile aynı: satış ve servis, dönenler düşülmüş. Daha eski satışın iadesi eksiye düşüremez.
  const aylikCikis = Math.max(0, -Number(cikis90._sum.miktar ?? 0) / 3);
  const marj = u.satisFiyati ? fiyattanKarOrani(Number(u.satisFiyati), u.ortMaliyet === null ? null : Number(u.ortMaliyet), Number(u.kdvOrani), Number(u.otvOrani), u.vergiler.map(ekVergi)) : null;

  const fiyatlar = await hareketFiyatlari(k, hareketler);
  const tedarikciler = tedarikci?.get(id) ?? [];
  const eskiKalan = u.eskiler.filter((x) => Number(x.miktar) > 0);

  return (
    <>
      <SayfaBaslik
        baslik={u.ad}
        aciklama={<><span className="font-mono">{u.kod}</span>{u.tur === "HIZMET" && " · hizmet"}{u.grup ? ` · ${u.grup.ad}` : ""}{u.marka ? ` · ${u.marka.ad}` : ""}{!u.aktif && " · pasif"}</>}
        sag={
          <div className="flex flex-wrap gap-2">
            {u.aktif && yetkiVar(k, "satis.hizli") && <BaglantiButon href={`/satislar/yeni?urun=${u.id}`}>Sat</BaglantiButon>}
            {u.aktif && u.tur !== "HIZMET" && yetkiVar(k, "stok.giris") && <BaglantiButon tur="ikincil" href={`/stok/giris/yeni?urun=${u.id}`}>Stok girişi</BaglantiButon>}
            {yonetebilir && <BaglantiButon tur="ikincil" href={`/stok/${u.id}/duzenle`}>Düzenle</BaglantiButon>}
            <DigerIslemler islemler={[
              !u.birlestigiUrun && { ad: "Etiket bas", href: `/stok/etiket?u=${u.id}` },
              u.tur !== "HIZMET" && siparisVerir && { ad: "Sipariş ver", href: `/stok/siparis/yeni?urun=${u.id}` },
              u.tur !== "HIZMET" && u.aktif && yetkiVar(k, "musteriSiparisi") && { ad: "Müşteri siparişi al", href: `/musteri-siparis/yeni?urun=${u.id}` },
              yonetebilir && u.tur !== "HIZMET" && !u.yeniUrun && { ad: "Yerine yeni parça aç", href: `/stok/yeni?yerine=${u.id}` },
              u.tur !== "HIZMET" && !u.birlestigiUrun && yetkiVar(k, "stok.birlestir") && { ad: "Aynı parçanın kartıyla birleştir", href: `/stok/${u.id}/birlestir` },
              yonetebilir && { ad: "Kopyala", href: `/stok/yeni?kopya=${u.id}` },
            ]}>
              {yonetebilir && <SilButonu liste tur="urun" id={u.id} ad={u.ad} />}
            </DigerIslemler>
          </div>
        }
      />
      {p.kayit && <p className="mb-4 rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">Ürün kartı kaydedildi.</p>}
      {u.birlesenler.length > 0 && (
        <p className={`mb-4 rounded-md px-3 py-2 text-sm ${p.birlesti ? "bg-green-50 text-green-800" : "bg-zinc-100 text-zinc-700"}`}>
          {p.birlesti ? "Kartlar birleştirildi. " : ""}Bu parçaya açılmış {u.birlesenler.map((x, i) => <span key={x.id}>{i > 0 && ", "}<Link href={`/stok/${x.id}`} className="font-mono font-medium underline">{x.kod}</Link></span>)} bu kartla birleşti; önceki satış, servis ve faturaları o {u.birlesenler.length > 1 ? "kartlarda" : "kartta"} durur.
        </p>
      )}
      {u.birlestigiUrun && (
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Bu kart <Link href={`/stok/${u.birlestigiUrun.id}`} className="font-medium underline"><span className="font-mono">{u.birlestigiUrun.kod}</span> · {u.birlestigiUrun.ad}</Link> ile birleştirildi ve kapandı. Stoğu ve açık işleri oraya geçti; burada yalnız eski kayıtlar durur.
        </p>
      )}
      {u.yeniUrun && !u.birlestigiUrun && (
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Bu parçanın yerine <Link href={`/stok/${u.yeniUrun.id}`} className="font-medium underline"><span className="font-mono">{u.yeniUrun.kod}</span> · {u.yeniUrun.ad}</Link> geçti. {m > 0 ? `Eldeki ${miktar(m)} ${u.birim} bitene kadar satılır; yeni sipariş yeni kartla verilir.` : "Yeni sipariş ve satış yeni kartla yapılır."}
        </p>
      )}
      {u.eskiler.length > 0 && (
        <p className={`mb-4 rounded-md px-3 py-2 text-sm ${eskiKalan.length ? "bg-amber-50 text-amber-900" : "bg-zinc-100 text-zinc-700"}`}>
          Eski kodu {u.eskiler.map((x, i) => <span key={x.id}>{i > 0 && ", "}<Link href={`/stok/${x.id}`} className="font-mono font-medium underline">{x.kod}</Link>{Number(x.miktar) > 0 && ` (elde ${miktar(x.miktar)} ${x.birim})`}</span>)}.{eskiKalan.length > 0 && " Önce eldeki eski kodlu parça satılabilir."}
        </p>
      )}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Bilgi ad="Stoktaki miktar" deger={u.tur === "HIZMET" ? "Stok tutulmaz" : `${miktar(m)} ${u.birim}`} ek={d && <><Etiket renk={d[0]}>{u.birlestigiUrun ? "Birleştirildi" : d[1]}</Etiket>{yolda.get(id) ? <span className="ml-2 text-xs text-zinc-500">yolda {miktar(yolda.get(id))} {u.birim}</span> : null}{talepYazi && <span className="mt-1 block text-xs text-amber-700">{yetkiVar(k, "musteriSiparisi") ? <Link href={`/musteri-siparis?q=${encodeURIComponent(u.kod)}`} className="underline">{talepYazi}</Link> : talepYazi}</span>}</>} />
        <Bilgi
          ad="Satış fiyatı (vergiler dahil)"
          deger={tl(u.satisFiyati)}
          ek={<span className="text-xs text-zinc-500">KDV {yuzde(u.kdvOrani)}{Number(u.otvOrani) > 0 && ` · ÖTV ${yuzde(u.otvOrani)}`}{u.vergiler.map((v) => ` · ${vergiEtiketi({ ...v.vergi, deger: Number(v.deger) })}${v.vergi.aktif ? "" : " (pasif)"}`)}{maliyet && u.fiyatTipi === "MARJ" && ` · kâr oranı ${yuzde(u.karOrani)}`}</span>}
        />
        {maliyet && <Bilgi ad="Ortalama maliyet (KDV hariç)" deger={tl(u.ortMaliyet)} ek={marj !== null && <span className="text-xs text-zinc-500">Maliyet üzerine kâr {yuzde(marj)}</span>} />}
        <Bilgi ad="Aylık ortalama çıkış" deger={`${miktar(Math.round(aylikCikis * 10) / 10)} ${u.birim}`} ek={<span className="text-xs text-zinc-500">son 90 gün, satış ve servis</span>} />
      </div>
      <div className="esit mb-6 grid gap-4 grid-cols-[repeat(auto-fit,minmax(19rem,1fr))]">
      {u.resimler.length > 0 && <ResimGalerisi idler={u.resimler.map((x) => x.id)} ad={u.ad} />}
      {(u.aciklama || u.ozellikler.length > 0) && (
        <Kart baslik="Açıklama ve özellikler">
          {u.aciklama && <p className="whitespace-pre-line break-words text-sm">{u.aciklama}</p>}
          {u.ozellikler.length > 0 && (
            <dl className={`divide-y divide-zinc-100 text-sm ${u.aciklama ? "mt-3 border-t border-zinc-100 pt-1" : ""}`}>
              {u.ozellikler.map((x) => <div key={x.id} className="grid grid-cols-2 gap-3 py-1.5"><dt className="text-zinc-500">{x.ad}</dt><dd className="break-words">{x.deger}</dd></div>)}
            </dl>
          )}
        </Kart>
      )}
      {dagilim && (
        <Kart baslik="Depolardaki miktar" sag={dagilim.some((x) => x.miktar > 0) && yetkiVar(k, "stok.transfer") && <Link href={`/stok/transfer/yeni?urun=${u.id}`} className="text-xs text-zinc-600 underline">Transfer et</Link>}>
          {dagilim.length ? (
            <dl className="divide-y divide-zinc-100 text-sm">
              {dagilim.map((x) => <div key={x.id} className="flex justify-between gap-3 py-1.5"><dt className="min-w-0 truncate">{x.ad}</dt><dd className={`tabular-nums ${x.miktar < 0 ? "text-red-700" : ""}`}>{miktar(x.miktar)} {u.birim}</dd></div>)}
            </dl>
          ) : <p className="text-sm text-zinc-500">Hiçbir depoda yok.</p>}
        </Kart>
      )}
      <Kart baslik="Kart bilgileri">
        <dl className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-3 xl:grid-cols-2">
          <Satir ad="Barkod" deger={u.barkod ? <span className="font-mono">{u.barkod}</span> : yonetebilir ? <BarkodDugmesi id={u.id} /> : "-"} />
          <Satir ad="Raf / yer" deger={u.raf ?? "-"} />
          <Satir ad="Kritik seviye" deger={u.kritikStok === null ? "-" : `${miktar(u.kritikStok)} ${u.birim}`} />
          {maliyet && <Satir ad="Liste alış fiyatı" deger={tl(u.alisFiyati)} />}
          {u.ureticiKodu && <Satir ad="Üretici / OEM kodu" deger={<span className="font-mono">{u.ureticiKodu}</span>} />}
          {u.esdegerKodlar && <Satir ad="Eşdeğer / eski kodlar" deger={<span className="font-mono">{u.esdegerKodlar}</span>} />}
          {u.garantiAy !== null && <Satir ad="Garanti" deger={u.garantiAy ? `${u.garantiAy} ay` : "Yok"} />}
          {u.mensei && <Satir ad="Menşei" deger={u.mensei} />}
          {u.not && <Satir ad="İç not" deger={<span className="whitespace-pre-line">{u.not}</span>} />}
        </dl>
        {u.uyumlar.length > 0 && (
          <div className="mt-3 border-t border-zinc-100 pt-3">
            <p className="mb-1.5 text-xs text-zinc-500">Uyumlu araçlar</p>
            <div className="flex flex-wrap gap-1.5">{u.uyumlar.map((x) => modelAdi(x.model)).sort((a, b) => a.localeCompare(b, "tr")).map((x) => <Etiket key={x}>{x}</Etiket>)}</div>
          </div>
        )}
      </Kart>
      {sonAlislar.length > 0 && (
        <Kart baslik="Son alışlar">
          <ul className="divide-y divide-zinc-100 text-sm">
            {sonAlislar.map((x) => (
              <li key={x.id} className="flex justify-between gap-3 py-1.5">
                <span className="min-w-0 truncate">{yetkiVar(k, "stok.giris") ? <Link href={`/stok/giris/${x.giris.id}`} className="hover:underline">{tarih(x.giris.tarih)}</Link> : tarih(x.giris.tarih)}{x.giris.tedarikci && <> · <CariBagi id={x.giris.tedarikci.id} unvan={x.giris.tedarikci.unvan} /></>}</span>
                <span className="whitespace-nowrap tabular-nums">{miktar(x.miktar)} {u.birim} × {tl(x.birimFiyat)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-zinc-500">Fiyatlar KDV hariç.</p>
        </Kart>
      )}
      </div>
      {tedarikciler.length > 0 && <TedarikciTablosu l={maliyet ? tedarikciler : fiyatsizTedarikciler(tedarikciler)} fiyatli={maliyet} siparis={siparisVerir && u.tur !== "HIZMET" && !u.yeniUrun ? u.id : null} faturaAcar={yetkiVar(k, "stok.giris")} />}
      {yonetebilir && u.tur !== "HIZMET" && (
        <details className="mb-6 rounded-xl border border-zinc-200 bg-white shadow-xs">
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Stok çıkışı / elle giriş</summary>
          <div className="max-w-2xl border-t border-zinc-100 p-4"><StokDuzeltFormu depolar={await depoSecimi(k)} eylem={stokDuzelt.bind(null, u.id)} birim={u.birim} /></div>
        </details>
      )}
      <div id="hareketler" className="mb-2 flex scroll-mt-24 flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">Stok hareketleri</h2>
        <SuzgecFormu yol={`/stok/${u.id}`} p={p} suz={["tur"]} tarih="Tarih" capa="hareketler" className="">
          <Secim name="tur" defaultValue={p.tur ?? ""} className="!w-44" aria-label="İşlem türü">
            <option value="">Tüm işlemler</option>
            {turler.map((x) => ({ kod: x.tur, ad: STOK_HAREKET_AD[x.tur] })).sort((a, b) => a.ad.localeCompare(b.ad, "tr")).map((x) => <option key={x.kod} value={x.kod}>{x.ad}</option>)}
          </Secim>
        </SuzgecFormu>
      </div>
      <ListeOzeti d={sayfa} birim="hareket" toplamlar={[`Giriş ${miktar(giris._sum.miktar)}`, `Çıkış ${miktar(-Number(cikis._sum.miktar ?? 0))}`]}>
        <ExcelBagi ad="stok-hareketleri" k={k} p={{ ...p, urun: String(u.id) }} />
      </ListeOzeti>
      <Tablo sagaYasli={["Giriş", "Çıkış", "Kalan", "Toplam", "Satış fiyatı", "Birim maliyet"]} basliklar={["Tarih", "İşlem", ...(k.cokluDepo ? ["Depo"] : []), "Müşteri / tedarikçi", "Belge / açıklama", "Giriş", "Çıkış", k.cokluDepo ? "Toplam" : "Kalan", "Satış fiyatı", ...(maliyet ? ["Birim maliyet"] : []), "Kaydeden"]} bos={!hareketler.length}>
        {hareketler.map((h) => {
          const x = Number(h.miktar), b = hareketBelgesi(k, h);
          return (
            <tr key={h.id}>
              <Hucre>{tarihSaat(h.tarih)}</Hucre>
              <Hucre>{STOK_HAREKET_AD[h.tur]}</Hucre>
              {k.cokluDepo && <Hucre className="max-w-40 truncate">{h.depo.ad}</Hucre>}
              <Hucre className="max-w-56 truncate panelli:max-w-48 genis:max-w-80" baslik={b.cari?.unvan}>{b.cari ? <CariBagi id={b.cari.id} unvan={b.cari.unvan} /> : ""}</Hucre>
              <Hucre className="max-w-56 truncate panelli:max-w-48 genis:max-w-96" baslik={b.ad}>{b.yol ? <Link href={b.yol} className="hover:underline">{b.ad}</Link> : b.ad}</Hucre>
              <Hucre className="text-right tabular-nums">{x > 0 ? miktar(x) : ""}</Hucre>
              <Hucre className="text-right tabular-nums">{x < 0 ? miktar(-x) : ""}</Hucre>
              <Hucre className={`text-right tabular-nums ${Number(h.bakiye) < 0 ? "text-red-700" : ""}`}>{miktar(h.bakiye)}</Hucre>
              <Hucre className="text-right tabular-nums">{fiyatlar.has(h.id) ? tl(fiyatlar.get(h.id)) : ""}</Hucre>
              {maliyet && <Hucre className="text-right tabular-nums">{tl(h.birimMaliyet)}</Hucre>}
              <Hucre className="max-w-36 truncate text-zinc-500 panelli:max-w-28" baslik={h.kaydeden ?? undefined}>{h.kaydeden ?? ""}</Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol={`/stok/${u.id}`} p={p} d={sayfa} capa="hareketler" />
      <KayitGecmisi tablo="Urun" id={u.id} className="mt-6" />
    </>
  );
}

function Bilgi({ ad, deger, ek }: { ad: string; deger: string; ek?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white px-4 py-3">
      <p className="text-xs text-zinc-500">{ad}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{deger}</p>
      {ek && <div className="mt-1">{ek}</div>}
    </div>
  );
}
function Satir({ ad, deger }: { ad: string; deger: React.ReactNode }) {
  return <div><dt className="text-xs text-zinc-500">{ad}</dt><dd>{deger}</dd></div>;
}
