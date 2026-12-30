import { markaRengi } from "@/lib/gorunum";
import { temaDegiskenleri } from "@/lib/tema";

/** Firmanın seçtiği rengi sayfaya yazar; panel düzeninde ve giriş ekranında kullanılır. Yazdırılan belgeler siyah beyaz kalır. */
export async function Tema() {
  const d = Object.entries(temaDegiskenleri(await markaRengi())).map(([a, v]) => `${a}:${v}`).join(";");
  return <style dangerouslySetInnerHTML={{ __html: `:root{${d}}` }} />;
}
