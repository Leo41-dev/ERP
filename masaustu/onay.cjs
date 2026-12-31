// Ana pencere: sayfadaki confirm() yerine sistem iletişim kutusu (main.cjs "onay"); ana bilgisayarda giriş ekranındaki
// "Şifremi unuttum" yalnız ilgili pencereyi açar, şifre oradan ana sürece gider
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("masaustu", {
  onay: (mesaj) => ipcRenderer.sendSync("onay", mesaj),
  ...(process.argv.includes("--ana-bilgisayar") ? { sifremiUnuttum: () => ipcRenderer.send("sifre:ac") } : {}),
});
