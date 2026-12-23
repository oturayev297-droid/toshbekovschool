import { describe, expect, it } from "vitest";
import { renderTex } from "../src/lib/katex-render";
import { parseInline, parseMarkup } from "../src/lib/math-markup";

const ID = "123e4567-e89b-42d3-a456-426614174000";

describe("Belgilash parseri", () => {
  it("qator ichidagi va blok formulalar", () => {
    expect(parseInline("Agar $x^2=4$ bo'lsa")).toEqual([
      { kind: "text", text: "Agar " },
      { kind: "math", tex: "x^2=4" },
      { kind: "text", text: " bo'lsa" },
    ]);
    expect(parseMarkup("Hisoblang:\n$$\n\\int_0^1 x\\,dx\n$$")).toEqual([
      { kind: "para", lines: [[{ kind: "text", text: "Hisoblang:" }]] },
      { kind: "math", tex: "\\int_0^1 x\\,dx" },
    ]);
  });

  it("dollar belgisi: \\$ va yopilmagan/narx ko'rinishidagi $ — oddiy matn", () => {
    expect(parseInline("Narxi \\$5")).toEqual([{ kind: "text", text: "Narxi $5" }]);
    expect(parseInline("5$ va 10$ bor")).toEqual([{ kind: "text", text: "5$ va 10$ bor" }]);
    expect(parseInline("$ x$")).toEqual([{ kind: "text", text: "$ x$" }]);
  });

  it("jadval: sarlavha, ajratuvchi va formula ichidagi | (modul)", () => {
    const [b] = parseMarkup("| x | $|x|$ |\n|---|---|\n| -2 | 2 |");
    expect(b?.kind).toBe("table");
    if (b?.kind !== "table") return;
    expect(b.head?.length).toBe(2);
    expect(b.head?.[1]).toEqual([{ kind: "math", tex: "|x|" }]);
    expect(b.rows).toHaveLength(1);
  });

  it("chizma: faqat img:<uuid> sxemasi; tashqi manzil — oddiy matn", () => {
    expect(parseMarkup(`![Uchburchak](img:${ID}#1200x800)`)).toEqual([
      { kind: "image", id: ID, alt: "Uchburchak", width: 1200, height: 800 },
    ]);
    const ext = parseMarkup("![x](https://evil.example/a.png)");
    expect(ext[0]?.kind).toBe("para");
    const js = parseMarkup("![x](javascript:alert(1))");
    expect(JSON.stringify(js)).not.toContain('"image"');
  });

  it("HTML teglari matn sifatida qoladi (React escape qiladi)", () => {
    expect(parseInline("<script>alert(1)</script>")).toEqual([
      { kind: "text", text: "<script>alert(1)</script>" },
    ]);
  });
});

describe("KaTeX", () => {
  const formulas = [
    "\\frac{a+b}{c}",
    "\\sqrt{x}",
    "\\sqrt[3]{27}",
    "x^{2n}_{i}",
    "\\int_{0}^{\\pi} \\sin x\\,dx",
    "\\lim_{x\\to 0}\\frac{\\sin x}{x}",
    "\\sum_{k=1}^{n} k^2",
    "\\sin^2\\alpha+\\cos^2\\alpha=1",
    "\\tg x \\cdot \\ctg x = 1",
    "\\log_2 8 = 3, \\ln e = 1, \\lg 100 = 2",
    "\\begin{cases} x+y=5 \\\\ x-y=1 \\end{cases}",
    "\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}",
    "\\angle ABC = 90^\\circ",
    "A\\cup B,\\ A\\cap B,\\ A\\setminus B,\\ x\\in A",
    "AB\\perp CD,\\ a\\parallel b,\\ \\pi\\le 4\\ge 3",
  ];
  it.each(formulas)("%s — xatosiz chiqadi", (tex) => {
    const html = renderTex(tex, false);
    expect(html).toBeTruthy();
    expect(html).toContain("katex");
  });

  it("xato formula — null (sokin zaxira), sahifa buzilmaydi", () => {
    expect(renderTex("\\frac{1}{", false)).toBeNull();
    expect(renderTex("\\undefinedcommand", true)).toBeNull();
  });

  it("ruxsatsiz buyruqlar (\\href, \\url, \\includegraphics, \\html*) — zaxira ko'rinish", () => {
    for (const tex of [
      "\\href{javascript:alert(1)}{x}",
      "\\url{https://evil.example}",
      "\\includegraphics{https://evil.example/a.png}",
      "\\htmlId{x}{y}",
    ]) {
      expect(renderTex(tex, false)).toBeNull();
    }
  });
});
