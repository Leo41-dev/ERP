"use client";
import type { ServisDurum } from "@prisma/client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { AcilirPencere, useBildir } from "@/components/Pencere";
import { HataKutusu } from "@/components/ui";
import { SERVIS_DURUM_AD, gecilebilir } from "@/lib/servisHesap";
import { servisDurumDegistir } from "./eylem";
import { DurumFormu } from "./[id]/Formlar";

export type PanoKarti = {
  id: number; durum: ServisDurum; no: string; musteri: string; telefon: string | null; arac: string; plaka: string | null; sikayet: string; garanti: boolean; teknisyen: string | null;
  bekleme: string; gun: { yazi: string; seviye: "gecikti" | "yakin" | "normal" } | null; oneri?: ServisDurum; wa: string | null;
};
export type PanoSutunu = { durum: ServisDurum; ad: string; adet: number; liste: string; kartlar: PanoKarti[] };

const CIZGI: Partial<Record<ServisDurum, string>> = { INCELEME: "border-t-blue-400", ONARIMDA: "border-t-blue-400", ONAY_BEKLIYOR: "border-t-amber-400", PARCA_BEKLIYOR: "border-t-amber-400", HAZIR: "border-t-green-500" };
const GUN = { gecikti: "font-medium text-red-700", yakin: "font-medium text-amber-700", normal: "text-zinc-500" };
const TAZELEME = 60_000;

export function PanoSutunlari({ sutunlar, teslimEder }: { sutunlar: PanoSutunu[]; teslimEder: boolean }) {
  const router = useRouter(), bildir = useBildir();
  const [hata, setHata] = useState("");
  const [suruklenen, setSuruklenen] = useState<PanoKarti | null>(null);
  const [ustunde, setUstunde] = useState<ServisDurum | null>(null);
  const [, basla] = useTransition();
  // bırakılan kart yanıt beklenmeden yeni sütununda görünür; işlem olmazsa eski yerine döner
  const [tasinan, tasi] = useOptimistic<{ id: number; durum: ServisDurum } | null>(null);
  const kart = tasinan && sutunlar.flatMap((s) => s.kartlar).find((x) => x.id === tasinan.id);
  const birak = (yeni: ServisDurum) => {
    const x = suruklenen;
    setSuruklenen(null);
    setUstunde(null);
    if (!x || x.durum === yeni) return;
    setHata("");
    basla(async () => {
      tasi({ id: x.id, durum: yeni });
      const f = new FormData();
      f.set("durum", yeni);
      f.set("eski", x.durum);
      f.set("pencere", "1");
      const r = await servisDurumDegistir(x.id, undefined, f);
      if (r?.bitti) bildir({ mesaj: `${x.musteri}. ${r.bitti.mesaj}` });
      else { setHata(`${x.no}: ${r?.genel ?? "Durum değiştirilemedi."}`); router.refresh(); }
    });
  };
  // atölyedeki ekranda açık duran pano kendiliğinden güncel kalır
  const mesgul = useRef(false);
  mesgul.current = !!suruklenen;
  useEffect(() => {
    const t = setInterval(() => { if (!mesgul.current && document.visibilityState === "visible" && !document.querySelector("dialog[open]:not([hidden])")) router.refresh(); }, TAZELEME);
    return () => clearInterval(t);
  }, [router]);
  return (
    <>
      {hata && <div className="mb-3"><HataKutusu mesaj={hata} /></div>}
      <div className="grid auto-cols-[minmax(10.25rem,1fr)] grid-flow-col gap-2 overflow-x-auto pb-2">
        {sutunlar.map((s) => {
          const kartlar = [...(kart && tasinan.durum === s.durum && kart.durum !== s.durum ? [kart] : []), ...s.kartlar.filter((x) => x.id !== tasinan?.id || tasinan.durum === s.durum)];
          const adet = s.adet + (kart ? Number(tasinan.durum === s.durum) - Number(kart.durum === s.durum) : 0);
          return (
            <section
              key={s.durum} aria-label={`${s.ad}, ${adet} iş`}
              onDragOver={(e) => { if (suruklenen) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (ustunde !== s.durum) setUstunde(s.durum); } }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setUstunde((x) => (x === s.durum ? null : x)); }}
              onDrop={(e) => { e.preventDefault(); birak(s.durum); }}
              className={`flex min-w-0 flex-col rounded-lg border border-t-4 border-zinc-200 ${CIZGI[s.durum] ?? "border-t-zinc-400"} ${suruklenen && ustunde === s.durum && suruklenen.durum !== s.durum ? "bg-marka-acik outline-2 outline-marka-cizgi" : "bg-zinc-50"}`}
            >
              <h2 className="flex items-start justify-between gap-1 px-2 py-2 text-xs font-semibold leading-4"><span className="min-h-8">{s.ad}</span><span className="rounded-full bg-zinc-200 px-1.5 tabular-nums">{adet}</span></h2>
              <ul className="min-h-40 flex-1 space-y-2 overflow-y-auto px-1.5 pb-2 md:max-h-[calc(100vh-20rem)]">
                {kartlar.map((x) => (
                  <li
                    key={x.id} draggable
                    onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", x.no); setSuruklenen(x); }}
                    onDragEnd={() => { setSuruklenen(null); setUstunde(null); }}
                    className={`cursor-grab rounded-md border border-zinc-200 bg-white p-2 text-xs shadow-xs active:cursor-grabbing ${suruklenen?.id === x.id || tasinan?.id === x.id ? "opacity-50" : ""}`}
                  >
                    <Link href={`/servis/${x.id}`} draggable={false} className="block hover:underline">
                      <span className="flex justify-between gap-1 text-[11px] text-zinc-500"><span className="truncate">{x.no}</span><span className="shrink-0">{x.bekleme}</span></span>
                      <span className="block truncate text-sm font-medium" title={[x.musteri, x.telefon].filter(Boolean).join(" ")}>{x.musteri}</span>
                    </Link>
                    <p className="truncate" title={[x.arac, x.plaka].filter(Boolean).join(" · ")}>{x.arac}{x.plaka && <span className="font-mono"> · {x.plaka}</span>}</p>
                    <p className="truncate text-zinc-600" title={x.sikayet}>{x.sikayet}</p>
                    <p className="mt-1 flex flex-wrap justify-between gap-x-2">{x.gun && <span className={GUN[x.gun.seviye]}>{x.gun.yazi}</span>}{x.garanti && <span className="font-medium text-green-700">Garanti</span>}</p>
                    <p className={`truncate ${x.teknisyen ? "text-zinc-600" : "text-amber-700"}`}>{x.teknisyen ?? "Teknisyen atanmadı"}</p>
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 border-t border-zinc-100 pt-1.5">
                      {x.durum === "HAZIR" && teslimEder && <Link href={`/servis/${x.id}?ac=teslim`} draggable={false} className="font-medium text-blue-700 hover:underline">Teslim et</Link>}
                      <AcilirPencere tur="yazi" dugme="Durum" dugmeSinif="text-blue-700 hover:underline" genislik="dar" baslik={`${x.musteri} · ${SERVIS_DURUM_AD[x.durum]}`}><DurumFormu id={x.id} oneri={x.oneri} secenekler={gecilebilir(x.durum).map((d) => ({ kod: d, ad: SERVIS_DURUM_AD[d] }))} /></AcilirPencere>
                      {x.wa && <a href={x.wa} target="_blank" rel="noreferrer" draggable={false} title="Müşteriye WhatsApp ile haber ver" className="text-green-700 hover:underline">WhatsApp</a>}
                    </div>
                  </li>
                ))}
                {!kartlar.length && <li className="py-6 text-center text-xs text-zinc-400">İş yok</li>}
                {s.adet > s.kartlar.length && <li><Link href={s.liste} className="block py-1 text-center text-xs text-blue-700 hover:underline">{s.adet - s.kartlar.length} iş daha, listede aç</Link></li>}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
