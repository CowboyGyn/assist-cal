// 🌾 Fechamento da safra (script 123): contas puras, sem tela.
// As mesmas regras do banco (fechar_safra): custo dividido em % entre os produtos (o centavo que
// sobra vai no último), produto vai ao estoque quando o estoque está ligado, a data é do início em
// diante e a conta está num grupo com estoque; senão, entra no DRE em partes iguais nos meses de uso.
import { contaNoEstoque } from "./estoque.js";

const centavos = (v) => Math.round(Number(v) * 100);

// toneladas de matéria natural pelo silo: comprimento × largura × altura (m) × densidade (kg/m³)
export function toneladasDoSilo({ comprimento, largura, altura, densidade = 600 }) {
  const c = Number(comprimento);
  const l = Number(largura);
  const a = Number(altura);
  const d = Number(densidade);
  if (![c, l, a, d].every((x) => Number.isFinite(x) && x > 0)) return null;
  return Math.round(c * l * a * d) / 1000;
}

// custo dividido pelas % (soma 100): o último leva o que sobrar, igual ao banco
export function dividirCusto(custo, pcts) {
  const total = centavos(custo);
  let resto = total;
  return pcts.map((p, i) => {
    const v = i === pcts.length - 1 ? resto : Math.round((total * Number(p)) / 100);
    resto -= v;
    return v / 100;
  });
}

// 'estoque' ou 'meses' (o banco decide igual)
export function modoDoProduto(config, data, contaCodigo) {
  if (!config?.ativo || !data || !contaCodigo) return "meses";
  if (data < config.inicio) return "meses";
  return contaNoEstoque(contaCodigo, config.grupos || []) ? "estoque" : "meses";
}

// R$ por kg de matéria natural
export function custoPorKg(valor, toneladas) {
  const t = Number(toneladas);
  if (!(t > 0)) return null;
  return Math.round((Number(valor) / (t * 1000)) * 10000) / 10000;
}

// partes iguais nos meses de uso, a partir do mês seguinte ao fechamento (o centavo vai no último)
export function parcelasDosMeses(valor, meses, dataFechamento) {
  const n = Number(meses);
  if (!(n >= 1) || !dataFechamento) return [];
  const total = centavos(valor);
  const [a, m] = dataFechamento.slice(0, 7).split("-").map(Number);
  const out = [];
  for (let k = 1; k <= n; k++) {
    const v = Math.round((total * k) / n) - Math.round((total * (k - 1)) / n);
    const d = new Date(Date.UTC(a, m - 1 + k, 1));
    out.push({ mes: d.toISOString().slice(0, 10), valor: v / 100 });
  }
  return out;
}

// o fechamento ativo de uma safra (do safra_app), ou null
export const fechamentoAtivo = (safra) => (safra?.fechamentos || []).find((f) => f.situacao === "ativo") || null;
