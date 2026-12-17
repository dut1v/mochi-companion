# Sets up the Python voice helper: venv, packages, Whisper models (Kokoro files only with -Speech).
# Usage: powershell -ExecutionPolicy Bypass -File scripts\setup-voice.ps1 [-Yes] [-Speech]
param([switch]$Yes, [switch]$Speech)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Confirm-Step([string]$what) {
    if ($Yes) { return }
    $answer = Read-Host "$what [y/N]"
    if ($answer -notmatch '^[yY]') {
        Write-Host 'Cancelled.'
        exit 1
    }
}

# Run a native command; stderr output must not abort the script, only the exit code matters.
function Invoke-Native([scriptblock]$cmd) {
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $cmd
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prev
    }
    if ($code -ne 0) { throw "Command failed with exit code $code" }
}

function Update-SessionPath {
    $env:Path = [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path', 'User')
}

function Find-Python312 {
    Update-SessionPath
    if (Get-Command py -ErrorAction SilentlyContinue) {
        $prev = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        $found = & py -3.12 -c "import sys; print(sys.executable)" 2>$null
        $code = $LASTEXITCODE
        $ErrorActionPreference = $prev
        if ($code -eq 0 -and $found -and (Test-Path "$found")) { return "$found" }
    }
    $candidates = @(
        (Join-Path $env:LOCALAPPDATA 'Programs\Python\Python312\python.exe'),
        (Join-Path $env:ProgramFiles 'Python312\python.exe')
    )
    foreach ($c in $candidates) {
        if (Test-Path $c) { return $c }
    }
    return $null
}

function Get-RemoteFile([string]$url, [string]$dest, [int]$approxMb) {
    if (Test-Path $dest) {
        Write-Host "Skip (exists): $dest"
        return
    }
    Confirm-Step "Download $(Split-Path -Leaf $dest) (~$approxMb MB)"
    $dir = Split-Path -Parent $dest
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force $dir | Out-Null }
    $tmp = "$dest.part"
    Invoke-WebRequest -Uri $url -OutFile $tmp -UseBasicParsing
    if ((Get-Item $tmp).Length -le 1MB) {
        Remove-Item $tmp -Force
        throw "Downloaded file is too small: $url"
    }
    Move-Item $tmp $dest -Force
    Write-Host "Downloaded: $dest"
}

try {
    # 1. Python 3.12
    $py = Find-Python312
    if (-not $py) {
        Confirm-Step 'Install Python 3.12 via winget (~30 MB)'
        Invoke-Native { winget install --id Python.Python.3.12 -e --scope user --accept-package-agreements --accept-source-agreements }
        $py = Find-Python312
        if (-not $py) { throw 'Python 3.12 not found after install' }
    }
    Write-Host "Python: $py"

    # 2. venv
    $venvPy = Join-Path $root 'helper\.venv\Scripts\python.exe'
    if (-not (Test-Path $venvPy)) {
        Confirm-Step 'Create virtual environment helper\.venv (~10 MB)'
        Invoke-Native { & $py -m venv helper\.venv }
    } else {
        Write-Host 'Skip (exists): helper\.venv'
    }

    # 3. packages (pip skips what is already satisfied)
    Confirm-Step 'Install Python packages from helper\requirements-dev.txt (~2000 MB)'
    Invoke-Native { & $venvPy -m pip install --upgrade pip }
    Invoke-Native { & $venvPy -m pip install -r helper\requirements-dev.txt }

    # 4. Kokoro files (speech mode only)
    if ($Speech) {
        $voiceDir = Join-Path $root 'resources\voice'
        $base = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1'
        Get-RemoteFile "$base/kokoro-v1.0.onnx" (Join-Path $voiceDir 'kokoro-v1.0.onnx') 325
        Get-RemoteFile "$base/voices-v1.0.bin" (Join-Path $voiceDir 'voices-v1.0.bin') 28
    } else {
        Write-Host 'Skipping Kokoro (sounds mode; use -Speech for speech)'
    }

    # 5. Whisper models
    $whisperDir = Join-Path $root 'resources\whisper'
    $sizes = @{ small = 500; medium = 1500 }
    foreach ($m in @('small', 'medium')) {
        $target = Join-Path $whisperDir "models--Systran--faster-whisper-$m"
        if (Test-Path $target) {
            Write-Host "Skip (exists): $target"
            continue
        }
        Confirm-Step "Download faster-whisper $m model (~$($sizes[$m]) MB)"
        $pyCode = "from faster_whisper import download_model; download_model('$m', cache_dir=r'$whisperDir')"
        Invoke-Native { & $venvPy -c $pyCode }
    }

    # 6. Done
    Write-Host 'Voice setup complete.'
    exit 0
} catch {
    Write-Host "Voice setup failed: $($_.Exception.Message)"
    exit 1
}
