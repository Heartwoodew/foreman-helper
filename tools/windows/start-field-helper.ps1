# Serves Foreman Field Helper on this PC. No Node or Python required.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$mime = @{
  '.html' = 'text/html; charset=utf-8'
  '.js' = 'text/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'
  '.svg' = 'image/svg+xml'
  '.png' = 'image/png'
  '.webmanifest' = 'application/manifest+json'
  '.json' = 'application/json'
  '.txt' = 'text/plain; charset=utf-8'
  '.ico' = 'image/x-icon'
  '.map' = 'application/json'
}
$listener = $null
$port = 0
foreach ($candidate in 8765..8795) {
  $try = New-Object System.Net.HttpListener
  $try.Prefixes.Add("http://localhost:$candidate/")
  try {
    $try.Start()
    $listener = $try
    $port = $candidate
    break
  } catch {
    $try.Close()
  }
}
if (-not $listener) { throw 'Could not open a local port starting at 8765.' }
$address = "http://localhost:$port/"
Write-Host "Field Helper is on $address"
Write-Host 'Leave this window open. Close it when you are finished.'
Start-Process $address
while ($listener.IsListening) {
  $context = $listener.GetContext()
  $response = $context.Response
  try {
    $path = [Uri]::UnescapeDataString($context.Request.Url.LocalPath)
    if ([string]::IsNullOrWhiteSpace($path) -or $path -eq '/') { $path = '/index.html' }
    $relative = $path.TrimStart('/').Replace('/', [IO.Path]::DirectorySeparatorChar)
    $file = [IO.Path]::GetFullPath((Join-Path $root $relative))
    $rootFull = [IO.Path]::GetFullPath($root)
    if (-not $file.StartsWith($rootFull, [StringComparison]::OrdinalIgnoreCase)) {
      $response.StatusCode = 403
    } elseif (Test-Path -LiteralPath $file -PathType Leaf) {
      $bytes = [IO.File]::ReadAllBytes($file)
      $ext = [IO.Path]::GetExtension($file).ToLowerInvariant()
      $response.ContentType = $(if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' })
      $response.ContentLength64 = $bytes.Length
      $response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      $response.StatusCode = 404
    }
  } catch {
    $response.StatusCode = 500
  } finally {
    $response.Close()
  }
}
