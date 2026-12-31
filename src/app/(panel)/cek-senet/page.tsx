import { BaglantiButon, SayfaBaslik } from "@/components/ui";
import { Sekmeler } from "@/components/Liste";
import type { Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { Alinanlar } from "./Alinanlar";
import { Verilenler } from "./Verilenler";

export const metadata = { title: "Çek ve senet" };

/** Müşteriden alınan ve tedarikçiye verilen çek / senetler, her biri kendi sekmesinde */
export default async function CekSenet({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("tahsilat.al", "finans.gor");
  const p = await searchParams;
  const alinan = yetkiVar(k, "tahsilat.al"), verilen = yetkiVar(k, "finans.gor");
  const taraf = verilen && (p.taraf === "verilen" || !alinan) ? "verilen" : "alinan";
  const yonet = yetkiVar(k, "tahsilat.yonet"), islem = yetkiVar(k, "finans.islem");
  return (
    <>
      <SayfaBaslik baslik="Çek ve senet" aciklama={taraf === "alinan" ? "Müşterilerden aldıklarınız: elinizdekiler, bankaya verdikleriniz, tahsil edilenler, karşılıksız çıkanlar" : "Tedarikçilere verdikleriniz: ödenecekler, ödenenler, ciro ettikleriniz"} sag={
        <div className="flex flex-wrap gap-2">
          {taraf === "alinan" ? (
            <>
              {yonet && islem && <BaglantiButon href="/cek-senet/ver?kaynak=ciro" tur="ikincil">Tedarikçiye ciro et</BaglantiButon>}
              {yonet && <BaglantiButon href="/cek-senet/bankaya" tur="ikincil">Bankaya ver</BaglantiButon>}
              <BaglantiButon href="/tahsilat/yeni">Çek / senet al</BaglantiButon>
            </>
          ) : islem && <BaglantiButon href="/cek-senet/ver">Çek / senet ver</BaglantiButon>}
        </div>
      } />
      {alinan && verilen && <Sekmeler l={[{ ad: "Alınan", href: "/cek-senet", secili: taraf === "alinan" }, { ad: "Verilen", href: "/cek-senet?taraf=verilen", secili: taraf === "verilen" }]} />}
      {taraf === "alinan" ? <Alinanlar k={k} p={p} /> : <Verilenler k={k} p={p} />}
    </>
  );
}
