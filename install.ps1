& {
    $ErrorActionPreference = 'Stop'
    $version = '0.2.0'
    $cpu = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
    $arch = switch ($cpu) {
        'ARM64' { 'arm64' }
        'AMD64' { 'x64' }
        default { throw 'Requires Windows x64 or ARM64.' }
    }
    $tmp = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))
    try {
        $pattern = "OpenModel-$version-*-$arch.exe"
        gh release download "v$version" -R huntington-ip/openmodel -p $pattern -p SHA256SUMS -D $tmp.FullName
        if ($LASTEXITCODE -ne 0) { throw 'Download failed. Check gh auth status and repository access.' }
        $files = @(Get-ChildItem -Path $tmp.FullName -Filter $pattern)
        if ($files.Count -ne 1) { throw 'Expected one Windows installer.' }
        $exe = $files[0]
        $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $exe.FullName).Hash
        if ((Get-Content (Join-Path $tmp.FullName 'SHA256SUMS')) -notcontains "$hash  $($exe.Name)") {
            throw 'Installer checksum mismatch.'
        }
        $process = Start-Process -FilePath $exe.FullName -ArgumentList '/S' -PassThru -Wait
        if ($process.ExitCode -ne 0) { throw "Installation failed with exit code $($process.ExitCode)." }
        Write-Output "Installed OpenModel $version. Open it from the Start menu."
    } finally {
        Remove-Item -LiteralPath $tmp.FullName -Recurse -Force
    }
}
