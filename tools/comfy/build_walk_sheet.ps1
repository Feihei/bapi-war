param(
    [int[]]$Frames = @(1,5,9,13,17,21,25,29,33,37,41,45),
    [string]$Prefix = 'pika_try02',
    [string]$InDir = 'e:\play\coding\bapi-war\working_files\frames\player-run-pika-v2',
    [string]$OutFile = 'e:\play\coding\bapi-war\assets\sprites\player\player-run-12-sheet.png',
    [string]$CheckerFile = 'e:\play\coding\bapi-war\working_files\sheets\player-run-12-checker.png',
    [int]$FrameSize = 256,
    [int]$TargetHeight = 215,
    [int]$BaselineY = 250
)

Add-Type -AssemblyName System.Drawing

function Get-KeyedBitmap {
    param([string]$Path)

    $srcBmp = [System.Drawing.Bitmap]::FromFile($Path)
    $bmp = New-Object System.Drawing.Bitmap($srcBmp.Width, $srcBmp.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g0 = [System.Drawing.Graphics]::FromImage($bmp)
    $g0.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
    $g0.DrawImage($srcBmp, 0, 0, $srcBmp.Width, $srcBmp.Height)
    $g0.Dispose()
    $srcBmp.Dispose()

    $rect = New-Object System.Drawing.Rectangle(0, 0, $bmp.Width, $bmp.Height)
    $data = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadWrite, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $stride = $data.Stride
    $w = $bmp.Width
    $h = $bmp.Height
    $bytes = New-Object byte[] ($stride * $h)
    [System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $bytes, 0, $bytes.Length)

    # 1) hard key: pure white -> transparent
    for ($y = 0; $y -lt $h; $y++) {
        $row = $y * $stride
        for ($x = 0; $x -lt $w; $x++) {
            $p = $row + $x * 4
            if ($bytes[$p] -ge 250 -and $bytes[$p + 1] -ge 250 -and $bytes[$p + 2] -ge 250) {
                $bytes[$p + 3] = 0
                $bytes[$p] = 255
                $bytes[$p + 1] = 255
                $bytes[$p + 2] = 255
            }
        }
    }

    # 2) soft matte + decontamination on border pixels only
    $edge = New-Object 'System.Collections.Generic.List[int]'
    for ($y = 1; $y -lt ($h - 1); $y++) {
        $row = $y * $stride
        for ($x = 1; $x -lt ($w - 1); $x++) {
            $p = $row + $x * 4
            if ($bytes[$p + 3] -eq 0) { continue }
            $isEdge = ($bytes[$p + 3 - 4] -eq 0) -or ($bytes[$p + 3 + 4] -eq 0) -or
                      ($bytes[$p + 3 - $stride] -eq 0) -or ($bytes[$p + 3 + $stride] -eq 0)
            if ($isEdge) { $edge.Add($p) }
        }
    }
    foreach ($p in $edge) {
        $r = $bytes[$p + 2]
        $g = $bytes[$p + 1]
        $b = $bytes[$p]
        $m = [math]::Min($r, [math]::Min($g, $b))
        if ($m -lt 235) { continue }
        $a = [int]((255 - $m) / 20.0 * 255)
        if ($a -gt 255) { $a = 255 }
        if ($a -le 0) { $bytes[$p + 3] = 0; continue }
        $af = $a / 255.0
        $nr = [int](($r - 255 * (1 - $af)) / $af)
        $ng = [int](($g - 255 * (1 - $af)) / $af)
        $nb = [int](($b - 255 * (1 - $af)) / $af)
        $bytes[$p + 2] = [math]::Max(0, [math]::Min(255, $nr))
        $bytes[$p + 1] = [math]::Max(0, [math]::Min(255, $ng))
        $bytes[$p]     = [math]::Max(0, [math]::Min(255, $nb))
        $bytes[$p + 3] = $a
    }

    [System.Runtime.InteropServices.Marshal]::Copy($bytes, 0, $data.Scan0, $bytes.Length)
    $bmp.UnlockBits($data)

    $minX = $w
    $minY = $h
    $maxX = -1
    $maxY = -1
    for ($y = 0; $y -lt $h; $y++) {
        $row = $y * $stride
        for ($x = 0; $x -lt $w; $x++) {
            if ($bytes[$row + $x * 4 + 3] -gt 0) {
                if ($x -lt $minX) { $minX = $x }
                if ($x -gt $maxX) { $maxX = $x }
                if ($y -lt $minY) { $minY = $y }
                if ($y -gt $maxY) { $maxY = $y }
            }
        }
    }
    if ($maxX -lt 0) { throw "frame has no opaque pixels: $Path" }
    return @{ Bitmap = $bmp; MinX = $minX; MinY = $minY; MaxX = $maxX; MaxY = $maxY }
}

$results = @()
foreach ($i in $Frames) {
    $path = Join-Path $InDir ("{0}_{1:D5}_.png" -f $Prefix, $i)
    $r = Get-KeyedBitmap -Path $path
    $results += [pscustomobject]@{ Index = $i; Result = $r }
    "frame {0}: bbox=({1},{2})-({3},{4}) size={5}x{6}" -f $i, $r.MinX, $r.MinY, $r.MaxX, $r.MaxY, ($r.MaxX - $r.MinX + 1), ($r.MaxY - $r.MinY + 1)
}

$heights = @($results | ForEach-Object { $_.Result.MaxY - $_.Result.MinY + 1 } | Sort-Object)
$median = $heights[[math]::Floor($heights.Count / 2)]
$scale = $TargetHeight / $median
"median height=$median scale=$scale frames=$($results.Count)"

New-Item -ItemType Directory -Force -Path (Split-Path $OutFile) | Out-Null
New-Item -ItemType Directory -Force -Path (Split-Path $CheckerFile) | Out-Null

$sheet = New-Object System.Drawing.Bitmap(($FrameSize * $results.Count), $FrameSize)
$gs = [System.Drawing.Graphics]::FromImage($sheet)
$gs.Clear([System.Drawing.Color]::Transparent)
$gs.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$gs.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

for ($k = 0; $k -lt $results.Count; $k++) {
    $r = $results[$k].Result
    $bw = $r.MaxX - $r.MinX + 1
    $bh = $r.MaxY - $r.MinY + 1
    $dw = [int][math]::Round($bw * $scale)
    $dh = [int][math]::Round($bh * $scale)
    $dx = [int][math]::Round(($FrameSize - $dw) / 2 + ($k * $FrameSize))
    $dy = $BaselineY - $dh
    $srcRect = New-Object System.Drawing.Rectangle($r.MinX, $r.MinY, $bw, $bh)
    $dstRect = New-Object System.Drawing.Rectangle($dx, $dy, $dw, $dh)
    $gs.DrawImage($r.Bitmap, $dstRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
    $r.Bitmap.Dispose()
}
$gs.Dispose()
$sheet.Save($OutFile, [System.Drawing.Imaging.ImageFormat]::Png)

# checkerboard preview
$checker = New-Object System.Drawing.Bitmap($sheet.Width, $sheet.Height)
$gc = [System.Drawing.Graphics]::FromImage($checker)
$c1 = [System.Drawing.Color]::FromArgb(200, 200, 200)
$c2 = [System.Drawing.Color]::FromArgb(255, 255, 255)
for ($y = 0; $y -lt $checker.Height; $y += 16) {
    for ($x = 0; $x -lt $checker.Width; $x += 16) {
        if ((([math]::Floor($x / 16) + [math]::Floor($y / 16)) % 2) -eq 0) {
            $br = New-Object System.Drawing.SolidBrush($c1)
        } else {
            $br = New-Object System.Drawing.SolidBrush($c2)
        }
        $gc.FillRectangle($br, $x, $y, 16, 16)
        $br.Dispose()
    }
}
$gc.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceOver
$gc.DrawImage($sheet, 0, 0)
$gc.Dispose()
$checker.Save($CheckerFile, [System.Drawing.Imaging.ImageFormat]::Png)
$checker.Dispose()
$sheet.Dispose()

"sheet saved: $OutFile"
"checker saved: $CheckerFile"
