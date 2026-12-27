import { test } from "node:test";
import assert from "node:assert/strict";
import { cortesOtimos, estatisticas, sugerirLotes, resumoDoLote, vacasParaAgrupar, dietaDoLote, compararOpcoes } from "../js/fazenda/agrupar.js";
import { ALIMENTOS_NASEM } from "../js/calc/formulacao.js";

const vaca = (id, leite, extra = {}) => ({ id, rotulo: `V${id}`, leite, del: 120, ordem: 2, primipara: false, peso: 600, ecc: 3,
  fim: false, recem: false, carencia: false, lote: null, ...extra });

test("cortes ótimos separam os grupos de leite", () => {
  const v = [8, 9, 10, 10, 11, 25, 26, 27, 28, 30];
  assert.deepEqual(cortesOtimos(v, 2, 3), [[0, 5], [5, 10]]);
  assert.equal(cortesOtimos(v, 4, 3), null); // não cabem 4 lotes de 3
  assert.deepEqual(cortesOtimos(v, 1, 5), [[0, 10]]);
});

test("estatísticas e alvo do lote (média + fator × DP, até a maior)", () => {
  const e = estatisticas([vaca(1, 10), vaca(2, 20), vaca(3, 30)]);
  assert.equal(e.media, 20);
  assert.equal(e.dp, 10);
  const alto = resumoDoLote({ nome: "Alta", tipo: "alto", vacas: [vaca(1, 10), vaca(2, 20), vaca(3, 30)] });
  assert.equal(alto.alvo, 30); // 20 + 10 = 30, a maior
  const baixo = resumoDoLote({ nome: "Baixa", tipo: "baixo", vacas: [vaca(1, 10), vaca(2, 20), vaca(3, 30)] });
  assert.equal(baixo.alvo, 25);
  assert.ok(alto.avisos.some((a) => a.includes("CV")));
});

test("sugere 1, 2 e 3 lotes com o mínimo; recém-parida vai para o alto e fim de lactação para o baixo", () => {
  const vacas = [8, 9, 10, 11, 12, 18, 19, 20, 21, 22, 30, 31, 32, 33, 34].map((l, i) => vaca(i + 1, l));
  vacas[0].recem = true; vacas[0].del = 10;   // 8 L, mas acabou de parir
  vacas[14].fim = true; vacas[14].del = 290;  // 34 L no fim? vai para o baixo
  const { opcoes } = sugerirLotes(vacas, { maxLotes: 3, minimo: 5 });
  assert.deepEqual(opcoes.map((o) => o.total), [1, 2, 3]);
  const tres = opcoes[2];
  const alto = tres.lotes.find((l) => l.tipo === "alto");
  const baixo = tres.lotes.find((l) => l.tipo === "baixo");
  assert.ok(alto.vacas.some((v) => v.id === 1));
  assert.ok(baixo.vacas.some((v) => v.id === 15));
  assert.ok(tres.avisos.length >= 2);
});

test("lotes próprios de recém-paridas e primíparas só com o mínimo", () => {
  const vacas = [
    ...[30, 31, 32, 33, 34].map((l, i) => vaca(i + 1, l, { recem: true, del: 10 })),
    ...[15, 16, 17, 18, 19].map((l, i) => vaca(i + 10, l, { primipara: true, ordem: 1 })),
    ...[20, 22, 24, 26, 28].map((l, i) => vaca(i + 20, l)),
  ];
  const { opcoes } = sugerirLotes(vacas, { maxLotes: 3, minimo: 5 });
  const tres = opcoes.find((o) => o.total === 3);
  assert.deepEqual(tres.lotes.map((l) => l.nome), ["Recém-paridas", "Primíparas", "Demais vacas"]);
  // mínimo maior: sem lote próprio de primíparas, com aviso
  const r = sugerirLotes(vacas, { maxLotes: 2, minimo: 6 });
  assert.ok(r.opcoes.every((o) => !o.lotes.some((l) => l.tipo === "primiparas")));
});

test("vacas do histórico: último leite em 30 dias, DEL, primípara e sem pesagem", () => {
  const animais = [
    { animal_id: 1, nome: "Mimosa", brinco: "10", categoria: "vaca_lactacao", prenhe: false },
    { animal_id: 2, nome: "Pintada", brinco: null, categoria: "vaca_lactacao", prenhe: true, previsao_parto: "2026-03-01" },
    { animal_id: 3, nome: "Garoa", categoria: "novilha_recria" },
  ];
  const historico = {
    eventos: [
      { a: 1, d: "2025-10-01", t: "parto", x: "Parto (1º)" },
      { a: 2, d: "2025-05-01", t: "parto", x: "Parto (3º)" },
      { a: 1, d: "2026-01-02", t: "peso", x: "⚖️ 520 kg · ECC 3,25" },
    ],
    leite: [{ a: 1, d: "2026-01-05", t: 20 }, { a: 1, d: "2026-01-10", t: 22 }, { a: 2, d: "2025-11-01", t: 15 }],
  };
  const { vacas, semPesagem } = vacasParaAgrupar({ animais, historico, hoje: "2026-01-15" });
  assert.equal(vacas.length, 1);
  assert.equal(vacas[0].leite, 22);
  assert.equal(vacas[0].primipara, true);
  assert.equal(vacas[0].peso, 520);
  assert.equal(vacas[0].ecc, 3.25);
  assert.equal(vacas[0].rotulo, "10 - Mimosa");
  assert.equal(semPesagem.length, 1);
  assert.equal(semPesagem[0].fim, true); // parto em 45 dias
});

test("dieta de maior margem por lote e comparação com 1 lote", () => {
  const nasem = (nome) => ALIMENTOS_NASEM.find((a) => a.nome === nome);
  const comPreco = (a, id, preco) => ({ id: String(id), nome: a.nome, tipo: a.tipo, msPct: a.msPct, pbPct: a.pbPct, ndtPct: a.ndtPct,
    fdnPct: a.fdnPct, eePct: a.eePct, amidoPct: a.amidoPct ?? null, caPct: a.caPct, pPct: a.pPct, minPct: null, maxPct: a.maxPct ?? null, precoKgMn: preco });
  const alimentos = [["Silagem de milho", 0.3], ["Milho grão moído", 1.4], ["Farelo de soja", 2.6],
    ["Calcário calcítico", 0.5], ["Fosfato bicálcico", 6]].map(([nome, preco], i) => comPreco(nasem(nome), i + 1, preco));
  const vacas = [8, 9, 10, 11, 12, 28, 29, 30, 31, 32].map((l, i) => vaca(i + 1, l));
  const { opcoes } = sugerirLotes(vacas, { maxLotes: 2, minimo: 5 });
  const r = compararOpcoes(opcoes, { alimentos, precoLeite: 2.5 });
  assert.ok(r.melhor, "achou uma opção");
  const um = r.opcoes.find((o) => o.total === 1);
  assert.ok(um.ok);
  assert.ok(r.melhor.margemDia >= um.margemDia);
  assert.ok(r.ganhoDia > 0, "dividir um rebanho com dois grupos de leite rende mais");
  assert.equal(r.melhor.total, 2);
  const d = dietaDoLote({ ...opcoes[0].lotes[0], pesoMedio: null }, { alimentos, precoLeite: 2.5 });
  assert.equal(d.ok, false); // sem peso nenhum
});
