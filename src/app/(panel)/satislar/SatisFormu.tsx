"use client";
import { indirimli, indirimOku, toplamaEsitle } from "@/lib/satis/indirim";
import { DovizSecimi } from "@/components/DovizSecimi";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { CariSecici, type CariBulunan } from "@/components/CariSecici";
import { useIsKaydedildi } from "@/components/acikIsBaglami";
import { sifirlamadan } from "@/components/form";
import { OdemeSatirlari, yeniOdeme, type Odeme } from "@/components/OdemeSatirlari";
import { SatisBelgesi } from "@/components/SatisBelgesi";
import { Alan, Buton, Girdi, HataKutusu, Kart, MetinAlani, Secim } from "@/components/ui";
import { UrunSecici, type UrunBulunan } from "@/components/UrunSecici";
import { DepoAlani } from "@/components/DepoAlani";
import type { DepoSecimi } from "@/lib/depo";
import { depodaki } from "@/lib/depoHesap";
import { yuzde } from "@/lib/bicim";
import type { OdemeHesaplari } from "@/lib/finans";
import { anahtar, para, sayi } from "@/lib/normalize";
import { aracKari } from "@/lib/aracKar";
import { fisEngeli } from "@/lib/satis/belge";
import { kalemHesapla } from "@/lib/satis/hesap";
import { TASLAK_KUTULARI, taslakDolu, yarimAnahtari, type SatisTaslagi } from "@/lib/satis/bekleyen";
import { secenekli } from "@/lib/vergi";
import { vergiEtiketi } from "@/lib/vergiHesap";
import { satisBeklet } from "./bekletEylem";
import { yarimSatisSahibi } from "./yeni/yarimKanal";
import { musteriBul, satirBilgisi, satisKaydet, type FormMusterisi, type SatirBilgisi } from "./eylem";

export type SatisAraci = { id: number; modelId: number | null; sase: string; ad: string; kdv: string; otv: string; fiyat: string };
/** Tek satır tipi: araç satırında arac ve modelId (tekliften gelen model), diğerlerinde urun ya da serbest ad */
export type IlkKalem = { tur: "ARAC" | "URUN"; aracId?: string; modelId?: number | null; modelAd?: string; urun?: UrunBulunan | null; aciklama?: string; miktar?: string; fiyat?: string; indirim?: string; kdv?: string; otv?: string; tekliften?: boolean };
type Kalem = { anahtar: number; tur: "ARAC" | "URUN"; aracId: string; modelId: number | null; modelAd: string; aciklama: string; miktar: string; fiyat: string; indirim: string; kdv: string; otv: string; tekliften: boolean; urun: UrunBulunan | null };

const tl = (n: number) => n.toLocaleString("tr-TR", { style: "currency", currency: "TRY" });
const virgul = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 2, useGrouping: false });
const yeniKalem = (x: Partial<IlkKalem> = {}): Kalem => ({
  anahtar: Date.now() + Math.random(), tur: "URUN", aracId: "", modelId: null, modelAd: "", aciklama: "", miktar: "1", fiyat: "", indirim: "", kdv: "0.2", tekliften: false, urun: null, ...x, otv: x.otv ?? (x.tur === "ARAC" ? "" : "0"),
});
/** Satırın indirimi düşülmüş birim fiyatı */
const netFiyat = (k: Kalem) => indirimli(sayi(k.fiyat) ?? 0, indirimOku(k.indirim) ?? 0);
/** Enter satışı kaydetmez, sonraki kutuya geçer. Ürün kutusunda geçmez: orada Enter seçer ya da barkod okuyucudan gelir. */
const sonrakineGec = (e: React.KeyboardEvent<HTMLFormElement>) => {
  const kutu = e.target;
  if (e.key !== "Enter" || e.ctrlKey || !(kutu instanceof HTMLInputElement)) return;
  if (e.defaultPrevented || kutu.name === "kalem_aciklama") return e.preventDefault();
  e.preventDefault();
  const l = [...e.currentTarget.querySelectorAll<HTMLElement>("input:not([type=hidden]):not([readonly]):not(:disabled), select:not(:disabled), textarea")].filter((x) => x.offsetParent && x.tabIndex >= 0);
  l[l.indexOf(kutu) + 1]?.focus();
};
const KAR_ANAHTARI = "satis.karGoster";
const SUTUNLAR = "md:grid-cols-[minmax(0,1fr)_4.5rem_8.5rem_6rem_5.5rem_7.5rem_3.5rem]";

export function SatisFormu({ araclar, aracSatar, urunSatar, otvOranlari, kdvOranlari, hesaplar, firmalar, fisSiniri, ilkKalemler, ilkMusteri, ilkAlanlar, teklif, surec, ilkNot, ilkAksesuar, gecmisGirer, bugun, depolar, irsaliyeler, maliyetGorur, bekleyen, kullaniciId }: {
  /** Beklemeden dönülen satış; kaydedilince bekleyenlerden düşer */
  bekleyen?: { id: number; taslak: SatisTaslagi } | null; kullaniciId: number;
  maliyetGorur: boolean;
  depolar?: DepoSecimi | null; // birden fazla depo açıksa malın çıkacağı depo
  araclar: SatisAraci[]; aracSatar: boolean; urunSatar: boolean; otvOranlari: string[]; kdvOranlari: string[]; hesaplar: OdemeHesaplari; firmalar: { id: number; unvan: string; varsayilan: boolean }[]; fisSiniri: number | null;
  ilkKalemler: IlkKalem[]; ilkMusteri: FormMusterisi | null; ilkAlanlar: Record<string, string>; teklif?: { id: number; no: string }; surec?: { id: number; ad: string }; ilkNot?: string; ilkAksesuar?: string; gecmisGirer: boolean; bugun: string; irsaliyeler?: { id: number; no: string }[];
}) {
  const [durum, gonder, bekliyor] = useActionState(satisKaydet, undefined);
  const router = useRouter();
  const h = durum?.hatalar ?? {};
  const [kalemler, setKalemler] = useState<Kalem[]>(() => (ilkKalemler.length ? ilkKalemler : [{ tur: urunSatar ? "URUN" : "ARAC" } as IlkKalem]).map(yeniKalem));
  const aracli = kalemler.some((k) => k.tur === "ARAC");
  const [odemeler, setOdemeler] = useState<Odeme[]>(() => (bekleyen?.taslak.odemeler.length ? bekleyen.taslak.odemeler.map((o) => ({ ...yeniOdeme(), ...o })) : [yeniOdeme()]));
  const [tutarElle, setTutarElle] = useState(bekleyen?.taslak.tutarElle ?? false);
  const [satisGunu, setSatisGunu] = useState(gecmisGirer ? bekleyen?.taslak.satisGunu ?? "" : "");
  const [dovizli, setDovizli] = useState(false);
  const [depoId, setDepoId] = useState(depolar?.depolar.find((d) => d.id === bekleyen?.taslak.depoId)?.id ?? depolar?.secili);
  const kutu = bekleyen?.taslak.kutular ?? {};

  /* ---- müşteri ---- */
  const [musteri, setMusteri] = useState<FormMusterisi | null>(ilkMusteri);
  const [alanlar, setAlanlar] = useState<Record<string, string>>(() => ({ ...ilkAlanlar, ...doluDegerler(ilkMusteri) }));
  const [seciciAnahtar, setSeciciAnahtar] = useState(0);
  const [detay, setDetay] = useState(false);
  const istek = useRef(0);
  const musteriKur = (m: FormMusterisi | null) => {
    setAlanlar((a) => ({ ...a, ...Object.fromEntries((musteri?.dolu ?? []).map((x) => [x, ""])), ...doluDegerler(m) }));
    setMusteri(m);
  };
  const musteriSec = async (c: CariBulunan | null) => {
    const no = ++istek.current;
    if (!c) return musteriKur(null);
    const m = await musteriBul({ id: c.id });
    if (no === istek.current) musteriKur(m);
  };
  const kimliktenBul = async () => {
    if (musteri || !/^\d{10,11}$/.test((alanlar.kimlikNo ?? "").replace(/\D/g, ""))) return;
    const no = ++istek.current;
    const m = await musteriBul({ kimlik: alanlar.kimlikNo });
    if (m && no === istek.current) { musteriKur(m); setSeciciAnahtar((x) => x + 1); }
  };
  const musteriAlani = (ad: string, etiket: string, ek: React.ComponentProps<"input"> = {}, sinif = "", gerekli = false) => {
    const kilitli = !!musteri?.dolu.includes(ad);
    return (
      <Alan etiket={`${etiket}${gerekli ? " *" : ""}`} hata={h[ad]} className={sinif}>
        <Girdi {...ek} name={ad} value={alanlar[ad] ?? ""} readOnly={kilitli} placeholder={kilitli ? "müşteri kartında kayıtlı" : ek.placeholder} title={kilitli ? "Müşteri kartından gelir; oradan değiştirilir" : undefined}
          onChange={(e) => setAlanlar((a) => ({ ...a, [ad]: e.target.value }))} className={`${ek.className ?? ""} ${kilitli ? "!bg-zinc-100 text-zinc-600" : ""}`} />
      </Alan>
    );
  };
  const detayAcik = aracli || detay || ["eposta", "il", "ilce", "acikAdres", "dogumTarihi"].some((a) => h[a]);

  /* ---- satırlar ---- */
  const hesap = kalemHesapla(
    kalemler.map((k) => ({ anahtar: k.anahtar, aciklama: k.aciklama, miktar: k.tur === "ARAC" ? 1 : sayi(k.miktar) ?? 0, birimFiyat: netFiyat(k), kdvOrani: Number(k.kdv), otvOrani: k.urun ? k.urun.otvOrani : Number(k.otv) || 0, ekler: k.urun?.ekVergiler ?? [] })).filter((k) => k.miktar > 0 && k.birimFiyat > 0),
  );
  /* ---- indirim: anlaşılan toplam ya da yüzde, satır fiyatlarına dağıtılır ---- */
  const [indirim, setIndirim] = useState<{ tip: "TOPLAM" | "YUZDE"; deger: string } | null>(null);
  const indirimUygula = () => {
    const n = sayi(indirim?.deger), l = kalemler.map((k) => ({ anahtar: k.anahtar, miktar: k.tur === "ARAC" ? 1 : sayi(k.miktar) ?? 0, birimFiyat: netFiyat(k) })).filter((k) => k.miktar > 0 && k.birimFiyat > 0);
    const hedef = n === null ? 0 : indirim!.tip === "TOPLAM" ? n : para(hesap.genelToplam * (1 - n / 100));
    if (!(hedef > 0) || !l.length) return;
    const f = new Map(toplamaEsitle(l, hedef).map((x, i) => [l[i].anahtar, x]));
    setKalemler((a) => a.map((k) => (f.has(k.anahtar) ? { ...k, fiyat: virgul(f.get(k.anahtar)!), indirim: "" } : k)));
    setIndirim(null);
  };
  const guncelle = (a: number, d: Partial<Kalem>) => setKalemler((l) => l.map((k) => (k.anahtar === a ? { ...k, ...d } : k)));
  const bosSatirli = (l: Kalem[]) => (urunSatar && l.every((k) => k.tur === "ARAC" ? k.aracId : k.aciklama) ? [...l, yeniKalem()] : l);
  const aracDegerleri = (k: Kalem, a: SatisAraci | undefined): Partial<Kalem> => ({
    tur: "ARAC", urun: null, aciklama: "", miktar: "1", aracId: a ? String(a.id) : "",
    // tekliften gelen satırda fiyat ve vergi oranları tekliften kalır
    // fiyat aracın kartından; önceki aracın kart fiyatı yeni araçta kalmaz, elle yazılan kalır
    ...(a && !k.tekliften ? { kdv: a.kdv, otv: a.otv, indirim: "", fiyat: a.fiyat || (k.aracId && k.fiyat === araclar.find((x) => String(x.id) === k.aracId)?.fiyat ? "" : k.fiyat) } : a && !k.otv ? { otv: a.otv } : {}),
  });
  // Seçim yapılınca bilgiler karttan gelir; aynı ürün başka satırdaysa onun adedi artar. Boş satır kalmayınca yenisi açılır,
  // barkod okuyucuyla arka arkaya okutulabilir.
  const satirSec = (a: number, u: UrunBulunan) =>
    setKalemler((l) => {
      if (u.tur === "ARAC") return bosSatirli(l.map((k) => (k.anahtar === a ? { ...k, ...aracDegerleri(k, araclar.find((x) => x.id === u.id)) } : k)));
      const diger = l.find((k) => k.urun?.id === u.id && k.anahtar !== a);
      return bosSatirli(diger
        ? l.map((k) => (k === diger ? { ...k, miktar: String((sayi(k.miktar) ?? 0) + 1).replace(".", ",") } : k.anahtar === a ? { ...k, aciklama: "", urun: null } : k))
        : l.map((k) => (k.anahtar === a ? { ...k, urun: u, aciklama: u.ad, indirim: k.tekliften ? k.indirim : "", fiyat: k.tekliften && k.fiyat ? k.fiyat : u.satisFiyati ? virgul(u.satisFiyati) : k.fiyat, kdv: String(u.kdvOrani), otv: String(u.otvOrani) } : k)));
    });
  const secilenler = kalemler.map((k) => k.aracId).filter(Boolean);
  /** Şase, marka, model, renk ya da araç etiketindeki QR ile stoktaki araç */
  const aracAra = (q: string): UrunBulunan[] => {
    if (!aracSatar) return [];
    const qr = /araclar\W+(\d+)\W*$/i.exec(q)?.[1];
    const kelimeler = q.split(/\s+/).map(anahtar).filter(Boolean);
    return araclar
      .filter((a) => !secilenler.includes(String(a.id)) && (qr ? String(a.id) === qr : kelimeler.length > 0 && kelimeler.every((w) => anahtar(`${a.sase} ${a.ad}`).includes(w))))
      .slice(0, 8)
      .map((a) => ({ id: a.id, kod: a.sase, ad: a.ad, birim: "Adet", tur: "ARAC", miktar: 1, satisFiyati: sayi(a.fiyat), kdvOrani: Number(a.kdv), otvOrani: Number(a.otv) || 0, barkod: qr ? q : null }));
  };
  const aracSecenekleri = (liste: SatisAraci[], secili: string) => liste.map((a) => (
    <option key={a.id} value={a.id} disabled={String(a.id) !== secili && secilenler.includes(String(a.id))}>{a.sase} · {a.ad}</option>
  ));

  /* ---- satır altı bilgisi: müşteriye son fiyat, yetkisi olana maliyet ve kâr (müşteri ekranı görebilir, kâr isteyince açılır) ---- */
  const [bilgi, setBilgi] = useState<SatirBilgisi | null>(null);
  const [karGoster, setKarGoster] = useState(false);
  useEffect(() => { setKarGoster(maliyetGorur && localStorage.getItem(KAR_ANAHTARI) === "1"); }, [maliyetGorur]);
  const urunIdler = [...new Set(kalemler.flatMap((k) => (k.urun ? [k.urun.id] : [])))].sort((a, b) => a - b).join(",");
  const cariId = musteri?.id ?? null, aracIdler = secilenler.join(",");
  useEffect(() => {
    if (!(cariId && urunIdler) && !(maliyetGorur && (urunIdler || aracIdler))) return setBilgi(null);
    let gecerli = true;
    const no = (s: string) => (s ? s.split(",").map(Number) : []);
    satirBilgisi({ cariId, urunler: no(urunIdler), araclar: no(aracIdler) }).then((b) => { if (gecerli) setBilgi(b); }, () => {});
    return () => { gecerli = false; };
  }, [cariId, urunIdler, aracIdler, maliyetGorur]);
  /** Satırın KDV hariç kârı; maliyeti bilinmiyorsa null */
  const satirKari = (k: Kalem): number | null => {
    const s = hesap.satirlar.find((x) => x.anahtar === k.anahtar);
    if (!s || !bilgi) return null;
    if (k.tur === "ARAC") return aracKari({ net: s.tutar, kdvOrani: s.kdvOrani, maliyetler: bilgi.aracMaliyet[Number(k.aracId)] ?? [] })?.kar ?? null;
    const m = k.urun ? bilgi.maliyet[k.urun.id] : 0;
    return m ? para(s.matrah - m * s.miktar) : null;
  };
  const karlar = karGoster ? kalemler.filter((k) => hesap.satirlar.some((x) => x.anahtar === k.anahtar)).map(satirKari) : [];
  const bilinenKar = karlar.filter((x) => x !== null);

  /* ---- ödeme: araçsız satışta tek ödeme satırı, yöntemi seçilince toplamı izler; araçta alınan tutar elle yazılır ---- */
  const beklenen = hesap.tahsilEdilecek; // stopaj ve tevkifat alıcıda kalır
  const [mahsupSec, setMahsupSec] = useState(true);
  const alacak = mahsupSec && !dovizli ? musteri?.alacak ?? 0 : 0; // müşterinin bizde duran, satışa sayılmamış parası
  const izler = odemeler.length === 1 && !tutarElle && !aracli;
  const odemeListesi = izler ? [{ ...odemeler[0], tutar: odemeler[0].yontem && beklenen - alacak >= 0.01 ? virgul(para(beklenen - alacak)) : "" }] : odemeler;
  const vkn = /^\d{10}$/.test((alanlar.kimlikNo ?? "").replace(/\D/g, "")) ? alanlar.kimlikNo : null;
  const fisEngel = durum?.fisEngel ?? fisEngeli({ aracli, vkn, tutar: hesap.genelToplam, sinir: fisSiniri });
  const odemeToplam = para(odemeListesi.reduce((t, o) => t + (sayi(o.tutar) ?? 0), 0));
  const dusulen = para(Math.min(alacak, Math.max(0, beklenen - odemeToplam)));
  const kalan = para(beklenen - odemeToplam - dusulen);
  const odemeGuncelle = (a: number, d: Partial<Odeme>) => {
    if (d.tutar !== undefined) setTutarElle(true);
    setOdemeler(odemeListesi.map((o) => (o.anahtar === a ? { ...o, ...d } : o)));
  };
  const kalaniYaz = () => {
    setTutarElle(true);
    const bos = odemeListesi.find((o) => !o.tutar.trim());
    setOdemeler(bos ? odemeListesi.map((o) => (o === bos ? { ...o, tutar: virgul(kalan) } : o)) : [...odemeListesi, yeniOdeme(virgul(kalan))]);
  };

  /* ---- satışı bekletme; yarım kalan satış tarayıcıda da durur (elektrik kesilir, ekran kapanırsa geri gelir) ---- */
  const form = useRef<HTMLFormElement>(null);
  const degisti = useRef(false);
  const bekler = !teklif && !surec && !irsaliyeler; // bunlar zaten kendi kaydından yeniden açılır
  const taslak = (): SatisTaslagi => {
    const f = form.current ? new FormData(form.current) : null;
    return {
      kalemler: kalemler.map((k) => ({ tur: k.tur, aracId: k.aracId, urunId: k.urun?.id ?? null, modelId: k.modelId, modelAd: k.modelAd, aciklama: k.aciklama, miktar: k.miktar, fiyat: k.fiyat, indirim: k.indirim, kdv: k.kdv, otv: k.otv })),
      odemeler: odemeler.map((o) => ({ yontem: o.yontem, tutar: o.tutar, taksit: o.taksit, vade: o.vade, aciklama: o.aciklama, hesap: o.hesap ?? "", evrakNo: o.evrakNo ?? "", banka: o.banka ?? "", kesideci: o.kesideci ?? "" })),
      tutarElle, satisGunu, depoId: depoId ?? null, cariId,
      // müşteri kartındaki bilgi karttan yeniden okunur, burada yalnız elle yazılan durur
      alanlar: Object.fromEntries(Object.entries(alanlar).filter(([a, d]) => d && !musteri?.dolu.includes(a))),
      kutular: Object.fromEntries(TASLAK_KUTULARI.map((a) => [a, String(f?.get(a) ?? "")])),
    };
  };
  const sonTaslak = useRef(taslak);
  useEffect(() => { sonTaslak.current = taslak; });
  const tutar = hesap.genelToplam, sonTutar = useRef(tutar);
  useEffect(() => { sonTutar.current = tutar; });
  useEffect(() => {
    if (!bekler) return;
    const yer = yarimAnahtari(kullaniciId);
    let son = "";
    const yaz = () => {
      const t = sonTaslak.current(), metin = JSON.stringify(t);
      if (metin === son || !degisti.current) return;
      son = metin;
      if (taslakDolu(t)) localStorage.setItem(yer, JSON.stringify({ zaman: Date.now(), taslak: t, tutar: sonTutar.current, bekleyenId: bekleyen?.id }));
      else localStorage.removeItem(yer);
    };
    const t = setInterval(yaz, 2000);
    return () => clearInterval(t);
  }, [bekler, kullaniciId, bekleyen?.id]);
  const kaydedildi = useIsKaydedildi();
  // bu satış açıkken başka satış ekranı "yarım kalan satış" diye aynısını önermesin
  useEffect(() => yarimSatisSahibi(() => degisti.current && taslakDolu(sonTaslak.current())), []);
  const [bekletiliyor, bekletBasla] = useTransition();
  const [bekletHata, setBekletHata] = useState("");
  const beklet = () => bekletBasla(async () => {
    const son = await satisBeklet({ id: bekleyen?.id, taslak: taslak(), tutar: hesap.genelToplam });
    if ("hata" in son) return setBekletHata(son.hata);
    degisti.current = false;
    localStorage.removeItem(yarimAnahtari(kullaniciId));
    kaydedildi();
    router.push(`/satislar/yeni?bekletildi=${son.id}`);
  });

  return (
    <form
      ref={form}
      onInput={() => { degisti.current = true; }}
      onSubmit={sifirlamadan(gonder)}
      onKeyDown={sonrakineGec}
      className="space-y-4"
    >
      {bekleyen && <input type="hidden" name="bekleyenId" value={bekleyen.id} />}
      {teklif && <p className="rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-900"><input type="hidden" name="teklifId" value={teklif.id} />{teklif.no} numaralı teklif satışa dönüştürülüyor; müşteri, kalemler ve fiyatlar aktarıldı.</p>}
      {irsaliyeler && <p className="rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-900">{irsaliyeler.map((x) => <input key={x.id} type="hidden" name="irsaliyeId" value={x.id} />)}{irsaliyeler.map((x) => x.no).join(", ")} numaralı irsaliye satışa çevriliyor. Mal irsaliyede stoktan düştü, yeniden düşmez. Miktarı azaltır ya da satırı silerseniz o mal geri gelmiş sayılır ve stoğa girer.</p>}
      {surec && <p className="rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-900"><input type="hidden" name="surecId" value={surec.id} />{surec.ad} ile yürüyen iş akışından. Satış kaydedilince süreç kendiliğinden ilerler.</p>}

      <div className="esit grid gap-4 xl:grid-cols-[minmax(0,1fr)_27rem]">
        <div className="min-w-0 space-y-4">
          <Kart baslik="Müşteri" sag={<span className="text-xs text-zinc-500">{aracli ? "Araç satışında * işaretli bilgiler zorunlu" : "Boş bırakılırsa perakende müşteri"}</span>}>
            <div className="grid gap-3 md:grid-cols-4">
              <CariSecici key={seciciAnahtar} etiket="Kayıtlı müşteri ara" ilk={musteri ? { id: musteri.id, unvan: musteri.degerler.unvan, telefon: null, uyari: musteri.uyari } : null} onSec={musteriSec} />
              {musteriAlani("unvan", "Ad soyad / ünvan", { className: "uppercase" }, "", aracli)}
              {musteriAlani("telefon", "Telefon", { inputMode: "tel", placeholder: "5xx xxx xx xx" }, "", aracli)}
              {musteriAlani("kimlikNo", "TCKN / VKN", { inputMode: "numeric", onBlur: kimliktenBul }, "", aracli)}
            </div>
            {!detayAcik && <button type="button" onClick={() => setDetay(true)} className="mt-2 text-xs text-zinc-600 underline hover:text-zinc-900">Adres ve fatura bilgilerini de gir</button>}
            <div className={detayAcik ? "mt-3 grid gap-3 md:grid-cols-4" : "hidden"}>
              {musteriAlani("il", "İl", {}, "", aracli)}
              {musteriAlani("ilce", "İlçe", {}, "", aracli)}
              {musteriAlani("acikAdres", "Açık adres", { placeholder: "Mahalle, sokak, no" }, "md:col-span-2", aracli)}
              {musteriAlani("eposta", "E-posta", { type: "email" })}
              {musteriAlani("vergiDairesi", "Vergi dairesi (kurumsal)")}
              {musteriAlani("tckkSeriNo", "TCKK seri no")}
              {musteriAlani("dogumTarihi", "Doğum tarihi", { type: musteri?.dolu.includes("dogumTarihi") && !alanlar.dogumTarihi ? "text" : "date" })}
              <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" name="eTebligat" defaultChecked={!!kutu.eTebligat} /> E-tebligat adresi var</label>
              <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" name="kvkkOnay" defaultChecked={!!kutu.kvkkOnay} /> KVKK aydınlatma metni verildi</label>
            </div>
          </Kart>

          <Kart baslik="Araç, ürün ve hizmetler" sag={<span className="text-sm font-semibold">{tl(hesap.genelToplam)}</span>}>
            <DepoAlani secim={depolar} etiket="Malın çıkacağı depo" className="mb-3 max-w-60" deger={depoId} onDegis={setDepoId} />
            <div className={`mb-2 hidden gap-2 text-xs text-zinc-500 md:grid ${SUTUNLAR}`}>
              <span>{urunSatar ? "Barkod okut, ürün ya da şase ara, serbest yaz" : "Araç"}</span><span>Adet</span><span>Fiyat (vergiler dahil)</span><span>ÖTV</span><span>KDV</span><span className="text-right">Tutar</span><span />
            </div>
            <div className="space-y-2">
              {kalemler.map((k, i) => {
                const arac = k.tur === "ARAC";
                const tutar = (arac ? 1 : sayi(k.miktar) ?? 0) * netFiyat(k);
                const son = k.urun ? bilgi?.son[k.urun.id] : undefined, kar = karGoster ? satirKari(k) : null, hataliIndirim = indirimOku(k.indirim) === null;
                const az = k.urun && k.urun.tur !== "HIZMET" && (sayi(k.miktar) ?? 0) > depodaki(k.urun, depoId);
                const uygun = k.modelId ? araclar.filter((a) => a.modelId === k.modelId) : [];
                const diger = k.modelId ? araclar.filter((a) => a.modelId !== k.modelId) : araclar;
                return (
                  <div key={k.anahtar} data-satir={k.tur} className={arac ? "-mx-2 rounded-md bg-blue-50/60 p-2 ring-1 ring-inset ring-blue-100" : ""}>
                    <div className={`grid grid-cols-2 gap-2 ${SUTUNLAR}`}>
                      <input type="hidden" name="kalem_tur" value={k.tur} />
                      <input type="hidden" name="kalem_urun" value={k.urun?.id ?? ""} />
                      {arac ? (
                        <>
                          <input type="hidden" name="kalem_aciklama" value="" />
                          <Secim name="kalem_arac" value={k.aracId} required aria-label="Araç" className="col-span-2 font-medium md:col-span-1"
                            onChange={(e) => { const a = araclar.find((x) => String(x.id) === e.target.value); setKalemler((l) => bosSatirli(l.map((x) => (x.anahtar === k.anahtar ? { ...x, ...aracDegerleri(x, a) } : x)))); }}>
                            <option value="">{k.modelAd ? `Araç seçin (teklifteki model: ${k.modelAd})` : araclar.length ? "Stoktaki aracı seçin" : "Stokta satılabilir araç yok"}</option>
                            {k.modelId ? (
                              <>
                                <optgroup label={uygun.length ? `Teklifteki model · ${uygun.length} araç` : "Teklifteki model stokta yok"}>{aracSecenekleri(uygun, k.aracId)}</optgroup>
                                <optgroup label="Diğer araçlar">{aracSecenekleri(diger, k.aracId)}</optgroup>
                              </>
                            ) : aracSecenekleri(diger, k.aracId)}
                          </Secim>
                          <Girdi name="kalem_miktar" value="1" readOnly tabIndex={-1} aria-label="Adet" className="!bg-zinc-100 text-zinc-600" />
                        </>
                      ) : (
                        <>
                          <input type="hidden" name="kalem_arac" value="" />
                          <UrunSecici
                            name="kalem_aciklama"
                            className="col-span-2 md:col-span-1"
                            deger={k.aciklama}
                            secili={!!k.urun}
                            placeholder={aracSatar ? "Barkod, ürün adı, şase..." : "Barkod, kask, yağ, lastik..."}
                            autoFocus={!k.aciklama && (i === 0 || i === kalemler.length - 1)}
                            yerelAra={aracAra}
                            depoId={depoId}
                            onYazi={(d) => guncelle(k.anahtar, { aciklama: d, urun: null, ...(k.urun ? { otv: "0", indirim: "" } : {}) })}
                            onSec={(u) => satirSec(k.anahtar, u)}
                          />
                          <Girdi name="kalem_miktar" inputMode="decimal" value={k.miktar} onChange={(e) => guncelle(k.anahtar, { miktar: e.target.value })} aria-label="Adet" />
                        </>
                      )}
                      <Girdi name="kalem_fiyat" inputMode="decimal" placeholder="Fiyat" value={k.fiyat} onChange={(e) => guncelle(k.anahtar, { fiyat: e.target.value })} aria-label="Birim fiyat" />
                      {k.urun ? (
                        <span className="self-center px-2 text-sm text-zinc-600" title="Ürün kartından gelir"><input type="hidden" name="kalem_otv" value={k.otv} />{yuzde(k.urun.otvOrani)}</span>
                      ) : (
                        <Secim name="kalem_otv" value={k.otv} required={arac} onChange={(e) => guncelle(k.anahtar, { otv: e.target.value })} aria-label="ÖTV">
                          {arac && <option value="">Seçin</option>}
                          {(k.otv === "" ? otvOranlari : secenekli(otvOranlari, k.otv)).map((o) => <option key={o} value={o}>{yuzde(Number(o))}</option>)}
                        </Secim>
                      )}
                      <Secim name="kalem_kdv" value={k.kdv} onChange={(e) => guncelle(k.anahtar, { kdv: e.target.value })} aria-label="KDV">
                        {secenekli(kdvOranlari, k.kdv).map((o) => <option key={o} value={o}>{yuzde(Number(o))}</option>)}
                      </Secim>
                      <span className="self-center text-right text-sm tabular-nums">{tutar ? tl(tutar) : "-"}</span>
                      <Buton type="button" tur="ikincil" onClick={() => setKalemler((l) => l.filter((x) => x.anahtar !== k.anahtar))} disabled={kalemler.length === 1} className="!px-2">Sil</Buton>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-x-4">
                    {arac && k.aracId && <p className="mt-1 text-xs text-zinc-600">{araclar.find((a) => String(a.id) === k.aracId)?.ad}</p>}
                    {k.urun && (
                      <p className={`mt-0.5 text-xs ${az ? "text-red-600" : "text-zinc-500"}`}>
                        <span className="font-mono">{k.urun.kod}</span>
                        {k.urun.tur === "HIZMET" ? " · hizmet" : ` · ${depolar ? `${depolar.depolar.find((d) => d.id === depoId)?.ad} deposunda` : "stokta"} ${depodaki(k.urun, depoId).toLocaleString("tr-TR")} ${k.urun.birim}${az ? " (yetersiz)" : ""}${k.urun.ayrilan ? `, ${k.urun.ayrilan.toLocaleString("tr-TR")} tanesi bekleyen müşterilere ayrılmış` : ""}`}
                        {k.urun.raf && ` · raf ${k.urun.raf}`}
                        {k.urun.ekVergiler?.map((v) => ` · ${vergiEtiketi(v)}`)}
                        {son && <> · <button type="button" onClick={() => guncelle(k.anahtar, { fiyat: virgul(son.fiyat), indirim: "" })} title="Bu fiyatı satıra yaz" className="text-blue-700 hover:underline">bu müşteriye son {tl(son.fiyat)} ({son.tarih})</button></>}
                      </p>
                    )}
                    <span className={`ml-auto mt-1 flex items-center gap-1.5 text-xs text-zinc-500 ${sayi(k.fiyat) ? "" : "hidden"}`}>
                      {kar !== null && <span className={`mr-2 ${kar < 0 ? "font-medium text-red-700" : "text-zinc-700"}`}>Kâr {tl(kar)}</span>}
                      {!!k.indirim && !hataliIndirim && `İndirimli birim ${tl(netFiyat(k))}`}
                      <label className="flex items-center gap-1">İndirim %<input name="kalem_indirim" inputMode="decimal" value={k.indirim} onChange={(e) => guncelle(k.anahtar, { indirim: e.target.value })} className={`w-14 rounded border bg-white px-1.5 py-0.5 text-right text-xs focus:outline-none ${hataliIndirim ? "border-red-500" : "border-zinc-300 focus:border-zinc-700"}`} /></label>
                    </span>
                    </div>
                  </div>
                );
              })}
            </div>
            {h.kalemler && <p className="mt-2 text-xs text-red-600">{h.kalemler}</p>}
            {indirim && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md bg-zinc-50 p-3 text-sm">
                <Secim className="!w-44" aria-label="İndirim şekli" value={indirim.tip} onChange={(e) => setIndirim({ tip: e.target.value as "TOPLAM" | "YUZDE", deger: "" })}><option value="TOPLAM">Anlaşılan toplam</option><option value="YUZDE">Yüzde indirim</option></Secim>
                <Girdi className="!w-36" autoFocus inputMode="decimal" aria-label="İndirim değeri" placeholder={indirim.tip === "TOPLAM" ? virgul(hesap.genelToplam) : "Ör. 5"} value={indirim.deger} onChange={(e) => setIndirim({ ...indirim, deger: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); indirimUygula(); } }} />
                <Buton type="button" onClick={indirimUygula}>Uygula</Buton>
                <Buton type="button" tur="ikincil" onClick={() => setIndirim(null)}>Vazgeç</Buton>
                <span className="text-zinc-500">Satır fiyatları aynı oranda değişir.</span>
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <span className="flex gap-2">
                {aracSatar && <Buton type="button" tur="ikincil" onClick={() => setKalemler((l) => {
                  const bos = l.findIndex((k) => k.tur === "URUN" && !k.aciklama && !k.fiyat);
                  return bos < 0 ? [...l, yeniKalem({ tur: "ARAC" })] : l.map((k, i) => (i === bos ? yeniKalem({ tur: "ARAC" }) : k));
                })}>Araç ekle</Buton>}
                {urunSatar && <Buton type="button" tur="ikincil" onClick={() => setKalemler((l) => [...l, yeniKalem()])}>Ürün / hizmet ekle</Buton>}
                {hesap.genelToplam > 0 && !indirim && <Buton type="button" tur="ikincil" onClick={() => setIndirim({ tip: "TOPLAM", deger: "" })}>İndirim</Buton>}
              </span>
              <span className="text-xs text-zinc-500">
                Vergiler hariç {tl(hesap.matrah)}{hesap.otv > 0 && ` · ÖTV ${tl(hesap.otv)}`}
                {hesap.vergiOzeti.filter((v) => !v.kesinti).map((v) => ` · ${v.ad} ${tl(v.tutar)}`)} · KDV {tl(hesap.kdv)}
                {hesap.vergiOzeti.filter((v) => v.kesinti).map((v) => ` · ${v.ad} −${tl(v.tutar)}`)}
                {hesap.kesinti > 0 && ` · Tahsil edilecek ${tl(beklenen)}`}
                {bilinenKar.length > 0 && <b className={bilinenKar.reduce((t, x) => t + x, 0) < 0 ? "text-red-700" : "text-zinc-800"}> · Kâr {tl(para(bilinenKar.reduce((t, x) => t + x, 0)))}{bilinenKar.length < karlar.length && " (maliyeti bilinen satırlar)"}</b>}
                {maliyetGorur && <button type="button" onClick={() => { localStorage.setItem(KAR_ANAHTARI, karGoster ? "0" : "1"); setKarGoster(!karGoster); }} className="ml-2 text-blue-700 hover:underline">{karGoster ? "Kârı gizle" : "Kârı göster"}</button>}
              </span>
            </div>
          </Kart>
        </div>

        <div className="space-y-4">
          <Kart baslik="Ödeme" sag={<span className={`text-sm ${Math.abs(kalan) >= 0.01 ? "text-amber-600" : "text-zinc-600"}`}>{tl(para(odemeToplam + dusulen))} / {tl(beklenen)}</span>}>
            {!!musteri?.alacak && !dovizli && (
              <label className="mb-3 flex items-start gap-2 rounded-md bg-green-50 px-3 py-2 text-sm text-green-900">
                <input type="checkbox" name="mahsup" value="1" checked={mahsupSec} onChange={(e) => setMahsupSec(e.target.checked)} className="mt-0.5" />
                <span>Müşterinin {tl(musteri.alacak)} alacağı var (kapora, önceki ödeme). {dusulen > 0 ? <b>{tl(dusulen)} bu satıştan düşülecek.</b> : "Bu satıştan düş."}</span>
              </label>
            )}
            {odemeListesi.length === 1 && beklenen > 0 && (
              <div className="mb-3 flex flex-wrap gap-2" aria-label="Tek dokunuşla ödeme">
                {hesaplar.yontemler.filter((y) => y.tur !== "SENET" && y.tur !== "CEK").slice(0, 4).map((y) => (
                  <Buton key={y.id} type="button" tur={odemeListesi[0].yontem === String(y.id) ? "ana" : "ikincil"} onClick={() => odemeGuncelle(odemeListesi[0].anahtar, { yontem: String(y.id), hesap: "", ...(!izler && kalan >= 0.01 && !odemeListesi[0].tutar.trim() ? { tutar: virgul(kalan) } : {}) })}>{y.ad}</Buton>
                ))}
              </div>
            )}
            <OdemeSatirlari hesaplar={hesaplar} odemeler={odemeListesi} kalan={izler || aracli ? 0 : kalan} guncelle={odemeGuncelle} sil={(a) => setOdemeler(odemeListesi.filter((x) => x.anahtar !== a))} />
            {h.odemeler && <p className="mt-2 text-xs text-red-600">{h.odemeler}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Buton type="button" tur="ikincil" onClick={() => { setTutarElle(true); setOdemeler([...odemeListesi, yeniOdeme()]); }}>Ödemeyi böl</Buton>
              {kalan >= 0.01 && <Buton type="button" tur="ikincil" onClick={kalaniYaz}>Kalan {tl(kalan)} alındı</Buton>}
            </div>
            {hesap.genelToplam > 0 && kalan >= 0.01 && (
              <Alan etiket={`Borca kalan ${tl(kalan)} için vade`} hata={h.vade} className="mt-3 max-w-60"><Girdi name="vade" type="date" defaultValue={kutu.vade} min={satisGunu || bugun} /></Alan>
            )}
            <DovizSecimi cariId={musteri?.id} tutar={beklenen || null} className="mt-3" onDegis={(d) => setDovizli(!!d)} />
            {dovizli && aracli && <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">Taşıt satış bedelinin dövizle kararlaştırılması kambiyo mevzuatında sınırlıdır. Fatura TL kesilir; sözleşmeyi dövizle yapmadan önce mali müşavirinize sorun.</p>}
            {hesap.genelToplam > 0 && <div className="mt-3"><SatisBelgesi engel={fisEngel} ilk={kutu.belge !== "FIS"} /></div>}
          </Kart>

          <Kart baslik={aracli ? "Teslim ve not" : gecmisGirer ? "Tarih ve not" : "Not"}>
            <div className="grid gap-3 md:grid-cols-2">
              {firmalar.length > 1 && (
                <Alan etiket="Satışı yapan firma" className="md:col-span-2">
                  <Secim name="firmaId" defaultValue={kutu.firmaId || String(firmalar.find((f) => f.varsayilan)?.id ?? firmalar[0].id)}>{firmalar.map((f) => <option key={f.id} value={f.id}>{f.unvan}</option>)}</Secim>
                </Alan>
              )}
              {gecmisGirer && <Alan etiket="Satış tarihi (boşsa bugün)" hata={h.tarih} className={aracli ? "" : "md:col-span-2"}><Girdi name="tarih" type="date" max={bugun} value={satisGunu} onChange={(e) => setSatisGunu(e.target.value)} /></Alan>}
              {aracli && (
                <>
                  <Alan etiket="Teslim tarihi" hata={h.teslimTarihi} className={gecmisGirer ? "" : "md:col-span-2"}><Girdi name="teslimTarihi" type="date" defaultValue={kutu.teslimTarihi} /></Alan>
                  <Alan etiket="Ücretsiz verilen aksesuar"><Girdi name="aksesuarlar" defaultValue={kutu.aksesuarlar ?? ilkAksesuar} placeholder="Kask, çanta..." /></Alan>
                  <Alan etiket="Ücretsiz verilen hizmet"><Girdi name="hizmetler" defaultValue={kutu.hizmetler} placeholder="Tescil takibi, nakliye..." /></Alan>
                </>
              )}
              <Alan etiket="Satış notu" className="md:col-span-2"><MetinAlani name="not" rows={2} defaultValue={kutu.not ?? ilkNot} /></Alan>
            </div>
          </Kart>
        </div>
      </div>

      {/* toplam, uyarılar ve Kaydet uzun satışta da hep görünür */}
      <div className="sticky bottom-0 z-10 -mx-4 space-y-2 border-t border-zinc-200 bg-white/95 px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.05)] backdrop-blur lg:-mx-6 lg:px-6">
        <HataKutusu mesaj={durum?.genel ?? (Object.keys(h).length ? "Satış kaydedilmedi; kırmızı uyarıları düzeltin." : bekletHata || undefined)} />
        {durum?.uyari && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">{durum.uyari}</p>}
        {durum?.onayIste && <input type="hidden" name="farkOnay" value="1" />}
        {durum?.eksiUyari && <p className="whitespace-pre-line rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">{durum.eksiUyari}</p>}
        {durum?.limitOnay && <input type="hidden" name="limitOnay" value={durum.limitOnay} />}
        {durum?.eksiOnay && <input type="hidden" name="eksiOnay" value="1" />}
        <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-2">
          <p className="mr-auto text-sm text-zinc-600">Toplam <b className="text-xl tabular-nums text-zinc-900">{tl(hesap.genelToplam)}</b>{hesap.genelToplam > 0 && (kalan >= 0.01 ? <span className="ml-3 text-amber-700">Kalan {tl(kalan)}</span> : kalan <= -0.01 ? <span className="ml-3 text-amber-700">{tl(-kalan)} fazla alındı</span> : <span className="ml-3 text-green-700">Ödemesi tamam</span>)}</p>
          {bekler && <Buton type="button" tur="ikincil" disabled={bekletiliyor || bekliyor} onClick={beklet} className="py-2.5">{bekletiliyor ? "Bekletiliyor..." : "Satışı beklet"}</Buton>}
          <Buton type="submit" disabled={bekliyor || bekletiliyor} title="Ctrl + Enter" className="min-w-52 justify-center py-2.5 text-base">{bekliyor ? "Kaydediliyor..." : "Satışı kaydet"}</Buton>
        </div>
      </div>
    </form>
  );
}

const doluDegerler = (m: FormMusterisi | null) => Object.fromEntries((m?.dolu ?? []).map((a) => [a, m!.degerler[a]]));
