# Sobe tudo para a demonstração: backend (3000), IA (8000), frontend (5173) e o túnel público.
# Cada serviço abre na sua própria janela, com os logs. Para encerrar, feche as janelas.

$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$addressFile = Join-Path $root "frontend\public\endereco-publico.json"

function Test-Port([int]$port) {
  # O Vite escuta só em ::1 (IPv6) e a IA só em 127.0.0.1: testa os dois.
  foreach ($address in @("127.0.0.1", "::1")) {
    $client = New-Object System.Net.Sockets.TcpClient([System.Net.IPAddress]::Parse($address).AddressFamily)
    try {
      $task = $client.ConnectAsync($address, $port)
      if ($task.Wait(500) -and $client.Connected) { return $true }
    } catch {
      # porta fechada neste endereço
    } finally { $client.Dispose() }
  }
  return $false
}

function Start-DemoService([string]$title, [string]$workdir, [string]$command, [int]$port) {
  if (Test-Port $port) {
    Write-Host "  $title já está rodando na porta $port (mantido)." -ForegroundColor Yellow
    return
  }
  $script = "`$Host.UI.RawUI.WindowTitle = '$title'; Set-Location '$workdir'; $command"
  Start-Process powershell -ArgumentList "-NoExit", "-ExecutionPolicy", "Bypass", "-Command", $script | Out-Null
  Write-Host "  $title iniciando..." -ForegroundColor Cyan
}

function Wait-Port([string]$title, [int]$port, [int]$seconds) {
  for ($i = 0; $i -lt $seconds; $i++) {
    if (Test-Port $port) { Write-Host "  OK  $title (porta $port)" -ForegroundColor Green; return $true }
    Start-Sleep -Seconds 1
  }
  Write-Host "  FALHOU  $title não respondeu na porta $port. Veja a janela '$title'." -ForegroundColor Red
  return $false
}

Write-Host ""
Write-Host "Apresentação Inteligente Barueri - demonstração" -ForegroundColor White
Write-Host "Pasta: $root"
Write-Host ""

# Usa o ambiente da IA (IA\.venv) quando ele existe; senão, o da raiz do projeto (.venv).
$python = @(
  (Join-Path $root "IA\.venv\Scripts\python.exe"),
  (Join-Path $root ".venv\Scripts\python.exe")
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $python) {
  throw "Ambiente da IA não encontrado em IA\.venv nem em .venv. Crie um deles com Python 3.13 e instale IA\src\requirements.txt."
}

Write-Host "1) Subindo os serviços" -ForegroundColor White
Start-DemoService "Backend" (Join-Path $root "backend") "npm run start:dev" 3000
Start-DemoService "IA" $root "& '$python' -B -m uvicorn api:app --app-dir IA\src --host 127.0.0.1 --port 8000" 8000
Start-DemoService "Frontend" (Join-Path $root "frontend") "npm run dev" 5173

Write-Host ""
Write-Host "2) Esperando responderem" -ForegroundColor White
$ok = (Wait-Port "Backend" 3000 180)
$ok = (Wait-Port "IA" 8000 120) -and $ok
$ok = (Wait-Port "Frontend" 5173 90) -and $ok

try {
  $health = Invoke-RestMethod -Uri "http://127.0.0.1:8000/health" -TimeoutSec 10
  if ($health.status -eq "ok") { Write-Host "  OK  IA /health" -ForegroundColor Green }
} catch { Write-Host "  FALHOU  IA /health não respondeu." -ForegroundColor Red; $ok = $false }

Write-Host ""
Write-Host "3) Túnel público (link e QR code)" -ForegroundColor White
$tunnelRunning = [bool](Get-Process cloudflared -ErrorAction SilentlyContinue)
if ((Test-Path $addressFile) -and -not $tunnelRunning) {
  # Sobrou de um túnel fechado pelo X da janela: o endereço não vale mais.
  Remove-Item $addressFile -Force
}
if ((Test-Path $addressFile) -and $tunnelRunning) {
  Write-Host "  Túnel já aberto." -ForegroundColor Yellow
} else {
  Start-Process powershell -ArgumentList "-NoExit", "-ExecutionPolicy", "Bypass", "-File", (Join-Path $PSScriptRoot "iniciar-tunel.ps1") | Out-Null
}
$publicUrl = $null
for ($i = 0; $i -lt 60 -and -not $publicUrl; $i++) {
  if (Test-Path $addressFile) { $publicUrl = (Get-Content $addressFile -Raw | ConvertFrom-Json).url } else { Start-Sleep -Seconds 1 }
}
if ($publicUrl) {
  Write-Host "  OK  $publicUrl" -ForegroundColor Green
} else {
  Write-Host "  Túnel não abriu. Veja a janela 'Túnel público'. Sem ele, os links funcionam só neste computador." -ForegroundColor Red
}

Write-Host ""
if ($ok) { Write-Host "Tudo pronto. Abrindo http://localhost:5173 ..." -ForegroundColor Green }
else { Write-Host "Algum serviço falhou: confira as janelas acima antes de apresentar." -ForegroundColor Red }
Start-Process "http://localhost:5173"
Write-Host ""
Write-Host "Teste antes da banca: abra um link compartilhado no celular usando 4G (sem Wi-Fi)."
Write-Host ""
