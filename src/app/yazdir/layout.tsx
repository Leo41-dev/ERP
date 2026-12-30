import type { ReactNode } from "react";
import { denemeMi } from "@/lib/deneme";

/** Deneme programından çıkan belge gerçeğiyle karışmasın diye kâğıda da "DENEME" basılır. Yazı tipi Arial kalır: belge ve etiket ölçüleri ona göre ayarlandı. */
export default function YazdirDuzeni({ children }: { children: ReactNode }) {
  return (
    <div style={{ fontFamily: "Arial, Helvetica, sans-serif" }}>
      {denemeMi() && <p className="pointer-events-none fixed inset-x-0 bottom-0 z-50 text-center text-xs font-bold text-red-600">DENEME</p>}
      {children}
    </div>
  );
}
