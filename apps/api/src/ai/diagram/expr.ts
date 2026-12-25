/**
 * y = f(x) ifodasini XAVFSIZ hisoblash (eval yo'q): sonlar, x, + − · / ^, qavslar, |...|,
 * abs, sqrt, cbrt, sin, cos, tan, ln, lg, log(a, x), exp, pi, e. Yashirin ko'paytirish: 2x, 3(x+1), (x-1)(x+1).
 * Noto'g'ri ifoda — null (chizilmaydi).
 */
export type Fn = (x: number) => number;

type Tok =
  | { t: "num"; v: number }
  | { t: "id"; v: string }
  | { t: "op"; v: string }
  | { t: "("; v: "(" }
  | { t: ")"; v: ")" }
  | { t: "|"; v: "|" }
  | { t: ","; v: "," };

const FUNCS: Record<string, (...a: number[]) => number> = {
  abs: Math.abs,
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  tg: Math.tan,
  ctg: (v) => 1 / Math.tan(v),
  cot: (v) => 1 / Math.tan(v),
  arcsin: Math.asin,
  arccos: Math.acos,
  arctan: Math.atan,
  arctg: Math.atan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  ln: Math.log,
  lg: Math.log10,
  exp: Math.exp,
  sign: Math.sign,
  floor: Math.floor,
  log: (a, b) => (b === undefined ? Math.log10(a) : Math.log(b) / Math.log(a)),
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

/** AI yozuvi: x², −, ·, √, \cdot, \sqrt{...}, \frac{a}{b}, \left| ... */
function normalize(src: string): string {
  return src
    .replace(/^\s*(?:y|f\(x\))\s*=/i, "")
    .replace(/\$/g, "")
    .replace(/\\left|\\right/g, "")
    .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "(($1)/($2))")
    .replace(/\\sqrt\{([^{}]*)\}/g, "sqrt($1)")
    .replace(/\\(?:cdot|times)/g, "*")
    .replace(/\\(pi|sin|cos|tan|ln|lg|log|exp|operatorname)/g, "$1")
    .replace(/[{}]/g, (c) => (c === "{" ? "(" : ")"))
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/[−–—]/g, "-")
    .replace(/[·×∙]/g, "*")
    .replace(/÷/g, "/")
    .replace(/√/g, "sqrt")
    .replace(/π/g, "pi")
    .toLowerCase();
}

function lex(s: string): Tok[] | null {
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const n = /^(?:\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (n) {
      out.push({ t: "num", v: Number(n[0]) });
      i += n[0].length;
      continue;
    }
    const id = /^[a-z]+/.exec(s.slice(i));
    if (id) {
      // "xsin" kabi yopishgan yozuv: avval ma'lum funksiya/konstanta, keyin x
      let w = id[0];
      while (w.length) {
        const known = Object.keys(FUNCS)
          .concat(Object.keys(CONSTS), ["x"])
          .filter((k) => w.startsWith(k))
          .sort((a, b) => b.length - a.length)[0];
        if (!known) return null;
        out.push({ t: "id", v: known });
        w = w.slice(known.length);
      }
      i += id[0].length;
      continue;
    }
    if ("+-*/^".includes(c)) out.push({ t: "op", v: c });
    else if (c === "(" || c === "[") out.push({ t: "(", v: "(" });
    else if (c === ")" || c === "]") out.push({ t: ")", v: ")" });
    else if (c === "|") out.push({ t: "|", v: "|" });
    else if (c === ",") out.push({ t: ",", v: "," });
    else return null;
    i++;
  }
  return out;
}

type Node = (x: number) => number;

/** Rekursiv tushuvchi tahlil: expr → term (+|-) ; term → unary (*|/|yashirin) ; unary → -? power ; power → atom (^ unary)? */
function parse(toks: Tok[]): Node | null {
  let p = 0;
  const peek = () => toks[p];
  let depth = 0;

  function expr(stopAtBar: boolean): Node {
    let left = term(stopAtBar);
    for (;;) {
      const k = peek();
      if (k?.t === "op" && (k.v === "+" || k.v === "-")) {
        p++;
        const r = term(stopAtBar);
        const l = left;
        left = k.v === "+" ? (x) => l(x) + r(x) : (x) => l(x) - r(x);
      } else return left;
    }
  }

  function startsAtom(k: Tok | undefined, stopAtBar: boolean) {
    if (!k) return false;
    if (k.t === "num" || k.t === "id" || k.t === "(") return true;
    return k.t === "|" && !stopAtBar;
  }

  function term(stopAtBar: boolean): Node {
    let left = unary(stopAtBar);
    for (;;) {
      const k = peek();
      if (k?.t === "op" && (k.v === "*" || k.v === "/")) {
        p++;
        const r = unary(stopAtBar);
        const l = left;
        left = k.v === "*" ? (x) => l(x) * r(x) : (x) => l(x) / r(x);
      } else if (startsAtom(k, stopAtBar)) {
        // yashirin ko'paytirish: 2x, 3(x+1), (x-1)(x+1), 2|x|
        const r = power(stopAtBar);
        const l = left;
        left = (x) => l(x) * r(x);
      } else return left;
    }
  }

  function unary(stopAtBar: boolean): Node {
    const k = peek();
    if (k?.t === "op" && (k.v === "-" || k.v === "+")) {
      p++;
      const r = unary(stopAtBar);
      return k.v === "-" ? (x) => -r(x) : r;
    }
    return power(stopAtBar);
  }

  function power(stopAtBar: boolean): Node {
    const base = atom(stopAtBar);
    const k = peek();
    if (k?.t === "op" && k.v === "^") {
      p++;
      const ex = unary(stopAtBar);
      return (x) => {
        const b = base(x);
        const e = ex(x);
        // manfiy son kasr darajada: toq maxrajli ildiz (x^(1/3))
        if (b < 0 && !Number.isInteger(e)) {
          const inv = 1 / e;
          if (
            Number.isInteger(Math.round(inv)) &&
            Math.abs(inv - Math.round(inv)) < 1e-9 &&
            Math.round(inv) % 2
          )
            return -Math.pow(-b, e);
        }
        return Math.pow(b, e);
      };
    }
    return base;
  }

  function atom(stopAtBar: boolean): Node {
    if (++depth > 60) throw new Error("deep");
    try {
      const k = toks[p++];
      if (!k) throw new Error("end");
      if (k.t === "num") return () => k.v;
      if (k.t === "(") {
        const e = expr(false);
        if (toks[p++]?.t !== ")") throw new Error(")");
        return e;
      }
      if (k.t === "|") {
        if (stopAtBar) throw new Error("|");
        const e = expr(true);
        if (toks[p++]?.t !== "|") throw new Error("|");
        return (x) => Math.abs(e(x));
      }
      if (k.t === "id") {
        if (k.v === "x") return (x) => x;
        if (k.v in CONSTS) {
          const v = CONSTS[k.v]!;
          return () => v;
        }
        const f = FUNCS[k.v];
        if (!f) throw new Error("id");
        // sin^2(x)
        let pow: Node | null = null;
        if (peek()?.t === "op" && peek()!.v === "^") {
          p++;
          pow = atom(stopAtBar);
        }
        let args: Node[];
        if (peek()?.t === "(") {
          p++;
          args = [expr(false)];
          while (peek()?.t === ",") {
            p++;
            args.push(expr(false));
          }
          if (toks[p++]?.t !== ")") throw new Error(")");
        } else args = [power(stopAtBar)];
        if (args.length > 2) throw new Error("args");
        const [a, b] = args;
        const call: Node = b ? (x) => f(a!(x), b(x)) : (x) => f(a!(x));
        return pow ? (x) => Math.pow(call(x), pow!(x)) : call;
      }
      throw new Error("tok");
    } finally {
      depth--;
    }
  }

  try {
    const e = expr(false);
    if (p !== toks.length) return null;
    return e;
  } catch {
    return null;
  }
}

export function compileExpr(src: string): Fn | null {
  if (src.length > 160) return null;
  const toks = lex(normalize(src));
  if (!toks?.length) return null;
  const f = parse(toks);
  if (!f) return null;
  return (x: number) => {
    const v = f(x);
    return Number.isFinite(v) ? v : NaN;
  };
}
