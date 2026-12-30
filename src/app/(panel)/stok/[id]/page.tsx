import { CariBagi } from "@/components/CariBagi";
import { SilButonu } from "@/components/SilButonu";
import Link from "next/link";
import { notFound } from "next/navigation";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { STOK_HAREKET_AD, miktar, tarih, tarihSaat, tl, yuzde } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { kendiDisi, yetkiVar } from "@/lib/yetki";
import { kritikDurum, fiyattanKarOrani } from "@/lib/stokHesap";
import { URUN_VERGILERI, ekVergi } from "@/lib/urunVergi";
import { vergiEtiketi } from "@/lib/vergiHesap";
import { depoDagilimi, depoSecimi } from "@/lib/depo";
import { urunTalepleri } from "@/lib/musteriSiparis";
import { yoldakiler } from "@/lib/siparis";
import { stokDuzelt } from "../eylem";
import { modelAdi } from "@/lib/stokTanim";
import { ResimGalerisi } from "./ResimGalerisi";
import { StokDuzeltFormu } from "./StokDuzeltFormu";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { BarkodDugmesi } from "./BarkodDugmesi";

const DURUM = { eksi: ["kirmizi", "Eksi stok"], yok: ["gri", "Stokta yok"], kritik: ["sari", "Kritik seviyede"], normal: ["yesil", "Stokta"] } as const;

export default async function UrunKarti({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("stok.gor");
  const id = Number((await params).id);
  const p = await searchParams;
  const u = Number.isInteger(id) ? await db.urun.findUnique({ where: { id }, include: { grup: true, marka: true, tedarikci: { select: { id: true, unvan: true } }, ozellikler: { orderBy: { sira: "asc" } }, uyumlar: { include: { model: { include: { marka: true } } } }, resimler: { orderBy: { sira: "asc" }, select: { id: true } }, ...URUN_VERGILERI } }) : null;
  if (!u || u.tur === "ARAC") notFound();
  const maliyet = maliyetGorur(k);
  const yonetebilir = yetkiVar(k, "stok.kart");
  const kosul = { urunId: id, tarih: tarihKosulu(p) };
  const sayfa = dilimle(await db.stokHareketi.count({ where: kosul }), p.sayfa);
  const [hareketler, satis90, yolda, sonAlislar, talepler] = await Promise.all([
    db.stokHareketi.findMany({
      where: kosul,
      orderBy: { id: "desc" },
      skip: sayfa.skip,
      take: sayfa.take,
      include: { satis: { select: { id: true, saticiId: true, formNo: true, belgeNo: true, cari: { select: { unvan: true } } } }, stokGiris: { select: { id: true, girisNo: true, faturaNo: true, tedarikci: { select: { unvan: true } } } }, sayim: { select: { id: true, sayimNo: true } }, servis: { select: { id: true, servisNo: true, belgeNo: true, cari: { select: { unvan: true } } } }, irsaliye: { select: { id: true, belgeNo: true, cari: { select: { unvan: true } } } }, iade: { select: { iadeNo: true, belgeNo: true } }, depo: { select: { ad: true } }, transfer: { select: { id: true, belgeNo: true, kaynak: { select: { ad: true } }, hedef: { select: { ad: true } } } } },
    }),
    db.stokHareketi.aggregate({ where: { urunId: id, satisId: { not: null }, tur: { in: ["SATIS", "IADE", "IPTAL"] }, tarih: { gte: new Date(Date.now() - 90 * 86_400_000) } }, _sum: { miktar: true } }),
    yoldakiler(db, id),
    maliyet ? db.stokGirisKalemi.findMany({ where: { urunId: id, giris: { iptalZamani: null } }, orderBy: [{ giris: { tarih: "desc" } }, { id: "desc" }], take: 5, select: { id: true, miktar: true, birimFiyat: true, giris: { select: { id: true, tarih: true, tedarikci: { select: { id: true, unvan: true } } } } } }) : [],
    urunTalepleri(db, [id]),
  ]);
  const m = Number(u.miktar), talep = talepler.get(id);
  const talepYazi = talep && [talep.rafta && `${miktar(talep.rafta)} ${u.birim} müşteriye ayrıldı`, talep.eksik && `${miktar(talep.eksik)} ${u.birim} bekleniyor`].filter(Boolean).join(", ");
  const dagilim = k.cokluDepo && u.tur !== "HIZMET" ? ((await depoDagilimi([id])).get(id) ?? []) : null;
  const d = u.tur === "HIZMET" ? null : DURUM[kritikDurum(m, u.kritikStok === null ? null : Number(u.kritikStok))];
  const aylikSatis = -Number(satis90._sum.miktar ?? 0) / 3 || 0;
  const marj = u.satisFiyati ? fiyattanKarOrani(Number(u.satisFiyati), u.ortMaliyet === null ? null : Number(u.ortMaliyet), Number(u.kdvOrani), Number(u.otvOrani), u.vergiler.map(ekVergi)) : null;

  const belge = (h: (typeof hareketler)[number]) => {
    // satışı göremeyen kullanıcıya yalnız belge numarası yazılır, müşteri adı ve bağlantı verilmez
    if (h.satis && (!yetkiVar(k, "satis.gor") || kendiDisi(k, h.satis.saticiId))) return `Satış ${belgeNoGoster(h.satis.belgeNo, h.satis.formNo)}`;
    if (h.satis) return <Link href={`/satislar/${h.satis.id}`} className="hover:underline">Satış {belgeNoGoster(h.satis.belgeNo, h.satis.formNo)}{h.iade ? ` · iade ${belgeNoGoster(h.iade.belgeNo, h.iade.iadeNo)}` : ""} · {h.satis.cari.unvan}</Link>;
    if (h.servis && !yetkiVar(k, "servis.islem")) return `Servis ${belgeNoGoster(h.servis.belgeNo, h.servis.servisNo)}`;
    if (h.servis) return <Link href={`/servis/${h.servis.id}`} className="hover:underline">Servis {belgeNoGoster(h.servis.belgeNo, h.servis.servisNo)} · {h.servis.cari.unvan}</Link>;
    if (h.irsaliye && !yetkiVar(k, "irsaliye")) return `İrsaliye ${h.irsaliye.belgeNo}`;
    if (h.irsaliye) return <Link href={`/irsaliye/${h.irsaliye.id}`} className="hover:underline">İrsaliye {h.irsaliye.belgeNo}{h.irsaliye.cari ? ` · ${h.irsaliye.cari.unvan}` : ""} · {h.aciklama}</Link>;
    if (h.stokGiris && !yetkiVar(k, "stok.giris")) return `Giriş ${h.stokGiris.girisNo}`;
    if (h.stokGiris) return <Link href={`/stok/giris/${h.stokGiris.id}`} className="hover:underline">Giriş {h.stokGiris.girisNo}{h.stokGiris.faturaNo ? ` · fatura ${h.stokGiris.faturaNo}` : ""}{h.stokGiris.tedarikci ? ` · ${h.stokGiris.tedarikci.unvan}` : ""}</Link>;
    if (h.sayim && !yetkiVar(k, "stok.sayim")) return `Sayım ${h.sayim.sayimNo}`;
    if (h.sayim) return <Link href={`/stok/sayim/${h.sayim.id}`} className="hover:underline">Sayım {h.sayim.sayimNo}</Link>;
    if (h.transfer) {
      const yazi = `Transfer ${h.transfer.belgeNo}${k.cokluDepo ? "" : ` · ${h.transfer.kaynak.ad} → ${h.transfer.hedef.ad}`}`; // depo sütunu varken yön zaten görünür
      return yetkiVar(k, "stok.transfer") ? <Link href={`/stok/transfer/${h.transfer.id}`} className="hover:underline">{yazi}</Link> : yazi;
    }
    return h.aciklama ?? "-";
  };

  return (
    <>
      <SayfaBaslik
        baslik={u.ad}
        aciklama={<><span className="font-mono">{u.kod}</span>{u.tur === "HIZMET" && " · hizmet"}{u.grup ? ` · ${u.grup.ad}` : ""}{u.marka ? ` · ${u.marka.ad}` : ""}{!u.aktif && " · pasif"}</>}
        sag={<div className="flex flex-wrap gap-2">{yonetebilir && <SilButonu tur="urun" id={u.id} ad={u.ad} />}{u.tur !== "HIZMET" && u.aktif && yetkiVar(k, "musteriSiparisi") && <BaglantiButon href={`/musteri-siparis/yeni?urun=${u.id}`} className="border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50">Müşteri siparişi al</BaglantiButon>}{u.tur !== "HIZMET" && yetkiVar(k, "stok.siparis") && <BaglantiButon href={`/stok/siparis/yeni?urun=${u.id}`} className="border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50">Sipariş ver</BaglantiButon>}<BaglantiButon href={`/stok/etiket?u=${u.id}`} className="border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50">Etiket bas</BaglantiButon>{yonetebilir && <BaglantiButon href={`/stok/yeni?kopya=${u.id}`} className="border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50">Kopyala</BaglantiButon>}{yonetebilir && <BaglantiButon href={`/stok/${u.id}/duzenle`} className="border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50">Düzenle</BaglantiButon>}{u.aktif && u.tur !== "HIZMET" && yetkiVar(k, "stok.giris") && <BaglantiButon href={`/stok/giris/yeni?urun=${u.id}`} className="border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50">Stok girişi</BaglantiButon>}{u.aktif && yetkiVar(k, "satis.hizli") && <BaglantiButon href={`/satislar/yeni?urun=${u.id}`}>Sat</BaglantiButon>}</div>}
      />
      {p.kayit && <p className="mb-4 rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">Ürün kartı kaydedildi.</p>}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Bilgi ad="Stoktaki miktar" deger={u.tur === "HIZMET" ? "Stok tutulmaz" : `${miktar(m)} ${u.birim}`} ek={d && <><Etiket renk={d[0]}>{d[1]}</Etiket>{yolda.get(id) ? <span className="ml-2 text-xs text-zinc-500">yolda {miktar(yolda.get(id))} {u.birim}</span> : null}{talepYazi && <span className="mt-1 block text-xs text-amber-700">{yetkiVar(k, "musteriSiparisi") ? <Link href={`/musteri-siparis?q=${encodeURIComponent(u.kod)}`} className="underline">{talepYazi}</Link> : talepYazi}</span>}</>} />
        <Bilgi
          ad="Satış fiyatı (vergiler dahil)"
          deger={tl(u.satisFiyati)}
          ek={<span className="text-xs text-zinc-500">KDV {yuzde(u.kdvOrani)}{Number(u.otvOrani) > 0 && ` · ÖTV ${yuzde(u.otvOrani)}`}{u.vergiler.map((v) => ` · ${vergiEtiketi({ ...v.vergi, deger: Number(v.deger) })}${v.vergi.aktif ? "" : " (pasif)"}`)}{maliyet && u.fiyatTipi === "MARJ" && ` · kâr oranı ${yuzde(u.karOrani)}`}</span>}
        />
        {maliyet && <Bilgi ad="Ortalama maliyet (KDV hariç)" deger={tl(u.ortMaliyet)} ek={marj !== null && <span className="text-xs text-zinc-500">Maliyet üzerine kâr {yuzde(marj)}</span>} />}
        <Bilgi ad="Aylık ortalama satış" deger={`${miktar(Math.round(aylikSatis * 10) / 10)} ${u.birim}`} ek={<span className="text-xs text-zinc-500">son 90 gün</span>} />
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-[26rem_1fr]">
      <div>
      {u.resimler.length > 0 && <ResimGalerisi idler={u.resimler.map((x) => x.id)} ad={u.ad} />}
      {(u.aciklama || u.ozellikler.length > 0) && (
        <Kart baslik="Açıklama ve özellikler" className="mb-4">
          {u.aciklama && <p className="whitespace-pre-line break-words text-sm">{u.aciklama}</p>}
          {u.ozellikler.length > 0 && (
            <dl className={`divide-y divide-zinc-100 text-sm ${u.aciklama ? "mt-3 border-t border-zinc-100 pt-1" : ""}`}>
              {u.ozellikler.map((x) => <div key={x.id} className="grid grid-cols-2 gap-3 py-1.5"><dt className="text-zinc-500">{x.ad}</dt><dd className="break-words">{x.deger}</dd></div>)}
            </dl>
          )}
        </Kart>
      )}
      {dagilim && (
        <Kart baslik="Depolardaki miktar" className="mb-4" sag={dagilim.some((x) => x.miktar > 0) && yetkiVar(k, "stok.transfer") && <Link href={`/stok/transfer/yeni?urun=${u.id}`} className="text-xs text-zinc-600 underline">Transfer et</Link>}>
          {dagilim.length ? (
            <dl className="divide-y divide-zinc-100 text-sm">
              {dagilim.map((x) => <div key={x.id} className="flex justify-between gap-3 py-1.5"><dt className="min-w-0 truncate">{x.ad}</dt><dd className={`tabular-nums ${x.miktar < 0 ? "text-red-700" : ""}`}>{miktar(x.miktar)} {u.birim}</dd></div>)}
            </dl>
          ) : <p className="text-sm text-zinc-500">Hiçbir depoda yok.</p>}
        </Kart>
      )}
      <Kart baslik="Kart bilgileri" className="mb-4">
        <dl className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-3 xl:grid-cols-2">
          <Satir ad="Barkod" deger={u.barkod ? <span className="font-mono">{u.barkod}</span> : yonetebilir ? <BarkodDugmesi id={u.id} /> : "-"} />
          <Satir ad="Raf / yer" deger={u.raf ?? "-"} />
          <Satir ad="Kritik seviye" deger={u.kritikStok === null ? "-" : `${miktar(u.kritikStok)} ${u.birim}`} />
          {maliyet && <Satir ad="Liste alış fiyatı" deger={tl(u.alisFiyati)} />}
          {u.ureticiKodu && <Satir ad="Üretici / OEM kodu" deger={<span className="font-mono">{u.ureticiKodu}</span>} />}
          {u.esdegerKodlar && <Satir ad="Eşdeğer / eski kodlar" deger={<span className="font-mono">{u.esdegerKodlar}</span>} />}
          {yonetebilir && u.tedarikci && <Satir ad="Tedarikçi" deger={yetkiVar(k, "cari.gor") ? <Link href={`/musteriler/${u.tedarikci.id}`} className="hover:underline">{u.tedarikci.unvan}</Link> : u.tedarikci.unvan} />}
          {yonetebilir && u.tedarikciKodu && <Satir ad="Tedarikçideki kodu" deger={<span className="font-mono">{u.tedarikciKodu}</span>} />}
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
        <Kart baslik="Son alışlar" className="mb-4">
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
      {yonetebilir && u.tur !== "HIZMET" && (
        <Kart baslik="Stok çıkışı / elle giriş">
          <StokDuzeltFormu depolar={await depoSecimi(k)} eylem={stokDuzelt.bind(null, u.id)} birim={u.birim} />
        </Kart>
      )}
      </div>
      <div className="min-w-0">
      <div id="hareketler" className="mb-2 flex scroll-mt-24 flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">Stok hareketleri</h2>
        <SuzgecFormu yol={`/stok/${u.id}`} p={p} suz={[]} tarih="Tarih" capa="hareketler" className="" />
      </div>
      <ListeOzeti d={sayfa} birim="hareket" />
      <Tablo sagaYasli={["Giriş", "Çıkış", "Kalan", "Toplam", "Birim maliyet"]} basliklar={["Tarih", "İşlem", ...(k.cokluDepo ? ["Depo"] : []), "Belge / açıklama", "Giriş", "Çıkış", k.cokluDepo ? "Toplam" : "Kalan", ...(maliyet ? ["Birim maliyet"] : []), "Kaydeden"]} bos={!hareketler.length}>
        {hareketler.map((h) => {
          const x = Number(h.miktar);
          return (
            <tr key={h.id}>
              <Hucre>{tarihSaat(h.tarih)}</Hucre>
              <Hucre>{STOK_HAREKET_AD[h.tur]}</Hucre>
              {k.cokluDepo && <Hucre className="max-w-40 truncate">{h.depo.ad}</Hucre>}
              <Hucre className="max-w-96 truncate">{belge(h)}</Hucre>
              <Hucre className="text-right tabular-nums">{x > 0 ? miktar(x) : ""}</Hucre>
              <Hucre className="text-right tabular-nums">{x < 0 ? miktar(-x) : ""}</Hucre>
              <Hucre className={`text-right tabular-nums ${Number(h.bakiye) < 0 ? "text-red-700" : ""}`}>{miktar(h.bakiye)}</Hucre>
              {maliyet && <Hucre className="text-right tabular-nums">{tl(h.birimMaliyet)}</Hucre>}
              <Hucre className="text-zinc-500">{h.kaydeden ?? ""}</Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol={`/stok/${u.id}`} p={p} d={sayfa} capa="hareketler" />
      <KayitGecmisi tablo="Urun" id={u.id} className="mt-6" />
      </div>
      </div>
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
