import Link from "next/link";
import { ExcelBagi, ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { bosListe, Etiket, Girdi, Hucre, Secim, Tablo, ToplamHucre } from "@/components/ui";
import { tarih, tl } from "@/lib/bicim";
import type { acikSatislar } from "@/lib/cari";
import { dilimle, kes, type Suzgecler } from "@/lib/liste";
import { VADE_SUZ, kalanSatisListesi } from "@/lib/listeler/tahsilat";
import type { OturumKullanici } from "@/lib/oturum";

const YOL = "/tahsilat";

/** Ödemesi tamamlanmamış satışlar; en çok geciken üstte. Süre vade yoksa satış gününden sayılır (Açık alacak raporuyla aynı). */
export function KalanSatislar({ k, acik, p }: { k: OturumKullanici; acik: Awaited<ReturnType<typeof acikSatislar>>; p: Suzgecler }) {
  const { q, durum, sira, sirali } = kalanSatisListesi(acik, p);
  const d = dilimle(sirali.length, p.sayfa), topla = (a: "genelToplam" | "tahsil" | "kalan") => tl(sirali.reduce((x, s) => x + s[a], 0));
  return (
    <>
      <SuzgecFormu yol={YOL} p={p} suz={["q", "durum"]} koru={["bolum", "sira"]} tarih="Satış tarihi" className="mb-3">
        <Girdi name="q" defaultValue={q} placeholder="Müşteri ya da satış no" className="!w-auto min-w-64 flex-1" />
        <Secim name="durum" defaultValue={durum} className="!w-44" aria-label="Vade durumu"><option value="">Bütün vadeler</option>{Object.entries(VADE_SUZ).map(([a, ad]) => <option key={a} value={a}>{ad}</option>)}</Secim>
      </SuzgecFormu>
      <ListeOzeti d={d} birim="satış"><span className="flex gap-4"><ExcelBagi ad="kalan-satislar" k={k} p={p} /><Link href="/raporlar/acik-alacaklar" className="hover:underline">Rapor</Link></span></ListeOzeti>
      <Tablo
        basliklar={["Satış", "Tarih", "Müşteri", "Vade", "Geçen gün", "Tutar", "Tahsil edilen", "Kalan", ""]}
        sagaYasli={["Geçen gün", "Tutar", "Tahsil edilen", "Kalan"]}
        sirala={{ yol: YOL, p, secili: sira.secili, sutunlar: { Tarih: "tarih", Müşteri: "cari", Vade: "vade", "Geçen gün": "gun", Kalan: "kalan" } }}
        bos={!sirali.length && bosListe(p, ["q", "durum"], "Ödemesi kalan satış yok; bütün satışların parası alınmış.")}
        dip={<><ToplamHucre span={5}>Toplam ({d.toplam.toLocaleString("tr-TR")} satış)</ToplamHucre><ToplamHucre sag>{topla("genelToplam")}</ToplamHucre><ToplamHucre sag>{topla("tahsil")}</ToplamHucre><ToplamHucre sag>{topla("kalan")}</ToplamHucre><ToplamHucre /></>}
      >
        {kes(sirali, d).map((s) => (
          <tr key={s.id} className="hover:bg-zinc-50">
            <Hucre><Link href={`/satislar/${s.id}`} className="font-medium hover:underline">{s.no}</Link></Hucre>
            <Hucre>{tarih(s.tarih)}</Hucre>
            <Hucre className="max-w-64 truncate" baslik={s.unvan}><Link href={`/musteriler/${s.cariId}`} className="hover:underline">{s.unvan}</Link></Hucre>
            <Hucre>{s.vade ? tarih(s.vade) : "-"}{s.v.durum === "Vadesi geçti" && <span className="ml-2"><Etiket renk="kirmizi">Geçti</Etiket></span>}{s.v.durum === "Vadesi bugün" && <span className="ml-2"><Etiket renk="sari">Bugün</Etiket></span>}</Hucre>
            <Hucre className={`text-right tabular-nums ${s.v.durum === "Vadesi geçti" ? "text-red-600" : ""}`}>{s.v.gun ?? "-"}</Hucre>
            <Hucre className="text-right tabular-nums">{tl(s.genelToplam)}</Hucre>
            <Hucre className="text-right tabular-nums">{s.tahsil ? tl(s.tahsil) : "-"}</Hucre>
            <Hucre className="text-right font-medium tabular-nums">{tl(s.kalan)}</Hucre>
            <Hucre><Link href={`/tahsilat/yeni?satis=${s.id}`} className="text-xs text-zinc-700 hover:underline">Tahsilat al</Link></Hucre>
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol={YOL} p={p} d={d} />
    </>
  );
}
