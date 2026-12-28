import Link from "next/link";
import type { Prisma, ServisDurum } from "@prisma/client";
import { BaglantiButon, Etiket, Girdi, Hucre, Kart, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { Tus } from "@/components/Tus";
import { tarih, telefonGoster } from "@/lib/bicim";
import { db } from "@/lib/db";
import { belgeNoAra, dilimle, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { servisAyarlari } from "@/lib/servis";
import { ACIK_DURUMLAR, SERVIS_DURUM_AD, SERVIS_DURUM_RENK, sureDurumu } from "@/lib/servisHesap";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

export const metadata = { title: "Teknik servis" };

export default async function ServisListesi({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("servis.islem");
  const p = await searchParams;
  const durum = p.durum && (p.durum in SERVIS_DURUM_AD || p.durum === "HEPSI") ? p.durum : "ACIK";
  const q = (p.q ?? "").trim();
  const teknisyenId = Number(p.teknisyen) || null;
  const rakam = q.replace(/\D/g, "");
  const servisNo = belgeNoAra(q);
  const where: Prisma.ServisKaydiWhereInput = {
    kabulTarihi: tarihKosulu(p),
    ...(durum === "ACIK" ? { durum: { in: ACIK_DURUMLAR } } : durum === "HEPSI" ? {} : { durum: durum as ServisDurum }),
    ...(teknisyenId ? { teknisyenId } : {}),
    ...(q
      ? {
          OR: [
            ...(servisNo !== null ? [{ servisNo }] : []),
            { belgeNo: { contains: q.toLocaleUpperCase("tr-TR") } },
            { cari: { unvan: { contains: q.toLocaleUpperCase("tr-TR") } } },
            ...(rakam.length >= 4 ? [{ cari: { telefon: { contains: rakam.replace(/^0/, "") } } }] : []),
            { seriNo: { contains: q.toLocaleUpperCase("tr-TR") } },
            { plaka: { contains: q.toLocaleUpperCase("tr-TR").replace(/\s/g, "") } },
          ],
        }
      : {}),
  };
  const bugun = new Date();
  const otuzGun = new Date(Date.now() + 30 * 86_400_000);
  const bakimi: Prisma.ServisKaydiWhereInput = { durum: "TESLIM", sonrakiBakimTarihi: { gte: new Date(bugun.toISOString().slice(0, 10)), lte: otuzGun } };
  const [adet, bakimAdet] = await Promise.all([db.servisKaydi.count({ where }), db.servisKaydi.count({ where: bakimi })]);
  const d = dilimle(adet, p.sayfa), bakimSayfasi = dilimle(bakimAdet, p.bakim, 10);
  const [kayitlar, gruplar, ayar, teknisyenler, bakimlar] = await Promise.all([
    db.servisKaydi.findMany({ where, orderBy: [{ kabulTarihi: durum === "ACIK" ? "asc" : "desc" }, { id: durum === "ACIK" ? "asc" : "desc" }], skip: d.skip, take: d.take, include: { cari: { select: { id: true, unvan: true, telefon: true } }, teknisyen: { select: { adSoyad: true } } } }),
    db.servisKaydi.groupBy({ by: ["durum"], where: { durum: { in: ACIK_DURUMLAR } }, _count: true }),
    servisAyarlari(),
    db.kullanici.findMany({ where: { aktif: true, rol: { in: ["SERVIS", "YONETICI"] } }, select: { id: true, adSoyad: true }, orderBy: { adSoyad: "asc" } }),
    db.servisKaydi.findMany({ where: bakimi, orderBy: [{ sonrakiBakimTarihi: "asc" }, { id: "asc" }], skip: bakimSayfasi.skip, take: bakimSayfasi.take, include: { cari: { select: { unvan: true, telefon: true } } } }),
  ]);
  const sayi = (x: ServisDurum) => gruplar.find((g) => g.durum === x)?._count ?? 0;
  const acikTum = await db.servisKaydi.findMany({ where: { durum: { in: ACIK_DURUMLAR } }, select: { durum: true, kabulTarihi: true } });
  const geciken = acikTum.filter((x) => sureDurumu(x, bugun, ayar.azamiGun, ayar.uyariGun, ayar.tatiller)?.seviye === "gecikti").length;
  const yakin = acikTum.filter((x) => sureDurumu(x, bugun, ayar.azamiGun, ayar.uyariGun, ayar.tatiller)?.seviye === "yakin").length;
  const ozet: { ad: string; deger: number; href: string; renk?: string }[] = [
    { ad: "Atölyede", deger: acikTum.length, href: "/servis" },
    { ad: "Onay bekliyor", deger: sayi("ONAY_BEKLIYOR"), href: "/servis?durum=ONAY_BEKLIYOR" },
    { ad: "Parça bekliyor", deger: sayi("PARCA_BEKLIYOR"), href: "/servis?durum=PARCA_BEKLIYOR" },
    { ad: "Teslime hazır", deger: sayi("HAZIR"), href: "/servis?durum=HAZIR" },
    { ad: "Yasal süre aşıldı", deger: geciken, href: "/servis", renk: geciken ? "text-red-700" : "" },
    { ad: "Süresi yaklaşan", deger: yakin, href: "/servis", renk: yakin ? "text-amber-700" : "" },
  ];
  return (
    <>
      <SayfaBaslik
        baslik="Teknik servis"
        aciklama={`Servis kabulünden teslime iş emirleri. Yasal azami tamir süresi ${ayar.azamiGun} iş günü; süresi yaklaşan ve aşan kayıtlar işaretlenir.`}
        sag={<BaglantiButon href="/servis/yeni">Servis kabul<Tus href="/servis/yeni" /></BaglantiButon>}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-6">
        {ozet.map((o) => (
          <Link key={o.ad} href={o.href}><Kart className="h-full hover:border-zinc-400"><p className="text-xs text-zinc-500">{o.ad}</p><p className={`mt-1 text-xl font-semibold tabular-nums ${o.renk ?? ""}`}>{o.deger}</p></Kart></Link>
        ))}
      </div>
      <SuzgecFormu yol="/servis" p={p} suz={["q", "durum", "teknisyen"]} tarih="Kabul tarihi">
        <Girdi name="q" defaultValue={q} placeholder="Servis no, müşteri, telefon, şase, plaka" className="!w-auto min-w-64 flex-1" />
        <Secim name="durum" defaultValue={durum} className="!w-48" aria-label="Durum">
          <option value="ACIK">Atölyedekiler (açık)</option>
          {(Object.keys(SERVIS_DURUM_AD) as ServisDurum[]).map((d) => <option key={d} value={d}>{SERVIS_DURUM_AD[d]}</option>)}
          <option value="HEPSI">Hepsi</option>
        </Secim>
        {teknisyenler.length > 1 && (
          <Secim name="teknisyen" defaultValue={String(teknisyenId ?? "")} className="!w-44" aria-label="Teknisyen">
            <option value="">Tüm teknisyenler</option>
            {teknisyenler.map((t) => <option key={t.id} value={t.id}>{t.adSoyad}</option>)}
          </Secim>
        )}
      </SuzgecFormu>
      <ListeOzeti d={d} birim="servis kaydı" />
      <Tablo basliklar={["No", "Kabul", "Müşteri", "Araç / cihaz", "Durum", "Teknisyen", "Yasal süre (iş günü)"]} bos={!kayitlar.length}>
        {kayitlar.map((s) => {
          const sure = sureDurumu(s, bugun, ayar.azamiGun, ayar.uyariGun, ayar.tatiller);
          return (
            <tr key={s.id} className="hover:bg-zinc-50">
              <Hucre><Link href={`/servis/${s.id}`} className="font-medium hover:underline">{belgeNoGoster(s.belgeNo, s.servisNo)}</Link></Hucre>
              <Hucre>{tarih(s.kabulTarihi)}</Hucre>
              <Hucre className="max-w-64 truncate" baslik={`${s.cari.unvan} ${telefonGoster(s.cari.telefon)}`}><span className="font-medium">{s.cari.unvan}</span></Hucre>
              <Hucre>{[s.cihaz, s.marka, s.model].filter(Boolean).join(" ")}{s.garanti && <span className="ml-2"><Etiket renk="yesil">Garanti</Etiket></span>}{(s.plaka || s.seriNo) && <span className="block font-mono text-xs text-zinc-500">{s.plaka ?? s.seriNo}</span>}</Hucre>
              <Hucre><Etiket renk={SERVIS_DURUM_RENK[s.durum]}>{SERVIS_DURUM_AD[s.durum]}</Etiket></Hucre>
              <Hucre>{s.teknisyen?.adSoyad ?? <span className="text-zinc-400">-</span>}</Hucre>
              <Hucre>
                {sure ? (
                  <span className={sure.seviye === "gecikti" ? "font-medium text-red-700" : sure.seviye === "yakin" ? "font-medium text-amber-700" : "text-zinc-600"}>
                    {sure.kalan < 0 ? `${-sure.kalan} gün aşıldı` : `${sure.kalan} gün kaldı`}
                  </span>
                ) : <span className="text-zinc-400">-</span>}
              </Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/servis" p={p} d={d} />
      {bakimAdet > 0 && (
        <div id="bakim" className="mt-6 scroll-mt-24">
        <Kart baslik={`Önümüzdeki 30 günde bakımı gelenler (${bakimAdet})`}>
          <ul className="divide-y divide-zinc-100 text-sm">
            {bakimlar.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span><Link href={`/servis/${b.id}`} className="hover:underline">{b.cari.unvan}</Link> · {[b.cihaz, b.marka, b.model].filter(Boolean).join(" ")}{b.plaka ? ` · ${b.plaka}` : ""}</span>
                <span className="text-zinc-600">{tarih(b.sonrakiBakimTarihi)}{b.sonrakiBakimSayac ? ` · ${b.sonrakiBakimSayac.toLocaleString("tr-TR")} ${b.sayacBirim}` : ""} · {telefonGoster(b.cari.telefon)}</span>
              </li>
            ))}
          </ul>
          <Sayfalar yol="/servis" p={p} d={bakimSayfasi} ad="bakim" capa="bakim" />
        </Kart>
        </div>
      )}
      {yetkiVar(k, "servis.teslim") && yetkiVar(k, "satis.gor") && <p className="mt-3 text-xs text-zinc-500">Servis ücretleri teslimde satış olarak kaydedilir ve Satışlar listesinde &quot;Servis&quot; etiketiyle görünür.</p>}
    </>
  );
}
