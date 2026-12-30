import "server-only";
import { gunler, type Suzgecler } from "../liste";
import type { OturumKullanici } from "../oturum";
import type { Deger, Kolon } from "../rapor/tur";
import { gorevExcel } from "./gorev";
import { satisExcel } from "./satis";
import { servisExcel } from "./servis";
import { bakiyeExcel, cariExcel } from "./cari";
import { fisExcel } from "./cariFis";
import { alinanEvrakExcel, verilenEvrakExcel } from "./cekSenet";
import { alinanOdemeExcel, kalanSatisExcel } from "./tahsilat";
import { aracExcel } from "./arac";
import { hareketExcel } from "./hesapHareket";
import { masrafExcel } from "./masraf";
import { irsaliyeExcel, musteriSiparisExcel } from "./depo";
import { personelExcel } from "./personel";
import { sayimExcel, transferExcel } from "./sayim";
import { iadeExcel } from "./iade";
import { alisIadeExcel, girisExcel, kabulExcel, siparisExcel } from "./satinalma";
import { stokExcel, stokHareketExcel } from "./stok";
import { teklifExcel } from "./teklif";

/**
 * Excel'e aktarılan listeler. Anahtar, components/Liste.tsx ExcelBagi'nin "ad"ıdır (/liste-excel/<ad>).
 * Süzgeç ve sıra, ekranla aynı işlevden gelmeli; işlev ekranın istediği yetkiyi kendisi denetler, yetki yoksa null döner.
 * Yetki isteyen sütuna `yetki` yazılır, yetkisi olmayana aktarılmaz.
 */
export type ListeVerisi = { baslik: string; kolonlar: readonly Kolon[]; satirlar: Record<string, Deger>[] };
export type ListeKaynagi = (k: OturumKullanici, p: Suzgecler) => Promise<ListeVerisi | null>;

export const LISTELER: Record<string, ListeKaynagi> = {
  satislar: satisExcel,
  servis: servisExcel,
  gorevler: gorevExcel,
  cariler: cariExcel,
  "cari-fisleri": fisExcel,
  "hesap-hareketleri": hareketExcel,
  masraflar: masrafExcel,
  "cari-bakiyeler": bakiyeExcel,
  tahsilatlar: alinanOdemeExcel,
  "kalan-satislar": kalanSatisExcel,
  "alinan-evrak": alinanEvrakExcel,
  "verilen-evrak": verilenEvrakExcel,
  iadeler: iadeExcel,
  araclar: aracExcel,
  teklifler: teklifExcel,
  stok: stokExcel,
  "stok-hareketleri": stokHareketExcel,
  "stok-girisleri": girisExcel,
  "alis-iadeleri": alisIadeExcel,
  siparisler: siparisExcel,
  "mal-kabul": kabulExcel,
  irsaliyeler: irsaliyeExcel,
  "musteri-siparisleri": musteriSiparisExcel,
  sayimlar: sayimExcel,
  transferler: transferExcel,
  personel: personelExcel,
};

const gun = (g: string) => g.split("-").reverse().join(".");
/** Excel'in üstüne yazılan süzgeç: tarih aralığı ve aranan söz */
export function suzgecOzeti(p: Suzgecler): string {
  const { bas, bit } = gunler(p);
  const tarih = bas && bit ? `${gun(bas)} - ${gun(bit)}` : bas ? `${gun(bas)} ve sonrası` : bit ? `${gun(bit)} ve öncesi` : "Bütün tarihler";
  return [tarih, p.q?.trim() && `Aranan: ${p.q.trim()}`].filter(Boolean).join(" · ");
}
