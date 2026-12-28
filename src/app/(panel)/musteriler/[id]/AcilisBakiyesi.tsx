"use client";
import { AcilirPencere, FormAlt, useFormEylemi } from "@/components/Pencere";
import { sifirlamadan } from "@/components/form";
import { Alan, Buton, Girdi, HataKutusu, Secim } from "@/components/ui";
import { acilisBakiyesiKaydet } from "../eylem";

type Kayit = { yon: "BORC" | "ALACAK"; tutar: string; tarih: string };

/** Eski defterden gelen borç / alacak; cari ekstrenin başlığındaki bağlantıdan açılır */
export function AcilisBakiyesi({ cariId, kayit, tedarikci, bugun }: { cariId: number; kayit: Kayit | null; tedarikci: boolean; bugun: string }) {
  return (
    <AcilirPencere tur="yazi" dugme={kayit ? "Açılış bakiyesini düzelt" : "Açılış bakiyesi gir"} dugmeSinif="text-sm text-zinc-600 hover:underline" baslik="Açılış bakiyesi" genislik="dar">
      <Form cariId={cariId} kayit={kayit ?? { yon: tedarikci ? "ALACAK" : "BORC", tutar: "", tarih: bugun }} bugun={bugun} />
    </AcilirPencere>
  );
}

function Form({ cariId, kayit, bugun }: { cariId: number; kayit: Kayit; bugun: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(acilisBakiyesiKaydet.bind(null, cariId));
  const h = d?.hatalar ?? {};
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.genel} />
      <Alan etiket="Kim borçlu" hata={h.yon}>
        <Secim name="yon" defaultValue={kayit.yon}>
          <option value="BORC">O bize borçlu</option>
          <option value="ALACAK">Biz ona borçluyuz</option>
        </Secim>
      </Alan>
      <Alan etiket="Tutar (₺)" hata={h.tutar}><Girdi name="tutar" inputMode="decimal" defaultValue={kayit.tutar} required /></Alan>
      <Alan etiket="Tarih" hata={h.tarih}><Girdi name="tarih" type="date" defaultValue={kayit.tarih} max={bugun} required /></Alan>
      <p className="text-xs text-zinc-500">Elinizde senedi ya da çeki varsa tutarını da buraya katın, sonra Tahsilat al → Senet / Çek ile vadesini girin.</p>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Kaydet"}</Buton></FormAlt>
    </form>
  );
}
