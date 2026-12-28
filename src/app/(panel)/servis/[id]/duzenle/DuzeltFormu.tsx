"use client";
import { CariSecici, type CariBulunan } from "@/components/CariSecici";
import { sifirlamadan } from "@/components/form";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Kart, MetinAlani, Secim } from "@/components/ui";
import { servisKabulDuzelt } from "../../eylem";

type Veri = { cihaz: string; marka: string; model: string; seriNo: string; plaka: string; sayac: string; sayacBirim: string; sikayet: string; teslimAlinanlar: string; gorselDurum: string; cari: CariBulunan; firmaId: string };

export function DuzeltFormu({ id, teslimli, cihazlar, firmalar, ozet, v }: { id: number; teslimli: boolean; cihazlar: string[]; firmalar: { id: number; unvan: string }[]; ozet: string; v: Veri }) {
  const [d, gonder, bekliyor] = useFormEylemi(servisKabulDuzelt.bind(null, id));
  const h = d?.hatalar ?? {};
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.genel} />
      <input type="hidden" name="ozet" value={ozet} />
      {teslimli && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Kayıt teslim edilmiş. Yalnız araç / cihaz bilgisi düzeltilebilir ve neden yazılması gerekir; müşteri, arıza ve ücret değişmez.</p>}
      <Kart baslik="Araç / cihaz">
        <div className="grid gap-3 md:grid-cols-3">
          <Alan etiket="Cihaz türü" hata={h.cihaz}><Secim name="cihaz" defaultValue={v.cihaz}>{cihazlar.map((c) => <option key={c}>{c}</option>)}</Secim></Alan>
          <Alan etiket="Marka"><Girdi name="marka" defaultValue={v.marka} /></Alan>
          <Alan etiket="Model"><Girdi name="model" defaultValue={v.model} /></Alan>
          <Alan etiket="Şase / seri no"><Girdi name="seriNo" defaultValue={v.seriNo} className="font-mono" /></Alan>
          <Alan etiket="Plaka"><Girdi name="plaka" defaultValue={v.plaka} /></Alan>
          <div className="grid grid-cols-[1fr_6rem] gap-2">
            <Alan etiket="Kilometre / çalışma saati" hata={h.sayac}><Girdi name="sayac" inputMode="numeric" defaultValue={v.sayac} /></Alan>
            <Alan etiket="Birim"><Secim name="sayacBirim" defaultValue={v.sayacBirim}><option value="km">km</option><option value="saat">saat</option></Secim></Alan>
          </div>
          <p className="text-xs text-zinc-500 md:col-span-3">Şase bizim sattığımız bir araca aitse kayıt o araca bağlanır, değilse bağı kalkar.</p>
        </div>
      </Kart>
      {!teslimli && (
        <div className="grid items-start gap-4 md:grid-cols-[20rem_1fr]">
          <Kart baslik="Müşteri">
            <div className="space-y-3">
              <CariSecici etiket="Kayıtlı müşteri" ilk={v.cari} hata={h.cariId} />
              <p className="text-xs text-zinc-500">Yanlış müşteri seçildiyse adı silip doğrusunu arayın. Telefon ve adres müşteri kartından düzeltilir.</p>
              {firmalar.length > 1 && <Alan etiket="Firma"><Secim name="firmaId" defaultValue={v.firmaId}>{!v.firmaId && <option value="">Seçilmedi</option>}{firmalar.map((f) => <option key={f.id} value={f.id}>{f.unvan}</option>)}</Secim></Alan>}
            </div>
          </Kart>
          <Kart baslik="Arıza ve kabul">
            <div className="grid gap-3 md:grid-cols-2">
              <Alan etiket="Müşterinin bildirdiği arıza / istek" hata={h.sikayet} className="md:col-span-2"><MetinAlani name="sikayet" rows={3} defaultValue={v.sikayet} /></Alan>
              <Alan etiket="Teslim alınanlar (anahtar, aksesuar, belge)"><MetinAlani name="teslimAlinanlar" rows={2} defaultValue={v.teslimAlinanlar} /></Alan>
              <Alan etiket="Kabuldeki görünür durum (çizik, hasar)"><MetinAlani name="gorselDurum" rows={2} defaultValue={v.gorselDurum} /></Alan>
            </div>
          </Kart>
        </div>
      )}
      <Alan etiket={teslimli ? "Düzeltme nedeni" : "Düzeltme nedeni (isteğe bağlı)"} hata={h.neden}><Girdi name="neden" placeholder="Ör. Plaka yanlış yazılmış" /></Alan>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Düzeltmeyi kaydet"}</Buton></FormAlt>
    </form>
  );
}
