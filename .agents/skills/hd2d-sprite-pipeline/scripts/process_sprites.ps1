param(
    [ValidateSet("single", "sheet2x2", "grid", "portraits")]
    [string]$Mode = "single",
    [Parameter(Mandatory = $true)]
    [string]$InputPath,
    [string]$OutputPath = "",
    [string]$OutputDir = "",
    [string]$Prefix = "",
    [int]$Size = 64,
    [int]$Cols = 2,
    [int]$Rows = 2,
    [string[]]$Names = @()
)

Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class HD2DSpriteBaker
{
    public static string ProcessRegion(string srcPath, string dstPath, int rx, int ry, int rw, int rh, int outSize, double heightScale)
    {
        using (Bitmap orig = new Bitmap(srcPath))
        {
            int cw = Math.Min(rw, orig.Width - rx);
            int ch = Math.Min(rh, orig.Height - ry);
            using (Bitmap bmp = new Bitmap(cw, ch, PixelFormat.Format32bppArgb))
            {
                using (Graphics g = Graphics.FromImage(bmp))
                {
                    g.DrawImage(orig, new Rectangle(0, 0, cw, ch), new Rectangle(rx, ry, cw, ch), GraphicsUnit.Pixel);
                }

                int w = bmp.Width;
                int h = bmp.Height;
                Rectangle rect = new Rectangle(0, 0, w, h);
                BitmapData data = bmp.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
                int stride = data.Stride;
                byte[] buf = new byte[stride * h];
                Marshal.Copy(data.Scan0, buf, 0, buf.Length);
                bmp.UnlockBits(data);

                // Sample corner background magenta
                int[] cx = { 3, w - 4, 3, w - 4 };
                int[] cy = { 3, 3, h - 4, h - 4 };
                int bgR = 0, bgG = 0, bgB = 0;
                for (int i = 0; i < 4; i++)
                {
                    int idx = cy[i] * stride + cx[i] * 4;
                    bgB += buf[idx];
                    bgG += buf[idx + 1];
                    bgR += buf[idx + 2];
                }
                bgR /= 4; bgG /= 4; bgB /= 4;

                bool[] isBg = new bool[w * h];
                Queue<int> q = new Queue<int>();

                Func<int, int, int, bool> isMagentaSoft = (r, g, b) =>
                {
                    int dr = r - bgR, dg = g - bgG, db = b - bgB;
                    double dist = Math.Sqrt(dr * dr + dg * dg + db * db);
                    if (dist < 105) return true;
                    int mag = (r + b) / 2 - g;
                    return (r > 148 && b > 148 && g < 132 && mag > 56);
                };

                Func<int, int, int, bool> isMagentaStrict = (r, g, b) =>
                {
                    int mag = (r + b) / 2 - g;
                    return (r > 185 && b > 185 && g < 105 && mag > 95);
                };

                // Seed BFS along all 4 edges
                for (int x = 0; x < w; x++)
                {
                    foreach (int y in new int[] { 0, h - 1 })
                    {
                        int p = y * w + x;
                        int idx = y * stride + x * 4;
                        if (!isBg[p] && isMagentaSoft(buf[idx + 2], buf[idx + 1], buf[idx]))
                        {
                            isBg[p] = true;
                            q.Enqueue(p);
                        }
                    }
                }
                for (int y = 0; y < h; y++)
                {
                    foreach (int x in new int[] { 0, w - 1 })
                    {
                        int p = y * w + x;
                        int idx = y * stride + x * 4;
                        if (!isBg[p] && isMagentaSoft(buf[idx + 2], buf[idx + 1], buf[idx]))
                        {
                            isBg[p] = true;
                            q.Enqueue(p);
                        }
                    }
                }

                int[] dx4 = { 1, -1, 0, 0 };
                int[] dy4 = { 0, 0, 1, -1 };
                while (q.Count > 0)
                {
                    int p = q.Dequeue();
                    int x = p % w;
                    int y = p / w;
                    for (int d = 0; d < 4; d++)
                    {
                        int nx = x + dx4[d];
                        int ny = y + dy4[d];
                        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                        int np = ny * w + nx;
                        if (isBg[np]) continue;
                        int idx = ny * stride + nx * 4;
                        if (isMagentaSoft(buf[idx + 2], buf[idx + 1], buf[idx]))
                        {
                            isBg[np] = true;
                            q.Enqueue(np);
                        }
                    }
                }

                // Enclosed interior magenta holes (between legs, arms, rifle)
                for (int y = 0; y < h; y++)
                {
                    for (int x = 0; x < w; x++)
                    {
                        int p = y * w + x;
                        if (isBg[p]) continue;
                        int idx = y * stride + x * 4;
                        if (isMagentaStrict(buf[idx + 2], buf[idx + 1], buf[idx]))
                        {
                            isBg[p] = true;
                            q.Enqueue(p);
                        }
                    }
                }
                while (q.Count > 0)
                {
                    int p = q.Dequeue();
                    int x = p % w;
                    int y = p / w;
                    for (int d = 0; d < 4; d++)
                    {
                        int nx = x + dx4[d];
                        int ny = y + dy4[d];
                        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                        int np = ny * w + nx;
                        if (isBg[np]) continue;
                        int idx = ny * stride + nx * 4;
                        if (isMagentaSoft(buf[idx + 2], buf[idx + 1], buf[idx]))
                        {
                            isBg[np] = true;
                            q.Enqueue(np);
                        }
                    }
                }

                // 3-pass anti-alias JPEG magenta halo defringing
                for (int pass = 0; pass < 3; pass++)
                {
                    List<int> toRemove = new List<int>();
                    for (int y = 1; y < h - 1; y++)
                    {
                        for (int x = 1; x < w - 1; x++)
                        {
                            int p = y * w + x;
                            if (isBg[p]) continue;
                            bool touchesBg = isBg[p - 1] || isBg[p + 1] || isBg[p - w] || isBg[p + w] ||
                                             isBg[p - w - 1] || isBg[p - w + 1] || isBg[p + w - 1] || isBg[p + w + 1];
                            if (!touchesBg) continue;
                            int idx = y * stride + x * 4;
                            int b = buf[idx], g = buf[idx + 1], r = buf[idx + 2];
                            int mag = (r + b) / 2 - g;
                            if (mag > 26 && r > 88 && b > 88)
                            {
                                toRemove.Add(p);
                            }
                        }
                    }
                    foreach (int p in toRemove) isBg[p] = true;
                }

                // Despill subtle remaining edge tint
                for (int y = 1; y < h - 1; y++)
                {
                    for (int x = 1; x < w - 1; x++)
                    {
                        int p = y * w + x;
                        if (isBg[p]) continue;
                        bool touchesBg = isBg[p - 1] || isBg[p + 1] || isBg[p - w] || isBg[p + w];
                        if (!touchesBg) continue;
                        int idx = y * stride + x * 4;
                        int b = buf[idx], g = buf[idx + 1], r = buf[idx + 2];
                        int mag = (r + b) / 2 - g;
                        if (mag > 14)
                        {
                            buf[idx + 2] = (byte)Math.Min(r, Math.Max(18, g + 8));
                            buf[idx] = (byte)Math.Min(b, Math.Max(22, g + 12));
                        }
                    }
                }

                // Tight bounding box ignoring isolated 1-2px specks
                int minX = w, minY = h, maxX = -1, maxY = -1;
                for (int y = 2; y < h - 2; y++)
                {
                    for (int x = 2; x < w - 2; x++)
                    {
                        if (!isBg[y * w + x])
                        {
                            int neigh = 0;
                            for (int dy = -1; dy <= 1; dy++)
                                for (int dx = -1; dx <= 1; dx++)
                                    if (!isBg[(y + dy) * w + (x + dx)]) neigh++;
                            if (neigh >= 3)
                            {
                                if (x < minX) minX = x;
                                if (x > maxX) maxX = x;
                                if (y < minY) minY = y;
                                if (y > maxY) maxY = y;
                            }
                        }
                    }
                }

                if (maxX <= minX || maxY <= minY) return "EMPTY";

                int cropW = maxX - minX + 1;
                int cropH = maxY - minY + 1;

                int maxW = outSize - 4;
                int maxH = Math.Max(16, (int)Math.Round((outSize - 4) * heightScale));
                double scale = Math.Min((double)maxW / cropW, (double)maxH / cropH);
                int dstW = Math.Max(1, (int)Math.Round(cropW * scale));
                int dstH = Math.Max(1, (int)Math.Round(cropH * scale));
                int offX = (outSize - dstW) / 2;
                int offY = (outSize - 2) - dstH;

                using (Bitmap outBmp = new Bitmap(outSize, outSize, PixelFormat.Format32bppArgb))
                {
                    for (int ty = 0; ty < dstH; ty++)
                    {
                        int sy0 = minY + (int)Math.Floor(ty / scale);
                        int sy1 = Math.Min(maxY, minY + (int)Math.Ceiling((ty + 1) / scale));
                        for (int tx = 0; tx < dstW; tx++)
                        {
                            int sx0 = minX + (int)Math.Floor(tx / scale);
                            int sx1 = Math.Min(maxX, minX + (int)Math.Ceiling((tx + 1) / scale));

                            int total = 0, opaque = 0;
                            long sumR = 0, sumG = 0, sumB = 0;

                            for (int sy = sy0; sy <= sy1; sy++)
                            {
                                for (int sx = sx0; sx <= sx1; sx++)
                                {
                                    total++;
                                    if (!isBg[sy * w + sx])
                                    {
                                        int idx = sy * stride + sx * 4;
                                        opaque++;
                                        sumB += buf[idx];
                                        sumG += buf[idx + 1];
                                        sumR += buf[idx + 2];
                                    }
                                }
                            }

                            if (total > 0 && ((double)opaque / total) >= 0.44)
                            {
                                outBmp.SetPixel(
                                    offX + tx,
                                    offY + ty,
                                    Color.FromArgb(255, (int)(sumR / opaque), (int)(sumG / opaque), (int)(sumB / opaque))
                                );
                            }
                        }
                    }
                    outBmp.Save(dstPath, ImageFormat.Png);
                }

                return string.Format("OK crop({0}x{1}) -> {2}x{3} in {4}x{4}", cropW, cropH, dstW, dstH, outSize);
            }
        }
    }

    public static string CropPortrait(string srcPath, string dstPath, int rx, int ry, int rw, int rh, int outSize)
    {
        using (Bitmap orig = new Bitmap(srcPath))
        {
            // Trim 3% border margin to avoid dividing seams between strip panels
            int padX = Math.Max(2, (int)(rw * 0.03));
            int padY = Math.Max(2, (int)(rh * 0.03));
            int sx = Math.Min(orig.Width - 1, rx + padX);
            int sy = Math.Min(orig.Height - 1, ry + padY);
            int sw = Math.Max(1, Math.Min(rw - padX * 2, orig.Width - sx));
            int sh = Math.Max(1, Math.Min(rh - padY * 2, orig.Height - sy));

            // Center-square crop
            int side = Math.Min(sw, sh);
            int cx = sx + (sw - side) / 2;
            int cy = sy + (sh - side) / 2;

            using (Bitmap outBmp = new Bitmap(outSize, outSize, PixelFormat.Format24bppRgb))
            {
                using (Graphics g = Graphics.FromImage(outBmp))
                {
                    g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                    g.DrawImage(orig, new Rectangle(0, 0, outSize, outSize), new Rectangle(cx, cy, side, side), GraphicsUnit.Pixel);
                }
                outBmp.Save(dstPath, ImageFormat.Jpeg);
            }
            return string.Format("OK portrait({0}x{0}) -> {1}x{1}", side, outSize);
        }
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

if ($Names.Count -eq 1 -and $Names[0] -match ",") {
    $Names = $Names[0].Split(",") | ForEach-Object { $_.Trim() }
}

if ($Mode -eq "single") {
    $parent = Split-Path -Parent $OutputPath
    if ($parent) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
    $bmp = [System.Drawing.Bitmap]::new($InputPath)
    $w = $bmp.Width; $h = $bmp.Height
    $bmp.Dispose()
    $res = [HD2DSpriteBaker]::ProcessRegion($InputPath, $OutputPath, 0, 0, $w, $h, $Size, 1.0)
    Write-Output "$(Split-Path $OutputPath -Leaf): $res"
} elseif ($Mode -eq "sheet2x2") {
    New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
    $bmp = [System.Drawing.Bitmap]::new($InputPath)
    $hw = [int]($bmp.Width / 2)
    $hh = [int]($bmp.Height / 2)
    $bmp.Dispose()

    $quads = @(
        @{ name = "${Prefix}_walk1.png"; x = 0;   y = 0;   hScale = 1.00 },
        @{ name = "${Prefix}_walk2.png"; x = $hw; y = 0;   hScale = 1.00 },
        @{ name = "${Prefix}_kneel.png"; x = 0;   y = $hh; hScale = 0.80 },
        @{ name = "${Prefix}_shoot.png"; x = $hw; y = $hh; hScale = 1.00 }
    )
    foreach ($qd in $quads) {
        $dst = Join-Path $OutputDir $qd.name
        $res = [HD2DSpriteBaker]::ProcessRegion($InputPath, $dst, $qd.x, $qd.y, $hw, $hh, $Size, $qd.hScale)
        Write-Output "$($qd.name): $res"
    }
} elseif ($Mode -eq "grid") {
    New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
    $bmp = [System.Drawing.Bitmap]::new($InputPath)
    $cw = [int]($bmp.Width / $Cols)
    $ch = [int]($bmp.Height / $Rows)
    $bmp.Dispose()
    $idx = 0
    for ($r = 0; $r -lt $Rows; $r++) {
        for ($c = 0; $c -lt $Cols; $c++) {
            $baseName = if ($idx -lt $Names.Count) { $Names[$idx] } else { "${Prefix}_${r}_${c}" }
            $fileName = if ($baseName.EndsWith(".png")) { $baseName } else { "${baseName}.png" }
            $dst = Join-Path $OutputDir $fileName
            $res = [HD2DSpriteBaker]::ProcessRegion($InputPath, $dst, $c * $cw, $r * $ch, $cw, $ch, $Size, 1.0)
            Write-Output "${fileName}: $res"
            $idx++
        }
    }
} elseif ($Mode -eq "portraits") {
    New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
    $bmp = [System.Drawing.Bitmap]::new($InputPath)
    $cw = [int]($bmp.Width / $Cols)
    $ch = [int]($bmp.Height / $Rows)
    $bmp.Dispose()
    $idx = 0
    for ($r = 0; $r -lt $Rows; $r++) {
        for ($c = 0; $c -lt $Cols; $c++) {
            $baseName = if ($idx -lt $Names.Count) { $Names[$idx] } else { "${Prefix}_${idx}" }
            $fileName = if ($baseName.EndsWith(".jpg")) { $baseName } else { "${baseName}.jpg" }
            $dst = Join-Path $OutputDir $fileName
            $res = [HD2DSpriteBaker]::CropPortrait($InputPath, $dst, $c * $cw, $r * $ch, $cw, $ch, $Size)
            Write-Output "${fileName}: $res"
            $idx++
        }
    }
}
