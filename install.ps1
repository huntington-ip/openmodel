& {
    $ErrorActionPreference = 'Stop'
    $version = '0.2.2'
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
            'x64' = 'f1ab072c516cd8b72ed5f776d99c1560c24f0caa0467c3231b0753e470cd22b0'
            'arm64' = 'f9413ebb0cb3e1779df13be4f05e065e4a3c54703256219488a7d6fc1da0f71f'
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
