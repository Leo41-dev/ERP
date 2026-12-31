import { ONAY_AD } from "@/lib/odemeOnayHesap";
import { FaturaBolumu } from "@/components/FaturaBolumu";
import { IsAkisiDugmesi } from "@/components/IsAkisiDugmesi";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DuzeltBagi } from "@/components/DuzeltBagi";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { SATIS_DURUM_RENK, islemZamani, satisDurumAd, tarih, tarihSaat, kimlikTelefon, telefonGoster, tl, yuzde } from "@/lib/bicim";
import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { db } from "@/lib/db";
import { aracKari } from "@/lib/aracKar";
import { GECERLI_E_IRSALIYE, resmiNo, sevkEdilebilir } from "@/lib/irsaliye";
import { perakendeMi } from "@/lib/satis/perakende";
import { KALEM_VERGI, kalemMaliyetleri, kalemVergisi } from "@/lib/rapor/kaynak/ortak";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { kendiDisi, yetkiVar } from "@/lib/yetki";
import { giderPusulasiOlur } from "@/lib/satis/giderPusulasi";
import { AlacaktanDus } from "@/components/AlacaktanDus";
import { mahsupToplami, satistanDusulebilir } from "@/lib/satis/mahsup";
import { satisKalani } from "@/lib/satis/iade";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { iadeIptal } from "./iade/eylem";
import { fisEngeli, fisSiniriOku } from "@/lib/satis/belge";
import { faturaGeriAl, faturaIsle, fisGeriAl, fisVerildi, satisIptal, teslimKontrolKaydet } from "../eylem";
import { FaturaFormu, FisVerildi, IptalFormu, TeslimKontrolFormu, VadeDegistir } from "./Islemler";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { gunTr } from "@/lib/dogrulama/teklif";
import { vadeDurumu } from "@/lib/satis/vade";
import { OdemeNotlari } from "@/components/OdemeNotlari";
import { satisinServisNotlari } from "@/lib/odemeOnay";
import { BelgeZinciri } from "@/components/BelgeZinciri";
import { DigerIslemler } from "@/components/DigerIslemler";

export default async function SatisDetay({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ iade?: string }> }) {
  const k = await yetkiIste("satis.gor", "satis.teslim");
  const id = Number((await params).id);
  const yeniIade = Number((await searchParams).iade) || null;
  const s = Number.isInteger(id)
    ? await db.satis.findUnique({
        where: { id },
        include: { cari: true, satici: true, kalemler: { orderBy: { id: "asc" }, include: { vergiler: KALEM_VERGI, urun: { select: { id: true, kod: true } }, arac: { include: { maliyetler: true } } } }, mahsuplar: { where: { iptalZamani: null }, orderBy: { id: "asc" } }, tahsilatlar: { orderBy: { tarih: "asc" }, include: { tanim: { select: { ad: true, yazarKasa: true } } } }, teslimKontrol: true, surec: { select: { saticiId: true } }, teklif: { select: { id: true, teklifNo: true, belgeNo: true } }, servis: { select: { id: true, servisNo: true, belgeNo: true } }, irsaliyeler: { where: { durum: "GECERLI" }, orderBy: { id: "asc" }, include: { eIrsaliyeler: GECERLI_E_IRSALIYE } }, iadeler: { orderBy: { tarih: "asc" }, include: { geriOdemeler: { include: { tanim: { select: { ad: true } } } }, kalemler: { include: { satisKalemi: true } } } } },
      })
    : null;
  const tutar = yetkiVar(k, "satis.gor");
  if (!s || (tutar ? kendiDisi(k, s.saticiId) : s.tur !== "ARAC")) notFound();
  const [aydinlatma, maddeler, belge] = await Promise.all([
    db.izinKaydi.count({ where: { cariId: s.cariId, tur: "AYDINLATMA" } }),
    db.kontrolMaddesi.findMany({ where: { aktif: true }, orderBy: { sira: "asc" } }),
    belgeAyarlari(),
  ]);
  const servisNotlari = await satisinServisNotlari(k, s.servis ? s.id : null);
  const yapilan = (s.teslimKontrol?.maddeler ?? []) as { ad: string; tamam: boolean }[];
  const teslimKarti = s.durum !== "IPTAL" && s.tur === "ARAC" && yetkiVar(k, "satis.teslim") && (
    <div id="kontrol" className="scroll-mt-28"><Kart baslik="Araç teslim ve son kontrol listesi (PDI)" className="mt-6" sag={s.teslimKontrol && <span className="text-xs text-zinc-500">{tarihSaat(s.teslimKontrol.tarih)}</span>}>
      <TeslimKontrolFormu
        eylem={teslimKontrolKaydet.bind(null, s.id)}
        kontrolEden={s.teslimKontrol?.kontrolEden ?? belge["belge.kontrolEden"]}
        maddeler={maddeler.map((m) => ({ id: m.id, ad: m.ad, tamam: yapilan.some((y) => y.ad === m.ad && y.tamam) }))}
      />
    </Kart></div>
  );
  // satışları görme yetkisi olmayan teslim personeli: müşteri, araç ve kontrol listesi; hiçbir tutar gönderilmez
  if (!tutar) {
    return (
      <>
        <SayfaBaslik
          baslik={`Araç teslimi ${belgeNoGoster(s.belgeNo, s.formNo)}`}
          aciklama={`${tarih(s.tarih)} · ${s.satici?.adSoyad ?? "-"}`}
          sag={<div className="flex items-center gap-2"><Etiket renk={SATIS_DURUM_RENK[s.durum]}>{satisDurumAd(s)}</Etiket><BaglantiButon href={`/yazdir/satis/${s.id}?belge=pdi`} target="_blank">PDI yazdır</BaglantiButon></div>}
        />
        <div className="grid gap-4 md:grid-cols-2">
          <Kart baslik="Müşteri"><p className="text-sm font-medium">{s.cari.unvan}</p><p className="mt-1 text-sm text-zinc-600">{telefonGoster(s.cari.telefon)}</p></Kart>
          <Kart baslik="Teslim edilecekler">
            <ul className="space-y-1 text-sm">{s.kalemler.map((x) => <li key={x.id}>{x.aciklama}{x.arac && <span className="ml-2 font-mono text-xs text-zinc-600">{x.arac.sase}</span>}</li>)}</ul>
            <p className="mt-2 text-xs text-zinc-500">Teslim tarihi {tarih(s.teslimTarihi)}{s.aksesuarlar ? ` · ${s.aksesuarlar}` : ""}</p>
          </Kart>
        </div>
        {teslimKarti}
      </>
    );
  }
  const mahsup = mahsupToplami(s.mahsuplar);
  const tahsil = mahsup + s.tahsilatlar.filter((x) => !x.iptalZamani).reduce((t, x) => t + Number(x.tutar) - Number(x.kurFarki), 0);
  const iadeler = s.iadeler.filter((x) => !x.iptalZamani);
  const iadeToplam = iadeler.reduce((t, x) => t + Number(x.tutar), 0);
  const iadeKesinti = iadeler.reduce((t, x) => t + Number(x.kesintiToplam), 0);
  const geriOdeme = iadeler.reduce((t, x) => t + x.geriOdemeler.reduce((a, g) => a + Number(g.tutar), 0), 0);
  // iptal edilen satıştan alacak kalmaz
  const kalan = s.durum === "IPTAL" ? 0 : satisKalani({ genelToplam: Number(s.genelToplam), iade: iadeToplam, tahsil, geriOdeme, kesinti: Number(s.kesintiToplam), iadeKesinti });
  const borcta = kalan >= 0.01 && (s.durum === "KAYITLI" || s.durum === "FATURALANDI");
  const alacak = borcta && yetkiVar(k, "tahsilat.al") ? Math.min(kalan, await satistanDusulebilir(s.cariId)) : 0;
  const iadeAlinir = yetkiVar(k, "satis.iade") && (s.durum === "FATURALANDI" || (s.durum === "KAYITLI" && s.tur !== "ARAC"));
  const sonIade = iadeler.find((x) => x.id === yeniIade);
  // kâr, raporlardaki gibi: araçta lib/aracKar, stok kartında vergisiz tutar − stok maliyeti; maliyeti bilinmeyen satır sayılmaz
  const karGoster = maliyetGorur(k) && s.durum !== "IPTAL" && !iadeToplam;
  const stokMaliyeti = karGoster ? await kalemMaliyetleri({ satisIdler: [s.id] }) : null;
  const karlar = karGoster
    ? s.kalemler.map((x) => {
        if (x.arac) return aracKari({ net: Number(x.tutar), kdvOrani: x.kdvOrani, maliyetler: x.arac.maliyetler })?.kar ?? null;
        const mal = stokMaliyeti!.get(`satis:${x.id}`) ?? 0;
        return mal > 0 ? kalemVergisi(x, Number(x.tutar)).matrah - mal : null;
      })
    : [];
  const bilinen = karlar.filter((x) => x !== null);
  const iadeAdet = new Map<number, number>();
  for (const y of iadeler.flatMap((x) => x.kalemler)) iadeAdet.set(y.satisKalemiId, (iadeAdet.get(y.satisKalemiId) ?? 0) + Number(y.miktar));
  const indirimVar = s.kalemler.some((x) => Number(x.iskontoOrani) > 0), kodVar = s.kalemler.some((x) => x.urun), karSutunu = bilinen.length > 0;
  const kayitli = s.durum === "KAYITLI";
  const fisNedeni = kayitli ? fisEngeli({ aracli: s.kalemler.some((x) => x.aracId), vkn: s.cari.vkn, tutar: Number(s.genelToplam), sinir: fisSiniriOku(belge["belge.fisSiniri"]) }) : null;
  const yazarKasali = s.tahsilatlar.some((t) => !t.iptalZamani && t.tanim.yazarKasa);
  const eFatura = await db.eBelge.findFirst({ where: { satisId: s.id }, orderBy: { id: "desc" }, select: { id: true, belgeNo: true, kilit: true } });
  const sase = s.kalemler.some((x) => x.arac);
  const sevkEder = yetkiVar(k, "irsaliye") && (kayitli || s.durum === "FATURALANDI") && !perakendeMi(s.cari) && !!(await sevkEdilebilir(db, s.id))?.kalemler.some((x) => x.kalan > 0);
  return (
    <>
      <SayfaBaslik
        baslik={`${s.tur === "SERVIS" ? "Servis satışı" : "Satış"} ${belgeNoGoster(s.belgeNo, s.formNo)}`}
        aciklama={<>{islemZamani(s.tarih)} · {s.satici?.adSoyad ?? "-"}{s.teklif && <> · <Link href={`/teklifler/${s.teklif.id}`} className="hover:underline">{belgeNoGoster(s.teklif.belgeNo, s.teklif.teklifNo)} numaralı tekliften</Link></>}{s.servis && <> · <Link href={`/servis/${s.servis.id}`} className="hover:underline">{belgeNoGoster(s.servis.belgeNo, s.servis.servisNo)} numaralı servis kaydından</Link></>}</>}
        sag={
          <div className="flex flex-wrap items-center gap-2">
            <Etiket renk={SATIS_DURUM_RENK[s.durum]}>{satisDurumAd(s)}</Etiket>
            {yetkiVar(k, "akis") && (s.surec ? yetkiVar(k, "akis.tumu") || s.surec.saticiId === k.id : s.tur === "ARAC" && kayitli) && <IsAkisiDugmesi tur="satis" id={s.id} surecId={s.surecId} />}
            {s.tur === "ARAC" ? <BaglantiButon href={`/yazdir/satis/${s.id}`} target="_blank">Satış formu ve PDI yazdır</BaglantiButon> : <BaglantiButon href={`/yazdir/fis/${s.id}`} target="_blank">Fişi yazdır</BaglantiButon>}
            <DigerIslemler islemler={[
              s.tur === "ARAC" && { ad: "Fişi yazdır", href: `/yazdir/fis/${s.id}`, yeniSekme: true },
              sevkEder && { ad: "İrsaliye hazırla", href: `/irsaliye/yeni?satis=${s.id}` },
              yetkiVar(k, "satis.hizli") && s.tur !== "SERVIS" && s.kalemler.some((x) => !x.arac) && { ad: "Tekrarla", href: `/satislar/yeni?tekrar=${s.id}` },
            ]} />
          </div>
        }
      />
      <BelgeZinciri
        adimlar={[
          ...(s.servis ? [{ ad: "Servis", deger: belgeNoGoster(s.servis.belgeNo, s.servis.servisNo), href: `/servis/${s.servis.id}` }] : []),
          ...(s.tur === "ARAC" || s.teklif ? [{ ad: "Teklif", deger: s.teklif ? belgeNoGoster(s.teklif.belgeNo, s.teklif.teklifNo) : "yok", href: s.teklif ? `/teklifler/${s.teklif.id}` : undefined, bos: !s.teklif }] : []),
          { ad: "Satış", deger: belgeNoGoster(s.belgeNo, s.formNo) },
          ...(s.irsaliyeler.length ? [{ ad: "İrsaliye", deger: s.irsaliyeler.map((x) => resmiNo(x) ?? x.belgeNo).join(", "), href: !yetkiVar(k, "irsaliye") ? undefined : s.irsaliyeler.length === 1 ? `/irsaliye/${s.irsaliyeler[0].id}` : `/irsaliye?durum=hepsi&satis=${s.id}` }] : []),
          s.fisTarihi ? { ad: "Fiş", deger: tarih(s.fisTarihi) } : { ad: "Fatura", deger: s.faturaNo ?? (s.durum === "FATURALANDI" ? "kesildi" : "kesilmedi"), bos: !s.faturaNo && s.durum !== "FATURALANDI" },
          (() => {
            const g = s.tahsilatlar.filter((x) => !x.iptalZamani);
            return { ad: "Tahsilat", deger: g.length ? `${g.length} makbuz · ${tl(tahsil)}` : mahsup ? `${tl(mahsup)} alacağından` : "yok", href: g.length ? `/yazdir/makbuz?id=${g.map((x) => x.id).join(",")}` : undefined, bos: !g.length && !mahsup, yeniSekme: true };
          })(),
          ...(iadeler.length ? [{ ad: "İade", deger: `${iadeler.map((x) => belgeNoGoster(x.belgeNo, x.iadeNo)).join(", ")} · ${tl(iadeToplam)}`, href: `/yazdir/iade/${iadeler[iadeler.length - 1].id}`, yeniSekme: true }] : []),
          { ad: "Kalan", deger: tl(kalan), bos: kalan < 0.01 },
        ]}
      />
      {sonIade && (
        <Kart className="mb-4 border-green-300 bg-green-50">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-green-800">İade {belgeNoGoster(sonIade.belgeNo, sonIade.iadeNo)} kaydedildi · {tl(sonIade.tutar)}</p>
            <div className="flex flex-wrap gap-2">
              <BaglantiButon href={`/yazdir/iade/${sonIade.id}`} target="_blank">İade belgesini yazdır</BaglantiButon>
              {giderPusulasiOlur(s.cari, sonIade) && <BaglantiButon href={`/yazdir/gider-pusulasi/${sonIade.id}`} target="_blank">Gider pusulası</BaglantiButon>}
            </div>
          </div>
        </Kart>
      )}
      <div className="esit grid gap-4 xl:grid-cols-[24rem_1fr]">
      <div className="grid gap-4 md:grid-cols-2 xl:flex xl:flex-col">
        <Kart baslik="Müşteri">
          <p className="text-sm font-medium"><Link href={`/musteriler/${s.cari.id}`} className="hover:underline">{s.cari.unvan}</Link></p>
          <p className="mt-1 text-sm text-zinc-600">{kimlikTelefon(s.cari)}</p>
          <p className="text-sm text-zinc-600">{[s.cari.acikAdres, [s.cari.ilce, s.cari.il].filter(Boolean).join("/")].filter(Boolean).join(" ")}</p>
          {s.tur === "ARAC" && s.durum !== "IPTAL" && !aydinlatma && (
            <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">KVKK aydınlatma kaydı yok.{yetkiVar(k, "izin.al") && yetkiVar(k, "cari.gor") && <Link href={`/izinler/al?cari=${s.cari.id}`} className="ml-1 font-medium underline">Şimdi al</Link>}</p>
          )}
        </Kart>
        <Kart baslik="Tutar">
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <dt className="text-zinc-500">Matrah</dt><dd>{tl(s.araToplam)}</dd>
            <dt className="text-zinc-500">ÖTV</dt><dd>{tl(s.otvToplam)}</dd>
            {Number(s.ekVergiToplam) > 0 && (<><dt className="text-zinc-500">Diğer vergiler</dt><dd>{tl(s.ekVergiToplam)}</dd></>)}
            <dt className="text-zinc-500">KDV</dt><dd>{tl(s.kdvToplam)}</dd>
            <dt className="font-medium">Toplam (vergiler dahil)</dt><dd className="font-medium">{tl(s.genelToplam)}</dd>
            {Number(s.kesintiToplam) > 0 && (<><dt className="text-zinc-500">Kesinti (stopaj, tevkifat)</dt><dd>−{tl(s.kesintiToplam)}</dd></>)}
            {iadeToplam > 0 && (<><dt className="text-zinc-500">İade</dt><dd>−{tl(iadeToplam)}</dd></>)}
            {borcta && (s.vade || yetkiVar(k, "tahsilat.yonet")) && (<><dt className="text-zinc-500">Vade</dt><dd>{s.vade && <span className={`mr-2 ${vadeDurumu(s).durum === "Vadesi geçti" ? "font-medium text-red-600" : ""}`}>{tarih(s.vade)}</span>}{yetkiVar(k, "tahsilat.yonet") && <VadeDegistir id={s.id} vade={s.vade?.toISOString().slice(0, 10) ?? ""} satisGunu={gunTr(s.tarih)} />}</dd></>)}
            {bilinen.length > 0 && (<><dt className="text-zinc-500">Kâr{bilinen.length < karlar.length && <span className="block text-xs">maliyeti bilinen satırlar</span>}</dt><dd>{tl(bilinen.reduce((t, x) => t + x, 0))}</dd></>)}
          </dl>
          {s.faturaNo && <p className="mt-2 text-xs text-zinc-500">Fatura {s.faturaNo} · {tarih(s.faturaTarihi)}{eFatura?.kilit && eFatura.belgeNo && <> · <a href={`/efatura/giden/${eFatura.id}/pdf`} target="_blank" className="underline">görüntüsü</a></>}</p>}
        </Kart>
        {yetkiVar(k, "satis.fatura") && s.durum === "FATURALANDI" && s.faturaTarihi && !s.fisTarihi && !s.eFaturaUuid && !eFatura?.kilit && !iadeler.length && (
          <Kart baslik="Fatura">
            <p className="text-sm">{s.faturaNo ?? "Numarasız"} · {tarih(s.faturaTarihi)}</p>
            <div className="mt-2"><NedenPenceresi baslik="Fatura kaydını kaldır" dugme="Fatura kaydını kaldır" aciklama="Numara yanlış yazıldıysa ya da başka satışa işlendiyse kullanın. Satış yeniden Fatura kesilecekler listesine düşer; doğru numarayı oradan yazar ya da satışı iptal edersiniz. Kesilmiş gerçek faturayı iptal etmez." eylem={faturaGeriAl.bind(null, s.id)} bitti="Fatura kaydı kaldırıldı; satış fatura bekliyor." /></div>
          </Kart>
        )}
        {yetkiVar(k, "satis.fatura") && (kayitli || eFatura) && (
          <Kart baslik="Fatura" sag={kayitli && <Link href={`/satislar/${s.id}/efatura`} className="text-sm text-zinc-600 hover:underline">E-fatura önizleme</Link>}>
            <FaturaBolumu kaynak={{ tur: "SATIS", id: s.id }} kesilebilir={kayitli} dugme="Fatura kes"><FaturaFormu eylem={faturaIsle.bind(null, s.id)} /></FaturaBolumu>
            {kayitli && !eFatura?.kilit && (!fisNedeni ? <FisVerildi eylem={fisVerildi.bind(null, s.id)} /> : yazarKasali && <p className="mt-3 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">Ödeme yazar kasadan alınmış ama bu satışa fiş yetmiyor. {fisNedeni}</p>)}
          </Kart>
        )}
        {s.fisTarihi && (
          <Kart baslik="KDV'li fiş">
            <p className="text-sm">{tarih(s.fisTarihi)}</p>
            <p className="mt-1 text-xs text-zinc-500">Fişi verildiği için fatura kesilmez.</p>
            {yetkiVar(k, "satis.fatura") && !iadeler.length && s.durum === "FATURALANDI" && (
              <div className="mt-2"><NedenPenceresi baslik="Fiş kaydını kaldır" dugme="Fiş kaydını kaldır" aciklama="Yanlış işaretlendiyse ya da müşteri sonradan fatura istediyse kullanın. Satış yeniden Fatura kesilecekler listesine düşer. Verilmiş fişin ne yapılacağını mali müşavirinize sorun; aynı satış iki kez vergilenmesin." eylem={fisGeriAl.bind(null, s.id)} bitti="Fiş kaydı kaldırıldı; satış fatura bekliyor." /></div>
            )}
          </Kart>
        )}
        {kayitli && (
          <>
            {!yetkiVar(k, "satis.fatura") && <Kart baslik="Fatura"><p className="text-sm text-zinc-600">Muhasebeden fatura bekleniyor. Kesilince satışın sahibine haber verilir.</p></Kart>}
            {yetkiVar(k, "satis.iptal") && !iadeler.length && <Kart baslik="İptal"><IptalFormu eylem={satisIptal.bind(null, s.id)} servisli={!!s.servis} irsaliyeli={s.irsaliyeler.some((x) => !x.satistan)} /></Kart>}
          </>
        )}
      </div>

      <div className="min-w-0">
      <h2 className="mb-2 text-sm font-semibold">Kalemler</h2>
      <Tablo basliklar={[...(kodVar ? ["Kod"] : []), "Açıklama", ...(sase ? ["Şase"] : []), "Adet", ...(iadeAdet.size ? ["İade edilen"] : []), "Birim fiyat", ...(indirimVar ? ["İndirim"] : []), "ÖTV", "KDV", "Tutar", ...(karSutunu ? ["Kâr"] : [])]} sagaYasli={["Birim fiyat", "Tutar", "Kâr"]}>
        {s.kalemler.map((x, i) => (
          <tr key={x.id}>
            {kodVar && <Hucre className="max-w-36 truncate" baslik={x.urun?.kod}>{x.urun ? yetkiVar(k, "stok.gor") ? <Link href={`/stok/${x.urun.id}`} className="font-mono text-xs hover:underline">{x.urun.kod}</Link> : <span className="font-mono text-xs">{x.urun.kod}</span> : "-"}</Hucre>}
            <Hucre className="max-w-64 truncate" baslik={x.aciklama}>{x.aciklama}</Hucre>
            {sase && <Hucre>{x.arac ? <Link href={`/araclar/${x.arac.id}`} className="font-mono hover:underline">{x.arac.sase}</Link> : "-"}</Hucre>}
            <Hucre>{Number(x.miktar).toLocaleString("tr-TR")}</Hucre>
            {iadeAdet.size > 0 && <Hucre>{iadeAdet.has(x.id) ? <span className="text-amber-700">{iadeAdet.get(x.id)!.toLocaleString("tr-TR")}</span> : "-"}</Hucre>}
            <Hucre className="text-right tabular-nums">{tl(Number(x.tutar) / (Number(x.miktar) || 1))}</Hucre>
            {indirimVar && <Hucre>{Number(x.iskontoOrani) ? yuzde(x.iskontoOrani) : "-"}</Hucre>}
            <Hucre>{yuzde(x.otvOrani)}</Hucre>
            <Hucre>{yuzde(x.kdvOrani)}</Hucre>
            <Hucre className="text-right tabular-nums">{tl(x.tutar)}</Hucre>
            {karSutunu && <Hucre className={`text-right tabular-nums ${(karlar[i] ?? 0) < 0 ? "text-red-700" : ""}`}>{karlar[i] === null ? "-" : tl(karlar[i])}</Hucre>}
          </tr>
        ))}
      </Tablo>

      <div className="mb-2 mt-6 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">
          Ödemeler · {tl(tahsil - geriOdeme)} / {tl(Number(s.genelToplam) - Number(s.kesintiToplam) - iadeToplam + iadeKesinti)}
          {s.durum !== "IPTAL" && kalan >= 0.01 && <span className="ml-2 text-amber-700">kalan {tl(kalan)}</span>}
          {s.durum !== "IPTAL" && kalan <= -0.01 && <span className="ml-2 text-red-700">müşteri alacaklı {tl(-kalan)}</span>}
        </h2>
        <div className="flex gap-4">
          {iadeAlinir && <Link href={`/satislar/${s.id}/iade`} className="text-sm text-zinc-600 hover:underline">İade al</Link>}
          {(s.durum === "KAYITLI" || s.durum === "FATURALANDI") && yetkiVar(k, "tahsilat.al") && <Link href={`/tahsilat/yeni?satis=${s.id}`} className="text-sm text-zinc-600 hover:underline">Tahsilat ekle</Link>}
        </div>
      </div>
      {servisNotlari.length > 0 && <div className="mb-2 rounded-md bg-amber-50 px-3 py-2"><p className="mb-1 text-xs font-semibold text-amber-900">Servisin ödeme notu</p><OdemeNotlari notlar={servisNotlari} /></div>}
      {alacak >= 0.01 && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-3 rounded-md bg-green-50 px-3 py-2 text-sm text-green-900">
          <p>Müşterinin bu satışa sayılabilecek <b>{tl(alacak)}</b> alacağı var (kapora, önceki ödeme).</p>
          <AlacaktanDus cariId={s.cariId} satisId={s.id} yazi="Bu satıştan düş" />
        </div>
      )}
      <Tablo basliklar={["Tarih", "Yöntem", "Tutar", "Taksit / vade", "Açıklama", "Kaydeden", ""]} bos={!s.tahsilatlar.length && !s.mahsuplar.length}>
        {s.tahsilatlar.map((t) => (
          <tr key={t.id} className={t.iptalZamani ? "text-zinc-400 line-through" : ""}>
            <Hucre>{tarih(t.tarih)}</Hucre><Hucre>{t.tanim.ad}</Hucre><Hucre>{tl(t.tutar)}</Hucre>
            <Hucre>{t.taksit ? `${t.taksit} taksit` : t.vade ? `vade ${tarih(t.vade)}${t.ciroTarihi ? " · ciro edildi" : ""}` : "-"}</Hucre><Hucre className="!whitespace-normal">{t.aciklama ?? "-"}</Hucre><Hucre>{t.kaydeden ?? "-"}{t.onay && !t.iptalZamani && <span className="ml-2"><Etiket renk={ONAY_AD[t.onay].renk}>{ONAY_AD[t.onay].ad}</Etiket></span>}</Hucre>
            <Hucre>{t.iptalZamani ? <span className="text-xs">İptal: {t.iptalNedeni}</span> : <Link href={`/yazdir/makbuz?id=${t.id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Makbuz</Link>}{!t.iptalZamani && s.durum !== "IPTAL" && yetkiVar(k, "tahsilat.duzelt") && <span className="ml-3"><DuzeltBagi href={`/tahsilat/${t.id}/duzelt`} /></span>}</Hucre>
          </tr>
        ))}
        {s.mahsuplar.map((m) => (
          <tr key={`m${m.id}`}>
            <Hucre>{tarih(m.tarih)}</Hucre><Hucre>Alacağından düşüldü</Hucre><Hucre>{tl(m.tutar)}</Hucre>
            <Hucre>-</Hucre><Hucre className="!whitespace-normal">Önceki ödemesinden; kasaya yeni para girmedi</Hucre><Hucre>{m.kaydeden}</Hucre>
            <Hucre>{m === s.mahsuplar[0] && s.durum !== "IPTAL" && yetkiVar(k, "tahsilat.al") && <AlacaktanDus geriAl satisId={s.id} yazi="Geri al" />}</Hucre>
          </tr>
        ))}
      </Tablo>

      {s.iadeler.length > 0 && (
        <>
          <h2 className="mb-2 mt-6 text-sm font-semibold">İadeler · {tl(iadeToplam)}</h2>
          <Tablo basliklar={["No", "Tarih", "Kalemler ve neden", "Tutar", "Geri ödeme", ""]}>
            {s.iadeler.map((x) => (
              <tr key={x.id} className={x.iptalZamani ? "text-zinc-400 line-through" : ""}>
                <Hucre>{belgeNoGoster(x.belgeNo, x.iadeNo)}</Hucre>
                <Hucre>{tarih(x.tarih)}<div className="text-xs text-zinc-500">{x.kaydeden}</div></Hucre>
                <Hucre className="max-w-64 truncate">{x.kalemler.map((y) => `${y.satisKalemi.aciklama}${Number(y.miktar) !== 1 ? ` x${Number(y.miktar).toLocaleString("tr-TR")}` : ""}`).join(", ")}<div className="truncate text-xs text-zinc-500">{x.neden}</div></Hucre>
                <Hucre>{tl(x.tutar)}</Hucre>
                <Hucre>{x.geriOdemeler.length ? x.geriOdemeler.map((g) => `${g.tanim.ad} ${tl(g.tutar)}`).join(", ") : "-"}</Hucre>
                <Hucre>
                  {x.iptalZamani ? <span className="text-xs">İptal: {x.iptalNedeni}</span> : (
                    <span className="grid justify-items-start gap-1">
                      <Link href={`/yazdir/iade/${x.id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Belge</Link>
                      {giderPusulasiOlur(s.cari, x) && <Link href={`/yazdir/gider-pusulasi/${x.id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Gider pusulası{x.giderPusulasiNo ? ` ${x.giderPusulasiNo}` : ""}</Link>}
                      {yetkiVar(k, "satis.iadeIptal") && !x.faturaNo && <NedenPenceresi baslik="İadeyi iptal et" aciklama={`Yanlış girilen iade için. Geri alınan mal stoktan çıkar, araç yeniden satılmış olur; müşterinin hesabı ve geri ödeme iadeden önceki haline döner. Kayıt silinmez.${x.giderPusulasiNo ? ` ${x.giderPusulasiNo} numaralı gider pusulasının iki nüshasına da "iptal" yazıp saklayın.` : ""}`} eylem={iadeIptal.bind(null, x.id)} bitti="İade iptal edildi." />}
                    </span>
                  )}
                </Hucre>
              </tr>
            ))}
          </Tablo>
        </>
      )}

      {(s.aksesuarlar || s.hizmetler || s.not || s.teslimTarihi) && (
        <Kart baslik="Teslim ve notlar" className="mt-6">
          <dl className="grid gap-2 text-sm md:grid-cols-2">
            <div><dt className="text-xs text-zinc-500">Teslim tarihi</dt><dd>{tarih(s.teslimTarihi)}</dd></div>
            <div><dt className="text-xs text-zinc-500">Aksesuarlar</dt><dd>{s.aksesuarlar ?? "-"}</dd></div>
            <div><dt className="text-xs text-zinc-500">Hizmetler</dt><dd>{s.hizmetler ?? "-"}</dd></div>
            <div><dt className="text-xs text-zinc-500">Not</dt><dd className="whitespace-pre-line">{s.not ?? "-"}</dd></div>
          </dl>
        </Kart>
      )}

      {teslimKarti}

      {s.durum === "IPTAL" && (
        <Kart baslik="İptal" className="mt-6"><p className="text-sm">{s.iptalNedeni} · {s.iptalEden} · {tarihSaat(s.iptalZamani)}</p></Kart>
      )}
      <KayitGecmisi tablo="Satis" id={s.id} className="mt-6" />
      </div>
      </div>
    </>
  );
}
