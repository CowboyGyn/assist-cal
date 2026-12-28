// 📦 Estoque (scripts 117 a 120): ligar, produtos, contagem inicial, mês a mês, contagem do fim do mês
// (com a sugestão das dietas), notas aprovadas que ainda não têm produto e as entradas.
// Só o financeiro vê; mexer = dono, gerente, técnico financeiro, admin (estoque.pode).
// Ver funciona sem internet (cópia do aparelho); mudar vai direto ao banco, sem fila.
import { $, escapar, avisoPerto, limparAvisos } from "./comum.js";
import { chamar } from "../fazenda/api.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import { lerDinheiro } from "../fazenda/dinheiro.js";
import { graficoColunas } from "./graficos.js";
import {
  contasDoEstoque, mesesDoEstoque, resumoDoMes, sugestaoContagem, consumoPorMes, produtoParecido, quantidadeSugerida, lerConversao,
} from "../fazenda/estoque.js";

let h = null;
let copia = null;     // valor do estoque_app
let plano = [];       // contas analíticas (plano.valor.plano)
let centros = [];     // centros ativos da fazenda
let centrosTodos = [];
let alimentos = [];   // alimentos das dietas da fazenda
let mesEscolhido = null;

const UNIDADES = ["kg", "g", "l", "ml", "dose", "un", "frasco", "saco", "m", "t"];
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (v, casas = 3) => Number(v || 0).toLocaleString("pt-BR", { maximumFractionDigits: casas });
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
const produtos = () => copia?.produtos || [];
const produto = (id) => produtos().find((p) => p.id === Number(id));
const ligado = () => Boolean(copia?.config?.ativo);

function ok(texto) {
  $("okEstoque").textContent = texto;
  $("okEstoque").hidden = !texto;
}

// chama o banco; erro = aviso embaixo do botão (regra: nunca no alto do cartão)
async function noBanco(botao, funcao, parametros, area) {
  if (!navigator.onLine) {
    avisoPerto(botao, "📴 Precisa de internet para mexer no estoque.", { area });
    return null;
  }
  try {
    return await chamar(funcao, parametros);
  } catch (erro) {
    avisoPerto(botao, erro.message, { area });
    return null;
  }
}

function esconderForms() {
  ["formEstoqueLigar", "formEstoqueItem", "formEstoqueContagem", "formEstoqueInicial", "formEstoqueProduto"]
    .forEach((id) => { $(id).hidden = true; limparAvisos($(id)); });
}

// =============================== desenhar ===============================
export function desenharEstoque(estoque, planoCopia, dietas) {
  if (!h) return;
  const cartao = $("fazendaEstoque");
  copia = estoque?.valor || null;
  plano = planoCopia?.valor.plano || [];
  centros = (planoCopia?.valor.centros || []).filter((c) => c.tipo !== "rateio"); // rateio não recebe parte (script 128)
  centrosTodos = planoCopia?.valor.centrosTodos || centros;
  alimentos = dietas?.valor?.alimentos || [];
  cartao.hidden = !copia?.financeiro || h.fazenda() == null;
  if (cartao.hidden) return;
  const pode = Boolean(copia.pode);
  const lig = ligado();
  $("btnEstoqueLigar").hidden = !pode || lig;
  for (const id of ["btnEstoqueContar", "btnEstoqueNovoProduto", "btnEstoqueInicial", "btnEstoqueGrupos"]) $(id).hidden = !pode || !lig;
  $("btnEstoqueContar").hidden ||= produtos().filter((p) => p.ativo).length === 0;
  $("btnEstoqueInicial").hidden ||= produtos().filter((p) => p.ativo).length === 0;

  if (!lig) {
    $("estoqueSituacao").textContent = pode
      ? "O controle de estoque não está ligado nesta fazenda: o custo é pela nota. Ligue se quiser acompanhar o estoque."
      : "O controle de estoque não está ligado nesta fazenda: o custo é pela nota.";
    for (const id of ["estoquePendentes", "estoqueMes", "estoqueProdutos", "estoqueEntradas"]) $(id).innerHTML = "";
    $("estoqueGraficoArea").hidden = true;
    return;
  }
  const nomesGrupos = (copia.config.grupos || []).map((g) => {
    const x = (copia.grupos || []).find((y) => y.codigo === g);
    return x ? `${g} ${escapar(x.nome)}` : g;
  }).join(", ");
  $("estoqueSituacao").innerHTML = `Começou em <b>${mesBr(copia.config.inicio)}</b> · grupos com estoque: ${nomesGrupos}. `
    + `Números de ${h.quando(estoque.em)}. Precisa de internet para mudar.`;
  desenharPendentes(pode);
  desenharMes();
  desenharGrafico();
  desenharProdutos(pode);
  desenharEntradas(pode);
}

function desenharPendentes(pode) {
  const lista = copia.pendentes || [];
  $("estoquePendentes").innerHTML = !lista.length ? "" : `
    <details class="manejo" open><summary>⚠️ Notas aprovadas sem produto do estoque (${lista.length})</summary>
      <p class="login-texto">Estes itens são de conta com estoque e ainda contam pelo valor da nota. Diga o produto e a quantidade para virarem entrada.</p>
      ${lista.map((i) => `<div class="animal">
        <div class="animal-linha"><strong>${escapar(i.descricao)}</strong><span>R$ ${brl(i.valor)}</span></div>
        <span class="animal-cat">${dataBr(i.data)} · ${escapar(i.fornecedor || "sem fornecedor")} · despesa nº ${i.despesa_id}${i.quantidade ? ` · ${num(i.quantidade)} ${escapar(i.unidade || "")}` : ""}</span>
        ${pode ? `<div class="san-botoes"><button type="button" class="link" data-estoque-item="${i.item_id}">Dizer o produto</button></div>` : ""}
      </div>`).join("")}
    </details>`;
}

function desenharMes() {
  const meses = copia.meses || [];
  const lista = mesesDoEstoque(meses);
  if (!lista.length) {
    $("estoqueMes").innerHTML = produtos().length
      ? `<p class="login-texto">Ainda sem movimento. Faça a contagem inicial.</p>`
      : `<p class="login-texto">Cadastre os produtos do estoque (➕ Novo produto) e depois faça a contagem inicial.</p>`;
    return;
  }
  if (!lista.includes(mesEscolhido)) mesEscolhido = lista[0];
  const r = resumoDoMes(meses, mesEscolhido);
  const linhas = r.linhas.map((l) => {
    const p = produto(l.produto_id);
    const un = escapar(p?.unidade || "");
    const jeito = l.contado ? "✋ contado" : "≈ estimado";
    const alertas = (l.alertas || []).map((a) => `<span class="estoque-alerta">⚠️ ${escapar(a)}</span>`).join("");
    return `<tr>
      <td>${escapar(p?.nome || `produto ${l.produto_id}`)}${alertas}</td>
      <td>${num(l.qtd_ini)} ${un}<br><small>R$ ${brl(l.val_ini)}</small></td>
      <td>${num(l.qtd_ent)} ${un}<br><small>R$ ${brl(l.val_ent)}</small></td>
      <td>${num(l.qtd_sai)} ${un}<br><small>R$ ${brl(l.val_sai)}</small><br><small>${jeito}</small></td>
      <td>${num(l.qtd_fim)} ${un}<br><small>R$ ${brl(l.val_fim)}</small></td>
      <td>${Number(l.custo_medio) > 0 ? `R$ ${num(l.custo_medio, 4)}/${un}` : "—"}</td>
    </tr>`;
  }).join("");
  const porCentro = Object.entries(r.centros).filter(([, v]) => v).map(([c, v]) => `${escapar(nomeCentro(c))} R$ ${brl(v)}`).join(" · ");
  $("estoqueMes").innerHTML = `
    <label class="campo"><span>Mês</span><select id="estoqueMesEscolha">${lista.map((m) => `<option value="${m}"${m === mesEscolhido ? " selected" : ""}>${mesBr(m)}</option>`).join("")}</select></label>
    <div class="tabela-rolagem"><table class="tabela-dre"><thead><tr><th>Produto</th><th>Tinha</th><th>Entrou</th><th>Saiu (custo)</th><th>Sobrou</th><th>Custo médio</th></tr></thead>
      <tbody>${linhas}</tbody>
      <tfoot><tr><th>Total</th><th>R$ ${brl(r.total.val_ini)}</th><th>R$ ${brl(r.total.val_ent)}</th><th>R$ ${brl(r.total.val_sai)}</th><th>R$ ${brl(r.total.val_fim)}</th><th></th></tr></tfoot>
    </table></div>
    ${porCentro ? `<p class="login-texto">Custo do mês (o que saiu) por centro: ${porCentro}.</p>` : ""}
    ${r.estimado ? `<p class="login-texto">≈ estimado = sem contagem neste mês (pelas dietas; produto fora das dietas fica zero). Conte o estoque para fechar o mês.</p>` : ""}`;
}

function desenharGrafico() {
  const serie = consumoPorMes(copia.meses).slice(-12);
  $("estoqueGraficoArea").hidden = serie.length < 2;
  if (serie.length < 2) return;
  graficoColunas($("graficoEstoque"), {
    pontos: serie.map((s) => ({ rotulo: `${s.mes.slice(0, 7)}-01`, y: s.valor,
      dica: [`R$ ${brl(s.valor)}`, s.estimado ? "algum produto estimado" : "tudo contado"] })),
    fmtY: (v) => `R$ ${num(v, 0)}`,
    rotulo: "Consumo do estoque (R$)",
    datas: true,
  });
}

function desenharProdutos(pode) {
  const lista = produtos();
  const nomeAlimento = (id) => alimentos.find((a) => a.id === id)?.nome;
  const linha = (p) => {
    const conv = Object.entries(p.conversoes || {}).map(([k, v]) => `1 ${escapar(k)} = ${num(v)} ${escapar(p.unidade)}`).join(", ");
    const rateio = (p.rateio || []).map((r) => `${escapar(nomeCentro(r.centro_id))} ${num(r.pct)}%`).join(", ");
    return `<div class="animal">
      <div class="animal-linha"><strong>${escapar(p.nome)}</strong><span>${escapar(p.unidade)}</span></div>
      <span class="animal-cat">${escapar(p.conta)}${p.alimento_id ? ` · dieta: ${escapar(nomeAlimento(p.alimento_id) || `alimento ${p.alimento_id}`)}` : " · fora das dietas"}</span>
      <span class="animal-cat">Centros: ${rateio || "—"}${conv ? ` · ${conv}` : ""}</span>
      ${!p.ativo ? `<span class="animal-cat">Inativo: ${escapar(p.motivo_inativacao || "")}</span>` : pode
        ? `<div class="san-botoes"><button type="button" class="link" data-estoque-produto="${p.id}">Corrigir</button>
           <button type="button" class="link" data-estoque-inativar="${p.id}">Inativar</button></div>` : ""}
    </div>`;
  };
  const ativos = lista.filter((p) => p.ativo);
  const inativos = lista.filter((p) => !p.ativo);
  $("estoqueProdutos").innerHTML = (ativos.length ? `<details class="manejo"><summary>Produtos do estoque (${ativos.length})</summary>${ativos.map(linha).join("")}</details>` : "")
    + (inativos.length ? `<details class="manejo"><summary>Produtos inativos (${inativos.length})</summary>${inativos.map(linha).join("")}</details>` : "");
}

function desenharEntradas(pode) {
  const lista = (copia.entradas || []).slice(0, 60);
  $("estoqueEntradas").innerHTML = !lista.length ? "" : `
    <details class="manejo"><summary>Entradas recentes (${lista.length})</summary>
      ${lista.map((e) => {
        const p = produto(e.produto_id);
        return `<div class="animal">
          <div class="animal-linha"><strong>${escapar(p?.nome || "")}</strong><span>R$ ${brl(e.valor)}</span></div>
          <span class="animal-cat">${dataBr(e.data)} · ${num(e.quantidade)} ${escapar(p?.unidade || "")}${e.despesa_id ? ` · despesa nº ${e.despesa_id}` : ""}${e.observacao ? ` · ${escapar(e.observacao)}` : ""}</span>
          ${pode ? `<div class="san-botoes"><button type="button" class="link" data-estoque-anular="${e.id}">Anular</button></div>` : ""}
        </div>`;
      }).join("")}
    </details>`;
}

// =============================== formulários ===============================
const opcoesUnidade = (atual) => {
  const lista = UNIDADES.includes(atual) || !atual ? UNIDADES : [...UNIDADES, atual];
  return lista.map((u) => `<option value="${escapar(u)}"${u === (atual || "kg") ? " selected" : ""}>${escapar(u)}</option>`).join("");
};

function abrirLigar() {
  esconderForms();
  const f = $("formEstoqueLigar");
  const atuais = copia?.config?.grupos || ["2.01.01"];
  $("tituloEstoqueLigar").textContent = ligado() ? "Mudar os grupos de contas" : "Ligar o controle de estoque";
  $("estoqueInicioTexto").hidden = ligado();
  $("estoqueInicioCampo").hidden = ligado();
  f.elements.inicio.value = hoje().slice(0, 7);
  // só os grupos de despesa de 3 níveis (ex.: 2.01.01 Alimentação concentrada)
  const grupos = (copia?.grupos || []).filter((g) => g.codigo.split(".").length >= 3);
  $("estoqueGrupos").innerHTML = grupos.map((g) => `<label><input type="checkbox" name="grupo" value="${escapar(g.codigo)}"${atuais.includes(g.codigo) ? " checked" : ""}> ${escapar(g.codigo)} ${escapar(g.nome)}</label>`).join("");
  f.hidden = false;
  f.scrollIntoView({ block: "nearest" });
}

function linhaRateio(centroId, pct) {
  const opcoes = centros.map((c) => `<option value="${c.id}"${c.id === centroId ? " selected" : ""}>${escapar(c.nome)}</option>`).join("");
  return `<div class="revisar-linha estoque-rateio">
      <label class="campo"><span>Centro de custo</span><select name="rateio_centro">${opcoes}</select></label>
      <label class="campo"><span>%</span><input name="rateio_pct" type="text" inputmode="decimal" value="${pct ?? ""}" autocomplete="off"></label>
      <button type="button" class="link" data-rateio-tirar>Tirar</button>
    </div>`;
}
const lerRateio = () => [...$("estoqueRateio").querySelectorAll(".estoque-rateio")].map((l) => ({
  centro_id: Number(l.querySelector("[name=rateio_centro]").value),
  pct: lerNum(l.querySelector("[name=rateio_pct]").value),
}));
const mostrarSoma = () => {
  const soma = lerRateio().reduce((t, r) => t + (Number(r.pct) || 0), 0);
  $("estoqueSomaRateio").textContent = `Soma: ${num(soma, 2)}%${soma === 100 ? " ✓" : " (tem de dar 100%)"}`;
};

function abrirProduto(p) {
  esconderForms();
  const f = $("formEstoqueProduto");
  const e = f.elements;
  e.id.value = p?.id ?? "";
  e.nome.value = p?.nome ?? "";
  e.unidade.innerHTML = opcoesUnidade(p?.unidade);
  const contas = contasDoEstoque(plano, copia.config.grupos);
  e.conta_id.innerHTML = `<option value="">— escolha —</option>` + contas.map((c) => `<option value="${c.id}"${c.id === p?.conta_id ? " selected" : ""}>${escapar(c.codigo)} ${escapar(c.nome)}</option>`).join("");
  e.alimento_id.innerHTML = `<option value="">— nenhum (fora das dietas) —</option>` + alimentos.map((a) => `<option value="${a.id}"${a.id === p?.alimento_id ? " selected" : ""}>${escapar(a.nome)}</option>`).join("");
  e.conversoes.value = Object.entries(p?.conversoes || {}).map(([k, v]) => `${k} = ${num(v)}`).join("; ");
  const leite = centros.find((c) => /pecu[aá]ria de leite/i.test(c.nome)) || centros[0];
  const rateio = p?.rateio?.length ? p.rateio : [{ centro_id: leite?.id, pct: 100 }];
  $("estoqueRateio").innerHTML = rateio.map((r) => linhaRateio(r.centro_id, num(r.pct, 2))).join("");
  mostrarSoma();
  $("tituloEstoqueProduto").textContent = p ? `Corrigir: ${p.nome}` : "Novo produto";
  f.hidden = false;
  f.scrollIntoView({ block: "nearest" });
  e.nome.focus();
}

// "saco = 40; tonelada = 1000" → {saco: 40, tonelada: 1000}; erro = texto
function lerConversoes(texto) {
  const out = {};
  for (const parte of String(texto || "").split(/[;\n]/).map((x) => x.trim()).filter(Boolean)) {
    try {
      const c = lerConversao(parte);
      out[c.nome] = c.fator;
    } catch (erro) {
      throw new Error(`Conversão "${parte}": ${erro.message}`);
    }
  }
  return out;
}

function abrirContagem() {
  esconderForms();
  const f = $("formEstoqueContagem");
  const inicio = copia.config.inicio.slice(0, 7);
  const meses = [];
  for (let d = new Date(`${hoje().slice(0, 7)}-01T12:00`); d.toLocaleDateString("sv-SE").slice(0, 7) >= inicio; d.setMonth(d.getMonth() - 1)) {
    meses.push(d.toLocaleDateString("sv-SE").slice(0, 7));
  }
  // padrão: o mês passado nos primeiros 10 dias (contagem do fim do mês), senão este
  const padrao = Number(hoje().slice(8, 10)) <= 10 && meses[1] ? meses[1] : meses[0];
  f.elements.mes.innerHTML = meses.map((m) => `<option value="${m}-01"${m === padrao ? " selected" : ""}>${mesBr(`${m}-01`)}</option>`).join("");
  f.elements.contado_em.value = hoje();
  f.elements.contado_em.max = hoje();
  f.elements.observacao.value = "";
  itensContagem();
  f.hidden = false;
  f.scrollIntoView({ block: "nearest" });
}

function itensContagem() {
  const mes = $("formEstoqueContagem").elements.mes.value;
  const doMes = (copia.meses || []).filter((m) => m.mes === mes);
  const contagens = (copia.contagens || []).filter((c) => c.mes === mes);
  $("estoqueContagemItens").innerHTML = produtos().filter((p) => p.ativo).map((p) => {
    const l = doMes.find((x) => x.produto_id === p.id);
    const sug = sugestaoContagem(l);
    const ja = contagens.find((c) => c.produto_id === p.id);
    const disponivel = l ? Number(l.qtd_ini) + Number(l.qtd_ent) : null;
    const info = [disponivel != null && `tinha + entrou: ${num(disponivel)} ${escapar(p.unidade)}`,
      sug != null && `pelas dietas sobra ≈ ${num(sug, 1)}`, ja && `já contado: ${num(ja.quantidade)}`].filter(Boolean).join(" · ");
    return `<div class="revisar-linha">
        <label class="campo"><span>${escapar(p.nome)} (${escapar(p.unidade)})</span>
          <input data-contagem="${p.id}" type="text" inputmode="decimal" autocomplete="off" value="${ja ? num(ja.quantidade) : ""}"></label>
        <span class="login-texto">${info || "sem movimento"}${sug != null ? ` <button type="button" class="link" data-usar-sugestao="${p.id}" data-valor="${sug}">usar</button>` : ""}</span>
      </div>`;
  }).join("");
}

function abrirInicial() {
  esconderForms();
  const f = $("formEstoqueInicial");
  $("tituloEstoqueInicial").textContent = `Contagem inicial (${mesBr(copia.config.inicio)})`;
  const iniciais = copia.iniciais || [];
  $("estoqueInicialItens").innerHTML = produtos().filter((p) => p.ativo).map((p) => {
    const ja = iniciais.find((i) => i.produto_id === p.id);
    const unit = ja && Number(ja.quantidade) > 0 ? Number(ja.valor) / Number(ja.quantidade) : null;
    return `<div class="revisar-linha">
        <label class="campo"><span>${escapar(p.nome)}: quantidade (${escapar(p.unidade)})</span>
          <input data-inicial-qtd="${p.id}" type="text" inputmode="decimal" autocomplete="off" value="${ja ? num(ja.quantidade) : ""}"></label>
        <label class="campo"><span>R$ por ${escapar(p.unidade)}</span>
          <input data-inicial-valor="${p.id}" type="text" inputmode="decimal" autocomplete="off" value="${unit != null ? num(unit, 4) : ""}"></label>
      </div>`;
  }).join("");
  f.hidden = false;
  f.scrollIntoView({ block: "nearest" });
}

function abrirItem(itemId) {
  esconderForms();
  const i = (copia.pendentes || []).find((x) => x.item_id === itemId);
  if (!i) return;
  const f = $("formEstoqueItem");
  const e = f.elements;
  e.item_id.value = itemId;
  $("tituloEstoqueItem").textContent = `Dizer o produto: ${i.descricao} (R$ ${brl(i.valor)})`;
  const sugerido = produtoParecido(produtos(), i.descricao, i.conta_id);
  e.produto_id.innerHTML = produtos().filter((p) => p.ativo).map((p) => `<option value="${p.id}"${p.id === sugerido?.id ? " selected" : ""}>${escapar(p.nome)} (${escapar(p.unidade)})</option>`).join("")
    + `<option value="novo"${sugerido ? "" : " selected"}>➕ Produto novo</option>`;
  e.novo_nome.value = sugerido ? "" : i.descricao.slice(0, 60);
  e.novo_unidade.innerHTML = opcoesUnidade("kg");
  e.quantidade.value = "";
  e.conv.value = "";
  f.dataset.qtdNota = i.quantidade ?? "";
  f.dataset.unNota = i.unidade ?? "";
  ajustarItem();
  f.hidden = false;
  f.scrollIntoView({ block: "nearest" });
}

// mostra os campos do produto novo; sugere a quantidade pela conversão lembrada (ex.: 10 SC × 40 = 400 kg)
function ajustarItem() {
  const f = $("formEstoqueItem");
  const e = f.elements;
  const novo = e.produto_id.value === "novo";
  f.querySelectorAll("[data-estoque-novo]").forEach((el) => { el.hidden = !novo; });
  const p = novo ? { unidade: e.novo_unidade.value, conversoes: {} } : produto(e.produto_id.value);
  $("estoqueItemQtdRotulo").textContent = `Quantidade que entrou (em ${p?.unidade || ""})`;
  const qn = f.dataset.qtdNota;
  const un = f.dataset.unNota;
  const sug = quantidadeSugerida(p, qn, un);
  if (sug != null && !e.quantidade.value) e.quantidade.value = num(sug);
  $("estoqueItemDica").textContent = qn
    ? `Na nota: ${num(qn)} ${un}.${sug != null ? ` Pela conversão: ${num(sug)} ${p.unidade}.` : ` Se a nota é em ${un || "outra unidade"}, escreva o total em ${p?.unidade || "unidade do produto"} e, se quiser, lembre a conversão embaixo.`}`
    : "";
}

// =============================== ligar ===============================
export function ligarEstoque(ajudantes) {
  h = ajudantes;
  const depois = async (texto) => {
    esconderForms();
    ok(texto);
    await h.depoisDeMudar();
  };

  $("btnEstoqueLigar").addEventListener("click", () => { ok(""); abrirLigar(); });
  $("btnEstoqueGrupos").addEventListener("click", () => { ok(""); abrirLigar(); });
  $("btnEstoqueNovoProduto").addEventListener("click", () => { ok(""); abrirProduto(null); });
  $("btnEstoqueContar").addEventListener("click", () => { ok(""); abrirContagem(); });
  $("btnEstoqueInicial").addEventListener("click", () => { ok(""); abrirInicial(); });
  for (const [botao, form] of [["btnEstoqueLigarCancelar", "formEstoqueLigar"], ["btnEstoqueItemCancelar", "formEstoqueItem"],
    ["btnEstoqueContagemCancelar", "formEstoqueContagem"], ["btnEstoqueInicialCancelar", "formEstoqueInicial"],
    ["btnEstoqueProdutoCancelar", "formEstoqueProduto"]]) {
    $(botao).addEventListener("click", () => { $(form).hidden = true; limparAvisos($(form)); });
  }

  // mês escolhido na tabela
  $("estoqueMes").addEventListener("change", (ev) => {
    if (ev.target.id !== "estoqueMesEscolha") return;
    mesEscolhido = ev.target.value;
    desenharMes();
  });

  // ---- ligar / grupos ----
  const fl = $("formEstoqueLigar");
  fl.addEventListener("submit", umDeCadaVez(async (ev) => {
    ev.preventDefault();
    const botao = fl.querySelector("[type=submit]");
    const grupos = [...fl.querySelectorAll("[name=grupo]:checked")].map((x) => x.value);
    if (!grupos.length) return avisoPerto(botao, "Marque pelo menos um grupo (ex.: 2.01.01 Alimentação).", { area: fl });
    const dados = { grupos };
    if (!ligado()) {
      if (!fl.elements.inicio.value) return avisoPerto(fl.elements.inicio, "Escolha o mês de início.", { area: fl });
      dados.inicio = `${fl.elements.inicio.value}-01`;
      if (!confirm(`Ligar o controle de estoque a partir de ${mesBr(dados.inicio)}? O mês de início não muda depois.`)) return;
    }
    const r = await noBanco(botao, "ligar_estoque", { p_fazenda_id: h.fazenda(), p_dados: dados }, fl);
    if (r) await depois(ligado() ? "✅ Grupos salvos." : "✅ Estoque ligado. Agora cadastre os produtos e faça a contagem inicial.");
  }));

  // ---- produto ----
  const fp = $("formEstoqueProduto");
  fp.addEventListener("input", mostrarSoma);
  fp.addEventListener("change", (ev) => {
    mostrarSoma();
    // ligado a um alimento das dietas: a unidade é kg
    if (ev.target.name === "alimento_id" && ev.target.value) fp.elements.unidade.innerHTML = opcoesUnidade("kg");
  });
  $("btnEstoqueMaisCentro").addEventListener("click", () => {
    const usados = new Set(lerRateio().map((r) => r.centro_id));
    const livre = centros.find((c) => !usados.has(c.id));
    $("estoqueRateio").insertAdjacentHTML("beforeend", linhaRateio(livre?.id, ""));
    mostrarSoma();
  });
  $("estoqueRateio").addEventListener("click", (ev) => {
    if (!ev.target.hasAttribute("data-rateio-tirar")) return;
    if ($("estoqueRateio").querySelectorAll(".estoque-rateio").length > 1) ev.target.closest(".estoque-rateio").remove();
    mostrarSoma();
  });
  fp.addEventListener("submit", umDeCadaVez(async (ev) => {
    ev.preventDefault();
    const e = fp.elements;
    const botao = fp.querySelector("[type=submit]");
    const nome = e.nome.value.trim().replace(/\s+/g, " ");
    if (nome.length < 2) return avisoPerto(e.nome, "Escreva o nome do produto.", { area: fp });
    if (!e.conta_id.value) return avisoPerto(e.conta_id, "Escolha a conta onde entra o consumo.", { area: fp });
    if (e.alimento_id.value && e.unidade.value !== "kg") return avisoPerto(e.unidade, "Produto ligado a um alimento das dietas fica em kg.", { area: fp });
    let conversoes;
    try {
      conversoes = lerConversoes(e.conversoes.value);
    } catch (erro) {
      return avisoPerto(e.conversoes, erro.message, { area: fp });
    }
    const rateio = lerRateio();
    if (rateio.some((r) => r.pct == null || Number.isNaN(r.pct) || r.pct <= 0)) return avisoPerto(botao, "Preencha a % de cada centro de custo.", { area: fp });
    if (new Set(rateio.map((r) => r.centro_id)).size !== rateio.length) return avisoPerto(botao, "Um centro de custo está repetido.", { area: fp });
    if (Math.abs(rateio.reduce((t, r) => t + r.pct, 0) - 100) > 0.001) return avisoPerto(botao, "A divisão entre os centros tem de dar 100%.", { area: fp });
    const dados = { nome, unidade: e.unidade.value, conta_id: Number(e.conta_id.value),
      alimento_id: e.alimento_id.value ? Number(e.alimento_id.value) : null, conversoes, rateio };
    if (e.id.value) dados.id = Number(e.id.value);
    const r = await noBanco(botao, "salvar_produto_estoque", { p_fazenda_id: h.fazenda(), p_dados: dados }, fp);
    if (r) await depois(`✅ "${nome}" ${dados.id ? "corrigido" : "cadastrado"}.`);
  }));

  // ---- listas: corrigir, inativar, dizer o produto, anular entrada ----
  $("estoqueProdutos").addEventListener("click", async (ev) => {
    const corrigir = Number(ev.target.dataset?.estoqueProduto);
    if (corrigir) { ok(""); return abrirProduto(produto(corrigir)); }
    const inativar = Number(ev.target.dataset?.estoqueInativar);
    if (!inativar) return;
    const p = produto(inativar);
    const motivo = prompt(`Inativar "${p.nome}"? Só dá com o estoque zerado. Escreva o motivo:`);
    if (motivo == null) return;
    if (motivo.trim().length < 3) return avisoPerto(ev.target, "Escreva o motivo (pelo menos 3 letras).");
    const r = await noBanco(ev.target, "inativar_produto_estoque", { p_produto_id: inativar, p_motivo: motivo.trim() });
    if (r) await depois(`✅ "${p.nome}" inativado.`);
  });
  $("estoqueEntradas").addEventListener("click", async (ev) => {
    const id = Number(ev.target.dataset?.estoqueAnular);
    if (!id) return;
    const motivo = prompt("Anular esta entrada? Se veio de uma nota, o item volta para \"sem produto\". Escreva o motivo:");
    if (motivo == null) return;
    if (motivo.trim().length < 3) return avisoPerto(ev.target, "Escreva o motivo (pelo menos 3 letras).");
    const r = await noBanco(ev.target, "anular_entrada_estoque", { p_movimento_id: id, p_motivo: motivo.trim() });
    if (r) await depois("✅ Entrada anulada.");
  });
  $("estoquePendentes").addEventListener("click", (ev) => {
    const id = Number(ev.target.dataset?.estoqueItem);
    if (id) { ok(""); abrirItem(id); }
  });

  // ---- dizer o produto de um item aprovado ----
  const fi = $("formEstoqueItem");
  fi.elements.produto_id.addEventListener("change", () => { fi.elements.quantidade.value = ""; ajustarItem(); });
  fi.elements.novo_unidade.addEventListener("change", () => { fi.elements.quantidade.value = ""; ajustarItem(); });
  fi.addEventListener("submit", umDeCadaVez(async (ev) => {
    ev.preventDefault();
    const e = fi.elements;
    const botao = fi.querySelector("[type=submit]");
    const estoque = {};
    if (e.produto_id.value === "novo") {
      const nome = e.novo_nome.value.trim().replace(/\s+/g, " ");
      if (nome.length < 2) return avisoPerto(e.novo_nome, "Escreva o nome do produto novo.", { area: fi });
      estoque.produto_novo = { nome, unidade: e.novo_unidade.value };
    } else {
      estoque.produto_id = Number(e.produto_id.value);
    }
    const q = lerNum(e.quantidade.value);
    if (!(q > 0)) return avisoPerto(e.quantidade, "Escreva a quantidade que entrou (maior que zero).", { area: fi });
    estoque.quantidade = q;
    try {
      const conv = lerConversao(e.conv.value);
      if (conv) estoque.conversao = conv;
    } catch (erro) {
      return avisoPerto(e.conv, erro.message, { area: fi });
    }
    const r = await noBanco(botao, "ligar_item_estoque", { p_item_id: Number(e.item_id.value), p_estoque: estoque }, fi);
    if (r) await depois(`✅ Entrada gravada.${r.alertas?.length ? ` ⚠️ ${r.alertas.join(" ")}` : ""}`);
  }));

  // ---- contagem do mês ----
  const fc = $("formEstoqueContagem");
  fc.elements.mes.addEventListener("change", itensContagem);
  $("estoqueContagemItens").addEventListener("click", (ev) => {
    const id = ev.target.dataset?.usarSugestao;
    if (!id) return;
    const campo = fc.querySelector(`[data-contagem="${id}"]`);
    campo.value = num(Number(ev.target.dataset.valor), 1);
  });
  fc.addEventListener("submit", umDeCadaVez(async (ev) => {
    ev.preventDefault();
    const botao = fc.querySelector("[type=submit]");
    const itens = [];
    for (const campo of fc.querySelectorAll("[data-contagem]")) {
      const v = lerNum(campo.value);
      if (v == null) continue;
      if (Number.isNaN(v) || v < 0) return avisoPerto(campo, "Escreva só o número (zero ou mais).", { area: fc });
      itens.push({ produto_id: Number(campo.dataset.contagem), quantidade: v });
    }
    if (!itens.length) return avisoPerto(botao, "Preencha quanto sobrou de pelo menos um produto.", { area: fc });
    const em = fc.elements.contado_em.value;
    if (!em || em > hoje()) return avisoPerto(fc.elements.contado_em, "A data da contagem não pode ser no futuro.", { area: fc });
    const r = await noBanco(botao, "salvar_contagem_estoque", { p_fazenda_id: h.fazenda(),
      p_dados: { mes: fc.elements.mes.value, contado_em: em, itens, observacao: fc.elements.observacao.value.trim() } }, fc);
    if (r) {
      mesEscolhido = fc.elements.mes.value;
      await depois(`✅ Contagem de ${mesBr(fc.elements.mes.value)} salva (${r.quantidade} produto(s)). O mês foi refeito com ela.`);
    }
  }));

  // ---- contagem inicial ----
  const fn = $("formEstoqueInicial");
  fn.addEventListener("submit", umDeCadaVez(async (ev) => {
    ev.preventDefault();
    const botao = fn.querySelector("[type=submit]");
    const itens = [];
    for (const campo of fn.querySelectorAll("[data-inicial-qtd]")) {
      const id = campo.dataset.inicialQtd;
      const q = lerNum(campo.value);
      const campoValor = fn.querySelector(`[data-inicial-valor="${id}"]`);
      const u = lerDinheiro(campoValor.value);
      if (q == null) continue;
      if (Number.isNaN(q) || q < 0) return avisoPerto(campo, "Escreva só o número (zero ou mais).", { area: fn });
      if (q > 0 && (u == null || Number.isNaN(u) || u <= 0)) return avisoPerto(campoValor, "Informe quanto vale cada unidade (o último preço pago serve).", { area: fn });
      itens.push({ produto_id: Number(id), quantidade: q, valor_unitario: u || 0 });
    }
    if (!itens.length) return avisoPerto(botao, "Preencha a quantidade de pelo menos um produto.", { area: fn });
    const r = await noBanco(botao, "definir_estoque_inicial", { p_fazenda_id: h.fazenda(), p_itens: itens }, fn);
    if (r) await depois(`✅ Contagem inicial salva (${r.quantidade} produto(s)).`);
  }));
}
