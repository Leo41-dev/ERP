# deneme.cjs'i adı Türkçe harfli, yönetici olmayan gerçek bir Windows kullanıcısıyla çalıştırır (yalnız GitHub'ın makinesinde).
# Aynı dosya iki kez çalışır: önce runner kullanıcısıyla (kullanıcıyı açar), sonra -Icerde ile yeni kullanıcının kendisiyle.
param([string]$Kurulum, [switch]$Icerde)
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'Yalnız Windows' }

if ($Icerde) {
  $a = Get-Content (Join-Path $PSScriptRoot 'kullanici.json') -Raw -Encoding utf8 | ConvertFrom-Json
  # ortam değişkenleri açan kullanıcıdan gelebilir; hepsi bu kullanıcının kendi klasörlerine çevrilir
  $kimlik = [Security.Principal.WindowsIdentity]::GetCurrent()
  $ev = (Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\$($kimlik.User.Value)").ProfileImagePath
  $env:USERPROFILE = $ev
  $env:HOMEDRIVE = 'C:'; $env:HOMEPATH = $ev.Substring(2)
  $env:APPDATA = Join-Path $ev 'AppData\Roaming'
  $env:LOCALAPPDATA = Join-Path $ev 'AppData\Local'
  $env:TEMP = $env:TMP = Join-Path $env:LOCALAPPDATA 'Temp'
  New-Item -ItemType Directory -Force $env:TEMP, $env:APPDATA | Out-Null
  $env:USERDOMAIN, $env:USERNAME = $kimlik.Name -split '\\', 2
  $env:PATH = $a.yol
  $env:PSModulePath = $null # pwsh'ın yolu kalırsa denemenin açtığı Windows PowerShell kendi modüllerini bulamıyor
  $env:GITHUB_ACTIONS = 'true'
  Set-Location $a.klasor
  node tests/windows/deneme.cjs $a.kurulum '' turkce
  exit $LASTEXITCODE
}

if (-not $env:GITHUB_ACTIONS) { throw "Yalnız GitHub'ın Windows makinesinde çalışır." }
$ad = 'Şükrü Işık'
$sifre = ConvertTo-SecureString "Aa1!$([guid]::NewGuid())" -AsPlainText -Force # makineyle birlikte silinir
New-LocalUser -Name $ad -Password $sifre -PasswordNeverExpires | Out-Null
Add-LocalGroupMember -SID 'S-1-5-32-545' -Member $ad -ErrorAction SilentlyContinue
icacls $PWD.Path /grant '*S-1-5-32-545:(OI)(CI)RX' /Q | Out-Null
$gunluk = Join-Path $env:RUNNER_TEMP 'turkce.txt'; $hata = Join-Path $env:RUNNER_TEMP 'turkce-hata.txt'
# başka kullanıcıyla açılan programın komut satırı en çok 1024 harf olabilir; bilgiler dosyayla geçer
@{ kurulum = $Kurulum; yol = $env:PATH; klasor = $PWD.Path } | ConvertTo-Json | Set-Content (Join-Path $PSScriptRoot 'kullanici.json') -Encoding utf8
$arg = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Icerde"
$p = Start-Process (Get-Process -Id $PID).Path -ArgumentList $arg -Credential ([pscredential]::new($ad, $sifre)) -LoadUserProfile -WorkingDirectory 'C:\Windows' -RedirectStandardOutput $gunluk -RedirectStandardError $hata -PassThru
$null = $p.Handle
$bitti = $p.WaitForExit(15 * 60 * 1000)
Get-Content $gunluk, $hata -Encoding utf8
if (-not $bitti) { throw 'Süre doldu (15 dk)' }
exit $p.ExitCode
