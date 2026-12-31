import { notFound } from "next/navigation";
import { BelgeSayfasi } from "@/app/yazdir/BelgeSayfasi";
import { BelgeGovdesi } from "@/components/BelgeGovdesi";
import { BelgeKimligi } from "@/components/BelgeKimligi";
import { belgeDuzeni } from "@/lib/belgeDuzeni";
import { tarih, telefonGoster, tl } from "@/lib/bicim";
import { cariEkstre } from "@/lib/cari";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Cari ekstre" };

const gun = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined);

export default async function Ekstre({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ basla?: string; bitis?: string }> }) {
  const k = await yetkiIste("cari.bakiye");
  const id = Number((await params).id);
  const p = await searchParams;
  const c = Number.isInteger(id) ? await db.cari.findUnique({ where: { id } }) : null;
  if (!c) notFound();
  const basla = gun(p.basla) ? new Date(`${p.basla}T00:00:00+03:00`) : undefined;
  const bitis = gun(p.bitis) ? new Date(`${p.bitis}T23:59:59+03:00`) : undefined;
  const [e, duzen] = await Promise.all([cariEkstre(id, basla, bitis), belgeDuzeni("ekstre", k)]);
  const tb = e.satirlar.reduce((t, s) => t + s.borc, 0);
  const ta = e.satirlar.reduce((t, s) => t + s.alacak, 0);
  const bakiyeYaz = (b: number) => `${tl(Math.abs(b))} ${b > 0.004 ? "B" : b < -0.004 ? "A" : ""}`;

  return (
    <BelgeSayfasi
      k={k}
      duzen={duzen}
      secenek={
        <form className="flex items-center gap-2 text-xs">
          <input type="date" name="basla" defaultValue={p.basla} className="rounded border border-zinc-300 px-2 py-1" />
          <span>-</span>
          <input type="date" name="bitis" defaultValue={p.bitis} className="rounded border border-zinc-300 px-2 py-1" />
          <button className="rounded border border-zinc-300 px-2 py-1">Uygula</button>
        </form>
      }
    >
      <BelgeGovdesi
        duzen={duzen}
        kimlik={<BelgeKimligi firmaId={null} boy={duzen.kagit === "A5" ? "kucuk" : "normal"} logo={duzen.logo} />}
        degerler={{
          ust: { alanlar: { tarih: tarih(new Date()), donem: `${p.basla ? tarih(basla) : "Başlangıç"} - ${p.bitis ? tarih(bitis) : "Bugün"}` } },
          cari: { alanlar: { unvan: c.unvan, kimlik: c.tckn ?? c.vkn ?? "-", telefon: telefonGoster(c.telefon), adres: [c.acikAdres, [c.ilce, c.il].filter(Boolean).join("/")].filter(Boolean).join(" ") || "-", eposta: c.eposta, vergiDairesi: c.vergiDairesi } },
          hareketler: {
            satirlar: [
              ...(basla ? [{ sinif: "italic", h: { tarih: tarih(basla), aciklama: "Devir", bakiye: bakiyeYaz(e.acilis) } }] : []),
              ...e.satirlar.map((s) => ({ h: { tarih: tarih(s.tarih), aciklama: `${s.aciklama ?? ""}${s.vade ? ` · vade ${tarih(s.vade)}` : ""}`, borc: s.borc ? tl(s.borc) : "", alacak: s.alacak ? tl(s.alacak) : "", bakiye: bakiyeYaz(s.bakiye) } })),
            ],
            alt: [{ ad: "TOPLAM", h: { borc: tl(tb), alacak: tl(ta), bakiye: bakiyeYaz(e.kapanis) }, kalin: true }],
          },
          aciklama: { metin: "B: müşteri borçlu, A: müşteri alacaklı." },
          imza: { alanlar: { firma: null, cari: c.unvan } },
        }}
      />
    </BelgeSayfasi>
  );
}
