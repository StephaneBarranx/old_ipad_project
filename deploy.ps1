$ErrorActionPreference = "Stop"

$Source = $PSScriptRoot
$Destination = "\\192.168.1.54\web\ipad"

Write-Host ""
Write-Host "=== Loft Station - Déploiement ==="
Write-Host "Source      : $Source"
Write-Host "Destination : $Destination"
Write-Host ""

if (-not (Test-Path $Destination)) {
    throw "La destination $Destination est inaccessible."
}

$ExcludedDirectories = @(
    ".git",
    ".vscode",
    "docs",
    "logs",
    "cache"
)

$ExcludedFiles = @(
    ".gitignore",
    "deploy.ps1",
    "README.md",
    "secrets.php",
    "secret.php",
    "camera.php",
    "chat.php"
)

# Robocopy est très fiable pour les copies réseau Windows.
$Arguments = @(
    $Source,
    $Destination,
    "/MIR",
    "/R:2",
    "/W:1",
    "/NFL",
    "/NDL",
    "/NP"
)

foreach ($Directory in $ExcludedDirectories) {
    $Arguments += "/XD"
    $Arguments += (Join-Path $Source $Directory)
}

foreach ($File in $ExcludedFiles) {
    $Arguments += "/XF"
    $Arguments += $File
}

Write-Host "Copie en cours..."

& robocopy @Arguments

$ExitCode = $LASTEXITCODE

# Robocopy utilise des codes 0 à 7 pour signaler des succès ou différences normales.
if ($ExitCode -ge 8) {
    throw "Erreur Robocopy. Code : $ExitCode"
}

Write-Host ""
Write-Host "Déploiement terminé avec succès."
Write-Host "Loft Station : http://192.168.1.54/ipad/"
Write-Host ""