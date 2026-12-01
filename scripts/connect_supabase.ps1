Add-Type -AssemblyName System.Security

function Read-SecretPlain([string]$PromptText) {
    $sec = Read-Host $PromptText -AsSecureString
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    try {
        return ([System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr) -as [string]).Trim()
    } finally {
        [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
}

function Protect-Dpapi([string]$PlainText) {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($PlainText)
    try {
        $enc = [System.Security.Cryptography.ProtectedData]::Protect(
            $bytes,
            $null,
            [System.Security.Cryptography.DataProtectionScope]::CurrentUser
        )
        return [Convert]::ToBase64String($enc)
    } finally {
        [Array]::Clear($bytes, 0, $bytes.Length)
    }
}

$rootDir = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $rootDir '.env.local'

$existingMap = @{}
$preservedLines = New-Object System.Collections.Generic.List[string]
if (Test-Path $envPath) {
    foreach ($rawLine in (Get-Content $envPath)) {
        $trim = $rawLine.Trim()
        if ($trim -and -not $trim.StartsWith('#') -and $trim.Contains('=')) {
            $eq = $trim.IndexOf('=')
            $k = $trim.Substring(0, $eq).Trim()
            $v = $trim.Substring($eq + 1).Trim()
            $existingMap[$k] = $v
        }
    }
}

Write-Host '1) Supabase Project URL (e.g. https://xxxx.supabase.co)' -ForegroundColor Cyan
$supaUrl = (Read-Host 'Paste Supabase URL').Trim()
if ($supaUrl -notmatch '^https?://') {
    Write-Host '[ERROR] Invalid Supabase URL. Must start with https:// or http://' -ForegroundColor Red
    exit 1
}

$supaAnon = Read-SecretPlain '2) Paste Supabase Anon Key (hidden input)'
if ([string]::IsNullOrWhiteSpace($supaAnon)) {
    Write-Host '[ERROR] Empty Supabase Anon Key. Aborting.' -ForegroundColor Red
    exit 1
}

$kekInput = Read-SecretPlain '3) Paste 32-byte SAMARTH_MASTER_KEK_V1 (hidden, press Enter to auto-generate safely)'
if ([string]::IsNullOrWhiteSpace($kekInput)) {
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rndBytes = New-Object byte[] 32
    $rng.GetBytes($rndBytes)
    $kekInput = [Convert]::ToBase64String($rndBytes)
    [Array]::Clear($rndBytes, 0, $rndBytes.Length)
    Write-Host '   [OK] Generated fresh 32-byte workspace encryption key.' -ForegroundColor Green
}

$kekEnc = Protect-Dpapi $kekInput
$kekInput = $null

$geminiInput = Read-SecretPlain '4) Optional Gemini API Key (hidden, press Enter to keep current encrypted key)'
if (-not [string]::IsNullOrWhiteSpace($geminiInput)) {
    $geminiEnc = Protect-Dpapi $geminiInput
    $geminiInput = $null
} elseif ($existingMap.ContainsKey('GEMINI_API_KEY_ENC') -and -not [string]::IsNullOrWhiteSpace($existingMap['GEMINI_API_KEY_ENC'])) {
    $geminiEnc = $existingMap['GEMINI_API_KEY_ENC']
} else {
    $geminiEnc = ''
}

$serviceRoleInput = Read-SecretPlain '5) Optional Supabase Service Role Key for Superadmin (hidden, press Enter to keep/skip)'
if (-not [string]::IsNullOrWhiteSpace($serviceRoleInput)) {
    $serviceRoleEnc = Protect-Dpapi $serviceRoleInput
    $serviceRoleInput = $null
} elseif ($existingMap.ContainsKey('SUPABASE_SERVICE_ROLE_KEY_ENC') -and -not [string]::IsNullOrWhiteSpace($existingMap['SUPABASE_SERVICE_ROLE_KEY_ENC'])) {
    $serviceRoleEnc = $existingMap['SUPABASE_SERVICE_ROLE_KEY_ENC']
} else {
    $serviceRoleEnc = ''
}

$existingSuperadmin = if ($existingMap.ContainsKey('SAMARTH_SUPERADMIN_EMAILS')) { $existingMap['SAMARTH_SUPERADMIN_EMAILS'] } else { '' }
$superadminInput = (Read-Host "6) Optional Superadmin Email(s), comma-separated (Enter to keep '$existingSuperadmin')").Trim()
if ([string]::IsNullOrWhiteSpace($superadminInput)) {
    $superadminEmails = $existingSuperadmin
} else {
    $superadminEmails = $superadminInput
}

$managedKeys = @(
    'NEXT_PUBLIC_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'SAMARTH_MASTER_KEK_V1',
    'SAMARTH_MASTER_KEK_V1_ENC',
    'SAMARTH_MASTER_KEK_ID',
    'GEMINI_API_KEY',
    'GEMINI_API_KEY_ENC',
    'SUPABASE_SERVICE_ROLE_KEY',
    'SUPABASE_SERVICE_ROLE_KEY_ENC',
    'SAMARTH_SUPERADMIN_EMAILS'
)

$extraLines = @()
if (Test-Path $envPath) {
    foreach ($rawLine in (Get-Content $envPath)) {
        $trim = $rawLine.Trim()
        if ($trim -and -not $trim.StartsWith('#') -and $trim.Contains('=')) {
            $k = $trim.Substring(0, $trim.IndexOf('=')).Trim()
            if ($managedKeys -notcontains $k) {
                $extraLines += $rawLine
            }
        }
    }
}

$lines = @(
    '# Local Samarth Environment (Windows DPAPI Encrypted Secrets)'
    ('NEXT_PUBLIC_SUPABASE_URL=' + $supaUrl)
    ('NEXT_PUBLIC_SUPABASE_ANON_KEY=' + $supaAnon)
    'SAMARTH_MASTER_KEK_V1='
    ('SAMARTH_MASTER_KEK_V1_ENC=' + $kekEnc)
    'SAMARTH_MASTER_KEK_ID=kek-v1'
    'GEMINI_API_KEY='
    ('GEMINI_API_KEY_ENC=' + $geminiEnc)
    'SUPABASE_SERVICE_ROLE_KEY='
    ('SUPABASE_SERVICE_ROLE_KEY_ENC=' + $serviceRoleEnc)
    ('SAMARTH_SUPERADMIN_EMAILS=' + $superadminEmails)
) + $extraLines

Set-Content -Path $envPath -Value $lines -Encoding UTF8

Write-Host ''
Write-Host '[OK] Connected local environment cleanly in .env.local!' -ForegroundColor Green
Write-Host ' - Encryption KEK saved DPAPI-encrypted (SAMARTH_MASTER_KEK_V1_ENC).' -ForegroundColor Gray
if (-not [string]::IsNullOrWhiteSpace($geminiEnc)) {
    Write-Host ' - API key saved DPAPI-encrypted (GEMINI_API_KEY_ENC).' -ForegroundColor Gray
}
Write-Host 'Run start_server.bat (or npm run dev) to launch http://localhost:3000.' -ForegroundColor Cyan
