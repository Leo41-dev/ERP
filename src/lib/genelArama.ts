import "server-only";
import { belgeNoGoster } from "./belgeSeriHesap";
import { ARAC_DURUM_AD, miktar, satisDurumAd, tarih, telefonGoster } from "./bicim";
import { aramaRakami, cariAra } from "./cariAra";
import { FIS_AD } from "./cariFisHesap";
import { db } from "./db";
import { ekranlariBul, type AramaGrubu } from "./genelAramaHesap";
import { belgeNoAra } from "./liste";
import { menuOgeleri } from "./moduller";
import { okutulanKod } from "./okutma";
import { SERVIS_DURUM_AD } from "./servisHesap";
import { buyukHarfler, urunSuzgeci } from "./stokTanim";
import { satisSuzgeci, yalnizKendi, yetkiVar, type Yetkili } from "./yetki";

/** Bir grupta gösterilen sonuç; fazlası bölümün kendi listesinde */
const KAC = 5;
const adres = (yol: string, q: string, ek = "") => `${yol}?q=${encodeURIComponent(q)}${ek}`;

/**
 * Her yerden arama: tek kutudan cari, araç, ürün, belge ve ekran. Her grup kendi yetkisiyle aranır,
 * listedeki satır süzgeçleri (yalnız kendi satışları gibi) burada da geçerlidir; sonuçta tutar yazılmaz.
 */
export async function genelAra(k: Yetkili & { cokluDepo?: boolean }, ham: string): Promise<AramaGrubu[]> {
  const q = ham.trim().slice(0, 100);
  if (q.length < 2) return [];
  const buyuk = buyukHarfler(q);
  const telefon = aramaRakami(q).replace(/^(90|0)(?=5)/, "");
  const bitisik = q.toLocaleUpperCase("tr-TR").replace(/\s/g, ""), kod = okutulanKod(q);
  const no = belgeNoAra(q);
  const icerir = <T extends string>(alan: T) => buyuk.map((b) => ({ [alan]: { contains: b } })) as Record<T, { contains: string }>[];
  // satış ve servis, bulunan müşterilerin kayıtlarını da getirir; ad ve telefon araması cari aramasıyla aynıdır
  const bulunan = yetkiVar(k, "cari.gor", "satis.gor", "satis.teslim", "servis.islem", "musteriSiparisi") ? await cariAra(q, { sinir: 50 }) : [];
  const cariId = { in: bulunan.map((c) => c.id) };
  const satisGorur = yetkiVar(k, "satis.gor", "satis.teslim");

  const cariler = yetkiVar(k, "cari.gor") ? bulunan : [];
  const [araclar, urunler, satislar, servisler, teklifler, siparisler, fisler] = await Promise.all([
    yetkiVar(k, "arac.gor") ? db.arac.findMany({
      where: { OR: [{ sase: { contains: kod } }, { plaka: { contains: bitisik } }, { motorNo: { contains: kod } }, ...buyuk.map((b) => ({ model: { OR: [{ model: { contains: b } }, { altModel: { contains: b } }] } }))] },
      orderBy: { id: "desc" }, take: KAC + 1, select: { id: true, sase: true, plaka: true, durum: true, model: { select: { model: true, altModel: true, marka: { select: { ad: true } } } } },
    }) : [],
    yetkiVar(k, "stok.gor") ? db.urun.findMany({ where: { aktif: true, OR: [urunSuzgeci({ q }), { kod, tur: { not: "ARAC" } }] }, orderBy: { ad: "asc" }, take: KAC + 1, select: { id: true, kod: true, ad: true, tur: true, miktar: true, birim: true, barkod: true, yeniUrun: { select: { kod: true } } } }) : [],
    satisGorur ? db.satis.findMany({
      where: { AND: [{ OR: [...(no !== null ? [{ formNo: no }] : []), { belgeNo: { contains: kod } }, { faturaNo: { contains: kod } }, { cariId }, { kalemler: { some: { arac: { plaka: { contains: bitisik } } } } }] }, satisSuzgeci(k)] },
      orderBy: { formNo: "desc" }, take: KAC + 1, select: { id: true, formNo: true, belgeNo: true, tarih: true, durum: true, fisTarihi: true, cari: { select: { unvan: true } } },
    }) : [],
    yetkiVar(k, "servis.islem") ? db.servisKaydi.findMany({
      where: { OR: [...(no !== null ? [{ servisNo: no }] : []), { belgeNo: { contains: kod } }, { seriNo: { contains: kod } }, { plaka: { contains: bitisik } }, { cariId }] },
      orderBy: { id: "desc" }, take: KAC + 1, select: { id: true, servisNo: true, belgeNo: true, durum: true, kabulTarihi: true, cihaz: true, marka: true, model: true, plaka: true, cari: { select: { unvan: true } } },
    }) : [],
    yetkiVar(k, "teklif") ? db.teklif.findMany({
      where: { ...yalnizKendi(k), OR: [...(no !== null ? [{ teklifNo: no }] : []), { belgeNo: { contains: kod } }, ...icerir("musteriAd"), ...(telefon ? [{ telefon: { contains: telefon } }] : [])] },
      orderBy: { id: "desc" }, take: KAC + 1, select: { id: true, teklifNo: true, belgeNo: true, tarih: true, musteriAd: true },
    }) : [],
    yetkiVar(k, "musteriSiparisi") ? db.musteriSiparisi.findMany({
      where: { OR: [{ belgeNo: { contains: kod } }, { cariId }] },
      orderBy: { id: "desc" }, take: KAC + 1, select: { id: true, belgeNo: true, tarih: true, iptalZamani: true, cari: { select: { unvan: true } }, satirlar: { orderBy: { sira: "asc" }, take: 1, select: { ad: true } } },
    }) : [],
    yetkiVar(k, "finans.gor") ? db.cariFisi.findMany({ where: { OR: [{ belgeNo: { contains: kod } }, { faturaNo: { contains: kod } }] }, orderBy: { id: "desc" }, take: KAC + 1, select: { belgeNo: true, tur: true, tarih: true, faturaNo: true, cari: { select: { unvan: true } } } }) : [],
  ]);

  const grup = <T,>(ad: string, l: T[], tumu: string, satir: (x: T) => AramaGrubu["sonuclar"][number]): AramaGrubu => ({ ad, sonuclar: l.slice(0, KAC).map(satir), ...(l.length > KAC ? { tumu } : {}) });
  const yaz = (...p: (string | null | undefined | false)[]) => p.filter(Boolean).join(" · ");
  // okutulan barkod ya da ürün kodu tam eşleşirse o ürün başta
  const tam = (u: { kod: string; barkod: string | null }) => (u.barkod === q || u.kod === kod ? 0 : 1);
  return [
    { ad: "Ekranlar", sonuclar: ekranlariBul(menuOgeleri(k), q).map((e) => ({ ad: e.ad, not: e.modul, href: e.href })) },
    grup("Cariler", cariler, adres("/musteriler", q), (c) => ({ ad: c.unvan, not: yaz(c.telefon && telefonGoster(c.telefon), c.il), href: `/musteriler/${c.id}` })),
    grup("Araçlar", araclar, adres("/araclar", q), (a) => ({ ad: a.sase, not: yaz(a.model && `${a.model.marka.ad} ${a.model.altModel || a.model.model}`, a.plaka, ARAC_DURUM_AD[a.durum]), href: `/araclar/${a.id}` })),
    grup("Ürünler", [...urunler].sort((a, b) => tam(a) - tam(b)), adres("/stok", q), (u) => ({ ad: u.ad, not: yaz(u.kod, u.tur !== "HIZMET" && `${miktar(u.miktar)} ${u.birim}`, u.yeniUrun && `yerine ${u.yeniUrun.kod} geçti`), href: `/stok/${u.id}`, ...(tam(u) ? {} : { tam: true as const }) })),
    grup("Servis kayıtları", servisler, adres("/servis", q, "&durum=HEPSI"), (s) => ({ ad: `${belgeNoGoster(s.belgeNo, s.servisNo)} · ${s.cari.unvan}`, not: yaz([s.cihaz, s.marka, s.model].filter(Boolean).join(" "), s.plaka, SERVIS_DURUM_AD[s.durum], tarih(s.kabulTarihi)), href: `/servis/${s.id}` })),
    grup("Satışlar", satislar, adres("/satislar", q), (s) => ({ ad: `${belgeNoGoster(s.belgeNo, s.formNo)} · ${s.cari.unvan}`, not: yaz(tarih(s.tarih), satisDurumAd(s)), href: `/satislar/${s.id}` })),
    grup("Teklifler", teklifler, adres("/teklifler", q), (t) => ({ ad: `${belgeNoGoster(t.belgeNo, t.teklifNo)} · ${t.musteriAd}`, not: tarih(t.tarih), href: `/teklifler/${t.id}` })),
    grup("Müşteri siparişleri", siparisler, adres("/musteri-siparis", q), (s) => ({ ad: `${s.belgeNo} · ${s.cari.unvan}`, not: yaz(s.satirlar[0]?.ad, tarih(s.tarih), s.iptalZamani && "İptal"), href: `/musteri-siparis/${s.id}` })),
    grup("Cari fişleri", fisler, adres("/cari-fis", q), (x) => ({ ad: `${x.belgeNo} · ${x.cari.unvan}`, not: yaz(FIS_AD[x.tur], x.faturaNo, tarih(x.tarih)), href: adres("/cari-fis", x.belgeNo) })),
  ].filter((g) => g.sonuclar.length);
}
