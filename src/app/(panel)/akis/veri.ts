import "server-only";
import { db } from "@/lib/db";

/** İlgilendiği araç alanındaki öneriler */
export async function modelAdlari() {
  const l = await db.aracModeli.findMany({ include: { marka: true }, orderBy: [{ marka: { ad: "asc" } }, { model: "asc" }] });
  return l.map((m) => [m.marka.ad, m.model, m.altModel].filter(Boolean).join(" "));
}
