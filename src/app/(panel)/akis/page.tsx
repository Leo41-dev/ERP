import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { BaglantiButon, Buton, Etiket, Girdi, Hucre, Kart, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { SUREC_KAYITLARI, akisAyarlari, surecGorunumleri, surecSuzgeci } from "@/lib/akis";
import { SUREC_DURUM_AD, SUREC_DURUM_RENK } from "@/lib/akisHesap";
import { tarih, telefonGoster } from "@/lib/bicim";
import { db } from "@/lib/db";
import { hedefTablosu } from "@/lib/hedef";
import { yetkiIste } from "@/lib/oturum";
import { buAy, gunFarki, trKunye } from "@/lib/panoHesap";
import { yetkiVar } from "@/lib/yetki";

export const metadata = { title: "İş akışı" };

type Gorunum = Awaited<ReturnType<typeof surecGorunumleri>>[number];

function Sayi({ ad, deger, alt, uyari }: { ad: string; deger: string | number; alt?: string; uyari?: boolean }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white px-4 py-3">
      <p className="text-xs text-zinc-500">{ad}</p>
      <p className={`mt-0.5 text-xl font-semibold ${uyari ? "text-red-600" : ""}`}>{deger}</p>
      {alt && <p className="text-xs text-zinc-500">{alt}</p>}
    </div>
  );
}

export default async function Akis({ searchParams }: { searchParams: Promise<{ q?: string; satici?: string; durum?: string }> }) {
  const k = await yetkiIste("akis");
  const p = await searchParams;
  const tumu = yetkiVar(k, "akis.tumu");
  const q = (p.q ?? "").trim();
  const durum = p.durum === "TAMAMLANDI" || p.durum === "KAYBEDILDI" ? p.durum : "ACIK";
  const rakam = q.replace(/\D/g, "").replace(/^0/, "");
  const where: Prisma.SurecWhereInput = {
    durum,
    ...(q ? { OR: [{ musteriAd: { contains: q.toLocaleUpperCase("tr-TR") } }, { cari: { unvan: { contains: q.toLocaleUpperCase("tr-TR") } } }, { ilgi: { contains: q, mode: "insensitive" } }, ...(rakam.length >= 4 ? [{ telefon: { contains: rakam } }] : [])] } : {}),
    ...(Number(p.satici) ? { saticiId: Number(p.satici) } : {}),
    ...surecSuzgeci(k), // en sonda: adresteki süzgeç yetki sınırını aşamaz
  };
  const [surecler, ayar, saticilar, hedef] = await Promise.all([
    db.surec.findMany({ where, include: SUREC_KAYITLARI, orderBy: durum === "ACIK" ? [{ sonrakiTarih: { sort: "asc", nulls: "last" } }, { guncelleme: "desc" }] : { kapanisZamani: "desc" }, ...(durum === "ACIK" ? {} : { take: 100 }) }),
    akisAyarlari(),
    tumu ? db.kullanici.findMany({ where: { surecler: { some: {} } }, select: { id: true, adSoyad: true }, orderBy: { adSoyad: "asc" } }) : [],
    durum === "ACIK" && yetkiVar(k, "satis.gor") ? hedefTablosu(buAy()).then((t) => t.satirlar.find((x) => x.id === k.id) ?? null) : null,
  ]);
  const l = await surecGorunumleri(surecler);
  const adres = (d: string) => `/akis?${new URLSearchParams({ ...(q ? { q } : {}), ...(p.satici ? { satici: p.satici } : {}), ...(d === "ACIK" ? {} : { durum: d }) })}`;

  const bugun = trKunye(new Date());
  const gecikme = (g: Gorunum) => (g.surec.sonrakiTarih ? Math.round((bugun.getTime() - g.surec.sonrakiTarih.getTime()) / 86_400_000) : null);
  const duran = (g: Gorunum) => gunFarki(g.surec.guncelleme, new Date());
  // yapılacaklar: günü gelen hatırlatmalar, zorunlu adımı eksik kalanlar, uzun süredir işlem görmeyenler
  const isler = l.flatMap((g) => {
    const gec = gecikme(g);
    if (gec !== null && gec >= 0) return [{ g, oncelik: 2000 + gec, renk: gec > 0 ? "text-red-700" : "text-amber-700", yazi: `${gec > 0 ? `${gec} gün gecikti` : "Bugün"}: ${g.surec.sonrakiNot ?? "müşteri aranacak"}` }];
    if (g.akis.eksikler.length && g.satis) return [{ g, oncelik: 1000, renk: "text-amber-700", yazi: `Eksik: ${g.akis.eksikler.map((x) => x.ad).join(", ")}` }];
    if (gec === null && duran(g) >= ayar.hareketsizGun) return [{ g, oncelik: duran(g), renk: "text-zinc-600", yazi: `${duran(g)} gündür işlem yok` }];
    return [];
  }).sort((a, b) => b.oncelik - a.oncelik);
  const gunu = l.filter((g) => (gecikme(g) ?? -1) >= 0).length;
  const asamalar = l[0]?.akis.asamalar ?? (await db.akisAsama.findMany({ where: { aktif: true }, orderBy: [{ sira: "asc" }, { id: "asc" }], select: { id: true, ad: true } }));

  return (
    <>
      <SayfaBaslik
        baslik={tumu ? "İş akışı" : "İş akışım"}
        aciklama="Görüşmeden teslime her müşterinin nerede olduğu, neyin eksik kaldığı."
        sag={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex overflow-hidden rounded-md border border-zinc-300 text-sm">
              {(["ACIK", "TAMAMLANDI", "KAYBEDILDI"] as const).map((d) => <Link key={d} href={adres(d)} className={`px-3 py-2 ${d === durum ? "bg-zinc-900 text-white" : "bg-white hover:bg-zinc-50"}`}>{SUREC_DURUM_AD[d]}</Link>)}
            </div>
            <BaglantiButon href="/akis/yeni">Yeni görüşme</BaglantiButon>
          </div>
        }
      />
      <form className="mb-4 flex flex-wrap gap-2">
        <Girdi name="q" defaultValue={q} placeholder="Müşteri, telefon ya da araç" className="!w-72" />
        {tumu && saticilar.length > 0 && (
          <Secim name="satici" defaultValue={p.satici ?? ""} className="!w-52" aria-label="Satıcı"><option value="">Bütün satıcılar</option>{saticilar.map((x) => <option key={x.id} value={x.id}>{x.adSoyad}</option>)}</Secim>
        )}
        {durum !== "ACIK" && <input type="hidden" name="durum" value={durum} />}
        <Buton tur="ikincil">Süz</Buton>
      </form>

      {durum !== "ACIK" ? (
        <Tablo basliklar={["Müşteri", "İlgilendiği", "Satıcı", "Kapanış", "Neden", "Durum"]} bos={!l.length}>
          {l.map(({ surec: s }) => (
            <tr key={s.id} className="hover:bg-zinc-50">
              <Hucre><Link href={`/akis/${s.id}`} className="font-medium hover:underline">{s.cari?.unvan ?? s.musteriAd}</Link></Hucre>
              <Hucre>{s.ilgi ?? "-"}</Hucre>
              <Hucre>{s.satici?.adSoyad ?? "-"}</Hucre>
              <Hucre>{tarih(s.kapanisZamani)}</Hucre>
              <Hucre className="max-w-80 truncate">{s.kapanisNedeni ?? "-"}</Hucre>
              <Hucre><Etiket renk={SUREC_DURUM_RENK[s.durum]}>{SUREC_DURUM_AD[s.durum]}</Etiket></Hucre>
            </tr>
          ))}
        </Tablo>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Sayi ad="Açık süreç" deger={l.length} />
            <Sayi ad="Günü gelen iş" deger={gunu} uyari={gunu > 0} />
            <Sayi ad="Satışı yapılmış, teslimi bekleyen" deger={l.filter((g) => g.satis && g.akis.kalan.length).length} />
            {hedef
              ? <Sayi ad="Bu ay araç satışım" deger={hedef.kayit ? `${hedef.gerceklesen.adet} / ${hedef.kayit.adet}` : hedef.gerceklesen.adet} alt={hedef.kayit ? "hedef" : "hedef girilmemiş"} />
              : <Sayi ad="Zorunlu adımı eksik" deger={l.filter((g) => g.akis.eksikler.length).length} />}
          </div>
          <div className="grid items-start gap-4 xl:grid-cols-[20rem_minmax(0,1fr)]">
            <Kart baslik="Bugün yapılacaklar" sag={<span className="text-xs text-zinc-500">{isler.length}</span>}>
              {isler.length ? (
                <ul className="-my-1 divide-y divide-zinc-100">
                  {isler.slice(0, 15).map(({ g, renk, yazi }) => (
                    <li key={g.surec.id} className="py-2 text-sm">
                      <Link href={`/akis/${g.surec.id}`} className="font-medium hover:underline">{g.surec.cari?.unvan ?? g.surec.musteriAd}</Link>
                      <p className={`text-xs ${renk}`}>{yazi}</p>
                      {(g.surec.telefon || tumu) && <p className="text-xs text-zinc-500">{[g.surec.telefon && telefonGoster(g.surec.telefon), tumu && g.surec.satici?.adSoyad].filter(Boolean).join(" · ")}</p>}
                    </li>
                  ))}
                  {isler.length > 15 && <li className="py-2 text-xs text-zinc-500">ve {isler.length - 15} iş daha</li>}
                </ul>
              ) : <p className="text-sm text-zinc-500">Bekleyen iş yok.</p>}
            </Kart>
            <div className="overflow-x-auto pb-2">
              <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${asamalar.length}, minmax(10.5rem, 1fr))` }}>
                {asamalar.map((a, i) => {
                  const kartlar = l.filter((g) => g.akis.sira === i);
                  return (
                    <section key={a.id} aria-label={a.ad} className="min-h-40 rounded-lg bg-zinc-100 p-2">
                      <h2 className="flex items-center justify-between px-1 pb-2 text-sm font-semibold">{a.ad}<span className="text-xs font-normal text-zinc-500">{kartlar.length}</span></h2>
                      <div className="space-y-2">
                        {kartlar.map((g) => {
                          const s = g.surec, gec = gecikme(g);
                          return (
                            <Link key={s.id} href={`/akis/${s.id}`} className="block rounded-md border border-zinc-200 bg-white p-2.5 text-sm shadow-sm hover:border-zinc-400">
                              <p className="font-medium leading-tight">{s.cari?.unvan ?? s.musteriAd}</p>
                              {s.ilgi && <p className="mt-0.5 truncate text-xs text-zinc-600">{s.ilgi}</p>}
                              {tumu && <p className="text-xs text-zinc-500">{s.satici?.adSoyad ?? "satıcı yok"}</p>}
                              <div className="mt-2 h-1 overflow-hidden rounded bg-zinc-100"><div className="h-full bg-zinc-700" style={{ width: `${Math.round(g.akis.ilerleme * 100)}%` }} /></div>
                              {(g.akis.eksikler.length > 0 || gec !== null) && (
                                <p className="mt-1.5 flex flex-wrap gap-1">
                                  {g.akis.eksikler.length > 0 && <span title={g.akis.eksikler.map((x) => x.ad).join("\n")}><Etiket renk="sari">{g.akis.eksikler.length} eksik</Etiket></span>}
                                  {gec !== null && <Etiket renk={gec > 0 ? "kirmizi" : gec === 0 ? "sari" : "gri"}>{gec > 0 ? `${gec} gün gecikti` : gec === 0 ? "bugün" : tarih(s.sonrakiTarih)}</Etiket>}
                                </p>
                              )}
                            </Link>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>
          </div>
          {!l.length && !q && <p className="mt-4 text-sm text-zinc-500">Açık süreç yok. Müşteriyle ilk görüşmede &quot;Yeni görüşme&quot; ile başlayın; teklif, satış, fatura ve teslim yapıldıkça kart kendiliğinden ilerler.</p>}
        </>
      )}
    </>
  );
}
