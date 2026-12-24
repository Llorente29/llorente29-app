# lista-certificados.ps1 · Sumied
#
# Saca la LISTA de los certificados de este ordenador: titular, NIF, emisor y fechas.
# - Solo lee. No cambia, no copia y no borra ningún certificado.
# - No se conecta a internet ni manda nada a ningún sitio.
# - La lista no lleva claves, contraseñas, certificados ni nombres de archivo.
#
# Cómo se usa: en PowerShell, en la carpeta donde esté este archivo:
#   powershell -ExecutionPolicy Bypass -File .\lista-certificados.ps1
# Si los certificados son archivos (.pfx o .p12), con su carpeta:
#   powershell -ExecutionPolicy Bypass -File .\lista-certificados.ps1 -Carpeta "D:\Certificados"

param([string]$Carpeta = '', [string]$Salida = '')

$ErrorActionPreference = 'Stop'
$lista = New-Object System.Collections.ArrayList
$vistos = @{}

# Los datos del titular, leídos del propio certificado: así da igual el idioma de Windows.
function Leer-Largo([byte[]]$b, [int]$p) {
  $n = [int]$b[$p]; $p++
  if ($n -ge 128) { $k = $n - 128; $n = 0; for ($i = 0; $i -lt $k; $i++) { $n = $n * 256 + $b[$p]; $p++ } }
  return @($n, $p)
}
function Leer-Nombre([byte[]]$b) {
  $r = @{}
  $x = Leer-Largo $b 1; $p = $x[1]; $fin = $p + $x[0]
  while ($p -lt $fin) {
    $x = Leer-Largo $b ($p + 1); $p = $x[1]; $finSet = $p + $x[0]
    while ($p -lt $finSet) {
      $x = Leer-Largo $b ($p + 1); $q = $x[1]; $finSec = $q + $x[0]
      $x = Leer-Largo $b ($q + 1); $o = $x[1]; $finOid = $o + $x[0]
      $oid = (($b[$o..($finOid - 1)] | ForEach-Object { $_.ToString('X2') }) -join '')
      $tipo = $b[$finOid]
      $x = Leer-Largo $b ($finOid + 1); $texto = ''
      if ($x[0] -gt 0) {
        [byte[]]$v = $b[$x[1]..($x[1] + $x[0] - 1)]
        if ($tipo -eq 0x1E) { $texto = [Text.Encoding]::BigEndianUnicode.GetString($v) }
        elseif ($tipo -eq 0x0C) { $texto = [Text.Encoding]::UTF8.GetString($v) }
        else { $texto = [Text.Encoding]::GetEncoding('iso-8859-1').GetString($v) }
      }
      if (-not $r.ContainsKey($oid)) { $r[$oid] = $texto.Trim() }
      $p = $finSec
    }
  }
  return $r
}
function Limpiar-Nif([string]$t) { return ($t.ToUpper() -replace '^(IDC|VAT|PAS|TIN|NTR)[A-Z]{2}-', '' -replace '^ES(?=[A-Z0-9]{9}$)', '' -replace '[^A-Z0-9]', '') }

function Apuntar($c, [string]$donde) {
  if ($vistos.ContainsKey($c.Thumbprint)) { return }
  $vistos[$c.Thumbprint] = $true
  $s = Leer-Nombre $c.SubjectName.RawData
  $e = Leer-Nombre $c.IssuerName.RawData
  $cn = [string]$s['550403']; $org = [string]$s['55040A']
  $nifPersona = Limpiar-Nif ([string]$s['550405'])
  $nifEntidad = Limpiar-Nif ([string]$s['550461'])
  if (-not $nifEntidad -and $cn -match '\(R:\s*([A-Za-z0-9]{9})\)') { $nifEntidad = $matches[1].ToUpper() }
  $persona = (($cn -replace '\(R:[^)]*\)', '') -replace '^\s*[XYZ0-9][0-9]{7}[A-Z]\s+', '' -replace '\s+-\s+(NIF:?\s*)?[XYZ0-9][0-9]{7}[A-Z]\s*$', '').Trim()
  if ($nifEntidad -and $nifEntidad -ne $nifPersona -and ($nifPersona -or $cn -match '\(R:')) { $tipo = 'representante'; $titular = $org; $nif = $nifEntidad }
  elseif ($nifEntidad) { $tipo = 'sello'; $titular = $org; $nif = $nifEntidad; $persona = ''; $nifPersona = '' }
  else { $tipo = 'persona'; $titular = $persona; $nif = $nifPersona; $persona = ''; $nifPersona = '' }
  if (-not $titular) { $titular = $cn }
  $emisor = [string]$e['55040A']; if (-not $emisor) { $emisor = [string]$e['550403'] }
  [void]$lista.Add([pscustomobject]@{
    titular = $titular; nif = $nif; representante = $persona; nif_representante = $nifPersona; tipo = $tipo; emisor = $emisor
    emitido = $c.NotBefore.ToString('yyyy-MM-dd'); caduca = $c.NotAfter.ToString('yyyy-MM-dd'); donde = $donde
  })
}

Write-Host 'Sumied · Lista de certificados. Solo lee; no usa internet.'

# 1. Los instalados en Windows, los de la persona y los del equipo. Solo los que tienen su clave: los demás no son para firmar.
foreach ($sitio in 'CurrentUser', 'LocalMachine') {
  try {
    $almacen = New-Object System.Security.Cryptography.X509Certificates.X509Store('My', $sitio)
    $almacen.Open('ReadOnly')
    foreach ($c in $almacen.Certificates) { if ($c.HasPrivateKey) { try { Apuntar $c 'windows' } catch { Write-Warning "Un certificado instalado no se ha podido leer: $($_.Exception.Message)" } } }
    $almacen.Close()
  } catch { Write-Warning "No se han podido mirar los certificados de ${sitio}: $($_.Exception.Message)" }
}
Write-Host "Instalados en Windows: $($lista.Count)"

# 2. Los archivos de una carpeta. La contraseña se escribe aquí, se usa en memoria para leer el nombre y las fechas, y no se guarda.
$sinLeer = @()
if ($Carpeta) {
  $archivos = @(Get-ChildItem -LiteralPath $Carpeta -Recurse -File | Where-Object { $_.Extension -in '.pfx', '.p12' })
  Write-Host "Archivos encontrados en la carpeta: $($archivos.Count)"
  $claves = New-Object System.Collections.ArrayList
  [void]$claves.Add((New-Object System.Security.SecureString))
  $preguntar = $true
  foreach ($a in $archivos) {
    $cert = $null
    foreach ($k in $claves) { try { $cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($a.FullName, $k, 32); break } catch { $cert = $null } }
    while (-not $cert -and $preguntar) {
      $k = Read-Host "Contraseña de «$($a.Name)» (Intro: saltar este; escribe FIN: no preguntar más)" -AsSecureString
      if ($k.Length -eq 0) { break }
      if ((New-Object System.Net.NetworkCredential('', $k)).Password -ceq 'FIN') { $preguntar = $false; break }
      try { $cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($a.FullName, $k, 32); [void]$claves.Add($k) } catch { Write-Host '  No se ha podido abrir con esa contraseña.' }
    }
    if ($cert) { try { Apuntar $cert 'archivo' } catch { $sinLeer += $a.Name } finally { $cert.Dispose() } } else { $sinLeer += $a.Name }
  }
}

if (-not $Salida) { $Salida = Join-Path $(if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }) 'lista-certificados.csv' }
$columnas = 'titular', 'nif', 'representante', 'nif_representante', 'tipo', 'emisor', 'emitido', 'caduca', 'donde'
$lineas = @($columnas -join ';')
foreach ($f in ($lista | Sort-Object titular)) { $lineas += (($columnas | ForEach-Object { '"' + ([string]$f.$_).Replace('"', '""') + '"' }) -join ';') }
[IO.File]::WriteAllLines($Salida, [string[]]$lineas, (New-Object System.Text.UTF8Encoding($true)))

Write-Host ''
Write-Host "Hecho: $($lista.Count) certificados en $Salida"
if ($sinLeer.Count) { Write-Host "Sin leer $($sinLeer.Count) archivos (no van en la lista):"; $sinLeer | ForEach-Object { Write-Host "  $_" } }
Write-Host 'Ábrela para comprobarla y súbela en Sumied: Despacho > Certificados y apoderamientos > Traer la lista.'
