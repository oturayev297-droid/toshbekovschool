import { PDFDocument, rgb } from "pdf-lib";
import { DiagramSpecSchema } from "@toshbekov/shared";
import { describe, expect, it } from "vitest";
import { checkSpec } from "../src/ai/diagram/check";
import { compileExpr } from "../src/ai/diagram/expr";
import { cropPage, renderPage } from "../src/ai/diagram/pdf-crop";
import { rasterizeSvg } from "../src/ai/diagram/raster";
import {
  labelRuns,
  planePoints,
  pickObliqueAngle,
  renderSpec,
  segmentVisible,
  solidModel,
} from "../src/ai/diagram/render";
import { sanitizeSvg } from "../src/ai/diagram/sanitize";
import { labelsMatch, pointLetters } from "../src/modules/tests/ai-diagrams";
import { imageInfo } from "../src/lib/image-info";

/** Chizma yadrosi (bazasiz): ifoda, tozalash, geometriya, ko'rinmas qirralar, rasterlash */

const spec = (v: unknown) => DiagramSpecSchema.parse(v);

describe("Ifoda (eval'siz)", () => {
  it("formulalar to'g'ri hisoblanadi", () => {
    const at = (e: string, x: number) => compileExpr(e)!(x);
    expect(at("x^2-2x-3", 3)).toBe(0);
    expect(at("x^2-2*x-3", -1)).toBe(0);
    expect(at("|x^2-1|", 0)).toBe(1);
    expect(at("abs(x^2-4)", 3)).toBe(5);
    expect(at("2x+1", 2)).toBe(5);
    expect(at("(x-1)(x+1)", 3)).toBe(8);
    expect(at("sqrt(x)", 9)).toBe(3);
    expect(at("log(2, x)", 8)).toBeCloseTo(3);
    expect(at("sin(pi/2)", 0)).toBeCloseTo(1);
    expect(at("x²−1", 2)).toBe(3);
    expect(at("\\frac{1}{x}", 4)).toBe(0.25);
    expect(at("y = -x^2", 2)).toBe(-4);
    expect(at("x^(1/3)", -8)).toBeCloseTo(-2);
    expect(Number.isNaN(at("sqrt(x)", -1))).toBe(true);
  });
  it("kod yoki noma'lum nom — rad etiladi", () => {
    for (const bad of [
      "process.exit()",
      "constructor",
      "x; alert(1)",
      "require('fs')",
      "a+b",
      "",
      "x^",
    ])
      expect(compileExpr(bad)).toBeNull();
  });
});

describe("SVG tozalash", () => {
  it("script, on*, havola, foreignObject, image, style url() olib tashlanadi; ruxsat etilgani qoladi", () => {
    const dirty = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50" onload="alert(1)">
      <script>alert(1)</script>
      <foreignObject><div>x</div></foreignObject>
      <image href="http://evil/x.png"/>
      <a href="javascript:alert(1)"><text x="1" y="1">a</text></a>
      <defs><clipPath id="c"><rect width="10" height="10"/></clipPath></defs>
      <g clip-path="url(#c)"><line x1="0" y1="0" x2="10" y2="10" stroke="#000" onclick="x()"/></g>
      <rect width="5" height="5" fill="url(http://evil/p)" style="stroke: red; fill: none; behavior: url(x.htc)"/>
      <text x="5" y="20" font-family="Comic Sans">A<tspan font-style="italic">1</tspan></text>
    </svg>`;
    const out = sanitizeSvg(dirty)!;
    expect(out).toBeTruthy();
    expect(out).not.toMatch(
      /script|onload|onclick|foreignObject|<image|href|javascript|evil|behavior/i,
    );
    expect(out).toContain('clip-path="url(#c)"');
    expect(out).toContain('stroke="red"');
    expect(out).toContain('fill="none"');
    expect(out).toContain('font-family="DejaVu Sans"');
    expect(out).toContain("<tspan");
  });
  it("DOCTYPE/ENTITY, buzilgan XML, svg bo'lmagan ildiz — rad etiladi", () => {
    expect(sanitizeSvg(`<!DOCTYPE svg [<!ENTITY x "y">]><svg viewBox="0 0 1 1"/>`)).toBeNull();
    expect(sanitizeSvg(`<svg viewBox="0 0 1 1"><g></svg>`)).toBeNull();
    expect(sanitizeSvg(`<html><svg viewBox="0 0 1 1"/></html>`)).toBeNull();
    expect(sanitizeSvg(`<svg width="0" height="0"/>`)).toBeNull();
  });
});

describe("Geometriya", () => {
  it("yasashlar: ichki aylana markazi, urinish nuqtasi, o'rta nuqta, perpendikulyar asosi", () => {
    const pts = planePoints(
      spec({
        kind: "plane",
        plane: {
          points: [
            { name: "C", x: 0, y: 0 },
            { name: "A", x: 0, y: 3 },
            { name: "B", x: 4, y: 0 },
            { name: "I", of: "incenter", refs: ["A", "B", "C"] },
            { name: "T", of: "touch", refs: ["A", "B", "C"] },
            { name: "M", of: "midpoint", refs: ["A", "B"] },
            { name: "H", of: "foot", refs: ["C", "A", "B"] },
          ],
        },
      }).plane!,
    );
    expect(pts.get("I")).toMatchObject({ x: expect.closeTo(1), y: expect.closeTo(1) });
    // 3-4-5 uchburchak: AT = p − BC = 6 − 4 = 2
    const T = pts.get("T")!;
    expect(Math.hypot(T.x - 0, T.y - 3)).toBeCloseTo(2);
    expect(pts.get("M")).toMatchObject({ x: 2, y: 1.5 });
    const H = pts.get("H")!;
    expect(Math.hypot(H.x, H.y)).toBeCloseTo(12 / 5); // balandlik = ab/c
  });

  it("parallelepiped: yashirin qirralar — orqa-pastki uchdagi 3 ta; fazoviy diagonal punktir", () => {
    const sd = spec({
      kind: "solid",
      solid: {
        type: "prism",
        base: [
          { name: "A", x: 0, z: 0 },
          { name: "B", x: 6, z: 0 },
          { name: "C", x: 6, z: 8 },
          { name: "D", x: 0, z: 8 },
        ],
        top: ["A1", "B1", "C1", "D1"],
        height: 10,
      },
    }).solid!;
    const { pts, faces, edges } = solidModel(sd);
    expect(edges).toHaveLength(12);
    const hidden = edges.filter(
      ([a, b]) => !faces.some((f) => f.visible && f.ids.includes(a) && f.ids.includes(b)),
    );
    expect(hidden).toHaveLength(3);
    expect(hidden.every((e) => e.includes("D"))).toBe(true);
    const P = (n: string) => pts.get(n)!;
    expect(segmentVisible(P("A"), P("C1"), faces, pts)).toBe(false); // fazoviy diagonal
    expect(segmentVisible(P("A"), P("C"), faces, pts)).toBe(false); // pastki asos (ko'rinmaydi)
    expect(segmentVisible(P("A1"), P("C1"), faces, pts)).toBe(true); // yuqori asos
    expect(segmentVisible(P("A"), P("B1"), faces, pts)).toBe(true); // old yoq
  });

  it("piramida: SD, AD, DC yashirin; balandlik SO punktir", () => {
    const sd = spec({
      kind: "solid",
      solid: {
        type: "pyramid",
        base: [
          { name: "A", x: 0, z: 0 },
          { name: "B", x: 8, z: 0 },
          { name: "C", x: 8, z: 8 },
          { name: "D", x: 0, z: 8 },
        ],
        apex: { name: "S" },
        height: 6,
        points: [{ name: "O", of: "center", refs: ["A", "B", "C", "D"] }],
      },
    }).solid!;
    const { pts, faces, edges } = solidModel(sd);
    const hidden = edges
      .filter(([a, b]) => !faces.some((f) => f.visible && f.ids.includes(a) && f.ids.includes(b)))
      .map((e) => [...e].sort().join(""));
    expect(hidden.sort()).toEqual(["AD", "CD", "DS"]);
    expect(segmentVisible(pts.get("S")!, pts.get("O")!, faces, pts)).toBe(false);
  });

  it("yorliqlar: O1 → O₁ (pastki indeks, italik harf), x^2 → yuqori indeks", () => {
    expect(labelRuns("O1")).toEqual([
      { t: "O", italic: true, mode: 0 },
      { t: "1", italic: false, mode: 1 },
    ]);
    const r = labelRuns("y=x^2");
    expect(r.find((x) => x.t === "2")?.mode).toBe(-1);
    expect(r.find((x) => x.t === "y")?.italic).toBe(true);
  });
});

describe("Moslik tekshiruvi", () => {
  const tri = (ax: number, by: number) =>
    spec({
      kind: "plane",
      plane: {
        points: [
          { name: "C", x: 0, y: 0 },
          { name: "A", x: 0, y: by },
          { name: "B", x: ax, y: 0 },
          { name: "T", of: "touch", refs: ["A", "B", "C"] },
        ],
        polygons: [{ points: ["A", "B", "C"] }],
        segments: [
          { from: "A", to: "T", label: "2" },
          { from: "T", to: "B", label: "3" },
        ],
        angles: [{ at: "C", from: "A", to: "B", right: true }],
      },
    });
  it("yorliqlar uzunliklarga mutanosib bo'lmasa — muammo; to'g'ri hisoblangani — o'tadi", () => {
    expect(checkSpec(tri(4, 3))).toEqual([]);
    expect(checkSpec(tri(3, 4))[0]).toMatch(/mutanosib emas/);
  });
  it("to'g'ri burchak belgisi va burchak yorlig'i tekshiriladi", () => {
    const s = spec({
      kind: "plane",
      plane: {
        points: [
          { name: "A", x: 0, y: 0 },
          { name: "B", x: 4, y: 0 },
          { name: "C", x: 1, y: 3 },
        ],
        angles: [
          { at: "A", from: "B", to: "C", right: true },
          { at: "B", from: "A", to: "C", label: "45°" },
        ],
      },
    });
    const issues = checkSpec(s);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatch(/to'g'ri burchak/);
  });
  it("parallelepiped qirralari 6, 8, 24 — o'tadi; 24 o'rniga 12 balandlik — muammo", () => {
    const box = (h: number) =>
      spec({
        kind: "solid",
        solid: {
          type: "prism",
          base: [
            { name: "A", x: 0, z: 0 },
            { name: "B", x: 6, z: 0 },
            { name: "C", x: 6, z: 8 },
            { name: "D", x: 0, z: 8 },
          ],
          top: ["A1", "B1", "C1", "D1"],
          height: h,
          edgeLabels: [
            { from: "A", to: "B", label: "6" },
            { from: "B", to: "C", label: "8" },
            { from: "C", to: "C1", label: "24" },
          ],
        },
      });
    expect(checkSpec(box(24))).toEqual([]);
    expect(checkSpec(box(12))).toHaveLength(1);
  });
});

describe("Chizish va rasm", () => {
  it("grafik, planimetriya, 3D, silindr: SVG tozalashdan o'tadi va 1600 px PNG bo'ladi", () => {
    const all = [
      {
        kind: "graph",
        graph: {
          xMin: -0.5,
          xMax: 2.6,
          yMin: -0.5,
          yMax: 3.6,
          curves: [{ expr: "|x^2-1|", label: "y=|x^2-1|" }],
          shade: { curve: 0, from: 0, to: 2 },
          points: [{ x: 1, curve: 0, label: "1" }],
        },
      },
      {
        kind: "plane",
        plane: {
          regular: { names: ["A", "B", "C", "D", "E", "F"], r: 4 },
          points: [{ name: "O", x: 0, y: 0 }],
          polygons: [{ points: ["A", "B", "C", "D", "E", "F"] }],
        },
      },
      {
        kind: "solid",
        solid: {
          type: "cylinder",
          radius: 3,
          height: 7,
          points: [
            { name: "O", x: 0, y: 0, z: 0 },
            { name: "O1", x: 0, y: 7, z: 0 },
          ],
          segments: [{ from: "O", to: "O1" }],
        },
      },
    ];
    for (const v of all) {
      const svg = renderSpec(spec(v));
      expect(sanitizeSvg(svg)).toBeTruthy();
      const r = rasterizeSvg(svg)!;
      expect(r.width).toBe(1600);
      expect(imageInfo(r.png)?.mime).toBe("image/png");
      expect(r.png.length).toBeLessThan(2 * 1024 * 1024);
    }
  });
  it("grafik egri chizig'i formuladan: y=x^2 uchun yo'l nuqtalari parabolada", () => {
    const svg = renderSpec(
      spec({
        kind: "graph",
        graph: { xMin: -2, xMax: 2, yMin: -1, yMax: 4, curves: [{ expr: "x^2" }] },
      }),
    );
    const d = /<path d="([^"]+)" fill="none" stroke="#03265C"/.exec(svg)![1]!;
    const pts = [...d.matchAll(/[ML]([\d.]+),([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(pts.length).toBeGreaterThan(800);
    // ekran koordinatasidan qaytarib, y = x² tekshiriladi (masshtab chegaradan)
    const [x0, y0] = pts[0]!;
    const [xm, ym] = pts[Math.floor(pts.length / 2)]!;
    const sx = (xm! - x0!) / 2; // x: −2 → 0
    const sy = (ym! - y0!) / 4; // y: 4 → 0 (ekranda pastga)
    for (const [px, py] of pts.filter((_, i) => i % 97 === 0)) {
      const x = (px! - xm!) / sx;
      const y = (ym! - py!) / sy;
      expect(y).toBeCloseTo(x * x, 1);
    }
  });
  it("PDF sahifasidan kesish: o'lcham va ishonchsiz hudud", async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 600]);
    page.drawRectangle({
      x: 100,
      y: 300,
      width: 200,
      height: 150,
      borderColor: rgb(0, 0, 0),
      borderWidth: 2,
    });
    page.drawText("Muallif", { x: 20, y: 20, size: 10 });
    const pdf = Buffer.from(await doc.save());
    const full = await renderPage(pdf, 1);
    expect(full?.height).toBeGreaterThan(900);
    const c = await cropPage(pdf, 1, [200, 200, 550, 800]);
    expect(c).not.toBeNull();
    expect(imageInfo(c!.png)?.mime).toBe("image/png");
    expect(c!.width).toBeGreaterThan(1000);
    expect(await cropPage(pdf, 1, [0, 0, 1000, 1000])).toBeNull(); // butun sahifa — ishonchsiz
    expect(await cropPage(pdf, 1, [10, 10, 20, 20])).toBeNull(); // juda kichik
    expect(await cropPage(pdf, 5, [200, 200, 550, 800])).toBeNull(); // sahifa yo'q
  });
});

describe("Proyeksiya burchagi va kesish himoyasi", () => {
  it("kubda 45° da A, D, B₁, C₁ bir chiziqda — boshqa burchak tanlanadi; to'g'ri burchakli qutida 45°", () => {
    const box = (a: number, b: number, h: number) =>
      spec({
        kind: "solid",
        solid: {
          type: "prism",
          base: [
            { name: "A", x: 0, z: 0 },
            { name: "B", x: a, z: 0 },
            { name: "C", x: a, z: b },
            { name: "D", x: 0, z: b },
          ],
          top: ["A1", "B1", "C1", "D1"],
          height: h,
          segments: [{ from: "A", to: "C1" }],
        },
      }).solid!;
    expect(pickObliqueAngle(box(2, 1, 2))).not.toBe(45);
    expect(pickObliqueAngle(box(4, 4, 4))).not.toBe(45);
    expect(pickObliqueAngle(box(6, 8, 10))).toBe(45);
  });
  it("PDF kesmasi: chizma harflari savolga mos bo'lmasa rad etiladi", () => {
    const t =
      "$ABC$ uchburchakda $AB = 5$, $AC = 6$. $A$ uchidan tushirilgan $AM$ medianani toping.";
    expect([...pointLetters(t)].sort()).toEqual(["A", "B", "C", "M"]);
    expect(labelsMatch(t, ["A", "B", "C", "M"])).toBe(true);
    expect(labelsMatch(t, ["O1", "O2", "T"])).toBe(false);
    expect(labelsMatch(t, [])).toBe(false);
    expect(labelsMatch("$\\int_0^2 x^2 dx$ ni hisoblang", [])).toBe(true);
  });
});

describe("Uchburchak tomonlari va ifoda koordinatalari", () => {
  it("triangle 5-7-6: tomonlar aniq; mediana yorlig'i tekshiruvdan o'tadi", () => {
    const s = spec({
      kind: "plane",
      plane: {
        triangle: { names: ["A", "B", "C"], ab: 5, bc: 7, ca: 6 },
        points: [{ name: "M", of: "midpoint", refs: ["B", "C"] }],
        segments: [
          { from: "A", to: "M" },
          { from: "A", to: "B", label: "5" },
          { from: "A", to: "C", label: "6" },
        ],
      },
    });
    const p = planePoints(s.plane!);
    const d = (u: string, v: string) =>
      Math.hypot(p.get(u)!.x - p.get(v)!.x, p.get(u)!.y - p.get(v)!.y);
    expect(d("B", "C")).toBeCloseTo(7);
    expect(d("A", "C")).toBeCloseTo(6);
    expect(checkSpec(s)).toEqual([]);
    // ko'pburchak yozilmasa ham uchburchak va A, B, C harflari chiziladi
    const svg = renderSpec(s);
    expect(svg).toContain("<polygon");
    for (const n of ["A", "B", "C", "M"]) expect(svg).toMatch(new RegExp(`>${n}<`));
    expect(() =>
      planePoints(
        spec({
          kind: "plane",
          plane: { triangle: { names: ["A", "B", "C"], ab: 1, bc: 2, ca: 5 } },
        }).plane!,
      ),
    ).toThrow();
  });
  it("ifoda koordinata: ichki aylana AT=3, TB=4 aniq chiziladi", () => {
    const r = "(-7+sqrt(97))/2";
    const s = spec({
      kind: "plane",
      plane: {
        points: [
          { name: "C", x: 0, y: 0 },
          { name: "A", x: 0, y: `${r}+3` },
          { name: "B", x: `${r}+4`, y: 0 },
          { name: "T", of: "touch", refs: ["A", "B", "C"] },
        ],
        segments: [
          { from: "A", to: "T", label: "3" },
          { from: "T", to: "B", label: "4" },
        ],
        angles: [{ at: "C", from: "A", to: "B", right: true }],
      },
    });
    expect(checkSpec(s)).toEqual([]);
    expect(() =>
      planePoints(
        spec({ kind: "plane", plane: { points: [{ name: "A", x: "alert(1)", y: 0 }] } }).plane!,
      ),
    ).toThrow();
  });
});
