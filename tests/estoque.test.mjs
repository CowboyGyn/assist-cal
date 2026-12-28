import { test } from "node:test";
import assert from "node:assert/strict";
import {
  contaNoEstoque, contasDoEstoque, mesesDoEstoque, resumoDoMes, sugestaoContagem, consumoPorMes,
  produtoParecido, fatorDaUnidade, quantidadeSugerida, lerConversao,
} from "../js/fazenda/estoque.js";

test("conta no estoque: o grupo e as contas de dentro dele (= conta_no_estoque do banco)", () => {
  assert.equal(contaNoEstoque("2.01.01.01", ["2.01.01"]), true);
  assert.equal(contaNoEstoque("2.01.01", ["2.01.01"]), true);
  assert.equal(contaNoEstoque("2.01.011", ["2.01.01"]), false);
  assert.equal(contaNoEstoque("2.03.01.01", ["2.01.01"]), false);
  const plano = [{ id: 1, codigo: "2.01.01.02", tipo: "despesa" }, { id: 2, codigo: "2.01.01.01", tipo: "despesa" },
    { id: 3, codigo: "2.03.01.01", tipo: "despesa" }, { id: 4, codigo: "1.01.01", tipo: "receita" }];
  assert.deepEqual(contasDoEstoque(plano, ["2.01.01"]).map((c) => c.id), [2, 1]);
});

const MESES = [
  { produto_id: 1, mes: "2026-11-01", qtd_ini: 1000, qtd_ent: 500, qtd_sugerida: 0, val_ini: 1000, val_ent: 600, val_sai: 640, val_fim: 960,
    estimado: false, alertas: [], centros: [{ centro_id: 1, valor: 640 }] },
  { produto_id: 2, mes: "2026-11-01", qtd_ini: 10000, qtd_ent: 0, qtd_sugerida: 830, val_ini: 10000, val_ent: 0, val_sai: 830, val_fim: 9170,
    estimado: true, alertas: ["Mês sem contagem"], centros: [{ centro_id: 1, valor: 590 }, { centro_id: 2, valor: 240 }] },
  { produto_id: 1, mes: "2026-12-01", qtd_ini: 900, qtd_ent: 0, qtd_sugerida: 0, val_ini: 960, val_ent: 0, val_sai: 0, val_fim: 960,
    estimado: true, alertas: [], centros: [] },
];

test("meses do mais novo ao mais velho", () => {
  assert.deepEqual(mesesDoEstoque(MESES), ["2026-12-01", "2026-11-01"]);
});

test("resumo do mês: soma dos produtos e a saída por centro (igual aos testes 119 e 120)", () => {
  const r = resumoDoMes(MESES, "2026-11-01");
  assert.equal(r.linhas.length, 2);
  assert.deepEqual(r.total, { val_ini: 11000, val_ent: 600, val_sai: 1470, val_fim: 10130 });
  assert.deepEqual(r.centros, { 1: 1230, 2: 240 });
  assert.equal(r.estimado, true);
  assert.equal(r.alertas, 1);
});

test("sugestão da contagem: tinha + entrou − o que as dietas pediam; sem dieta = null", () => {
  assert.equal(sugestaoContagem(MESES[1]), 9170);
  assert.equal(sugestaoContagem(MESES[0]), null);
  assert.equal(sugestaoContagem({ qtd_ini: 10, qtd_ent: 0, qtd_sugerida: 30 }), 0);
});

test("consumo por mês para o gráfico", () => {
  assert.deepEqual(consumoPorMes(MESES), [
    { mes: "2026-11-01", valor: 1470, estimado: true },
    { mes: "2026-12-01", valor: 0, estimado: true },
  ]);
});

const PRODUTOS = [
  { id: 1, nome: "Ração 22% Vacas", unidade: "kg", conta_id: 10, conversoes: { saco: 40 } },
  { id: 2, nome: "Milho moído", unidade: "kg", conta_id: 11, conversoes: {} },
  { id: 3, nome: "Sal mineral 80", unidade: "kg", conta_id: 12, conversoes: { saco: 25 } },
  { id: 4, nome: "Ração velha", unidade: "kg", conta_id: 10, ativo: false },
];

test("produto parecido com a descrição da nota", () => {
  assert.equal(produtoParecido(PRODUTOS, "RACAO 22% VACAS LEITE SC 40KG")?.id, 1);
  assert.equal(produtoParecido(PRODUTOS, "Milho moido grosso")?.id, 2);
  assert.equal(produtoParecido(PRODUTOS, "SAL MINERAL 80 P SC 25")?.id, 3);
  assert.equal(produtoParecido(PRODUTOS, "Frete"), null);
  assert.notEqual(produtoParecido(PRODUTOS, "Ração velha")?.id, 4, "inativo não é sugerido");
});

test("conversão: unidade da nota → unidade do produto", () => {
  assert.equal(fatorDaUnidade(PRODUTOS[0], "SC"), 40);
  assert.equal(fatorDaUnidade(PRODUTOS[0], "sacos"), 40);
  assert.equal(fatorDaUnidade(PRODUTOS[0], "KG"), 1);
  assert.equal(fatorDaUnidade(PRODUTOS[0], "t"), 1000);
  assert.equal(fatorDaUnidade(PRODUTOS[1], "SC"), null);
  assert.equal(quantidadeSugerida(PRODUTOS[0], 10, "SC"), 400);
  assert.equal(quantidadeSugerida(PRODUTOS[2], 4, "sc"), 100);
  assert.equal(quantidadeSugerida(PRODUTOS[1], 10, "SC"), null);
  assert.equal(quantidadeSugerida(PRODUTOS[0], null, "SC"), null);
});

test("conversão digitada: um campo só, 'saco = 40'", () => {
  assert.deepEqual(lerConversao("saco = 40"), { nome: "saco", fator: 40 });
  assert.deepEqual(lerConversao("1 saco =25kg"), { nome: "saco", fator: 25 });
  assert.deepEqual(lerConversao("Fardo = 12,5"), { nome: "fardo", fator: 12.5 });
  assert.deepEqual(lerConversao("tonelada = 1.000"), { nome: "tonelada", fator: 1000 });
  assert.equal(lerConversao(""), null);
  assert.throws(() => lerConversao("40"), /saco = 40/);
  assert.throws(() => lerConversao("saco"), /saco = 40/);
  assert.throws(() => lerConversao("saco = 0"), /maior que zero/);
});
