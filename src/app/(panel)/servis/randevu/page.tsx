import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Sekmeler } from "@/components/Liste";
import { SuzForm } from "@/components/SuzForm";
import { BaglantiButon, Etiket, Kart, SayfaBaslik, Secim } from "@/components/ui";
import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { saat, tarih, telefonGoster } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { RANDEVU_DURUM_AD, RANDEVU_DURUM_RENK, doluluk, gunBasi, gunDakikasi, gunKaydir, gunKodu, haftaGunleri, randevuAlinir, randevuZamani, sureYazisi, takvimAraligi } from "@/lib/randevuHesap";
import { servisAyarlari } from "@/lib/servis";
import { ACIK_DURUMLAR } from "@/lib/servisHesap";
import { yetkiVar } from "@/lib/yetki";
import { GelmediButonu, RandevuIptal } from "./RandevuFormu";
import { Doluluk, Takvim, type TakvimRandevusu, type TakvimSutunu } from "./Takvim";
import { hatirlatmaBagi, izinliler } from "./veri";

export const metadata = { title: "Servis randevuları" };

const ALANLAR = { teknisyen: { select: { adSoyad: true } } } satisfies Prisma.ServisRandevuInclude;
type Randevu = Prisma.ServisRandevuGetPayload<{ include: typeof ALANLAR }>;
const gunAdi = (g: string) => new Date(`${g}T12:00:00Z`).toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

type Gorunum = "gun" | "hafta" | "liste";
const kisaGun = (g: string) => new Date(`${g}T12:00:00Z`).toLocaleDateString("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" });
const haftaninGunu = (g: string) => new Date(`${g}T12:00:00Z`).toLocaleDateString("tr-TR", { weekday: "long", timeZone: "UTC" });

/**
 * Randevu takvimi. Gün: her teknisyen bir sütun. Hafta: her gün bir sütun, altında teknisyenlerin doluluğu. Liste: düğmeleriyle kartlar.
 * Boş yere basınca o saate randevu açılır, randevu sürüklenince taşınır.
 */
export default async function Randevular({ searchParams }: { searchParams: Promise<{ hafta?: string; gun?: string; gorunum?: string; teknisyen?: string }> }) {
  const k = await yetkiIste("servis.islem");
  const verir = yetkiVar(k, "servis.randevu");
  const p = await searchParams;
  const simdi = new Date(), bugun = gunKodu(simdi);
  const gorunum: Gorunum = p.gorunum === "gun" || p.gorunum === "liste" ? p.gorunum : "hafta";
  const istenen = p.gun ?? p.hafta, gun = istenen && randevuZamani(istenen, "12:00") ? istenen : bugun;
  const gunler = gorunum === "gun" ? [gun] : haftaGunleri(gun);
  // gün görünümünde bütün teknisyenler yan yanadır, süzülmez
  const teknisyenId = gorunum === "gun" ? null : Number(p.teknisyen) || null;
  const suz = teknisyenId ? { teknisyenId } : {};
  const [hafta, gecmis, kisiler, ayar, firma, izinli, atolye] = await Promise.all([
    db.servisRandevu.findMany({ where: { ...suz, tarih: { gte: randevuZamani(gunler[0], "00:00")!, lt: randevuZamani(gunKaydir(gunler.at(-1)!, 1), "00:00")! } }, orderBy: { tarih: "asc" }, include: ALANLAR }),
    db.servisRandevu.findMany({ where: { ...suz, durum: "BEKLIYOR", tarih: { lt: gunBasi(simdi) } }, orderBy: { tarih: "asc" }, take: 50, include: ALANLAR }),
    db.kullanici.findMany({ where: { rol: { in: ["SERVIS", "YONETICI"] } }, select: { id: true, adSoyad: true, rol: true, aktif: true }, orderBy: { adSoyad: "asc" } }),
    servisAyarlari(),
    uygulamaAdi(),
    izinliler(gunler),
    db.servisKaydi.groupBy({ by: ["teknisyenId"], where: { durum: { in: ACIK_DURUMLAR } }, _count: true }),
  ]);
  const teknisyenler = kisiler.filter((t) => t.aktif);
  // yönetici yalnız randevusu varsa sütun açar; hiç servis personeli yoksa işi yapan odur
  const servisVar = teknisyenler.some((t) => t.rol === "SERVIS"), gorevli = new Set(hafta.map((r) => r.teknisyenId));
  const sutunluk = kisiler.filter((t) => gorevli.has(t.id) || (t.aktif && (t.rol === "SERVIS" || !servisVar)));
  const adres = (g: string, v: { gorunum?: Gorunum; teknisyen?: number | null } = {}) => {
    const g2 = v.gorunum ?? gorunum, t = v.teknisyen === undefined ? teknisyenId : v.teknisyen;
    return `/servis/randevu?${new URLSearchParams({ ...(g2 === "hafta" ? {} : { gorunum: g2 }), gun: g, ...(t ? { teknisyen: String(t) } : {}) })}`;
  };
  const adim = gorunum === "gun" ? 1 : 7;
  const gorunen = hafta.filter((r) => r.durum !== "IPTAL"), iptaller = hafta.filter((r) => r.durum === "IPTAL");
  const dolu = (t: number, g: string) => doluluk(hafta.filter((r) => r.teknisyenId === t && gunKodu(r.tarih) === g), ayar.mesai.calisma);
  const sutunlar: TakvimSutunu[] = gorunum === "gun"
    ? [
        ...sutunluk.map((t) => ({ a: `t${t.id}`, ad: t.adSoyad, gun, teknisyenId: t.id, bugun: gun === bugun, tatil: ayar.tatiller.has(gun), izinli: izinli.has(`${t.id}-${gun}`), doluluk: dolu(t.id, gun), atolye: { adet: atolye.find((x) => x.teknisyenId === t.id)?._count ?? 0, href: `/servis?gorunum=pano&teknisyen=${t.id}` } })),
        { a: "t0", ad: "Teknisyen atanmadı", gun, teknisyenId: null, bugun: gun === bugun, tatil: ayar.tatiller.has(gun), izinli: false },
      ]
    : gunler.map((g) => ({ a: g, ad: haftaninGunu(g), alt: kisaGun(g), gun: g, bugun: g === bugun, tatil: ayar.tatiller.has(g), izinli: !!teknisyenId && izinli.has(`${teknisyenId}-${g}`), href: adres(g, { gorunum: "gun", teknisyen: null }) }));
  const bloklar: TakvimRandevusu[] = gorunen.map((r) => ({ id: r.id, sutun: gorunum === "gun" ? `t${r.teknisyenId ?? 0}` : gunKodu(r.tarih), bas: gunDakikasi(r.tarih), sureDk: r.sureDk, ad: r.musteriAd, arac: [[r.marka, r.model].filter(Boolean).join(" ") || r.cihaz, r.plaka].filter(Boolean).join(" · "), konu: r.konu, teknisyen: r.teknisyen?.adSoyad ?? null, durum: r.durum }));

  const satir = (r: Randevu, gunYaz = false) => {
    const wa = r.durum === "BEKLIYOR" && r.tarih > simdi ? hatirlatmaBagi(r, firma) : null;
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
  const dugme = "rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm hover:bg-zinc-50";
  return (
    <>
      <SayfaBaslik baslik="Servis randevuları" aciklama={gorunum === "gun" ? `${gunAdi(gun)}${gun === bugun ? ", bugün" : ""}` : `${gunAdi(gunler[0])} - ${gunAdi(gunler[6])}`} sag={verir && <BaglantiButon href={gun > bugun && gorunum === "gun" ? `/servis/randevu/yeni?gun=${gun}` : "/servis/randevu/yeni"}>Randevu ver</BaglantiButon>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Sekmeler ad="Görünüm" className="" l={([["gun", "Gün"], ["hafta", "Hafta"], ["liste", "Liste"]] as const).map(([a, ad]) => ({ ad, href: adres(a === "gun" && gunler.includes(bugun) ? bugun : gun, { gorunum: a, teknisyen: a === "gun" ? null : teknisyenId }), secili: a === gorunum }))} />
        <span className="ml-2 flex items-center gap-2">
          <Link href={adres(gunKaydir(gun, -adim))} className={dugme} aria-label={gorunum === "gun" ? "Önceki gün" : "Önceki hafta"}>‹</Link>
          <Link href={adres(bugun)} className={dugme}>{gorunum === "gun" ? "Bugün" : "Bu hafta"}</Link>
          <Link href={adres(gunKaydir(gun, adim))} className={dugme} aria-label={gorunum === "gun" ? "Sonraki gün" : "Sonraki hafta"}>›</Link>
        </span>
        {gorunum === "gun" && <a href={`/yazdir/servis-isleri?gun=${gun}`} target="_blank" rel="noreferrer" className={`${dugme} ml-auto`}>Günün işlerini yazdır</a>}
        {gorunum !== "gun" && teknisyenler.length > 1 && (
          <SuzForm action="/servis/randevu" className="ml-auto flex items-center gap-2">
            {gorunum === "liste" && <input type="hidden" name="gorunum" value="liste" />}
            <input type="hidden" name="gun" value={gun} />
            <Secim key={teknisyenId ?? 0} name="teknisyen" defaultValue={String(teknisyenId ?? "")} aria-label="Teknisyen" className="!w-48"><option value="">Teknisyen: hepsi</option>{teknisyenler.map((t) => <option key={t.id} value={t.id}>{t.adSoyad}</option>)}</Secim>
          </SuzForm>
        )}
      </div>
      {gecmis.length > 0 && (
        <Kart baslik="Günü geçti, sonucu işaretlenmedi" className="mb-4 border-amber-300">
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{gecmis.map((r) => satir(r, true))}</ul>
        </Kart>
      )}
      {gorunum === "liste" ? (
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
      ) : (
        <>
          <Takvim key={gorunum} sutunlar={sutunlar} randevular={bloklar} aralik={takvimAraligi(ayar.mesai, bloklar)} mesai={{ bas: ayar.mesai.bas, bit: ayar.mesai.bit }} calisma={ayar.mesai.calisma} simdi={gunDakikasi(simdi)} bugun={bugun} verir={verir} />
          {verir && <p className="mt-2 text-xs text-zinc-500">Boş bir saate basınca randevu açılır, randevuyu sürükleyince taşınır.</p>}
          {gorunum === "hafta" && sutunluk.length > 0 && (
            <Kart baslik="Teknisyenlerin doluluğu" className="mt-4">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[44rem] table-fixed text-sm">
                  <thead className="text-left text-xs text-zinc-600"><tr><th className="w-40 pb-2 font-medium">Teknisyen</th>{gunler.map((g) => <th key={g} className="px-2 pb-2 font-medium">{haftaninGunu(g)}</th>)}</tr></thead>
                  <tbody className="divide-y divide-zinc-100">
                    {sutunluk.filter((t) => !teknisyenId || t.id === teknisyenId).map((t) => (
                      <tr key={t.id}>
                        <td className="truncate py-2 pr-2" title={t.adSoyad}>{t.adSoyad}</td>
                        {gunler.map((g) => {
                          const d = dolu(t.id, g);
                          return <td key={g} className="px-2 py-2"><Link href={adres(g, { gorunum: "gun", teknisyen: null })} className="block rounded hover:bg-zinc-50">{izinli.has(`${t.id}-${g}`) ? <span className="text-xs text-amber-700">izinli{d.dakika > 0 && `, ${sureYazisi(d.dakika)} randevu`}</span> : ayar.tatiller.has(g) && !d.dakika ? <span className="text-xs text-zinc-400">tatil</span> : <Doluluk d={d} calisma={ayar.mesai.calisma} />}</Link></td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Kart>
          )}
          {iptaller.length > 0 && (
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer text-zinc-600">İptal edilen {iptaller.length} randevu</summary>
              <ul className="mt-2 space-y-1">{iptaller.map((r) => <li key={r.id}><Link href={`/servis/randevu/${r.id}`} className="hover:underline">{tarih(r.tarih)} {saat(r.tarih)} · {r.musteriAd}</Link>{r.iptalNedeni && <span className="text-zinc-500"> · {r.iptalNedeni}</span>}</li>)}</ul>
            </details>
          )}
        </>
      )}
    </>
  );
}
