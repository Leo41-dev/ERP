import "server-only";
import { belgeNoGoster } from "../../belgeSeriHesap";
import { acikSatislar, cariBakiyeleri } from "../../cari";
import { db } from "../../db";
import { PORTFOYDE, hesapBakiyeleri } from "../../finans";
import { hesapYolu } from "../../hesapBolum";
import { NAKIT_ZAMAN, cariFarki, nakitZamani } from "../../nakitHesap";
import { para } from "../../normalize";
import { trKunye } from "../../panoHesap";
import { personelBakiyeleri } from "../../personel";
import { ayAdi } from "../../personelHesap";
import { beklenenTutar, tekrarlayanlar } from "../../tekrar";
import { odenmeyenler } from "../../tekrarHesap";
import { yetkiVar } from "../../yetki";
import type { Rapor, Satir } from "../tur";
import { s0 } from "./ortak";

const ACIK = `s_zaman=${Object.values(NAKIT_ZAMAN).slice(0, 6).join("&s_zaman=")}`;

const nakitAkisi: Rapor = {
  a: "nakit-akisi", modul: "finans", ad: "Nakit akışı (beklenen)", yetki: ["finans.gor", "tahsilat.yonet", "cari.bakiye"], sirala: "vade", olcu: "giris",
  aciklama:
    "Bugünkü kasa ve banka parasıyla başlar; vadesi gelecek çek, senet ve alacakları ekler, ödenecekleri düşer. “Birikimli”, o güne kadar hepsi beklendiği gibi gerçekleşirse elde kalacak paradır. Vadesi geçmiş olanlar bugün beklenir sayılır. Sonra ödenecek masraf faturaları vadelerinde çıkar. Vadesi yazılmamış alacak ve borçlar en sonda, tarihsizdir. Yalnız TL hesaplar; yazılıp ödenmemiş maaşlar tek satırdadır. Kira gibi tekrarlayan giderler (Kasa → Tekrarlayan giderler) önümüzdeki 3 ay için sayılır, tutarı değişenlerde son ödenen tutar alınır. Sonraki ayların maaşı gibi henüz girilmemiş giderler yoktur.",
  kolonlar: [
    { a: "zaman", ad: "Ne zaman", tur: "metin", suz: true, grup: true, adaGore: true },
    { a: "vade", ad: "Beklenen gün", tur: "tarih" },
    { a: "asilVade", ad: "Yazılı vade", tur: "tarih", gizli: true },
    { a: "tur", ad: "Tür", tur: "metin", suz: true, grup: true },
    { a: "cari", ad: "Cari / hesap", tur: "metin", grup: true },
    { a: "belge", ad: "Belge no", tur: "metin" },
    { a: "aciklama", ad: "Açıklama", tur: "metin", gizli: true },
    { a: "giris", ad: "Girecek", tur: "tl", top: "toplam" },
    { a: "cikis", ad: "Çıkacak", tur: "tl", top: "toplam" },
    { a: "net", ad: "Net", tur: "tl", top: "toplam" },
    { a: "birikimli", ad: "Birikimli", tur: "tl", biriken: ["net", "vade"] },
  ],
  hazir: [
    { ad: "Önümüzdeki dönemler", sorgu: "g1=zaman&g2=tur&gor=ozet" },
    { ad: "Hafta hafta (vadesi belli olanlar)", sorgu: `${ACIK}&g1=vade@hafta&gor=ozet` },
    { ad: "Ay ay (vadesi belli olanlar)", sorgu: `${ACIK}&g1=vade@ay&gor=ozet` },
    { ad: "Gün gün liste", sorgu: "" },
    { ad: "Cariye göre", sorgu: "g1=cari&gor=ozet" },
  ],
  veri: async ({ k }) => {
    const bugun = trKunye(new Date());
    const CARI = { select: { id: true, unvan: true } } as const, TANIM = { select: { ad: true } } as const;
    const [kasa, banka, alinan, verilen, satislar, bakiye, cariler, tekrarlar, masrafFaturalari] = await Promise.all([
      hesapBakiyeleri("kasa"), hesapBakiyeleri("banka"),
      db.tahsilat.findMany({ where: PORTFOYDE, include: { cari: CARI, tanim: TANIM } }),
      db.verilenEvrak.findMany({ where: { tahsilatId: null, odemeTarihi: null, iptalZamani: null }, include: { cari: CARI, tanim: TANIM } }),
      acikSatislar(), cariBakiyeleri(),
      db.cari.findMany({ select: { id: true, unvan: true, rol: true } }),
      tekrarlayanlar({ aktif: true }),
      db.cariFisi.findMany({ where: { tur: "MASRAF", iptalZamani: null, vade: { not: null } }, orderBy: [{ tarih: "desc" }, { id: "desc" }], select: { cariId: true, tutar: true, vade: true, faturaNo: true, belgeNo: true } }),
    ]);
    const satir = (x: { yol: string; tur: string; cari: string; vade: Date | null; giris?: number; cikis?: number; belge?: string | null; aciklama?: string | null }): Satir => {
      const giris = x.giris ?? 0, cikis = x.cikis ?? 0;
      return { _yol: x.yol, zaman: nakitZamani(x.vade, bugun), vade: x.vade && x.vade < bugun ? bugun : x.vade, asilVade: x.vade, tur: x.tur, cari: x.cari, belge: x.belge ?? null, aciklama: x.aciklama ?? null, giris, cikis, net: para(giris - cikis) };
    };
    const hesaplar = [...kasa, ...banka].filter((h) => h.paraBirimi === "TRY" && h.bakiye);
    const elde = hesaplar.filter((h) => h.tur === "KASA" || h.tur === "BANKA").map((h): Satir => ({ ...satir({ yol: hesapYolu(h), tur: h.tur === "KASA" ? "Kasadaki para" : "Bankadaki para", cari: h.ad, vade: bugun, ...(h.bakiye > 0 ? { giris: h.bakiye } : { cikis: -h.bakiye }) }), zaman: NAKIT_ZAMAN.elde, asilVade: null }));
    const digerHesap = hesaplar.filter((h) => h.tur === "POS" || h.tur === "KREDI_KARTI").map((h) => satir({ yol: hesapYolu(h), tur: h.tur === "POS" ? "POS'ta bekleyen" : "Kredi kartı", cari: h.ad, vade: null, ...(h.bakiye > 0 ? { giris: h.bakiye } : { cikis: -h.bakiye }) }));

    // açık satışlar carinin gerçek bakiyesini tam vermeyebilir (satışa bağlanmamış ödeme, açılış borcu): fark ayrı satıra yazılır
    const satisToplami = new Map<number, number>();
    for (const s of satislar) satisToplami.set(s.cariId, (satisToplami.get(s.cariId) ?? 0) + s.kalan);
    const farklar = cariler.flatMap((c) => {
      const f = cariFarki({ bakiye: bakiye.get(c.id)?.bakiye ?? 0, acikSatis: satisToplami.get(c.id) ?? 0, tedarikci: c.rol !== "MUSTERI" });
      if (!f) return [];
      // borç eskiden yeniye ödenir sayılır: kalan borç, vadesi yazılı en yeni masraf faturalarına dağıtılır, artanı tarihsizdir
      const yol = `/musteriler/${c.id}`, vadeli: Satir[] = [];
      let borc = f.cikis ?? 0;
      for (const x of borc ? masrafFaturalari.filter((m) => m.cariId === c.id) : []) {
        const cikis = Math.min(borc, s0(x.tutar));
        if (cikis < 0.01) break;
        vadeli.push(satir({ yol, tur: "Masraf faturası", cari: c.unvan, vade: x.vade, belge: x.faturaNo ?? x.belgeNo, cikis }));
        borc = para(borc - cikis);
      }
      return [...vadeli, ...(!f.cikis || borc >= 0.01 ? [satir({ yol, cari: c.unvan, vade: null, ...f, ...(f.cikis ? { cikis: borc } : {}) })] : [])];
    });
    const maaslar = para([...(await personelBakiyeleri()).values()].reduce((t, x) => t + Math.max(0, x), 0));
    // yürüyen toplam aynı günde bu sırayı izler: önce eldeki para, sonra gecikenler
    return [
      ...elde,
      ...alinan.map((t) => satir({ yol: t.satisId ? `/satislar/${t.satisId}` : `/musteriler/${t.cariId}`, tur: "Alınan çek / senet", cari: t.cari.unvan, vade: t.vade, belge: t.belgeNo, aciklama: [t.tanim.ad, t.aciklama].filter(Boolean).join(" · "), giris: s0(t.tutar) })),
      ...verilen.map((e) => satir({ yol: "/cek-senet?taraf=verilen", tur: "Verilen çek / senet", cari: e.cari.unvan, vade: e.vade, belge: e.evrakNo ?? e.belgeNo, aciklama: [e.tanim.ad, e.aciklama].filter(Boolean).join(" · "), cikis: s0(e.tutar) })),
      ...satislar.map((s) => satir({ yol: `/satislar/${s.id}`, tur: "Açık satış alacağı", cari: s.unvan, vade: s.vade, belge: belgeNoGoster(s.belgeNo, s.formNo), giris: s.kalan })),
      ...tekrarlar.flatMap((t) => {
        const cikis = beklenenTutar(t);
        return cikis ? odenmeyenler(t, t.odenen, new Date(bugun.getTime() + 91 * 86_400_000)).map((d) => satir({ yol: "/finans/tekrar", tur: "Tekrarlayan gider", cari: t.cari?.unvan ?? t.ad, vade: d.vade, aciklama: `${t.ad}, ${ayAdi(d.donem)}`, cikis })) : [];
      }),
      ...(maaslar ? [{ ...satir({ yol: "/personel/odeme", tur: "Ödenmemiş maaşlar", cari: "Personel", vade: null, cikis: maaslar }), ...(yetkiVar(k, "personel.maasIslem") ? {} : { _yol: undefined }) }] : []),
      ...digerHesap, ...farklar,
    ].sort((a, b) => String(a.zaman).localeCompare(String(b.zaman)));
  },
};

export const NAKIT_AKISI_RAPORLARI = [nakitAkisi];
