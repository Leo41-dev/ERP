"use client";
import type { Rol } from "@prisma/client";
import { Buton } from "@/components/ui";
import { ROL_AD } from "@/lib/bicim";
import { ROL_YETKILERI, YETKILER, YETKI_GRUPLARI, gerekliler, rolVarsayilani, yetkiTemizle, type Yetki } from "@/lib/yetki";

/** Modül modül yetki kutuları. Bir yetki açılınca gerektirdikleri de açılır, kapatılınca ona bağlı olanlar da kapanır. */
export function YetkiSecimi({ rol, secili, degistir, verebilir, cokluDepo }: { cokluDepo: boolean; rol: Rol; secili: Yetki[]; degistir: (y: Yetki[]) => void; verebilir: readonly Yetki[] }) {
  if (rol === "YONETICI") return <p className="rounded-md bg-zinc-100 px-3 py-2 text-sm text-zinc-700">Yönetici bütün ekranları ve finansal bilgileri görür, herkesin yetkisini düzenler. Yetkileri tek tek kapatılamaz.</p>;
  const varsayilan = ROL_YETKILERI[rol].filter((y) => verebilir.includes(y));
  const finansal = secili.filter((y) => YETKILER[y].finansal);
  const tikla = (y: Yetki, acik: boolean) => degistir(yetkiTemizle(acik ? [...secili, ...gerekliler(y)] : secili.filter((x) => x !== y)));
  return (
    <section aria-label="Yetkiler">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-sm font-semibold">Yetkiler</h2>
        <p className="text-xs text-zinc-600">
          {rolVarsayilani(rol, secili) ? `${ROL_AD[rol]} rolünün varsayılanı` : "Bu kişiye özel"} · {finansal.length ? `${finansal.length} finansal yetki açık` : "hiçbir finansal bilgiyi görmez"}
        </p>
        <div className="ml-auto flex gap-2">
          <Buton type="button" tur="ikincil" onClick={() => degistir(yetkiTemizle(varsayilan))}>Role göre doldur</Buton>
          <Buton type="button" tur="ikincil" onClick={() => degistir(yetkiTemizle(secili.filter((y) => !YETKILER[y].finansal)))}>Finansalları kapat</Buton>
        </div>
      </div>
      <div className="gap-4 md:columns-2 xl:columns-3">
        {YETKI_GRUPLARI.map((g) => (
          <fieldset key={g.ad} className="mb-4 break-inside-avoid rounded-lg border border-zinc-200 bg-white p-3">
            <legend className="px-1 text-sm font-semibold">{g.ad}</legend>
            <ul className="space-y-2">
              {(Object.keys(g.yetkiler) as Yetki[]).map((y) => {
                // depo transferi yalnız birden fazla depo açıkken sorulur; kapalıyken kayıtlı hali korunur
                if (y === "stok.transfer" && !cokluDepo) return secili.includes(y) ? <li key={y} hidden><input type="hidden" name="yetki" value={y} /></li> : null;
                const t = YETKILER[y];
                const kapali = !gerekliler(y).every((x) => verebilir.includes(x));
                return (
                  <li key={y}>
                    <label className={`flex items-start gap-2 text-sm ${kapali ? "text-zinc-400" : ""}`}>
                      <input type="checkbox" name="yetki" value={y} className="mt-0.5" checked={secili.includes(y)} disabled={kapali} onChange={(e) => tikla(y, e.target.checked)} />
                      <span>
                        {t.ad}
                        {t.finansal && <span className="ml-1.5 whitespace-nowrap rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">Finansal</span>}
                        {t.aciklama && <span className="block text-xs text-zinc-500">{t.aciklama}</span>}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        ))}
      </div>
    </section>
  );
}
