package fr.offline.manuelsurvie;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

// Lecture des caractères imprimés en points (jet d'encre, matrice 5 × 7) : dates limites et numéros de lot, que
// Tesseract lit mal (il voyait 2025 ou 2029 pour 2028). Les points sont repérés un à un, regroupés en caractères
// (points voisins), placés dans une grille de 5 × 7, puis comparés aux chiffres de cette grille.
// Rend une ligne par ligne de texte (« 04/2028 », « L13 02:13 »), « ? » pour un caractère non reconnu.
final class Matrice {
    private Matrice() { }

    private static final String[][] MODELES = {
        { "0", ".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###." },
        { "0", ".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###." },
        { "1", "..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###." },
        { "1", "..#..", ".##..", "#.#..", "..#..", "..#..", "..#..", "..#.." },
        { "1", "..#..", ".##..", "..#..", "..#..", "..#..", "..#..", "..#.." },
        { "2", ".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####" },
        { "2", ".###.", "#...#", "....#", "..##.", ".#...", "#....", "#####" },
        { "2", ".###.", "#...#", "....#", "...#.", "..#..", "#....", "#####" },
        { "3", "#####", "...#.", "..#..", "...#.", "....#", "#...#", ".###." },
        { "3", ".###.", "#...#", "....#", "..##.", "....#", "#...#", ".###." },
        { "4", "...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#." },
        { "4", "...#.", "..#..", ".#...", "#..#.", "#####", "...#.", "...#." },
        { "4", "..#..", ".#...", "#..#.", "#..#.", "#####", "...#.", "...#." },
        { "5", "#####", "#....", "####.", "....#", "....#", "#...#", ".###." },
        { "5", "#####", "#....", "#....", "####.", "....#", "#...#", ".###." },
        { "6", "..##.", ".#...", "#....", "####.", "#...#", "#...#", ".###." },
        { "6", ".###.", "#....", "#....", "####.", "#...#", "#...#", ".###." },
        { "7", "#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..." },
        { "7", "#####", "....#", "...#.", "...#.", "..#..", "..#..", "..#.." },
        { "8", ".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###." },
        { "9", ".###.", "#...#", "#...#", ".####", "....#", "...#.", ".##.." },
        { "9", ".###.", "#...#", "#...#", ".####", "....#", "....#", ".###." },
        { "L", "#....", "#....", "#....", "#....", "#....", "#....", "#####" },
    };
    private static final boolean[][][] GRILLES = new boolean[MODELES.length][7][5];
    static {
        for (int m = 0; m < MODELES.length; m++)
            for (int r = 0; r < 7; r++)
                for (int c = 0; c < 5; c++) GRILLES[m][r][c] = MODELES[m][r + 1].charAt(c) == '#';
    }

    private static final class Car {
        final List<double[]> pts = new ArrayList<>();
        double x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        void add(double[] p) {
            pts.add(p);
            x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]);
            y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
        }
        double cy() { return (y0 + y1) / 2; }
    }

    // gris : luminance 0 à 255, image w × h.
    static String lire(int[] gris, int w, int h) {
        double[][] pts = points(gris, w, h);
        // Trop de taches : ce n'est pas une zone de date (photo entière, texte dense).
        if (pts.length < 8 || pts.length > 700) return "";
        // Texte un peu tourné : plusieurs angles essayés, le plus lisible (le plus de chiffres reconnus) est gardé.
        String meilleur = "";
        int note = 0;
        for (int deg : new int[] { 0, -3, 3, -6, 6, -9, 9 }) {
            double a = Math.toRadians(deg), co = Math.cos(a), si = Math.sin(a);
            double[][] r = new double[pts.length][];
            for (int i = 0; i < pts.length; i++)
                r[i] = new double[] { (pts[i][0] - w / 2.0) * co - (pts[i][1] - h / 2.0) * si, (pts[i][0] - w / 2.0) * si + (pts[i][1] - h / 2.0) * co };
            String t = texte(r);
            int n = 0;
            for (char ch : t.toCharArray()) n += Character.isDigit(ch) ? 2 : ch == '?' ? -1 : 0;
            if (n > note) { note = n; meilleur = t; }
        }
        return meilleur;
    }

    private static String texte(double[][] pts) {
        int n = pts.length;
        // Pas de la grille : distance médiane au plus proche voisin.
        double[] proche = new double[n];
        for (int i = 0; i < n; i++) {
            double m = 1e18;
            for (int j = 0; j < n; j++) if (j != i) m = Math.min(m, d2(pts[i], pts[j]));
            proche[i] = Math.sqrt(m);
        }
        double p0 = mediane(proche);
        if (p0 < 2) return "";
        // Pas horizontal et vertical, souvent différents (buses alignées verticalement, défilement horizontal).
        double px = pas(pts, p0, true), py = pas(pts, p0, false), p = px;
        // Caractères : points reliés de proche en proche (moins de 1,6 pas, diagonales comprises).
        int[] grp = new int[n];
        Arrays.fill(grp, -1);
        List<Car> cars = new ArrayList<>();
        // Voisins : au plus un pas dans chaque direction (diagonale comprise) ; entre deux caractères, une colonne vide.
        double lx = 1.4 * px, ly = 1.6 * py;
        for (int i = 0; i < n; i++) {
            if (grp[i] >= 0) continue;
            Car c = new Car();
            int g = cars.size();
            cars.add(c);
            grp[i] = g;
            int[] pile = new int[n];
            int sp = 0;
            pile[sp++] = i;
            while (sp > 0) {
                int j = pile[--sp];
                c.add(pts[j]);
                for (int k = 0; k < n; k++)
                    if (grp[k] < 0 && Math.abs(pts[j][0] - pts[k][0]) < lx && Math.abs(pts[j][1] - pts[k][1]) < ly) { grp[k] = g; pile[sp++] = k; }
            }
        }
        // Lignes : caractères hauts (chiffres, 7 rangs) dont les centres sont proches.
        List<Car> grands = new ArrayList<>();
        for (Car c : cars) if (c.y1 - c.y0 > 4.5 * py && c.y1 - c.y0 < 8 * py && c.x1 - c.x0 < 6 * px) grands.add(c);
        grands.sort((a, b) -> Double.compare(a.cy(), b.cy()));
        List<List<Car>> lignes = new ArrayList<>();
        for (Car c : grands) {
            List<Car> der = lignes.isEmpty() ? null : lignes.get(lignes.size() - 1);
            if (der != null && Math.abs(der.get(der.size() - 1).cy() - c.cy()) < 3 * py) der.add(c);
            else { List<Car> l = new ArrayList<>(); l.add(c); lignes.add(l); }
        }
        StringBuilder out = new StringBuilder();
        for (List<Car> l : lignes) {
            if (l.size() < 2) continue;
            double[] hauts = new double[l.size()], bas = new double[l.size()];
            for (int i = 0; i < l.size(); i++) { hauts[i] = l.get(i).y0; bas[i] = l.get(i).y1; }
            double top = mediane(hauts), bot = mediane(bas);
            List<Car> mem = new ArrayList<>();
            for (Car c : cars) if (c.cy() >= top - 0.5 * py && c.cy() <= bot + 0.5 * py && c.y0 >= top - 1.5 * py && c.y1 <= bot + 1.5 * py) mem.add(c);
            mem.sort((a, b) -> Double.compare(a.x0, b.x0));
            StringBuilder s = new StringBuilder();
            double prev = Double.NaN;
            for (int i = 0; i < mem.size(); i++) {
                Car c = mem.get(i);
                if (!Double.isNaN(prev) && c.x0 - prev > 3.2 * p) s.append(' ');
                prev = Math.max(Double.isNaN(prev) ? -1e9 : prev, c.x1);
                s.append(signe(c, mem, px, py, bot));
            }
            String t = s.toString().replaceAll("\\.\\.", ":").replace("\u0000", "").trim();
            if (!t.isEmpty()) out.append(out.length() > 0 ? "\n" : "").append(t);
        }
        return out.toString();
    }

    // Un caractère : chiffre (grille 5 × 7) ou petit signe (/, -, : ou .).
    private static String signe(Car c, List<Car> mem, double p, double py, double bot) {
        double ch = c.y1 - c.y0, wd = c.x1 - c.x0;
        int k = c.pts.size();
        if (ch > 4.5 * py) return chiffre(c, p);
        if (k <= 2 && ch < 1.5 * py && wd < 1.5 * p) {
            // Deux points l'un au-dessus de l'autre (« : ») : le second est absorbé.
            for (int j = 0; j < mem.size(); j++) {
                Car o = mem.get(j);
                if (o != c && o.pts.size() <= 2 && Math.abs(o.x0 - c.x0) < 1.2 * p && Math.abs(o.cy() - c.cy()) > 1.5 * py && Math.abs(o.cy() - c.cy()) < 5 * py)
                    return o.cy() > c.cy() ? ":" : "\u0000";
            }
            return c.cy() > bot - 1.5 * py ? "." : "";
        }
        if (wd > 1.5 * p && ch < 1.5 * py) return "-";
        if (k >= 3 && ch > 1.5 * py && wd > 1.5 * p) {
            double r = correlation(c.pts);
            if (r < -0.7) return "/";
        }
        return "?";
    }

    // Grille du caractère comparée à chaque modèle : colonnes au pas (décalées pour un caractère étroit comme « 1 ») ou
    // réparties sur sa largeur (police plus étroite que 5 colonnes, inclinaison).
    private static String chiffre(Car c, double p) {
        double ch = c.y1 - c.y0, wd = c.x1 - c.x0;
        int ncol = (int) Math.round(wd / p) + 1;
        String meilleur = "?";
        int erreurs = 99;
        List<boolean[][]> grilles = new ArrayList<>();
        // Caractère penché (police italique, téléphone de biais) : redressé de plusieurs façons, la meilleure est gardée.
        for (double pente : new double[] { 0, -0.12, 0.12, -0.25, 0.25 }) {
            Car d = new Car();
            double cy = (c.y0 + c.y1) / 2;
            for (double[] pt : c.pts) d.add(new double[] { pt[0] - pente * (pt[1] - cy), pt[1] });
            double dw = d.x1 - d.x0;
            int nc = (int) Math.round(dw / p) + 1;
            for (int sh = 0; sh <= Math.max(0, 5 - Math.min(nc, 5)); sh++) grilles.add(grille(d, ch, p, sh));
            if (nc >= 3) grilles.add(grille(d, ch, dw / 4, 0));
        }
        for (boolean[][] g : grilles) {
            if (g == null) continue;
            for (int m = 0; m < GRILLES.length; m++) {
                int e = 0;
                for (int r = 0; r < 7; r++) for (int col = 0; col < 5; col++) if (g[r][col] != GRILLES[m][r][col]) e++;
                if (e < erreurs) { erreurs = e; meilleur = MODELES[m][0]; }
            }
        }
        return erreurs <= 5 ? meilleur : "?";
    }

    private static boolean[][] grille(Car c, double ch, double pasX, int sh) {
        boolean[][] g = new boolean[7][5];
        for (double[] pt : c.pts) {
            int r = (int) Math.round((pt[1] - c.y0) / (ch / 6)), col = (int) Math.round((pt[0] - c.x0) / pasX) + sh;
            if (col > 4 || r > 6) return null;
            g[r][col] = true;
        }
        return g;
    }

    // Points : taches sombres (plus que leur voisinage) de la taille d'un point ; une tache plus grande (points qui se
    // touchent, en trait ou en coude) est découpée en autant de points que sa surface en contient.
    private static double[][] points(int[] gris, int w, int h) {
        int rad = Math.max(4, w / 40);
        int[] moy = flou(gris, w, h, rad);
        boolean[] noir = new boolean[w * h];
        for (int i = 0; i < w * h; i++) noir[i] = gris[i] < moy[i] - 18;
        int[] lab = new int[w * h];
        int[] file = new int[w * h];
        List<int[]> taches = new ArrayList<>();
        List<Double> rondes = new ArrayList<>();
        int id = 0;
        for (int s = 0; s < w * h; s++) {
            if (!noir[s] || lab[s] != 0) continue;
            id++;
            int a = 0, b = 0;
            int minx = w, maxx = 0, miny = h, maxy = 0;
            file[b++] = s;
            lab[s] = id;
            while (a < b) {
                int q = file[a++], x = q % w, y = q / w;
                minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y);
                if (x > 0 && noir[q - 1] && lab[q - 1] == 0) { lab[q - 1] = id; file[b++] = q - 1; }
                if (x < w - 1 && noir[q + 1] && lab[q + 1] == 0) { lab[q + 1] = id; file[b++] = q + 1; }
                if (y > 0 && noir[q - w] && lab[q - w] == 0) { lab[q - w] = id; file[b++] = q - w; }
                if (y < h - 1 && noir[q + w] && lab[q + w] == 0) { lab[q + w] = id; file[b++] = q + w; }
            }
            int bw = maxx - minx + 1, bh = maxy - miny + 1;
            if (b < 6 || bw > w / 6 || bh > h / 3) continue;
            taches.add(Arrays.copyOf(file, b));
            if ((double) bw / bh >= 0.6 && (double) bw / bh <= 1.6 && b > 0.5 * bw * bh) rondes.add((double) b);
        }
        if (rondes.size() < 5) return new double[0][];
        double[] ra = new double[rondes.size()];
        for (int i = 0; i < ra.length; i++) ra[i] = rondes.get(i);
        double aire = mediane(ra);
        List<double[]> ok = new ArrayList<>();
        for (int[] t : taches) {
            if (t.length < aire * 0.35) continue;
            int k = (int) Math.max(1, Math.round(t.length / aire));
            if (k > 12) continue;
            ok.addAll(centres(t, w, k));
        }
        return ok.toArray(new double[0][]);
    }

    // k centres d'une tache (k-moyennes, départ réparti le long de son grand axe).
    private static List<double[]> centres(int[] px, int w, int k) {
        int n = px.length;
        double mx = 0, my = 0;
        for (int q : px) { mx += q % w; my += q / w; }
        mx /= n; my /= n;
        List<double[]> r = new ArrayList<>();
        if (k == 1) { r.add(new double[] { mx, my }); return r; }
        double sxx = 0, syy = 0, sxy = 0;
        for (int q : px) { double dx = q % w - mx, dy = q / w - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
        double ang = 0.5 * Math.atan2(2 * sxy, sxx - syy), ux = Math.cos(ang), uy = Math.sin(ang);
        double[] proj = new double[n];
        for (int i = 0; i < n; i++) proj[i] = (px[i] % w - mx) * ux + (px[i] / w - my) * uy;
        double[] tri = proj.clone();
        Arrays.sort(tri);
        double[][] c = new double[k][2];
        for (int j = 0; j < k; j++) {
            double t = tri[(int) Math.min(n - 1, (j + 0.5) * n / k)];
            c[j][0] = mx + t * ux; c[j][1] = my + t * uy;
        }
        int[] a = new int[n];
        for (int it = 0; it < 8; it++) {
            for (int i = 0; i < n; i++) {
                double x = px[i] % w, y = px[i] / w, m = 1e18;
                for (int j = 0; j < k; j++) { double d = (x - c[j][0]) * (x - c[j][0]) + (y - c[j][1]) * (y - c[j][1]); if (d < m) { m = d; a[i] = j; } }
            }
            double[][] s = new double[k][3];
            for (int i = 0; i < n; i++) { s[a[i]][0] += px[i] % w; s[a[i]][1] += px[i] / w; s[a[i]][2]++; }
            for (int j = 0; j < k; j++) if (s[j][2] > 0) { c[j][0] = s[j][0] / s[j][2]; c[j][1] = s[j][1] / s[j][2]; }
        }
        r.addAll(Arrays.asList(c));
        return r;
    }

    // Moyenne locale (carré de côté 2 rad + 1), par images intégrales.
    private static int[] flou(int[] g, int w, int h, int rad) {
        long[] s = new long[(w + 1) * (h + 1)];
        for (int y = 0; y < h; y++) {
            long l = 0;
            for (int x = 0; x < w; x++) { l += g[y * w + x]; s[(y + 1) * (w + 1) + x + 1] = s[y * (w + 1) + x + 1] + l; }
        }
        int[] o = new int[w * h];
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
            int x0 = Math.max(0, x - rad), x1 = Math.min(w, x + rad + 1), y0 = Math.max(0, y - rad), y1 = Math.min(h, y + rad + 1);
            long t = s[y1 * (w + 1) + x1] - s[y0 * (w + 1) + x1] - s[y1 * (w + 1) + x0] + s[y0 * (w + 1) + x0];
            o[y * w + x] = (int) (t / ((long) (x1 - x0) * (y1 - y0)));
        }
        return o;
    }

    // Pas dans une direction : distance médiane au voisin le plus proche de ce côté, presque aligné.
    private static double pas(double[][] pts, double p0, boolean horiz) {
        List<Double> v = new ArrayList<>();
        for (double[] a : pts) {
            double m = 1e18;
            for (double[] b : pts) {
                double d = horiz ? b[0] - a[0] : b[1] - a[1], e = Math.abs(horiz ? b[1] - a[1] : b[0] - a[0]);
                if (d > 0.4 * p0 && e < 0.45 * Math.max(d, p0) && d < m) m = d;
            }
            if (m < 3 * p0) v.add(m);
        }
        if (v.size() < 4) return p0;
        double[] t = new double[v.size()];
        for (int i = 0; i < t.length; i++) t[i] = v.get(i);
        // Bas de la distribution : beaucoup de points (traits verticaux) n'ont pas de voisin direct sur le côté.
        Arrays.sort(t);
        return t[(int) (t.length * 0.3)];
    }

    private static double correlation(List<double[]> pts) {
        double mx = 0, my = 0;
        for (double[] p : pts) { mx += p[0]; my += p[1]; }
        mx /= pts.size(); my /= pts.size();
        double sxy = 0, sxx = 0, syy = 0;
        for (double[] p : pts) { sxy += (p[0] - mx) * (p[1] - my); sxx += (p[0] - mx) * (p[0] - mx); syy += (p[1] - my) * (p[1] - my); }
        return sxx == 0 || syy == 0 ? 0 : sxy / Math.sqrt(sxx * syy);
    }

    private static double d2(double[] a, double[] b) {
        double dx = a[0] - b[0], dy = a[1] - b[1];
        return dx * dx + dy * dy;
    }

    private static double mediane(double[] v) {
        double[] c = v.clone();
        Arrays.sort(c);
        return c[c.length / 2];
    }
}
