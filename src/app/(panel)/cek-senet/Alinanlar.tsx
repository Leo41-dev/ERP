import Link from "next/link";
import { DuzeltBagi } from "@/components/DuzeltBagi";
import { ExcelBagi, ListeOzeti, SayiKutusu, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { Etiket, Girdi, Hucre, Secim, Tablo, ToplamHucre } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { tarih, telefonGoster, tl } from "@/lib/bicim";
import { ALINAN_DURUM, alinanBekliyor, alinanDurumu } from "@/lib/cekSenetHesap";
import { db } from "@/lib/db";
import { ODEME_HESABI } from "@/lib/finans";
import { dilimle, kes, listeAdresi, type Suzgecler } from "@/lib/liste";
import { ALINAN_SUZ, alinanEvrakListesi } from "@/lib/listeler/cekSenet";
import type { OturumKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { AlinanIslemButonu, TahsilGeriAlButonu } from "./AlinanFormlar";

const YOL = "/cek-senet";

/** Müşteriden alınan çek ve senetler. Başta vadesi yaklaşan bekleyenler, sonra kapananlar durur. */
export async function Alinanlar({ k, p }: { k: OturumKullanici; p: Suzgecler }) {
  const yonet = yetkiVar(k, "tahsilat.yonet"), duzelt = yetkiVar(k, "tahsilat.duzelt"), ciroIzni = yetkiVar(k, "finans.islem");
  const { bugunMetin, bugun, otuzGun, q, bekleyen, secili, gecti, sira, sirali } = await alinanEvrakListesi(k, p);
  const d = dilimle(sirali.length, p.sayfa), idler = kes(sirali, d).map((t) => t.id);
  const [ayrinti, hesaplar] = await Promise.all([
    db.tahsilat.findMany({
      where: { id: { in: idler } },
      include: { tanim: { select: { ad: true, hesapId: true } }, cari: { select: { id: true, unvan: true, telefon: true } }, satis: { select: { id: true, formNo: true, belgeNo: true } }, evrakYerHesap: { select: { ad: true } }, hesap: { select: { ad: true } }, cirolar: { where: { iptalZamani: null }, select: { cari: { select: { id: true, unvan: true } } } } },
    }),
    yonet ? db.finansHesabi.findMany({ where: ODEME_HESABI, orderBy: [{ tur: "asc" }, { ad: "asc" }], select: { id: true, ad: true, tur: true } }) : [],
  ]);
  const satirlar = idler.flatMap((id) => ayrinti.find((t) => t.id === id) ?? []);
  const topla = (l: { tutar: unknown; iptalZamani: Date | null }[]) => tl(l.reduce((t, x) => t + (x.iptalZamani ? 0 : Number(x.tutar)), 0)); // üstü çizili satırlar toplama girmez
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
        <Secim name="durum" defaultValue={secili} className="!w-48" aria-label="Durum"><option value="">Bütün durumlar</option>{Object.entries(ALINAN_SUZ).map(([a, ad]) => <option key={a} value={a}>{ad}</option>)}</Secim>
      </SuzgecFormu>
      <ListeOzeti d={d} birim="çek / senet"><span className="flex gap-4"><ExcelBagi ad="alinan-evrak" k={k} p={p} /><Link href="/raporlar/senet-cek" className="hover:underline">Rapor</Link></span></ListeOzeti>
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
