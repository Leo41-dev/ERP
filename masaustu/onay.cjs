// Ana pencere: sayfadaki confirm() yerine sistem iletişim kutusu (main.cjs "onay")
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("masaustu", { onay: (mesaj) => ipcRenderer.sendSync("onay", mesaj) });
