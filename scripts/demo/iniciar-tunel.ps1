# Abre um túnel público (Cloudflare) para o frontend local em http://localhost:5173.
# Enquanto esta janela estiver aberta, o link e o QR code de "Compartilhar" usam o endereço do túnel
# e abrem em qualquer celular. Para encerrar, feche a janela ou aperte Ctrl+C.

$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$addressFile = Join-Path $root "frontend\public\endereco-publico.json"

function Find-Cloudflared {
  $cmd = Get-Command cloudflared -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $candidates = @(
    "${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe",
    "$env:ProgramFiles\cloudflared\cloudflared.exe",
    "$env:LOCALAPPDATA\Microsoft\WinGet\Links\cloudflared.exe",
    (Join-Path $root "scripts\demo\bin\cloudflared.exe")
  )
  foreach ($path in $candidates) { if ($path -and (Test-Path $path)) { return $path } }
  return $null
}

$Host.UI.RawUI.WindowTitle = "Túnel público (Cloudflare)"
$cloudflared = Find-Cloudflared
if (-not $cloudflared) {
  Write-Host "cloudflared não encontrado. Instale com:" -ForegroundColor Red
  Write-Host "  winget install --id Cloudflare.cloudflared" -ForegroundColor Yellow
  exit 1
}

if (Test-Path $addressFile) { Remove-Item $addressFile -Force }
Write-Host "Abrindo o túnel para http://localhost:5173 ..." -ForegroundColor Cyan

try {
  # O cloudflared escreve o log em stderr; no PowerShell 5.1 isso viraria erro fatal com "Stop".
  $ErrorActionPreference = "Continue"
  & $cloudflared tunnel --no-autoupdate --url http://localhost:5173 2>&1 | ForEach-Object {
    $line = "$_"
    if ($line -match "https://[a-z0-9-]+\.trycloudflare\.com") {
      $url = $Matches[0]
      $json = '{ "url": "' + $url + '" }'
      [System.IO.File]::WriteAllText($addressFile, $json, (New-Object System.Text.UTF8Encoding($false)))
      Write-Host ""
      Write-Host "==============================================================" -ForegroundColor Green
      Write-Host "  ENDEREÇO PÚBLICO: $url" -ForegroundColor Green
      Write-Host "  Links e QR codes de 'Compartilhar' já usam este endereço." -ForegroundColor Green
      Write-Host "  Deixe esta janela aberta durante a apresentação." -ForegroundColor Green
      Write-Host "==============================================================" -ForegroundColor Green
      Write-Host ""
    } elseif ($line -match "ERR|error") {
      Write-Host $line -ForegroundColor DarkYellow
    }
  }
} finally {
  if (Test-Path $addressFile) { Remove-Item $addressFile -Force }
  Write-Host "Túnel encerrado. Os links voltam a usar o endereço local." -ForegroundColor Yellow
}
