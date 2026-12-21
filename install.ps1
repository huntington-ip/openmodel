& {
    $ErrorActionPreference = 'Stop'
    $version = '0.2.1'
    $cpu = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
    $arch = switch ($cpu) {
        'ARM64' { 'arm64' }
        'AMD64' { 'x64' }
        default { throw 'Requires Windows x64 or ARM64.' }
    }
    $tmp = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))
    try {
        $name = "OpenModel-$version-win-$arch.exe"
        $expected = @{
            'x64' = 'd3d619cb502bb63f9c015fa4c8dd63c8be31928537b97e86a0e6420db434f234'
            'arm64' = '6b62b6bbcae77b9d468a31ab4e4a7589f1907a9ed351f1c72d484f6a10cba4d4'
        }
        $exe = Join-Path $tmp.FullName $name
        $url = "https://github.com/huntington-ip/openmodel/releases/download/v$version/$name"
        Invoke-RestMethod -Uri $url -OutFile $exe
        if ((Get-FileHash -Algorithm SHA256 -LiteralPath $exe).Hash -ne $expected[$arch]) {
            throw 'Installer checksum mismatch.'
        }
        $process = Start-Process -FilePath $exe -ArgumentList '/S' -PassThru -Wait
        if ($process.ExitCode -ne 0) { throw "Installation failed with exit code $($process.ExitCode)." }
        Write-Output "Installed OpenModel $version. Open it from the Start menu."
    } finally {
        Remove-Item -LiteralPath $tmp.FullName -Recurse -Force
    }
}
