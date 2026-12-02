import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularExigencia, gestacao, ndtPorEm } from "../js/calc/exigencia.js";

const perto = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

test("gestação confere com a Tabela 3-3 da NASEM (bezerro de 44 kg)", () => {
  for (const [dia, ell, pm] of [[200, 1.4, 125], [220, 2.0, 185], [250, 3.5, 320], [275, 5.4, 489]]) {
    const g = gestacao(dia, 44, 650);
    perto(g.ell, ell, 0.05);
    perto(g.np / 0.33, pm, 2);
  }
  assert.equal(gestacao(0, 44, 650).ell, 0);
  assert.equal(gestacao(150, 44, 650).ca, 0); // Ca do feto só depois de 190 dias
  assert.ok(gestacao(270, 44, 715).ca > 9); // "pode passar de 10 g/dia" no fim da gestação
});

test("PM da vaca em lactação confere com a Tabela 6-5 (650 kg, 26 kg de MS, 34% de FDN, 1.000 g de proteína)", () => {
  const leiteKg = 1000 / (3.2 * 0.951 * 10);
  const r = calcularExigencia({ categoria: "lactacao", pesoKg: 650, leiteKg, gorduraPct: 3.5, proteinaLeitePct: 3.2, cmsKg: 26, fdnPct: 34 });
  perto(r.pmG, 2122, 1);
});

test("novilhas conferem com a Tabela 11-3 (peso adulto de 700 kg)", () => {
  const base = { categoria: "novilha", pesoAdultoKg: 700, fdnPct: 38.8 };
  let r = calcularExigencia({ ...base, pesoKg: 336, ganhoKg: 0.84, cmsKg: 8.0 });
  perto(r.emMcal, 18.3, 0.1);
  perto(r.pmG, 750, 3);
  assert.equal(r.pmMinimoMe, true);
  perto(r.dieta.pbPct, 13.3, 0.15);
  r = calcularExigencia({ ...base, pesoKg: 112, ganhoKg: 0.7, cmsKg: 3.3 });
  perto(r.emMcal, 8.8, 0.1);
  perto(r.pmG, 433, 3);
  r = calcularExigencia({ ...base, pesoKg: 420, ganhoKg: 0.98, cmsKg: 9.3 });
  perto(r.emMcal, 22.3, 0.1);
  perto(r.pmG, 848, 3);
});

test("vaca em lactação: energia do leite, consumo previsto e minerais", () => {
  const r = calcularExigencia({ categoria: "lactacao", pesoKg: 500, leiteKg: 20, gorduraPct: 3.5 });
  // Eq. 3-14a: 9,29 × 0,035 + 5,5 × 0,032 + 3,95 × 0,0485 = 0,693 Mcal/kg
  perto(r.ellLeiteKg, 0.693, 0.001);
  perto(r.energia.find((e) => e.nome === "Mantença").ell, 0.1 * 500 ** 0.75);
  perto(r.ellMcal, 10.57 + 13.86, 0.02);
  perto(r.cmsPrevistoKg, 16.95, 0.02);
  // Ca do leite: (0,295 + 0,239 × 3,043) × 20; P: 20 × (0,49 + 0,13 × 3,043)
  perto(r.calcio.find((c) => c.nome === "Leite").g, (0.295 + 0.239 * 3.2 * 0.951) * 20);
  perto(r.fosforo.find((c) => c.nome === "Leite").g, 20 * (0.49 + 0.13 * 3.2 * 0.951));
  perto(r.caDietaG, r.caAbsG / 0.45);
  perto(r.pbG, r.pmG / 0.7);
  // Mais leite, mais exigência; perda de peso dá crédito de energia.
  const mais = calcularExigencia({ categoria: "lactacao", pesoKg: 500, leiteKg: 30, gorduraPct: 3.5 });
  assert.ok(mais.ellMcal > r.ellMcal && mais.pmG > r.pmG);
  const perdendo = calcularExigencia({ categoria: "lactacao", pesoKg: 500, leiteKg: 20, gorduraPct: 3.5, variacaoPesoKg: -0.5 });
  perto(r.ellMcal - perdendo.ellMcal, 2.8);
  // Primípara come menos que multípara (Eq. 2-1).
  const primipara = calcularExigencia({ categoria: "lactacao", pesoKg: 500, leiteKg: 20, gorduraPct: 3.5, primipara: true });
  assert.ok(primipara.cmsPrevistoKg < r.cmsPrevistoKg);
});

test("vaca seca: consumo pela Eq. 12-1, PB mínima de 12% e caminhada", () => {
  const r = calcularExigencia({ categoria: "seca", pesoKg: 500 });
  assert.equal(r.diasGestacao, 250);
  perto(r.cmsPrevistoKg, 500 * 0.0183, 0.01);
  assert.equal(r.pbPeloMinimo, true);
  perto(r.dieta.pbPct, 12);
  const andando = calcularExigencia({ categoria: "seca", pesoKg: 500, caminhadaKm: 4 });
  perto(andando.ellMcal - r.ellMcal, 0.00035 * 500 * 4);
  // Perto do parto o consumo cai (semana −1).
  const perto1 = calcularExigencia({ categoria: "seca", pesoKg: 500, diasGestacao: 273 });
  assert.ok(perto1.cmsPrevistoKg < r.cmsPrevistoKg);
});

test("NDT equivalente e validações", () => {
  perto(ndtPorEm(2.3), (2.3 + 0.45) / 1.01 / 0.04409);
  assert.throws(() => calcularExigencia({ categoria: "lactacao", pesoKg: 500, gorduraPct: 3.5 }), /Leite/);
  assert.throws(() => calcularExigencia({ categoria: "lactacao", pesoKg: 500, leiteKg: 20 }), /Gordura/);
  assert.throws(() => calcularExigencia({ categoria: "novilha", pesoKg: 520 }), /peso adulto/);
  assert.throws(() => calcularExigencia({ categoria: "boi", pesoKg: 500 }), /categoria/);
  assert.throws(() => calcularExigencia({ categoria: "lactacao", pesoKg: 500, leiteKg: 0, gorduraPct: 3.5, variacaoPesoKg: -2 }), /perda de peso/);
});
