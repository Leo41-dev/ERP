import { para } from "../normalize";
import { otvEk, satirVergi, type EkVergi, type VergiHesapTuru } from "../vergiHesap";
import { faturaDenetle, faturaDikkat, faturaToplamlari, OTV_KODU_ARAC, type FaturaGirdisi, type FaturaSatiri, type Profil, type Taraf } from "./ubl";

/** Satış kaydından e-Fatura / e-Arşiv belgesi (saf; veritabanı okuması çağıranda) */

export type EfaturaAyarlari = {
  il: string;
  ilce: string;
  postaKodu: string;
  webSitesi: string;
  mersisNo: string;
  ticaretSicilNo: string;
  senaryo: "TEMELFATURA" | "TICARIFATURA"; // alıcı e-Fatura mükellefiyse
  urunOtvKodu: string; // araç dışı ürünlerde ÖTV'nin GİB kodu
  kdvIstisnaKodu: string; // KDV sıfır satırlarda
  kdvIstisnaAciklama: string;
  faturaNotu: string; // her faturaya eklenen not (banka bilgisi vb.)
};

export const EFATURA_AYAR_VARSAYILAN: EfaturaAyarlari = {
  il: "",
  ilce: "",
  postaKodu: "",
  webSitesi: "",
  mersisNo: "",
  ticaretSicilNo: "",
  senaryo: "TEMELFATURA",
  urunOtvKodu: "0074",
  kdvIstisnaKodu: "351",
  kdvIstisnaAciklama: "KDV İstisna Olmayan Diğer",
  faturaNotu: "",
};

type Vergi = { ad: string; kod: string | null; hesap: VergiHesapTuru; deger: number; kdvMatrahina: boolean; kesinti: boolean };
export type SatisKaynagi = {
  belgeNo: string | null; // satışın kendi belge numarası (faturaya not olarak yazılır)
  tarih: Date;
  paraBirimi: string;
  kur: number;
  genelToplam: number;
  irsaliyeler?: { no: string; tarih: Date }[]; // resmî numaralı, geçerli irsaliyeler
  firma: { unvan: string; vkn: string; vergiDairesi: string | null; adres: string | null; telefon: string | null; eposta: string | null } | null;
  cari: { unvan: string; tckn: string | null; vkn: string | null; vergiDairesi: string | null; il: string | null; ilce: string | null; acikAdres: string | null; telefon: string | null; eposta: string | null };
  kalemler: {
    aciklama: string;
    miktar: number;
    tutar: number; // vergiler dahil
    kdvOrani: number;
    otvOrani: number;
    vergiler: Vergi[];
    urunKodu?: string | null;
    arac?: { sase: string; motorNo: string | null; marka?: string | null; model?: string | null } | null;
  }[];
};

type Firma = SatisKaynagi["firma"];
type Cari = SatisKaynagi["cari"];
/** uyarilar varsa fatura kesilemez; dikkat, kesen kişinin onayıyla geçilir */
export type FaturaHazirlik = { girdi: FaturaGirdisi; uyarilar: string[]; dikkat: string[] };

export const saticiTaraf = (f: Firma, ayar: EfaturaAyarlari): Taraf => ({
  unvan: f?.unvan ?? "",
  vkn: f && f.vkn.length === 10 ? f.vkn : null,
  tckn: f && f.vkn.length === 11 ? f.vkn : null,
  vergiDairesi: f?.vergiDairesi,
  adres: f?.adres,
  il: ayar.il,
  ilce: ayar.ilce,
  postaKodu: ayar.postaKodu,
  telefon: f?.telefon,
  eposta: f?.eposta,
  webSitesi: ayar.webSitesi,
  mersisNo: ayar.mersisNo,
  ticaretSicilNo: ayar.ticaretSicilNo,
});
export const aliciTaraf = (c: Cari): Taraf => ({
  unvan: c.unvan,
  vkn: c.vkn,
  tckn: c.tckn,
  vergiDairesi: c.vergiDairesi,
  adres: c.acikAdres,
  il: c.il,
  ilce: c.ilce,
  telefon: c.telefon ? `0${c.telefon}` : null,
  eposta: c.eposta,
});

function hazirlik(girdi: FaturaGirdisi, firma: Firma, beklenen: { ad: string; toplam: number }, uyarilar: string[] = []): FaturaHazirlik {
  if (!firma) uyarilar.push("Varsayılan firma tanımlı değil (Ayarlar → Genel).");
  const t = faturaToplamlari(girdi);
  if (Math.abs(t.vergilerDahil - para(beklenen.toplam)) > 0.01)
    uyarilar.push(`Fatura toplamı (${t.vergilerDahil.toFixed(2)}) ${beklenen.ad} toplamından (${beklenen.toplam.toFixed(2)}) farklı; satırları kontrol edin.`);
  return { girdi, uyarilar: [...faturaDenetle(girdi), ...uyarilar], dikkat: faturaDikkat(girdi) };
}

export function satistanFatura(s: SatisKaynagi, ayar: EfaturaAyarlari, o: { uuid: string; aliciMukellef: boolean; tarih?: Date; belgeNo?: string | null }): FaturaHazirlik {
  const uyarilar: string[] = [];
  const profil: Profil = o.aliciMukellef ? ayar.senaryo : "EARSIVFATURA";

  const satirlar: FaturaSatiri[] = s.kalemler.map((k, i) => {
    const ekler: EkVergi[] = [...otvEk(k.otvOrani), ...k.vergiler.map((v) => ({ ...v, kod: v.kod ?? null }))];
    const h = satirVergi({ tutar: k.tutar, miktar: k.miktar, kdvOrani: k.kdvOrani, ekler });
    const otvKodu = k.arac ? OTV_KODU_ARAC : ayar.urunOtvKodu;
    const vergiler = h.ekler
      .filter((v) => !v.kesinti && v.hesap !== "KDV_TEVKIFAT")
      .map((v) => ({
        kod: v.otv ? otvKodu : (v.kod ?? ""),
        ad: v.otv ? "ÖTV" : v.ad,
        oran: v.hesap === "YUZDE" ? v.deger : null,
        tutar: v.tutar,
        matrah: h.matrah,
        kdvMatrahina: v.kdvMatrahina,
      }));
    for (const v of h.ekler.filter((x) => x.kesinti && x.hesap !== "KDV_TEVKIFAT"))
      uyarilar.push(`${i + 1}. satır: "${v.ad}" kesintisi faturaya yazılmaz; e-faturada yalnız KDV tevkifatı desteklenir.`);
    const tev = h.ekler.find((x) => x.hesap === "KDV_TEVKIFAT");
    return {
      aciklama: k.aciklama,
      miktar: k.miktar,
      matrah: h.matrah,
      kdvOrani: k.kdvOrani,
      kdv: h.kdv,
      kdvIstisnaKodu: h.kdv === 0 ? ayar.kdvIstisnaKodu : null,
      kdvIstisnaAciklama: h.kdv === 0 ? ayar.kdvIstisnaAciklama : null,
      vergiler,
      tevkifat: tev ? { kod: tev.kod ?? "", ad: tev.ad, oran: tev.deger, tutar: tev.tutar, matrah: h.kdv } : null,
      marka: k.arac?.marka ?? null,
      model: k.arac?.model ?? null,
      saticiKodu: k.urunKodu ?? null,
      sase: k.arac?.sase ?? null,
      motorNo: k.arac?.motorNo ?? null,
    };
  });

  const girdi: FaturaGirdisi = {
    uuid: o.uuid,
    belgeNo: o.belgeNo ?? null,
    profil,
    tip: satirlar.some((x) => x.tevkifat) ? "TEVKIFAT" : "SATIS",
    tarih: o.tarih ?? s.tarih,
    paraBirimi: s.paraBirimi,
    kur: s.paraBirimi === "TRY" ? null : s.kur,
    satici: saticiTaraf(s.firma, ayar),
    alici: aliciTaraf(s.cari),
    satirlar,
    irsaliyeler: s.irsaliyeler,
    // fatura görüntüsünde satır notu çıkmadığı için şase ve motor no belge notuna da yazılır
    notlar: [...satirlar.filter((x) => x.sase).map((x) => `${x.aciklama} - Şase No: ${x.sase}${x.motorNo ? ` - Motor No: ${x.motorNo}` : ""}`), s.belgeNo ? `Satış belgesi: ${s.belgeNo}` : "", ayar.faturaNotu].filter(Boolean),
  };

  return hazirlik(girdi, s.firma, { ad: "satış", toplam: s.genelToplam }, uyarilar);
}

export type AlisIadeKaynagi = {
  belgeNo: string;
  genelToplam: number;
  alisFaturasi: { no: string | null; tarih: Date };
  firma: Firma;
  cari: Cari;
  kalemler: { aciklama: string; urunKodu: string | null; miktar: number; tutar: number /* KDV hariç */; kdvOrani: number }[];
};

/**
 * Tedarikçiye iade faturası (IADE tipi). Müşterinin bize iadesinde bu belge kesilmez: alıcı mükellefse iade faturasını o keser,
 * nihai tüketiciyse gider pusulası düzenlenir. İade faturası ticari senaryoda gönderilemediği için her zaman temeldir.
 */
export function alisIadesinden(s: AlisIadeKaynagi, ayar: EfaturaAyarlari, o: { uuid: string; aliciMukellef: boolean; tarih: Date }): FaturaHazirlik {
  const girdi: FaturaGirdisi = {
    uuid: o.uuid,
    profil: o.aliciMukellef ? "TEMELFATURA" : "EARSIVFATURA",
    tip: "IADE",
    tarih: o.tarih,
    paraBirimi: "TRY",
    satici: saticiTaraf(s.firma, ayar),
    alici: aliciTaraf(s.cari),
    satirlar: s.kalemler.map((k) => {
      const kdv = para(k.tutar * k.kdvOrani);
      return {
        aciklama: k.aciklama,
        miktar: k.miktar,
        matrah: k.tutar,
        kdvOrani: k.kdvOrani,
        kdv,
        kdvIstisnaKodu: kdv === 0 ? ayar.kdvIstisnaKodu : null,
        kdvIstisnaAciklama: kdv === 0 ? ayar.kdvIstisnaAciklama : null,
        saticiKodu: k.urunKodu,
      };
    }),
    notlar: [`İade belgesi: ${s.belgeNo}`, ayar.faturaNotu].filter(Boolean),
    iadeReferans: s.alisFaturasi.no ? { belgeNo: s.alisFaturasi.no, tarih: s.alisFaturasi.tarih } : null,
  };
  return hazirlik(girdi, s.firma, { ad: "iade", toplam: s.genelToplam });
}

/**
 * Test sunucusuna giden belge: tutarlar ve vergiler gerçek satıştan gelir; müşteri, firma, şase ve notlar uydurmadır.
 * Test hesabı başkalarıyla ortak olabildiği için kişisel veri oraya gönderilmez. Alıcı e-Fatura mükellefiyse belge hesabın kendisine kesilir.
 */
export function testIcinMaskele(g: FaturaGirdisi, hesap: { unvan: string; vkn: string; vergiDairesi: string | null }): FaturaGirdisi {
  const hesapTarafi = { unvan: hesap.unvan, vkn: hesap.vkn, vergiDairesi: hesap.vergiDairesi, adres: "Deneme Sokak No:1", il: "İstanbul", ilce: "Esenler" };
  return {
    ...g,
    satici: hesapTarafi,
    alici: g.profil === "EARSIVFATURA" ? { unvan: "Deneme Alıcı", tckn: "10000000146", adres: "Deneme Mahallesi", il: "Kocaeli", ilce: "İzmit" } : hesapTarafi,
    satirlar: g.satirlar.map((s, i) => ({ ...s, aciklama: `Deneme kalemi ${i + 1}`, saticiKodu: null, not: null, sase: s.sase ? `DENEMESASE${String(i + 1).padStart(7, "0")}` : null, motorNo: s.motorNo ? `DENEMEMOTOR${i + 1}` : null })),
    notlar: ["DENEME BELGESİDİR, MALİ DEĞERİ YOKTUR."],
  };
}
