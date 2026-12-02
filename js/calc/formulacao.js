// Formulação de dietas para vacas e novilhas de leite: exigências pela NASEM (2021) (módulo
// Exigência nutricional) e composição dos alimentos pela Tabela 19-1 da NASEM. A vaca em lactação
// recebe a dieta de lucro máximo; a novilha, a de maior sobra pelo valor do ganho; a vaca seca, a de
// menor custo. Funções puras, sem interface.
import { calcularExigencia, REFERENCIAS } from "./exigencia.js";
import { resolverPL } from "./simplex.js";

export const ED_POR_NDT = 0.04409; // ED (Mcal/kg) = 0,04409 × NDT (%), NRC (2001)
export const ndtPorEd = (edMcalKg) => edMcalKg / ED_POR_NDT;
export const KG_POR_LITRO = 1.032; // densidade do leite
export const PASSO_LEITE = 0.5; // kg/dia entre os níveis testados
export const PASSO_GANHO = 0.05; // kg/dia
export const PISO_LEITE = 0.5; // testa até a metade do potencial
// Matéria seca da dieta entre 95% e 100% do consumo previsto. Com o consumo fixo, a dieta mais
// barata usava calcário como "enchimento" quando a FDN máxima limitava o volumoso.
export const CMS_MIN = 0.95;

export const TIPOS = {
  volumoso: { nome: "Volumoso" },
  concentrado: { nome: "Concentrado" },
  mineral: { nome: "Mineral" },
};

// Limites da dieta (% da MS). FDN: mínimos da NRC (2001), Tabela 4-3, para 19% de FDN de forragem.
// FDN máxima em % do peso vivo: limite de enchimento do rúmen de Mertens (1,2% do PV).
export const LIMITES_PADRAO = { fdnMinPct: 25, fdnForragemMinPct: 19, concentradoMaxPct: 60, eeMaxPct: 7, fdnMaxPctPv: 1.2 };

const um = (v) => Math.round(v * 10) / 10;

// ---------- Desconto de energia pelo consumo (NRC 2001, cap. 2) ----------

// O NDT dos alimentos vale para consumo de mantença (1X). Com consumo maior a digestão cai
// (Equação 2-9): Desconto = [NDT1X − (0,18 × NDT1X − 10,3) × Consumo] ÷ NDT1X, com NDT1X da dieta
// inteira e Consumo = múltiplos de mantença acima de 1. Sem desconto até 60% de NDT1X, e o NDT
// descontado não fica abaixo de 60%. No livro: 74% de NDT1X a 3X de mantença → 0,918.
export function fatorDesconto(ndt1xPct, multiploMantenca) {
  if (!(ndt1xPct > 60)) return 1;
  const acima = Math.max(0, multiploMantenca - 1);
  const fator = (ndt1xPct - (0.18 * ndt1xPct - 10.3) * acima) / ndt1xPct;
  return Math.min(1, Math.max(fator, 60 / ndt1xPct));
}

// Nível de consumo em múltiplos de mantença: energia total exigida ÷ energia de mantença.
export function multiploMantenca(ex) {
  const mantenca = ex.energia.find((e) => e.nome === "Mantença");
  return ex.ellMcal / mantenca.ell;
}

// NDT1X da dieta para o desconto: sem o NDT da gordura acima de 3% de EE (a NRC não desconta a
// gordura suplementar), estimado como 2,25 × (EE − 3).
function descontoDaDieta(ex, alimentos, kgMs) {
  const ms = kgMs.reduce((s, v) => s + v, 0);
  if (!(ms > 0)) return { fator: 1, ndt1xPct: 0 };
  const media = (f) => kgMs.reduce((s, v, i) => s + v * f(alimentos[i]), 0) / ms;
  const ndt1xPct = media((a) => a.ndtPct);
  const eePct = media((a) => a.eePct);
  const paraDesconto = ndt1xPct - 2.25 * Math.max(0, eePct - 3);
  return { fator: fatorDesconto(paraDesconto, multiploMantenca(ex)), ndt1xPct };
}

// Valores médios da Tabela 19-1 da NASEM (2021) (% da MS; MS em % da matéria natural). O NDT vem
// da ED base da tabela (NDT = ED ÷ 0,04409). maxPct: limite de inclusão sugerido, em % da MS.
function alimento(id, nome, fonte, tipo, ms, pb, ed, fdn, ee, amido, ca, p, extra = {}) {
  return { id, nome, fonte, tipo, msPct: ms, pbPct: pb, ndtPct: um(ndtPorEd(ed)), fdnPct: fdn, eePct: ee, amidoPct: amido,
    caPct: ca, pPct: p, minPct: null, maxPct: null, ...extra };
}

export const ALIMENTOS_NASEM = [
  alimento("silagem-milho", "Silagem de milho", "Corn Silage, Typical", "volumoso", 35.4, 7.7, 2.93, 40.9, 2.92, 32.9, 0.24, 0.23),
  alimento("silagem-sorgo", "Silagem de sorgo", "Sorghum Forage, Silage, Mature", "volumoso", 28.7, 11.3, 2.38, 61.6, 3.07, 2.7, 0.49, 0.29),
  alimento("feno-tifton", "Feno de Tifton/Coast-cross", "Bermudagrass Hay", "volumoso", 93.4, 11.0, 2.40, 65.4, 1.93, 4.9, 0.49, 0.19),
  alimento("feno-alfafa", "Feno de alfafa", "Legume Hay, Mid-Maturity", "volumoso", 88.1, 20.7, 2.63, 41.1, 2.08, 1.5, 1.40, 0.28),
  alimento("milho-moido", "Milho grão moído", "Corn Grain Dry, Medium Grind", "concentrado", 86.9, 8.5, 3.46, 9.8, 3.84, 70.4, 0.04, 0.31),
  alimento("milho-umido", "Silagem de grão úmido de milho", "Corn Grain High Moisture, Fine Grind", "concentrado", 72.3, 8.5, 3.70, 9.6, 3.58, 70.9, 0.04, 0.31),
  alimento("sorgo-moido", "Sorgo grão moído", "Sorghum Grain, Ground", "concentrado", 88.9, 12.5, 3.29, 6.1, 4.09, 72.6, 0.10, 0.38),
  alimento("farelo-soja", "Farelo de soja", "Soybean Meal, Solvent Extracted, 48% CP", "concentrado", 89.3, 52.6, 3.99, 11.1, 1.82, 1.9, 0.40, 0.74),
  alimento("soja-grao", "Soja grão crua", "Soybeans, Whole Raw", "concentrado", 89.1, 40.0, 4.33, 11.9, 20.73, 4.2, 0.27, 0.65, { maxPct: 15 }),
  alimento("farelo-algodao", "Farelo de algodão", "Cottonseed Meal", "concentrado", 89.9, 46.7, 3.32, 28.1, 3.60, 1.1, 0.25, 1.31),
  alimento("caroco-algodao", "Caroço de algodão", "Cottonseed Whole, Linted", "concentrado", 91.4, 23.3, 3.15, 50.6, 18.62, 0.8, 0.17, 0.62, { maxPct: 15 }),
  alimento("polpa-citrica", "Polpa cítrica", "Citrus Pulp, Dry", "concentrado", 88.2, 7.2, 3.02, 24.1, 2.55, 1.3, 1.86, 0.12, { maxPct: 30 }),
  alimento("casca-soja", "Casca de soja", "Soybean Hulls", "concentrado", 90.4, 11.9, 2.70, 66.7, 1.89, 1.0, 0.64, 0.13),
  alimento("farelo-trigo", "Farelo de trigo", "Wheat Bran", "concentrado", 90.1, 17.4, 3.06, 40.1, 4.39, 20.8, 0.13, 1.05),
  alimento("ddg", "DDG de milho", "Distillers Grains and Solubles, Dried, Low Fat", "concentrado", 89.9, 31.0, 3.44, 30.8, 8.90, 6.1, 0.11, 0.89),
  alimento("gluten-21", "Farelo de glúten de milho 21 (seco)", "Corn Gluten Feed, Dry", "concentrado", 89.2, 23.2, 3.21, 35.7, 3.91, 15.5, 0.07, 1.07),
  alimento("gluten-21-umido", "Farelo de glúten de milho 21 (úmido)", "Corn Gluten Feed, Wet", "concentrado", 45.6, 23.1, 3.23, 36.9, 3.81, 15.3, 0.10, 1.07),
  alimento("gluten-60", "Farelo de glúten de milho 60", "Corn Gluten Meal", "concentrado", 90.5, 68.5, 4.33, 6.8, 2.44, 16.4, 0.04, 0.49),
  alimento("residuo-cervejaria", "Resíduo úmido de cervejaria", "Brewers Grains, Wet", "concentrado", 22.5, 28.1, 3.11, 49.3, 9.52, 5.2, 0.36, 0.69, { maxPct: 20 }),
  alimento("farelo-arroz", "Farelo de arroz integral", "Rice Bran", "concentrado", 92.4, 14.8, 3.22, 23.1, 18.50, 22.2, 0.78, 1.77, { maxPct: 10 }),
  alimento("melaco", "Melaço de cana", "Molasses", "concentrado", 65.4, 9.3, 3.07, 0.6, 0.61, 0.8, 0.73, 0.26, { maxPct: 5 }),
  alimento("gordura-protegida", "Gordura protegida (sais de cálcio)", "Calcium Soaps", "concentrado", 95.3, 0, 5.42, 0, 84.5, 0, 0, 0,
    { maxPct: 3, nota: "A Tabela 19-1 não traz o cálcio dos sais de cálcio: use o valor do rótulo." }),
  // A ED da ureia na tabela vem só do nitrogênio; a ureia não fornece energia, por isso NDT zero.
  alimento("ureia", "Ureia pecuária", "Urea", "concentrado", 99.0, 281.0, 0, 0, 0, 0, 0, 0,
    { maxPct: 1, nota: "NDT zero: a ureia não fornece energia (a ED de 2,21 da tabela vem só do nitrogênio)." }),
  // Tabela 19-3 (fontes minerais): só o teor do mineral; a MS é considerada 100%.
  alimento("calcario", "Calcário calcítico", "Limestone, ground (Tabela 19-3)", "mineral", 100, 0, 0, 0, 0, 0, 35.0, 0),
  alimento("fosfato-bicalcico", "Fosfato bicálcico", "Calcium phosphate (dibasic) (Tabela 19-3)", "mineral", 100, 0, 0, 0, 0, 0, 22.0, 19.3),
];

export const CAMPOS_ALIMENTO = {
  msPct: { nome: "MS", min: 1, max: 100 },
  pbPct: { nome: "PB", min: 0, max: 300 },
  ndtPct: { nome: "NDT", min: 0, max: 200 },
  fdnPct: { nome: "FDN", min: 0, max: 100 },
  eePct: { nome: "Extrato etéreo", min: 0, max: 100 },
  caPct: { nome: "Cálcio", min: 0, max: 50 },
  pPct: { nome: "Fósforo", min: 0, max: 30 },
};

function exigirNumero(valor, nome, min, max) {
  if (typeof valor !== "number" || !Number.isFinite(valor)) throw new Error(`${nome}: informe um número válido.`);
  if (valor < min || valor > max) throw new Error(`${nome}: o valor deve estar entre ${min} e ${max}.`);
}

const temValor = (v) => typeof v === "number" && Number.isFinite(v);

function validarAlimento(al) {
  if (!TIPOS[al.tipo]) throw new Error(`${al.nome}: escolha o tipo do alimento.`);
  for (const [campo, def] of Object.entries(CAMPOS_ALIMENTO)) exigirNumero(al[campo], `${al.nome} — ${def.nome}`, def.min, def.max);
  exigirNumero(al.precoKgMn, `${al.nome} — preço`, 0, 1000);
  if (temValor(al.minPct)) exigirNumero(al.minPct, `${al.nome} — mínimo`, 0, 100);
  if (temValor(al.maxPct)) exigirNumero(al.maxPct, `${al.nome} — máximo`, 0, 100);
  if (temValor(al.minPct) && temValor(al.maxPct) && al.minPct > al.maxPct) {
    throw new Error(`${al.nome}: o mínimo não pode passar do máximo.`);
  }
}

function validarLimites(l) {
  exigirNumero(l.fdnMinPct, "FDN mínima", 0, 80);
  exigirNumero(l.fdnForragemMinPct, "FDN de forragem mínima", 0, 80);
  exigirNumero(l.concentradoMaxPct, "Concentrado máximo", 0, 100);
  exigirNumero(l.eeMaxPct, "Extrato etéreo máximo", 0, 100);
  exigirNumero(l.fdnMaxPctPv, "FDN máxima (% do peso vivo)", 0.3, 5);
}

const custoKgMs = (al) => al.precoKgMn / (al.msPct / 100);

// Restrições em kg de MS por dia de cada alimento. Limites em % da MS valem sobre a MS da própria
// dieta (coeficiente = teor − limite). nome: aparece no diagnóstico quando não há dieta.
function restricoesDieta(ex, alimentos, limites, desconto = 1) {
  const cms = ex.cmsKg;
  const coef = (f) => alimentos.map(f);
  const lista = [
    { nome: "Consumo máximo de matéria seca", coef: coef(() => 1), tipo: "<=", valor: cms },
    { nome: "Consumo mínimo de matéria seca", coef: coef(() => 1), tipo: ">=", valor: CMS_MIN * cms },
    { nome: "Energia (NDT)", coef: coef((a) => (a.ndtPct / 100) * desconto), tipo: ">=", valor: ex.ndtKg },
    { nome: "Proteína (PB)", coef: coef((a) => a.pbPct * 10), tipo: ">=", valor: ex.pbG },
    { nome: "Cálcio", coef: coef((a) => a.caPct * 10), tipo: ">=", valor: ex.caDietaG },
    { nome: "Fósforo", coef: coef((a) => a.pPct * 10), tipo: ">=", valor: ex.pDietaG },
    { nome: "FDN mínima", coef: coef((a) => (a.fdnPct - limites.fdnMinPct) / 100), tipo: ">=", valor: 0 },
    { nome: "FDN de forragem mínima", coef: coef((a) => ((a.tipo === "volumoso" ? a.fdnPct : 0) - limites.fdnForragemMinPct) / 100),
      tipo: ">=", valor: 0 },
    { nome: "Concentrado máximo", coef: coef((a) => ((a.tipo === "concentrado" ? 100 : 0) - limites.concentradoMaxPct) / 100),
      tipo: "<=", valor: 0 },
    { nome: "Extrato etéreo máximo", coef: coef((a) => (a.eePct - limites.eeMaxPct) / 100), tipo: "<=", valor: 0 },
    { nome: "FDN máxima (enchimento)", coef: coef((a) => a.fdnPct / 100), tipo: "<=", valor: (limites.fdnMaxPctPv / 100) * ex.pesoKg },
  ];
  alimentos.forEach((al, i) => {
    const so = (pctLimite) => coef((_, k) => ((k === i ? 100 : 0) - pctLimite) / 100);
    if (temValor(al.maxPct)) lista.push({ nome: `Máximo de ${al.nome}`, coef: so(al.maxPct), tipo: "<=", valor: 0 });
    if (temValor(al.minPct) && al.minPct > 0) {
      lista.push({ nome: `Mínimo de ${al.nome}`, coef: so(al.minPct), tipo: ">=", valor: 0 });
    }
  });
  return lista;
}

// Sem dieta possível: tira uma restrição por vez e lista as que, sozinhas, impedem a dieta.
function diagnosticar(custo, restricoes) {
  return restricoes
    .filter((_, k) => resolverPL({ custo, restricoes: restricoes.filter((__, j) => j !== k) }).ok)
    .map((r) => r.nome);
}

// Oferta da dieta, conferência com a exigência e com os limites, e custo. kgMs: kg de MS por dia
// de cada alimento, na mesma ordem de alimentos.
export function avaliarDieta({ exigencia: ex, alimentos, kgMs, limites }) {
  const itens = alimentos.map((al, i) => {
    const ms = Math.max(0, kgMs[i] || 0);
    const kgMn = ms / (al.msPct / 100);
    return { alimento: al, kgMs: ms, kgMn, custoDia: kgMn * al.precoKgMn };
  });
  const msKg = itens.reduce((s, it) => s + it.kgMs, 0);
  const soma = (f) => itens.reduce((s, it) => s + it.kgMs * f(it.alimento), 0);
  const pctMs = (kg) => (msKg > 0 ? (kg / msKg) * 100 : 0);
  for (const it of itens) it.pctMs = pctMs(it.kgMs);
  const desconto = descontoDaDieta(ex, alimentos, itens.map((it) => it.kgMs));
  const oferta = {
    msKg,
    ndt1xKg: soma((a) => a.ndtPct / 100),
    ndt1xPct: desconto.ndt1xPct,
    desconto: desconto.fator,
    multiploMantenca: multiploMantenca(ex),
    ndtKg: soma((a) => a.ndtPct / 100) * desconto.fator,
    pbG: soma((a) => a.pbPct * 10),
    caG: soma((a) => a.caPct * 10),
    pG: soma((a) => a.pPct * 10),
    fdnPct: pctMs(soma((a) => a.fdnPct / 100)),
    fdnPctPv: (soma((a) => a.fdnPct / 100) / ex.pesoKg) * 100,
    fdnForragemPct: pctMs(soma((a) => (a.tipo === "volumoso" ? a.fdnPct / 100 : 0))),
    concentradoPct: pctMs(soma((a) => (a.tipo === "concentrado" ? 1 : 0))),
    volumosoPct: pctMs(soma((a) => (a.tipo === "volumoso" ? 1 : 0))),
    eePct: pctMs(soma((a) => a.eePct / 100)),
    amidoPct: pctMs(soma((a) => (a.amidoPct || 0) / 100)),
  };
  const folga = 1e-6;
  const conferencia = [
    { nome: "Matéria seca", unidade: "kg", oferta: msKg, alvo: ex.cmsKg, minimo: CMS_MIN * ex.cmsKg, tipo: "faixa", casas: 1 },
    { nome: "Energia (NDT)", unidade: "kg", oferta: oferta.ndtKg, alvo: ex.ndtKg, tipo: "min", casas: 2 },
    { nome: "Proteína (PB)", unidade: "g", oferta: oferta.pbG, alvo: ex.pbG, tipo: "min", casas: 0 },
    { nome: "Cálcio", unidade: "g", oferta: oferta.caG, alvo: ex.caDietaG, tipo: "min", casas: 1 },
    { nome: "Fósforo", unidade: "g", oferta: oferta.pG, alvo: ex.pDietaG, tipo: "min", casas: 1 },
    { nome: "FDN", unidade: "% MS", oferta: oferta.fdnPct, alvo: limites.fdnMinPct, tipo: "min", casas: 1 },
    { nome: "FDN máxima (enchimento)", unidade: "% PV", oferta: oferta.fdnPctPv, alvo: limites.fdnMaxPctPv, tipo: "max", casas: 2 },
    { nome: "FDN de forragem", unidade: "% MS", oferta: oferta.fdnForragemPct, alvo: limites.fdnForragemMinPct, tipo: "min", casas: 1 },
    { nome: "Concentrado", unidade: "% MS", oferta: oferta.concentradoPct, alvo: limites.concentradoMaxPct, tipo: "max", casas: 1 },
    { nome: "Extrato etéreo", unidade: "% MS", oferta: oferta.eePct, alvo: limites.eeMaxPct, tipo: "max", casas: 1 },
  ];
  for (const al of alimentos) {
    const it = itens.find((x) => x.alimento === al);
    if (temValor(al.maxPct)) conferencia.push({ nome: al.nome, unidade: "% MS", oferta: it.pctMs, alvo: al.maxPct, tipo: "max", casas: 1 });
    if (temValor(al.minPct) && al.minPct > 0) {
      conferencia.push({ nome: al.nome, unidade: "% MS", oferta: it.pctMs, alvo: al.minPct, tipo: "min", casas: 1 });
    }
  }
  for (const c of conferencia) {
    const tol = folga + Math.abs(c.alvo) * 0.001;
    if (c.tipo === "min") c.ok = c.oferta >= c.alvo - tol;
    else if (c.tipo === "max") c.ok = c.oferta <= c.alvo + tol;
    else c.ok = c.oferta >= c.minimo - tol && c.oferta <= c.alvo + tol;
  }
  return {
    itens,
    oferta,
    conferencia,
    atende: conferencia.every((c) => c.ok),
    custoDia: itens.reduce((s, it) => s + it.custoDia, 0),
  };
}

// Dieta de menor custo para uma exigência. diagnostico: false pula a busca das causas quando não
// há dieta (usado ao testar vários níveis de produção).
// O desconto depende da própria dieta: resolve com um fator, recalcula o fator da dieta obtida e
// repete até ele parar de mudar. O fator só cai a cada passo, então a sequência converge.
export function formularDieta({ exigencia, alimentos, limites, diagnostico = true }) {
  const custo = alimentos.map(custoKgMs);
  let fator = 1;
  let restricoes;
  let r;
  for (let passo = 0; passo < 60; passo++) {
    restricoes = restricoesDieta(exigencia, alimentos, limites, fator);
    r = resolverPL({ custo, restricoes });
    if (!r.ok) break;
    const novo = descontoDaDieta(exigencia, alimentos, r.x).fator;
    if (Math.abs(novo - fator) < 1e-7) break;
    fator = novo;
  }
  if (!r.ok) return { ok: false, causas: diagnostico ? diagnosticar(custo, restricoes) : [] };
  return { ok: true, ...avaliarDieta({ exigencia, alimentos, kgMs: r.x, limites }) };
}

// Testa níveis de leite (ou de ganho) do potencial para baixo e fica com a maior sobra.
function melhorNivel({ entrada, campo, niveis, receitaDe, alimentos, limites }) {
  const testes = niveis.map((nivel) => {
    const exigencia = calcularExigencia({ ...entrada, [campo]: nivel });
    const dieta = formularDieta({ exigencia, alimentos, limites, diagnostico: false });
    const receita = receitaDe(nivel);
    return { nivel, exigencia, dieta, receita, margem: dieta.ok ? receita - dieta.custoDia : null };
  });
  let melhor = null;
  for (const t of testes) if (t.dieta.ok && (!melhor || t.margem > melhor.margem + 1e-9)) melhor = t;
  const potencial = testes[0];
  if (!potencial.dieta.ok) {
    potencial.dieta = formularDieta({ exigencia: potencial.exigencia, alimentos, limites });
  }
  return { melhor, potencial, testes };
}

function niveisAte(potencial, piso, passo) {
  const lista = [];
  for (let k = 0; ; k++) {
    const v = Math.round((potencial - k * passo) * 1000) / 1000;
    if (v < piso - 1e-9) break;
    lista.push(v);
  }
  return lista;
}

// entrada: a mesma do calcularExigencia. precoLeite: R$/L (lactação). valorGanho: R$/kg de ganho
// (novilha). alimentos: os escolhidos, com precoKgMn (R$/kg de matéria natural).
export function formular({ entrada, precoLeite, valorGanho, alimentos, limites }) {
  if (!alimentos.length) throw new Error("Escolha pelo menos um alimento e informe o preço.");
  alimentos.forEach(validarAlimento);
  validarLimites(limites);
  const exigenciaInformada = calcularExigencia(entrada); // valida os dados do animal
  const categoria = entrada.categoria;

  if (categoria === "lactacao") {
    exigirNumero(precoLeite, "Preço do leite", 0.01, 50);
    const niveis = niveisAte(entrada.leiteKg, entrada.leiteKg * PISO_LEITE, PASSO_LEITE);
    const receitaDe = (leite) => (leite / KG_POR_LITRO) * precoLeite;
    return { categoria, modo: "lucro", campo: "leiteKg", precoLeite,
      ...melhorNivel({ entrada, campo: "leiteKg", niveis, receitaDe, alimentos, limites }) };
  }
  if (categoria === "novilha") {
    exigirNumero(valorGanho, "Valor do kg de ganho", 0.01, 200);
    const ganho = exigenciaInformada.ganhoKg;
    const niveis = niveisAte(ganho, 0, PASSO_GANHO);
    return { categoria, modo: "lucro", campo: "ganhoKg", valorGanho,
      ...melhorNivel({ entrada, campo: "ganhoKg", niveis, receitaDe: (g) => g * valorGanho, alimentos, limites }) };
  }
  // Vaca seca: menor custo para a exigência informada.
  const dieta = formularDieta({ exigencia: exigenciaInformada, alimentos, limites });
  const teste = { nivel: null, exigencia: exigenciaInformada, dieta, receita: 0, margem: null };
  return { categoria, modo: "custo", melhor: dieta.ok ? teste : null, potencial: teste, testes: [teste] };
}

export const GANHO_PADRAO = REFERENCIAS.novilha.ganhoKg;
