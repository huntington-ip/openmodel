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
        $name = "OpenModel-$version-win-$arch.exe"
        $expected = @{
            'x64' = 'f9c68fe4346f891b43331875cd56a500b1246c24a861dda8783d336ec9a4b619'
            'arm64' = '2120d5a7bc1e5b9f828c7e2abdfcb116beb2582df2bc13e4b6f36ed5690cc458'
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
