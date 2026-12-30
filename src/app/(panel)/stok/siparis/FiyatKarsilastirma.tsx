"use client";
import { useState } from "react";
import { Buton, Etiket, Kart } from "@/components/ui";
import { miktar as miktarYaz, tl } from "@/lib/bicim";
import { birimFiyatYaz, kaynakYaz, kurAciklamasi, siparisKarsilastirmasi, type TedarikciFiyati } from "@/lib/tedarikciHesap";

const KAC = 4; // yan yana sığan firma; kalanı düğmeyle açılır

type Satir = { anahtar: number; urun: { id: number; kod: string; ad: string }; miktar: number; birim: string; fiyatlar: TedarikciFiyati[] };

/** Siparişteki ürünlerin tedarikçi fiyatları yan yana. Yalnız maliyeti görebilene çizilir. */
export function FiyatKarsilastirma({ satirlar, urunSayisi, secili, secilebilir, sec }: { satirlar: Satir[]; urunSayisi: number; secili: number | null; secilebilir: number[]; sec: (tedarikciId: number) => void }) {
  const [hepsi, setHepsi] = useState(false);
  if (!satirlar.length) return null;
  const firmalar = siparisKarsilastirmasi(satirlar).filter((x) => x.adet > 0 && secilebilir.includes(x.tedarikciId));
  if (!firmalar.length) return null;
  const gosterilen = hepsi ? firmalar : firmalar.filter((x, i) => i < KAC || x.tedarikciId === secili);
  const tek = satirlar.length === 1;
  return (
    <Kart baslik="Tedarikçi fiyatları" sag={<span className="text-xs text-zinc-500">Birim fiyat, KDV hariç. Dövizli fiyat bugünkü kurla TL&apos;ye çevrilip karşılaştırılır.</span>}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-200 text-left align-bottom text-xs text-zinc-500">
              <th className="py-2 pr-3 font-medium">Ürün</th>
              {gosterilen.map((x) => <th key={x.tedarikciId} className={`max-w-44 px-3 py-2 text-right font-medium ${x.tedarikciId === secili ? "bg-zinc-50 text-zinc-900" : ""}`}><span className="line-clamp-2" title={x.unvan}>{x.unvan}</span></th>)}
            </tr>
          </thead>
          <tbody>
            {satirlar.map((s) => (
              <tr key={s.anahtar} className="border-b border-zinc-100 align-top">
                <td className="max-w-72 py-2 pr-3"><span className="block truncate" title={s.urun.ad}>{s.urun.ad}</span><span className="text-xs text-zinc-500"><span className="font-mono">{s.urun.kod}</span> · {miktarYaz(s.miktar)} {s.birim}</span></td>
                {gosterilen.map((x) => {
                  const f = s.fiyatlar.find((y) => y.tedarikciId === x.tedarikciId);
                  return (
                    <td key={x.tedarikciId} className={`px-3 py-2 text-right tabular-nums ${x.tedarikciId === secili ? "bg-zinc-50" : ""}`}>
                      {!f || f.fiyat === null ? <span className="text-zinc-400">-</span> : (
                        <>
                          <span className="whitespace-nowrap">{f.enUcuz && <span className="mr-1.5"><Etiket renk="yesil">En ucuz</Etiket></span>}<span className={f.enUcuz ? "font-semibold" : ""}>{f.tl === null ? birimFiyatYaz(f.fiyat, f.birim) : birimFiyatYaz(f.tl, "TRY")}</span></span>
                          <span className="block text-xs text-zinc-500">{kaynakYaz(f)}</span>
                          {f.birim !== "TRY" && <span className={`block text-xs ${f.kurSorunu ? "text-amber-700" : "text-zinc-500"}`}>{kurAciklamasi(f)}</span>}
                        </>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="align-top">
              <td className="py-2 pr-3 text-xs text-zinc-500">{tek ? "Tutar" : "Hepsi bu firmadan alınırsa"}{urunSayisi > satirlar.length && <span className="block">{urunSayisi - satirlar.length} üründe kayıtlı tedarikçi yok</span>}</td>
              {gosterilen.map((x) => (
                <td key={x.tedarikciId} className={`px-3 py-2 text-right tabular-nums ${x.tedarikciId === secili ? "bg-zinc-50" : ""}`}>
                  <span className="block whitespace-nowrap font-medium">{x.enUcuz && !tek && <span className="mr-1.5"><Etiket renk="yesil">En ucuz</Etiket></span>}{tl(x.toplam)}</span>
                  {x.adet < satirlar.length && <span className="block text-xs text-amber-700">{satirlar.length} üründen {x.adet} fiyatı var</span>}
                  <span className="mt-1.5 block">{x.tedarikciId === secili ? <span className="text-xs text-zinc-500">Sipariş bu firmaya</span> : <Buton type="button" tur="ikincil" onClick={() => sec(x.tedarikciId)} aria-label={`${x.unvan} firmasını seç`}>Seç</Buton>}</span>
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      {gosterilen.length < firmalar.length && <button type="button" onClick={() => setHepsi(true)} className="mt-2 text-xs text-zinc-600 underline">Diğer {firmalar.length - gosterilen.length} firmayı da göster</button>}
    </Kart>
  );
}
