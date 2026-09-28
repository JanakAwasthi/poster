$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
$mig = Join-Path $root 'supabase\migrations'
$seed = Join-Path $root 'supabase\seed.sql'
$err = 0

Write-Output '--- per-file integrity ---'
$files = Get-ChildItem $mig -Filter *.sql | Sort-Object Name
foreach ($f in $files) {
  $t = [IO.File]::ReadAllText($f.FullName)
  $q = ([regex]::Matches($t, "'")).Count
  $nl = $t.EndsWith("`n") -or $t.EndsWith("`r`n")
  $even = ($q % 2 -eq 0)
  $b = [regex]::Matches($t, '\(').Count
  $c = [regex]::Matches($t, '\)').Count
  Write-Output ('{0}: bytes={1} quotes={2} even={3} trailingNL={4} paren={5}/{6}' -f $f.Name, $t.Length, $q, $even, $nl, $b, $c)
  if (-not $even) { Write-Output "  !! odd quotes"; $err++ }
  if (-not $nl)   { Write-Output "  !! missing trailing newline"; $err++ }
  if ($b -ne $c)  { Write-Output "  !! paren imbalance"; $err++ }
}

Write-Output '--- unqualified earthdistance fns (must be 0) ---'
$m = Select-String -Path (Join-Path $mig '*.sql') -Pattern '(?<!public\.)(ll_to_earth|earth_box|earth_distance)\s*\('
if ($m) { $m | ForEach-Object { Write-Output "$($_.Filename):$($_.LineNumber): $($_.Line.Trim())" }; $err += @($m).Count }
else { Write-Output 'none' }

Write-Output '--- FORCE ROW LEVEL SECURITY (must be 0) ---'
$m = Select-String -Path (Join-Path $mig '*.sql') -Pattern 'force\s+row\s+level\s+security'
if ($m) { $m | ForEach-Object { Write-Output "$($_.Filename):$($_.LineNumber)" }; $err += @($m).Count } else { Write-Output 'none' }

Write-Output '--- report_throttle refs (must be 0) ---'
$m = Select-String -Path (Join-Path $mig '*.sql'), $seed -Pattern 'report_throttle'
if ($m) { $m | ForEach-Object { Write-Output "$($_.Filename):$($_.LineNumber)" }; $err += @($m).Count } else { Write-Output 'none' }

Write-Output '--- current_role keyword outside comments (must be 0) ---'
$m = Select-String -Path (Join-Path $mig '*.sql') -Pattern 'current_role' -CaseSensitive:$false |
     Where-Object { $_.Line -notmatch '^\s*--' }
if ($m) { $m | ForEach-Object { Write-Output "$($_.Filename):$($_.LineNumber): $($_.Line.Trim())" }; $err += @($m).Count } else { Write-Output 'none' }

Write-Output '--- SECURITY DEFINER functions containing DML (review) ---'
$found = 0
foreach ($f in $files) {
  $t = [IO.File]::ReadAllText($f.FullName)
  $rx = [regex]'create\s+or\s+replace\s+function\s+(?<name>[\w\.]+)\s*\((?<body>[\s\S]*?)\$\$[\s\S]*?language\s+\w+[\s\S]*?security\s+definer'
  foreach ($b in $rx.Matches($t)) {
    $body = $b.Groups['body'].Value
    if ($body -match '(?i)\b(insert\s+into|update\s+[\w\.]+\s+set|delete\s+from)\b') {
      Write-Output "$($f.Name): $($b.Groups['name'].Value)"
      $found++
    }
  }
}
if ($found -eq 0) { Write-Output 'none' }

Write-Output '--- seed.sql checks ---'
$s = [IO.File]::ReadAllText($seed)
$q = ([regex]::Matches($s, "'")).Count
$b = [regex]::Matches($s, '\(').Count
$c = [regex]::Matches($s, '\)').Count
Write-Output ('quotes={0} even={1} paren={2}/{3}' -f $q, ($q % 2 -eq 0), $b, $c)
if ($q % 2 -ne 0) { $err++ }
if ($b -ne $c) { $err++ }

$bad = 0
$uuidRx = [regex]"'[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'"
$stdRx  = [regex]"^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"
foreach ($m in $uuidRx.Matches($s)) {
  $u = $m.Value.Trim("'")
  if (-not $stdRx.IsMatch($u)) {
    if ($u -ne '00000000-0000-0000-0000-000000000000') {
      Write-Output "BAD UUID: $u"
      $bad++
    }
  }
}
Write-Output "bad uuids=$bad"
$err += $bad

Write-Output '--- seed table refs vs migrations ---'
$migText = ($files | ForEach-Object { [IO.File]::ReadAllText($_.FullName) }) -join "`n"
$tables = New-Object System.Collections.Generic.HashSet[string]
foreach ($mm in [regex]::Matches($migText, 'create\s+table\s+(?:if\s+not\s+exists\s+)?([\w\.]+)')) {
  [void]$tables.Add($mm.Groups[1].Value.Replace('public.', ''))
}
$missing = New-Object System.Collections.Generic.HashSet[string]
foreach ($mm in [regex]::Matches($s, 'insert\s+into\s+([\w\.]+)')) {
  $tname = $mm.Groups[1].Value.Replace('public.', '')
  if ($tname -like 'auth.*') { continue }
  if (-not $tables.Contains($tname)) { [void]$missing.Add($tname) }
}
foreach ($mm in [regex]::Matches($s, 'update\s+([\w\.]+)\s+set')) {
  $tname = $mm.Groups[1].Value.Replace('public.', '')
  if ($tname -like 'auth.*') { continue }
  if (-not $tables.Contains($tname)) { [void]$missing.Add($tname) }
}
if ($missing.Count -gt 0) { $missing | ForEach-Object { Write-Output "UNKNOWN TABLE: $_"; $err++ } }
else { Write-Output 'all seed tables exist' }

Write-Output '--- seed function refs vs migrations ---'
$fns = New-Object System.Collections.Generic.HashSet[string]
foreach ($mm in [regex]::Matches($migText, 'create\s+or\s+replace\s+function\s+([\w\.]+)\s*\(')) {
  [void]$fns.Add(($mm.Groups[1].Value -replace '^public\.', ''))
}
# "insert into public.foo (" / "update public.foo set" are statements, not function calls.
$mfns = New-Object System.Collections.Generic.HashSet[string]
foreach ($mm in [regex]::Matches($s, '(?<=[^\w])(?:public)\.(\w+)\s*\(')) {
  $before = $s.Substring(0, $mm.Index)
  if ($before -match '(?i)\b(into|update|from)\s*$') { continue }
  [void]$mfns.Add($mm.Groups[1].Value)
}
# pgcrypto / earthdistance extension functions live in public (installed WITH SCHEMA public)
$knownExt = @('crypt', 'gen_salt', 'gen_random_uuid', 'll_to_earth', 'earth_box', 'earth_distance')
foreach ($fn in $mfns) {
  if (-not $fns.Contains($fn) -and ($knownExt -notcontains $fn)) {
    Write-Output "UNKNOWN FN: public.$fn"
    $err++
  }
}
Write-Output ("seed calls {0} distinct public.* fns" -f $mfns.Count)

Write-Output "=== TOTAL ERRORS: $err ==="
if ($err -gt 0) { exit 1 } else { exit 0 }
