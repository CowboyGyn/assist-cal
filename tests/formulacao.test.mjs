import { test } from "node:test";
import assert from "node:assert/strict";
import { resolverPL } from "../js/calc/simplex.js";
import { formular, formularDieta, avaliarDieta, ALIMENTOS_NASEM, LIMITES_PADRAO, ndtPorEd } from "../js/calc/formulacao.js";
import { calcularExigencia } from "../js/calc/exigencia.js";

const perto = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

test("simplex: mínimo com restrições dos três tipos", () => {
  // min 2x + 3y; x + y >= 4; x <= 3; x - y = 1 → x = 2,5; y = 1,5; custo 9,5
  const r = resolverPL({
    custo: [2, 3],
    restricoes: [
      { coef: [1, 1], tipo: ">=", valor: 4 },
      { coef: [1, 0], tipo: "<=", valor: 3 },
      { coef: [1, -1], tipo: "=", valor: 1 },
    ],
  });
  assert.equal(r.ok, true);
  perto(r.x[0], 2.5);
  perto(r.x[1], 1.5);
  perto(r.valor, 9.5);
});

test("simplex: inviável, ilimitado, lado direito negativo e restrição repetida", () => {
  assert.equal(resolverPL({ custo: [1], restricoes: [{ coef: [1], tipo: ">=", valor: 5 }, { coef: [1], tipo: "<=", valor: 3 }] }).motivo, "inviavel");
  assert.equal(resolverPL({ custo: [-1], restricoes: [{ coef: [1], tipo: ">=", valor: 1 }] }).motivo, "ilimitado");
  // −x <= −2 é o mesmo que x >= 2
  const r = resolverPL({ custo: [1, 1], restricoes: [{ coef: [-1, 0], tipo: "<=", valor: -2 }, { coef: [1, 1], tipo: "=", valor: 5 },
    { coef: [2, 2], tipo: "=", valor: 10 }] });
  assert.equal(r.ok, true);
  perto(r.x[0] + r.x[1], 5);
  assert.ok(r.x[0] >= 2 - 1e-9);
});

const lista = (precos) => Object.entries(precos).map(([id, preco]) => ({ ...ALIMENTOS_NASEM.find((a) => a.id === id), precoKgMn: preco }));
const basicos = () => lista({ "silagem-milho": 0.25, "milho-moido": 1.4, "farelo-soja": 2.6, ureia: 4.5, calcario: 0.5, "fosfato-bicalcico": 5 });
const vaca = { categoria: "lactacao", pesoKg: 550, leiteKg: 25, gorduraPct: 3.5 };

test("lista da NASEM: NDT pela ED e valores conferidos na Tabela 19-1", () => {
  const silagem = ALIMENTOS_NASEM.find((a) => a.id === "silagem-milho");
  perto(silagem.ndtPct, Math.round(ndtPorEd(2.93) * 10) / 10);
  assert.equal(silagem.fdnPct, 40.9);
  assert.equal(ALIMENTOS_NASEM.find((a) => a.id === "farelo-soja").pbPct, 52.6);
  assert.equal(ALIMENTOS_NASEM.find((a) => a.id === "ureia").ndtPct, 0);
  assert.equal(new Set(ALIMENTOS_NASEM.map((a) => a.id)).size, ALIMENTOS_NASEM.length);
});

test("dieta de menor custo atende a exigência e os limites", () => {
  const exigencia = calcularExigencia(vaca);
  const d = formularDieta({ exigencia, alimentos: basicos(), limites: LIMITES_PADRAO });
  assert.equal(d.ok, true);
  assert.equal(d.atende, true, JSON.stringify(d.conferencia.filter((c) => !c.ok)));
  assert.ok(d.oferta.msKg <= exigencia.cmsKg + 1e-6 && d.oferta.msKg >= 0.95 * exigencia.cmsKg - 1e-6);
  assert.ok(d.oferta.ndtKg >= exigencia.ndtKg - 1e-3);
  assert.ok(d.oferta.concentradoPct <= 60 + 1e-6);
  assert.ok(d.itens.find((i) => i.alimento.id === "ureia").pctMs <= 1 + 1e-6);
  // O custo bate com kg de matéria natural × preço.
  perto(d.custoDia, d.itens.reduce((s, i) => s + (i.kgMs / (i.alimento.msPct / 100)) * i.alimento.precoKgMn, 0));
});

test("sem dieta possível: aponta a restrição que impede", () => {
  const exigencia = calcularExigencia(vaca);
  // Só silagem e minerais: não fecha a proteína; a lista de causas sempre volta.
  const so = lista({ "silagem-milho": 0.25, calcario: 0.5, "fosfato-bicalcico": 5 });
  const d = formularDieta({ exigencia, alimentos: so, limites: LIMITES_PADRAO });
  assert.equal(d.ok, false);
  assert.ok(Array.isArray(d.causas));
  // Com farelo de soja limitado a 0% a proteína não fecha; sem o limite, fecha.
  const travado = basicos().map((a) => (a.id === "farelo-soja" ? { ...a, maxPct: 0 } : a.id === "ureia" ? { ...a, maxPct: 0 } : a));
  const d2 = formularDieta({ exigencia, alimentos: travado, limites: LIMITES_PADRAO });
  assert.equal(d2.ok, false);
  assert.ok(d2.causas.includes("Proteína (PB)"), d2.causas.join(", "));
  assert.ok(d2.causas.includes("Máximo de Farelo de soja"), d2.causas.join(", "));
});

test("lucro máximo: leite caro busca o potencial; leite barato produz menos", () => {
  const caro = formular({ entrada: vaca, precoLeite: 3, alimentos: basicos(), limites: LIMITES_PADRAO });
  assert.equal(caro.modo, "lucro");
  assert.equal(caro.melhor.nivel, 25);
  perto(caro.melhor.margem, (25 / 1.032) * 3 - caro.melhor.dieta.custoDia);
  const barato = formular({ entrada: vaca, precoLeite: 0.3, alimentos: basicos(), limites: LIMITES_PADRAO });
  assert.ok(barato.melhor.nivel < 25);
  assert.ok(barato.melhor.margem >= barato.potencial.margem);
  // Todos os níveis de 25 até 12,5 kg, de 0,5 em 0,5.
  assert.equal(caro.testes.length, 26);
  assert.equal(caro.testes.at(-1).nivel, 12.5);
});

test("potencial acima do que os alimentos permitem: fica com o maior leite possível", () => {
  const forte = { ...vaca, leiteKg: 45 };
  const limites = { ...LIMITES_PADRAO, concentradoMaxPct: 15 };
  const r = formular({ entrada: forte, precoLeite: 3, alimentos: basicos(), limites });
  assert.equal(r.potencial.dieta.ok, false);
  assert.ok(r.potencial.dieta.causas.includes("Concentrado máximo"), r.potencial.dieta.causas.join(", "));
  assert.ok(r.melhor && r.melhor.nivel < 45 && r.melhor.dieta.atende);
});

test("novilha pelo valor do ganho e vaca seca pelo menor custo", () => {
  const novilha = { categoria: "novilha", pesoKg: 300, ganhoKg: 0.8 };
  const caro = formular({ entrada: novilha, valorGanho: 20, alimentos: basicos(), limites: LIMITES_PADRAO });
  assert.equal(caro.melhor.nivel, 0.8);
  const barato = formular({ entrada: novilha, valorGanho: 0.5, alimentos: basicos(), limites: LIMITES_PADRAO });
  assert.ok(barato.melhor.nivel < 0.8);
  const seca = formular({ entrada: { categoria: "seca", pesoKg: 550 }, alimentos: basicos(), limites: LIMITES_PADRAO });
  assert.equal(seca.modo, "custo");
  assert.equal(seca.melhor.dieta.atende, true);
});

test("ajuste à mão: avalia a dieta e mostra o que falta", () => {
  const exigencia = calcularExigencia(vaca);
  const alimentos = basicos();
  const pouco = avaliarDieta({ exigencia, alimentos, kgMs: [10, 2, 1, 0, 0, 0], limites: LIMITES_PADRAO });
  assert.equal(pouco.atende, false);
  assert.equal(pouco.conferencia.find((c) => c.nome === "Energia (NDT)").ok, false);
  perto(pouco.itens[0].kgMn, 10 / 0.354);
});

test("validações", () => {
  assert.throws(() => formular({ entrada: vaca, precoLeite: 2, alimentos: [], limites: LIMITES_PADRAO }), /pelo menos um alimento/);
  assert.throws(() => formular({ entrada: vaca, precoLeite: null, alimentos: basicos(), limites: LIMITES_PADRAO }), /Preço do leite/);
  const semPreco = basicos().map((a, i) => (i === 0 ? { ...a, precoKgMn: null } : a));
  assert.throws(() => formular({ entrada: vaca, precoLeite: 2, alimentos: semPreco, limites: LIMITES_PADRAO }), /preço/);
  const invertido = basicos().map((a, i) => (i === 0 ? { ...a, minPct: 50, maxPct: 40 } : a));
  assert.throws(() => formular({ entrada: vaca, precoLeite: 2, alimentos: invertido, limites: LIMITES_PADRAO }), /mínimo/);
});

test("desconto de energia da NRC (2001), Equação 2-9", async () => {
  const { fatorDesconto, multiploMantenca } = await import("../js/calc/formulacao.js");
  perto(fatorDesconto(74, 3), 0.918, 0.001); // exemplo do livro
  assert.equal(fatorDesconto(60, 4), 1); // até 60% de NDT1X, sem desconto
  perto(fatorDesconto(62, 1), 1); // em mantença, sem desconto
  perto(fatorDesconto(65, 10) * 65, 60, 1e-9); // o NDT descontado não fica abaixo de 60%
  const ex = calcularExigencia(vaca);
  perto(multiploMantenca(ex), ex.ellMcal / (0.1 * 550 ** 0.75));
  // Na dieta formulada, a oferta de NDT já vem descontada e o fator bate com a própria dieta.
  const d = formularDieta({ exigencia: ex, alimentos: basicos(), limites: LIMITES_PADRAO });
  assert.equal(d.atende, true);
  assert.ok(d.oferta.desconto < 1);
  perto(d.oferta.ndtKg, d.oferta.ndt1xKg * d.oferta.desconto, 1e-9);
  assert.ok(d.oferta.ndtKg >= ex.ndtKg - 1e-3);
});

test("FDN máxima de 1,2% do peso vivo limita a silagem", () => {
  const ex = calcularExigencia(vaca);
  const d = formularDieta({ exigencia: ex, alimentos: basicos(), limites: LIMITES_PADRAO });
  assert.ok(d.oferta.fdnPctPv <= 1.2 + 1e-6);
  const semLimite = formularDieta({ exigencia: ex, alimentos: basicos(), limites: { ...LIMITES_PADRAO, fdnMaxPctPv: 5 } });
  assert.ok(semLimite.oferta.fdnPctPv > 1.2, "sem o limite, a dieta mais barata passa de 1,2% do PV");
  assert.ok(d.oferta.concentradoPct > semLimite.oferta.concentradoPct);
});

test("calcário não vira enchimento: só o necessário para o cálcio", () => {
  const ex = calcularExigencia(vaca);
  const alimentos = basicos().map((a) => (a.id === "silagem-milho" ? { ...a, ndtPct: 63 } : a));
  const d = formularDieta({ exigencia: ex, alimentos, limites: LIMITES_PADRAO });
  const calcario = d.itens.find((i) => i.alimento.id === "calcario");
  assert.ok(calcario.pctMs < 1, `calcário em ${calcario.pctMs}% da MS`);
  assert.ok(d.oferta.caG <= ex.caDietaG * 1.5, "cálcio perto da exigência");
});
