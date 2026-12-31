import Link from "next/link";
import { izinGeriCek } from "@/app/(panel)/izinler/eylem";
import type { IzinSatiri } from "@/lib/akis";
import { KANAL_AD, istegeBagli, izinYazisi, type Kanal } from "@/lib/akisHesap";
import { tarih, tarihSaat } from "@/lib/bicim";
import { NedenPenceresi } from "./NedenPenceresi";
import { Etiket } from "./ui";

export const kanalYazisi = (l: string[]) => l.map((x) => KANAL_AD[x as Kanal] ?? x).join(", ");
export const izinRengi = (i: { onay: boolean; geriZamani: Date | null }) => (i.geriZamani ? "gri" : i.onay ? "yesil" : "sari") as "gri" | "yesil" | "sari";

/** Kişinin izin kayıtları: durum, imzalı metin ve geri çekme. Kayıt silinmez. */
export function IzinListesi({ izinler, geriCekilir }: { izinler: IzinSatiri[]; geriCekilir: boolean }) {
  if (!izinler.length) return <p className="text-sm text-zinc-500">Henüz izin ya da bilgilendirme kaydı yok.</p>;
  return (
    <ul className="-my-1 divide-y divide-zinc-100 text-sm">
      {izinler.map((i) => (
        <li key={i.id} className="py-2">
          <div className="flex items-start justify-between gap-2">
            <span className={i.geriZamani ? "text-zinc-500" : "font-medium"}>{i.baslik}</span>
            <Etiket renk={izinRengi(i)}>{izinYazisi({ ...i, geri: !!i.geriZamani })}</Etiket>
          </div>
          <p className="text-xs text-zinc-500">
            {tarihSaat(i.zaman)} · {i.adSoyad} · {i.yontem === "EKRAN" ? "ekranda" : "kâğıtta"} · {i.alan}
            {i.kanallar.length > 0 && ` · ${kanalYazisi(i.kanallar)}`}
            {i.geriZamani && ` · ${tarih(i.geriZamani)} ${i.geriNedeni ?? ""}`}
          </p>
          <p className="mt-0.5 flex gap-3 text-xs">
            <Link href={`/yazdir/izin/${i.id}`} target="_blank" className="text-zinc-600 hover:underline">Belge</Link>
            {geriCekilir && i.onay && !i.geriZamani && istegeBagli(i.tur) && (
              <NedenPenceresi dugme="Geri çek" baslik="İzni geri çek" aciklama={`${i.baslik}: müşterinin isteğini işleyin. Kayıt silinmez; geri çekildiği tarih yazılır.`} eylem={izinGeriCek.bind(null, i.id)} bitti="İzin geri çekildi." />
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}
