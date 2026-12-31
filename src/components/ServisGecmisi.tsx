import Link from "next/link";
import { Etiket, Hucre, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar } from "@/components/Liste";
import { tarih, tl } from "@/lib/bicim";
import type { Suzgecler } from "@/lib/liste";
import { mevcutKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { servisGecmisiBul } from "@/lib/servis";
import { SERVIS_DURUM_AD, SERVIS_DURUM_RENK } from "@/lib/servisHesap";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

/** Araç ya da müşteri kartında servis geçmişi; kayıt yoksa hiçbir şey göstermez */
export async function ServisGecmisi({ yol, p, ...kim }: { aracId?: number; seriNo?: string | null; cariId?: number; yol: string; p: Suzgecler }) {
  const k = await mevcutKullanici();
  if (!k || !yetkiVar(k, "servis.islem")) return null;
  const ucret = yetkiVar(k, "servis.ucret");
  const { d, liste } = await servisGecmisiBul(kim, p.servis);
  if (!liste.length) return null;
  return (
    <>
      <h2 id="servis" className="mb-2 mt-6 scroll-mt-24 text-sm font-semibold">Servis geçmişi</h2>
      <ListeOzeti d={d} birim="servis kaydı" />
      <Tablo basliklar={["Servis no", "Kabul", "Araç / cihaz", "Arıza", ...(ucret ? ["Ücret"] : []), "Durum"]}>
        {liste.map((s) => (
          <tr key={s.id}>
            <Hucre><Link href={`/servis/${s.id}`} className="font-medium hover:underline">{belgeNoGoster(s.belgeNo, s.servisNo)}</Link></Hucre>
            <Hucre>{tarih(s.kabulTarihi)}</Hucre>
            <Hucre className="max-w-56 truncate dar:max-w-36 genis:max-w-80" baslik={[s.cihaz, s.marka, s.model].filter(Boolean).join(" ")}>{[s.cihaz, s.marka, s.model].filter(Boolean).join(" ")}</Hucre>
            <Hucre className="max-w-56 truncate dar:max-w-32 genis:max-w-96" baslik={s.sikayet}>{s.sikayet}</Hucre>
            {ucret && <Hucre>{s.satis ? tl(s.satis.genelToplam) : s.garanti ? "Garanti" : "-"}</Hucre>}
            <Hucre><Etiket renk={SERVIS_DURUM_RENK[s.durum]}>{SERVIS_DURUM_AD[s.durum]}</Etiket></Hucre>
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol={yol} p={p} d={d} ad="servis" capa="servis" />
    </>
  );
}
