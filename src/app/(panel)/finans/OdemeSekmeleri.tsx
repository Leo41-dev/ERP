import Link from "next/link";
import { mevcutKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

/** Cariye ödeme penceresinde ödeme biçimleri arasında geçiş; pencere kapanmaz */
export async function OdemeSekmeleri({ secili, cariId, tutar }: { secili: "para" | "kendi" | "ciro"; cariId: number; tutar?: string }) {
  const k = await mevcutKullanici();
  if (!k) return null;
  const ek = `cari=${cariId}${tutar ? `&tutar=${tutar}` : ""}`;
  const l = [
    { a: "para", ad: "Nakit, havale, kart", href: `/finans/hareket?tur=CIKIS&${ek}` },
    { a: "kendi", ad: "Çek / senet ver", href: `/cek-senet/ver?${ek}` },
    ...(yetkiVar(k, "tahsilat.yonet") ? [{ a: "ciro", ad: "Müşteri çekini ciro et", href: `/cek-senet/ver?kaynak=ciro&${ek}` }] : []),
  ];
  return (
    <nav className="mb-4 flex flex-wrap gap-2" aria-label="Ödeme biçimi">
      {l.map((x) => <Link key={x.a} replace scroll={false} href={x.href} aria-current={x.a === secili ? "page" : undefined} className={`rounded-md border px-3 py-1.5 text-sm ${x.a === secili ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white hover:bg-zinc-50"}`}>{x.ad}</Link>)}
    </nav>
  );
}
