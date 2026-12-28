import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { BaglantiButon, Etiket, Kart, SayfaBaslik } from "@/components/ui";
import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { saat, tarih, telefonGoster } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { RANDEVU_DURUM_AD, RANDEVU_DURUM_RENK, gunBasi, gunKaydir, gunKodu, haftaGunleri, randevuAlinir, randevuZamani } from "@/lib/randevuHesap";
import { servisAyarlari } from "@/lib/servis";
import { whatsappBaglanti } from "@/lib/servisHesap";
import { yetkiVar } from "@/lib/yetki";
import { GelmediButonu, RandevuIptal } from "./RandevuFormu";

export const metadata = { title: "Servis randevuları" };

const ALANLAR = { teknisyen: { select: { adSoyad: true } } } satisfies Prisma.ServisRandevuInclude;
type Randevu = Prisma.ServisRandevuGetPayload<{ include: typeof ALANLAR }>;
const gunAdi = (g: string) => new Date(`${g}T12:00:00Z`).toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export default async function Randevular({ searchParams }: { searchParams: Promise<{ hafta?: string; teknisyen?: string }> }) {
  const k = await yetkiIste("servis.islem");
  const verir = yetkiVar(k, "servis.randevu");
  const p = await searchParams;
  const simdi = new Date(), bugun = gunKodu(simdi);
  const gunler = haftaGunleri(p.hafta && randevuZamani(p.hafta, "12:00") ? p.hafta : bugun);
  const teknisyenId = Number(p.teknisyen) || null;
  const suz = teknisyenId ? { teknisyenId } : {};
  const [hafta, gecmis, teknisyenler, ayar, firma] = await Promise.all([
    db.servisRandevu.findMany({ where: { ...suz, tarih: { gte: randevuZamani(gunler[0], "00:00")!, lt: randevuZamani(gunKaydir(gunler[6], 1), "00:00")! } }, orderBy: { tarih: "asc" }, include: ALANLAR }),
    db.servisRandevu.findMany({ where: { ...suz, durum: "BEKLIYOR", tarih: { lt: gunBasi(simdi) } }, orderBy: { tarih: "asc" }, take: 50, include: ALANLAR }),
    db.kullanici.findMany({ where: { aktif: true, rol: { in: ["SERVIS", "YONETICI"] } }, select: { id: true, adSoyad: true }, orderBy: { adSoyad: "asc" } }),
    servisAyarlari(),
    uygulamaAdi(),
  ]);
  const adres = (h: string, t = teknisyenId) => `/servis/randevu?hafta=${h}${t ? `&teknisyen=${t}` : ""}`;

  const satir = (r: Randevu, gunYaz = false) => {
    const wa = r.durum === "BEKLIYOR" && r.tarih > simdi ? whatsappBaglanti(r.telefon, `Merhaba, ${firma} teknik servis. ${tarih(r.tarih)} saat ${saat(r.tarih)} için servis randevunuzu hatırlatırız. Gelemeyecekseniz lütfen haber verin.`) : null;
    return (
      <li key={r.id} className={`rounded-md border p-2 text-xs ${r.durum === "IPTAL" ? "border-zinc-200 bg-zinc-50 text-zinc-400" : "border-zinc-200 bg-white"}`}>
        <div className="flex items-center justify-between gap-1"><b className="text-sm tabular-nums">{gunYaz && `${tarih(r.tarih)} `}{saat(r.tarih)}</b>{r.durum !== "BEKLIYOR" && <Etiket renk={RANDEVU_DURUM_RENK[r.durum]}>{RANDEVU_DURUM_AD[r.durum]}</Etiket>}</div>
        <Link href={`/servis/randevu/${r.id}`} className="block text-sm font-medium hover:underline">{r.musteriAd}</Link>
        <p>{telefonGoster(r.telefon)}</p>
        <p className="text-zinc-600">{[r.marka, r.model].filter(Boolean).join(" ") || r.cihaz}{r.plaka && ` · ${r.plaka}`}</p>
        <p className="line-clamp-2" title={r.konu}>{r.konu}</p>
        {r.teknisyen && <p className="text-zinc-500">{r.teknisyen.adSoyad}</p>}
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
          {randevuAlinir(r.durum) && <Link href={`/servis/yeni?randevu=${r.id}`} className="font-medium text-blue-700 hover:underline">Servise al</Link>}
          {r.servisId && <Link href={`/servis/${r.servisId}`} className="text-blue-700 hover:underline">Servis kaydı</Link>}
          {wa && <a href={wa} target="_blank" rel="noreferrer" className="text-green-700 hover:underline">WhatsApp ile hatırlat</a>}
          {verir && r.durum === "BEKLIYOR" && r.tarih <= simdi && <GelmediButonu id={r.id} />}
          {verir && r.durum === "BEKLIYOR" && <RandevuIptal id={r.id} ad={r.musteriAd} />}
        </div>
      </li>
    );
  };
  const dugme = "rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm hover:bg-zinc-50";
  return (
    <>
      <SayfaBaslik baslik="Servis randevuları" aciklama={`${gunAdi(gunler[0])} - ${gunAdi(gunler[6])}`} sag={verir && <BaglantiButon href="/servis/randevu/yeni">Randevu ver</BaglantiButon>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={adres(gunKaydir(gunler[0], -7))} className={dugme}>Önceki hafta</Link>
        <Link href={adres(bugun)} className={dugme}>Bu hafta</Link>
        <Link href={adres(gunKaydir(gunler[0], 7))} className={dugme}>Sonraki hafta</Link>
        {teknisyenler.length > 1 && (
          <span className="ml-auto flex flex-wrap gap-2 text-sm">
            {[{ id: null, adSoyad: "Herkes" }, ...teknisyenler].map((t) => <Link key={t.id ?? 0} href={`/servis/randevu?hafta=${gunler[0]}${t.id ? `&teknisyen=${t.id}` : ""}`} aria-current={t.id === teknisyenId ? "page" : undefined} className={t.id === teknisyenId ? "rounded-md bg-zinc-900 px-3 py-1.5 text-white" : dugme}>{t.adSoyad}</Link>)}
          </span>
        )}
      </div>
      {gecmis.length > 0 && (
        <Kart baslik="Günü geçti, sonucu işaretlenmedi" className="mb-4 border-amber-300">
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{gecmis.map((r) => satir(r, true))}</ul>
        </Kart>
      )}
      <div className="grid gap-3 md:grid-cols-4 xl:grid-cols-7">
        {gunler.map((g) => {
          const l = hafta.filter((r) => gunKodu(r.tarih) === g);
          return (
            <section key={g} aria-label={gunAdi(g)} className={`rounded-lg border p-2 ${g === bugun ? "border-zinc-900 bg-white" : "border-zinc-200 bg-zinc-50"}`}>
              <div className="mb-2 flex items-start justify-between gap-1">
                <h2 className="text-xs font-semibold">{gunAdi(g)}{g === bugun && <span className="ml-1 font-normal text-zinc-500">bugün</span>}{ayar.tatiller.has(g) && <span className="ml-1 font-normal text-red-600">tatil</span>}</h2>
                {verir && g >= bugun && <Link href={`/servis/randevu/yeni?gun=${g}`} aria-label={`${gunAdi(g)} gününe randevu ver`} title="Randevu ver" className="rounded px-1.5 text-base leading-none text-zinc-500 hover:bg-zinc-200">+</Link>}
              </div>
              {l.length ? <ul className="space-y-2">{l.map((r) => satir(r))}</ul> : <p className="py-3 text-center text-xs text-zinc-400">Randevu yok</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}
