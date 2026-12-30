import { Sekmeler } from "@/components/Liste";
import type { OturumKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

/** Tahsilat ekranlarının sekmeleri: alınanlar, ödemesi kalan satışlar, cari bakiyeler, müşteri çekleri */
export function TahsilatSekmeleri({ k, secili }: { k: OturumKullanici; secili: "alinan" | "kalan" | "cariler" }) {
  return (
    <Sekmeler l={[
      ...(yetkiVar(k, "tahsilat.al") ? [{ ad: "Alınan ödemeler", href: "/tahsilat", secili: secili === "alinan" }, { ad: "Ödemesi kalan satışlar", href: "/tahsilat?bolum=kalan", secili: secili === "kalan" }] : []),
      ...(yetkiVar(k, "cari.bakiye") ? [{ ad: "Cari bakiyeler", href: "/tahsilat/cariler", secili: secili === "cariler" }] : []),
    ]} />
  );
}
