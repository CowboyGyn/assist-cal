// Programação linear pelo método simplex em duas fases, com a regra de Bland (não entra em ciclo).
// Minimiza custo · x com x >= 0 e restrições do tipo "<=", ">=" ou "=". Feito para problemas
// pequenos, como a formulação de dietas (dezenas de alimentos e restrições).

const EPS = 1e-9;
const MAX_ITERACOES = 20000;

// problema: { custo: number[], restricoes: [{ coef: number[], tipo: "<=" | ">=" | "=", valor: number }] }
// Devolve { ok: true, x, valor } ou { ok: false, motivo: "inviavel" | "ilimitado" | "limite" }.
export function resolverPL({ custo, restricoes }) {
  const n = custo.length;
  // Lado direito sempre positivo: multiplicar por −1 inverte o sentido da desigualdade.
  const linhas = restricoes.map((r) => {
    if (r.coef.length !== n) throw new Error("Restrição com número de coeficientes diferente do custo.");
    if (r.valor >= 0) return { coef: r.coef.slice(), tipo: r.tipo, valor: r.valor };
    const inverso = { "<=": ">=", ">=": "<=", "=": "=" }[r.tipo];
    return { coef: r.coef.map((v) => -v), tipo: inverso, valor: -r.valor };
  });

  const nFolga = linhas.filter((l) => l.tipo !== "=").length;
  const nArtificial = linhas.filter((l) => l.tipo !== "<=").length;
  const total = n + nFolga + nArtificial;
  const artificial = new Array(total).fill(false);
  const T = [];
  const base = [];
  let colFolga = n;
  let colArtificial = n + nFolga;
  for (const l of linhas) {
    const linha = new Array(total + 1).fill(0);
    l.coef.forEach((v, j) => {
      linha[j] = v;
    });
    linha[total] = l.valor;
    if (l.tipo === "<=") {
      linha[colFolga] = 1;
      base.push(colFolga++);
    } else {
      if (l.tipo === ">=") linha[colFolga++] = -1;
      linha[colArtificial] = 1;
      artificial[colArtificial] = true;
      base.push(colArtificial++);
    }
    T.push(linha);
  }

  const pivotar = (r, c) => {
    const p = T[r][c];
    for (let j = 0; j <= total; j++) T[r][j] /= p;
    for (let i = 0; i < T.length; i++) {
      if (i === r) continue;
      const f = T[i][c];
      if (Math.abs(f) <= EPS) continue;
      for (let j = 0; j <= total; j++) T[i][j] -= f * T[r][j];
    }
    base[r] = c;
  };

  // Simplex sobre a tabela atual; Bland: entra a primeira coluna com custo reduzido negativo e,
  // no empate da razão, sai a linha cuja variável básica tem o menor índice.
  const simplex = (c, permitida) => {
    for (let it = 0; it < MAX_ITERACOES; it++) {
      let entra = -1;
      for (let j = 0; j < total && entra < 0; j++) {
        if (!permitida(j)) continue;
        let reduzido = c[j];
        for (let i = 0; i < T.length; i++) reduzido -= c[base[i]] * T[i][j];
        if (reduzido < -EPS) entra = j;
      }
      if (entra < 0) return "otimo";
      let sai = -1;
      let menor = Infinity;
      for (let i = 0; i < T.length; i++) {
        if (T[i][entra] <= EPS) continue;
        const razao = T[i][total] / T[i][entra];
        if (razao < menor - EPS || (Math.abs(razao - menor) <= EPS && base[i] < base[sai])) {
          menor = razao;
          sai = i;
        }
      }
      if (sai < 0) return "ilimitado";
      pivotar(sai, entra);
    }
    return "limite";
  };

  // Fase 1: zerar as variáveis artificiais.
  if (nArtificial > 0) {
    const c1 = artificial.map((a) => (a ? 1 : 0));
    const estado = simplex(c1, () => true);
    if (estado === "limite") return { ok: false, motivo: "limite" };
    const escala = 1 + Math.max(...linhas.map((l) => l.valor));
    const sobra = T.reduce((s, linha, i) => s + (artificial[base[i]] ? linha[total] : 0), 0);
    if (sobra > 1e-7 * escala) return { ok: false, motivo: "inviavel" };
    // Artificial que ficou na base com valor zero: troca por uma coluna real ou descarta a linha.
    for (let i = T.length - 1; i >= 0; i--) {
      if (!artificial[base[i]]) continue;
      const j = T[i].findIndex((v, k) => k < total && !artificial[k] && Math.abs(v) > EPS);
      if (j >= 0) pivotar(i, j);
      else {
        T.splice(i, 1);
        base.splice(i, 1);
      }
    }
  }

  // Fase 2: custo original, sem as colunas artificiais.
  const c2 = new Array(total).fill(0);
  custo.forEach((v, j) => {
    c2[j] = v;
  });
  const estado = simplex(c2, (j) => !artificial[j]);
  if (estado !== "otimo") return { ok: false, motivo: estado };

  const x = new Array(n).fill(0);
  base.forEach((col, i) => {
    if (col < n) x[col] = Math.max(0, T[i][total]);
  });
  return { ok: true, x, valor: x.reduce((s, v, j) => s + v * custo[j], 0) };
}
