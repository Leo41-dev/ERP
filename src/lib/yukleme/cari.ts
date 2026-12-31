import { cariDogrula, type CariVeri } from "../dogrulama/cari";
import { anahtar, eposta, kimlikAyir, telefon } from "../normalize";
import { baslikAnahtari, hucreKod, type Esleme } from "./alanlar";
import type { SatirSonucu, Sonuc } from "./sonuc";
import type { Hucre, Satir } from "./tablo";

export type CariMevcut = { id: number; unvan: string; tckn: string | null; vkn: string | null; telefon: string | null };

/** Vergi kimlik numarası denetim basamağı */
export function vknGecerli(v: string): boolean {
  if (!/^\d{10}$/.test(v)) return false;
  const t = [...v.slice(0, 9)].reduce((s, c, i) => {
    const a = (Number(c) + 9 - i) % 10;
    const b = (a * 2 ** (9 - i)) % 9;
    return s + (a !== 0 && b === 0 ? 9 : b);
  }, 0);
  return (10 - (t % 10)) % 10 === Number(v[9]);
}

const ROL = (s: string): CariVeri["rol"] | null => {
  const k = baslikAnahtari(s);
  const t = /TEDARIK|SATICI/.test(k), m = /MUSTERI|ALICI/.test(k);
  return (t && m) || k === "HERIKISI" ? "MUSTERI_TEDARIKCI" : t ? "TEDARIKCI" : m ? "MUSTERI" : null;
};

/** Listeyi kayıtlı carilerle karşılaştırır; hiçbir şey yazmaz. Borç ve alacak sütunu bilerek yoktur. */
export function carileriDenetle(satirlar: Satir[], e: Esleme, mevcut: CariMevcut[]): Sonuc<CariVeri> {
  const kimlikler = new Map(mevcut.flatMap((c) => [c.tckn, c.vkn].flatMap((k) => (k ? [[k, c] as const] : []))));
  const adlar = new Map<string, CariMevcut[]>(), teller = new Map<string, CariMevcut[]>();
  const ekle = (m: Map<string, CariMevcut[]>, k: string | null, c: CariMevcut) => { if (k) m.set(k, [...(m.get(k) ?? []), c]); };
  for (const c of mevcut) { ekle(adlar, anahtar(c.unvan), c); ekle(teller, c.telefon, c); }
  const dosya = new Map<string, { no: number; kimlik: string | null }>();

  const sonuc: SatirSonucu<CariVeri>[] = [];
  for (const { no, h } of satirlar) {
    const al = (a: string): Hucre => (a in e ? (h[e[a]] ?? null) : null);
    const y = (a: string) => al(a)?.y ?? "";
    if (!Object.values(e).some((i) => h[i])) continue;
    const hatalar: string[] = [], uyarilar: string[] = [], notlar = [y("not")];

    // TCKN ve VKN ayrı sütunlardaysa dolu ve geçerli olan alınır; "11111111111" kimliksiz satışın yer tutucusudur
    let kimlik = "";
    const okunan = ["kimlik", "vkn"].flatMap((a) => {
      const r = hucreKod(al(a), a === "vkn" ? "Vergi no" : "TCKN / VKN");
      if (r.hata) hatalar.push(r.hata);
      let k = r.deger.replace(/\D/g, "");
      if (k.length === 9 && al(a)?.n !== undefined && vknGecerli(`0${k}`)) k = `0${k}`; // Excel baştaki sıfırı atmış
      if (/^(\d)\1*$/.test(k)) { uyarilar.push(`${k} gerçek kimlik numarası değil, boş bırakılacak.`); return []; }
      return r.deger && !k ? [r.deger] : k ? [k] : [];
    });
    if (okunan.length) {
      kimlik = okunan.find((k) => { const x = kimlikAyir(k); return x.vkn || x.tckn; }) ?? "";
      if (!kimlik) hatalar.push(`Kimlik / vergi numarası geçersiz: ${okunan.join(", ")}.`);
      else if (okunan.length > 1 && okunan[0] !== okunan[1]) {
        const diger = okunan.find((k) => k !== kimlik);
        if (diger) { uyarilar.push(`İki kimlik numarası var, ${kimlik} alınacak; diğeri nota yazılacak.`); notlar.push(`Diğer kimlik no: ${diger}`); }
      }
    }

    // bir hücrede iki numara olabilir; okunamayan numara kaybolmasın diye nota yazılır
    const numaralar: string[] = [];
    for (const a of ["telefon", "telefon2"]) {
      if (!y(a)) continue;
      const parca = telefon(y(a)) ? [y(a)] : y(a).split(/[/,;\n]| - /).map((x) => x.trim()).filter(Boolean);
      for (const p of parca) {
        const t = telefon(p);
        if (t && numaralar.length < 2) { if (!numaralar.includes(t)) numaralar.push(t); }
        else if (!t || !numaralar.includes(t)) { uyarilar.push(t ? `Üçüncü telefon nota yazılacak: ${p}.` : `Telefon okunamadı, nota yazılacak: ${p}.`); notlar.push(`Telefon: ${p}`); }
      }
    }
    if (y("eposta") && !eposta(y("eposta"))) { uyarilar.push(`E-posta geçersiz, nota yazılacak: ${y("eposta")}.`); notlar.push(`E-posta: ${y("eposta")}`); }
    const rol = y("rol") ? ROL(y("rol")) : "MUSTERI";
    if (!rol) uyarilar.push(`Rol tanınmadı ("${y("rol")}"), müşteri olarak yüklenecek.`);

    const { veri, hatalar: h1 } = cariDogrula({
      unvan: `${y("unvan")} ${y("soyad")}`, kimlikNo: kimlik, vergiDairesi: y("daire"), telefon: numaralar[0], telefon2: numaralar[1],
      eposta: eposta(y("eposta")) ?? "", il: y("il"), ilce: y("ilce"), acikAdres: y("adres"), rol: rol ?? "MUSTERI", not: notlar.filter(Boolean).join("\n"),
    });
    hatalar.push(...Object.values(h1));

    const no_ = veri.tckn ?? veri.vkn;
    const ad = anahtar(veri.unvan);
    const adas = adlar.get(ad) ?? [], telAyni = veri.telefon ? (teller.get(veri.telefon) ?? []) : [];
    const kesin = (no_ && kimlikler.get(no_)) || adas.find((c) => telAyni.includes(c) && !(no_ && (c.tckn ?? c.vkn))) || (!no_ && !veri.telefon && adas[0]) || null;
    if (ad && kesin) { sonuc.push({ no, durum: "kayitli", veri, hatalar: [], uyarilar: [], eslesen: kesin.unvan }); continue; }

    const izler = [no_ && `k:${no_}`, veri.telefon && `t:${ad}:${veri.telefon}`, !no_ && !veri.telefon && `a:${ad}`].filter((x): x is string => !!x);
    const once = ad ? izler.map((x) => dosya.get(x)).find((x) => x && !(no_ && x.kimlik && x.kimlik !== no_)) : undefined;
    if (once) hatalar.push(`Dosyadaki ${once.no}. satırla aynı kişi ya da firma.`);
    else for (const x of izler) dosya.set(x, { no, kimlik: no_ });

    // iki tarafın da kimlik numarası varsa ve farklıysa ayrı kişilerdir (aynı ad, aynı aile telefonu)
    const benzer = [...adas, ...telAyni].find((c) => !(no_ && (c.tckn ?? c.vkn)));
    sonuc.push({ no, durum: hatalar.length ? "hata" : benzer ? "benzer" : "yeni", veri, hatalar, uyarilar, ...(benzer ? { eslesen: benzer.unvan } : {}) });
  }
  return { satirlar: sonuc, yeniGruplar: [], yeniMarkalar: [] };
}
