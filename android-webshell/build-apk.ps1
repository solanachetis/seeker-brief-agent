param(
    [string]$AppUrl = "https://seeker-brief-agent.meme-war-server.workers.dev",
    [string]$KeyAlias = "seekerbrief"
)

# Builds a signed Android APK (app.seekerbrief.wallet) that shows the web app
# full screen and hands wallet intents (Seeker Connect / MWA) to Android.
# Same proven toolchain as dealseeker-app/android-webshell (aapt2 + javac + d8).

$ErrorActionPreference = "Stop"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Assert-ExitCode([string]$stepName) {
    if ($LASTEXITCODE -ne 0) {
        throw "Build failed at step: $stepName (exit code $LASTEXITCODE)"
    }
}

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectRoot = Split-Path -Parent $root
$sdk = Join-Path $env:LOCALAPPDATA "Android\Sdk"
$buildTools = Join-Path $sdk "build-tools\35.0.0"
$androidJar = Join-Path $sdk "platforms\android-35\android.jar"
$jdkBin = "C:\Program Files\Android\Android Studio\jbr\bin"

$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:PATH = "$jdkBin;$buildTools;$env:PATH"

$parsedUri = [System.Uri]$AppUrl
$appHost = $parsedUri.Host
$cleanUrl = $AppUrl.TrimEnd("/")
$isHttpsRelease = $cleanUrl.StartsWith("https://", [System.StringComparison]::OrdinalIgnoreCase)

$buildDir = Join-Path $root "build"
$genDir = Join-Path $buildDir "gen"
$classesDir = Join-Path $buildDir "classes"
$dexDir = Join-Path $buildDir "dex"
$keystoreDir = Join-Path $root "keystore"
$keystorePath = Join-Path $keystoreDir "seekerbrief-release.keystore"
$passFile = Join-Path $keystoreDir "MOT-DE-PASSE-CLE.txt"

New-Item -ItemType Directory -Force -Path $keystoreDir | Out-Null

# Keystore password: env var, else the local (git-ignored) password file,
# else a new random one written to that file. Never printed.
$keystorePass = $env:SEEKERBRIEF_KEYSTORE_PASS
if ([string]::IsNullOrWhiteSpace($keystorePass) -and (Test-Path $passFile)) {
    $keystorePass = ([System.IO.File]::ReadAllText($passFile)).Trim()
}
if ([string]::IsNullOrWhiteSpace($keystorePass)) {
    if (Test-Path $keystorePath) {
        throw "Keystore exists but no password found (set SEEKERBRIEF_KEYSTORE_PASS or restore $passFile)."
    }
    $bytes = New-Object byte[] 24
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $keystorePass = [Convert]::ToBase64String($bytes).Replace("+", "A").Replace("/", "B").Replace("=", "")
    [System.IO.File]::WriteAllText($passFile, $keystorePass, $utf8NoBom)
    Write-Host "Generated a new keystore password in $passFile (back it up, never commit it)."
}

if (Test-Path $buildDir) {
    Remove-Item -Recurse -Force $buildDir
}
New-Item -ItemType Directory -Force -Path $genDir, $classesDir, $dexDir | Out-Null

Write-Host "Target URL: $cleanUrl (host: $appHost, HTTPS strict: $isHttpsRelease)"

Write-Host "1/7 Generating BuildConfig.java and manifest..."
$buildConfigDir = Join-Path $genDir "app\seekerbrief\wallet"
New-Item -ItemType Directory -Force -Path $buildConfigDir | Out-Null
$buildConfigJava = @"
package app.seekerbrief.wallet;

public final class BuildConfig {
    public static final String APP_URL = "$cleanUrl";
    public static final String APP_HOST = "$appHost";
}
"@
[System.IO.File]::WriteAllText((Join-Path $buildConfigDir "BuildConfig.java"), $buildConfigJava, $utf8NoBom)

$manifestSrc = [System.IO.File]::ReadAllText((Join-Path $root "app\AndroidManifest.xml"))
$cleartextFlag = if ($isHttpsRelease) { "false" } else { "true" }
$manifestBuilt = $manifestSrc -replace 'android:usesCleartextTraffic="(true|false)"', "android:usesCleartextTraffic=`"$cleartextFlag`""
$appLinksFilter = if ($isHttpsRelease) {
@"
<intent-filter android:autoVerify="true">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="https" android:host="$appHost" />
            </intent-filter>
"@
} else { "" }
$manifestBuilt = $manifestBuilt.Replace("<!-- APP_LINKS_FILTER -->", $appLinksFilter)
$builtManifestPath = Join-Path $buildDir "AndroidManifest.xml"
[System.IO.File]::WriteAllText($builtManifestPath, $manifestBuilt, $utf8NoBom)

Write-Host "2/7 Compiling Android resources..."
& "$buildTools\aapt2.exe" compile --dir "$root\app\res" -o "$buildDir\res.zip"
Assert-ExitCode "aapt2 compile"

Write-Host "3/7 Linking APK resources..."
& "$buildTools\aapt2.exe" link `
    -o "$buildDir\unsigned.apk" `
    -I "$androidJar" `
    --manifest "$builtManifestPath" `
    --java "$genDir" `
    "$buildDir\res.zip"
Assert-ExitCode "aapt2 link"

Write-Host "4/7 Compiling Java sources..."
$javaFiles = @(
    Get-ChildItem -Recurse -Filter "*.java" -Path "$root\app\src" | ForEach-Object { $_.FullName }
) + (Get-ChildItem -Recurse -Filter "*.java" -Path $genDir | ForEach-Object { $_.FullName })
& "$jdkBin\javac.exe" --release 11 -classpath "$androidJar" -d "$classesDir" $javaFiles
Assert-ExitCode "javac"

Write-Host "5/7 Converting bytecode to DEX..."
$classFiles = Get-ChildItem -Recurse -Filter "*.class" -Path $classesDir | ForEach-Object { $_.FullName }
& "$buildTools\d8.bat" --lib "$androidJar" --output "$dexDir" $classFiles
Assert-ExitCode "d8"

Write-Host "6/7 Packaging classes.dex and aligning..."
& "$jdkBin\jar.exe" uf "$buildDir\unsigned.apk" -C "$dexDir" classes.dex
Assert-ExitCode "jar uf classes.dex"
& "$buildTools\zipalign.exe" -f 4 "$buildDir\unsigned.apk" "$buildDir\aligned.apk"
Assert-ExitCode "zipalign"

Write-Host "7/7 Signing SeekerBrief.apk..."
if (-not (Test-Path $keystorePath)) {
    Write-Host "Creating new keystore at $keystorePath (back it up; the same key is needed for every update)."
    & "$jdkBin\keytool.exe" -genkeypair `
        -keystore "$keystorePath" `
        -storepass "$keystorePass" `
        -keypass "$keystorePass" `
        -alias "$KeyAlias" `
        -keyalg RSA `
        -keysize 2048 `
        -validity 10000 `
        -dname "CN=Seeker Brief, OU=Solana Seeker, O=Seeker Brief, C=FR"
    Assert-ExitCode "keytool genkeypair"
}

$finalApk = Join-Path $buildDir "SeekerBrief.apk"
& "$buildTools\apksigner.bat" sign `
    --ks "$keystorePath" `
    --ks-pass "pass:$keystorePass" `
    --key-pass "pass:$keystorePass" `
    --ks-key-alias "$KeyAlias" `
    --out "$finalApk" `
    "$buildDir\aligned.apk"
Assert-ExitCode "apksigner sign"

$verifyOut = & "$buildTools\apksigner.bat" verify --print-certs "$finalApk"
Assert-ExitCode "apksigner verify"

# Keep public/.well-known/assetlinks.json in sync with the signing key.
$sha256Match = $verifyOut | Select-String -Pattern "SHA-256 digest:\s*([A-Fa-f0-9]{64})" | Select-Object -First 1
if ($sha256Match) {
    $rawHex = $sha256Match.Matches[0].Groups[1].Value.Trim().ToUpperInvariant()
    $sha256 = ($rawHex -replace '(.{2})(?!$)', '$1:')
    $wellKnownDir = Join-Path $projectRoot "public\.well-known"
    New-Item -ItemType Directory -Force -Path $wellKnownDir | Out-Null
    $assetLinksJson = @"
[
  {
    "relation": [
      "delegate_permission/common.handle_all_urls"
    ],
    "target": {
      "namespace": "android_app",
      "package_name": "app.seekerbrief.wallet",
      "sha256_cert_fingerprints": [
        "$sha256"
      ]
    }
  }
]
"@
    [System.IO.File]::WriteAllText((Join-Path $wellKnownDir "assetlinks.json"), $assetLinksJson, $utf8NoBom)
    Write-Host "Synced public/.well-known/assetlinks.json (SHA-256 $sha256)"
} else {
    Write-Warning "Could not parse SHA-256 fingerprint from apksigner output."
}

Write-Host "SUCCESS: $finalApk"
