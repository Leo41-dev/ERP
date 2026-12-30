"use client";
import { useEffect, useState, type KeyboardEvent } from "react";

/**
 * Arama kutusunun altında açılan listede ok tuşlarıyla gezme: aşağı/yukarı satır değiştirir, Enter seçer, Esc kapatır.
 * anahtar değişince (yeni arama sonucu) imleç başa döner. Liste kapalıyken Enter'a karışmaz.
 */
export function useOkTuslari({ adet, anahtar, sec, kapat }: { adet: number; anahtar: unknown; sec: (i: number) => void; kapat?: () => void }) {
  const [imlec, setImlec] = useState(0);
  useEffect(() => { setImlec(0); }, [anahtar]);
  const tus = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      if (!adet) return;
      e.preventDefault();
      sec(Math.min(imlec, adet - 1));
    } else if (!adet) return;
    else if (e.key === "ArrowDown") { e.preventDefault(); setImlec((i) => Math.min(i + 1, adet - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setImlec((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Escape" && kapat) { e.preventDefault(); e.stopPropagation(); kapat(); }
  };
  return { imlec, tus };
}
