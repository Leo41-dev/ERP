"use client";
import { useActionState, useState } from "react";
import { sifirlamadan } from "@/components/form";
import { Buton, HataKutusu, Secim } from "@/components/ui";
import { F_TUSLARI, TUSLAR, VARSAYILAN, varsayilanMi, type TusHaritasi } from "@/lib/kisayol";
import { kisayolKaydet } from "../eylem";

type Secenek = { href: string; ad: string; grup: string };

export function KisayolFormu({ kayitli, hedefler }: { kayitli: TusHaritasi; hedefler: Secenek[] }) {
  const [d, gonder, bekliyor] = useActionState(kisayolKaydet, undefined);
  const [harita, setHarita] = useState(kayitli);
  const [not, setNot] = useState<string | null>(null);
  const gruplar = [...new Set(hedefler.map((h) => h.grup))];
  const degisti = TUSLAR.some((t) => (harita[t] ?? "") !== (kayitli[t] ?? ""));

  // bir yer tek tuşta durur: başka tuşa verilince eskisi boşalır
  const sec = (tus: string, href: string) => {
    const eski = href ? TUSLAR.find((t) => t !== tus && harita[t] === href) : undefined;
    const y = { ...harita, [tus]: href };
    if (eski) y[eski] = "";
    setHarita(y);
    setNot(eski ? `“${hedefler.find((h) => h.href === href)?.ad}” artık ${tus} tuşunda; ${eski} boş kaldı.` : null);
  };
  const secim = (tus: string, etiket: string) => (
    <Secim name={tus} aria-label={etiket} value={harita[tus] ?? ""} onChange={(e) => sec(tus, e.target.value)} className={harita[tus] ? "" : "text-zinc-400"}>
      <option value="">Boş</option>
      {gruplar.map((g) => (
        <optgroup key={g} label={g}>
          {hedefler.filter((h) => h.grup === g).map((h) => <option key={h.href} value={h.href}>{h.ad}</option>)}
        </optgroup>
      ))}
    </Secim>
  );

  return (
    <form onSubmit={sifirlamadan(gonder)} className="max-w-4xl space-y-4">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-zinc-500">
          <tr><th className="w-16 pb-2 font-medium">Tuş</th><th className="pb-2 pr-3 font-medium">Tek başına basınca</th><th className="pb-2 font-medium">Shift ile birlikte basınca</th></tr>
        </thead>
        <tbody>
          {F_TUSLARI.map((t) => (
            <tr key={t}>
              <th scope="row" className="py-1 pr-3 text-left"><kbd className="inline-block min-w-10 rounded border border-zinc-300 bg-zinc-50 px-1.5 py-1 text-center font-sans text-xs font-medium">{t}</kbd></th>
              <td className="w-1/2 py-1 pr-3">{secim(t, t)}</td>
              <td className="w-1/2 py-1">{secim(`Shift+${t}`, `Shift ile ${t}`)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p role="status" className="min-h-4 text-xs text-zinc-600">{not}</p>
      <HataKutusu mesaj={d?.hata} />
      <div className="flex flex-wrap items-center gap-3">
        <Buton disabled={bekliyor || !degisti}>{bekliyor ? "Kaydediliyor..." : "Tuşları kaydet"}</Buton>
        {!varsayilanMi(Object.fromEntries(Object.entries(harita).filter(([, h]) => h))) && <Buton type="button" tur="ikincil" onClick={() => { setHarita(VARSAYILAN); setNot(null); }}>Varsayılana dön</Buton>}
        {d?.tamam && !degisti && <span role="status" className="text-xs text-green-700">{d.tamam}</span>}
      </div>
    </form>
  );
}
