import type { ReactNode } from "react";
import { denemeMi } from "@/lib/deneme";

/** Deneme programından çıkan belge gerçeğiyle karışmasın diye kâğıda da "DENEME" basılır */
export default function YazdirDuzeni({ children }: { children: ReactNode }) {
  return (
    <>
      {denemeMi() && <p className="pointer-events-none fixed inset-x-0 bottom-0 z-50 text-center text-xs font-bold text-red-600">DENEME</p>}
      {children}
    </>
  );
}
