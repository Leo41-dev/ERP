import { notFound } from "next/navigation";
import { CariOzet } from "@/components/CariOzet";
import { HataKutusu, SayfaBaslik } from "@/components/ui";
import { iadeEdilebilir } from "@/lib/alisIade";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { depoSecimi, depoluUrunler } from "@/lib/depo";
import { yetkiIste } from "@/lib/oturum";
import { alisIadeKaydet } from "../../../alis-iade/eylem";
import { AlisIadeFormu } from "./AlisIadeFormu";

export const metadata = { title: "Tedarikçiye iade" };

export default async function AlisIadeSayfasi({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ eksik?: string }> }) {
  const k = await yetkiIste("alis.iade");
  const id = Number((await params).id);
  const eksik = (await searchParams).eksik === "1";
  const v = Number.isInteger(id) ? await iadeEdilebilir(db, id) : null;
  if (!v) notFound();
  const g = v.giris;
  // fatura hangi depoya girdiyse iade de oradan önerilir
  const giren = k.cokluDepo ? await db.stokHareketi.findFirst({ where: { stokGirisId: g.id, tur: "ALIS" }, select: { depoId: true } }) : null;
  const depolar = await depoSecimi({ depoId: giren?.depoId ?? k.depoId });
  const depoda = new Map((await depoluUrunler(g.kalemler.map((x) => x.urun))).map((u) => [u.id, u.depolar]));
  return (
    <>
      <SayfaBaslik baslik="Tedarikçiye iade" aciklama={`${g.tedarikci?.unvan ?? "Tedarikçi yok"} · fatura ${g.faturaNo ?? `(giriş ${g.girisNo})`}`} />
      {g.iptalZamani ? <HataKutusu mesaj="Bu alış faturası iptal edilmiş, iade yapılamaz." /> : (
        <div className={g.tedarikci ? "grid items-start gap-4 xl:grid-cols-[20rem_1fr]" : ""}>
          {g.tedarikci && <CariOzet cariId={g.tedarikci.id} />}
          <AlisIadeFormu
            eylem={alisIadeKaydet.bind(null, g.id)}
            bugun={bugunTr()}
            depolar={depolar}
            satirlar={g.kalemler.map((x, i) => ({
              id: x.id, kod: x.urun.kod, ad: x.urun.ad, birim: x.urun.birim, hizmet: x.urun.tur === "HIZMET", stok: Number(x.urun.miktar), depolar: depoda.get(x.urunId), faturada: Number(x.miktar), fiyat: Number(x.birimFiyat), kdv: Number(x.kdvOrani),
              stoktanSinir: v.sinir[i].stoktan, alinmayanSinir: v.sinir[i].alinmayan, alinmayan: eksik && x.urun.tur !== "HIZMET" ? v.sinir[i].alinmayan : 0,
            }))}
          />
        </div>
      )}
    </>
  );
}
