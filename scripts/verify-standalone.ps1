param([Parameter(Mandatory=$true)][string]$HtmlPath)
$ErrorActionPreference = 'Stop'
$html = Get-Content -LiteralPath $HtmlPath -Raw -Encoding UTF8
$required = @('Text Inspector', "connect-src 'none'", 'APP:BEGIN', 'APP:END', 'APP:HELP:BEGIN', 'APP:HELP:END', 'Intl.Segmenter')
foreach ($item in $required) { if (-not $html.Contains($item)) { throw "Required content missing: $item" } }
if ($html.Contains('{{VERSION}}') -or $html.Contains('{{BUILD_TIMESTAMP}}')) { throw 'Unresolved placeholder found.' }
# These user-activated links point to the project and the build's source tree.
$inspect = $html -creplace '<a (?:data-bk-source|class="footer-link") href="https://github\.com/ttomohisa/htmlapps-text-inspector(?:/tree/[0-9a-f]{40})?" (?:rel="noopener noreferrer" target="_blank"|target="_blank" rel="noopener noreferrer")>', '<a>'
$externalPatterns = @('<script[^>]+src=', '<link[^>]+rel=["'']stylesheet["''][^>]+href=', '<iframe', '(?:src|href)=["'']https?://')
foreach ($pattern in $externalPatterns) {
  if ([regex]::IsMatch($inspect, $pattern, [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)) { throw "Unexpected external/runtime reference matched: $pattern" }
}
Write-Host 'verify-standalone: OK'
