import { CariUyarisi } from "@/components/CariUyarisi";
import { FATURA_TUR_AD, acikFaturalar } from "@/lib/faturaKapama";
import { ServisGecmisi } from "@/components/ServisGecmisi";
import { IzinListesi } from "@/components/IzinListesi";
import { SilButonu } from "@/components/SilButonu";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { DuzeltBagi } from "@/components/DuzeltBagi";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { BakiyeTutari } from "@/components/BakiyeTutari";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { satisDurumAd, tarih, teklifDurum, telefonGoster, tl } from "@/lib/bicim";
import { izinleriBul, surecSuzgeci } from "@/lib/akis";
import { SUREC_DURUM_AD } from "@/lib/akisHesap";
import { cariEkstre } from "@/lib/cari";
import { cariGecmisi, type CariOlayi } from "@/lib/cariGecmis";
import { cihazlariBul } from "@/lib/cihaz";
import { cihazAdi } from "@/lib/cihazHesap";
import { perakendeMi } from "@/lib/satis/perakende";
import { db } from "@/lib/db";
import { dilimle, gunler, kes, listeAdresi, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { cariBakiyeGorur, yetkiIste } from "@/lib/oturum";
import { yalnizKendi, yetkiVar } from "@/lib/yetki";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { bugunTr, gunTr } from "@/lib/dogrulama/teklif";
import { cariRiski } from "@/lib/satis/risk";
import { limitDurumu } from "@/lib/satis/riskHesap";
import { benzerCiftler, eskiKartlar } from "@/lib/cariBirles";
import { EskiKartlar } from "./EskiKartlar";
import { Yetkililer } from "./Yetkililer";
import { AcilisBakiyesi } from "./AcilisBakiyesi";
import { DovizEkstresi, DovizKarti } from "./DovizHesabi";
import { cariDovizi } from "@/lib/doviz";
import { RiskLimiti } from "./RiskLimiti";
import { personelBakiyeleri } from "@/lib/personel";

/** Tarih süzgecinden önceki hareketlerin bakiyesi. belgeli: açıklamadan önce işlem sütunu da var */
function DevirSatiri({ tarih: gun, bakiye, belgeli, son }: { tarih: Date; bakiye: number; belgeli?: boolean; son?: boolean }) {
  return (
    <tr className="bg-zinc-50 italic">
      <Hucre>{tarih(gun)}</Hucre>
      {belgeli && <Hucre>{null}</Hucre>}
      <Hucre className="w-full min-w-40 max-w-0 truncate" baslik="Önceki dönemden devreden">Önceki dönemden devreden</Hucre>
      <Hucre>{null}</Hucre>
      <Hucre>{null}</Hucre>
      <Hucre className="text-right"><BakiyeTutari dar tutar={bakiye} /></Hucre>
      {son && <Hucre>{null}</Hucre>}
    </tr>
  );
}

export default async function MusteriDetay({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("cari.gor");
  const id = Number((await params).id);
  const p = await searchParams;
  const c = Number.isInteger(id)
    ? await db.cari.findUnique({
        where: { id },
      })
    : null;
  if (!c) notFound();
  if (c.birlestigiId) redirect(`/musteriler/${c.birlestigiId}?eski=${c.id}`);
  // yetkisi olmayana bakiye hiç hesaplanmaz; satış ve teklifler yetkisinin kapsadığı kadar listelenir
  const ekstre = cariBakiyeGorur(k) ? await cariEkstre(c.id) : null;
  const acilis = ekstre?.satirlar.find((x) => x.acilisCariId === c.id); // birleştirilen kartın açılışı ayrı satırdır, buradan düzeltilmez
  const bakiye = ekstre?.kapanis ?? 0;
  const borcFaturalari = bakiye < -0.004 || (ekstre && c.rol !== "MUSTERI") ? ((await acikFaturalar([c.id])).get(c.id)?.faturalar ?? []) : [];
  const limit = ekstre && c.riskLimiti !== null ? Number(c.riskLimiti) : null;
  const risk = limit === null ? 0 : await cariRiski(db, c.id);
  const limitDegisir = yetkiVar(k, "cari.limit") && c.rol !== "TEDARIKCI";
  const aralik = tarihKosulu(p);
  const ekstreSatirlari = [...(ekstre?.satirlar ?? [])].reverse().filter((h) => (!aralik?.gte || h.tarih >= aralik.gte) && (!aralik?.lt || h.tarih < aralik.lt));
  // iptalin karşı satırında tahsilat ya da hareket bağı yoktur; iptal edilmişin kendi satırında bağlantı açılınca nedeni yazılır
  const tahsilatDuzelt = yetkiVar(k, "tahsilat.duzelt"), finansDuzelt = yetkiVar(k, "finans.duzelt"), duzeltir = tahsilatDuzelt || finansDuzelt;
  const duzeltYolu = (h: (typeof ekstreSatirlari)[number]) =>
    h.tahsilatId && !h.tahsilat?.iptalZamani ? (tahsilatDuzelt ? `/tahsilat/${h.tahsilatId}/duzelt` : null) : finansDuzelt && h.hesapHareketiId ? `/finans/hareket/${h.hesapHareketiId}` : finansDuzelt && h.verilenEvrakId ? `/cek-senet/${h.verilenEvrakId}/duzelt` : null;
  // süzülen dönemden önceki bakiye: listenin son sayfasında, en altta
  const devir = ekstre && aralik?.gte ? { tarih: aralik.gte, bakiye: ekstre.satirlar.findLast((x) => x.tarih < aralik.gte!)?.bakiye ?? 0 } : null;
  const ekstreDilim = dilimle(ekstreSatirlari.length, p.sayfa);
  const kendi = { cariId: c.id, ...yalnizKendi(k) }, surecKosulu = { cariId: c.id, ...surecSuzgeci(k) };
  const satisGorur = yetkiVar(k, "satis.gor"), teklifGorur = yetkiVar(k, "teklif"), akisGorur = yetkiVar(k, "akis");
  const [satisAdet, teklifAdet, surecAdet] = await Promise.all([satisGorur ? db.satis.count({ where: kendi }) : 0, teklifGorur ? db.teklif.count({ where: kendi }) : 0, akisGorur ? db.surec.count({ where: surecKosulu }) : 0]);
  const satisDilim = dilimle(satisAdet, p.satis, 20), teklifDilim = dilimle(teklifAdet, p.teklif, 20), surecDilim = dilimle(surecAdet, p.gorusme, 10);
  const satislar = satisGorur ? await db.satis.findMany({ where: kendi, orderBy: [{ tarih: "desc" }, { id: "desc" }], skip: satisDilim.skip, take: satisDilim.take, include: { kalemler: { include: { arac: true } }, satici: true } }) : null;
  const teklifler = teklifGorur ? await db.teklif.findMany({ where: kendi, orderBy: [{ tarih: "desc" }, { id: "desc" }], skip: teklifDilim.skip, take: teklifDilim.take, include: { kalemler: { orderBy: { sira: "asc" }, select: { aciklama: true } } } }) : [];
  const izinler = yetkiVar(k, "izin.al") ? await izinleriBul({ cariId: c.id }) : null;
  const surecler = akisGorur ? await db.surec.findMany({ where: surecKosulu, orderBy: { id: "desc" }, skip: surecDilim.skip, take: surecDilim.take, include: { satici: { select: { adSoyad: true } } } }) : null;
  const servisGorur = yetkiVar(k, "servis.islem"), servisAdet = servisGorur ? await db.servisKaydi.count({ where: { cariId: c.id } }) : 0;
  const bolumler: [kod: string, ad: string, adet?: number][] = [["hepsi", "Tüm hareketler"], ...(satisGorur ? [["satis", "Satışlar", satisAdet] as [string, string, number]] : []), ...(servisGorur ? [["servis", "Servis", servisAdet] as [string, string, number]] : []), ...(teklifGorur ? [["teklif", "Teklifler", teklifAdet] as [string, string, number]] : []), ...(ekstre ? [["ekstre", "Cari ekstre"] as [string, string]] : [])];
  const bolum = bolumler.find(([x]) => x === p.bolum)?.[0] ?? "hepsi";
  const [gecmis, cihazlar] = await Promise.all([bolum === "hepsi" ? cariGecmisi(k, c.id, p, ekstre && new Map(ekstre.satirlar.map((x) => [x.id, x.bakiye]))) : null, servisGorur || yetkiVar(k, "arac.gor") ? cihazlariBul({ cariId: c.id }) : []]);
  const yol = `/musteriler/${c.id}`;
  // belge no işlemin altında: alacak, borç ve bakiye dar ekrana da sığar
  const no = (x: CariOlayi) => (x.href ? <Link href={x.href} target={x.yeniSekme ? "_blank" : undefined} className="font-medium hover:underline">{x.no}</Link> : x.no);
  // kişisel verileri tümüyle silinen kartta yeni işlem yapılmaz
  const kapali = c.kisiselKapsam === "TAM", perakende = perakendeMi(c);
  const birlestirir = yetkiVar(k, "cari.birlestir") && !kapali && !perakende;
  const [eskiler, benzerler, yetkililer] = await Promise.all([eskiKartlar(c.id), birlestirir ? benzerCiftler(c.id) : [], db.cariYetkili.findMany({ where: { cariId: c.id }, orderBy: { id: "asc" }, select: { id: true, ad: true, gorev: true, telefon: true, eposta: true } })]);
  // sağ sütun: kartta yapılabilen bütün işlemler, sık yapılandan seyreğe
  const islemler = [
    !kapali && yetkiVar(k, "satis.arac", "satis.hizli") && { ad: "Satış yap", href: perakende ? "/satislar/yeni" : `/satislar/yeni?cari=${c.id}` },
    !kapali && !perakende && servisGorur && { ad: "Servise al", href: `/servis/yeni?cari=${c.id}` },
    !kapali && !perakende && yetkiVar(k, "servis.randevu") && { ad: "Randevu ver", href: `/servis/randevu/yeni?cari=${c.id}` },
    !kapali && !perakende && teklifGorur && { ad: "Teklif ver", href: `/teklifler/yeni?cari=${c.id}` },
    !kapali && !perakende && yetkiVar(k, "musteriSiparisi") && { ad: "Sipariş al", href: `/musteri-siparis/yeni?cari=${c.id}` },
    !kapali && yetkiVar(k, "tahsilat.al") && { ad: "Tahsilat al", href: `/tahsilat/yeni?cari=${c.id}` },
    !kapali && yetkiVar(k, "finans.islem") && { ad: "Ödeme yap", href: `/finans/hareket?tur=CIKIS&cari=${c.id}${bakiye < -0.004 ? `&tutar=${Math.abs(bakiye).toFixed(2)}` : ""}` },
    !kapali && !perakende && yetkiVar(k, "finans.islem") && { ad: "Cari fişi", href: `/cari-fis/yeni?cari=${c.id}` },
    !kapali && yetkiVar(k, "cari.duzenle") && { ad: "Düzenle", href: `/musteriler/${c.id}/duzenle` },
    !kapali && !perakende && { ad: "Görev ekle", href: `/gorevler/yeni?cari=${c.id}`, kucuk: true },
    birlestirir && { ad: "Kart birleştir", href: `/musteriler/${c.id}/birlestir`, kucuk: true },
    yetkiVar(k, "kvkk.dokum") && { ad: "Kişisel veriler", href: `/musteriler/${c.id}/kisisel-veri`, kucuk: true },
  ].filter((x): x is { ad: string; href: string; kucuk?: boolean } => !!x);
  const kucukler = islemler.filter((x) => x.kucuk);
  const silinir = yetkiVar(k, "kayit.sil"), islemVar = islemler.length > 0 || silinir;
  // çalışanımızsa: iş bilgisi personeli, maaş hesabı yalnız maaşı görebilene; yetkisi olmayana hiç okunmaz
  const personel = yetkiVar(k, "personel.gor") ? await db.personel.findUnique({ where: { cariId: c.id }, select: { id: true, gorev: true, bolum: true, istenCikis: true } }) : null;
  const maasHesabi = personel && yetkiVar(k, "personel.maas") ? ((await personelBakiyeleri([personel.id])).get(personel.id) ?? 0) : null;
  const bilgi: [string, string][] = [
    ["TCKN / VKN", c.tckn ?? c.vkn ?? "-"],
    ["Vergi dairesi", c.vergiDairesi ?? "-"],
    ["Telefon", [c.telefon, c.telefon2].filter(Boolean).map(telefonGoster).join(", ") || "-"],
    ["E-posta", c.eposta ?? "-"],
    ["Adres", [c.acikAdres, [c.ilce, c.il].filter(Boolean).join("/")].filter(Boolean).join(" ") || "-"],
    ["Doğum tarihi", tarih(c.dogumTarihi)],
    ["KVKK aydınlatması", c.kvkkOnay ? "Yapıldı" : "Yapılmadı"],
    ...(c.rol !== "MUSTERI" && c.vadeGun !== null ? [["Alış faturası vadesi", `${c.vadeGun} gün`] as [string, string]] : []),
  ];
  const acilisGirer = !!ekstre && !kapali && yetkiVar(k, "finans.islem");
  const acilisBagi = acilisGirer && (
    <AcilisBakiyesi doviz={await cariDovizi(db, c.id)} cariId={c.id} tedarikci={c.rol === "TEDARIKCI"} bugun={bugunTr()}
      kayit={acilis ? { yon: acilis.borc ? "BORC" : "ALACAK", tutar: String(acilis.doviz ? Number(acilis.dovizBorc) || Number(acilis.dovizAlacak) : acilis.borc || acilis.alacak).replace(".", ","), tarih: gunTr(acilis.tarih), dovizle: !!acilis.doviz } : null} />
  );
  return (
    <>
      <SayfaBaslik baslik={c.unvan} aciklama={`Müşteri no ${c.id}`} sag={(personel || kapali) && <div className="flex gap-2">{personel && <Etiket renk="mavi">Personel</Etiket>}{kapali && <Etiket renk="gri">Kişisel verileri silindi · {tarih(c.kisiselSilme)}</Etiket>}</div>} />
      {eskiler.some((x) => String(x.id) === p.eski) && <p role="status" className="mb-4 rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900">Müşteri no {p.eski} bu kartla birleştirildi; kayıtları burada.</p>}
      {benzerler.length > 0 && (
        <p className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          Bu müşteriye benzer {benzerler.length === 1 ? "bir kart" : `${benzerler.length} kart`} daha var. <Link prefetch={false} href={benzerler.length === 1 ? `/musteriler/${c.id}/birlestir?diger=${benzerler[0].a.id === c.id ? benzerler[0].b.id : benzerler[0].a.id}` : `/musteriler/${c.id}/birlestir`} className="font-medium underline">Karşılaştır</Link>
        </p>
      )}
      <CariUyarisi metin={c.uyari} className="mb-4" />
      <div className={`esit grid gap-4 ${islemVar ? "xl:grid-cols-[20rem_minmax(0,1fr)_11rem] panelli:grid-cols-[17rem_minmax(0,1fr)] genis:grid-cols-[24rem_minmax(0,1fr)_13rem]" : "xl:grid-cols-[24rem_minmax(0,1fr)]"}`}>
      {islemVar && (
        <Kart baslik="İşlemler" className="xl:sticky xl:top-20 xl:order-last xl:self-start panelli:static panelli:order-first panelli:col-span-full">
          <div className="flex flex-wrap gap-2 xl:flex-col panelli:flex-row">
            {islemler.filter((x) => !x.kucuk).map((x) => <BaglantiButon key={x.ad} tur={x.ad === "Satış yap" ? "ana" : "ikincil"} href={x.href} className="justify-center">{x.ad}</BaglantiButon>)}
          </div>
          {kucukler.length > 0 && <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-zinc-100 pt-3 text-sm xl:flex-col xl:items-center panelli:flex-row">{kucukler.map((x) => <Link key={x.ad} href={x.href} className="text-zinc-600 hover:underline">{x.ad}</Link>)}</p>}
          {silinir && <div className="mt-3 flex flex-col"><SilButonu genis tur="cari" id={c.id} ad={c.unvan} /></div>}
        </Kart>
      )}
      <div className="space-y-4 xl:sticky xl:top-20 xl:self-start">
      {ekstre && <div className="grid grid-cols-2 gap-3">
        <Kart><p className="text-xs text-zinc-500">Toplam alacak</p><p className="mt-1 text-lg font-semibold">{tl(ekstre.satirlar.reduce((t, x) => t + x.alacak, 0))}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Toplam borç</p><p className="mt-1 text-lg font-semibold">{tl(ekstre.satirlar.reduce((t, x) => t + x.borc, 0))}</p></Kart>
        <Kart className="col-span-2">
          <p className="text-xs text-zinc-500">Bakiye</p>
          <p className={`mt-1 text-lg font-semibold ${bakiye > 0.004 ? "text-red-600" : bakiye < -0.004 ? "text-green-700" : ""}`}>
            {tl(Math.abs(bakiye))} {bakiye > 0.004 ? "borçlu" : bakiye < -0.004 ? "alacaklı" : ""}
          </p>
          {(limit !== null || limitDegisir) && (
            <div className="mt-3 flex items-start justify-between gap-3 border-t border-zinc-100 pt-3 text-sm">
              <div>
                <p><span className="text-zinc-500">Risk limiti</span> {limit === null ? "yok" : tl(limit)}</p>
                {limit !== null && <p className={`text-xs ${limitDurumu(limit, risk) === "Aşıldı" ? "font-medium text-red-600" : "text-zinc-500"}`}>{risk > limit ? `${tl(risk - limit)} aşıldı` : `${tl(limit - Math.max(0, risk))} daha açık hesap verilebilir`}{Math.abs(risk - bakiye) > 0.004 && ` · bekleyen senet ve çek ${tl(risk - bakiye)}`}</p>}
              </div>
              {limitDegisir && <RiskLimiti cariId={c.id} limit={limit} />}
            </div>
          )}
        </Kart>
      </div>}
      {borcFaturalari.length > 0 && (
        <Kart baslik="Ödenecek faturalar">
          <ul className="max-h-64 divide-y divide-zinc-100 overflow-y-auto text-sm">
            {borcFaturalari.map((x) => (
              <li key={x.anahtar} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
                <div className="min-w-0"><p className="truncate" title={x.no}>{x.no}</p><p className={`text-xs ${x.vade && x.vade < new Date(bugunTr()) ? "text-red-700" : "text-zinc-500"}`}>{x.vade ? `vade ${tarih(x.vade)}` : `${FATURA_TUR_AD[x.tur]}, ${tarih(x.tarih)}`}</p></div>
                <div className="shrink-0 text-right"><p className="tabular-nums">{tl(x.kalan)}</p>{!kapali && yetkiVar(k, "finans.islem") && <Link href={`/finans/hareket?tur=CIKIS&cari=${c.id}&fatura=${x.anahtar}`} className="text-xs text-blue-700 hover:underline">Öde</Link>}</div>
              </li>
            ))}
          </ul>
        </Kart>
      )}
      {ekstre && <DovizKarti k={k} cari={c} kapali={kapali} />}
      {personel && (
        <Kart baslik="Personel" sag={<Link href={`/personel/${personel.id}`} className="text-sm text-zinc-600 hover:underline">Personel kartı</Link>}>
          <p className="text-sm">{[personel.gorev, personel.bolum].filter(Boolean).join(" · ") || "Çalışanımız"}{personel.istenCikis && <span className="text-zinc-500"> · ayrılış {tarih(personel.istenCikis)}</span>}</p>
          {maasHesabi !== null && <p className="mt-2 text-sm"><span className="text-zinc-500">{maasHesabi < 0 ? "Personelde avans" : "Ödenecek maaş"}</span> <span className="font-medium tabular-nums">{tl(Math.abs(maasHesabi))}</span> <span className="text-xs text-zinc-500">cari bakiyeye dahil değil</span></p>}
        </Kart>
      )}
      <Kart baslik="Bilgiler">
        <dl className="grid gap-x-6 gap-y-3 text-sm md:grid-cols-2">
          {bilgi.map(([k, v]) => (
            <div key={k}><dt className="text-xs text-zinc-500">{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
        {c.not && <p className="mt-4 whitespace-pre-line text-sm text-zinc-600">{c.not}</p>}
      </Kart>
      {(c.tip === "KURUMSAL" || yetkililer.length > 0) && !perakende && <Yetkililer cariId={c.id} liste={yetkililer} duzenler={!kapali && yetkiVar(k, "cari.duzenle")} />}
      {cihazlar.length > 0 && (
        <Kart baslik="Araçları ve cihazları">
          <ul className="max-h-80 divide-y divide-zinc-100 overflow-y-auto text-sm">
            {cihazlar.map((x) => (
              <li key={x.anahtar} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="font-medium">{x.aracId && yetkiVar(k, "arac.gor") ? <Link href={`/araclar/${x.aracId}`} className="hover:underline">{cihazAdi(x)}</Link> : cihazAdi(x)}</p>
                  <p className="truncate font-mono text-xs text-zinc-500">{[x.seriNo, x.plaka].filter(Boolean).join(" · ")}</p>
                  <p className="text-xs text-zinc-500">{[x.garanti && `garanti ${tarih(new Date(x.garanti.bitis))}${x.garanti.gecerli ? "" : " bitti"}`, servisGorur && (x.sonServis ? `${x.servisSayisi} servis, son ${tarih(new Date(x.sonServis))}` : "servise gelmedi")].filter(Boolean).join(" · ")}</p>
                </div>
                {!kapali && !perakende && servisGorur && <Link href={`/servis/yeni?cari=${c.id}&cihaz=${x.anahtar}`} className="shrink-0 text-zinc-600 underline">Servise al</Link>}
              </li>
            ))}
          </ul>
        </Kart>
      )}
      {izinler && (
        <Kart baslik="KVKK ve izinler" sag={!kapali && <Link href={`/izinler/al?cari=${c.id}`} className="text-sm text-zinc-600 hover:underline">İzin al</Link>}><IzinListesi izinler={izinler} geriCekilir /></Kart>
      )}
      {surecler && (
        <Kart baslik="İş akışı" sag={!kapali && <Link href={`/akis/yeni?cari=${c.id}`} className="text-sm text-zinc-600 hover:underline">Yeni görüşme</Link>}>
          {surecler.length ? (
            <ul className="space-y-1.5 text-sm">{surecler.map((s) => <li key={s.id}><Link href={`/akis/${s.id}`} className="font-medium hover:underline">{s.ilgi ?? "Görüşme"}</Link> <span className="text-xs text-zinc-500">{tarih(s.olusturma)} · {SUREC_DURUM_AD[s.durum]}{s.satici && ` · ${s.satici.adSoyad}`}</span></li>)}</ul>
          ) : <p className="text-sm text-zinc-500">Süreç yok.</p>}
          <Sayfalar yol={yol} p={p} d={surecDilim} ad="gorusme" />
        </Kart>
      )}
      {eskiler.length > 0 && <EskiKartlar liste={eskiler} yetkili={birlestirir} />}
      </div>
      <div className="min-w-0">
      <nav aria-label="Müşterinin kayıtları" className="mb-4 flex flex-wrap gap-2">
        {bolumler.map(([kod, ad, adet]) => (
          <Link key={kod} href={listeAdresi(yol, { bolum: kod === "hepsi" ? "" : kod })} scroll={false} aria-current={bolum === kod ? "page" : undefined} className={`whitespace-nowrap rounded-md border px-3 py-2 text-sm ${bolum === kod ? "border-marka bg-marka text-white" : "border-zinc-300 bg-white hover:bg-zinc-50"}`}>{ad}{adet !== undefined && ` (${adet.toLocaleString("tr-TR")})`}</Link>
        ))}
      </nav>

      {bolum === "hepsi" && <>
        <SuzgecFormu yol={yol} p={p} suz={[]} tarih="Tarih" className="mb-3" />
        <ListeOzeti d={gecmis!.d} birim="kayıt" />
        <Tablo basliklar={["Tarih", "İşlem", "Ayrıntı", ...(ekstre ? ["Alacak", "Borç", "Bakiye"] : ["Tutar"])]} sagaYasli={["Alacak", "Borç", "Bakiye", "Tutar"]} bos={!gecmis!.liste.length && !devir && (p.bas || p.bit ? "Bu günlerde işlem yok." : <>Henüz işlem yok.{acilisGirer && <> Eski defterinizden kalan borcu ya da alacağı varsa {acilisBagi}.</>}</>)}>
          {gecmis!.liste.map((x) => (
            <tr key={x.id} className="hover:bg-zinc-50">
              <Hucre>{tarih(x.tarih)}</Hucre>
              <Hucre className="font-medium">{x.tur}{x.no !== "-" && <span className="block text-xs font-normal text-zinc-600">{no(x)}</span>}</Hucre>
              <Hucre className="w-full min-w-40 max-w-0" baslik={x.ozet}><div className="flex items-center gap-2"><span className="truncate">{x.ozet || "-"}</span>{x.durum && <span className="shrink-0"><Etiket renk={x.durum.renk}>{x.durum.ad}</Etiket></span>}</div></Hucre>
              {ekstre ? <>
                <Hucre className="text-right tabular-nums">{x.cari?.alacak ? tl(x.cari.alacak) : ""}</Hucre>
                <Hucre className="text-right tabular-nums">{x.cari?.borc ? tl(x.cari.borc) : ""}</Hucre>
                <Hucre className="text-right">{x.cari && <BakiyeTutari dar tutar={x.cari.bakiye} />}</Hucre>
              </> : <Hucre className="text-right tabular-nums">{x.tutar == null ? "" : tl(x.tutar)}</Hucre>}
            </tr>
          ))}
          {devir && gecmis!.d.sayfa === gecmis!.d.sayfaSayisi && <DevirSatiri {...devir} belgeli />}
        </Tablo>
        <Sayfalar yol={yol} p={p} d={gecmis!.d} />
      </>}

      {bolum === "satis" && satislar && <>
      <ListeOzeti d={satisDilim} birim="satış" />
      <Tablo basliklar={["Form no", "Tarih", "Araç / ürün", "Tutar", "Durum", "Satıcı"]} bos={!satislar.length}>
        {satislar.map((s) => (
          <tr key={s.id} className="hover:bg-zinc-50">
            <Hucre><Link href={`/satislar/${s.id}`} className="font-medium hover:underline">{belgeNoGoster(s.belgeNo, s.formNo)}</Link></Hucre>
            <Hucre>{tarih(s.tarih)}</Hucre>
            <Hucre className="max-w-96 truncate">{s.kalemler.map((k) => (k.arac ? `${k.aciklama} (${k.arac.sase})` : k.aciklama)).join(", ")}</Hucre>
            <Hucre>{tl(s.genelToplam)}</Hucre>
            <Hucre><Etiket renk={s.durum === "IPTAL" ? "kirmizi" : s.durum === "FATURALANDI" ? "yesil" : "sari"}>{satisDurumAd(s)}</Etiket></Hucre>
            <Hucre>{s.satici?.adSoyad ?? "-"}</Hucre>
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol={yol} p={p} d={satisDilim} ad="satis" />
      </>}

      {bolum === "teklif" && (
        <>
          <ListeOzeti d={teklifDilim} birim="teklif" />
          <Tablo basliklar={["No", "Tarih", "Kalemler", "Tutar", "Durum"]} bos={!teklifler.length}>
            {teklifler.map((t) => {
              const d = teklifDurum(t);
              return (
                <tr key={t.id}>
                  <Hucre><Link href={`/teklifler/${t.id}`} className="font-medium hover:underline">{belgeNoGoster(t.belgeNo, t.teklifNo)}</Link></Hucre>
                  <Hucre>{tarih(t.tarih)}</Hucre>
                  <Hucre className="max-w-72 truncate">{t.kalemler.map((x) => x.aciklama).join(", ")}</Hucre>
                  <Hucre>{tl(t.genelToplam)}</Hucre>
                  <Hucre><Etiket renk={d.renk}>{d.ad}</Etiket></Hucre>
                </tr>
              );
            })}
          </Tablo>
          <Sayfalar yol={yol} p={p} d={teklifDilim} ad="teklif" />
        </>
      )}

      {bolum === "servis" && !servisAdet && <p className="tablo rounded-xl border border-zinc-200 bg-white p-6 text-center text-sm text-zinc-500">Bu müşterinin servis kaydı yok.</p>}
      {bolum === "servis" && <ServisGecmisi cariId={c.id} yol={yol} p={p} />}

      {bolum === "ekstre" && ekstre && <>
      <div id="ekstre" className="mb-2 flex scroll-mt-24 flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">Cari ekstre</h2>
        <div className="flex flex-wrap items-center gap-4">
          <SuzgecFormu yol={yol} p={p} suz={[]} koru={["bolum"]} tarih="Tarih" capa="ekstre" className="" />
          {acilisBagi}
        </div>
      </div>
      <ListeOzeti d={ekstreDilim} birim="hareket">
        <span className="flex gap-4">
          <Link href={`/yazdir/mutabakat?id=${c.id}`} target="_blank" className="text-zinc-600 hover:underline">Mutabakat mektubu</Link>
          <Link href={listeAdresi(`/yazdir/ekstre/${c.id}`, { basla: gunler(p).bas, bitis: gunler(p).bit })} target="_blank" className="text-zinc-600 hover:underline">Ekstreyi yazdır</Link>
        </span>
      </ListeOzeti>
      <Tablo basliklar={["Tarih", "Açıklama", "Alacak", "Borç", "Bakiye", ...(duzeltir ? [""] : [])]} sagaYasli={["Alacak", "Borç", "Bakiye"]} bos={!ekstreSatirlari.length && !devir}>
        {kes(ekstreSatirlari, ekstreDilim).map((h) => (
          <tr key={h.id}>
            <Hucre>{tarih(h.tarih)}</Hucre>
            <Hucre className="w-full min-w-40 max-w-0 truncate" baslik={h.aciklama ?? undefined}>{h.satis ? <Link href={`/satislar/${h.satis.id}`} className="hover:underline">{h.aciklama}</Link> : h.aciklama}{h.vade && <span className="text-xs text-zinc-500"> · vade {tarih(h.vade)}</span>}</Hucre>
            <Hucre className="text-right tabular-nums">{h.alacak ? tl(h.alacak) : ""}</Hucre>
            <Hucre className="text-right tabular-nums">{h.borc ? tl(h.borc) : ""}</Hucre>
            <Hucre className="text-right"><BakiyeTutari dar tutar={h.bakiye} /></Hucre>
            {duzeltir && <Hucre><DuzeltBagi href={duzeltYolu(h)} /></Hucre>}
          </tr>
        ))}
        {devir && ekstreDilim.sayfa === ekstreDilim.sayfaSayisi && <DevirSatiri {...devir} son={duzeltir} />}
      </Tablo>
      <Sayfalar yol={yol} p={p} d={ekstreDilim} capa="ekstre" />
      <DovizEkstresi k={k} cariId={c.id} />
      </>}
      <KayitGecmisi tablo="Cari" id={c.id} className="mt-6" />
      </div>
      </div>
    </>
  );
}
