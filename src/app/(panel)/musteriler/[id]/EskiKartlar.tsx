"use client";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { Kart } from "@/components/ui";
import { tarih, telefonGoster } from "@/lib/bicim";
import { birlestirmeGeri } from "./birlestir/eylem";

type Eski = { id: number; unvan: string; telefon: string | null; tckn: string | null; vkn: string | null; geriAlinir: boolean; islem: { id: number; zaman: Date; yapan: string } };

/** Bu karta birleştirilip kapatılan kartlar */
export function EskiKartlar({ liste, yetkili }: { liste: Eski[]; yetkili: boolean }) {
  return (
    <Kart baslik="Birleştirilen eski kartlar">
      <ul className="divide-y divide-zinc-100 text-sm">
        {liste.map((c) => (
          <li key={c.id} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
            <div className="min-w-0"><p className="font-medium">{c.unvan}</p><p className="text-xs text-zinc-500">{[`no ${c.id}`, c.telefon && telefonGoster(c.telefon), c.vkn ?? c.tckn].filter(Boolean).join(" · ")}</p><p className="text-xs text-zinc-500">{tarih(c.islem.zaman)} · {c.islem.yapan}</p></div>
            {yetkili && c.geriAlinir && <NedenPenceresi dugme="Geri al" baslik="Birleştirmeyi geri al" aciklama={`${c.unvan} (no ${c.id}) yeniden ayrı kart olur, taşınan kayıtları ona döner. Birleştirmeden sonra eklenen randevu, teklif gibi kayıtlar bu kartta kalır.`} eylem={(n) => birlestirmeGeri(c.islem.id, n)} bitti="Birleştirme geri alındı, kartlar yeniden ayrı." />}
          </li>
        ))}
      </ul>
    </Kart>
  );
}
