import { test } from "node:test";
import assert from "node:assert/strict";
import {
  toneladasDoSilo, dividirCusto, modoDoProduto, custoPorKg, parcelasDosMeses, fechamentoAtivo,
} from "../js/fazenda/safra.js";

test("toneladas pelo silo: 30 × 6 × 2,5 m a 600 kg/m³ = 270 t", () => {
  assert.equal(toneladasDoSilo({ comprimento: 30, largura: 6, altura: 2.5 }), 270);
  assert.equal(toneladasDoSilo({ comprimento: 30, largura: 6, altura: 2.5, densidade: 650 }), 292.5);
  assert.equal(toneladasDoSilo({ comprimento: 30, largura: 0, altura: 2.5 }), null);
  assert.equal(toneladasDoSilo({ comprimento: "x", largura: 6, altura: 2 }), null);
});

test("dividir o custo: o último leva o centavo (igual ao banco)", () => {
  assert.deepEqual(dividirCusto(5000, [80, 20]), [4000, 1000]);
  assert.deepEqual(dividirCusto(100, [33.33, 33.33, 33.34]), [33.33, 33.33, 33.34]);
  assert.deepEqual(dividirCusto(10, [33, 33, 34]), [3.3, 3.3, 3.4]);
  const v = dividirCusto(1000.01, [50, 50]);
  assert.equal(Math.round((v[0] + v[1]) * 100), 100001);
});

test("modo: estoque só com o estoque ligado, a data do início em diante e a conta num grupo", () => {
  const cfg = { ativo: true, inicio: "2026-12-01", grupos: ["2.01.01"] };
  assert.equal(modoDoProduto(cfg, "2026-12-20", "2.01.01.04"), "estoque");
  assert.equal(modoDoProduto(cfg, "2026-11-30", "2.01.01.04"), "meses");
  assert.equal(modoDoProduto(cfg, "2026-12-20", "2.02.09"), "meses");
  assert.equal(modoDoProduto(null, "2026-12-20", "2.01.01.04"), "meses");
  assert.equal(modoDoProduto({ ...cfg, ativo: false }, "2026-12-20", "2.01.01.04"), "meses");
});

test("custo por kg de matéria natural", () => {
  assert.equal(custoPorKg(4000, 100), 0.04);
  assert.equal(custoPorKg(4000, 0), null);
});

test("partes nos meses de uso: começa no mês seguinte e o centavo vai no último", () => {
  assert.deepEqual(parcelasDosMeses(1000, 4, "2026-12-20"), [
    { mes: "2027-01-01", valor: 250 }, { mes: "2027-02-01", valor: 250 },
    { mes: "2027-03-01", valor: 250 }, { mes: "2027-04-01", valor: 250 },
  ]);
  const p = parcelasDosMeses(100, 3, "2026-11-05");
  assert.deepEqual(p.map((x) => x.mes), ["2026-12-01", "2027-01-01", "2027-02-01"]);
  assert.equal(Math.round(p.reduce((t, x) => t + x.valor, 0) * 100), 10000);
  assert.deepEqual(parcelasDosMeses(100, 0, "2026-11-05"), []);
});

test("fechamento ativo de uma safra", () => {
  assert.equal(fechamentoAtivo({ fechamentos: [{ id: 1, situacao: "anulado" }] }), null);
  assert.equal(fechamentoAtivo({ fechamentos: [{ id: 1, situacao: "anulado" }, { id: 2, situacao: "ativo" }] }).id, 2);
  assert.equal(fechamentoAtivo(null), null);
});
