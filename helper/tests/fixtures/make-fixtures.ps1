# Generates the STT test recordings (16 kHz, 16 bit, mono WAV) with Windows SAPI voices.
# Run: powershell -ExecutionPolicy Bypass -File helper\tests\fixtures\make-fixtures.ps1
Add-Type -AssemblyName System.Speech
$dir = $PSScriptRoot
$lines = Get-Content -Encoding UTF8 -Path (Join-Path $dir 'phrases.txt')
foreach ($line in $lines) {
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    $parts = $line.Split('|', 3)
    $path = Join-Path $dir $parts[0]
    $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
    try {
        $synth.SelectVoice($parts[1])
        $fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
        $synth.SetOutputToWaveFile($path, $fmt)
        $synth.Speak($parts[2])
    }
    finally {
        $synth.Dispose()
    }
    Write-Host ("wrote " + $path + " (" + (Get-Item $path).Length + " bytes)")
}
