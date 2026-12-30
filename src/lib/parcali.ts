/**
 * Çok satırlı okumayı parçalara böler. Prisma ilişkileri sırayla okuduğundan on binlerce kayıt tek sorguda saniyeler sürer; parçalar
 * birkaç bağlantıda yan yana okunur. Sonuç, idlerin sırasındadır; arada silinen kayıt düşer.
 */
export async function parcaliOku<T extends { id: number }>(idler: readonly number[], oku: (idler: number[]) => Promise<T[]>, boy = 2000, yanYana = 4): Promise<T[]> {
  const parcalar: number[][] = [];
  for (let i = 0; i < idler.length; i += boy) parcalar.push(idler.slice(i, i + boy));
  const sonuc: T[][] = new Array(parcalar.length);
  let sira = 0;
  // bütün bağlantılar tek rapora gitmesin diye yan yana okunan parça sayısı sınırlıdır
  await Promise.all(Array.from({ length: Math.min(yanYana, parcalar.length) }, async () => {
    for (let i = sira++; i < parcalar.length; i = sira++) {
      const m = new Map((await oku(parcalar[i])).map((x) => [x.id, x]));
      sonuc[i] = parcalar[i].flatMap((id) => m.get(id) ?? []);
    }
  }));
  return sonuc.flat();
}
