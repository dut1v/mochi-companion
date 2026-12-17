# One-step setup for Mochi: Node.js, npm packages, Ollama and the model, voice helper, VRM model, build, desktop shortcut.
# Usage: powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 [-Yes] [-DryRun]
#   -Yes     do not ask before each step
#   -DryRun  only report what would be done; installs, downloads and writes nothing
param([switch]$Yes, [switch]$DryRun)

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

# Reads a text file as UTF-8 and drops a leading BOM (Windows PowerShell 5.1 would keep it in the text).
function Read-JsonFile([string]$path) {
    $bytes = [System.IO.File]::ReadAllBytes($path)
    $start = 0
    if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) { $start = 3 }
    $text = [System.Text.Encoding]::UTF8.GetString($bytes, $start, $bytes.Length - $start)
    return ($text | ConvertFrom-Json)
}

function Find-Ollama {
    Update-SessionPath
    $cmd = Get-Command ollama -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $path = Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe'
    if (Test-Path $path) { return $path }
    return $null
}

function Test-OllamaServer {
    try {
        Invoke-WebRequest -Uri 'http://127.0.0.1:11434/api/tags' -UseBasicParsing -TimeoutSec 2 | Out-Null
        return $true
    } catch {
        return $false
    }
}

function Test-OllamaModel([string]$ollamaExe, [string]$name) {
    $want = $name
    if ($want -notmatch ':') { $want = "${want}:latest" }
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { $lines = & $ollamaExe list 2>$null } finally { $ErrorActionPreference = $prev }
    foreach ($line in $lines) {
        $first = ("$line".Trim() -split '\s+')[0]
        if ($first -eq $want) { return $true }
    }
    return $false
}

try {
    # Once Mochi has run, her settings live in the data folder (%APPDATA%\neko-companion\config).
    # Before the first run: an old project copy config\settings.json if there is one (she copies it on
    # first start), else the factory config\settings.default.json (a fresh clone has only that one).
    $settingsPath = Join-Path $root 'config\settings.json'
    $userSettings = Join-Path $env:APPDATA 'neko-companion\config\settings.json'
    if (Test-Path $userSettings) {
        $settingsPath = $userSettings
        Write-Host 'Settings: the data folder copy (%APPDATA%\neko-companion\config)'
    } elseif (Test-Path $settingsPath) {
        Write-Host 'Settings: the project copy (config\settings.json)'
    } else {
        $settingsPath = Join-Path $root 'config\settings.default.json'
        Write-Host 'Settings: the factory settings (config\settings.default.json)'
    }

    # 1. Node.js >= 22
    Update-SessionPath
    $nodeOk = $false
    if (Get-Command node -ErrorAction SilentlyContinue) {
        $nodeVersion = (& node --version).Trim()
        if ($nodeVersion -match '^v(\d+)\.' -and [int]$Matches[1] -ge 22) {
            $nodeOk = $true
            Write-Host "OK: Node.js $nodeVersion"
        }
    }
    if (-not $nodeOk) {
        if ($DryRun) {
            Write-Host 'Would install Node.js LTS via winget (~30 MB)'
        } else {
            Confirm-Step 'Install Node.js LTS via winget (~30 MB)'
            Invoke-Native { winget install --id OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements }
            Update-SessionPath
            if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js not found after install' }
            Write-Host "OK: Node.js $((& node --version).Trim())"
        }
    }

    # 2. npm packages
    $stamp = Join-Path $root 'node_modules\.package-lock.json'
    $lock = Join-Path $root 'package-lock.json'
    if ((Test-Path $stamp) -and (Test-Path $lock) -and ((Get-Item $stamp).LastWriteTime -ge (Get-Item $lock).LastWriteTime)) {
        Write-Host 'Skip (exists): npm packages are up to date'
    } elseif ($DryRun) {
        Write-Host 'Would install npm packages (~500 MB): npm.cmd install'
    } else {
        Confirm-Step 'Install npm packages (~500 MB)'
        Invoke-Native { npm.cmd install }
        Write-Host 'OK: npm packages installed'
    }

    # 3. Ollama
    $ollamaExe = Find-Ollama
    if ($ollamaExe) {
        Write-Host "OK: Ollama $ollamaExe"
    } elseif ($DryRun) {
        Write-Host 'Would install Ollama via winget (~1 GB)'
    } else {
        Confirm-Step 'Install Ollama via winget (~1 GB)'
        Invoke-Native { winget install --id Ollama.Ollama -e --accept-package-agreements --accept-source-agreements }
        $ollamaExe = Find-Ollama
        if (-not $ollamaExe) { throw 'Ollama not found after install' }
        Write-Host "OK: Ollama $ollamaExe"
    }

    # 4. Language model
    $settings = $null
    if (Test-Path $settingsPath) { $settings = Read-JsonFile $settingsPath }
    $model = ''
    if ($settings -and $settings.ollama -and $settings.ollama.model) { $model = "$($settings.ollama.model)".Trim() }
    if ($model -eq '') {
        Write-Host 'WARNING: ollama.model is empty in config\settings.json'
    } elseif (-not $ollamaExe) {
        Write-Host "Would check the language model $model once Ollama is installed"
    } else {
        $serverUp = Test-OllamaServer
        if (-not $serverUp) {
            if ($DryRun) {
                Write-Host 'Would start the Ollama server (ollama serve) and wait up to 30 s'
            } else {
                Start-Process -FilePath $ollamaExe -ArgumentList 'serve' -WindowStyle Hidden
                for ($i = 0; $i -lt 30 -and -not $serverUp; $i++) {
                    Start-Sleep -Seconds 1
                    $serverUp = Test-OllamaServer
                }
                if (-not $serverUp) { throw 'Ollama server did not start within 30 s' }
            }
        }
        if ($serverUp) {
            if (Test-OllamaModel $ollamaExe $model) {
                Write-Host "OK: model $model"
            } elseif ($DryRun) {
                Write-Host "Would download model $model (several GB): ollama pull $model"
            } else {
                Confirm-Step "Download model $model (several GB)"
                Invoke-Native { & $ollamaExe pull $model }
                Write-Host "OK: model $model pulled"
            }
        } else {
            Write-Host "Would check the language model $model after the server starts"
        }
    }

    # 5. Voice helper
    $venvPy = Join-Path $root 'helper\.venv\Scripts\python.exe'
    $whisperDir = Join-Path $root 'resources\whisper'
    $voiceReady = (Test-Path $venvPy) -and
        (Test-Path (Join-Path $whisperDir 'models--Systran--faster-whisper-small')) -and
        (Test-Path (Join-Path $whisperDir 'models--Systran--faster-whisper-medium'))
    if ($DryRun) {
        if ($voiceReady) {
            Write-Host 'OK: voice helper (venv and Whisper models found)'
        } else {
            Write-Host 'Would run scripts\setup-voice.ps1 (venv, Python packages, Whisper models)'
            Write-Host "  venv: $(if (Test-Path $venvPy) { 'found' } else { 'missing' }); Whisper small: $(if (Test-Path (Join-Path $whisperDir 'models--Systran--faster-whisper-small')) { 'found' } else { 'missing' }); medium: $(if (Test-Path (Join-Path $whisperDir 'models--Systran--faster-whisper-medium')) { 'found' } else { 'missing' })"
        }
    } elseif ($voiceReady) {
        Write-Host 'OK: voice helper (venv and Whisper models found)'
    } else {
        try {
            $voiceScript = Join-Path $PSScriptRoot 'setup-voice.ps1'
            if ($Yes) {
                Invoke-Native { powershell -NoProfile -ExecutionPolicy Bypass -File $voiceScript -Yes }
            } else {
                Invoke-Native { powershell -NoProfile -ExecutionPolicy Bypass -File $voiceScript }
            }
            Write-Host 'OK: voice helper'
        } catch {
            Write-Host 'WARNING: Voice setup skipped or failed: Mochi will only read and type.'
        }
    }

    # 6. VRM model
    $vrmPath = ''
    if ($settings -and $settings.vrmPath) { $vrmPath = "$($settings.vrmPath)".Trim() }
    $sampleRel = 'resources/models/sample.vrm'
    if ($vrmPath -eq '') {
        Write-Host "WARNING: VRM file not found: (vrmPath is empty). Pick one in Mochi's settings."
    } else {
        if ([System.IO.Path]::IsPathRooted($vrmPath)) { $vrmFull = $vrmPath } else { $vrmFull = Join-Path $root $vrmPath }
        if (Test-Path $vrmFull) {
            Write-Host "OK: VRM model $vrmFull"
        } elseif (($vrmPath -replace '\\', '/') -eq $sampleRel) {
            $vrmUrl = 'https://raw.githubusercontent.com/pixiv/three-vrm/dev/packages/three-vrm/examples/models/VRM1_Constraint_Twist_Sample.vrm'
            if ($DryRun) {
                Write-Host "Would download the sample VRM model (~10 MB) from $vrmUrl"
            } else {
                Confirm-Step 'Download the sample VRM model (~10 MB)'
                $dir = Split-Path -Parent $vrmFull
                if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force $dir | Out-Null }
                $tmp = "$vrmFull.part"
                Invoke-WebRequest -Uri $vrmUrl -OutFile $tmp -UseBasicParsing
                if ((Get-Item $tmp).Length -le 1MB) {
                    Remove-Item $tmp -Force
                    throw "Downloaded file is too small: $vrmUrl"
                }
                Move-Item $tmp $vrmFull -Force
                Write-Host "Downloaded: $vrmFull"
            }
        } else {
            Write-Host "WARNING: VRM file not found: $vrmPath. Pick one in Mochi's settings."
        }
    }

    # 7. BOM in config\settings.json
    if (Test-Path $settingsPath) {
        $bytes = [System.IO.File]::ReadAllBytes($settingsPath)
        if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) {
            if ($DryRun) {
                Write-Host 'Would remove the BOM from config\settings.json'
            } else {
                $rest = New-Object byte[] ($bytes.Length - 3)
                [Array]::Copy($bytes, 3, $rest, 0, $rest.Length)
                [System.IO.File]::WriteAllBytes($settingsPath, $rest)
                Write-Host 'OK: removed the BOM from config\settings.json'
            }
        } else {
            Write-Host 'OK: config\settings.json has no BOM'
        }
    } else {
        Write-Host 'Skip (missing): config\settings.json'
    }

    # 8. Build
    if ($DryRun) {
        Write-Host 'Would build the app: npm.cmd run build'
    } else {
        Invoke-Native { npm.cmd run build }
        Write-Host 'OK: build'
    }

    # 9. Desktop shortcut. Not "Mochi.lnk": the installed program owns that name, and its uninstaller deletes it.
    $desktop = [Environment]::GetFolderPath('Desktop')
    $lnkPath = Join-Path $desktop 'Mochi (dev).lnk'
    $target = Join-Path $root 'node_modules\electron\dist\electron.exe'
    $arguments = '"' + $root + '"'
    $icon = (Join-Path $root 'resources\mochi.ico') + ',0'
    $verb = 'Create'
    if (Test-Path $lnkPath) { $verb = 'Update' }
    if ($DryRun) {
        Write-Host "Would $($verb.ToLower()) the desktop shortcut `"Mochi (dev)`": $lnkPath"
        Write-Host "  TargetPath:       $target"
        Write-Host "  Arguments:        $arguments"
        Write-Host "  WorkingDirectory: $root"
        Write-Host "  IconLocation:     $icon"
    } else {
        Confirm-Step "$verb the desktop shortcut `"Mochi (dev)`""
        $shell = New-Object -ComObject WScript.Shell
        $lnk = $shell.CreateShortcut($lnkPath)
        $lnk.TargetPath = $target
        $lnk.Arguments = $arguments
        $lnk.WorkingDirectory = $root
        $lnk.IconLocation = $icon
        $lnk.Description = 'Mochi'
        $lnk.Save()
        Write-Host "OK: shortcut $lnkPath"
    }

    # 10. Done
    Write-Host 'Done. Start Mochi with the "Mochi (dev)" shortcut on your desktop.'
    exit 0
} catch {
    Write-Host "Setup failed: $($_.Exception.Message)"
    exit 1
}
