"use client";
import { useTransition } from "react";
import { AcilirPencere, FormAlt, useFormEylemi } from "@/components/Pencere";
import { sifirlamadan } from "@/components/form";
import { Alan, Buton, Girdi, HataKutusu, Kart } from "@/components/ui";
import { telefonGoster } from "@/lib/bicim";
import { yetkiliKaydet, yetkiliSil } from "./yetkiliEylem";

type Kisi = { id: number; ad: string; gorev: string | null; telefon: string | null; eposta: string | null };

/** Firmada aranacak kişiler */
export function Yetkililer({ cariId, liste, duzenler }: { cariId: number; liste: Kisi[]; duzenler: boolean }) {
  return (
    <Kart baslik="Yetkili kişiler" sag={duzenler && <AcilirPencere tur="yazi" dugme="Kişi ekle" dugmeSinif="text-sm text-zinc-600 hover:underline" baslik="Yetkili kişi ekle" genislik="dar"><Form cariId={cariId} /></AcilirPencere>}>
      {liste.length ? (
        <ul className="max-h-72 divide-y divide-zinc-100 overflow-y-auto text-sm">
          {liste.map((y) => (
            <li key={y.id} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="font-medium">{y.ad}{y.gorev && <span className="font-normal text-zinc-500"> · {y.gorev}</span>}</p>
                <p className="break-words text-xs text-zinc-600">{[y.telefon && telefonGoster(y.telefon), y.eposta].filter(Boolean).join(" · ") || "telefonu yazılmamış"}</p>
              </div>
              {duzenler && <div className="flex shrink-0 gap-3">
                <AcilirPencere tur="yazi" dugme="Düzelt" dugmeSinif="text-xs text-zinc-600 hover:underline" baslik="Yetkili kişiyi düzelt" genislik="dar"><Form cariId={cariId} kisi={y} /></AcilirPencere>
                <Sil cariId={cariId} kisi={y} />
              </div>}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-zinc-500">Firmada kiminle konuşulacağını ekleyin: ad, görev, telefon.</p>}
    </Kart>
  );
}

function Sil({ cariId, kisi }: { cariId: number; kisi: Kisi }) {
  const [bekliyor, basla] = useTransition();
  return <button type="button" disabled={bekliyor} onClick={() => { if (confirm(`"${kisi.ad}" yetkili listesinden silinsin mi?`)) basla(() => yetkiliSil(cariId, kisi.id)); }} className="text-xs text-red-600 hover:underline disabled:opacity-50">Sil</button>;
}

function Form({ cariId, kisi }: { cariId: number; kisi?: Kisi }) {
  const [d, gonder, bekliyor] = useFormEylemi(yetkiliKaydet.bind(null, cariId, kisi?.id ?? null));
  const h = d?.hatalar ?? {};
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.genel} />
      <Alan etiket="Ad soyad" hata={h.ad}><Girdi name="ad" defaultValue={kisi?.ad} required autoFocus autoComplete="off" /></Alan>
      <Alan etiket="Görev"><Girdi name="gorev" defaultValue={kisi?.gorev ?? ""} placeholder="Satın alma, muhasebe, şoför" autoComplete="off" /></Alan>
      <Alan etiket="Telefon" hata={h.telefon}><Girdi name="telefon" inputMode="tel" defaultValue={kisi?.telefon ?? ""} autoComplete="off" /></Alan>
      <Alan etiket="E-posta" hata={h.eposta}><Girdi name="eposta" inputMode="email" defaultValue={kisi?.eposta ?? ""} autoComplete="off" /></Alan>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Kaydet"}</Buton></FormAlt>
    </form>
  );
}
