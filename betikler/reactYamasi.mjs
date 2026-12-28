// Next.js 15'in içinde gelen React'te bir hata var: sayfa parça parça gelirken bir
// HTML öğesinin çocuğu henüz gelmemişse React o öğeyi yeniden işler, ama belgedeki
// yerini geri almaz ve "sunucu ile tarayıcı uyuşmuyor" (React #418) sanıp ekranı
// baştan çizer. React 19.3.1 bunu düzeltti; aynı düzeltmeyi buradaki kopyaya ekleriz.
// npm install sonrasında ve derlemeden önce çalışır; ikinci kez çalışması zararsızdır.
// Next, düzeltilmiş React ile gelen bir sürüme yükseltilince bu dosya silinebilir.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const kok = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

export const DOSYALAR = ["react-dom-client.production.js", "react-dom-client.development.js"].map((ad) =>
  path.join(kok, "node_modules/next/dist/compiled/react-dom/cjs", ad),
);

const ARANAN = /(case 5:\s+resetHooksOnUnwind\((\w+)\);)(\s+default:\s+unwindInterruptedWork\()/g;
export const DUZELTILMIS = /case 5:\s+resetHooksOnUnwind\(\w+\);[^:]{0,80}=== hydrationParentFiber/;

/** Düzeltilmiş metni döndürür; zaten düzeltilmişse aynısını, yer tanınmıyorsa null. */
export function yamala(metin) {
  if (DUZELTILMIS.test(metin)) return metin;
  if ([...metin.matchAll(ARANAN)].length !== 1) return null;
  return metin.replace(
    ARANAN,
    (_, bas, oge, son) => `${bas}
      if (${oge} === hydrationParentFiber) {
        popToNextHostParent(${oge});
        if (!isHydrating) isHydrating = true;
        else if (${oge}.stateNode != null) nextHydratableInstance = ${oge}.stateNode;
      }${son}`,
  );
}

function calistir() {
  let degisti = false;
  for (const dosya of DOSYALAR) {
    const eski = fs.existsSync(dosya) ? fs.readFileSync(dosya, "utf8") : null;
    const yeni = eski === null ? null : yamala(eski);
    // Kurulumu durdurmayız: düzeltme olmadan da program çalışır, ekran bir kez fazladan çizilir.
    if (yeni === null) console.warn(`React düzeltmesi uygulanamadı: ${path.basename(dosya)}`);
    else if (yeni !== eski) {
      fs.writeFileSync(dosya, yeni);
      degisti = true;
    }
  }
  // Derleme önbelleği node_modules'taki dosyaya değil paket sürümüne bakar; silinmezse eski kopya kullanılır.
  if (degisti) fs.rmSync(path.join(kok, ".next/cache"), { recursive: true, force: true });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) calistir();
