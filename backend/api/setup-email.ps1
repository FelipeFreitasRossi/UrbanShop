# UrbanShop API - ativa o envio REAL de e-mails (Gmail)
# Uso: powershell -ExecutionPolicy Bypass -File .\setup-email.ps1

$ErrorActionPreference = 'Stop'
$envFile = Join-Path $PSScriptRoot '.env'

if (-not (Test-Path $envFile)) {
    Write-Host 'Arquivo .env nao encontrado. Rode primeiro o setup-env.ps1.' -ForegroundColor Red
    exit 1
}

function Set-EnvValue([string[]]$lines, [string]$name, [string]$value) {
    $found = $false
    $result = @(foreach ($line in $lines) {
        if ($line -match "^$name=") { $found = $true; "$name=$value" } else { $line }
    })
    if (-not $found) { $result += "$name=$value" }
    return , $result
}

Write-Host ''
Write-Host 'UrbanShop API - ativar envio de e-mails (Gmail)' -ForegroundColor Yellow
Write-Host ''

$gmail = Read-Host 'Seu Gmail (ex.: voce@gmail.com)'
if ($gmail -notmatch '^[^\s@]+@[^\s@]+\.[^\s@]+$') {
    Write-Host 'E-mail invalido. Nada foi alterado.' -ForegroundColor Red
    exit 1
}

$secure = Read-Host 'Senha de app do Google (16 letras; nao aparece na tela)' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
    $appPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}
$appPassword = ($appPassword -replace '\s', '')
if ($appPassword.Length -ne 16) {
    Write-Host "A senha de app tem $($appPassword.Length) caracteres; o esperado sao 16. Confira e rode de novo." -ForegroundColor Red
    exit 1
}

$ip = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { ($_.InterfaceAlias -like '*Wi-Fi*' -or $_.InterfaceAlias -like '*Ethernet*') -and $_.IPAddress -notlike '169.254.*' } |
    Select-Object -First 1 -ExpandProperty IPAddress
if (-not $ip) { $ip = 'localhost' }
$typedIp = Read-Host "IP deste computador na rede [$ip]"
if (-not [string]::IsNullOrWhiteSpace($typedIp)) { $ip = $typedIp.Trim() }

$lines = Get-Content $envFile
$lines = Set-EnvValue $lines 'MAIL_HOST' 'smtp.gmail.com'
$lines = Set-EnvValue $lines 'MAIL_PORT' '587'
$lines = Set-EnvValue $lines 'MAIL_USERNAME' $gmail
$lines = Set-EnvValue $lines 'MAIL_PASSWORD' $appPassword
$lines = Set-EnvValue $lines 'MAIL_FROM' "UrbanShop <$gmail>"
$lines = Set-EnvValue $lines 'API_URL' "http://${ip}:8080"
$lines = Set-EnvValue $lines 'FRONTEND_URL' "http://${ip}:8081"
$appPassword = $null

Set-Content -Path $envFile -Value $lines -Encoding ASCII

Write-Host ''
Write-Host 'Envio de e-mails ativado!' -ForegroundColor Green
Write-Host "Links dos e-mails vao apontar para http://${ip}:8080" -ForegroundColor Green
Write-Host 'Reinicie a API no IntelliJ (parar e rodar de novo) para aplicar.' -ForegroundColor Yellow
Write-Host ''