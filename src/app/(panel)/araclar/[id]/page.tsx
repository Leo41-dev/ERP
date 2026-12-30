import { aracKari, otvMasrafiEksik } from "@/lib/aracKar";
import { iadeEdildi, kalemIadeleri } from "@/lib/rapor/kaynak/ortak";
import { ServisGecmisi } from "@/components/ServisGecmisi";
import { CariBagi } from "@/components/CariBagi";
import { SilButonu } from "@/components/SilButonu";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { BaglantiButon, Buton, Etiket, Hucre, Kart, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { ARAC_DURUM_AD, KONDISYON_AD, satisDurumAd, TESCIL_AD, tarih, tarihSaat, telefonGoster, tl, yuzde } from "@/lib/bicim";
import { MALIYET_TURLERI } from "@/lib/dogrulama/arac";
import { db } from "@/lib/db";
import type { Suzgecler } from "@/lib/liste";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { kendiDisi, yetkiVar } from "@/lib/yetki";
import { konumDegistir } from "../eylem";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { DigerIslemler } from "@/components/DigerIslemler";

const MALIYET_AD = Object.fromEntries(MALIYET_TURLERI);

export default async function AracDetay({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("arac.gor");
  const id = Number((await params).id);
  const a = Number.isInteger(id)
    ? await db.arac.findUnique({
        where: { id },
        include: {
          model: { include: { marka: true, tip: true } },
          konum: true,
          tedarikci: true,
          maliyetler: true,
          transferler: { orderBy: { tarih: "desc" }, include: { eskiKonum: true, yeniKonum: true } },
          kalemler: { include: { satis: { include: { cari: true, iadeler: { where: { iptalZamani: null }, select: { tutar: true, kalemler: { select: { satisKalemiId: true, tutar: true, miktar: true } } } } } } } },
          garanti: true,
          alisIadeleri: { where: { iade: { iptalZamani: null } }, select: { iade: { select: { id: true, belgeNo: true, tarih: true } } } },
          alisKalemi: { include: { fatura: { select: { id: true, iptalZamani: true } } } },
        },
      })
    : null;
  if (!a) notFound();
  const konumlar = await db.konum.findMany({ where: { aktif: true }, orderBy: { ad: "asc" } });
  const maliyet = maliyetGorur(k);
  const alis = maliyet || yetkiVar(k, "arac.yonet");
  // satış geçmişi yalnız görebildiği satışlarla; satış yetkisi yoksa hiç gösterilmez
  const satislar = yetkiVar(k, "satis.gor") ? a.kalemler.filter((x) => !kendiDisi(k, x.satis.saticiId)) : null;
  // aracın şimdiki sahibi: iptal edilmemiş ve geri gelmemiş son satışın müşterisi. Servis de aracın kimin olduğunu bilmelidir.
  const sonSatis = a.durum === "STOKTA" || a.durum === "IADE" ? undefined : a.kalemler.filter((x) => x.satis.durum !== "IPTAL" && !iadeEdildi(x, kalemIadeleri(x.satis.iadeler).get(x.id))).sort((x, y) => y.satis.tarih.getTime() - x.satis.tarih.getTime())[0]?.satis;
  const sahibi = sonSatis && (yetkiVar(k, "servis.islem") || satislar?.some((x) => x.satisId === sonSatis.id)) ? sonSatis.cari : null;
  const toplamMaliyet = a.maliyetler.reduce((t, m) => t + Number(m.tutar), 0);
  const borc = a.alisKalemi && !a.alisKalemi.fatura.iptalZamani ? a.alisKalemi : null;
  const satilir = a.durum === "STOKTA" && yetkiVar(k, "satis.arac"), serviseAlinir = a.durum !== "IADE" && yetkiVar(k, "servis.islem");
  const beklenen = maliyet && a.satisFiyati && a.durum === "STOKTA" ? aracKari({ net: Number(a.satisFiyati), kdvOrani: a.kdvOrani ?? 0.2, maliyetler: a.maliyetler }) : null;
  const bilgi: [string, ReactNode][] = [
    ...(sahibi ? [["Sahibi", <CariBagi key="sahibi" id={sahibi.id} unvan={sahibi.unvan} className="font-medium" />], ["Sahibinin telefonu", telefonGoster(sahibi.telefon)]] as [string, ReactNode][] : []),
    ["Marka / model", a.model ? `${a.model.marka.ad} ${[a.model.model, a.model.altModel].filter(Boolean).join(" ")}` : "-"],
    ["Tip", a.model?.tip?.ad ?? "-"],
    ["Model yılı / renk", `${a.yil ?? "-"} / ${a.renk ?? "-"}`],
    ["Motor no", a.motorNo ?? "-"],
    ["Kondisyon", KONDISYON_AD[a.kondisyon]],
    ["Geliş tarihi", tarih(a.gelisTarihi)],
    ...(alis ? [["Tedarikçi", a.tedarikci ? <CariBagi key="tedarikci" id={a.tedarikci.id} unvan={a.tedarikci.unvan} /> : "-"], ["Alış fatura no", a.alisFaturaNo ?? "-"]] as [string, ReactNode][] : []),
    ["KDV / ÖTV", `${yuzde(a.kdvOrani)} / ${yuzde(a.otvOrani)}`],
    ["Satış fiyatı (vergiler dahil)", a.satisFiyati ? <b key="fiyat">{tl(a.satisFiyati)}</b> : "Girilmemiş"],
    ["Tescil", `${TESCIL_AD[a.tescilDurum]}${a.plaka ? ` · ${a.plaka}` : ""}`],
    ["Garanti", a.garanti ? `${tarih(a.garanti.baslangic)} – ${tarih(a.garanti.bitis)}` : "-"],
  ];
  return (
    <>
      <SayfaBaslik
        baslik={a.sase}
        aciklama={`${ARAC_DURUM_AD[a.durum]} · ${a.konum?.ad ?? "konum yok"}`}
        sag={
          <div className="flex flex-wrap justify-end gap-2">
            {satilir && <BaglantiButon href={`/satislar/yeni?arac=${a.id}`}>Satış yap</BaglantiButon>}
            {serviseAlinir && !satilir && <BaglantiButon href={`/servis/yeni?arac=${a.id}`}>Servise al</BaglantiButon>}
            {yetkiVar(k, "arac.yonet") && <BaglantiButon tur="ikincil" href={`/araclar/${a.id}/duzenle`}>Düzenle</BaglantiButon>}
            <DigerIslemler islemler={[
              serviseAlinir && satilir && { ad: "Servise al", href: `/servis/yeni?arac=${a.id}` },
              a.durum !== "IADE" && yetkiVar(k, "servis.randevu") && { ad: "Randevu ver", href: `/servis/randevu/yeni?arac=${a.id}` },
              { ad: "QR etiket", href: `/yazdir/etiket?id=${a.id}`, yeniSekme: true },
              a.durum === "STOKTA" && !!a.tedarikciId && yetkiVar(k, "arac.iade") && { ad: "Tedarikçiye iade", href: `/araclar/alis-iade/yeni?arac=${a.id}` },
            ]}>
              {yetkiVar(k, "kayit.sil") && <SilButonu liste tur="arac" id={a.id} ad={a.sase} />}
            </DigerIslemler>
          </div>
        }
      />
      {a.alisIadeleri.map(({ iade: i }) => (
        <p key={i.id} className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{a.durum === "IADE" ? `Bu araç ${tarih(i.tarih)} tarihinde tedarikçiye iade edildi: ` : `Bu araç ${tarih(i.tarih)} tarihinde tedarikçiye iade edilmiş, sonra yeniden alınmıştır: `}{yetkiVar(k, "arac.iade") ? <Link href={`/araclar/alis-iade/${i.id}`} className="font-medium underline">{i.belgeNo}</Link> : i.belgeNo}</p>
      ))}
      <div className="esit grid gap-4 xl:grid-cols-[28rem_1fr]">
      <div className="space-y-4">
        <Kart baslik="Bilgiler">
          <dl className="grid gap-x-6 gap-y-3 text-sm md:grid-cols-2">
            {bilgi.map(([x, y]) => <div key={x}><dt className="text-xs text-zinc-500">{x}</dt><dd>{y}</dd></div>)}
            {alis && a.tedarikci && (
              <div><dt className="text-xs text-zinc-500">Tedarikçi borcu</dt><dd>{borc ? <Link href={`/araclar/alis/${borc.fatura.id}`} className="underline">{maliyet ? `${tl(borc.tutar)} yazıldı` : "Yazıldı"}</Link> : "Yazılmadı"}</dd></div>
            )}
          </dl>
          {a.not && <p className="mt-4 whitespace-pre-line text-sm text-zinc-600">{a.not}</p>}
        </Kart>
        <Kart baslik="Konum">
          {yetkiVar(k, "arac.konum") && <form action={konumDegistir.bind(null, a.id)} className="flex gap-2">
            <Secim name="konumId" defaultValue={a.konumId ?? ""}>
              {konumlar.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
            </Secim>
            <Buton tur="ikincil">Taşı</Buton>
          </form>}
          <ul className="mt-3 space-y-1 text-xs text-zinc-600">
            {a.transferler.map((t) => (
              <li key={t.id}>{tarihSaat(t.tarih)} · {t.eskiKonum?.ad ?? "-"} → {t.yeniKonum.ad}{t.yapan ? ` · ${t.yapan}` : ""}</li>
            ))}
          </ul>
        </Kart>
      </div>
      <div className="min-w-0">
      {maliyet && (
        <Kart baslik="Maliyet" className="mb-6" sag={<span className="text-sm font-semibold">{tl(toplamMaliyet)}</span>}>
          <dl className="grid gap-3 text-sm md:grid-cols-4">
            {a.maliyetler.map((m) => <div key={m.id}><dt className="text-xs text-zinc-500">{MALIYET_AD[m.tur]}</dt><dd>{tl(m.tutar)}</dd></div>)}
          </dl>
          {!a.maliyetler.length && <p className="text-sm text-zinc-500">Maliyet girilmemiş.</p>}
          {beklenen && <p className="mt-3 text-sm">Satış fiyatından satılırsa kâr: <b className={beklenen.kar < 0 ? "text-red-700" : ""}>{tl(beklenen.kar)}</b> <span className="text-zinc-500">(KDV hariç)</span></p>}
          {otvMasrafiEksik(a) && (
            <p className="mt-3 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">
              ÖTV masrafı girilmemiş. Alış tutarı ÖTV hariçse satıştaki ÖTV kâr gibi görünür.{yetkiVar(k, "arac.yonet") && <Link href={`/araclar/${a.id}/duzenle`} className="ml-1 font-medium underline">ÖTV&apos;yi gir</Link>}
            </p>
          )}
        </Kart>
      )}
      {satislar && <>
      <h2 className="mb-2 text-sm font-semibold">Satış geçmişi</h2>
      <Tablo basliklar={["Form no", "Tarih", "Müşteri", "Tutar", "Durum", ...(maliyet ? ["Kâr"] : [])]} bos={!satislar.length}>
        {satislar.map((x) => {
          const { satis: s, tutar, kdvOrani } = x;
          // panodaki gibi: iade edilen tutar satış sayılmaz, araç geri geldiyse yalnız kesinti kârdır
          const iade = kalemIadeleri(s.iadeler).get(x.id);
          const net = Number(tutar) - (iade?.tutar ?? 0);
          const kar = s.durum === "IPTAL" || net < 0.01 ? null : aracKari({ net, kdvOrani, maliyetler: a.maliyetler, geldi: iadeEdildi(x, iade) });
          return (
          <tr key={s.id}>
            <Hucre><Link href={`/satislar/${s.id}`} className="font-medium hover:underline">{belgeNoGoster(s.belgeNo, s.formNo)}</Link></Hucre>
            <Hucre>{tarih(s.tarih)}</Hucre>
            <Hucre className="max-w-64 truncate" baslik={s.cari.unvan}><CariBagi id={s.cariId} unvan={s.cari.unvan} /></Hucre>
            <Hucre>{tl(tutar)}</Hucre>
            <Hucre><Etiket renk={s.durum === "IPTAL" ? "kirmizi" : "gri"}>{satisDurumAd(s)}</Etiket></Hucre>
            {maliyet && <Hucre>{tl(kar?.kar)}</Hucre>}
          </tr>
          );
        })}
      </Tablo>
      </>}
      <ServisGecmisi aracId={a.id} seriNo={a.sase} yol={`/araclar/${a.id}`} p={await searchParams} />
      <KayitGecmisi tablo="Arac" id={a.id} className="mt-6" />
      </div>
      </div>
    </>
  );
}
