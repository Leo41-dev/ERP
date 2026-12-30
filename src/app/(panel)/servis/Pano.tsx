import Link from "next/link";
import { ListeOzeti, SuzgecFormu } from "@/components/Liste";
import { Girdi, Secim } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { tarih, telefonGoster } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, listeAdresi, type Suzgecler } from "@/lib/liste";
import { HESAPLANAN, servisListesi } from "@/lib/listeler/servis";
import type { OturumKullanici } from "@/lib/oturum";
import { gunKodu } from "@/lib/randevuHesap";
import { ACIK_DURUMLAR, SERVIS_DURUM_AD, durumaGiris, sonrakiDurum, sureDurumu } from "@/lib/servisHesap";
import { smsAyarlari } from "@/lib/sms/ayar";
import { yetkiVar } from "@/lib/yetki";
import { haberMetinleri } from "./haberMetinleri";
import { PanoSutunlari, type PanoKarti } from "./PanoSutunlari";

/** Bir sütunda en çok bu kadar kart çizilir; kalanı sütunun altındaki bağlantıyla listede açılır */
const SUTUN_SINIRI = 40;

/** Atölyedeki açık işler, her durum bir sütun. Kart sürüklenince ya da "Durum"dan işin durumu değişir. */
export async function Pano({ k, p }: { k: OturumKullanici; p: Suzgecler }) {
  const durum = p.durum && p.durum in HESAPLANAN ? p.durum : "ACIK";
  const { where, q, teknisyenId, garanti, gun, bugun, ayar } = await servisListesi(k, { q: p.q, teknisyen: p.teknisyen, garanti: p.garanti, cihaz: p.cihaz, durum });
  const [sayilar, sutunlar, teknisyenler, turler, sms] = await Promise.all([
    db.servisKaydi.groupBy({ by: ["durum"], where, _count: true }),
    Promise.all(ACIK_DURUMLAR.map((d) => db.servisKaydi.findMany({
      where: { AND: [where, { durum: d }] }, orderBy: [{ sozTarihi: { sort: "asc", nulls: "last" } }, { kabulTarihi: "asc" }], take: SUTUN_SINIRI,
      include: { cari: { select: { unvan: true, telefon: true } }, teknisyen: { select: { adSoyad: true } }, gecmis: { orderBy: [{ zaman: "desc" }, { id: "desc" }], select: { durum: true, zaman: true } } },
    }))),
    db.kullanici.findMany({ where: { aktif: true, rol: { in: ["SERVIS", "YONETICI"] } }, select: { id: true, adSoyad: true }, orderBy: { adSoyad: "asc" } }),
    db.servisKaydi.groupBy({ by: ["cihaz"], where: { durum: { in: ACIK_DURUMLAR } }, _count: true, orderBy: { cihaz: "asc" } }),
    smsAyarlari(),
  ]);
  const hepsi = sutunlar.flat(), wa = await haberMetinleri(hepsi, ayar, sms, yetkiVar(k, "servis.ucret"));
  const gunSayisi = (d: Date) => Math.round((Date.parse(gunKodu(bugun)) - Date.parse(gunKodu(d))) / 86_400_000);
  const kart = (s: (typeof hepsi)[number]): PanoKarti => {
    const sure = sureDurumu(s, bugun, ayar.azamiGun, ayar.uyariGun, ayar.tatiller), n = gunSayisi(durumaGiris(s.durum, s.gecmis) ?? s.kabulTarihi);
    const gecti = s.durum !== "HAZIR" && !!s.sozTarihi && s.sozTarihi < gun;
    return {
      id: s.id, durum: s.durum, no: belgeNoGoster(s.belgeNo, s.servisNo), musteri: s.cari.unvan, telefon: s.cari.telefon ? telefonGoster(s.cari.telefon) : null, arac: [s.marka, s.model].filter(Boolean).join(" ") || s.cihaz, plaka: s.plaka, sikayet: s.sikayet, garanti: s.garanti, teknisyen: s.teknisyen?.adSoyad ?? null,
      bekleme: n > 0 ? `${n} gündür` : "bugün",
      gun: sure?.seviye === "gecikti" ? { yazi: "yasal süre aşıldı", seviye: "gecikti" } : gecti ? { yazi: `${tarih(s.sozTarihi)} geçti`, seviye: "gecikti" } : sure?.seviye === "yakin" ? { yazi: `yasal ${sure.kalan} iş günü`, seviye: "yakin" } : s.sozTarihi ? { yazi: `söz ${tarih(s.sozTarihi)}`, seviye: "normal" } : null,
      oneri: sonrakiDurum(s.durum, !s.onayZamani && (!s.garanti || Number(s.tahminiTutar ?? 0) > 0)), wa: wa.get(s.id) ?? null,
    };
  };
  const toplam = sayilar.reduce((t, x) => t + x._count, 0);
  return (
    <>
      <SuzgecFormu yol="/servis" p={p} suz={["q", "durum", "teknisyen", "garanti", "cihaz"]} koru={["gorunum"]} className="mb-3">
        <Girdi name="q" defaultValue={q} placeholder="Servis no, müşteri, telefon, şase, plaka, model, arıza" className="!w-auto min-w-32 flex-1" />
        <Secim name="durum" defaultValue={durum === "ACIK" ? "" : durum} className="!w-48" aria-label="İşler"><option value="">Atölyedekilerin hepsi</option>{Object.entries(HESAPLANAN).map(([kod, ad]) => <option key={kod} value={kod}>{ad}</option>)}</Secim>
        {teknisyenler.length > 1 && <Secim name="teknisyen" defaultValue={String(teknisyenId ?? "")} className="!w-44" aria-label="Teknisyen"><option value="">Teknisyen: hepsi</option>{teknisyenler.map((t) => <option key={t.id} value={t.id}>{t.adSoyad}</option>)}</Secim>}
        <Secim name="garanti" defaultValue={garanti === null ? "" : p.garanti} className="!w-36" aria-label="Garanti"><option value="">Garanti: hepsi</option><option value="1">Garantili</option><option value="0">Garanti dışı</option></Secim>
        {turler.length > 1 && <Secim name="cihaz" defaultValue={p.cihaz ?? ""} className="!w-36" aria-label="Cihaz türü"><option value="">Cihaz: hepsi</option>{turler.map((t) => <option key={t.cihaz}>{t.cihaz}</option>)}</Secim>}
      </SuzgecFormu>
      <ListeOzeti d={dilimle(toplam, "1", Math.max(1, toplam))} birim="açık iş" toplamlar={["kartı sürükleyip bırakınca durumu değişir"]}><span className="flex gap-4"><a href={`/yazdir/servis-isleri${teknisyenId ? `?teknisyen=${teknisyenId}` : ""}`} target="_blank" rel="noreferrer" className="hover:text-zinc-900 hover:underline">Günün işlerini yazdır</a><Link href="/servis?durum=TESLIM" className="hover:text-zinc-900 hover:underline">Teslim edilenler listede</Link></span></ListeOzeti>
      <PanoSutunlari
        teslimEder={yetkiVar(k, "servis.teslim")}
        sutunlar={ACIK_DURUMLAR.map((d, i) => ({ durum: d, ad: SERVIS_DURUM_AD[d], adet: sayilar.find((x) => x.durum === d)?._count ?? 0, liste: listeAdresi("/servis", { q: p.q, teknisyen: p.teknisyen, garanti: p.garanti, cihaz: p.cihaz }, { durum: d }), kartlar: sutunlar[i].map(kart) }))}
      />
    </>
  );
}
