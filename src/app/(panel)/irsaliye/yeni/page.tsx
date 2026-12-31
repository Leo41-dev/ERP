import Link from "next/link";
import { notFound } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { tarih } from "@/lib/bicim";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { depoSecimi } from "@/lib/depo";
import { sevkEdilebilir } from "@/lib/irsaliye";
import { yetkiIste } from "@/lib/oturum";
import { PERAKENDE, perakendeMi } from "@/lib/satis/perakende";
import { yalnizKendi, yetkiVar } from "@/lib/yetki";
import { irsaliyeKaydet } from "../eylem";
import { IrsaliyeFormu, type HazirSatir, type SevkAlanlari } from "../IrsaliyeFormu";

export const metadata = { title: "Yeni irsaliye" };

/** ?satis=<id> satıştan, ?iade=<alış iadesi id> tedarikçiye iadeden, ikisi de yoksa tek başına. Tutar hiçbirinde gösterilmez. */
export default async function YeniIrsaliye({ searchParams }: { searchParams: Promise<{ satis?: string; iade?: string; cari?: string }> }) {
  const k = await yetkiIste("irsaliye");
  const p = await searchParams, gecmisGirer = yetkiVar(k, "satis.gecmis");
  const satisSuz: Prisma.SatisWhereInput = yetkiVar(k, "satis.gor") ? yalnizKendi(k) : {};
  const adres = (c: { acikAdres: string | null; il: string | null; ilce: string | null }): SevkAlanlari => ({ teslimAdresi: c.acikAdres ?? "", teslimIl: c.il ?? "", teslimIlce: c.ilce ?? "" });

  if (p.satis) {
    const id = Number(p.satis) || 0;
    const x = (await db.satis.count({ where: { id, ...satisSuz } })) ? await sevkEdilebilir(db, id) : null;
    if (!x) notFound();
    const no = belgeNoGoster(x.satis.belgeNo, x.satis.formNo);
    const engel = x.satis.durum !== "KAYITLI" && x.satis.durum !== "FATURALANDI" ? "İptal ya da iade edilmiş satıştan irsaliye hazırlanamaz." : perakendeMi(x.satis.cari) ? "İrsaliyede malın kime gittiği yazılmalı; bu satış müşteri seçilmeden yapılmış." : x.kalemler.every((y) => !y.kalan) ? "Bu satışta sevk edilecek mal kalmadı." : null;
    const hazir: HazirSatir[] = x.kalemler.map((y) => ({ kalemId: y.id, aciklama: [y.aciklama, y.sase].filter(Boolean).join(" · "), birim: y.birim, toplam: y.miktar, giden: y.giden, kalan: y.kalan }));
    return (
      <>
        <SayfaBaslik baslik={`${no} numaralı satışın irsaliyesi`} aciklama={`${x.satis.cari.unvan} · Mal satışta stoktan düştü, irsaliye yeniden düşmez. Parça parça gönderiyorsanız miktarı değiştirin.`} />
        {engel ? <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{engel}</p> : <IrsaliyeFormu eylem={irsaliyeKaydet.bind(null, { satisId: id })} mod="hazir" hazir={hazir} alanlar={adres(x.satis.cari)} gecmisGirer={gecmisGirer} />}
      </>
    );
  }
  if (p.iade) {
    const id = Number(p.iade) || 0;
    const a = await db.alisIade.findUnique({ where: { id }, include: { stokGiris: { include: { tedarikci: true } }, irsaliyeler: { where: { durum: "GECERLI" }, select: { id: true, belgeNo: true } }, kalemler: { orderBy: { id: "asc" }, include: { girisKalemi: { include: { urun: { select: { ad: true, birim: true } } } } } } } });
    if (!a || a.iptalZamani || !a.stokGiris.tedarikci) notFound();
    const hazir: HazirSatir[] = a.kalemler.filter((x) => Number(x.stoktan) > 0).map((x) => ({ kalemId: null, aciklama: x.girisKalemi.urun.ad, birim: x.girisKalemi.urun.birim, toplam: Number(x.stoktan), giden: 0, kalan: Number(x.stoktan) }));
    return (
      <>
        <SayfaBaslik baslik={`${a.belgeNo} numaralı alış iadesinin irsaliyesi`} aciklama={`${a.stokGiris.tedarikci.unvan} · Mal iadede stoktan düştü, irsaliye yeniden düşmez.`} />
        {a.irsaliyeler.length || !hazir.length
          ? <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{a.irsaliyeler.length ? <>Bu iadenin irsaliyesi var: <Link className="underline" href={`/irsaliye/${a.irsaliyeler[0].id}`}>{a.irsaliyeler[0].belgeNo}</Link></> : "Bu iadede stoktan gönderilen mal yok; irsaliye gerekmez."}</p>
          : <IrsaliyeFormu eylem={irsaliyeKaydet.bind(null, { alisIadeId: id })} mod="hazir" kilitliMiktar hazir={hazir} alanlar={adres(a.stokGiris.tedarikci)} gecmisGirer={gecmisGirer} />}
      </>
    );
  }

  const cariId = Number(p.cari);
  const cari = Number.isInteger(cariId) && cariId > 0 ? await db.cari.findUnique({ where: { id: cariId, ...KULLANILABILIR } }) : null;
  const [araclar, satislar] = await Promise.all([
    db.arac.findMany({ where: { durum: "STOKTA" }, orderBy: { sase: "asc" }, select: { id: true, sase: true, renk: true, model: { select: { model: true, altModel: true, marka: { select: { ad: true } } } } } }),
    // son satışlar: malı henüz bir irsaliyeyle gitmemiş olanlar
    db.satis.findMany({ where: { durum: { in: ["KAYITLI", "FATURALANDI"] }, tur: { not: "SERVIS" }, irsaliyeler: { none: { durum: "GECERLI" } }, NOT: { cari: { unvan: PERAKENDE, tckn: null, vkn: null } }, tarih: { gte: new Date(Date.now() - 30 * 86_400_000) }, ...satisSuz }, orderBy: { tarih: "desc" }, take: 15, select: { id: true, belgeNo: true, formNo: true, tarih: true, cari: { select: { unvan: true } }, kalemler: { orderBy: { id: "asc" }, select: { aciklama: true } } } }),
  ]);
  return (
    <>
      <SayfaBaslik baslik="Yeni irsaliye" aciklama="Satışı ya da faturası henüz yapılmamış mal için. Satışı girilmiş mal için aşağıdaki listeden satışı seçin." />
      <IrsaliyeFormu eylem={irsaliyeKaydet.bind(null, {})} mod="yeni" depolar={await depoSecimi(k)} cari={cari && { id: cari.id, unvan: cari.unvan, telefon: cari.telefon }} alanlar={cari ? adres(cari) : {}} gecmisGirer={gecmisGirer} araclar={araclar.map((a) => ({ id: a.id, sase: a.sase, ad: [a.model && [a.model.marka.ad, a.model.model, a.model.altModel].filter(Boolean).join(" "), a.renk].filter(Boolean).join(" · ") || "Araç" }))} />
      <h2 className="mb-2 mt-8 text-sm font-semibold">Satıştan hazırla: son 30 günün irsaliyesiz satışları</h2>
      <Tablo basliklar={["Satış", "Tarih", "Müşteri", "Mal", ""]} bos={!satislar.length}>
        {satislar.map((s) => (
          <tr key={s.id}>
            <Hucre className="font-medium">{belgeNoGoster(s.belgeNo, s.formNo)}</Hucre>
            <Hucre>{tarih(s.tarih)}</Hucre>
            <Hucre className="max-w-64 truncate" baslik={s.cari.unvan}>{s.cari.unvan}</Hucre>
            <Hucre className="max-w-80 truncate text-zinc-500">{s.kalemler.map((x) => x.aciklama).join(", ")}</Hucre>
            {/* tam sayfa geçişi: pencere içinden açılınca formun yarım kalan hali taşınmasın */}
            <Hucre><Link replace href={`/irsaliye/yeni?satis=${s.id}`} className="underline">İrsaliye hazırla</Link></Hucre>
          </tr>
        ))}
      </Tablo>
    </>
  );
}
