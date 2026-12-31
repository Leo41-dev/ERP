"use client";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { UrunSecici } from "@/components/UrunSecici";
import { BaglantiButon, Buton, HataKutusu } from "@/components/ui";
import { kartBirlestir } from "./eylem";

export function IkinciKart({ yol, id }: { yol: string; id: number }) {
  const router = useRouter();
  const [yazi, setYazi] = useState("");
  const [hata, setHata] = useState<string | null>(null);
  return (
    <>
      <UrunSecici autoFocus mod="hepsi" deger={yazi} secili={false} placeholder="İkinci kartın kodu, barkodu ya da adı" onYazi={(s) => { setYazi(s); setHata(null); }} onSec={(u) => (u.id === id ? setHata("Bu, birleştirmeye başladığınız kartın kendisi. Öteki kartı seçin.") : router.push(`${yol}?diger=${u.id}`))} />
      {hata && <p className="mt-2 text-sm text-red-700">{hata}</p>}
    </>
  );
}

export function OnayFormu({ id, kapananId, kalanId, iz, kapanan, kalan }: { id: number; kapananId: number; kalanId: number; iz: string; kapanan: string; kalan: string }) {
  const [durum, gonder, bekliyor] = useActionState(kartBirlestir, undefined);
  return (
    <form action={gonder} className="space-y-3">
      <input type="hidden" name="kapananId" value={kapananId} />
      <input type="hidden" name="kalanId" value={kalanId} />
      <input type="hidden" name="iz" value={iz} />
      <HataKutusu mesaj={durum?.genel} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="onay" value="1" required /> İki kart aynı parça. Birleştirmenin geri alınamayacağını biliyorum.</label>
      <div className="flex gap-3"><Buton disabled={bekliyor}>{bekliyor ? "Birleştiriliyor..." : `${kapanan} kartını ${kalan} ile birleştir`}</Buton><BaglantiButon tur="ikincil" href={`/stok/${id}`}>Vazgeç</BaglantiButon></div>
    </form>
  );
}
