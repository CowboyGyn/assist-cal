// Cartão 📋 Cadastrar vários animais (script 116, operação animais_lote): o primeiro cadastro do
// rebanho de uma vez. Dois jeitos que viram a MESMA tabela na tela:
//   - digitar ou COLAR do Excel (colar várias células preenche a tabela a partir da célula escolhida;
//     colar com a linha de títulos acha as colunas pelo nome);
//   - baixar o modelo .xlsx, preencher e enviar (lido no aparelho, sem internet).
// ✅ Conferir mostra o erro/aviso embaixo de cada linha; sem nenhum erro aparece o botão de cadastrar,
// que põe tudo na fila (tudo ou nada no banco). A tabela fica guardada no aparelho até cadastrar.
import { $, escapar, avisoPerto, limparAvisos } from "./comum.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import { lancar } from "../fazenda/sincronizar.js";
import { COLUNAS, MAXIMO, lerMatriz, separarColado, conferirLote, instrucoesDoModelo } from "../fazenda/animaislote.js";
import { lerXlsx, criarModeloXlsx } from "../fazenda/xlsx.js";

const cartao = $("fazendaAnimaisLote");
const corpo = $("animaisLoteCorpo");
const resultado = $("animaisLoteResultado");
const LINHAS_INICIO = 5;
let h = null;
let grade = [];          // [{id: texto}] = uma linha da tabela por animal
let conferido = null;    // resultado da última conferência (some quando a tabela muda)
let contexto = { animais: [], touros: [], financeiro: false };

const chave = () => `minha-fazenda:animais-lote:${h.fazenda()}`;
const vazia = () => ({});
const temAlgo = (l) => Object.values(l).some((x) => String(x ?? "").trim());

function guardarRascunho() {
  try {
    const usadas = grade.filter(temAlgo).length;
    if (usadas) localStorage.setItem(chave(), JSON.stringify(grade));
    else localStorage.removeItem(chave());
  } catch { /* aparelho sem espaço: a tabela continua na tela */ }
}
function lerRascunho() {
  try {
    const g = JSON.parse(localStorage.getItem(chave()) || "null");
    return Array.isArray(g) && g.length ? g : null;
  } catch { return null; }
}

function dica(c) {
  const lista = c.lista ? ` Lista: ${Object.values(c.lista).join(", ")}.` : "";
  return `${c.explica}${lista}`.trim();
}

// ---------- desenhar a tabela ----------
function desenhar() {
  const porLinha = new Map((conferido?.itens ?? []).map((i) => [i.linha, i]));
  const titulos = COLUNAS.map((c) => `<th title="${escapar(dica(c))}">${escapar(c.titulo)}${c.obrig ? " *" : ""}</th>`).join("");
  let html = `<thead><tr><th>Linha</th>${titulos}<th></th></tr></thead><tbody>`;
  grade.forEach((l, i) => {
    const n = i + 2; // como no Excel: a linha 1 é a dos títulos
    const it = porLinha.get(n);
    const classe = it ? (it.erros.length ? "lote-erro" : (it.avisos.length ? "lote-aviso" : "lote-ok")) : "";
    const celulas = COLUNAS.map((c, j) => `<td><input data-l="${i}" data-c="${j}" value="${escapar(l[c.id] ?? "")}"
      ${c.tipo === "data" ? 'placeholder="dd/mm/aaaa"' : ""} ${c.lista ? `placeholder="${escapar(Object.values(c.lista)[0])}..."` : ""}
      aria-label="${escapar(`${c.titulo}, linha ${n}`)}" autocomplete="off"></td>`).join("");
    html += `<tr class="${classe}"><th>${n}${it ? (it.erros.length ? " ❌" : (it.avisos.length ? " ⚠️" : " ✅")) : ""}</th>${celulas}
      <td><button type="button" class="link" data-tirar="${i}" title="Tirar esta linha">✕</button></td></tr>`;
    if (it && (it.erros.length || it.avisos.length)) {
      const textos = [...it.erros.map((e) => `❌ ${e}`), ...it.avisos.map((a) => `⚠️ ${a}`)];
      html += `<tr class="aviso-campo lote-msg"><td></td><td colspan="${COLUNAS.length + 1}">
        <strong>${escapar(it.rotulo)}:</strong> ${textos.map(escapar).join("<br>")}</td></tr>`;
    }
  });
  corpo.innerHTML = `${html}</tbody>`;
  $("animaisLoteQtd").textContent = `${grade.filter(temAlgo).length} animal(is) na tabela`;
}

function mudou() {
  if (conferido) {
    conferido = null;
    resultado.innerHTML = "";
    $("btnAnimaisLoteEnviar").hidden = true;
  }
  guardarRascunho();
}

// ---------- colar do Excel ----------
function colar(e) {
  const alvo = e.target.closest("input[data-l]");
  if (!alvo) return;
  const texto = e.clipboardData?.getData("text/plain") ?? "";
  if (!/[\t\n]/.test(texto.trim())) return; // uma célula só: o navegador cola sozinho
  e.preventDefault();
  const matriz = separarColado(texto);
  const comTitulos = lerMatriz(matriz.slice(0, 1).concat([[]])).semTitulo === false;
  if (comTitulos) {
    // veio com a linha de títulos: troca a tabela inteira, coluna pelo nome
    const r = lerMatriz(matriz);
    carregar(r.linhas.map((x) => x.valores), r.desconhecidas);
    return;
  }
  const l0 = Number(alvo.dataset.l);
  const c0 = Number(alvo.dataset.c);
  matriz.forEach((cel, i) => {
    while (grade.length <= l0 + i) grade.push(vazia());
    cel.forEach((valor, j) => {
      const col = COLUNAS[c0 + j];
      if (col) grade[l0 + i][col.id] = valor;
    });
  });
  mudou();
  conferir(); // já mostra o que precisa corrigir
  corpo.querySelector(`input[data-l="${l0}"][data-c="${c0}"]`)?.focus();
}

// troca a tabela pelo que veio (colado com títulos ou do .xlsx)
function carregar(linhas, desconhecidas = []) {
  grade = linhas.length ? linhas : [vazia()];
  while (grade.length < LINHAS_INICIO) grade.push(vazia());
  mudou();
  conferir();
  if (desconhecidas.length) {
    resultado.insertAdjacentHTML("afterbegin", `<p class="aviso">ℹ️ Colunas que não conheço ficaram de fora:
      ${escapar(desconhecidas.join(", "))}.</p>`);
  }
}

// ---------- conferir ----------
function conferir() {
  const linhas = grade.map((valores, i) => ({ linha: i + 2, valores })).filter((x) => temAlgo(x.valores));
  const botao = $("btnAnimaisLoteConferir");
  limparAvisos(cartao);
  if (!linhas.length) {
    conferido = null;
    resultado.innerHTML = "";
    $("btnAnimaisLoteEnviar").hidden = true;
    avisoPerto(botao, "A tabela está vazia: digite, cole do Excel ou envie a planilha.", { area: cartao });
    desenhar();
    return;
  }
  conferido = conferirLote(linhas, { hoje: h.hoje(), ...contexto });
  const comErro = conferido.itens.filter((i) => i.erros.length).length;
  const comAviso = conferido.itens.filter((i) => !i.erros.length && i.avisos.length).length;
  const geral = conferido.geral.map((g) => `<p class="erro">❌ ${escapar(g)}</p>`).join("");
  resultado.innerHTML = `${geral}<p class="${conferido.erros ? "erro" : "aviso ok"}">
    ${linhas.length} animal(is): ${comErro ? `❌ ${comErro} com erro` : "✅ nenhum erro"}${comAviso ? `, ⚠️ ${comAviso} com aviso` : ""}.
    ${conferido.erros ? "Corrija as linhas marcadas (o erro aparece embaixo de cada uma) e confira de novo." : "Pode cadastrar."}</p>`;
  const enviar = $("btnAnimaisLoteEnviar");
  enviar.hidden = !!conferido.erros;
  enviar.textContent = `📤 Cadastrar ${linhas.length} animal(is)`;
  desenhar();
}

// ---------- baixar o modelo ----------
function baixarModelo() {
  const zip = criarModeloXlsx(COLUNAS, { linhas: MAXIMO, instrucoes: instrucoesDoModelo() });
  const url = URL.createObjectURL(new Blob([zip], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "modelo_cadastro_animais.xlsx";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// ---------- chamado a cada desenho (cópia do aparelho) ----------
export function desenharAnimaisLote(rebanho, cadastros, despesas) {
  if (!h) return;
  const pode = h.fazenda() != null && cadastros?.valor.podeRebanho !== false;
  cartao.hidden = !pode;
  if (!pode) return;
  contexto = {
    animais: rebanho?.valor.animais ?? [],
    touros: cadastros?.valor.touros ?? [],
    financeiro: !!despesas?.valor.financeiro,
  };
  if (cartao.dataset.fazenda !== String(h.fazenda())) {
    // trocou de fazenda (ou 1ª vez): volta a tabela guardada desta fazenda
    cartao.dataset.fazenda = String(h.fazenda());
    grade = lerRascunho() || Array.from({ length: LINHAS_INICIO }, vazia);
    conferido = null;
    resultado.innerHTML = "";
    $("btnAnimaisLoteEnviar").hidden = true;
    desenhar();
  }
}

export function ligarAnimaisLote(ajudantes) {
  h = ajudantes;
  corpo.addEventListener("input", (e) => {
    const el = e.target.closest("input[data-l]");
    if (!el) return;
    grade[Number(el.dataset.l)][COLUNAS[Number(el.dataset.c)].id] = el.value;
    mudou();
  });
  corpo.addEventListener("paste", colar);
  corpo.addEventListener("keydown", (e) => {
    // Enter desce para a mesma coluna da linha de baixo (cria a linha se precisar)
    const el = e.target.closest("input[data-l]");
    if (!el || e.key !== "Enter") return;
    e.preventDefault();
    const l = Number(el.dataset.l) + 1;
    if (l >= grade.length) { grade.push(vazia()); desenhar(); }
    corpo.querySelector(`input[data-l="${l}"][data-c="${el.dataset.c}"]`)?.focus();
  });
  corpo.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tirar]");
    if (!b) return;
    grade.splice(Number(b.dataset.tirar), 1);
    if (!grade.length) grade.push(vazia());
    mudou();
    desenhar();
  });
  $("btnAnimaisLoteMais").addEventListener("click", () => {
    for (let i = 0; i < 5; i++) grade.push(vazia());
    desenhar();
  });
  $("btnAnimaisLoteLimpar").addEventListener("click", () => {
    if (grade.some(temAlgo) && !confirm("Apagar tudo o que está na tabela?")) return;
    grade = Array.from({ length: LINHAS_INICIO }, vazia);
    mudou();
    limparAvisos(cartao);
    desenhar();
  });
  $("btnAnimaisLoteModelo").addEventListener("click", baixarModelo);
  $("btnAnimaisLoteArquivo").addEventListener("click", () => $("animaisLoteArquivo").click());
  $("animaisLoteArquivo").addEventListener("change", async (e) => {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    const botao = $("btnAnimaisLoteArquivo");
    limparAvisos(cartao);
    if (grade.some(temAlgo) && !confirm("A tabela já tem animais. Trocar pelo que está na planilha?")) return;
    try {
      const { matriz } = await lerXlsx(await arquivo.arrayBuffer(), "Animais");
      const r = lerMatriz(matriz);
      if (r.semTitulo) {
        avisoPerto(botao, "Não achei os títulos na linha 1 da aba Animais. Use o modelo (⬇️ Baixar o modelo).", { area: cartao });
        return;
      }
      if (!r.linhas.length) {
        avisoPerto(botao, "A planilha não tem nenhum animal preenchido.", { area: cartao });
        return;
      }
      carregar(r.linhas.map((x) => x.valores), r.desconhecidas);
    } catch (erro) {
      avisoPerto(botao, erro.message || "Não consegui ler a planilha. Salve no Excel como .xlsx e envie de novo.", { area: cartao });
    }
  });
  $("btnAnimaisLoteConferir").addEventListener("click", conferir);
  $("btnAnimaisLoteEnviar").addEventListener("click", umDeCadaVez(async () => {
    conferir(); // confere de novo com a cópia mais nova do rebanho
    if (!conferido?.pacote) return;
    const qtd = conferido.pacote.animais.length;
    if (!confirm(`Cadastrar ${qtd} animal(is) na fazenda?\n\nÉ tudo ou nada: se o banco recusar uma linha, nenhum entra e o 🔄 Sincronização diz qual linha corrigir.`)) return;
    await lancar(h.fazenda(), "animais_lote", conferido.pacote, `📋 Cadastro de ${qtd} animal(is) pela planilha`);
    // a tabela FICA (se o banco recusar uma linha, é só corrigir e mandar de novo);
    // depois do ✅ no 🔄 Sincronização, a pessoa limpa com 🧹
    $("btnAnimaisLoteEnviar").hidden = true;
    resultado.innerHTML = `<p class="aviso ok">${navigator.onLine
      ? "Na fila: enviando... o resultado aparece no 🔄 Sincronização."
      : "📴 Guardado no aparelho: sobe quando a internet voltar."}
      Deu ✅ lá? Toque em 🧹 Limpar a tabela. Deu ❌? Corrija a linha que ele disser aqui e cadastre de novo.</p>`;
    await h.depoisDeLancar();
  }));
}
