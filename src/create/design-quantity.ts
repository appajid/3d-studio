export type DesignQuantity = "length" | "angle";

const unitFactors: Record<DesignQuantity, Record<string, number>> = {
  length: { mm: 1, cm: 10, m: 1000, in: 25.4, '"': 25.4, ft: 304.8, "'": 304.8 },
  angle: { deg: 1, "°": 1, rad: 180 / Math.PI },
};

type Value = { value: number; measured: boolean };
const literal = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/;

export function parseDesignQuantity(input: string, quantity: DesignQuantity): number | undefined {
  if (input.length > 128) return undefined;
  const text = input.trim().toLowerCase().replaceAll("−", "-").replaceAll("×", "*").replaceAll("÷", "/");
  const lexer = /\s*((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[a-z]+|["'°()+*/-])/y;
  const tokens: string[] = [];
  while (lexer.lastIndex < text.length) {
    const match = lexer.exec(text);
    if (!match || tokens.length === 64) return undefined;
    tokens.push(match[1]);
  }

  const factors = unitFactors[quantity];
  let next = 0;
  const peek = (ahead = 0) => tokens[next + ahead];
  const isUnit = (token?: string) => token !== undefined && Object.hasOwn(factors, token);

  function primary(): Value {
    let value: Value;
    if (peek() === "(") {
      next++;
      value = sum();
      if (tokens[next++] !== ")") throw new Error("Missing closing parenthesis");
    } else {
      const token = tokens[next++];
      if (!token || !literal.test(token)) throw new Error("Expected a number");
      let amount = Number(token);
      // Shop notation such as 1/4 in is one measured fraction.
      if (peek() === "/" && literal.test(peek(1) ?? "") && isUnit(peek(2))) {
        const denominator = Number(peek(1));
        if (!Number.isFinite(denominator) || denominator === 0) throw new Error("Invalid denominator");
        amount /= denominator;
        next += 2;
      }
      value = { value: amount, measured: false };
    }
    if (isUnit(peek())) {
      if (value.measured) throw new Error("Unit already set");
      value = { value: value.value * factors[tokens[next++]], measured: true };
    }
    if (!Number.isFinite(value.value)) throw new Error("Nonfinite value");
    return value;
  }

  function signed(): Value {
    const sign = peek();
    if (sign !== "-" && sign !== "+") return primary();
    next++;
    const value = signed();
    return { ...value, value: sign === "-" ? -value.value : value.value };
  }

  function product(): Value {
    let left = signed();
    while (peek() === "*" || peek() === "/") {
      const op = tokens[next++];
      const right = signed();
      if (op === "*" && left.measured && right.measured ||
          op === "/" && (right.value === 0 || right.measured && !left.measured)) {
        throw new Error("Incompatible multiplication or division");
      }
      left = op === "*"
        ? { value: left.value * right.value, measured: left.measured || right.measured }
        : { value: left.value / right.value, measured: left.measured && !right.measured };
      if (!Number.isFinite(left.value)) throw new Error("Nonfinite result");
    }
    return left;
  }

  function sum(): Value {
    let left = product();
    while (peek() === "+" || peek() === "-") {
      const op = tokens[next++];
      const right = product();
      left = { value: left.value + (op === "+" ? right.value : -right.value), measured: left.measured || right.measured };
      if (!Number.isFinite(left.value)) throw new Error("Nonfinite result");
    }
    return left;
  }

  try {
    const result = sum();
    return next === tokens.length ? result.value : undefined;
  } catch {
    return undefined;
  }
}
