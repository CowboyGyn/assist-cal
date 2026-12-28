import { test } from "node:test";
import assert from "node:assert/strict";
import { somaPartes, divisaoNaData, partesDoValor, conferirPartes, textoPartes } from "../js/fazenda/rateio.js";

const centros = [
  { id: 1, nome: "Pecuária de Leite", tipo: "custo", ativo: true },
  { id: 2, nome: "Recria", tipo: "custo", ativo: true },
  { id: 7, nome: "Safra Milho", tipo: "safra", ativo: true },
  { id: 9, nome: "Energia", tipo: "rateio", ativo: true },
  { id: 5, nome: "Velho", tipo: "custo", ativo: false },
];
const periodos = [
  { id: 1, centro_id: 9, vale_desde: "2026-11-01", vale_ate: "2026-11-30", situacao: "ativo", partes: [{ centro_id: 1, pct: 70 }, { centro_id: 2, pct: 30 }] },
  { id: 2, centro_id: 9, vale_desde: "2026-12-01", vale_ate: null, situacao: "ativo", partes: [{ centro_id: 1, pct: 50 }, { centro_id: 7, pct: 50 }] },
  { id: 3, centro_id: 9, vale_desde: "2026-10-01", vale_ate: "2026-10-31", situacao: "anulado", partes: [] },
];

test("divisão que vale na data (com vale até e sem fim; anulada não conta)", () => {
  assert.equal(divisaoNaData(periodos, 9, "2026-11-10").id, 1);
  assert.equal(divisaoNaData(periodos, 9, "2026-11-30").id, 1);
  assert.equal(divisaoNaData(periodos, 9, "2027-05-01").id, 2);
  assert.equal(divisaoNaData(periodos, 9, "2026-10-15"), null);
  assert.equal(divisaoNaData(periodos, 1, "2026-12-10"), null);
});

test("partes do valor: centavo que sobra vai para a última (igual ao banco)", () => {
  assert.deepEqual(partesDoValor(100, periodos[0].partes), [{ centro_id: 1, valor: 70 }, { centro_id: 2, valor: 30 }]);
  assert.deepEqual(partesDoValor(101, periodos[1].partes), [{ centro_id: 1, valor: 50.5 }, { centro_id: 7, valor: 50.5 }]);
  const tres = partesDoValor(10, [{ centro_id: 1, pct: 33.33 }, { centro_id: 2, pct: 33.33 }, { centro_id: 7, pct: 33.34 }]);
  assert.deepEqual(tres.map((p) => p.valor), [3.33, 3.33, 3.34]);
  assert.equal(partesDoValor(0.01, [{ centro_id: 1, pct: 50 }, { centro_id: 2, pct: 50 }]).reduce((s, p) => s + p.valor, 0), 0.01);
});

test("conferir a divisão: as mesmas recusas do banco", () => {
  assert.equal(conferirPartes([{ centro_id: 1, pct: 70 }, { centro_id: 2, pct: 30 }], centros), null);
  assert.match(conferirPartes([{ centro_id: 1, pct: 100 }], centros), /pelo menos 2/);
  assert.match(conferirPartes([{ centro_id: 1, pct: 50 }, { centro_id: 2, pct: 40 }], centros), /somar 100% \(está em 90%\)/);
  assert.match(conferirPartes([{ centro_id: 1, pct: 50 }, { centro_id: 9, pct: 50 }], centros), /outro centro de rateio/);
  assert.match(conferirPartes([{ centro_id: 1, pct: 50 }, { centro_id: 1, pct: 50 }], centros), /duas vezes/);
  assert.match(conferirPartes([{ centro_id: 1, pct: 50 }, { centro_id: 5, pct: 50 }], centros), /ativos/);
  assert.match(conferirPartes([{ centro_id: 1, pct: 50.005 }, { centro_id: 2, pct: 49.995 }], centros), /2 casas/);
  assert.equal(somaPartes([{ pct: 33.33 }, { pct: 33.33 }, { pct: 33.34 }]), 100);
});

test("texto da divisão", () => {
  assert.equal(textoPartes([{ centro_id: 1, pct: 70 }, { centro_id: 2, pct: 30.5 }], centros), "Pecuária de Leite 70% · Recria 30,5%");
});
