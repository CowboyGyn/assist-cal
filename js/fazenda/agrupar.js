// 🧮 Sugestão de lotes de alimentação (sem tela): divide as vacas em lactação pelo último controle
// leiteiro e sugere, para cada lote, a dieta de MAIOR MARGEM (leite − alimentação) com os alimentos
// da fazenda. Parecer do zootecnista (27/12/2026):
// - agrupa pelo LEITE (o que mais define a exigência), com cortes que deixam o leite de dentro de
//   cada lote o mais parecido possível (conta exata, sem sorteio);
// - recém-paridas (DEL ≤ 21) e primíparas ganham lote próprio quando há o mínimo de vacas; senão,
//   a recém-parida vai para o lote ALTO (o leite dela ainda está subindo) e a primípara fica no
//   lote do leite dela, com aviso;
// - fim de lactação (DEL > 250 ou parto previsto em até 120 dias = secar em até 60) vai para o
//   lote BAIXO (não engordar);
// - leite alvo da dieta = média + fator × DP ("lead factor"), nunca acima da maior do lote;
// - CV (DP ÷ média) > 20% = lote misturado demais; vaca a mais de 2 DP da média = aviso.
import { calcularExigencia } from "../calc/exigencia.js";
import { formular, KG_POR_LITRO, LIMITES_PADRAO } from "../calc/formulacao.js";

export const PADRAO = {
  maxLotes: 3,      // o que a estrutura comporta (quem usa informa)
  minimo: 5,        // vacas por lote
  diasPesagem: 30,  // pesagem mais velha que isso não vale
  delRecem: 21,
  delFim: 250,
  diasAteParto: 120, // prenhe com parto em até 120 dias = secar em até 60
  cvAlto: 20,       // %
  minimoPesadas: 3, // vacas pesadas para valer o peso do lote (senão, o peso médio da fazenda)
  desvios: 2,       // vaca fora do lote
  gorduraPct: 3.5,  // sem análise do leite
  proteinaLeitePct: 3.2,
};
export const FATOR = { alto: 1, medio: 0.75, baixo: 0.5, recem: 1, primiparas: 0.75, unico: 1 };

const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;

function diasEntre(de, ate) {
  return Math.round((Date.parse(`${ate}T12:00:00`) - Date.parse(`${de}T12:00:00`)) / 86400000);
}

// As vacas em lactação com o que a conta precisa. animais = rebanho.animais (categoria_animal);
// historico = {eventos, leite} (script 55); carencias = rebanho.carencias; lotes = pastos.lotes.
export function vacasParaAgrupar({ animais, historico, carencias = [], lotes = [], hoje, opcoes = {} }) {
  const o = { ...PADRAO, ...opcoes };
  const eventos = historico?.eventos || [];
  const leite = historico?.leite || [];
  const desde = new Date(Date.parse(`${hoje}T12:00:00`) - (o.diasPesagem - 1) * 86400000).toISOString().slice(0, 10);

  const ultimoLeite = new Map();
  for (const x of leite) {
    if (x.d < desde || x.d > hoje || x.t == null) continue;
    const at = ultimoLeite.get(x.a);
    if (!at || x.d > at.d) ultimoLeite.set(x.a, { d: x.d, t: Number(x.t) });
  }
  const partos = new Map(); // último parto e quantos
  const pesos = new Map();
  for (const e of [...eventos].sort((a, b) => String(a.d).localeCompare(String(b.d)))) {
    if (e.d > hoje) continue;
    if (e.t === "parto") {
      const p = partos.get(e.a) || { n: 0, d: null, ordem: null };
      p.n += 1;
      p.d = e.d;
      p.ordem = Number((String(e.x).match(/(\d+)º/) || [])[1]) || p.n;
      partos.set(e.a, p);
    }
    if (e.t === "peso") {
      const kg = Number(String(e.x).match(/⚖️\s*([\d.,]+)\s*kg/)?.[1]?.replace(/\./g, "").replace(",", "."));
      const ecc = Number(String(e.x).match(/ECC\s*([\d,]+)/)?.[1]?.replace(",", "."));
      if (kg) pesos.set(e.a, { kg, ecc: ecc || null, d: e.d });
    }
  }
  const emCarencia = new Set(carencias.filter((c) => c.leite_liberado_em && c.leite_liberado_em > hoje).map((c) => c.animal_id));
  const loteDe = new Map();
  for (const l of lotes) for (const x of l.animais_ids || []) loteDe.set(typeof x === "object" ? x.animal_id : x, { id: l.id, nome: l.nome });

  const vacas = [];
  const semPesagem = [];
  for (const a of animais || []) {
    if (a.categoria !== "vaca_lactacao") continue;
    const rotulo = a.nome && a.brinco && a.nome !== a.brinco ? `${a.brinco} - ${a.nome}` : a.nome || a.brinco || `nº ${a.animal_id}`;
    const p = partos.get(a.animal_id);
    const del = p?.d ? diasEntre(p.d, hoje) : null;
    const ateParto = a.prenhe && a.previsao_parto ? diasEntre(hoje, a.previsao_parto) : null;
    const base = { id: a.animal_id, rotulo, del, ordem: p?.ordem ?? null, primipara: p?.ordem === 1,
      peso: pesos.get(a.animal_id)?.kg ?? null, ecc: pesos.get(a.animal_id)?.ecc ?? null,
      fim: (del != null && del > o.delFim) || (ateParto != null && ateParto <= o.diasAteParto),
      recem: del != null && del <= o.delRecem, carencia: emCarencia.has(a.animal_id), lote: loteDe.get(a.animal_id) || null };
    const l = ultimoLeite.get(a.animal_id);
    if (!l) semPesagem.push(base);
    else vacas.push({ ...base, leite: l.t, dataLeite: l.d });
  }
  return { vacas, semPesagem };
}

// Média e desvio padrão (amostral) do leite
export function estatisticas(lista) {
  const n = lista.length;
  if (!n) return { n: 0, media: null, dp: null, cv: null, max: null, min: null };
  const v = lista.map((x) => x.leite);
  const media = v.reduce((s, x) => s + x, 0) / n;
  const dp = n > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - media) ** 2, 0) / (n - 1)) : 0;
  return { n, media, dp, cv: media > 0 ? (dp / media) * 100 : null, max: Math.max(...v), min: Math.min(...v) };
}

// Corta a lista (em ordem de leite) em k grupos seguidos com pelo menos `minimo` em cada, somando
// a menor variação possível dentro dos grupos (programação dinâmica). null = não cabe.
export function cortesOtimos(valores, k, minimo) {
  const n = valores.length;
  if (k < 1 || n < k * minimo) return null;
  const pre = [0];
  const pre2 = [0];
  for (const v of valores) {
    pre.push(pre.at(-1) + v);
    pre2.push(pre2.at(-1) + v * v);
  }
  const sse = (i, j) => { // valores[i..j-1]
    const m = j - i;
    const s = pre[j] - pre[i];
    return pre2[j] - pre2[i] - (s * s) / m;
  };
  // custo[g][j] = melhor soma para os j primeiros em g grupos
  const custo = Array.from({ length: k + 1 }, () => Array(n + 1).fill(Infinity));
  const volta = Array.from({ length: k + 1 }, () => Array(n + 1).fill(-1));
  custo[0][0] = 0;
  for (let g = 1; g <= k; g++) {
    for (let j = g * minimo; j <= n; j++) {
      for (let i = (g - 1) * minimo; i <= j - minimo; i++) {
        if (custo[g - 1][i] === Infinity) continue;
        const c = custo[g - 1][i] + sse(i, j);
        if (c < custo[g][j] - 1e-12) {
          custo[g][j] = c;
          volta[g][j] = i;
        }
      }
    }
  }
  if (custo[k][n] === Infinity) return null;
  const cortes = [];
  let j = n;
  for (let g = k; g > 0; g--) {
    const i = volta[g][j];
    cortes.unshift([i, j]);
    j = i;
  }
  return cortes;
}

function nomesDosLotes(k) {
  if (k === 1) return [["Lactação", "unico"]];
  if (k === 2) return [["Baixa produção", "baixo"], ["Alta produção", "alto"]];
  return Array.from({ length: k }, (_, i) => (i === 0 ? ["Baixa produção", "baixo"]
    : i === k - 1 ? ["Alta produção", "alto"] : [k === 3 ? "Média produção" : `Média produção ${i}`, "medio"]));
}

// Números de um lote: estatísticas, alvo da dieta e avisos
export function resumoDoLote(lote, opcoes = {}) {
  const o = { ...PADRAO, ...opcoes };
  const e = estatisticas(lote.vacas);
  const fator = FATOR[lote.tipo] ?? 1;
  const alvo = e.n ? Math.min(e.max, e.media + fator * e.dp) : null;
  const comPeso = lote.vacas.filter((v) => v.peso);
  const comDel = lote.vacas.filter((v) => v.del != null);
  const avisos = [];
  if (e.cv != null && e.cv > o.cvAlto && e.n >= 2) avisos.push(`leite muito diferente dentro do lote (CV ${Math.round(e.cv)}%): vale dividir (com um mínimo de vacas menor ou mais lotes, ele se separa)`);
  const fora = e.dp > 0 ? lote.vacas.filter((v) => Math.abs(v.leite - e.media) > o.desvios * e.dp) : [];
  for (const v of fora) avisos.push(`${v.rotulo}: ${r1(v.leite)} L, longe da média do lote (confira a pesagem e a saúde)`);
  const carencia = lote.vacas.filter((v) => v.carencia);
  if (carencia.length) avisos.push(`em carência (o leite não vai para o tanque): ${carencia.map((v) => v.rotulo).join(", ")}`);
  return {
    ...lote, ...e, fator, alvo,
    delMedio: comDel.length ? Math.round(comDel.reduce((s, v) => s + v.del, 0) / comDel.length) : null,
    pesoMedio: comPeso.length >= o.minimoPesadas ? Math.round(comPeso.reduce((s, v) => s + v.peso, 0) / comPeso.length) : null,
    pesados: comPeso.length,
    eccMedio: (() => { const c = lote.vacas.filter((v) => v.ecc); return c.length ? Math.round((c.reduce((s, v) => s + v.ecc, 0) / c.length) * 4) / 4 : null; })(),
    primiparas: lote.vacas.filter((v) => v.primipara).length,
    avisos,
  };
}

// Todas as divisões possíveis até `maxLotes` (contando os lotes de recém-paridas e primíparas).
// Devolve [{ lotes: [...resumoDoLote], avisos }], do menor número de lotes para o maior.
export function sugerirLotes(vacas, opcoes = {}) {
  const o = { ...PADRAO, ...opcoes };
  const recem = vacas.filter((v) => v.recem);
  const prim = vacas.filter((v) => v.primipara && !v.recem);
  const avisosGerais = [];
  const resultado = [];
  for (let total = 1; total <= o.maxLotes; total++) {
    // lotes especiais que cabem: recém-paridas primeiro, depois primíparas
    const especiais = [];
    let livres = total;
    if (total >= 2 && recem.length >= o.minimo) { especiais.push("recem"); livres -= 1; }
    if (livres >= 2 && prim.length >= o.minimo) { especiais.push("primiparas"); livres -= 1; }
    const separadas = new Set([...(especiais.includes("recem") ? recem : []), ...(especiais.includes("primiparas") ? prim : [])].map((v) => v.id));
    const resto = vacas.filter((v) => !separadas.has(v.id)).sort((a, b) => a.leite - b.leite || a.id - b.id);
    const cortes = cortesOtimos(resto.map((v) => v.leite), livres, Math.min(o.minimo, resto.length || 1));
    if (!cortes) continue;
    const nomes = especiais.length && livres === 1 ? [["Demais vacas", "unico"]] : nomesDosLotes(livres);
    const grupos = cortes.map(([i, j], g) => ({ nome: nomes[g][0], tipo: nomes[g][1], vacas: resto.slice(i, j) }));
    const avisos = [];
    if (livres >= 2) {
      // recém-parida sem lote próprio → lote alto; fim de lactação → lote baixo
      const alto = grupos.at(-1);
      const baixo = grupos[0];
      for (const g of grupos) {
        for (const v of [...g.vacas]) {
          let destino = null;
          if (v.recem && g !== alto) destino = alto;
          else if (v.fim && !v.recem && g !== baixo) destino = baixo;
          if (destino) {
            g.vacas.splice(g.vacas.indexOf(v), 1);
            destino.vacas.push(v);
            avisos.push(`${v.rotulo} foi para o lote ${destino.nome}: ${v.recem ? `recém-parida (DEL ${v.del})` : "fim de lactação"}`);
          }
        }
      }
    }
    if (!especiais.includes("primiparas") && prim.length && total >= 2) {
      avisos.push(`${prim.length} primípara${prim.length > 1 ? "s" : ""}: poucas para um lote próprio (mínimo ${o.minimo}), ficam com as adultas`);
    }
    const lotes = [
      ...(especiais.includes("recem") ? [{ nome: "Recém-paridas", tipo: "recem", vacas: recem }] : []),
      ...(especiais.includes("primiparas") ? [{ nome: "Primíparas", tipo: "primiparas", vacas: prim }] : []),
      ...grupos.reverse(),
    ].filter((l) => l.vacas.length).map((l) => resumoDoLote(l, o));
    resultado.push({ total: lotes.length, lotes, avisos });
  }
  if (!resultado.length && vacas.length) avisosGerais.push(`Poucas vacas pesadas para dividir (mínimo ${o.minimo} por lote).`);
  // a mesma divisão pode aparecer duas vezes (quando um especial não cabe): fica uma
  const vistos = new Set();
  const unicos = resultado.filter((r) => {
    const chave = r.lotes.map((l) => l.vacas.map((v) => v.id).sort().join(",")).sort().join("|");
    if (vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  });
  return { opcoes: unicos, avisos: avisosGerais };
}

// Dieta de maior margem para um lote. alimentos = no formato da conta (com precoKgMn > 0).
// pesoPadrao: peso quando o lote não tem vaca pesada (média do grupo da fazenda).
export function dietaDoLote(lote, { alimentos, precoLeite, limites = LIMITES_PADRAO, pesoPadrao, opcoes = {} }) {
  const o = { ...PADRAO, ...opcoes };
  const peso = lote.pesoMedio || pesoPadrao;
  if (!peso) return { ok: false, erro: "sem peso das vacas (pese algumas ou informe o peso)" };
  const entrada = {
    categoria: "lactacao", pesoKg: peso, leiteKg: r1(lote.alvo * KG_POR_LITRO),
    gorduraPct: o.gorduraPct, proteinaLeitePct: o.proteinaLeitePct,
    del: Math.max(1, lote.delMedio ?? 150), ecc: lote.eccMedio ?? 3,
    primipara: lote.vacas.length > 0 && lote.primiparas > lote.vacas.length / 2,
  };
  try {
    calcularExigencia(entrada);
    const r = formular({ entrada, precoLeite, alimentos, limites });
    if (!r.melhor) return { ok: false, entrada, erro: "não há dieta que atenda com estes alimentos", causas: r.potencial.dieta.causas || [] };
    // Margem do LOTE: cada vaca dá o menor entre o leite dela e o que a dieta sustenta, e todas
    // comem a dieta inteira. Testa os mesmos níveis da formulação e fica com o de maior margem.
    const margemNoNivel = (t) => {
      const litrosDieta = t.nivel / KG_POR_LITRO;
      const receita = lote.vacas.reduce((s, v) => s + Math.min(v.leite, litrosDieta), 0) * precoLeite;
      return receita - t.dieta.custoDia * lote.vacas.length;
    };
    let melhor = null;
    for (const t of r.testes) {
      if (!t.dieta.ok) continue;
      const m = margemNoNivel(t);
      if (!melhor || m > melhor.m + 1e-9) melhor = { t, m };
    }
    const { t } = melhor;
    const litros = t.nivel / KG_POR_LITRO;
    const custo = t.dieta.custoDia;
    const leiteLote = lote.vacas.reduce((s, v) => s + Math.min(v.leite, litros), 0);
    return { ok: true, entrada, dieta: t.dieta, exigencia: t.exigencia, leiteKg: t.nivel, litros: r2(litros),
      custoVaca: r2(custo), leiteLote: r1(leiteLote), custoLitro: leiteLote > 0 ? (custo * lote.vacas.length) / leiteLote : null,
      margemLote: r2(melhor.m), margemVaca: r2(melhor.m / lote.vacas.length),
      cortouLeite: t.nivel < entrada.leiteKg - 1e-9 };
  } catch (err) {
    return { ok: false, entrada, erro: err.message };
  }
}

// Formula todas as opções e marca a de maior margem total por dia
export function compararOpcoes(opcoes, contexto) {
  const lista = opcoes.map((op) => {
    const lotes = op.lotes.map((l) => ({ ...l, sugestao: dietaDoLote(l, contexto) }));
    const ok = lotes.every((l) => l.sugestao.ok);
    const margemDia = ok ? r2(lotes.reduce((s, l) => s + l.sugestao.margemLote, 0)) : null;
    return { ...op, lotes, ok, margemDia, margemMes: margemDia == null ? null : r2(margemDia * 30) };
  });
  let melhor = null;
  for (const op of lista) if (op.ok && (!melhor || op.margemDia > melhor.margemDia + 1e-9)) melhor = op;
  const um = lista.find((op) => op.total === 1 && op.ok) || null;
  return { opcoes: lista, melhor, ganhoDia: melhor && um ? r2(melhor.margemDia - um.margemDia) : null };
}
