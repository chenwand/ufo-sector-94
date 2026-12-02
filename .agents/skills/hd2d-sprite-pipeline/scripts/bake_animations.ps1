param(
    [string]$SpritesDir = "c:\Users\chenw\.gemini\antigravity\scratch\super-astro-world\public\ufo-art\sprites"
)

Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Drawing;
using System.Drawing.Imaging;

public static class PixelAnimBaker
{
    private static Color[,] LoadGrid(string path, out int w, out int h)
    {
        using (Bitmap bmp = new Bitmap(path))
        {
            w = bmp.Width;
            h = bmp.Height;
            Color[,] grid = new Color[h, w];
            for (int y = 0; y < h; y++)
                for (int x = 0; x < w; x++)
                    grid[y, x] = bmp.GetPixel(x, y);
            return grid;
        }
    }

    private static void SaveGrid(Color[,] grid, int w, int h, string path)
    {
        using (Bitmap bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb))
        {
            for (int y = 0; y < h; y++)
                for (int x = 0; x < w; x++)
                    bmp.SetPixel(x, y, grid[y, x]);
            bmp.Save(path, ImageFormat.Png);
        }
    }

    private static void SetSafe(Color[,] dst, int w, int h, int x, int y, Color c)
    {
        if (x >= 0 && y >= 0 && x < w && y < h && c.A > 128)
            dst[y, x] = c;
    }

    private static void FindBounds(Color[,] g, int w, int h, out int minX, out int maxX, out int minY, out int maxY)
    {
        minX = w; maxX = -1; minY = h; maxY = -1;
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (g[y, x].A > 128)
                {
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
    }

    // Find horizontal center of legs in lower region
    private static int FindLegSplitX(Color[,] g, int w, int h, int hipY, int footY)
    {
        // Look for the vertical transparent gap between the two legs around mid-calf
        int probeY = hipY + (int)((footY - hipY) * 0.55);
        int leftMost = w, rightMost = -1;
        for (int x = 0; x < w; x++)
            if (g[probeY, x].A > 128) { if (x < leftMost) leftMost = x; if (x > rightMost) rightMost = x; }

        if (rightMost <= leftMost) return w / 2;

        // Find widest transparent gap inside [leftMost+2 .. rightMost-2]
        int bestGapStart = -1, bestGapLen = 0;
        int curStart = -1, curLen = 0;
        for (int x = leftMost + 2; x <= rightMost - 2; x++)
        {
            if (g[probeY, x].A <= 128)
            {
                if (curStart < 0) { curStart = x; curLen = 1; }
                else curLen++;
                if (curLen > bestGapLen) { bestGapLen = curLen; bestGapStart = curStart; }
            }
            else
            {
                curStart = -1; curLen = 0;
            }
        }
        if (bestGapLen >= 1) return bestGapStart + bestGapLen / 2;
        return (leftMost + rightMost) / 2;
    }

    // Find rightmost weapon muzzle point in upper-mid body
    private static void FindMuzzle(Color[,] g, int w, int h, int minY, int maxY, out int mx, out int my)
    {
        int yStart = minY + (int)((maxY - minY) * 0.18);
        int yEnd = minY + (int)((maxY - minY) * 0.68);
        mx = -1; my = (yStart + yEnd) / 2;
        int sumY = 0, cnt = 0;
        for (int y = yStart; y <= yEnd; y++)
            for (int x = 0; x < w; x++)
                if (g[y, x].A > 128 && x > mx) mx = x;

        for (int y = yStart; y <= yEnd; y++)
            if (mx >= 0 && g[y, mx].A > 128) { sumY += y; cnt++; }
            else if (mx > 0 && g[y, mx - 1].A > 128) { sumY += y; cnt++; }
        if (cnt > 0) my = sumY / cnt;
    }

    public static void BakeAll(string srcPath, string outDir, string prefix, string flashKind, bool includeThrow)
    {
        int w, h;
        Color[,] src = LoadGrid(srcPath, out w, out h);
        int minX, maxX, minY, maxY;
        FindBounds(src, w, h, out minX, out maxX, out minY, out maxY);
        int charH = maxY - minY + 1;
        int hipY = minY + (int)Math.Round(charH * 0.66);
        int legMidX = FindLegSplitX(src, w, h, hipY, maxY);

        // 1 & 2. WALK1 & WALK2 — crisp anatomical stride (left leg forward vs right leg forward!)
        for (int phase = 1; phase <= 2; phase++)
        {
            Color[,] dst = new Color[h, w];
            int dir = (phase == 1) ? 1 : -1;
            int upperBounceY = -1;
            int upperShiftX = (phase == 1) ? 1 : 0;

            // Draw legs first (with shear & slight boot lift)
            for (int y = hipY; y < h; y++)
            {
                double t = Math.Min(1.0, (double)(y - hipY) / Math.Max(1, maxY - hipY));
                for (int x = 0; x < w; x++)
                {
                    Color c = src[y, x];
                    if (c.A <= 128) continue;
                    bool isLeftLeg = x < legMidX;
                    int swingDir = isLeftLeg ? dir : -dir;
                    int dx = (int)Math.Round(swingDir * t * 4.2);
                    int lift = (swingDir < 0 && t > 0.45) ? -2 : (swingDir > 0 && t > 0.7 ? -1 : 0);
                    SetSafe(dst, w, h, x + dx, y + lift, c);
                    // Bridge 1px horizontal gap near knee/thigh
                    if (Math.Abs(dx) >= 2 && t < 0.6)
                        SetSafe(dst, w, h, x + dx - Math.Sign(dx), y + lift, c);
                }
            }

            // Draw upper body crisp on top (preserving exact helmet & weapon pixels!)
            for (int y = 0; y <= hipY + 1; y++)
            {
                for (int x = 0; x < w; x++)
                {
                    Color c = src[y, x];
                    if (c.A <= 128) continue;
                    int leanX = (y < minY + charH * 0.35) ? upperShiftX : 0;
                    SetSafe(dst, w, h, x + leanX, y + upperBounceY, c);
                }
            }

            SaveGrid(dst, w, h, System.IO.Path.Combine(outDir, prefix + "_walk" + phase + ".png"));
        }

        // 3. KNEEL — drop crisp 1:1 upper body down onto bent tactical legs (zero head squash!)
        {
            Color[,] dst = new Color[h, w];
            int dropY = (int)Math.Round(charH * 0.19); // ~11px lower profile!

            // Fold lower legs into crouched knee stance flush with bottom foot line (maxY)
            for (int y = hipY; y <= maxY; y++)
            {
                double t = (double)(y - hipY) / Math.Max(1, maxY - hipY);
                int ny = hipY + dropY + (int)Math.Round(t * (maxY - (hipY + dropY)));
                for (int x = 0; x < w; x++)
                {
                    Color c = src[y, x];
                    if (c.A <= 128) continue;
                    bool isBackLeg = x < legMidX;
                    int dx = isBackLeg ? (int)Math.Round(-2.5 * t) : (int)Math.Round(3.5 * Math.Sin(t * Math.PI * 0.7));
                    SetSafe(dst, w, h, x + dx, ny, c);
                    if (ny + 1 <= maxY) SetSafe(dst, w, h, x + dx, ny + 1, c);
                }
            }

            // Copy upper body down by dropY pixels completely intact (crisp 1:1 pixels!)
            for (int y = 0; y <= hipY + 2; y++)
            {
                for (int x = 0; x < w; x++)
                {
                    Color c = src[y, x];
                    if (c.A <= 128) continue;
                    SetSafe(dst, w, h, x + 1, y + dropY, c);
                }
            }

            SaveGrid(dst, w, h, System.IO.Path.Combine(outDir, prefix + "_kneel.png"));
        }

        // 4. SHOOT — braced firing recoil + bespoke crisp pixel muzzle flash at weapon barrel!
        {
            Color[,] dst = new Color[h, w];
            // Legs planted firmly
            for (int y = hipY; y < h; y++)
                for (int x = 0; x < w; x++)
                    if (src[y, x].A > 128) SetSafe(dst, w, h, x - 1, y, src[y, x]);

            // Upper torso kicks back -2px into recoil
            for (int y = 0; y <= hipY + 1; y++)
                for (int x = 0; x < w; x++)
                    if (src[y, x].A > 128) SetSafe(dst, w, h, x - 2, y, src[y, x]);

            // Draw pixel-art muzzle flash at barrel tip!
            int mx, my;
            FindMuzzle(dst, w, h, minY, maxY, out mx, out my);
            if (mx >= 0)
            {
                Color core = Color.FromArgb(255, 255, 255, 235);
                Color mid = Color.FromArgb(255, 255, 215, 70);
                Color outer = Color.FromArgb(255, 255, 110, 25);
                int reach = 7;

                if (flashKind == "laser")
                {
                    core = Color.FromArgb(255, 255, 240, 240);
                    mid = Color.FromArgb(255, 255, 75, 75);
                    outer = Color.FromArgb(255, 210, 20, 45);
                    reach = 8;
                }
                else if (flashKind == "plasma")
                {
                    core = Color.FromArgb(255, 235, 255, 240);
                    mid = Color.FromArgb(255, 75, 255, 130);
                    outer = Color.FromArgb(255, 18, 195, 85);
                    reach = 8;
                }
                else if (flashKind == "heavy")
                {
                    reach = 9;
                }

                // Starburst flash pixels extending right from barrel tip
                for (int dx = 0; dx <= reach; dx++)
                {
                    int fx = Math.Min(w - 1, mx + dx);
                    int spread = (dx <= 2) ? 3 : (dx <= 5 ? 2 : 1);
                    for (int dy = -spread; dy <= spread; dy++)
                    {
                        int fy = my + dy;
                        if (Math.Abs(dy) == spread && dx > 1 && (dx + dy) % 2 != 0) continue;
                        Color fc = (dx <= 2 && Math.Abs(dy) <= 1) ? core : (dx <= 4 && Math.Abs(dy) <= 1) ? mid : outer;
                        SetSafe(dst, w, h, fx, fy, fc);
                    }
                }
                // Vertical flare spikes at muzzle root
                for (int dy = -5; dy <= 5; dy++)
                {
                    if (Math.Abs(dy) >= 4) SetSafe(dst, w, h, Math.Min(w - 1, mx + 1), my + dy, outer);
                    else if (Math.Abs(dy) >= 2) SetSafe(dst, w, h, Math.Min(w - 1, mx + 1), my + dy, mid);
                }
            }

            SaveGrid(dst, w, h, System.IO.Path.Combine(outDir, prefix + "_shoot.png"));
        }

        // 5. THROW — grenade throwing action pose for X-COM soldiers!
        if (includeThrow)
        {
            Color[,] dst = new Color[h, w];
            // Step forward slightly
            for (int y = hipY; y < h; y++)
            {
                double t = Math.Min(1.0, (double)(y - hipY) / Math.Max(1, maxY - hipY));
                for (int x = 0; x < w; x++)
                {
                    Color c = src[y, x];
                    if (c.A <= 128) continue;
                    int dx = (x < legMidX) ? (int)Math.Round(-2 * t) : (int)Math.Round(2 * t);
                    SetSafe(dst, w, h, x + dx, y, c);
                }
            }
            for (int y = 0; y <= hipY + 1; y++)
                for (int x = 0; x < w; x++)
                    if (src[y, x].A > 128) SetSafe(dst, w, h, x + 1, y - 1, src[y, x]);

            // Draw raised throwing hand + crisp green Frag Grenade above right shoulder!
            int gx = Math.Min(w - 6, maxX - 5);
            int gy = Math.Max(3, minY + 3);
            Color dark = Color.FromArgb(255, 16, 20, 26);
            Color grenDark = Color.FromArgb(255, 42, 128, 56);
            Color grenHi = Color.FromArgb(255, 120, 230, 120);
            Color pinCol = Color.FromArgb(255, 255, 215, 70);

            // Little pixel arm arc + grenade orb (6x6)
            for (int dy = -2; dy <= 3; dy++)
            {
                for (int dx = -2; dx <= 3; dx++)
                {
                    if (Math.Abs(dx) == 3 && Math.Abs(dy) == 3) continue;
                    bool edge = (dx == -2 || dx == 3 || dy == -2 || dy == 3);
                    Color gc = edge ? dark : (dx <= 0 && dy <= 0) ? grenHi : grenDark;
                    SetSafe(dst, w, h, gx + dx, gy + dy, gc);
                }
            }
            // Gold grenade pin on top
            SetSafe(dst, w, h, gx, gy - 3, pinCol);
            SetSafe(dst, w, h, gx + 1, gy - 3, pinCol);

            SaveGrid(dst, w, h, System.IO.Path.Combine(outDir, prefix + "_throw.png"));
        }
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

$units = @(
    @{ prefix = "sol_1"; flash = "rifle"; throw = $true },
    @{ prefix = "sol_2"; flash = "heavy"; throw = $true },
    @{ prefix = "sol_3"; flash = "laser"; throw = $true },
    @{ prefix = "sol_4"; flash = "rifle"; throw = $true },
    @{ prefix = "sectoid"; flash = "plasma"; throw = $false },
    @{ prefix = "sectoid_leader"; flash = "plasma"; throw = $false }
)

foreach ($u in $units) {
    $src = Join-Path $SpritesDir "$($u.prefix).png"
    [PixelAnimBaker]::BakeAll($src, $SpritesDir, $u.prefix, $u.flash, $u.throw)
    Write-Output "Baked animations for $($u.prefix)"
}
