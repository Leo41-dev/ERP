import Link from "next/link";
import { Hucre, Kart, Tablo } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { miktar, tarih, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bekleyenIstenmeyenler, bugunkuFiyat, type AracKimligi } from "@/lib/istenmeyen";
import { para } from "@/lib/normalize";
import { IslemButonu } from "../../musteri-siparis/[id]/Islemler";
import { servisIstenmeyenKapat } from "../eylem";
import { IstenmeyenEkle } from "./Formlar";

type Servis = AracKimligi & { id: number };

/** Araç önceki gelişlerinde önerilip yapılmayan işler; kayıt açıkken en üstte hatırlatılır */
export async function OncekiIstenmeyenler({ servis: s, ucret }: { servis: Servis; ucret: boolean }) {
  const l = await bekleyenIstenmeyenler(s, s.id);
  if (!l.length) return null;
  return (
    <Kart baslik="Önceki gelişte önerildi, müşteri istemedi" className="mb-4 !border-amber-300">
      <p className="mb-2 text-sm text-zinc-600">Müşteriye yeniden sorun.{ucret && " Fiyatlar bugünkü fiyattır."}</p>
      <ul className="divide-y divide-zinc-100 text-sm">
        {l.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1.5">
            <span><b className="font-medium">{x.aciklama}</b>{Number(x.miktar) !== 1 && ` · ${miktar(x.miktar)}`}{ucret && bugunkuFiyat(x) > 0 && ` · ${tl(para(Number(x.miktar) * bugunkuFiyat(x)))}`}<span className="ml-2 text-xs text-zinc-500">{tarih(x.zaman)} · <Link href={`/servis/${x.servis.id}`} className="hover:underline">servis {belgeNoGoster(x.servis.belgeNo, x.servis.servisNo)}</Link>{x.neden && ` · ${x.neden}`}</span></span>
            <span className="flex items-center gap-4"><IstenmeyenEkle id={s.id} istenmeyenId={x.id} /><IslemButonu eylem={servisIstenmeyenKapat.bind(null, s.id, x.id)} yazi="Artık gerekmiyor" /></span>
          </li>
        ))}
      </ul>
    </Kart>
  );
}

/** Bu kayıtta önerilip istenmeyen işler. Sonraki bir gelişte yapıldıysa ya da kapandıysa yanında yazar. */
export async function IstenmeyenIsler({ servis: s, acik, ucret }: { servis: Servis; acik: boolean; ucret: boolean }) {
  const l = await db.servisIstenmeyen.findMany({
    where: { servisId: s.id, OR: [{ eklenenKalemId: null }, { eklenenKalem: { servisId: { not: s.id } } }] }, orderBy: { id: "asc" },
    include: { eklenenKalem: { select: { servis: { select: { id: true, belgeNo: true, servisNo: true } } } } },
  });
  if (!l.length) return null;
  return (
    <Kart baslik="Müşterinin istemediği işler" className="mt-4">
      <Tablo basliklar={["Açıklama", "Miktar", ...(ucret ? ["Önerilen tutar"] : []), "Neden", "Yazan", ""]} sagaYasli={["Miktar", "Önerilen tutar"]}>
        {l.map((x) => (
          <tr key={x.id}>
            <Hucre className="max-w-96 truncate" baslik={x.aciklama}>{x.aciklama}</Hucre>
            <Hucre className="text-right tabular-nums">{miktar(x.miktar)}</Hucre>
            {ucret && <Hucre className="text-right tabular-nums">{Number(x.birimFiyat) ? tl(para(Number(x.miktar) * Number(x.birimFiyat))) : "-"}</Hucre>}
            <Hucre className="max-w-72 truncate text-zinc-600" baslik={x.neden ?? undefined}>{x.neden ?? "-"}</Hucre>
            <Hucre className="text-zinc-600">{x.kaydeden}</Hucre>
            <Hucre className="text-right">
              {x.eklenenKalem ? <Link href={`/servis/${x.eklenenKalem.servis.id}`} className="text-xs text-green-700 hover:underline">{belgeNoGoster(x.eklenenKalem.servis.belgeNo, x.eklenenKalem.servis.servisNo)} kaydında yapıldı</Link>
                : x.kapanma ? <span className="text-xs text-zinc-500">Kapandı</span>
                : <span className="flex items-center justify-end gap-4">{acik && <IstenmeyenEkle id={s.id} istenmeyenId={x.id} />}<IslemButonu eylem={servisIstenmeyenKapat.bind(null, s.id, x.id)} yazi="Artık gerekmiyor" /></span>}
            </Hucre>
          </tr>
        ))}
      </Tablo>
    </Kart>
  );
}
