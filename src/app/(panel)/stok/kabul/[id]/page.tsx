import Link from "next/link";
import { notFound } from "next/navigation";
import { BekleyenMusteriler } from "@/components/BekleyenMusteriler";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { miktar, tarih, tarihSaat, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { KABUL_SATIR_AD, kabulSatirDurumu, teslimAlinmayan } from "@/lib/kabulHesap";
import { korSayimMi } from "@/lib/malKabul";
import { bekleyenMusteriler } from "@/lib/musteriSiparis";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { siparisGelenleri } from "@/lib/siparis";
import { siparisKarsilastir } from "@/lib/siparisHesap";
import { yetkiVar } from "@/lib/yetki";
import { KabulEtiketi } from "../KabulEtiketi";
import { barkodTanit, eksikKabulAc, kabulBitir, kabulIptal, kabulOkut, kalaniTamSay, satirBagla, satirSil, satirYaz } from "../eylem";
import { SiparisKarsilastirma } from "./SiparisKarsilastirma";
import { EksikKabulButonu, KabulBitirPenceresi, KabulSayim, type SayimSatiri } from "./KabulSayim";

const KAYNAK: Record<string, string> = { ELLE: "elle", E_FATURA: "e-fatura", E_IRSALIYE: "e-irsaliye", EKSIK: "eksik teslimat" };

export default async function KabulDetay({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("stok.kabul");
  const id = Number((await params).id);
  const x = Number.isInteger(id)
    ? await db.malKabul.findUnique({
        where: { id },
        include: {
          depo: { select: { ad: true } }, tedarikci: { select: { id: true, unvan: true } }, stokGiris: { select: { id: true, girisNo: true, faturaNo: true, iadeler: { where: { iptalZamani: null }, select: { id: true, belgeNo: true, kalemler: { select: { alinmayan: true } } } } } }, onceki: { select: { id: true, belgeNo: true, durum: true, stokGirisId: true, bedelsiz: true } },
          siparis: { select: { id: true, belgeNo: true, satirlar: { orderBy: { sira: "asc" }, include: { urun: { select: { ad: true } } } } } },
          sonrakiler: { where: { durum: { not: "IPTAL" } }, select: { id: true, belgeNo: true, durum: true, stokGirisId: true } },
          satirlar: { orderBy: { sira: "asc" }, include: { urun: { select: { id: true, kod: true, ad: true, birim: true, tur: true, raf: true, barkod: true } } } },
        },
      })
    : null;
  if (!x) notFound();
  const acik = x.durum === "SAYILIYOR";
  const kor = acik && (await korSayimMi(k));
  const maliyet = maliyetGorur(k);
  const belgeli = x.satirlar.some((s) => s.beklenen !== null);
  const satirlar = x.satirlar.map((s) => {
    const g = { beklenen: s.beklenen === null ? null : Number(s.beklenen), gelen: Number(s.gelen), hasarli: Number(s.hasarli), hizmet: s.urun?.tur === "HIZMET" };
    return { s, ...g, ...kabulSatirDurumu(g, belgeli), alinmayan: teslimAlinmayan(g) };
  });
  const say = (d: string) => satirlar.filter((y) => y.durum === d).length;
  const hasarli = satirlar.filter((y) => y.hasarli > 0).length;
  const alinmayan = satirlar.filter((y) => y.alinmayan > 0);
  const farkTutari = alinmayan.reduce((t, y) => t + y.alinmayan * Number(y.s.birimFiyat ?? 0) * (1 + Number(y.s.kdvOrani ?? 0.2)), 0);
  const eksikIade = x.stokGiris?.iadeler.filter((y) => y.kalemler.some((z) => Number(z.alinmayan) > 0)) ?? [];
  const faturaBekliyor = x.durum === "TAMAMLANDI" && !x.stokGirisId && !x.bedelsiz;
  // eksikleri ayrı kabulle gelen malın faturası tektir: zincirdeki faturasız kabuller birlikte işlenir
  const zincir = [x.onceki && x.onceki.durum === "TAMAMLANDI" && !x.onceki.stokGirisId ? x.onceki.id : null, x.id, ...x.sonrakiler.filter((y) => y.durum === "TAMAMLANDI" && !y.stokGirisId).map((y) => y.id)].filter((y) => y !== null);
  const faturaVar = yetkiVar(k, "stok.giris") && !!x.faturaNo && !x.stokGirisId && satirlar.filter((y) => y.beklenen !== null).every((y) => y.s.birimFiyat !== null);
  const faturaTutari = satirlar.reduce((t, y) => t + (y.beklenen ?? 0) * Number(y.s.birimFiyat ?? 0) * (1 + Number(y.s.kdvOrani ?? 0.2)), 0);
  const etiketler = satirlar.filter((y) => y.kabul > 0 && y.s.urunId).map((y) => `u=${y.s.urunId}:${Math.ceil(y.kabul)}`).join("&");

  const siparisGelen = x.siparis && x.durum !== "IPTAL" && !kor ? await siparisGelenleri(db, [x.siparis.id]) : null;
  const karsilastirma = siparisGelen && x.siparis
    ? siparisKarsilastir(
        x.siparis.satirlar.map((s) => ({ id: s.id, urunId: s.urunId, ad: s.urun?.ad ?? s.ad, birim: s.birim, miktar: Number(s.miktar), gelenToplam: siparisGelen.get(s.id) ?? 0, birimFiyat: s.birimFiyat === null ? null : Number(s.birimFiyat) })),
        // sayarken eklenen ürün kabul tamamlanana kadar siparişe ürün numarasıyla eşlenir
        satirlar.filter((y) => y.durum !== "HIZMET").map((y) => ({ siparisSatiriId: y.s.siparisSatiriId ?? (acik && y.s.urunId ? x.siparis!.satirlar.find((s) => s.urunId === y.s.urunId)?.id ?? null : null), urunId: y.s.urunId, ad: y.s.urun?.ad ?? y.s.belgeAdi ?? "", birim: y.s.birim, kabul: y.kabul, faturaFiyati: x.kaynak === "E_FATURA" && y.s.birimFiyat !== null ? Number(y.s.birimFiyat) : null })),
        !acik,
      )
    : null;

  const urunIdler = satirlar.flatMap((y) => (y.s.urunId && (acik || y.kabul > 0) ? [y.s.urunId] : []));
  const bekleyen = x.durum === "IPTAL" ? [] : (await bekleyenMusteriler(db, { urunIdler, siparisSatirlari: acik ? x.siparis?.satirlar.map((s) => s.id) : [] })).filter((y) => (acik ? y.eksik > 0 : y.rafta > 0));

  const ozet = kor
    ? [`${satirlar.filter((y) => y.gelen > 0).length} kalem sayıldı`]
    : [`${satirlar.filter((y) => y.gelen > 0).length}${belgeli ? `/${satirlar.filter((y) => y.durum !== "HIZMET").length}` : ""} kalem sayıldı`, say("SAYILMADI") && acik ? `${say("SAYILMADI")} kalem sayılmadı` : "", say("EKSIK") ? `${say("EKSIK")} eksik` : "", say("FAZLA") ? `${say("FAZLA")} fazla` : "", belgeli && say("BELGEDE_YOK") ? `${say("BELGEDE_YOK")} belgede yok` : "", hasarli ? `${hasarli} hasarlı` : ""].filter(Boolean);

  return (
    <>
      <SayfaBaslik
        baslik={`Mal kabul ${x.belgeNo}`}
        aciklama={<><KabulEtiketi durum={x.durum} faturaBekliyor={faturaBekliyor} bedelsiz={x.bedelsiz} /> · {x.siparis && x.kaynak === "ELLE" ? "siparişten" : KAYNAK[x.kaynak]} · {x.acan}, {tarihSaat(x.olusturma)}</>}
        sag={
          <div className="flex flex-wrap items-center gap-3">
            {x.durum !== "IPTAL" && !x.stokGirisId && (acik || yetkiVar(k, "stok.kabulIptal")) && (
              <NedenPenceresi baslik="Mal kabulü iptal et" aciklama={acik ? "Sayım bırakılır, stok değişmez." : "Bu kabulle stoğa giren miktarlar stoktan geri çıkarılır."} eylem={kabulIptal.bind(null, x.id)} bitti="Mal kabul iptal edildi." dugme="İptal et" />
            )}
            {!acik && x.durum !== "IPTAL" && <a href={`/yazdir/kabul/${x.id}`} target="_blank" className="rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-zinc-50">Tutanağı yazdır</a>}
            {faturaBekliyor && yetkiVar(k, "stok.giris") && <BaglantiButon href={`/stok/giris/yeni?${zincir.map((y) => `kabul=${y}`).join("&")}`}>Faturasını işle</BaglantiButon>}
            {acik && yetkiVar(k, "stok.kabulTamamla") && (
              <KabulBitirPenceresi
                eylem={kabulBitir.bind(null, x.id)}
                ozet={ozet}
                farklar={kor ? null : satirlar.filter((y) => ["SAYILMADI", "EKSIK", "FAZLA", "BELGEDE_YOK"].includes(y.durum) || y.hasarli > 0).map((y) => ({ id: y.s.id, ad: y.s.urun?.ad ?? y.s.belgeAdi ?? "", beklenen: y.beklenen, gelen: y.gelen, hasarli: y.hasarli, kabul: y.kabul, birim: y.s.birim }))}
                yeniKart={satirlar.filter((y) => !y.s.urunId && (y.gelen > 0 || faturaVar)).length}
                fatura={faturaVar ? { no: x.faturaNo!, tutar: maliyet ? tl(faturaTutari) : null } : null}
                bedelsiz={x.bedelsiz || !!x.onceki?.stokGirisId}
              />
            )}
          </div>
        }
      />
      {x.durum === "IPTAL" && <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{x.iptalEden}, {tarihSaat(x.iptalZamani)}: {x.iptalNedeni}</p>}
      <Kart className="mb-4">
        <dl className="grid gap-4 text-sm md:grid-cols-5">
          <Bilgi ad="Tedarikçi">{yetkiVar(k, "cari.gor") ? <Link href={`/musteriler/${x.tedarikci.id}`} className="hover:underline">{x.tedarikci.unvan}</Link> : x.tedarikci.unvan}</Bilgi>
          <Bilgi ad="Geliş tarihi">{tarih(x.tarih)}</Bilgi>
          <Bilgi ad="İrsaliye no">{x.irsaliyeNo ?? "-"}</Bilgi>
          <Bilgi ad="Fatura">{x.stokGiris && yetkiVar(k, "stok.giris") ? <Link href={`/stok/giris/${x.stokGiris.id}`} className="underline">{x.stokGiris.faturaNo ?? `Giriş ${x.stokGiris.girisNo}`}</Link> : x.stokGiris ? x.stokGiris.faturaNo ?? "İşlendi" : x.bedelsiz ? "Bedelsiz" : x.faturaNo ? `${x.faturaNo} (işlenmedi)` : "Bekleniyor"}</Bilgi>
          <Bilgi ad="Teslim eden">{x.teslimEden ?? "-"}</Bilgi>
          {k.cokluDepo && <Bilgi ad="Depo">{x.depo.ad}</Bilgi>}
        </dl>
        {(x.not || x.onceki || x.tamamlayan || x.siparis) && (
          <div className="mt-3 space-y-1 text-sm text-zinc-600">
            {x.siparis && <p>Satın alma siparişi: {yetkiVar(k, "stok.siparis") ? <Link href={`/stok/siparis/${x.siparis.id}`} className="underline">{x.siparis.belgeNo}</Link> : x.siparis.belgeNo}</p>}
            {x.onceki && <p><Link href={`/stok/kabul/${x.onceki.id}`} className="underline">{x.onceki.belgeNo}</Link> kabulünün eksikleri</p>}
            {x.tamamlayan && <p>Tamamlayan: {x.tamamlayan}, {tarihSaat(x.tamamlanma)}</p>}
            {x.not && <p className="whitespace-pre-line">{x.not}</p>}
          </div>
        )}
      </Kart>

      {x.durum === "TAMAMLANDI" && alinmayan.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <span>
            {alinmayan.length} kalemde mal eksik ya da hasarlı geldi{maliyet && farkTutari > 0 ? `; KDV dahil karşılığı ${tl(farkTutari)}` : ""}.
            {x.sonrakiler.length ? <> Eksikler için <Link href={`/stok/kabul/${x.sonrakiler[0].id}`} className="underline">{x.sonrakiler[0].belgeNo}</Link> açıldı.</> : x.stokGirisId ? (eksikIade.length ? <> Tedarikçiye iade yapıldı: {eksikIade.map((y) => y.belgeNo).join(", ")}.</> : " Mal gelmeyecekse tedarikçiye iade edin, borcumuzdan düşülür.") : ""}
          </span>
          {!x.sonrakiler.length && !eksikIade.length && x.stokGirisId && yetkiVar(k, "alis.iade") && <BaglantiButon href={`/stok/giris/${x.stokGirisId}/iade?eksik=1`} className="border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50">Tedarikçiye iade et</BaglantiButon>}
          {!x.sonrakiler.length && !eksikIade.length && <EksikKabulButonu eylem={eksikKabulAc.bind(null, x.id)} />}
        </div>
      )}

      <BekleyenMusteriler
        l={bekleyen} kor={kor} baglanti={yetkiVar(k, "musteriSiparisi")} className="mb-4"
        baslik={acik ? "Bu malı bekleyen müşteri var" : "Müşterilere ayrılanlar"}
        aciklama={acik ? "Kabul tamamlanınca sağlam gelen mal sırayla bu müşterilere ayrılır. Rafa kaldırmadan kenara koyun." : "Bu ürünler müşterileri için bekliyor; başkasına satılmasın."}
      />
      {acik ? (
        <KabulSayim
          satirlar={satirlar.map((y): SayimSatiri => ({
            id: y.s.id, urunId: y.s.urunId, kod: y.s.urun?.kod ?? null, ad: y.s.urun?.ad ?? y.s.belgeAdi ?? "", belgeAdi: y.s.belgeAdi, birim: y.s.birim, raf: y.s.urun?.raf ?? null, hizmet: y.durum === "HIZMET",
            beklenen: kor ? null : y.beklenen, gelen: y.gelen, hasarli: y.hasarli, not: y.s.not ?? "", fark: kor ? 0 : y.fark, durum: kor && y.durum !== "HIZMET" ? (y.gelen > 0 ? "SAYILDI" : "SAYILMADI") : y.durum, silinir: y.beklenen === null && !kor,
          }))}
          belgeli={belgeli && !kor}
          kor={kor}
          ozet={ozet}
          okut={kabulOkut.bind(null, x.id)}
          tanit={barkodTanit.bind(null, x.id)}
          yaz={satirYaz.bind(null, x.id)}
          bagla={satirBagla.bind(null, x.id)}
          sil={satirSil.bind(null, x.id)}
          hepsiTam={kalaniTamSay.bind(null, x.id)}
        />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-sm text-zinc-600">
            <span>{ozet.join(" · ")}</span>
            {x.durum === "TAMAMLANDI" && etiketler && <Link href={`/stok/etiket?${etiketler}`} className="underline">Gelen adet kadar etiket bas</Link>}
          </div>
          <Tablo sagaYasli={["Beklenen", "Gelen", "Hasarlı", "Stoğa giren"]} basliklar={["#", "Kod", "Ürün", "Raf", ...(belgeli ? ["Beklenen"] : []), "Gelen", "Hasarlı", "Stoğa giren", "Durum", "Not"]} bos={!satirlar.length}>
            {satirlar.map((y) => {
              const [renk, ad] = KABUL_SATIR_AD[y.durum];
              return (
                <tr key={y.s.id}>
                  <Hucre>{y.s.sira}</Hucre>
                  <Hucre>{y.s.urun ? <Link href={`/stok/${y.s.urun.id}`} className="font-mono hover:underline">{y.s.urun.kod}</Link> : "-"}</Hucre>
                  <Hucre className="max-w-80 truncate">{y.s.urun?.ad ?? y.s.belgeAdi}</Hucre>
                  <Hucre>{y.s.urun?.raf ?? "-"}</Hucre>
                  {belgeli && <Hucre className="text-right tabular-nums">{y.beklenen === null ? "-" : miktar(y.beklenen)}</Hucre>}
                  <Hucre className="text-right tabular-nums">{miktar(y.gelen)}</Hucre>
                  <Hucre className={`text-right tabular-nums ${y.hasarli > 0 ? "text-red-700" : "text-zinc-400"}`}>{miktar(y.hasarli)}</Hucre>
                  <Hucre className="text-right font-medium tabular-nums">{x.durum === "IPTAL" || y.durum === "HIZMET" ? "-" : `${miktar(y.kabul)} ${y.s.birim}`}</Hucre>
                  <Hucre><Etiket renk={renk}>{ad}</Etiket></Hucre>
                  <Hucre className="max-w-64 truncate text-zinc-500">{y.s.not ?? ""}</Hucre>
                </tr>
              );
            })}
          </Tablo>
        </>
      )}
      {karsilastirma && <SiparisKarsilastirma satirlar={karsilastirma} siparisNo={x.siparis!.belgeNo} sayildi={!acik} fiyat={maliyet} />}
      <KayitGecmisi tablo="MalKabul" id={x.id} className="mt-6" />
    </>
  );
}

function Bilgi({ ad, children }: { ad: string; children: React.ReactNode }) {
  return <div><dt className="text-xs text-zinc-500">{ad}</dt><dd>{children}</dd></div>;
}
