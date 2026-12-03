# Reports with Microsoft Word: the page of every heading (levels 1 and 2), the number of pages and, for every table that runs
# over a page border, the 0-based number of the first row on the new page. Used by build-note.mjs.
param(
  [Parameter(Mandatory = $true)][string]$Docx,
  [Parameter(Mandatory = $true)][string]$Out
)
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
  $doc = $word.Documents.Open($Docx, $false, $true)
  $doc.Repaginate()
  $pages = @()
  foreach ($paragraph in $doc.Paragraphs) {
    if ($paragraph.OutlineLevel -eq 1 -or $paragraph.OutlineLevel -eq 2) { $pages += [int]$paragraph.Range.Information(3) }
  }
  $breaks = @()
  $t = 0
  foreach ($table in $doc.Tables) {
    $t++
    $firstPage = $table.Rows.Item(1).Range.Information(3)
    for ($r = 2; $r -le $table.Rows.Count; $r++) {
      if ($table.Rows.Item($r).Range.Information(3) -ne $firstPage) {
        $breaks += [ordered]@{ table = $t; row = $r - 1 }
        break
      }
    }
  }
  $result = [ordered]@{ pages = @($pages); total = [int]$doc.ComputeStatistics(2); breaks = @($breaks) }
  $doc.Close($false)
  ConvertTo-Json -InputObject $result -Depth 4 -Compress | Set-Content -Encoding utf8 -Path $Out
}
finally {
  $word.Quit()
}
