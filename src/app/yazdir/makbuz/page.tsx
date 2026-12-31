import { notFound } from "next/navigation";
import { BelgeSayfasi } from "@/app/yazdir/BelgeSayfasi";
import { BelgeGovdesi } from "@/components/BelgeGovdesi";
import { BelgeKimligi } from "@/components/BelgeKimligi";
import { belgeDuzeni } from "@/lib/belgeDuzeni";
import { islemZamani, tarih, kimlikTelefon, paraYaz, tl } from "@/lib/bicim";
import { acikSatislar, cariBakiye } from "@/lib/cari";
import { evrakBilgisi } from "@/lib/cekSenetHesap";
import { db } from "@/lib/db";
import { kurYaz } from "@/lib/doviz/hesap";
import { cariBakiyeGorur, yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { tutarYazi } from "@/lib/sayiYazi";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

export const metadata = { title: "Tahsilat makbuzu" };

export default async function Makbuz({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const k = await yetkiIste("tahsilat.al", "satis.gor", "servis.teslim");
  const idler = String((await searchParams).id ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 20);
  const liste = await db.tahsilat.findMany({ where: { id: { in: idler }, ...(yetkiVar(k, "satis.tumu") ? {} : { OR: [{ kaydeden: k.adSoyad }, { satis: { saticiId: k.id } }] }) }, orderBy: { id: "asc" }, include: { cari: true, tanim: { select: { ad: true } }, satis: true, servis: { select: { servisNo: true, belgeNo: true, firmaId: true } } } });
  if (!liste.length || new Set(liste.map((t) => t.cariId)).size > 1) notFound();
  const c = liste[0].cari;
  const satis = liste.find((t) => t.satis)?.satis ?? null;
  const servis = satis ? null : (liste.find((t) => t.servis)?.servis ?? null);
  const [duzen, bakiye, acik] = await Promise.all([
    belgeDuzeni("makbuz", k),
    cariBakiyeGorur(k) ? cariBakiye(c.id) : Promise.resolve(null),
    satis ? acikSatislar({ cariId: c.id }) : Promise.resolve([]),
  ]);
  const gecerli = liste.filter((t) => !t.iptalZamani);
  const toplam = gecerli.reduce((t, x) => t + Number(x.tutar), 0);
  const satisKalan = satis ? (acik.find((s) => s.id === satis.id)?.kalan ?? 0) : null;

  return (
    <BelgeSayfasi k={k} duzen={duzen}>
      <BelgeGovdesi
        duzen={duzen}
        kimlik={<BelgeKimligi firmaId={satis?.firmaId ?? servis?.firmaId ?? null} boy="kucuk" logo={duzen.logo} />}
        baslikEk={gecerli.length < liste.length ? " (İPTAL SATIR VAR)" : ""}
        degerler={{
          ust: { alanlar: { no: `${liste[0].belgeNo ?? liste[0].id}${liste.length > 1 ? ` – ${liste[liste.length - 1].belgeNo ?? liste[liste.length - 1].id}` : ""}`, tarih: islemZamani(liste[0].tarih) } },
          kisi: { alanlar: { odeyen: c.unvan, kimlik: kimlikTelefon(c), satis: satis ? `Form no ${belgeNoGoster(satis.belgeNo, satis.formNo)} · ${tl(satis.genelToplam)}` : servis ? `Servis ${belgeNoGoster(servis.belgeNo, servis.servisNo)} kaporası` : undefined } },
          odemeler: {
            satirlar: liste.map((t) => ({
              sinif: t.iptalZamani ? "text-zinc-400 line-through" : "",
              h: {
                sekil: `${t.tanim.ad}${t.taksit ? ` · ${t.taksit} taksit` : ""}${t.vade ? ` · vade ${tarih(t.vade)}` : ""}`,
                aciklama: <>{[evrakBilgisi(t), t.aciklama].filter(Boolean).join(" · ")}{t.doviz && t.kur && <span className="block">{paraYaz(t.dovizTutar, t.doviz)} · kur {kurYaz(Number(t.kur))}</span>}</>,
                tutar: tl(t.tutar),
              },
            })),
            alt: [{ ad: "TOPLAM", h: { tutar: tl(toplam) }, kalin: true }],
          },
          yaziyla: { metin: tutarYazi(toplam) },
          bakiye: { alanlar: { satisKalan: satisKalan !== null ? tl(satisKalan) : undefined, cariBakiye: bakiye ? `${tl(bakiye.bakiye)} ${bakiye.bakiye > 0 ? "(borç)" : bakiye.bakiye < 0 ? "(alacak)" : ""}` : undefined } },
          imza: { alanlar: { odeyen: c.unvan, tahsilEden: liste[0].kaydeden } },
        }}
      />
    </BelgeSayfasi>
  );
}
