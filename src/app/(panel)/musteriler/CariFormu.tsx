"use client";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { BenzerMusteriler } from "@/components/BenzerMusteriler";
import { sifirlamadan } from "@/components/form";
import type { Cari } from "@prisma/client";
import { useState } from "react";
import { Alan, Buton, Girdi, HataKutusu, Kart, MetinAlani, Secim } from "@/components/ui";
import type { CariDurum } from "./eylem";

type Eylem = (d: CariDurum, f: FormData) => Promise<CariDurum>;

export function CariFormu({ eylem, cari, iz }: { eylem: Eylem; iz?: string; cari?: Omit<Cari, "riskLimiti"> }) {
  const [durum, gonder, bekliyor] = useFormEylemi(eylem);
  const [rol, setRol] = useState<string>(cari?.rol ?? "MUSTERI");
  const h = durum?.hatalar ?? {};
  const tarih = cari?.dogumTarihi ? cari.dogumTarihi.toISOString().slice(0, 10) : "";
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      {iz && <input type="hidden" name="iz" value={iz} />}
      <HataKutusu mesaj={durum?.genel} />
      <div className="esit grid gap-4 xl:grid-cols-2">
      <Kart baslik="Kimlik">
        <div className="grid gap-4 md:grid-cols-3">
          <Alan etiket="Ad soyad / ünvan" hata={h.unvan} className="md:col-span-2">
            <Girdi name="unvan" defaultValue={cari?.unvan} required />
          </Alan>
          <Alan etiket="Rol">
            <Secim name="rol" value={rol} onChange={(e) => setRol(e.target.value)}>
              <option value="MUSTERI">Müşteri</option>
              <option value="TEDARIKCI">Tedarikçi</option>
              <option value="MUSTERI_TEDARIKCI">Müşteri + tedarikçi</option>
            </Secim>
          </Alan>
          <Alan etiket="TCKN / VKN" hata={h.kimlikNo}>
            <Girdi name="kimlikNo" inputMode="numeric" defaultValue={cari?.tckn ?? cari?.vkn ?? ""} />
          </Alan>
          <Alan etiket="Vergi dairesi (kurumsal)">
            <Girdi name="vergiDairesi" defaultValue={cari?.vergiDairesi ?? ""} />
          </Alan>
          <Alan etiket="TCKK seri no">
            <Girdi name="tckkSeriNo" defaultValue={cari?.tckkSeriNo ?? ""} />
          </Alan>
          <Alan etiket="Doğum tarihi" hata={h.dogumTarihi}>
            <Girdi name="dogumTarihi" type="date" defaultValue={tarih} />
          </Alan>
          {rol !== "MUSTERI" && (
            <Alan etiket="Faturasını kaç günde ödüyoruz" hata={h.vadeGun}>
              <Girdi name="vadeGun" inputMode="numeric" placeholder="Ör. 30" defaultValue={cari?.vadeGun ?? ""} title="Bu tedarikçinin yeni alış faturasında ödeme vadesi bu süreyle dolu gelir" />
            </Alan>
          )}
        </div>
      </Kart>
      <Kart baslik="İletişim">
        <div className="grid gap-4 md:grid-cols-3">
          <Alan etiket="Cep telefonu" hata={h.telefon}>
            <Girdi name="telefon" inputMode="tel" placeholder="5xx xxx xx xx" defaultValue={cari?.telefon ?? ""} />
          </Alan>
          <Alan etiket="İkinci telefon" hata={h.telefon2}>
            <Girdi name="telefon2" inputMode="tel" defaultValue={cari?.telefon2 ?? ""} />
          </Alan>
          <Alan etiket="E-posta" hata={h.eposta}>
            <Girdi name="eposta" type="email" defaultValue={cari?.eposta ?? ""} />
          </Alan>
          <Alan etiket="İl" hata={h.il}>
            <Girdi name="il" defaultValue={cari?.il ?? ""} />
          </Alan>
          <Alan etiket="İlçe" hata={h.ilce}>
            <Girdi name="ilce" defaultValue={cari?.ilce ?? ""} />
          </Alan>
          <Alan etiket="Açık adres" hata={h.acikAdres} className="md:col-span-3">
            <Girdi name="acikAdres" defaultValue={cari?.acikAdres ?? ""} />
          </Alan>
        </div>
        <div className="mt-4 flex flex-wrap gap-6 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" name="eTebligat" defaultChecked={cari?.eTebligat} /> E-tebligat adresi var</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="kvkkOnay" defaultChecked={cari?.kvkkOnay} /> KVKK aydınlatma onayı alındı</label>
        </div>
      </Kart>
      </div>
      <Kart baslik="Not ve uyarı">
        <div className="grid gap-4 md:grid-cols-2">
          <Alan etiket="Uyarı (müşteri seçilince satışta ve serviste kırmızı görünür)"><MetinAlani name="uyari" rows={2} maxLength={200} defaultValue={cari?.uyari ?? ""} placeholder="Ör. Eski borcu kapanmadan mal verilmeyecek" /></Alan>
          <Alan etiket="Not (yalnız müşteri kartında durur)"><MetinAlani name="not" rows={2} defaultValue={cari?.not ?? ""} /></Alan>
        </div>
      </Kart>
      {durum?.benzer && <BenzerMusteriler b={durum.benzer} />}
      <FormAlt><Buton type="submit" disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : durum?.benzer ? "Farklı kişi, yeni kart aç" : "Kaydet"}</Buton></FormAlt>
    </form>
  );
}
