import type { Cari, ParaBirimi } from "@prisma/client";
import { notFound } from "next/navigation";
import { BelgeSayfasi } from "@/app/yazdir/BelgeSayfasi";
import { BelgeGovdesi } from "@/components/BelgeGovdesi";
import { BelgeKimligi } from "@/components/BelgeKimligi";
import { belgeDuzeni } from "@/lib/belgeDuzeni";
import { tarih, tarihSaat, kimlikTelefon, paraYaz, tl } from "@/lib/bicim";
import { cariBakiye } from "@/lib/cari";
import { db } from "@/lib/db";
import { kurYaz } from "@/lib/doviz/hesap";
import { kapamalar } from "@/lib/faturaKapama";
import { para } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { tutarYazi } from "@/lib/sayiYazi";

export const metadata = { title: "Tediye makbuzu" };

type Belge = { no: string; tarih: Date; tutar: number; odeme: string; aciklama: string | null; kaydeden: string | null; iptal: boolean; birim?: ParaBirimi; karsilik?: string | null; cari: Cari; evraklar: { ad: string; no: string | null; vade: Date | null; tutar: number }[] };

const faturaYazisi = (l: { no: string }[]) => (l.length ? `Fatura ${[...new Set(l.map((x) => x.no))].join(", ")}` : null);

/** Birlikte verilen çek ve senetler tek makbuzda (evrak=1,2,3); hepsi aynı makbuz numarasını taşır */
async function evrakMakbuzu(idler: number[]): Promise<Belge | null> {
  const l = await db.verilenEvrak.findMany({ where: { id: { in: idler } }, orderBy: [{ vade: "asc" }, { id: "asc" }], include: { cari: true, tanim: { select: { ad: true } }, tahsilat: { select: { cari: { select: { unvan: true } } } } } });
  if (!l.length || l.some((e) => e.belgeNo !== l[0].belgeNo)) return null;
  const e = l[0];
  return {
    no: e.belgeNo, tarih: e.tarih, tutar: para(l.reduce((t, x) => t + Number(x.tutar), 0)), odeme: e.tahsilatId ? "Müşteri çek / senedi (ciro)" : "Çek / senet", aciklama: [!e.tahsilatId && e.aciklama, faturaYazisi(await kapamalar({ verilenEvrakId: { in: idler } }))].filter(Boolean).join(" · ") || null, kaydeden: e.kaydeden, iptal: l.every((x) => x.iptalZamani), cari: e.cari,
    evraklar: l.map((x) => ({ ad: [x.tanim.ad, x.tahsilat && `(${x.tahsilat.cari.unvan})`, x.iptalZamani && "- iptal"].filter(Boolean).join(" "), no: x.evrakNo ?? (x.tahsilatId ? x.aciklama : null), vade: x.vade, tutar: Number(x.tutar) })),
  };
}

async function hareketMakbuzu(id: number): Promise<Belge | null> {
  const x = await db.hesapHareketi.findUnique({ where: { id }, include: { tanim: { select: { ad: true } }, cari: true, hesap: true, kategori: true, cariHareket: true } });
  // çek / senet ödemesinin makbuzu evrak verilirken kesilir
  if (!x || !x.cari || Number(x.cikis) <= 0 || x.verilenEvrakId) return null;
  const d = x.cariHareket?.doviz ? x.cariHareket : null;
  return { birim: x.hesap.paraBirimi, karsilik: d && `${paraYaz(d.dovizBorc, d.doviz!)} · kur ${kurYaz(Number(d.kur))} · ${tl(d.borc)}`, no: x.belgeSeriNo ?? `T-${x.id}`, tarih: x.tarih, tutar: Number(x.cikis), odeme: `${[x.tanim?.ad, x.hesap.ad].filter(Boolean).join(" · ")}${x.belgeNo ? ` · belge ${x.belgeNo}` : ""}`, aciklama: [x.kategori?.ad, x.aciklama, faturaYazisi(await kapamalar({ hesapHareketiId: id }))].filter(Boolean).join(" · ") || null, kaydeden: x.kaydeden, iptal: !!x.iptalZamani, cari: x.cari, evraklar: [] };
}

/** Kasadan / bankadan cariye yapılan ödemenin belgesi (tedarikçiye ödeme, müşteriye para iadesi dışı ödemeler) */
export default async function Tediye({ searchParams }: { searchParams: Promise<{ id?: string; evrak?: string }> }) {
  const k = await yetkiIste("finans.gor");
  const p = await searchParams;
  const idler = (p.evrak ?? p.id ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 2 ** 31).slice(0, 100);
  const x = !idler.length ? null : p.evrak ? await evrakMakbuzu(idler) : await hareketMakbuzu(idler[0]);
  if (!x) notFound();
  const c = x.cari;
  const [bakiye, duzen] = await Promise.all([cariBakiye(c.id), belgeDuzeni("tediye", k)]);
  const tutar = x.tutar;

  return (
    <BelgeSayfasi k={k} duzen={duzen}>
      <BelgeGovdesi
        duzen={duzen}
        kimlik={<BelgeKimligi firmaId={null} boy="kucuk" logo={duzen.logo} />}
        baslikEk={x.iptal ? " (İPTAL)" : ""}
        degerler={{
          ust: { alanlar: { no: x.no, tarih: tarihSaat(x.tarih) } },
          kisi: { alanlar: { odenen: c.unvan, kimlik: kimlikTelefon(c), odeme: x.odeme, aciklama: x.aciklama ?? "-" } },
          evraklar: x.evraklar.length ? { satirlar: x.evraklar.map((e) => ({ h: { ad: e.ad, ayrinti: [e.no && `No ${e.no}`, e.vade && `vade ${tarih(e.vade)}`].filter(Boolean).join(" · ") || "-", tutar: tl(e.tutar) } })) } : undefined,
          toplamlar: { alanlar: { tutar: paraYaz(tutar, x.birim ?? "TRY") } },
          yaziyla: { metin: (x.birim ?? "TRY") === "TRY" ? tutarYazi(tutar) : null },
          bakiye: { alanlar: { kur: x.karsilik ?? undefined, cariBakiye: `${tl(Math.abs(bakiye.bakiye))} ${bakiye.bakiye > 0.004 ? "(alacağımız)" : bakiye.bakiye < -0.004 ? "(borcumuz)" : ""}` } },
          imza: { alanlar: { odeyen: x.kaydeden, alan: c.unvan } },
        }}
      />
    </BelgeSayfasi>
  );
}
