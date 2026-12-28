// Ürünün adı tek yerde durur: masaustu/package.json "productName". Pencereler, kurulum dosyası ve kısayol oradan okur.
// electron-builder.json'daki appId değiştirilmez: Windows güncellemeyi onunla tanır, değişirse ikinci bir program kurulur.
const fs = require("node:fs");
const path = require("node:path");

const AD = require("./package.json").productName;
// ürünün ilk adı: bu adla açılmış klasörü olan bilgisayarda, ürün adı değişse de o klasör kullanılır
const ILK_AD = "Kartepe ERP";

/** Programın klasörü (ayar, veri, yedek); ek: klasör adının sonu, ör. " Yedekleri" */
function klasor(kok, ek = "", ad = AD) {
  const ilk = path.join(kok, ILK_AD + ek);
  return fs.existsSync(ilk) ? ilk : path.join(kok, ad + ek);
}

module.exports = { AD, klasor };
