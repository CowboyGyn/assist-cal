// 🌾 Fechamento da safra (script 123): o custo da safra (despesas aprovadas − receitas, centro do tipo
// safra) vira o custo dos produtos dela (silagem, grão...), divididos em %. Com o 📦 Estoque ligado o
// produto entra no estoque; sem estoque entra no DRE em partes iguais nos meses de uso.
// Só o financeiro vê; fechar/anular = dono, gerente, técnico financeiro, admin (safra.pode).
// Ver funciona sem internet (cópia do aparelho); fechar e anular vão direto ao banco, sem fila.
import { $, escapar, avisoPerto, limparAvisos } from "./comum.js";
import { chamar } from "../fazenda/api.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import {
  toneladasDoSilo, dividirCusto, modoDoProduto, custoPorKg, parcelasDosMeses, fechamentoAtivo,
} from "../fazenda/safra.js";

let h = null;
let copia = null;      // valor do safra_app
let estoque = null;    // valor do estoque_app (config e produtos)
let plano = [];        // contas analíticas
let centros = [];      // centros ativos da fazenda
let centrosTodos = [];
let alimentos = [];
let safraAberta = null; // a safra do formulário

const MAX_PRODUTOS = 5;
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (v, casas = 3) => Number(v || 0).toLocaleString("pt-BR", { maximumFractionDigits: casas });
const porKg = (v) => (v == null ? "" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 }));
const dataBr = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const mesBr = (iso) => (iso ? `${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
const hoje = () => new Date().toLocaleDateString("sv-SE");
const lerNum = (t) => {
  const s = String(t ?? "").trim();
  if (!s) return null;
  const v = Number(s.replace(/\./g, "").replace(",", "."));
  return Number.isNaN(v) ? NaN : v;
};
const nomeCentro = (id) => (centrosTodos.find((c) => c.id === Number(id))?.nome) || `centro ${id}`;
const conta = (id) => plano.find((c) => c.id === Number(id));
const contasDespesa = () => plano.filter((c) => c.tipo === "despesa");
const produtosEstoque = () => (estoque?.produtos || []).filter((p) => p.ativo && ["kg", "t"].includes(p.unidade));
const custoDa = (s) => Number(s.despesas || 0) - Number(s.receitas || 0);

function ok(texto) {
  $("okSafra").textContent = texto;
  $("okSafra").hidden = !texto;
}

async function noBanco(botao, funcao, parametros, area) {
  if (!navigator.onLine) {
    avisoPerto(botao, "📴 Precisa de internet para fechar ou anular a safra.", { area });
    return null;
  }
  try {
    return await chamar(funcao, parametros);
  } catch (erro) {
    avisoPerto(botao, erro.message, { area });
    return null;
  }
}

// =============================== desenhar ===============================
export function desenharSafra(safra, estoqueCopia, planoCopia, dietas) {
  if (!h) return;
  const cartao = $("fazendaSafra");
  copia = safra?.valor || null;
  estoque = estoqueCopia?.valor?.financeiro ? estoqueCopia.valor : null;
  plano = planoCopia?.valor.plano || [];
  centros = (planoCopia?.valor.centros || []).filter((c) => c.tipo !== "rateio"); // rateio não recebe parte (script 128)
  centrosTodos = planoCopia?.valor.centrosTodos || centros;
  alimentos = dietas?.valor?.alimentos || [];
  cartao.hidden = !copia?.financeiro || h.fazenda() == null;
  if (cartao.hidden) return;
  const safras = copia.safras || [];
  $("safraSituacao").innerHTML = safras.length
    ? `Números de ${h.quando(safra.em)}. Precisa de internet para fechar ou anular.`
    : "Nenhuma safra nesta fazenda. Para começar, crie um centro de custo do tipo <b>safra</b> no 🏷️ Centros de custo (ex.: Safra Milho Silagem 25/26) e lance as despesas dela com esse centro.";
  $("safraLista").innerHTML = safras.map(htmlSafra).join("");
}

function htmlSafra(s) {
  const f = fechamentoAtivo(s);
  const anulados = (s.fechamentos || []).filter((x) => x.situacao === "anulado");
  const itens = s.itens || [];
  const titulo = f ? `✅ fechada em ${dataBr(f.data)}` : s.ativo ? "aberta" : "inativa";
  const pend = Number(s.pendentes) > 0
    ? `<p class="aviso">⏳ ${s.pendentes} despesa(s) desta safra ainda pendente(s) (R$ ${brl(s.pendentes_valor)}): ${f ? "quando forem aprovadas, somam no custo" : "aprove antes de fechar para entrarem no custo"}.</p>` : "";
  const lista = itens.length ? `<details class="manejo"><summary>Lançamentos da safra (${itens.length})</summary>
      ${itens.map((i) => `<div class="animal-linha"><span>${dataBr(i.data)} · ${i.origem === "despesa" ? "despesa" : "receita"} nº ${i.documento_id}${[i.quem, i.descricao].filter(Boolean).map((t) => ` · ${escapar(t)}`).join("")}</span>
        <span>${i.valor < 0 ? "− " : ""}R$ ${brl(Math.abs(i.valor))}</span></div>`).join("")}
    </details>` : "";
  let corpo = "";
  if (f) {
    const linhas = (f.produtos || []).map((p) => `<tr>
        <td>${escapar(p.nome)}</td><td>${num(p.pct, 2)}%</td><td>${num(p.quantidade_t)} t</td>
        <td>R$ ${brl(p.valor)}</td><td>R$ ${porKg(p.custo_kg)}</td>
        <td>${p.modo === "estoque" ? "📦 no estoque (sai pelo consumo)" : `📅 ${p.meses} mês(es) de uso`}<br><small>${(p.rateio || []).map((r) => `${escapar(nomeCentro(r.centro_id))} ${num(r.pct, 2)}%`).join(", ")}</small></td>
      </tr>`).join("");
    corpo = `<p class="login-texto">Fechada em ${dataBr(f.data)} por ${escapar(f.quem || "")}: despesas R$ ${brl(f.despesas)} − receitas R$ ${brl(f.receitas)} = <b>custo R$ ${brl(f.custo)}</b>.</p>
      <div class="tabela-rolagem"><table class="tabela-dre"><thead><tr><th>Produto</th><th>Parte</th><th>Produzido</th><th>Custo</th><th>R$/kg</th><th>Como entra no custo</th></tr></thead><tbody>${linhas}</tbody></table></div>
      ${Number(f.depois) ? `<p class="login-texto">➕ Depois do fechamento: R$ ${brl(f.depois)} de notas/receitas da safra aprovadas depois (já somados ao custo).</p>` : ""}
      ${(f.alertas || []).map((a) => `<p class="login-texto">${/^Preço de/.test(a) ? "🥗" : /^⚠️/.test(a) ? "" : "⚠️"} ${escapar(a)}</p>`).join("")}
      ${f.observacao ? `<p class="login-texto">📝 ${escapar(f.observacao)}</p>` : ""}
      ${copia.pode ? `<div class="san-botoes"><button type="button" class="link" data-safra-anular="${f.id}">Anular o fechamento</button></div>` : ""}`;
  } else {
    corpo = `<p class="login-texto">Despesas aprovadas R$ ${brl(s.despesas)} − receitas R$ ${brl(s.receitas)} = <b>custo até agora R$ ${brl(custoDa(s))}</b>. Fica fora do DRE até fechar.</p>
      ${copia.pode && s.ativo ? `<div class="san-botoes"><button type="button" class="primario" data-safra-fechar="${s.centro_id}">🌾 Fechar esta safra</button></div>` : ""}`;
  }
  const velhos = anulados.length ? `<details class="manejo"><summary>Fechamentos anulados (${anulados.length})</summary>
      ${anulados.map((x) => `<p class="login-texto">Fechada em ${dataBr(x.data)} (custo R$ ${brl(x.custo)}), anulada em ${dataBr(x.anulado_em)}: ${escapar(x.motivo_anulacao || "")}</p>`).join("")}
    </details>` : "";
  return `<details class="manejo safra-item"${f ? "" : " open"}><summary>🌾 ${escapar(s.nome)} · ${titulo}</summary>${corpo}${pend}${lista}${velhos}</details>`;
}

// =============================== formulário ===============================
function linhaRateio(centroId, pct) {
  const opcoes = centros.map((c) => `<option value="${c.id}"${c.id === centroId ? " selected" : ""}>${escapar(c.nome)}</option>`).join("");
  return `<div class="revisar-linha safra-rateio">
      <label class="campo"><span>Centro de custo</span><select data-r="centro">${opcoes}</select></label>
      <label class="campo"><span>%</span><input data-r="pct" type="text" inputmode="decimal" value="${pct ?? ""}" autocomplete="off"></label>
      <button type="button" class="link" data-rateio-tirar>Tirar</button>
    </div>`;
}

function blocoProduto(pct) {
  const forragens = plano.find((c) => c.codigo === "2.01.01.04");
  const leite = centros.find((c) => /pecu[aá]ria de leite/i.test(c.nome)) || centros[0];
  const prods = produtosEstoque();
  const opProd = estoque?.config?.ativo && prods.length
    ? `<label class="campo"><span>Produto do 📦 Estoque (ou novo)</span><select data-f="produto_id"><option value="">➕ Produto novo</option>${prods.map((p) => `<option value="${p.id}">${escapar(p.nome)} (${escapar(p.unidade)})</option>`).join("")}</select></label>` : "";
  return `<div class="safra-produto">
      <strong data-titulo>Produto</strong>
      ${opProd}
      <label class="campo" data-novo><span>Nome do produto</span><input data-f="nome" type="text" maxlength="80" autocomplete="off" placeholder="ex.: Silagem de milho 25/26"></label>
      <label class="campo" data-novo><span>Conta (onde entra o custo)</span><select data-f="conta_id">${contasDespesa().map((c) => `<option value="${c.id}"${c.id === forragens?.id ? " selected" : ""}>${escapar(c.codigo)} ${escapar(c.nome)}</option>`).join("")}</select></label>
      <label class="campo" data-novo><span>Alimento das dietas (opcional: o custo por kg vira o preço dele)</span><select data-f="alimento_id"><option value="">— nenhum —</option>${alimentos.filter((a) => a.ativo !== false).map((a) => `<option value="${a.id}">${escapar(a.nome)}</option>`).join("")}</select></label>
      <label class="campo"><span>Parte do custo (%)</span><input data-f="pct" type="text" inputmode="decimal" autocomplete="off" value="${pct ?? ""}"></label>
      <label class="campo"><span>Quanto produziu (toneladas de matéria natural)</span><input data-f="t" type="text" inputmode="decimal" autocomplete="off"></label>
      <button type="button" class="link" data-silo>🧮 Calcular pelo tamanho do silo</button>
      <div class="safra-silo" data-silo-campos hidden>
        <label class="campo"><span>Comprimento (m)</span><input data-s="comprimento" type="text" inputmode="decimal" autocomplete="off"></label>
        <label class="campo"><span>Largura (m)</span><input data-s="largura" type="text" inputmode="decimal" autocomplete="off"></label>
        <label class="campo"><span>Altura média (m)</span><input data-s="altura" type="text" inputmode="decimal" autocomplete="off"></label>
        <label class="campo"><span>Densidade (kg por m³)</span><input data-s="densidade" type="text" inputmode="decimal" autocomplete="off" value="600"></label>
        <p class="login-texto" data-silo-res></p>
        <button type="button" class="secundario" data-silo-usar>Usar estas toneladas</button>
      </div>
      <label class="campo" data-meses><span>Por quantos meses vai usar (1 a 36)</span><input data-f="meses" type="text" inputmode="numeric" autocomplete="off"></label>
      <strong>Centro de custo do consumo</strong>
      <div data-rateio>${linhaRateio(leite?.id, 100)}</div>
      <button type="button" class="link" data-mais-centro>➕ Outro centro</button>
      <p class="login-texto" data-modo></p>
      <button type="button" class="link" data-tirar-produto>Tirar este produto</button>
    </div>`;
}

const blocos = () => [...$("safraProdutos").querySelectorAll(".safra-produto")];

// lê um bloco: { dados, conta, produto } sem conferir
function lerBloco(b) {
  const v = (f) => b.querySelector(`[data-f="${f}"]`)?.value ?? "";
  const prodId = Number(v("produto_id")) || null;
  const produto = prodId ? produtosEstoque().find((p) => p.id === prodId) : null;
  const c = produto ? conta(produto.conta_id) : conta(v("conta_id"));
  const rateio = [...b.querySelectorAll(".safra-rateio")].map((l) => ({
    centro_id: Number(l.querySelector("[data-r=centro]").value), pct: lerNum(l.querySelector("[data-r=pct]").value),
  }));
  return { prodId, produto, conta: c, nome: v("nome").trim().replace(/\s+/g, " "), alimento: Number(v("alimento_id")) || null,
    pct: lerNum(v("pct")), t: lerNum(v("t")), meses: lerNum(v("meses")), rateio };
}

// atualiza títulos, campos que aparecem e a prévia
function atualizar() {
  const f = $("formSafra");
  const data = f.elements.data.value;
  const lista = blocos();
  const lidos = lista.map(lerBloco);
  const pcts = lidos.map((x) => (Number.isFinite(x.pct) && x.pct > 0 ? x.pct : 0));
  const custo = custoDa(safraAberta || {});
  const valores = dividirCusto(custo, pcts);
  lista.forEach((b, i) => {
    const x = lidos[i];
    b.querySelector("[data-titulo]").textContent = `Produto ${i + 1}`;
    b.querySelectorAll("[data-novo]").forEach((el) => { el.hidden = Boolean(x.prodId); });
    const modo = modoDoProduto(estoque?.config, data, x.conta?.codigo);
    b.querySelector("[data-meses]").hidden = modo !== "meses";
    b.querySelector("[data-tirar-produto]").hidden = lista.length === 1;
    const kg = custoPorKg(valores[i], x.t);
    let texto = `Custo deste produto: R$ ${brl(valores[i])}${kg != null ? ` = R$ ${porKg(kg)} por kg` : ""}. `;
    if (modo === "estoque") {
      texto += "📦 Entra no estoque e chega ao DRE pelo consumo (contagem ou dietas).";
    } else {
      const partes = parcelasDosMeses(valores[i], x.meses, data);
      texto += partes.length
        ? `📅 Sem estoque: R$ ${brl(partes[0].valor)} por mês no DRE, de ${mesBr(partes[0].mes)} a ${mesBr(partes[partes.length - 1].mes)}.`
        : "📅 Sem estoque: entra no DRE em partes iguais nos meses de uso (diga quantos meses).";
    }
    if (x.alimento || x.produto?.alimento_id) texto += " O custo por kg vira o preço do alimento nas dietas.";
    else if (x.prodId && modo === "estoque") texto += " ℹ️ Este produto não está ligado a um alimento das dietas: o preço das dietas não muda e as dietas não sugerem o consumo dele. Para ligar, use Corrigir no produto, no 📦 Estoque, antes de fechar.";
    b.querySelector("[data-modo]").textContent = texto;
  });
  const soma = pcts.reduce((t, p) => t + p, 0);
  $("safraPrevia").innerHTML = `<p class="login-texto"><b>Custo da safra: R$ ${brl(custo)}</b> · soma das partes: ${num(soma, 2)}%${Math.abs(soma - 100) < 0.001 ? " ✓" : " (tem de dar 100%)"}</p>`;
  $("btnSafraMaisProduto").hidden = lista.length >= MAX_PRODUTOS;
}

function abrirFechar(centroId) {
  const s = (copia?.safras || []).find((x) => x.centro_id === centroId);
  if (!s) return;
  safraAberta = s;
  const f = $("formSafra");
  limparAvisos(f);
  f.elements.centro_id.value = s.centro_id;
  f.elements.data.value = hoje();
  f.elements.observacao.value = "";
  $("tituloSafra").textContent = `Fechar: ${s.nome}`;
  $("safraCusto").innerHTML = `Despesas aprovadas R$ ${brl(s.despesas)} − receitas R$ ${brl(s.receitas)} = <b>custo R$ ${brl(custoDa(s))}</b>.`
    + (Number(s.pendentes) > 0 ? ` ⏳ ${s.pendentes} despesa(s) pendente(s) (R$ ${brl(s.pendentes_valor)}) ainda não entram: aprove antes, ou elas somam depois.` : "");
  $("safraProdutos").innerHTML = blocoProduto(100);
  atualizar();
  f.hidden = false;
  f.scrollIntoView({ block: "nearest" });
}

// =============================== ligar ===============================
export function ligarSafra(ajudantes) {
  h = ajudantes;
  const f = $("formSafra");
  const depois = async (texto) => {
    f.hidden = true;
    ok(texto);
    await h.depoisDeMudar();
  };

  $("safraLista").addEventListener("click", async (ev) => {
    const fechar = Number(ev.target.dataset?.safraFechar);
    if (fechar) { ok(""); return abrirFechar(fechar); }
    const anular = Number(ev.target.dataset?.safraAnular);
    if (!anular) return;
    const motivo = prompt("Anular o fechamento? A safra volta a ficar aberta e o custo dela sai dos meses em que foi usada (os preços das dietas não mudam). Escreva o motivo:");
    if (motivo == null) return;
    if (motivo.trim().length < 3) return avisoPerto(ev.target, "Escreva o motivo (pelo menos 3 letras).");
    const r = await noBanco(ev.target, "anular_fechamento_safra", { p_fechamento_id: anular, p_motivo: motivo.trim() });
    if (r) await depois(`✅ Fechamento anulado. ${r.aviso || ""}`);
  });

  $("btnSafraCancelar").addEventListener("click", () => { f.hidden = true; limparAvisos(f); });
  $("btnSafraMaisProduto").addEventListener("click", () => {
    $("safraProdutos").insertAdjacentHTML("beforeend", blocoProduto(""));
    atualizar();
  });
  f.addEventListener("input", atualizar);
  f.addEventListener("change", atualizar);

  $("safraProdutos").addEventListener("click", (ev) => {
    const b = ev.target.closest(".safra-produto");
    if (!b) return;
    if (ev.target.hasAttribute("data-tirar-produto")) { b.remove(); return atualizar(); }
    if (ev.target.hasAttribute("data-silo")) {
      const campos = b.querySelector("[data-silo-campos]");
      campos.hidden = !campos.hidden;
      return;
    }
    if (ev.target.hasAttribute("data-silo-usar")) {
      const t = toneladasDoSilo(Object.fromEntries([...b.querySelectorAll("[data-s]")].map((x) => [x.dataset.s, lerNum(x.value)])));
      if (t == null) return avisoPerto(ev.target, "Preencha comprimento, largura, altura e densidade (números maiores que zero).", { area: f });
      b.querySelector('[data-f="t"]').value = num(t, 1);
      b.querySelector("[data-silo-campos]").hidden = true;
      return atualizar();
    }
    if (ev.target.hasAttribute("data-mais-centro")) {
      const usados = new Set([...b.querySelectorAll("[data-r=centro]")].map((x) => Number(x.value)));
      const livre = centros.find((c) => !usados.has(c.id));
      b.querySelector("[data-rateio]").insertAdjacentHTML("beforeend", linhaRateio(livre?.id, ""));
      return atualizar();
    }
    if (ev.target.hasAttribute("data-rateio-tirar")) {
      if (b.querySelectorAll(".safra-rateio").length > 1) ev.target.closest(".safra-rateio").remove();
      return atualizar();
    }
  });
  // a calculadora do silo mostra as toneladas enquanto digita
  $("safraProdutos").addEventListener("input", (ev) => {
    if (!ev.target.dataset?.s) return;
    const b = ev.target.closest(".safra-produto");
    const t = toneladasDoSilo(Object.fromEntries([...b.querySelectorAll("[data-s]")].map((x) => [x.dataset.s, lerNum(x.value)])));
    b.querySelector("[data-silo-res]").textContent = t != null ? `≈ ${num(t, 1)} toneladas de matéria natural.` : "";
  });

  f.addEventListener("submit", umDeCadaVez(async (ev) => {
    ev.preventDefault();
    const botao = f.querySelector("[type=submit]");
    const data = f.elements.data.value;
    if (!data || data > hoje()) return avisoPerto(f.elements.data, "A data do fechamento não pode ser no futuro.", { area: f });
    const produtos = [];
    for (const b of blocos()) {
      const x = lerBloco(b);
      const campo = (nome) => b.querySelector(`[data-f="${nome}"]`);
      if (!x.prodId && x.nome.length < 2) return avisoPerto(campo("nome"), "Escreva o nome do produto (ex.: Silagem de milho 25/26).", { area: f });
      if (!x.conta) return avisoPerto(campo("conta_id"), "Escolha a conta do custo.", { area: f });
      if (!(x.pct > 0)) return avisoPerto(campo("pct"), "Escreva a parte do custo (maior que zero).", { area: f });
      if (!(x.t > 0)) return avisoPerto(campo("t"), "Escreva quantas toneladas produziu (ou use a calculadora do silo).", { area: f });
      const modo = modoDoProduto(estoque?.config, data, x.conta.codigo);
      if (modo === "meses" && !(Number.isInteger(x.meses) && x.meses >= 1 && x.meses <= 36)) {
        return avisoPerto(campo("meses"), "Por quantos meses vai usar? (1 a 36)", { area: f });
      }
      const botaoCentro = b.querySelector("[data-mais-centro]");
      if (x.rateio.some((r) => !(r.pct > 0))) return avisoPerto(botaoCentro, "Preencha a % de cada centro de custo.", { area: f });
      if (new Set(x.rateio.map((r) => r.centro_id)).size !== x.rateio.length) return avisoPerto(botaoCentro, "Um centro de custo está repetido.", { area: f });
      if (Math.abs(x.rateio.reduce((t, r) => t + r.pct, 0) - 100) > 0.001) return avisoPerto(botaoCentro, "A divisão entre os centros tem de dar 100%.", { area: f });
      const p = { pct: x.pct, quantidade_t: x.t, rateio: x.rateio };
      if (x.prodId) p.produto_id = x.prodId;
      else Object.assign(p, { nome: x.nome, conta_id: x.conta.id, alimento_id: x.alimento });
      if (modo === "meses") p.meses = x.meses;
      produtos.push(p);
    }
    const soma = produtos.reduce((t, p) => t + p.pct, 0);
    if (Math.abs(soma - 100) > 0.001) return avisoPerto(botao, `A divisão do custo entre os produtos tem de dar 100% (está em ${num(soma, 2)}%).`, { area: f });
    if (!confirm(`Fechar a safra "${safraAberta.nome}" com custo de R$ ${brl(custoDa(safraAberta))}? Dá para anular depois, com motivo.`)) return;
    const r = await noBanco(botao, "fechar_safra", { p_fazenda_id: h.fazenda(), p_dados: {
      centro_id: Number(f.elements.centro_id.value), data, observacao: f.elements.observacao.value.trim(), produtos } }, f);
    if (r) await depois(`✅ Safra fechada: custo R$ ${brl(r.custo)}.${(r.alertas || []).length ? ` ${r.alertas.join(" ")}` : ""}`);
  }));
}
