import { tarihSaat } from "@/lib/bicim";

type Not = { id: number; metin: string; soru: boolean; yazan: string; zaman: Date; goren: string | null; gorulme: Date | null };

/** Ödemeyle ilgili notlar ve muhasebenin soruları, yazılış sırasıyla */
export function OdemeNotlari({ notlar }: { notlar: Not[] }) {
  if (!notlar.length) return null;
  return (
    <ul className="space-y-1 whitespace-normal text-xs">
      {notlar.map((n) => (
        <li key={n.id} className={n.soru ? "text-red-700" : "text-zinc-700"}>
          {n.soru && <b>Muhasebe sordu: </b>}<span className="whitespace-pre-line">{n.metin}</span>
          <span className="ml-1.5 text-zinc-500">{n.yazan}, {tarihSaat(n.zaman)}{!n.soru && n.gorulme && n.goren !== n.yazan && ` · ${n.goren} inceledi`}</span>
        </li>
      ))}
    </ul>
  );
}
