"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { tl } from "@/lib/bicim";
import { yarimAnahtari, yarimOku } from "@/lib/satis/bekleyen";
import { yarimSatisAcikMi } from "./yarimKanal";
import { bekleyenSil, satisBeklet } from "../bekletEylem";

export type BekleyenOzeti = { id: number; ad: string; tutar: number; zaman: string; kim: string | null };

/** Beklemedeki satışlar; dokununca satış ekranı kaldığı yerden açılır */
export function Bekleyenler({ liste, acik, yeni }: { liste: BekleyenOzeti[]; acik: number | null; yeni: number | null }) {
  const [islemde, basla] = useTransition();
  if (!liste.length) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 text-sm" aria-label="Bekleyen satışlar">
      <span className="text-zinc-600">Bekleyen satışlar</span>
      {liste.map((b) => (
        <span key={b.id} className={`flex items-center rounded-md border ${b.id === acik ? "border-blue-400 bg-blue-50" : b.id === yeni ? "border-green-400 bg-green-50" : "border-zinc-300 bg-white"}`}>
          <Link href={`/satislar/yeni?bekleyen=${b.id}`} className="px-3 py-1.5 hover:underline" title={b.id === acik ? "Şu an açık" : "Satışa dön"}>
            <b className="font-medium">{b.ad}</b> <span className="tabular-nums">{tl(b.tutar)}</span> <span className="text-xs text-zinc-500">{b.zaman}{b.kim && ` · ${b.kim}`}</span>
          </Link>
          {b.id !== acik && <button type="button" disabled={islemde} aria-label={`${b.ad} bekleyen satışını sil`} title="Vazgeçildi, sil" onClick={() => { if (confirm(`${b.ad} için bekleyen satış silinsin mi?`)) basla(() => bekleyenSil(b.id)); }} className="border-l border-zinc-200 px-2 py-1.5 text-zinc-400 hover:text-red-700">×</button>}
        </span>
      ))}
    </div>
  );
}

/** Kaydedilmeden kapanan satış: aynı bilgisayarda bir gün içinde geri açılır. temizle: satış az önce kaydedildi ya da bekletildi */
export function YarimSatis({ kullaniciId, temizle }: { kullaniciId: number; temizle: boolean }) {
  const [yarim, setYarim] = useState<{ zaman: number; taslak: Parameters<typeof satisBeklet>[0]["taslak"]; tutar: number; bekleyenId?: number } | null>(null);
  const [hata, setHata] = useState("");
  const [islemde, basla] = useTransition();
  const router = useRouter();
  const yer = yarimAnahtari(kullaniciId);
  useEffect(() => {
    const son = temizle ? null : yarimOku(localStorage.getItem(yer), Date.now());
    if (!son) localStorage.removeItem(yer); // süresi geçen de silinir, müşteri bilgisi bilgisayarda kalmasın
    if (!son) return setYarim(null);
    let gecerli = true;
    void yarimSatisAcikMi().then((acik) => { if (gecerli && !acik) setYarim(son); });
    return () => { gecerli = false; };
  }, [yer, temizle]);
  if (!yarim) return null;
  const birak = () => { localStorage.removeItem(yer); setYarim(null); };
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <span>Yarım kalan bir satış var, saat {new Date(yarim.zaman).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}{yarim.tutar > 0 && `: ${tl(yarim.tutar)}`}.{hata && ` ${hata}`}</span>
      <button type="button" disabled={islemde} className="font-medium underline" onClick={() => basla(async () => {
        const son = await satisBeklet({ id: yarim.bekleyenId, taslak: yarim.taslak, tutar: yarim.tutar });
        if ("hata" in son) return setHata(son.hata);
        birak();
        router.push(`/satislar/yeni?bekleyen=${son.id}`);
      })}>Kaldığı yerden devam et</button>
      <button type="button" className="underline" onClick={birak}>Gerek yok</button>
    </div>
  );
}
