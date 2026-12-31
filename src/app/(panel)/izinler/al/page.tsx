import { notFound } from "next/navigation";
import { SayfaBaslik } from "@/components/ui";
import { doluMetinler, izinKisisi, izinleriBul } from "@/lib/akis";
import { izinYazisi, sonIzin } from "@/lib/akisHesap";
import { tarih } from "@/lib/bicim";
import { yetkiIste } from "@/lib/oturum";
import { IzinFormu } from "./IzinFormu";

export const metadata = { title: "Müşteri izinleri" };

/** KVKK aydınlatması, açık rıza, ticari ileti izni ve beyan: /izinler/al?surec=5 ya da ?cari=12, isteğe bağlı &metin=1 */
export default async function IzinAl({ searchParams }: { searchParams: Promise<{ surec?: string; cari?: string; metin?: string }> }) {
  const k = await yetkiIste("izin.al");
  const p = await searchParams;
  const kisi = await izinKisisi(k, { surecId: Number(p.surec) || null, cariId: Number(p.cari) || null });
  if (!kisi) notFound();
  const [metinler, izinler] = await Promise.all([doluMetinler(kisi.ad), izinleriBul(kisi.cariId ? { cariId: kisi.cariId } : { surecId: kisi.surecId })]);
  const istenen = Number(p.metin) || null;
  return (
    <>
      <SayfaBaslik baslik="KVKK ve müşteri izinleri" aciklama={`${kisi.ad} · Her metin ayrı okunur ve ayrı imzalanır. Cevabı müşteri kendisi seçer.`} />
      <IzinFormu
        surecId={kisi.surecId} cariId={kisi.cariId}
        kisi={{ ad: kisi.ad, telefon: kisi.telefon ?? "", eposta: kisi.eposta ?? "", kurumsal: kisi.kurumsal }}
        metinler={metinler.map((m) => {
          const son = sonIzin(izinler, m.id);
          return {
            id: m.id, ad: m.ad, tur: m.tur, icerik: m.icerik, beyan: m.beyan, imzaGerekli: m.imzaGerekli, hukukOnayi: m.hukukOnayi, ozet: m.ozet,
            onceki: son ? `${tarih(son.zaman)}: ${izinYazisi({ ...son, geri: !!son.geriZamani })}` : null,
            // istenen metin, yoksa henüz sunulmamış aydınlatma ve ileti izni açık gelir
            secili: istenen ? m.id === istenen : !son && (m.tur === "AYDINLATMA" || m.tur === "TICARI_ILETI"),
          };
        })}
      />
    </>
  );
}
