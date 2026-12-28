import Link from "next/link";
import type { ReactNode } from "react";
import type { Prisma } from "@prisma/client";
import { BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { SUREC_KAYITLARI, akisAyarlari, surecGorunumleri, surecSuzgeci } from "@/lib/akis";
import { SUREC_DURUM_AD, SUREC_DURUM_RENK } from "@/lib/akisHesap";
import { adimBaglantisi, adimYapabilir, beklemeAdi, isAdi, isDurumu } from "@/lib/akisIslem";
import { tarih, telefonGoster } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { gunFarki, trKunye } from "@/lib/panoHesap";
import { yetkiVar } from "@/lib/yetki";

export const metadata = { title: "İş akışı" };

type Satir = { g: Awaited<ReturnType<typeof surecGorunumleri>>[number]; is: string; bekler?: string; renk: string; dugme: { href: string; ad: string } | null };

export default async function Akis({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("akis");
  const p = await searchParams;
  const tumu = yetkiVar(k, "akis.tumu");
  const q = (p.q ?? "").trim();
  const kapali = p.durum === "kapali";
  const rakam = q.replace(/\D/g, "").replace(/^0/, "");
  const where: Prisma.SurecWhereInput = {
    durum: kapali ? { not: "ACIK" } : "ACIK",
    ...(kapali ? { kapanisZamani: tarihKosulu(p) } : {}),
    ...(q ? { OR: [{ musteriAd: { contains: q.toLocaleUpperCase("tr-TR") } }, { cari: { unvan: { contains: q.toLocaleUpperCase("tr-TR") } } }, { ilgi: { contains: q, mode: "insensitive" } }, ...(rakam.length >= 4 ? [{ telefon: { contains: rakam } }] : [])] } : {}),
    ...(Number(p.satici) ? { saticiId: Number(p.satici) } : {}),
    ...surecSuzgeci(k), // en sonda: adresteki süzgeç yetki sınırını aşamaz
  };
  // açık işlerin hepsi gruplarıyla görünür; kapananlar sayfalanır
  const d = dilimle(kapali ? await db.surec.count({ where }) : 0, p.sayfa);
  const [surecler, ayar, saticilar, asamalar] = await Promise.all([
    db.surec.findMany({ where, include: SUREC_KAYITLARI, orderBy: kapali ? [{ kapanisZamani: "desc" }, { id: "desc" }] : { guncelleme: "desc" }, ...(kapali ? { skip: d.skip, take: d.take } : {}) }),
    akisAyarlari(),
    tumu ? db.kullanici.findMany({ where: { surecler: { some: {} } }, select: { id: true, adSoyad: true }, orderBy: { adSoyad: "asc" } }) : [],
    db.akisAsama.findMany({ where: { aktif: true }, orderBy: [{ sira: "asc" }, { id: "asc" }], select: { id: true, ad: true } }),
  ]);
  const l = await surecGorunumleri(surecler);
  const asama = asamalar.find((a) => a.id === Number(p.asama)) ?? null;
  const adres = (x: { asama?: number; kapali?: boolean }) => `/akis?${new URLSearchParams({ ...(q ? { q } : {}), ...(p.satici ? { satici: p.satici } : {}), ...(x.asama ? { asama: String(x.asama) } : {}), ...(x.kapali ? { durum: "kapali" } : {}) })}`;

  // her süreç tek satırda ve tek grupta: önce kesilecek faturalar ve günü gelenler, sonra sırası gelenler, en altta başkasını bekleyenler
  const bugun = trKunye(new Date());
  const fatura: Satir[] = [], gunu: (Satir & { gec: number })[] = [], sirada: Satir[] = [], bekleyen: Satir[] = [];
  for (const g of kapali ? [] : l) {
    if (asama && g.akis.asamalar[g.akis.sira]?.id !== asama.id) continue;
    const s = g.surec;
    const { simdi, bekleyen: bekler } = isDurumu(k, g);
    const dugme = simdi ? adimBaglantisi(k, s, simdi) : null;
    const beklenen = bekler.length ? beklemeAdi(bekler) : undefined; // satıcının kendi işi olsa da sıranın kimde olduğu görünür
    const gec = s.sonrakiTarih ? Math.round((bugun.getTime() - s.sonrakiTarih.getTime()) / 86_400_000) : null;
    const duran = gunFarki(s.guncelleme, new Date());
    // faturayı kesecek kişi, satıcının eksik işi ya da hatırlatması olsa da bekleyen her faturayı burada görür
    const faturaAdimi = g.satis ? g.akis.asamalar.flatMap((a) => a.adimlar).find((x) => x.tur === "FATURA" && !x.tamam) : undefined;
    if (faturaAdimi && adimYapabilir(k, s, faturaAdimi)) fatura.push({ g, dugme: adimBaglantisi(k, s, faturaAdimi), renk: "", is: isAdi(faturaAdimi) });
    else if (gec !== null && gec >= 0) gunu.push({ g, gec, dugme, bekler: beklenen, renk: gec > 0 ? "text-red-700" : "text-amber-700", is: `${gec > 0 ? `${gec} gün gecikti` : "Bugün"}: ${s.sonrakiNot ?? "müşteri aranacak"}` });
    else if (simdi) sirada.push({ g, dugme, bekler: beklenen, renk: "", is: `${isAdi(simdi)}${gec !== null ? ` · ${tarih(s.sonrakiTarih)} ${s.sonrakiNot ?? "aranacak"}` : duran >= ayar.hareketsizGun ? ` · ${duran} gündür işlem yok` : ""}` });
    else if (bekler.length) bekleyen.push({ g, dugme: null, renk: "text-zinc-500", is: beklemeAdi(bekler) });
    else sirada.push({ g, dugme: null, renk: "text-green-700", is: "Bütün işler bitti, kapatılabilir" });
  }
  gunu.sort((a, b) => b.gec - a.gec);
  const sayi = (id: number) => l.filter((g) => g.akis.asamalar[g.akis.sira]?.id === id).length;
  const bos = !fatura.length && !gunu.length && !sirada.length && !bekleyen.length;

  const grup = (baslik: string, satirlar: Satir[], aciklama?: string): ReactNode => satirlar.length > 0 && (
    <section aria-label={baslik} className="mb-5">
      <h2 className="mb-2 text-sm font-semibold">{baslik} <span className="font-normal text-zinc-500">{satirlar.length}{aciklama && ` · ${aciklama}`}</span></h2>
      <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white">
        {satirlar.map(({ g, is, bekler, renk, dugme }) => {
          const s = g.surec;
          return (
            <li key={s.id} className="relative flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-zinc-50 md:grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_6rem_12rem]">
              <div className="min-w-0 flex-1">
                <Link href={`/akis/${s.id}`} className="block truncate font-medium after:absolute after:inset-0">{s.cari?.unvan ?? s.musteriAd}</Link>
                <p className="truncate text-xs text-zinc-500">{[s.telefon && telefonGoster(s.telefon), s.ilgi, tumu && (s.satici?.adSoyad ?? "satıcı yok")].filter(Boolean).join(" · ")}</p>
              </div>
              <div className="w-full text-sm md:w-auto"><p className={renk}>{is}</p>{bekler && <p className="text-xs text-zinc-500">{bekler}</p>}</div>
              <span><Etiket renk="gri">{g.akis.asamalar[g.akis.sira]?.ad ?? "-"}</Etiket></span>
              <span className="ml-auto">{dugme && <BaglantiButon href={dugme.href} className="relative z-10 border border-zinc-300 !bg-white !py-1.5 !text-zinc-800 hover:!bg-zinc-100">{dugme.ad}</BaglantiButon>}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
  const sekme = (ad: string, href: string, secili: boolean, adet?: number) => (
    <Link key={ad} href={href} aria-current={secili ? "page" : undefined} className={`rounded-full px-3 py-1.5 text-sm ${secili ? "bg-zinc-900 text-white" : "border border-zinc-300 bg-white hover:bg-zinc-50"}`}>{ad}{adet !== undefined && <span className={`ml-1.5 text-xs ${secili ? "text-zinc-300" : "text-zinc-500"}`}>{adet}</span>}</Link>
  );

  return (
    <>
      <SayfaBaslik
        baslik={tumu ? "İş akışı" : "Müşterilerim"}
        aciklama="Hangi müşteride sırada ne var. Yanındaki düğme işin ekranını açar."
        sag={<BaglantiButon href="/akis/yeni">Yeni görüşme</BaglantiButon>}
      />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Aşamalar" className="flex flex-wrap gap-1.5">
          {sekme("Hepsi", adres({}), !kapali && !asama, kapali ? undefined : l.length)}
          {asamalar.map((a) => sekme(a.ad, adres({ asama: a.id }), !kapali && asama?.id === a.id, kapali ? undefined : sayi(a.id)))}
          {sekme("Kapananlar", adres({ kapali: true }), kapali)}
        </nav>
        <SuzgecFormu yol="/akis" p={p} suz={["q", "satici"]} koru={kapali ? ["durum"] : ["asama"]} tarih={kapali ? "Kapanış" : undefined} className="">
          {tumu && saticilar.length > 0 && (
            <Secim name="satici" defaultValue={p.satici ?? ""} className="!w-44" aria-label="Satıcı"><option value="">Bütün satıcılar</option>{saticilar.map((x) => <option key={x.id} value={x.id}>{x.adSoyad}</option>)}</Secim>
          )}
          <Girdi name="q" defaultValue={q} placeholder="Müşteri, telefon ya da araç" className="!w-60" />
        </SuzgecFormu>
      </div>

      {kapali ? (
        <>
        <ListeOzeti d={d} birim="görüşme" />
        <Tablo basliklar={["Müşteri", "İlgilendiği", ...(tumu ? ["Satıcı"] : []), "Kapanış", "Neden", "Sonuç"]} bos={!l.length}>
          {l.map(({ surec: s }) => (
            <tr key={s.id} className="hover:bg-zinc-50">
              <Hucre><Link href={`/akis/${s.id}`} className="font-medium hover:underline">{s.cari?.unvan ?? s.musteriAd}</Link></Hucre>
              <Hucre>{s.ilgi ?? "-"}</Hucre>
              {tumu && <Hucre>{s.satici?.adSoyad ?? "-"}</Hucre>}
              <Hucre>{tarih(s.kapanisZamani)}</Hucre>
              <Hucre className="max-w-80 truncate">{s.kapanisNedeni ?? "-"}</Hucre>
              <Hucre><Etiket renk={SUREC_DURUM_RENK[s.durum]}>{SUREC_DURUM_AD[s.durum]}</Etiket></Hucre>
            </tr>
          ))}
        </Tablo>
        <Sayfalar yol="/akis" p={p} d={d} />
        </>
      ) : bos ? (
        <p className="rounded-lg border border-zinc-200 bg-white p-6 text-sm text-zinc-500">{q || asama || p.satici ? "Aramaya uyan müşteri yok." : "Henüz açık görüşme yok. Müşteri geldiğinde ya da aradığında \"Yeni görüşme\" ile başlayın."}</p>
      ) : (
        <>
          {grup("Bugün", gunu)}
          {grup("Fatura kesilecekler", fatura)}
          {grup("Sırada", sirada)}
          {grup("Beklemede", bekleyen, "sizin yapacağınız iş yok")}
        </>
      )}
    </>
  );
}
