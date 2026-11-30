Add-Type -AssemblyName System.Security

$sec = Read-Host 'Paste your API Key (input is hidden)' -AsSecureString
$bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
try {
    $plain = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr).Trim()
} finally {
    [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}

if ([string]::IsNullOrWhiteSpace($plain)) {
    Write-Host '[ERROR] Empty key entered. Nothing saved.' -ForegroundColor Red
    exit 1
}

$bytes = [System.Text.Encoding]::UTF8.GetBytes($plain)
$enc = [System.Security.Cryptography.ProtectedData]::Protect(
    $bytes,
    $null,
    [System.Security.Cryptography.DataProtectionScope]::CurrentUser
)
[Array]::Clear($bytes, 0, $bytes.Length)
$plain = $null
$b64 = [Convert]::ToBase64String($enc)

$rootDir = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $rootDir '.env.local'

$existing = @()
if (Test-Path $envPath) {
    $existing = Get-Content $envPath | Where-Object {
        $_ -notmatch '^(GEMINI_API_KEY|GEMINI_API_KEY_ENC|OPENAI_API_KEY|OPENAI_MODEL)='
    }
}

$output = @($existing) + @(
    'GEMINI_API_KEY=',
    ("GEMINI_API_KEY_ENC=" + $b64)
)
Set-Content -Path $envPath -Value $output -Encoding UTF8

Write-Host ''
Write-Host '[OK] Encrypted API key saved to .env.local (GEMINI_API_KEY_ENC).' -ForegroundColor Green
Write-Host 'You can now run start_server.bat or npm run dev.' -ForegroundColor Cyan
