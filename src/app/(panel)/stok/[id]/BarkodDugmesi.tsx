"use client";
import { useState, useTransition } from "react";
import { kartaBarkodVer } from "../eylem";

export function BarkodDugmesi({ id }: { id: number }) {
  const [bekliyor, basla] = useTransition();
  const [hata, setHata] = useState(false);
  const ver = () => basla(async () => {
    try { await kartaBarkodVer(id); } catch { setHata(true); }
  });
  return (
    <>
      <button type="button" onClick={ver} disabled={bekliyor} className="font-medium text-blue-700 hover:underline disabled:opacity-50">{bekliyor ? "Oluşturuluyor..." : "Barkod oluştur"}</button>
      {hata && <span className="block text-xs text-red-600">Oluşturulamadı, yeniden deneyin.</span>}
    </>
  );
}
