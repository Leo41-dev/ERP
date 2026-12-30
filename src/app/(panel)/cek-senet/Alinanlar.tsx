import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { DuzeltBagi } from "@/components/DuzeltBagi";
import { ListeOzeti, SayiKutusu, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { Etiket, Girdi, Hucre, Secim, Tablo, ToplamHucre } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { tarih, telefonGoster, tl } from "@/lib/bicim";
import { ALINAN_DURUM, alinanBekliyor, alinanDurumu } from "@/lib/cekSenetHesap";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { ODEME_HESABI, PORTFOY } from "@/lib/finans";
import { dilimle, kes, listeAdresi, siraOku, sirala, tarihKosulu, type Suzgecler } from "@/lib/liste";
import type { OturumKullanici } from "@/lib/oturum";
import { buyukHarfler } from "@/lib/stokTanim";
import { yetkiVar } from "@/lib/yetki";
import { AlinanIslemButonu, TahsilGeriAlButonu } from "./AlinanFormlar";

const YOL = "/cek-senet";
const DURUM_SEC = { bekleyen: "Parası beklenenler", gecti: "Vadesi geçenler", PORTFOY: "Elimizde", TAHSILDE: "Bankada tahsilde", TEMINATTA: "Teminatta", TAHSIL: "Tahsil edildi", CIRO: "Ciro edildi", KARSILIKSIZ: "Karşılıksız", IADE: "Müşteriye iade", IPTAL: "İptal" } as const;

/** Müşteriden alınan çek ve senetler. Başta vadesi yaklaşan bekleyenler, sonra kapananlar durur. */
export async function Alinanlar({ k, p }: { k: OturumKullanici; p: Suzgecler }) {
  const yonet = yetkiVar(k, "tahsilat.yonet"), duzelt = yetkiVar(k, "tahsilat.duzelt"), ciroIzni = yetkiVar(k, "finans.islem");
  const bugunMetin = bugunTr(), bugun = new Date(bugunMetin), otuzGun = new Date(bugun.getTime() + 30 * 86_400_000);
  const q = (p.q ?? "").trim();
  // bütün evraklar yalnız yetkiliye; diğerleri kendi aldıklarını görür
  const yetkiliKosul: Prisma.TahsilatWhereInput = { yontem: { in: PORTFOY }, ...(yonet ? {} : { kaydeden: k.adSoyad }) };
  const where: Prisma.TahsilatWhereInput = {
    ...yetkiliKosul, vade: tarihKosulu(p, true),
    ...(q ? { OR: buyukHarfler(q).flatMap((b) => [{ evrakNo: { contains: b } }, { evrakBanka: { contains: b } }, { kesideci: { contains: b } }, { belgeNo: { contains: b } }, { cari: { unvan: { contains: b } } }, { satis: { belgeNo: { contains: b } } }]) } : {}),
  };
  const SEC = { id: true, vade: true, tarih: true, tutar: true, iptalZamani: true, evrakSonuc: true, tahsilTarihi: true, ciroTarihi: true, evrakYeri: true, cari: { select: { unvan: true } } } as const;
  const [bulunan, bekleyen] = await Promise.all([
    db.tahsilat.findMany({ where, orderBy: { id: "desc" }, select: SEC }),
    db.tahsilat.findMany({ where: { ...yetkiliKosul, iptalZamani: null, tahsilTarihi: null, ciroTarihi: null }, select: SEC }),
  ]);
  const durumlu = bulunan.map((t) => ({ ...t, durum: alinanDurumu(t, bugun) }));
  const secili = p.durum && p.durum in DURUM_SEC ? (p.durum as keyof typeof DURUM_SEC) : "";
  const gecti = (t: { vade: Date | null }) => !!t.vade && t.vade < bugun;
  const suzulen = durumlu.filter((t) => !secili || (secili === "bekleyen" ? alinanBekliyor(t.durum) : secili === "gecti" ? alinanBekliyor(t.durum) && gecti(t) : secili === "PORTFOY" ? t.durum === "PORTFOY" || t.durum === "GECTI" : t.durum === secili));
  const sira = siraOku(p.sira, ["vade", "alindi", "cari", "tutar"] as const, "vade");
  const sirali = p.sira
    ? sirala(suzulen, (t) => (sira.kod === "vade" ? t.vade : sira.kod === "alindi" ? t.tarih : sira.kod === "cari" ? t.cari.unvan : Number(t.tutar)), sira.yon)
    : [...sirala(suzulen.filter((t) => alinanBekliyor(t.durum)), (t) => t.vade, "asc"), ...sirala(suzulen.filter((t) => !alinanBekliyor(t.durum)), (t) => t.vade, "desc")];
  const d = dilimle(sirali.length, p.sayfa), idler = kes(sirali, d).map((t) => t.id);
  const [ayrinti, hesaplar] = await Promise.all([
    db.tahsilat.findMany({
      where: { id: { in: idler } },
      include: { tanim: { select: { ad: true, hesapId: true } }, cari: { select: { id: true, unvan: true, telefon: true } }, satis: { select: { id: true, formNo: true, belgeNo: true } }, evrakYerHesap: { select: { ad: true } }, hesap: { select: { ad: true } }, cirolar: { where: { iptalZamani: null }, select: { cari: { select: { id: true, unvan: true } } } } },
    }),
    yonet ? db.finansHesabi.findMany({ where: ODEME_HESABI, orderBy: [{ tur: "asc" }, { ad: "asc" }], select: { id: true, ad: true, tur: true } }) : [],
  ]);
  const satirlar = idler.flatMap((id) => ayrinti.find((t) => t.id === id) ?? []);
  const topla = (l: { tutar: unknown }[]) => tl(l.reduce((t, x) => t + Number(x.tutar), 0));
  const bankada = bekleyen.filter((t) => t.evrakYeri), gecen = bekleyen.filter(gecti), yakin = bekleyen.filter((t) => t.vade && t.vade >= bugun && t.vade <= otuzGun);
  const adres = (durum: string, ek: Suzgecler = {}) => listeAdresi(YOL, { durum, ...ek });
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SayiKutusu ad={`Parası beklenen (${bekleyen.length})`} deger={topla(bekleyen)} href={adres("bekleyen")} />
        <SayiKutusu ad={`Bunun bankada olanı (${bankada.length})`} deger={topla(bankada)} />
        <SayiKutusu ad={`Önümüzdeki 30 gün (${yakin.length})`} deger={topla(yakin)} href={adres("bekleyen", { bas: bugunMetin, bit: otuzGun.toISOString().slice(0, 10) })} />
        <SayiKutusu ad={`Vadesi geçen (${gecen.length})`} deger={topla(gecen)} renk={gecen.length ? "text-red-600" : ""} href={adres("gecti")} />
      </div>
      <SuzgecFormu yol={YOL} p={p} suz={["q", "durum"]} koru={["sira"]} tarih="Vade" className="mb-3">
        <Girdi name="q" defaultValue={q} placeholder="Müşteri, evrak no, banka, borçlu ya da satış no" className="!w-auto min-w-72 flex-1" />
        <Secim name="durum" defaultValue={secili} className="!w-48" aria-label="Durum"><option value="">Bütün durumlar</option>{Object.entries(DURUM_SEC).map(([a, ad]) => <option key={a} value={a}>{ad}</option>)}</Secim>
      </SuzgecFormu>
      <ListeOzeti d={d} birim="çek / senet"><Link href="/raporlar/senet-cek" className="text-sm text-zinc-600 hover:underline">Rapor</Link></ListeOzeti>
      <Tablo
        basliklar={["Vade", "Durum", "Çek / senet", "Banka", "Müşteri", "Alındı", "Satış", "Tutar", ""]}
        sagaYasli={["Tutar"]}
        sirala={{ yol: YOL, p, secili: p.sira ? sira.secili : "", sutunlar: { Vade: "vade", Müşteri: "cari", Alındı: "alindi", Tutar: "tutar" } }}
        bos={!satirlar.length}
        dip={<><ToplamHucre span={7}>Toplam ({d.toplam.toLocaleString("tr-TR")} çek / senet)</ToplamHucre><ToplamHucre sag>{topla(sirali)}</ToplamHucre><ToplamHucre /></>}
      >
        {satirlar.map((t) => {
          const durum = alinanDurumu(t, bugun), bekliyor = alinanBekliyor(durum), D = ALINAN_DURUM[durum], ciro = t.cirolar[0]?.cari;
          const not = durum === "TAHSIL" ? `${tarih(t.tahsilTarihi)}${t.hesap ? ` · ${t.hesap.ad}` : ""}` : t.evrakYeri && bekliyor ? `${t.evrakYerHesap?.ad ?? ""} ${tarih(t.evrakYerTarihi)}` : ciro ? ciro.unvan : t.iptalZamani ? `${tarih(t.iptalZamani)} · ${t.iptalNedeni ?? ""}` : "";
          return (
            <tr key={t.id} className={`hover:bg-zinc-50 ${t.iptalZamani ? "text-zinc-500" : ""}`}>
              <Hucre className={bekliyor && gecti(t) ? "font-medium text-red-600" : ""}>{tarih(t.vade)}</Hucre>
              <Hucre><Etiket renk={D.renk}>{D.ad}</Etiket>{not && <span title={not} className="mt-0.5 block max-w-44 truncate text-xs text-zinc-500">{not}</span>}</Hucre>
              <Hucre className="max-w-44 truncate" baslik={t.aciklama ?? undefined}>{[t.tanim.ad, t.evrakNo].filter(Boolean).join(" ")}{t.aciklama && <span className="block truncate text-xs text-zinc-500">{t.aciklama}</span>}</Hucre>
              <Hucre className="max-w-36 truncate" baslik={t.evrakBanka ?? undefined}>{t.evrakBanka ?? "-"}</Hucre>
              <Hucre className="max-w-52 truncate" baslik={t.cari.unvan}><Link href={`/musteriler/${t.cari.id}`} className="font-medium hover:underline">{t.cari.unvan}</Link><span className="block truncate text-xs text-zinc-500">{t.kesideci ? `Borçlu: ${t.kesideci}` : telefonGoster(t.cari.telefon)}</span></Hucre>
              <Hucre>{tarih(t.tarih)}</Hucre>
              <Hucre>{t.satis ? <Link href={`/satislar/${t.satis.id}`} className="hover:underline">{belgeNoGoster(t.satis.belgeNo, t.satis.formNo)}</Link> : "-"}</Hucre>
              <Hucre className={`text-right font-medium tabular-nums ${t.iptalZamani ? "line-through" : ""}`}>{tl(t.tutar)}</Hucre>
              <Hucre>
                {!t.iptalZamani && <span className="flex items-center gap-3">
                  {yonet && (bekliyor || (durum === "CIRO" && ciroIzni)) && <AlinanIslemButonu id={t.id} ad={`${t.cari.unvan} · ${[t.tanim.ad, t.evrakNo].filter(Boolean).join(" ")} · ${tl(t.tutar)} · vade ${tarih(t.vade)}`} yer={t.evrakYeri} ciro={durum === "CIRO"} hesapId={t.evrakYerId ?? t.tanim.hesapId} hesaplar={hesaplar} bugun={bugunMetin} />}
                  {yonet && durum === "TAHSIL" && <TahsilGeriAlButonu id={t.id} />}
                  <Link href={`/yazdir/makbuz?id=${t.id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Makbuz</Link>
                  <DuzeltBagi href={duzelt && durum !== "CIRO" ? `/tahsilat/${t.id}/duzelt` : null} />
                </span>}
              </Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol={YOL} p={p} d={d} />
    </>
  );
}
