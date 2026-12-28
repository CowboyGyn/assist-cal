// Minha Fazenda: CADASTRO EM MASSA dos animais (script 116, operação animais_lote). Sem tela: testado no Node.
// As linhas vêm da tabela da tela (colada do Excel) ou do modelo .xlsx (xlsx.js); as duas viram
// { linha, valores: {id: texto} } e passam pela MESMA conferência. Cada linha usa as regras do
// cadastro de um animal (montarAnimal) + as regras da planilha: repetidos, mãe na planilha ou no
// rebanho, idade da mãe no parto, touro pelo nome. O banco confere tudo de novo (tudo ou nada).
import { montarAnimal, RACAS, FRACOES } from "./animalnovo.js";

export const MAXIMO = 500;

const SEXOS = { femea: "Fêmea", macho: "Macho" };
const SIM_NAO = { sim: "Sim", nao: "Não" };
const ORIGENS = { nascido: "Nascido na fazenda", comprado: "Comprado", doado: "Doado", outro: "Outro" };
const SITUACOES = { lactacao: "Em lactação", seca: "Seca" };
const TIPOS = { ia: "IA", iatf: "IATF", monta: "Monta natural", te: "TE / FIV" };
const LISTA_FRACOES = Object.fromEntries(FRACOES.map((f) => [f, f]));
// outros jeitos de escrever que também valem
const APELIDOS = {
  sexo: { f: "femea", m: "macho", vaca: "femea", touro: "macho" },
  origem: { nascido: "nascido", recebido_em_doacao: "doado", doacao: "doado", compra: "comprado" },
  situacaoHoje: { lactacao: "lactacao", lactando: "lactacao", seca: "seca" },
  tipoCobertura: { inseminacao: "ia", monta: "monta", te: "te", fiv: "te", te_fiv: "te" },
  nascAprox: { s: "sim", n: "nao" }, partoAprox: { s: "sim", n: "nao" }, elite: { s: "sim", n: "nao" },
};

// As colunas, NA ORDEM do modelo. Os títulos são os mesmos da planilha do terminal
// (planilha_animais.py), então uma planilha antiga também é lida. obrig = sempre obrigatória.
export const COLUNAS = [
  { id: "brinco", titulo: "Brinco", tipo: "texto", explica: "Número do brinco. Brinco OU nome: pelo menos um." },
  { id: "nome", titulo: "Nome", tipo: "texto", explica: "Nome do animal. Brinco OU nome: pelo menos um." },
  { id: "sexo", titulo: "Sexo", obrig: true, lista: SEXOS, explica: "Fêmea ou Macho." },
  { id: "nascimento", titulo: "Data de nascimento", obrig: true, tipo: "data", explica: "dd/mm/aaaa. Se não souber o dia, ponha uma data próxima e marque Sim na coluna seguinte." },
  { id: "nascAprox", titulo: "Nascimento aproximado", lista: SIM_NAO, explica: "Sim = a data de nascimento é aproximada. Vazio = Não." },
  { id: "raca", titulo: "Raça", lista: RACAS, explica: "Escolha da lista." },
  { id: "fracao", titulo: "Fração Holandês", lista: LISTA_FRACOES, explica: "Para Girolando e mestiças: fração de sangue HOLANDÊS." },
  { id: "pelagem", titulo: "Pelagem / sinais", tipo: "texto", explica: "Ajuda a identificar quando o brinco cai." },
  { id: "mae", titulo: "Mãe (brinco ou nome)", tipo: "texto", explica: "Brinco ou nome da mãe. Se ela estiver nesta planilha ou já cadastrada, as duas ficam ligadas." },
  { id: "pai", titulo: "Pai (touro ou sêmen)", tipo: "texto", explica: "Nome do touro ou código do sêmen. Touro cadastrado na fazenda fica ligado." },
  { id: "origem", titulo: "Origem", lista: ORIGENS, explica: "Vazio = Nascido na fazenda." },
  { id: "entrada", titulo: "Data de entrada", tipo: "data", explica: "Comprado ou doado: quando chegou na fazenda (obrigatória)." },
  { id: "valor", titulo: "Valor de compra (R$)", tipo: "valor", explica: "Só informativo: NÃO lança despesa." },
  { id: "elite", titulo: "Elite", lista: SIM_NAO, explica: "Sim = genética diferenciada, com valor próprio no inventário (só quem vê o financeiro)." },
  { id: "valorElite", titulo: "Valor elite (R$)", tipo: "valor", explica: "Obrigatório se Elite = Sim." },
  { id: "motivoElite", titulo: "Motivo elite", tipo: "texto", explica: "Ex.: genômica alta, filha do touro X." },
  { id: "desmama", titulo: "Data da desmama", tipo: "data", explica: "Bezerro(a) já desmamado(a): quando foi. Vazio = ainda mama (ou não sabe)." },
  { id: "liberacao", titulo: "Liberada para cobertura em", tipo: "data", explica: "Só NOVILHA (nunca pariu) já liberada para cobertura: desde quando." },
  { id: "partos", titulo: "Nº de partos", tipo: "inteiro", explica: "Só vaca que JÁ PARIU: quantos partos até hoje (1 a 15). Vazio = nunca pariu." },
  { id: "ultimoParto", titulo: "Data do último parto", tipo: "data", explica: "Obrigatória com o Nº de partos." },
  { id: "partoAprox", titulo: "Último parto aproximado", lista: SIM_NAO, explica: "Sim = a data do último parto é aproximada." },
  { id: "situacaoHoje", titulo: "Situação hoje", lista: SITUACOES, explica: "Obrigatória com o Nº de partos: Em lactação ou Seca." },
  { id: "secaEm", titulo: "Data da secagem", tipo: "data", explica: "Só para Seca. Vazio = último parto + 305 dias (aproximada)." },
  { id: "cobertura", titulo: "Prenhe: data da cobertura", tipo: "data", explica: "Só fêmea PRENHE hoje: data da cobertura (IA, monta...). Ou preencha a coluna seguinte." },
  { id: "diasPrenhe", titulo: "Prenhe: dias de prenhez", tipo: "inteiro", explica: "Se não sabe a data da cobertura: de quantos dias está prenhe hoje (20 a 300)." },
  { id: "tipoCobertura", titulo: "Prenhe: tipo da cobertura", lista: TIPOS, explica: "Obrigatório para prenhe: IA, IATF, Monta natural ou TE / FIV." },
  { id: "touroCobertura", titulo: "Prenhe: touro", tipo: "texto", explica: "Touro ou sêmen da prenhez (opcional)." },
  { id: "obs", titulo: "Observações", tipo: "texto", explica: "" },
];

// sem acento, minúsculas, sem pontuação: "Fêmea " -> "femea"; "Em lactação" -> "em_lactacao"
export function simples(t) {
  return String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9/]+/g, "_").replace(/^_+|_+$/g, "");
}
const igual = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

// ---------- leitura da tabela colada do Excel (colunas separadas por TAB) ----------
function celulas(linha) {
  return linha.split("\t").map((c) => {
    const t = c.trim();
    return t.length >= 2 && t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1).replace(/""/g, '"') : t;
  });
}

// matriz (linhas de células) -> { linhas: [{linha, valores}], desconhecidas, semTitulo }
// Com a linha de títulos: acha as colunas pelo título; sem ela: a ordem do modelo.
export function lerMatriz(matriz) {
  const titulos = Object.fromEntries(COLUNAS.map((c) => [simples(c.titulo), c.id]));
  const primeira = (matriz[0] || []).map((t) => titulos[simples(String(t).replace(/\*$/, ""))]);
  const comTitulo = primeira.filter(Boolean).length >= 2;
  const mapa = comTitulo ? primeira : COLUNAS.map((c) => c.id);
  const desconhecidas = comTitulo
    ? (matriz[0] || []).filter((t, i) => String(t ?? "").trim() && !primeira[i]).map(String) : [];
  const linhas = [];
  matriz.slice(comTitulo ? 1 : 0).forEach((cel, i) => {
    const valores = {};
    mapa.forEach((id, j) => { if (id && String(cel[j] ?? "").trim()) valores[id] = String(cel[j]).trim(); });
    if (Object.keys(valores).length) linhas.push({ linha: i + (comTitulo ? 2 : 1), valores });
  });
  return { linhas, desconhecidas, semTitulo: !comTitulo };
}

// texto copiado do Excel -> matriz de células (as linhas vazias do fim saem)
export function separarColado(texto) {
  const linhas = String(texto ?? "").replace(/\r/g, "").split("\n");
  while (linhas.length && !linhas[linhas.length - 1].trim()) linhas.pop();
  return linhas.map(celulas);
}

export function lerColado(texto) {
  return lerMatriz(separarColado(texto).filter((l) => l.some((c) => c)));
}

// o texto da aba "Instruções" do modelo
export function instrucoesDoModelo() {
  return [
    "Como preencher o cadastro dos animais (Minha Fazenda)",
    "Uma linha por animal, na aba Animais. Não mude os títulos da linha 1. Colunas com * são obrigatórias (em laranja).",
    "Brinco OU nome: pelo menos um. Datas: dd/mm/aaaa. Colunas com setinha: escolha da lista.",
    `Até ${MAXIMO} animais por envio. Se o rebanho for maior, divida em mais de uma planilha.`,
    "A mãe pode estar nesta planilha ou já cadastrada: escreva o brinco ou o nome dela.",
    "Vaca que já pariu: Nº de partos + Data do último parto + Situação hoje. Prenhe: data da cobertura (ou dias de prenhez) + tipo.",
    "Depois de preencher: no app, 📋 Cadastrar vários animais → 📁 Enviar planilha. O app confere linha por linha antes de gravar.",
    "",
    "O que vai em cada coluna:",
    ...COLUNAS.map((c) => `${c.titulo}${c.obrig ? " (obrigatória)" : ""}: ${c.explica || "-"}`),
  ];
}

// ---------- datas e números ----------
const iso = (a, m, d) => {
  const dt = new Date(Date.UTC(a, m - 1, d));
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
    ? dt.toISOString().slice(0, 10) : null;
};
// "10/01/2022", "10/1/22", "10012022", "100122", "2022-01-10", nº de série do Excel -> "2022-01-10" (ou null)
export function lerData(texto, hoje = new Date().toISOString().slice(0, 10)) {
  const t = String(texto ?? "").trim();
  if (!t) return null;
  const ano2 = (aa) => { const n = Number(aa); return n <= Number(hoje.slice(2, 4)) ? 2000 + n : 1900 + n; };
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) return iso(m[3].length === 2 ? ano2(m[3]) : +m[3], +m[2], +m[1]);
  if (/^\d{8}$/.test(t)) return iso(+t.slice(4), +t.slice(2, 4), +t.slice(0, 2));
  if (/^\d{6}$/.test(t)) return iso(ano2(t.slice(4)), +t.slice(2, 4), +t.slice(0, 2));
  if (/^\d{5}$/.test(t) && Number(t) >= 25569) { // nº de série do Excel (de 1970 em diante)
    return new Date((Number(t) - 25569) * 86400000).toISOString().slice(0, 10);
  }
  if (/^\d{5}$/.test(t)) return lerData(`0${t}`, hoje); // 010122 que o Excel virou 10122
  return null;
}

function meses(de, ate) {
  const [a1, m1, d1] = de.split("-").map(Number);
  const [a2, m2, d2] = ate.split("-").map(Number);
  return (a2 - a1) * 12 + m2 - m1 - (d2 < d1 ? 1 : 0);
}
// idade da mãe quando a cria nasceu: a mesma regra do banco (script 45)
export function idadeDaMae(nascMae, maeAprox, nascCria, criaAprox) {
  if (nascMae >= nascCria) return ["erro", "a mãe nasceu no mesmo dia ou depois da cria: confira as datas"];
  const m = meses(nascMae, nascCria);
  const minimo = 15 - (maeAprox || criaAprox ? 6 : 0);
  if (m < minimo) return ["erro", `a mãe teria ${m} meses no parto (mínimo ${minimo}): confira as datas`];
  if (m < 15) return ["aviso", `a mãe teria ${m} meses no parto: só passa porque a data é aproximada`];
  if (m < 20) return ["aviso", `a mãe teria ${m} meses no parto: muito precoce, confira`];
  return [null, ""];
}

// valor da lista: "Fêmea" / "femea" / "F" -> "femea"; vazio -> ""; fora da lista -> undefined
function daLista(col, texto) {
  if (!String(texto ?? "").trim()) return "";
  const s = simples(texto);
  for (const [cod, nome] of Object.entries(col.lista)) {
    if (s === simples(cod) || s === simples(nome)) return cod;
  }
  return APELIDOS[col.id]?.[s];
}

const rotuloDe = (v) => [...new Set([v.brinco, v.nome].filter(Boolean))].join(" - ") || "?";

// acha um animal pelo brinco ou pelo nome (igual, sem diferença de maiúscula)
const acha = (lista, texto) => lista.filter((a) => igual(a.brinco, texto) || igual(a.nome, texto));

// touro pelo nome ou código (sem acento/espaço)
function achaTouro(touros, texto) {
  const s = simples(texto).replace(/_/g, "");
  return touros.find((t) => simples(t.nome).replace(/_/g, "") === s
    || (t.codigo && simples(t.codigo).replace(/_/g, "") === s));
}

// ---------- a conferência ----------
// linhas = [{linha, valores}]; ctx = {hoje, animais (rebanho ativo: id, brinco, nome, sexo,
// data_nascimento, nascimento_aproximado), touros [{id, nome, codigo}], financeiro}
// -> {itens: [{linha, rotulo, erros, avisos, dados, resumo}], erros (total), pacote}
export function conferirLote(linhas, { hoje, animais = [], touros = [], financeiro = false }) {
  const itens = [];
  const geral = [];
  if (linhas.length > MAXIMO) geral.push(`São ${linhas.length} animais: o máximo é ${MAXIMO} por envio. Divida em partes.`);

  // 1ª volta: listas, datas e números de cada linha
  for (const { linha, valores } of linhas) {
    const it = { linha, rotulo: rotuloDe(valores), erros: [], avisos: [], v: {} };
    for (const col of COLUNAS) {
      const texto = valores[col.id];
      if (col.lista) {
        const cod = daLista(col, texto);
        if (cod === undefined) it.erros.push(`${col.titulo}: "${texto}" não está na lista (${Object.values(col.lista).join(", ")}).`);
        else it.v[col.id] = cod;
      } else if (col.tipo === "data") {
        const d = lerData(texto, hoje);
        if (texto && !d) it.erros.push(`${col.titulo}: "${texto}" não é uma data (use dd/mm/aaaa).`);
        it.v[col.id] = d || "";
      } else if (col.tipo === "inteiro") {
        if (texto && !/^\d+$/.test(texto)) it.erros.push(`${col.titulo}: "${texto}" não é um número inteiro.`);
        it.v[col.id] = texto || "";
      } else it.v[col.id] = texto || "";
    }
    const falta = obrigatorios(valores);
    if (falta) it.erros.unshift(falta);
    itens.push(it);
  }

  // 2ª volta: repetidos, mãe, pai, e o montarAnimal
  for (const it of itens) {
    const v = it.v;
    for (const campo of ["brinco", "nome"]) {
      if (!v[campo]) continue;
      const antes = itens.find((o) => o !== it && o.linha < it.linha && igual(o.v[campo], v[campo]));
      if (antes) it.erros.push(`${campo === "brinco" ? "Brinco" : "Nome"} ${v[campo]} repetido (linha ${antes.linha}).`);
      if (animais.some((a) => igual(a[campo], v[campo]))) {
        it.erros.push(`Já existe animal ativo com o ${campo} ${v[campo]} nesta fazenda.`);
      }
    }
    const macho = v.sexo === "macho";
    if (macho && (v.partos || v.ultimoParto || v.cobertura || v.diasPrenhe || v.liberacao)) {
      it.erros.push("Partos, prenhez e liberação para cobertura são só para fêmeas.");
    }
    if (!v.partos && (v.ultimoParto || v.situacaoHoje || v.secaEm)) {
      it.erros.push("Preencha o Nº de partos (vaca que já pariu) ou deixe o último parto e a situação em branco.");
    }
    if (v.elite === "sim" && !financeiro) it.erros.push("Animal elite: só quem vê o financeiro pode marcar.");
    if (v.valor && v.origem !== "comprado") it.avisos.push("Valor de compra só vale para Comprado: fica de fora.");

    // pai e touro da prenhez
    const pai = v.pai ? achaTouro(touros, v.pai) : null;
    const touroCob = v.touroCobertura ? achaTouro(touros, v.touroCobertura) : null;
    const prenhe = !!(v.cobertura || v.diasPrenhe);

    const c = {
      brinco: v.brinco, nome: v.nome, sexo: v.sexo, nascimento: v.nascimento, nascAprox: v.nascAprox === "sim",
      raca: v.raca, fracao: v.fracao, origem: v.origem || "nascido", entrada: v.entrada,
      valor: v.origem === "comprado" ? v.valor : "", despesa: false,
      pai: pai ? pai.id : (v.pai ? "texto" : ""), paiTexto: v.pai,
      pariu: !!v.partos, partos: v.partos, ultimoParto: v.ultimoParto, partoAprox: v.partoAprox === "sim",
      situacaoHoje: v.situacaoHoje, secaEm: v.secaEm, desmama: v.desmama, liberacao: v.partos ? "" : v.liberacao,
      prenhe, cobertura: v.cobertura, diasPrenhe: v.cobertura ? "" : v.diasPrenhe, tipoCobertura: v.tipoCobertura,
      touroCobertura: touroCob ? touroCob.id : (v.touroCobertura ? "texto" : ""), touroCoberturaTexto: v.touroCobertura,
      elite: v.elite === "sim" && financeiro, valorElite: v.valorElite, motivoElite: v.motivoElite, obs: v.obs,
    };
    if (!it.erros.length) {
      const r = montarAnimal(c, { hoje, touros });
      if (r.problema) it.erros.push(r.problema);
      else {
        it.dados = { linha: it.linha, ...r.dados };
        if (v.pelagem) it.dados.pelagem = v.pelagem;
        it.resumo = r.resumo;
      }
    }
    if (v.pai && !pai) it.avisos.push(`Pai ${v.pai}: touro não cadastrado, fica só o nome.`);
    if (v.liberacao && v.partos) it.avisos.push("Vaca que já pariu: a data de liberação fica de fora.");
    if (v.situacaoHoje === "lactacao" && v.ultimoParto && meses(v.ultimoParto, hoje) >= 17) {
      it.avisos.push("Em lactação há mais de 500 dias: confira o último parto.");
    }
  }

  // 3ª volta: mãe (na planilha ou no rebanho) e a idade dela no parto
  for (const it of itens) {
    const v = it.v;
    if (!v.mae) continue;
    // na planilha vale a 1ª linha com esse brinco/nome (as repetidas depois dela já têm o erro delas)
    const naPlanilha = itens.filter((o) => o !== it && (igual(o.v.brinco, v.mae) || igual(o.v.nome, v.mae))).slice(0, 1);
    const noRebanho = acha(animais, v.mae);
    let mae = null;
    if (noRebanho.length > 1 || (naPlanilha.length && noRebanho.length)) {
      it.erros.push(`Mãe ${v.mae}: mais de um animal com esse brinco ou nome. Use o brinco.`);
      continue;
    }
    if (naPlanilha.length) {
      const o = naPlanilha[0];
      if (o.v.sexo !== "femea") { it.erros.push(`Mãe ${v.mae} (linha ${o.linha}) não é fêmea.`); continue; }
      mae = { nasc: o.v.nascimento, aprox: o.v.nascAprox === "sim" };
      if (it.dados) { it.dados.mae_linha = o.linha; delete it.dados.mae_texto; }
    } else if (noRebanho.length) {
      const a = noRebanho[0];
      if (a.sexo !== "femea") { it.erros.push(`Mãe ${v.mae} já cadastrada não é fêmea.`); continue; }
      mae = { nasc: a.data_nascimento, aprox: !!a.nascimento_aproximado };
      if (it.dados) it.dados.mae_id = a.animal_id ?? a.id;
    } else {
      it.avisos.push(`Mãe ${v.mae}: não está na planilha nem no rebanho, fica só o nome.`);
      if (it.dados) it.dados.mae_texto = v.mae;
    }
    if (mae && mae.nasc && v.nascimento) {
      const [tipo, texto] = idadeDaMae(mae.nasc, mae.aprox, v.nascimento, v.nascAprox === "sim");
      if (tipo === "erro") it.erros.push(`Mãe ${v.mae}: ${texto}.`);
      else if (tipo === "aviso") it.avisos.push(`Mãe ${v.mae}: ${texto}.`);
    }
  }

  const saida = itens.map(({ v, ...resto }) => (resto.erros.length ? { ...resto, dados: undefined } : resto));
  const erros = geral.length + saida.filter((i) => i.erros.length).length;
  return {
    itens: saida, geral, erros,
    pacote: erros ? null : { animais: saida.map((i) => i.dados) },
  };
}

// o que não pode faltar (olha o que a pessoa escreveu: valor fora da lista já tem o seu erro)
function obrigatorios(valores) {
  if (!valores.brinco && !valores.nome) return "Informe o brinco ou o nome.";
  if (!valores.sexo) return "Informe o sexo (Fêmea ou Macho).";
  if (!valores.nascimento) return "Informe a data de nascimento (se não souber o dia, marque aproximada).";
  return "";
}
