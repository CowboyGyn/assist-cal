// Controle de estoque (scripts 117 a 120): contas puras usadas pelo cartão 📦 Estoque e pela
// aprovação da despesa. Sem tela, sem banco: dá para testar no Node.

const simples = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9%]+/g, " ").trim();

// conta analítica de despesa que está dentro de um dos grupos com estoque (= conta_no_estoque do banco)
export function contaNoEstoque(codigo, grupos) {
  return (grupos || []).some((g) => codigo === g || String(codigo).startsWith(`${g}.`));
}

export function contasDoEstoque(plano, grupos) {
  return (plano || []).filter((c) => c.tipo === "despesa" && contaNoEstoque(c.codigo, grupos))
    .sort((a, b) => a.codigo.localeCompare(b.codigo));
}

// meses que têm cálculo, do mais novo para o mais velho ("AAAA-MM-01")
export function mesesDoEstoque(meses) {
  return [...new Set((meses || []).map((m) => m.mes))].sort().reverse();
}

// o mês de todos os produtos: linhas + totais em R$ + saída por centro
export function resumoDoMes(meses, mes) {
  const linhas = (meses || []).filter((m) => m.mes === mes);
  const total = { val_ini: 0, val_ent: 0, val_sai: 0, val_fim: 0 };
  const centros = {};
  for (const l of linhas) {
    for (const k of Object.keys(total)) total[k] += Number(l[k]) || 0;
    for (const c of l.centros || []) {
      centros[c.centro_id] = (centros[c.centro_id] || 0) + (Number(c.valor) || 0);
    }
  }
  for (const k of Object.keys(total)) total[k] = Math.round(total[k] * 100) / 100;
  for (const k of Object.keys(centros)) centros[k] = Math.round(centros[k] * 100) / 100;
  return { linhas, total, centros, estimado: linhas.some((l) => l.estimado), alertas: linhas.reduce((n, l) => n + (l.alertas?.length || 0), 0) };
}

// quanto deve SOBRAR no fim do mês pelas dietas (tinha + entrou − o que as dietas pediam); null = sem sugestão
export function sugestaoContagem(linhaMes) {
  if (!linhaMes || !(Number(linhaMes.qtd_sugerida) > 0)) return null;
  const v = Number(linhaMes.qtd_ini) + Number(linhaMes.qtd_ent) - Number(linhaMes.qtd_sugerida);
  return Math.max(0, Math.round(v * 10) / 10);
}

// consumo (R$) por mês para o gráfico, do mais velho para o mais novo
export function consumoPorMes(meses) {
  const soma = {};
  for (const m of meses || []) soma[m.mes] = (soma[m.mes] || 0) + (Number(m.val_sai) || 0);
  return Object.keys(soma).sort().map((mes) => ({ mes, valor: Math.round(soma[mes] * 100) / 100,
    estimado: (meses || []).some((m) => m.mes === mes && m.estimado) }));
}

// produto do estoque que mais parece com a descrição do item da nota (para sugerir na aprovação)
// palavras iguais (sem acento) contam; a conta igual desempata. null = nenhum parecido.
export function produtoParecido(produtos, descricao, contaId = null) {
  const palavras = new Set(simples(descricao).split(" ").filter((p) => p.length >= 3 || /\d/.test(p)));
  let melhor = null;
  let nota = 0;
  for (const p of (produtos || []).filter((x) => x.ativo !== false)) {
    const dele = simples(p.nome).split(" ").filter((x) => x.length >= 3 || /\d/.test(x));
    let n = dele.filter((x) => palavras.has(x)).length;
    if (n === 0) continue;
    n = n / Math.max(dele.length, 1) + (contaId != null && p.conta_id === contaId ? 0.5 : 0);
    if (n > nota) { nota = n; melhor = p; }
  }
  return melhor;
}

// unidade da nota → fator da conversão lembrada no produto ("SC" → saco = 40). null = não sabe.
const APELIDOS = { sc: "saco", sco: "saco", sacos: "saco", saca: "saco", sacas: "saco", fd: "fardo", fardos: "fardo",
  cx: "caixa", caixas: "caixa", gl: "galao", galoes: "galao", bd: "balde", baldes: "balde", tb: "tambor", tambores: "tambor",
  t: "tonelada", ton: "tonelada", toneladas: "tonelada", lt: "l", litro: "l", litros: "l", kgs: "kg", quilo: "kg", quilos: "kg",
  un: "un", und: "un", unid: "un", unidade: "un", unidades: "un", pc: "un", pct: "pacote", pacotes: "pacote", fr: "frasco", frascos: "frasco" };
export const nomeDaUnidade = (u) => {
  const s = simples(u).replace(/\s+/g, "");
  return APELIDOS[s] || s;
};

export function fatorDaUnidade(produto, unidadeNota) {
  if (!produto || !unidadeNota) return null;
  const u = nomeDaUnidade(unidadeNota);
  if (u === nomeDaUnidade(produto.unidade)) return 1;
  if (u === "tonelada" && nomeDaUnidade(produto.unidade) === "kg") return 1000;
  for (const [nome, fator] of Object.entries(produto.conversoes || {})) {
    if (nomeDaUnidade(nome) === u && Number(fator) > 0) return Number(fator);
  }
  return null;
}

// quantidade sugerida na unidade do produto (quantidade da nota × fator); null = a pessoa informa
export function quantidadeSugerida(produto, quantidadeNota, unidadeNota) {
  const f = fatorDaUnidade(produto, unidadeNota);
  const q = Number(quantidadeNota);
  if (f == null || !(q > 0)) return null;
  return Math.round(q * f * 1000) / 1000;
}

// "saco = 40" (ou "1 saco = 40 kg") → {nome: "saco", fator: 40}; vazio → null; errado → Error com a frase
// o nome é só letras e espaços (igual à regra do banco, script 121)
export function lerConversao(texto) {
  const t = String(texto ?? "").trim();
  if (!t) return null;
  const m = t.match(/^(?:1\s+)?([A-Za-zÀ-ÿ ]+?)\s*=\s*([\d.,]+)\s*[A-Za-zÀ-ÿ]*$/);
  if (!m) throw new Error(`Escreva assim: saco = 40 (quer dizer: 1 saco tem 40 da unidade do produto).`);
  const fator = Number(m[2].replace(/\./g, "").replace(",", "."));
  if (!(fator > 0)) throw new Error("O número da conversão tem de ser maior que zero.");
  const nome = m[1].trim().toLowerCase().replace(/\s+/g, " ");
  if (nome.length > 20) throw new Error("O nome da conversão tem no máximo 20 letras.");
  return { nome, fator };
}
