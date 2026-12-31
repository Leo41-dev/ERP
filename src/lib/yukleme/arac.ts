import { aracDogrula, type AracVeri } from "../dogrulama/arac";
import { otvMasrafiEksik } from "../aracKar";
import { ARAC_DURUM_AD } from "../bicim";
import { anahtar, kimlikAyir, metin, para, vinMi } from "../normalize";
import { baslikAnahtari, hucreKod, hucreSayi, type Esleme } from "./alanlar";
import type { SatirSonucu, Sonuc } from "./sonuc";
import type { Hucre, Satir } from "./tablo";
import { kdvOku } from "./urun";

export type GirisTuru = "YENI" | "ACILIS";
/** girisTuru seçilmeden önizleme gösterilir ama yükleme yapılmaz; alisKdv sütun başlığından gelir */
export type AracSecenek = { kdvOrani: number; alisKdv: "dahil" | "haric"; girisTuru?: GirisTuru };
export type YeniModel = { marka: string; model: string; altModel: string };
export type YeniTedarikci = { unvan: string; vkn: string | null; tckn: string | null };
export type AracSatiri = Omit<AracVeri, "modelId" | "konumId" | "tedarikciId"> & {
  modelId: number | null;
  konumId: number | null;
  tedarikciId: number | null;
  yeniModel: YeniModel | null; // yüklerken açılır
  yeniTedarikci: YeniTedarikci | null; // yüklerken açılır
  modelAd: string | null;
  konumAd: string | null;
  tedarikciAd: string | null;
  alis: number | null; // KDV hariç, ALIS maliyeti
  otvTutari: number | null; // OTV maliyeti
  masraf: number | null; // DIGER maliyeti
  borc: number | null; // yalnız yeni alışta: tedarikçiye yazılacak, vergiler dahil
};
export type AracMevcut = {
  araclar: { sase: string; motorNo: string | null; plaka: string | null; durum: string }[];
  modeller: { id: number; marka: string; model: string; altModel: string; otv: number | null }[];
  markalar: string[];
  konumlar: { id: number; ad: string }[];
  cariler: { id: number; unvan: string; vkn: string | null; tckn: string | null; rol: string }[];
  kdvOranlari: number[];
  otvOranlari: number[];
  faturalar: { tedarikciId: number; faturaNo: string; yer: "arac" | "stok" }[]; // iptal edilmemiş alış faturaları
  bugun: string; // yyyy-aa-gg
};
export type AracSonucu = Sonuc<AracSatiri> & { yeniModeller: YeniModel[]; yeniTedarikciler: YeniTedarikci[] };

/** Excel tarihi ya da yazı: 28.12.2026, 28/12/2026, 2026-12-28. Okunamayan ya da olmayan gün null */
export function tarihOku(h: Hucre): string | null {
  const y = (h?.y ?? "").trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(y), tr = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?: .*)?$/.exec(y);
  const [yil, ay, gun] = iso ? iso.slice(1, 4) : tr ? [tr[3], tr[2], tr[1]] : [];
  if (!yil) return null;
  const s = `${yil}-${ay.padStart(2, "0")}-${gun.padStart(2, "0")}`;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && Number(yil) >= 1980 ? s : null;
}

const KONDISYON: Record<string, AracVeri["kondisyon"]> = { SIFIR: "SIFIR", YENI: "SIFIR", "0KM": "SIFIR", SIFIRKM: "SIFIR", "0": "SIFIR", IKINCIEL: "IKINCI_EL", "2EL": "IKINCI_EL", "2": "IKINCI_EL", KULLANILMIS: "IKINCI_EL", KONSINYE: "KONSINYE", EMANET: "KONSINYE" };
const TESCIL: Record<string, AracVeri["tescilDurum"]> = { TESCILSIZ: "TESCILSIZ", YOK: "TESCILSIZ", HAYIR: "TESCILSIZ", BASVURUDA: "BASVURUDA", BASVURU: "BASVURUDA", TESCILLI: "TESCILLI", VAR: "TESCILLI", EVET: "TESCILLI" };
const modelAdi = (m: YeniModel) => [m.marka, m.model, m.altModel].filter(Boolean).join(" ");
const yuzdeYaz = (n: number) => `%${(n * 100).toLocaleString("tr-TR")}`;
const kimlikNo = (c: { vkn: string | null; tckn: string | null }) => c.vkn ?? c.tckn;

const IADELI_UYARI = "Bu araç tedarikçiye iade edilmiş, Excel ile yeniden alınmaz. Yeniden aldıysanız araç giriş formundan ya da e-faturayla girin.";

/** Listeyi kayıtlı araçlarla karşılaştırır; hiçbir şey yazmaz. Şasesi kayıtlı araca dokunulmaz. */
export function araclariDenetle(satirlar: Satir[], e: Esleme, s: AracSecenek, m: AracMevcut, izin: { maliyet: boolean; cari: boolean }): AracSonucu {
  const saseler = new Map(m.araclar.map((a) => [a.sase, a]));
  const plakalar = new Map(m.araclar.flatMap((a) => (a.plaka ? [[a.plaka, a] as const] : [])));
  const motorlar = new Map(m.araclar.flatMap((a) => (a.motorNo ? [[a.motorNo, a] as const] : [])));
  const markalar = new Map(m.markalar.map((x) => [anahtar(x), x]));
  const konumlar = new Map(m.konumlar.map((x) => [anahtar(x.ad), x]));
  // tam ad öncelikli; listelerde görünen kısa ad (marka + alt model) yalnız tek modele uyuyorsa kabul edilir
  const tamAd = new Map(m.modeller.map((x) => [anahtar(modelAdi(x)), x]));
  const kisaAd = new Map<string, AracMevcut["modeller"][number] | null>();
  for (const x of m.modeller) if (x.altModel) { const a = anahtar(x.marka + x.altModel); kisaAd.set(a, kisaAd.has(a) ? null : x); }
  const cariAd = new Map<string, AracMevcut["cariler"]>();
  for (const c of m.cariler) cariAd.set(anahtar(c.unvan), [...(cariAd.get(anahtar(c.unvan)) ?? []), c]);
  const cariNo = new Map(m.cariler.flatMap((c) => [c.vkn, c.tckn].flatMap((n) => (n ? [[n, c] as const] : []))));
  const yeniModeller = new Map<string, YeniModel>(), yeniTed = new Map<string, YeniTedarikci[]>();
  const dosyaSase = new Map<string, number>(), dosyaPlaka = new Map<string, number>(), dosyaMotor = new Map<string, number>();

  const sonuc: SatirSonucu<AracSatiri>[] = [];
  for (const { no, h } of satirlar) {
    const al = (a: string): Hucre => (a in e ? (h[e[a]] ?? null) : null);
    const y = (a: string) => al(a)?.y ?? "";
    if (!Object.values(e).some((i) => h[i])) continue;
    const hatalar: string[] = [], uyarilar: string[] = [];
    const kodu = (a: string, ad: string) => { const r = hucreKod(al(a), ad); if (r.hata) hatalar.push(r.hata); return r.deger; };
    const tutar = (a: string, ad: string) => {
      const r = hucreSayi(al(a), ad);
      if (r.hata) hatalar.push(r.hata);
      else if (r.deger !== null && r.deger < 0) hatalar.push(`${ad} eksi olamaz.`);
      else if (r.deger !== null && r.deger >= 1e11) hatalar.push(`${ad} çok büyük.`);
      else if (r.deger && al(a)?.doviz) hatalar.push(`${ad} ${al(a)!.doviz} cinsinden; TL tutar yazın.`);
      else return r.deger ? para(r.deger) : null;
      return null;
    };
    const gunu = (a: string, ad: string) => {
      if (!al(a)) return "";
      const t = tarihOku(al(a));
      if (!t) hatalar.push(`${ad} okunamadı: "${y(a)}". Gün.ay.yıl yazın (28.12.2026).`);
      else if (t > m.bugun) hatalar.push(`${ad} bugünden sonra olamaz.`);
      return t ?? "";
    };
    const secim = <T,>(a: string, ad: string, l: Record<string, T>, bos: T, olur: string): T => {
      if (!y(a)) return bos;
      const v = l[baslikAnahtari(y(a))];
      if (v === undefined) hatalar.push(`${ad} tanınmadı: "${y(a)}". ${olur} yazın.`);
      return v ?? bos;
    };
    const orani = (a: "kdv" | "otv", ad: string, l: number[]) => {
      const c = al(a);
      if (!c) return null;
      const o = kdvOku(c.n === undefined ? { ...c, y: c.y.replace(/ötv/gi, "") } : c);
      if (o === null) hatalar.push(`${ad} oranı okunamadı: "${c.y}".`);
      else if (!l.includes(o)) hatalar.push(`${ad} ${yuzdeYaz(o)} programda tanımlı değil (Ayarlar).`);
      return o;
    };

    // marka ve model: ayrı sütunlar da tek sütunda "CFMOTO CFORCE 450" de olabilir
    const yazilan: YeniModel = { marka: metin(y("marka")), model: metin(y("model")), altModel: metin(y("altModel")) };
    const ma = anahtar(modelAdi(yazilan));
    const kayitli = ma ? (tamAd.get(ma) ?? kisaAd.get(ma) ?? null) : null;
    let yeniModel: YeniModel | null = null;
    if (!ma) uyarilar.push("Marka ve model yazılmamış.");
    else if (!kayitli && (!yazilan.marka || !yazilan.model)) hatalar.push(`Model programda yok: ${modelAdi(yazilan)}. Yeni model açılması için marka ve modeli ayrı sütunlara yazın.`);
    else if (!kayitli) yeniModel = yeniModeller.get(ma) ?? { ...yazilan, marka: markalar.get(anahtar(yazilan.marka)) ?? yazilan.marka };

    const konumYazi = metin(y("konum"));
    const konum = konumYazi ? (konumlar.get(anahtar(konumYazi)) ?? null) : null;
    if (konumYazi && !konum) hatalar.push(`Konum programda yok: ${konumYazi}. Ayarlar → Araçlar'dan ekleyin ya da düzeltin.`);

    // tedarikçi: önce vergi numarası, sonra ad; bulunamazsa yeni kart
    const tedYazi = metin(y("tedarikci")), tedNo = kodu("tedarikciNo", "Tedarikçi VKN / TCKN").replace(/\D/g, "");
    const k = kimlikAyir(tedNo), tn = k.vkn ?? k.tckn ?? null;
    if (y("tedarikciNo") && !tn && !al("tedarikciNo")?.bozuk) hatalar.push(`Tedarikçi vergi numarası geçersiz: ${y("tedarikciNo")}.`);
    let ted = tn ? (cariNo.get(tn) ?? null) : null;
    if (!ted && tedYazi) {
      const adaslar = (cariAd.get(anahtar(tedYazi)) ?? []).filter((c) => !(tn && kimlikNo(c)));
      const tedarikciler = adaslar.filter((c) => c.rol !== "MUSTERI");
      const aday = tedarikciler.length ? tedarikciler : adaslar;
      if (aday.length > 1) hatalar.push(`${tedYazi} adıyla ${aday.length} kayıt var; tedarikçinin vergi numarasını da yazın.`);
      ted = aday[0] ?? null;
    }
    let yeniTedarikci: YeniTedarikci | null = null;
    if (!ted && tn && !tedYazi) hatalar.push(`${tn} numaralı tedarikçi programda yok; tedarikçi adını da yazın.`);
    else if (!ted && tedYazi) {
      if (!izin.cari) hatalar.push(`Tedarikçi programda yok: ${tedYazi}. Müşteri ekleme yetkisi olan birine eklettirin.`);
      else yeniTedarikci = { unvan: tedYazi, vkn: k.vkn ?? null, tckn: k.tckn ?? null };
    }

    const kdvOrani = orani("kdv", "KDV", m.kdvOranlari) ?? s.kdvOrani;
    // ÖTV yazılmadıysa araç tipinin önerilen oranı; satışta yine elle seçilir
    const otvOrani = orani("otv", "ÖTV", m.otvOranlari) ?? kayitli?.otv ?? null;
    const kondisyon = secim("kondisyon", "Kondisyon", KONDISYON, "SIFIR", "Sıfır, 2. el ya da Konsinye");
    const tescilDurum = secim("tescil", "Tescil durumu", TESCIL, y("plaka") ? "TESCILLI" : "TESCILSIZ", "Tescilsiz, Başvuruda ya da Tescilli");

    const satisFiyati = tutar("satis", "Satış fiyatı");
    const { veri: v, hatalar: h1 } = aracDogrula({
      sase: kodu("sase", "Şase no"), motorNo: kodu("motor", "Motor no"), yil: y("yil"), renk: y("renk"), euroStandart: y("euro"), kondisyon, gelisTarihi: gunu("gelis", "Geliş tarihi"),
      alisFaturaNo: kodu("faturaNo", "Alış fatura no"), alisSekli: y("alisSekli"), kdvOrani: String(kdvOrani), otvOrani: otvOrani === null ? "" : String(otvOrani),
      tescilDurum, plaka: y("plaka"), ruhsatSeriNo: y("ruhsat"), tescilTarihi: gunu("tescilTarihi", "Tescil tarihi"), not: y("not"),
    });
    if (!(al("sase")?.bozuk && h1.sase)) hatalar.push(...Object.values(h1)); // bozuk hücrenin kendi mesajı yeterli
    if (/^.{16,18}$/.test(v.sase) && !vinMi(v.sase)) uyarilar.push(`Şase ${v.sase.length} haneli${v.sase.length === 17 ? " ama I, O ya da Q içeriyor" : ", standart şase 17 hanedir"}; kontrol edin.`);

    const alis = izin.maliyet ? tutar("alis", "Alış fiyatı") : null, otvTutari = izin.maliyet ? tutar("otvTutari", "ÖTV tutarı") : null, masraf = izin.maliyet ? tutar("masraf", "Diğer masraf") : null;
    if (alis !== null && s.alisKdv === "dahil") hatalar.push("Alış fiyatı sütunu KDV dahil görünüyor; KDV hariç tutarı yazıp başlığı düzeltin.");
    const tedarikci = ted ?? yeniTedarikci;
    let borc: number | null = null;
    if (s.girisTuru === "YENI") {
      const t = tutar("tutar", "Fatura tutarı");
      if (kondisyon === "KONSINYE") uyarilar.push("Konsinye araç, tedarikçi borcu yazılmayacak.");
      else if (!tedarikci) uyarilar.push("Tedarikçi yok, borç yazılmayacak.");
      else if (t !== null) borc = t;
      else if (!al("tutar") || hucreSayi(al("tutar"), "").deger === 0) hatalar.push("Yeni alışta faturanın vergiler dahil tutarı gerekli.");
      if (borc !== null && alis !== null && alis > borc) uyarilar.push("Alış fiyatı vergiler dahil tutardan büyük; sütunları kontrol edin.");
      if (borc !== null && ted && v.alisFaturaNo) {
        const f = m.faturalar.filter((x) => x.tedarikciId === ted.id && x.faturaNo === v.alisFaturaNo);
        if (f.some((x) => x.yer === "arac")) uyarilar.push(`${v.alisFaturaNo} numaralı araç alış faturası kayıtlı; bu araç ona eklenecek.`);
        if (f.some((x) => x.yer === "stok")) uyarilar.push(`${v.alisFaturaNo} stok girişinde de kayıtlı; araç orada da varsa borç iki kez yazılır.`);
      }
    }
    if (izin.maliyet && alis === null && kondisyon !== "KONSINYE" && !hatalar.length) uyarilar.push("Alış fiyatı yok, araç maliyeti boş kalacak.");
    if (izin.maliyet && !hatalar.length && otvMasrafiEksik({ kondisyon, otvOrani, maliyetler: [{ tur: "ALIS", tutar: alis ?? 0 }, { tur: "OTV", tutar: otvTutari ?? 0 }] })) uyarilar.push("ÖTV tutarı yok; alış fiyatı ÖTV hariçse kâr olduğundan fazla görünür.");

    const veri: AracSatiri = {
      ...v, satisFiyati, modelId: kayitli?.id ?? null, konumId: konum?.id ?? null, tedarikciId: ted?.id ?? null, yeniModel, yeniTedarikci,
      modelAd: kayitli ? modelAdi(kayitli) : ma ? modelAdi(yeniModel ?? yazilan) : null, konumAd: konum?.ad ?? (konumYazi || null), tedarikciAd: ted?.unvan ?? (tedYazi || null), alis, otvTutari, masraf, borc,
    };

    const ayni = v.sase ? saseler.get(v.sase) : undefined;
    if (ayni) { sonuc.push({ no, durum: "kayitli", veri, hatalar: [], uyarilar: ayni.durum === "IADE" ? [IADELI_UYARI] : [], eslesen: `${ayni.sase} · ${ARAC_DURUM_AD[ayni.durum] ?? ayni.durum}` }); continue; }
    const once = dosyaSase.get(v.sase);
    if (v.sase && once) hatalar.push(`Dosyadaki ${once}. satırla aynı şase.`);
    else if (v.sase) dosyaSase.set(v.sase, no);
    for (const [ad, deger, l] of [["plaka", v.plaka, dosyaPlaka], ["motor no", v.motorNo, dosyaMotor]] as const) {
      if (!deger) continue;
      if (l.has(deger)) uyarilar.push(`Dosyadaki ${l.get(deger)}. satırla aynı ${ad}.`);
      else l.set(deger, no);
    }
    const benzer = (v.plaka && plakalar.get(v.plaka)) || (v.motorNo && motorlar.get(v.motorNo)) || null;
    if (!hatalar.length) {
      // yeni kartlar yalnız yüklenebilir satırlardan doğar; aynı ad dosyada bir kez açılır
      if (yeniModel) yeniModeller.set(ma, yeniModel);
      if (yeniTedarikci) {
        const l = yeniTed.get(anahtar(yeniTedarikci.unvan)) ?? [];
        const var_ = l.find((x) => !kimlikNo(x) || !tn || kimlikNo(x) === tn);
        if (var_) { if (!kimlikNo(var_)) Object.assign(var_, { vkn: k.vkn ?? null, tckn: k.tckn ?? null }); veri.yeniTedarikci = var_; }
        else yeniTed.set(anahtar(yeniTedarikci.unvan), [...l, yeniTedarikci]);
      }
    }
    sonuc.push({ no, durum: hatalar.length ? "hata" : benzer ? "benzer" : "yeni", veri, hatalar, uyarilar, ...(benzer ? { eslesen: [benzer.sase, benzer.plaka].filter(Boolean).join(" · ") } : {}) });
  }
  return { satirlar: sonuc, yeniGruplar: [], yeniMarkalar: [], yeniModeller: [...yeniModeller.values()], yeniTedarikciler: [...yeniTed.values()].flat() };
}

/** Borç yazılacak satırların faturaları: aynı tedarikçinin aynı numaralı faturası tektir, numarasız her araç ayrı alıştır */
export function alisGruplari<T extends { tedarikciId: number; faturaNo: string | null; tarih: Date }>(satirlar: T[]): { tedarikciId: number; faturaNo: string | null; tarih: Date; satirlar: T[] }[] {
  const g = new Map<string, T[]>();
  satirlar.forEach((x, i) => { const a = x.faturaNo ? `${x.tedarikciId}:${x.faturaNo}` : `#${i}`; g.set(a, [...(g.get(a) ?? []), x]); });
  // tedarikçi kilitleri hep aynı sırayla alınsın
  return [...g.values()].sort((a, b) => a[0].tedarikciId - b[0].tedarikciId).map((l) => ({ tedarikciId: l[0].tedarikciId, faturaNo: l[0].faturaNo, tarih: new Date(Math.min(...l.map((x) => x.tarih.getTime()))), satirlar: l }));
}
