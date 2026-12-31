import { redirect } from "next/navigation";

/** Kayıt açılır pencereden yapıldıysa kullanıcıya gösterilecek kısa bilgi ve isteğe bağlı bağlantılar (yazdır, kaydı aç) */
export type Bitti = { mesaj: string; baglantilar?: { ad: string; href: string; yeniSekme?: boolean }[] };

/**
 * Form işleminin sonu. Form açılır pencerede gönderildiyse (gizli "pencere" alanı, components/Pencere.tsx ekler)
 * kullanıcı bulunduğu ekranda kalır: pencere kapanır, bilgi gösterilir. Tam sayfada gönderildiyse hedefe gidilir.
 */
export function tamamla(f: FormData, hedef: string, bitti: Bitti): { bitti: Bitti } {
  if (f.get("pencere") !== "1") redirect(hedef);
  return { bitti };
}
