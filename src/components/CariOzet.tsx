import Link from "next/link";
import type { ReactNode } from "react";
import { db } from "@/lib/db";
import { paraYaz, tarih, telefonGoster, tl } from "@/lib/bicim";
import { acikSatislar, cariBakiye } from "@/lib/cari";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { cariDovizi, dovizBakiyesi } from "@/lib/doviz";
import { PORTFOYDE } from "@/lib/finans";
import { cariBakiyeGorur, mevcutKullanici } from "@/lib/oturum";
import { limitDurumu } from "@/lib/satis/riskHesap";
import { yalnizKendi, yetkiVar } from "@/lib/yetki";
import { CariUyarisi } from "./CariUyarisi";
import { Kart } from "./ui";

/**
 * İşlem pencerelerinin sol sütunu: işlem yapılan carinin bilgisi, bakiyesi, ödemesi kalan satışları ve son hareketleri.
 * Bakiye ve hareketler "cari.bakiye", satışlar "satis.gor" ya da "tahsilat.al" yetkisiyle gelir; yoksa sorgulanmaz.
 */
export async function CariOzet({ cariId, sag, satisId }: { cariId: number; sag?: ReactNode; satisId?: number | null }) {
  const k = await mevcutKullanici();
  if (!k) return null;
  const bakiye = cariBakiyeGorur(k);
  const [c, b, acik, son, portfoy, karsiliksiz] = await Promise.all([
    db.cari.findUnique({ where: { id: cariId } }),
    bakiye ? cariBakiye(cariId) : null,
    yetkiVar(k, "satis.gor", "tahsilat.al") ? acikSatislar({ cariId, ...yalnizKendi(k) }) : [],
    !bakiye ? [] : db.cariHareket.findMany({ where: { cariId }, orderBy: [{ tarih: "desc" }, { id: "desc" }], take: 6 }),
    !bakiye ? null : db.tahsilat.aggregate({ where: { cariId, ...PORTFOYDE }, _sum: { tutar: true }, _count: true }),
    !bakiye ? null : db.tahsilat.aggregate({ where: { cariId, evrakSonuc: "KARSILIKSIZ" }, _sum: { tutar: true }, _count: true }),
  ]);
  if (!c) return null;
  const birim = bakiye ? await cariDovizi(db, cariId) : null, doviz = birim ? await dovizBakiyesi(db, cariId, birim) : null;
  const limit = b && c.riskLimiti !== null ? Number(c.riskLimiti) : null, risk = (b?.bakiye ?? 0) + Number(portfoy?._sum.tutar ?? 0);
  const adres = [c.acikAdres, [c.ilce, c.il].filter(Boolean).join("/")].filter(Boolean).join(" ");
  return (
    <Kart>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold"><Link data-is-adi href={`/musteriler/${c.id}`} className="hover:underline" title="Cari kartını aç">{c.unvan}</Link></p>
          <p className="text-sm text-zinc-600">{telefonGoster(c.telefon)}{(c.tckn ?? c.vkn) && ` · ${c.tckn ?? c.vkn}`}</p>
          {adres && <p className="mt-0.5 text-xs text-zinc-500">{adres}</p>}
        </div>
        {sag}
      </div>
      <CariUyarisi metin={c.uyari} className="mt-3" />
      {b && <div className="mt-3 rounded-md bg-zinc-50 px-3 py-2">
        <p className="text-xs text-zinc-500">Cari bakiye</p>
        <p className={`text-2xl font-semibold tabular-nums ${b.bakiye > 0.004 ? "text-red-600" : b.bakiye < -0.004 ? "text-green-700" : ""}`}>
          {tl(Math.abs(b.bakiye))} <span className="text-sm font-medium">{b.bakiye > 0.004 ? "borçlu" : b.bakiye < -0.004 ? "alacaklı" : ""}</span>
        </p>
        <p className="mt-0.5 text-xs text-zinc-500">Alacak {tl(b.alacak)} · borç {tl(b.borc)}</p>
        {doviz !== null && c.dovizBirimi && <p className="mt-0.5 text-xs text-zinc-500">Döviz bakiyesi {paraYaz(Math.abs(doviz), c.dovizBirimi)} {doviz > 0.004 ? "borçlu" : doviz < -0.004 ? "alacaklı" : ""}</p>}
        {portfoy && portfoy._count > 0 && <p className="mt-0.5 text-xs text-zinc-500">Vadesi beklenen senet/çek: {tl(portfoy._sum.tutar)} ({portfoy._count})</p>}
        {karsiliksiz && karsiliksiz._count > 0 && <p className="mt-0.5 text-xs font-medium text-red-600">Daha önce karşılıksız çıkan: {karsiliksiz._count} evrak, {tl(karsiliksiz._sum.tutar)}</p>}
        {limit !== null && <p className={`mt-0.5 text-xs ${limitDurumu(limit, risk) === "Aşıldı" ? "font-medium text-red-600" : "text-zinc-500"}`}>Risk limiti: {tl(limit)}{risk > limit && ` · ${tl(risk - limit)} aşıldı`}</p>}
      </div>}
      {acik.length > 0 && (
        <>
          <p className="mb-1 mt-4 text-xs font-medium text-zinc-600">Ödemesi kalan satışlar</p>
          <ul className="divide-y divide-zinc-100 text-sm">
            {acik.slice(0, 6).map((s) => (
              <li key={s.id} className={`flex justify-between gap-2 py-1.5 ${s.id === satisId ? "font-medium" : ""}`}>
                <span>{belgeNoGoster(s.belgeNo, s.formNo)} <span className="text-xs text-zinc-500">{tarih(s.tarih)}{s.vade && ` · vade ${tarih(s.vade)}`}</span></span>
                <span className="tabular-nums">{tl(s.kalan)}</span>
              </li>
            ))}
          </ul>
          {acik.length > 6 && <p className="text-xs text-zinc-500">ve {acik.length - 6} satış daha</p>}
        </>
      )}
      {bakiye && <p className="mb-1 mt-4 text-xs font-medium text-zinc-600">Son hareketler</p>}
      {!bakiye ? null : son.length ? (
        <ul className="divide-y divide-zinc-100 text-xs">
          {son.map((h) => (
            <li key={h.id} className="flex justify-between gap-2 py-1.5">
              <span className="min-w-0 truncate" title={h.aciklama ?? undefined}><span className="text-zinc-500">{tarih(h.tarih)}</span> {h.aciklama ?? (Number(h.alacak) > 0 ? "Ödeme" : "Borç kaydı")}</span>
              <span className={`shrink-0 tabular-nums ${Number(h.alacak) > 0 ? "text-green-700" : ""}`}>{Number(h.alacak) > 0 ? `−${tl(h.alacak)}` : tl(h.borc)}</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-xs text-zinc-500">Hareket yok.</p>}
    </Kart>
  );
}
