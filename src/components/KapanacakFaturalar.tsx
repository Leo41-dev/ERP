"use client";
import { useEffect, useRef, useState } from "react";
import { tarih, tl } from "@/lib/bicim";
import { kapamaPlani } from "@/lib/kapamaHesap";
import { para, sayi } from "@/lib/normalize";

export type AcikFaturaYaniti = { masraf: boolean; faturalar: { anahtar: string; tur: string; no: string; tarih: string; vade: string | null; tutar: number; kalan: number }[] };
const virgul = (n: number) => n.toFixed(2).replace(".", ",");

/**
 * Cariye ödemede hangi faturanın kapandığı. Hiçbiri seçilmezse ödeme en eski vadeden başlar.
 * Tutar boşsa ya da son seçimden geldiyse seçilenlerin toplamı yazılır; elle yazılan tutara dokunulmaz.
 * onMasraf: carinin gideri yazılmış, ödenmemiş masraf faturası var mı (kategori ikinci kez gider yazmasın diye)
 */
export function KapanacakFaturalar({ cariId, tutar, onTutar, hareketId, ilk = [], onMasraf, className = "" }: { cariId: number | null; tutar: string; onTutar?: (s: string) => void; hareketId?: number; ilk?: string[]; onMasraf?: (v: boolean) => void; className?: string }) {
  const [y, setY] = useState<AcikFaturaYaniti | null>(null);
  const [secili, setSecili] = useState<string[]>(ilk);
  const oneri = useRef(""), ilkCari = useRef(cariId), bildir = useRef(onMasraf), tutarYaz = useRef(onTutar);
  bildir.current = onMasraf; tutarYaz.current = onTutar;
  const topla = (l: AcikFaturaYaniti["faturalar"], s: string[]) => para(l.filter((x) => s.includes(x.anahtar)).reduce((t, x) => t + x.kalan, 0));
  useEffect(() => {
    let gecerli = true;
    setY(null);
    if (cariId !== ilkCari.current) { setSecili([]); ilkCari.current = -1; }
    if (!cariId) { bildir.current?.(false); return; }
    fetch(`/finans/acik-faturalar?cari=${cariId}${hareketId ? `&hareket=${hareketId}` : ""}`).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((v: AcikFaturaYaniti | null) => {
      if (!gecerli || !v) return;
      setY(v);
      bildir.current?.(v.masraf);
      // kapanmış fatura seçili kalmasın
      setSecili((s) => s.filter((a) => v.faturalar.some((x) => x.anahtar === a)));
    });
    return () => { gecerli = false; };
  }, [cariId, hareketId]);
  // "Öde" bağlantısıyla faturası seçili açılan formda tutar da dolu gelir
  const ilkTutar = useRef(!hareketId && ilk.length > 0 && !tutar);
  useEffect(() => {
    if (!y || !ilkTutar.current) return;
    ilkTutar.current = false;
    const t = topla(y.faturalar, ilk);
    if (t) { oneri.current = virgul(t); tutarYaz.current?.(oneri.current); }
  }, [y, ilk]);
  if (!y?.faturalar.length) return null;
  const degistir = (a: string, sec: boolean) => {
    const s = sec ? [...secili, a] : secili.filter((x) => x !== a);
    setSecili(s);
    if (!onTutar || (tutar && tutar !== oneri.current)) return;
    const t = topla(y.faturalar, s);
    oneri.current = t ? virgul(t) : "";
    onTutar(oneri.current);
  };
  const n = sayi(tutar) ?? 0, plan = new Map(kapamaPlani(n, y.faturalar.filter((x) => secili.includes(x.anahtar))).map((x) => [x.anahtar, x.tutar]));
  const artan = para(n - [...plan.values()].reduce((t, x) => t + x, 0)), bosta = secili.length - plan.size;
  return (
    <fieldset className={`rounded-md border border-zinc-200 p-3 ${className}`}>
      <legend className="px-1 text-xs text-zinc-600">Hangi faturayı kapatıyor? (isteğe bağlı)</legend>
      <ul className="max-h-48 divide-y divide-zinc-100 overflow-y-auto text-sm">
        {y.faturalar.map((x) => {
          const gecti = !!x.vade && x.vade.slice(0, 10) < new Date().toISOString().slice(0, 10), p = plan.get(x.anahtar);
          return (
            <li key={x.anahtar}>
              <label className="flex cursor-pointer items-center gap-3 py-1.5">
                <input type="checkbox" name="kapat" value={x.anahtar} checked={secili.includes(x.anahtar)} onChange={(e) => degistir(x.anahtar, e.target.checked)} />
                <span className="min-w-0 flex-1 truncate" title={`${x.tur} ${x.no}`}>{x.no} <span className="text-xs text-zinc-500">{x.tur}, {tarih(new Date(x.tarih))}</span></span>
                {x.vade && <span className={`shrink-0 text-xs ${gecti ? "text-red-700" : "text-zinc-500"}`}>vade {tarih(new Date(x.vade))}</span>}
                <span className="shrink-0 text-right tabular-nums">{tl(x.kalan)}{p !== undefined && p < x.kalan && <span className="block text-xs text-zinc-500">{tl(p)} kapanır</span>}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-zinc-500">
        {!secili.length ? "Seçmezseniz ödeme en eski vadeden başlayarak kapatır." : n && bosta > 0 ? `Tutar seçilenlerin hepsine yetmiyor, ${bosta} fatura açık kalır.` : n && artan >= 0.01 ? `Seçilenlerden artan ${tl(artan)} öbür borçları en eskisinden başlayarak kapatır.` : "Ödeme yalnız seçilen faturalara sayılır."}
      </p>
    </fieldset>
  );
}
