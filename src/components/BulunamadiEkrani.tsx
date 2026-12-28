import { BaglantiButon } from "./ui";

/** Olmayan adres ya da silinmiş, görme yetkisi olmayan kayıt (not-found.tsx dosyaları) */
export function BulunamadiEkrani() {
  return (
    <div className="mx-auto max-w-lg rounded-lg border border-zinc-200 bg-white p-6">
      <h1 className="text-lg font-semibold">Sayfa ya da kayıt bulunamadı</h1>
      <p className="mb-5 mt-2 text-sm text-zinc-600">Adres yanlış olabilir, kayıt silinmiş olabilir ya da görme yetkiniz olmayabilir.</p>
      <BaglantiButon href="/">Ana ekrana dön</BaglantiButon>
    </div>
  );
}
