"use client";
import { useRef, useState, type PointerEvent } from "react";

const G = 600, Y = 180;

/** Parmak, kalem ya da fareyle imza. İmza gizli alanla PNG olarak gönderilir. */
export function ImzaAlani({ ad, etiket }: { ad: string; etiket: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const son = useRef<{ x: number; y: number } | null>(null);
  const uzunluk = useRef(0);
  const [veri, setVeri] = useState("");
  const nokta = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * G) / r.width, y: ((e.clientY - r.top) * Y) / r.height };
  };
  const ciz = (e: PointerEvent<HTMLCanvasElement>) => {
    const c = ref.current?.getContext("2d");
    if (!son.current || !c) return;
    const p = nokta(e);
    c.lineWidth = 2.5; c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = "#18181b";
    c.beginPath(); c.moveTo(son.current.x, son.current.y); c.lineTo(p.x, p.y); c.stroke();
    uzunluk.current += Math.hypot(p.x - son.current.x, p.y - son.current.y);
    son.current = p;
  };
  const bitir = () => {
    if (!son.current) return;
    son.current = null;
    // yanlışlıkla dokunma imza sayılmaz
    if (uzunluk.current > 60) setVeri(ref.current!.toDataURL("image/png"));
  };
  const temizle = () => {
    ref.current?.getContext("2d")?.clearRect(0, 0, G, Y);
    uzunluk.current = 0;
    setVeri("");
  };
  return (
    <div className="max-w-xl">
      <div className="relative">
        <canvas
          ref={ref} width={G} height={Y} role="img" aria-label={etiket}
          className="w-full cursor-crosshair touch-none rounded-md border border-zinc-300 bg-white"
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); son.current = nokta(e); }}
          onPointerMove={ciz} onPointerUp={bitir} onPointerCancel={bitir}
        />
        {!veri && <span className="pointer-events-none absolute inset-x-6 bottom-6 border-t border-dashed border-zinc-300 pt-1 text-center text-xs text-zinc-400">{etiket}</span>}
      </div>
      <button type="button" onClick={temizle} className="mt-1 text-xs text-zinc-500 hover:underline">İmzayı temizle</button>
      <input type="hidden" name={ad} value={veri} />
    </div>
  );
}
