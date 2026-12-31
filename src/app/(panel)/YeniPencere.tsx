"use client";

/** Bulunulan ekranı ikinci bir program penceresinde açar: iki ekran yan yana ya da iki monitörde kullanılır. Masaüstünde Ctrl + N. */
export function YeniPencere({ className }: { className?: string }) {
  return <button type="button" title="İkinci program penceresi açar; iki ekranı yan yana kullanabilirsiniz" onClick={() => window.open("/", "_blank")} className={className}>Yeni pencere</button>;
}
