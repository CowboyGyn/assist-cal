// Cadastro em massa dos animais (animaislote.js + xlsx.js, script 116).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { COLUNAS, lerColado, lerMatriz, lerData, conferirLote, idadeDaMae } from "../js/fazenda/animaislote.js";
import { lerXlsx, criarModeloXlsx } from "../js/fazenda/xlsx.js";

const HOJE = "2026-12-28";
const ctx = {
  hoje: HOJE,
  touros: [{ id: 1, nome: "JEDHOT", codigo: "7HO12345" }],
  animais: [{ animal_id: 19, brinco: "10", nome: "Mimosa", sexo: "femea", data_nascimento: "2020-01-01" }],
  financeiro: false,
};
const linha = (n, valores) => ({ linha: n, valores });

test("lerData aceita os jeitos comuns e recusa data que não existe", () => {
  assert.equal(lerData("10/01/2022", HOJE), "2022-01-10");
  assert.equal(lerData("1/2/22", HOJE), "2022-02-01");
  assert.equal(lerData("10012022", HOJE), "2022-01-10");
  assert.equal(lerData("100199", HOJE), "1999-01-10");
  assert.equal(lerData("2022-01-10", HOJE), "2022-01-10");
  assert.equal(lerData("44571", HOJE), "2022-01-10"); // nº de série do Excel
  assert.equal(lerData("31/02/2022", HOJE), null);
  assert.equal(lerData("ontem", HOJE), null);
});

test("idade da mãe no parto: mesma regra do banco", () => {
  assert.equal(idadeDaMae("2025-01-01", false, "2026-01-01", false)[0], "erro");   // 12 meses
  assert.equal(idadeDaMae("2025-01-01", true, "2026-01-01", false)[0], "aviso");   // aproximada
  assert.equal(idadeDaMae("2024-06-01", false, "2026-01-01", false)[0], "aviso");  // 19 meses: precoce
  assert.equal(idadeDaMae("2020-01-01", false, "2026-01-01", false)[0], null);
});

test("colado do Excel com títulos: acha as colunas pelo nome, em qualquer ordem", () => {
  const r = lerColado("Nome\tSexo *\tData de nascimento *\tXis\nEstrela\tFêmea\t10/01/2022\t1\n\n\"Lua\"\tF\t44571\t");
  assert.equal(r.semTitulo, false);
  assert.deepEqual(r.desconhecidas, ["Xis"]);
  assert.deepEqual(r.linhas, [
    linha(2, { nome: "Estrela", sexo: "Fêmea", nascimento: "10/01/2022" }),
    linha(3, { nome: "Lua", sexo: "F", nascimento: "44571" }),
  ]);
});

test("colado sem títulos: a ordem do modelo", () => {
  const r = lerColado("033\tMimosa\tFêmea\t10/03/2020");
  assert.equal(r.semTitulo, true);
  assert.deepEqual(r.linhas[0], linha(1, { brinco: "033", nome: "Mimosa", sexo: "Fêmea", nascimento: "10/03/2020" }));
});

test("lote certo: vaca prenhe em lactação, cria ligada à mãe da planilha, pai pelo touro", () => {
  const r = conferirLote([
    linha(2, { nome: "Cria", sexo: "Fêmea", nascimento: "01/09/2026", mae: "estrela", pai: "jedhot" }),
    linha(3, { brinco: "033", nome: "Estrela", sexo: "Fêmea", nascimento: "10/03/2020", nascAprox: "Sim",
      raca: "girolando", fracao: "1/2", origem: "Comprado", entrada: "01/01/2025", valor: "9.000,00",
      partos: "3", ultimoParto: "01/09/2026", situacaoHoje: "Em lactação",
      diasPrenhe: "40", tipoCobertura: "IATF", touroCobertura: "7HO 12345" }),
    linha(4, { nome: "Rambo", sexo: "Macho", nascimento: "01/01/2024", mae: "Mimosa", pai: "Touro de fora" }),
  ], ctx);
  assert.equal(r.erros, 0, JSON.stringify(r.itens));
  const [cria, estrela, rambo] = r.pacote.animais;
  assert.equal(cria.mae_linha, 3);
  assert.equal(cria.pai_touro_id, 1);
  assert.equal(estrela.valor_compra, 9000);
  assert.equal(estrela.despesa, undefined);
  assert.deepEqual(estrela.situacao_inicial, { partos: 3, ultimo_parto: "2026-09-01", parto_aproximado: false });
  assert.equal(estrela.prenhez.tipo, "iatf");
  assert.equal(estrela.prenhez.touro_id, 1);
  assert.equal(estrela.prenhez.data_cobertura, "2026-11-18");
  assert.equal(rambo.mae_id, 19);
  assert.equal(rambo.pai_texto, "Touro de fora");
  assert.ok(r.itens[2].avisos.some((a) => a.includes("não cadastrado")));
});

test("erros por linha: obrigatórios, lista, data, repetidos, macho com parto, elite sem financeiro", () => {
  const r = conferirLote([
    linha(2, { sexo: "Fêmea", nascimento: "01/01/2024" }),
    linha(3, { brinco: "A1", sexo: "Vaquinha", nascimento: "01/01/2024" }),
    linha(4, { brinco: "A2", sexo: "Fêmea", nascimento: "32/01/2024" }),
    linha(5, { brinco: "A3", sexo: "Fêmea", nascimento: "01/01/2024" }),
    linha(6, { brinco: "a3", sexo: "Fêmea", nascimento: "01/01/2024" }),
    linha(7, { brinco: "10", sexo: "Fêmea", nascimento: "01/01/2024" }),
    linha(8, { brinco: "A5", sexo: "Macho", nascimento: "01/01/2022", partos: "1", ultimoParto: "01/01/2025", situacaoHoje: "Seca" }),
    linha(9, { brinco: "A6", sexo: "Fêmea", nascimento: "01/01/2022", elite: "Sim", valorElite: "10000" }),
  ], ctx);
  const erro = (n) => r.itens.find((i) => i.linha === n).erros.join(" | ");
  assert.match(erro(2), /brinco ou o nome/);
  assert.match(erro(3), /Vaquinha" não está na lista/);
  assert.match(erro(4), /não é uma data/);
  assert.equal(erro(5), "");
  assert.match(erro(6), /repetido \(linha 5\)/);
  assert.match(erro(7), /Já existe animal ativo/);
  assert.match(erro(8), /só para fêmeas/);
  assert.match(erro(9), /financeiro/);
  assert.equal(r.erros, 7);
  assert.equal(r.pacote, null);
});

test("mãe: nova demais, macho, não achada (fica o nome)", () => {
  const r = conferirLote([
    linha(2, { nome: "Mãe nova", sexo: "Fêmea", nascimento: "01/01/2025" }),
    linha(3, { nome: "Cria A", sexo: "Fêmea", nascimento: "01/01/2026", mae: "Mãe nova" }),
    linha(4, { nome: "Boi", sexo: "Macho", nascimento: "01/01/2020" }),
    linha(5, { nome: "Cria B", sexo: "Fêmea", nascimento: "01/06/2026", mae: "Boi" }),
    linha(6, { nome: "Cria C", sexo: "Fêmea", nascimento: "01/06/2026", mae: "Desconhecida" }),
  ], ctx);
  const it = (n) => r.itens.find((i) => i.linha === n);
  assert.match(it(3).erros.join(), /12 meses no parto/);
  assert.match(it(5).erros.join(), /não é fêmea/);
  assert.equal(it(6).erros.length, 0);
  assert.match(it(6).avisos.join(), /fica só o nome/);
});

test("mais de 500 linhas: erro geral", () => {
  const muitas = Array.from({ length: 501 }, (_, i) => linha(i + 2, { brinco: `B${i}`, sexo: "Fêmea", nascimento: "01/01/2024" }));
  const r = conferirLote(muitas, ctx);
  assert.equal(r.geral.length, 1);
  assert.equal(r.pacote, null);
});

test("lê um .xlsx salvo pelo Excel (compactado, textos compartilhados, datas)", async () => {
  const buf = await readFile(new URL("./dados_animais_exemplo.xlsx", import.meta.url));
  const { aba, matriz } = await lerXlsx(buf, "Animais");
  assert.equal(aba, "Animais");
  const r = lerMatriz(matriz);
  assert.deepEqual(r.desconhecidas, ["Coluna estranha"]);
  assert.deepEqual(r.linhas[0].valores, {
    brinco: "033", nome: "Mimosa", sexo: "Fêmea", nascimento: "2020-03-10",
    partos: "3", ultimoParto: "2026-09-01", situacaoHoje: "Em lactação",
  });
  assert.equal(r.linhas[1].valores.nome, "Filha & Cia");
  const c = conferirLote(r.linhas, { ...ctx, animais: [] });
  assert.equal(c.erros, 0, JSON.stringify(c.itens));
  assert.equal(c.pacote.animais[1].mae_linha, 2);
});

test("o modelo criado pelo app é lido de volta com os mesmos títulos", async () => {
  const zip = criarModeloXlsx(COLUNAS, { instrucoes: ["Como preencher", "Uma linha por animal."] });
  const { matriz, abas } = await lerXlsx(zip.buffer);
  assert.deepEqual(abas, ["Animais", "Instruções"]);
  assert.equal(matriz[0].length, COLUNAS.length);
  assert.equal(matriz[0][2], "Sexo *");
  assert.equal(lerMatriz([matriz[0], ["", "Lua", "Fêmea", "01/01/2024"]]).linhas[0].valores.nome, "Lua");
});

test("mãe repetida na planilha: vale a 1ª linha, a repetida tem o erro dela", () => {
  const r = conferirLote([
    linha(2, { brinco: "LT1", sexo: "Fêmea", nascimento: "10/03/2020" }),
    linha(3, { nome: "Cria", sexo: "Fêmea", nascimento: "01/10/2026", mae: "LT1" }),
    linha(5, { brinco: "LT1", sexo: "Fêmea", nascimento: "01/01/2024" }),
  ], ctx);
  const it = (n) => r.itens.find((i) => i.linha === n);
  assert.deepEqual(it(3).erros, []);
  assert.equal(it(3).dados.mae_linha, 2);
  assert.match(it(5).erros.join(), /repetido \(linha 2\)/);
});
