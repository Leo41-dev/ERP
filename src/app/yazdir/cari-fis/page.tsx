import { notFound } from "next/navigation";
import { BelgeSayfasi } from "@/app/yazdir/BelgeSayfasi";
import { BelgeGovdesi } from "@/components/BelgeGovdesi";
import { BelgeKimligi } from "@/components/BelgeKimligi";
import { belgeDuzeni } from "@/lib/belgeDuzeni";
import { tarih, tl } from "@/lib/bicim";
import { fisOku } from "@/lib/cariFis";
import { FIS_AD } from "@/lib/cariFisHesap";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { tutarYazi } from "@/lib/sayiYazi";

export const metadata = { title: "Cari fişi" };

export default async function CariFisiBelgesi({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const k = await yetkiIste("finans.gor");
  const id = Number((await searchParams).id);
  const x = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await fisOku(db, id) : null;
  if (!x) notFound();
  const duzen = await belgeDuzeni("carifis", k), borc = x.tur === "BORC" || x.tur === "VIRMAN";
  return (
    <BelgeSayfasi k={k} duzen={duzen}>
      <BelgeGovdesi
        duzen={duzen}
        kimlik={<BelgeKimligi firmaId={null} boy="kucuk" logo={duzen.logo} />}
        baslikEk={x.iptalZamani ? " (İPTAL)" : ""}
        degerler={{
          ust: { alanlar: { no: x.belgeNo, tarih: tarih(x.tarih) } },
          kisi: { alanlar: { tur: FIS_AD[x.tur], borclu: borc ? x.cari.unvan : undefined, alacakli: borc ? x.karsiCari?.unvan : x.cari.unvan, fatura: x.faturaNo ?? undefined, vade: x.vade ? tarih(x.vade) : undefined, aciklama: [x.kategori?.ad, x.aciklama].filter(Boolean).join(" · ") || "-" } },
          toplamlar: { alanlar: { kdv: x.kdvTutar ? tl(x.kdvTutar) : undefined, tutar: tl(x.tutar) } },
          yaziyla: { metin: tutarYazi(Number(x.tutar)) },
          imza: { alanlar: { duzenleyen: x.kaydeden, cari: x.cari.unvan } },
        }}
      />
    </BelgeSayfasi>
  );
}
