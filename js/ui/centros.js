// Centros de custo da fazenda (script 85): os gerais (Pecuária de Leite, Recria, Particular)
// valem para todas e só o admin mexe; os da fazenda (ex.: "Safra 2025/2026") o dono, o
// gerente, o técnico financeiro ou o admin criam, corrigem e inativam (com motivo).
// Centro de RATEIO (script 127): o gasto lançado nele é dividido em % entre os outros centros,
// pela DIVISÃO que vale na data da nota (cada divisão tem "vale desde" e "vale até").
// Vai direto ao banco, sem fila (precisa de internet): o centro novo tem que existir no banco
// antes de ser escolhido numa despesa.
import { $, escapar, avisoPerto, limparAvisos } from "./comum.js";
import { chamar } from "../fazenda/api.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import { divisaoNaData, conferirPartes, somaPartes, textoPartes } from "../fazenda/rateio.js";

export const TIPOS_CENTRO = {
  custo: "Custo do leite (entra no DRE)",
  safra: "Safra / lavoura (fora do DRE até fechar a safra)",
  fora: "Fora do custo (ex.: particular)",
  rateio: "Rateio (divide entre outros centros em %)",
};

let h = null;
let lista = [];
let rateios = [];
let pode = false;

const dataBr = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const pctBr = (v) => String(Number(v)).replace(".", ",");
const lerPct = (t) => {
  const s = String(t || "").trim().replace("%", "").replace(",", ".");
  return s === "" ? NaN : Number(s);
};
// centros que podem RECEBER uma parte: ativos e que não são de rateio
const destinos = () => lista.filter((c) => c.ativo && c.tipo !== "rateio");

// as divisões de um centro de rateio (ativas, da mais nova para a mais velha)
function htmlDivisoes(c) {
  const doCentro = rateios.filter((r) => r.centro_id === c.id);
  const ativas = doCentro.filter((r) => r.situacao === "ativo").sort((a, b) => b.vale_desde.localeCompare(a.vale_desde));
  const anuladas = doCentro.filter((r) => r.situacao !== "ativo");
  const deHoje = divisaoNaData(rateios, c.id, hoje());
  const linha = (r) => `<div class="animal-linha"><span>${r.id === deHoje?.id ? "▶️ " : ""}<b>${dataBr(r.vale_desde)} ${r.vale_ate ? `a ${dataBr(r.vale_ate)}` : "em diante"}</b>: ${escapar(textoPartes(r.partes, lista))}</span></div>
      ${c.ativo ? `<div class="san-botoes"><button type="button" class="link" data-rateio-corrigir="${r.id}">Corrigir</button>
        <button type="button" class="link" data-rateio-anular="${r.id}">Anular</button></div>` : ""}`;
  return `<div class="rateio-divisoes">
      ${ativas.length ? ativas.map(linha).join("") : `<span class="animal-cat">Nenhuma divisão cadastrada.</span>`}
      ${c.ativo && !deHoje ? `<p class="aviso">⚠️ Nenhuma divisão vale hoje: nota deste centro com a data de hoje não aprova (ou divida o item à mão).</p>` : ""}
      ${anuladas.length ? `<details class="manejo"><summary>Divisões anuladas (${anuladas.length})</summary>${anuladas.map((r) =>
        `<p class="login-texto">${dataBr(r.vale_desde)} ${r.vale_ate ? `a ${dataBr(r.vale_ate)}` : "em diante"}: ${escapar(textoPartes(r.partes, lista))}. Anulada em ${dataBr(r.anulado_em)}: ${escapar(r.motivo_anulacao || "")}</p>`).join("")}</details>` : ""}
      ${c.ativo ? `<button type="button" class="link" data-rateio-nova="${c.id}">➕ Nova divisão</button>` : ""}
    </div>`;
}

export function desenharCentros(cadastros) {
  if (!h) return;
  const c = cadastros?.valor;
  lista = c?.centros || [];
  rateios = c?.rateios || [];
  pode = !!c?.podeCentro;
  const cartao = $("fazendaCentros");
  cartao.hidden = !pode || h.fazenda() == null;
  if (cartao.hidden) return;
  const linha = (x) => `<div class="animal">
      <div class="animal-linha"><strong>${x.fazenda_id == null ? "🔒 " : ""}${escapar(x.nome)}</strong>
        <span class="animal-cat">${escapar(TIPOS_CENTRO[x.tipo] || x.tipo)}</span></div>
      ${x.fazenda_id == null
        ? `<span class="animal-cat">Geral: vale para todas as fazendas (só o administrador muda).</span>`
        : x.ativo
          ? `<div class="san-botoes"><button type="button" class="link" data-centro-corrigir="${x.id}">Corrigir</button>
             <button type="button" class="link" data-centro-inativar="${x.id}">Inativar</button></div>`
          : `<span class="animal-cat">Inativo: ${escapar(x.motivo_inativo || "")}</span>`}
      ${x.tipo === "rateio" ? htmlDivisoes(x) : ""}
    </div>`;
  const ativos = lista.filter((x) => x.ativo);
  const inativos = lista.filter((x) => !x.ativo);
  $("centrosLista").innerHTML = ativos.map(linha).join("")
    + (inativos.length ? `<details class="manejo"><summary>Inativos (${inativos.length})</summary>${inativos.map(linha).join("")}</details>` : "");
}

function abrirForm(centro) {
  const f = $("formCentro");
  $("formRateio").hidden = true;
  f.hidden = false;
  f.elements.id.value = centro?.id ?? "";
  f.elements.nome.value = centro?.nome ?? "";
  f.elements.tipo.value = centro?.tipo ?? "custo";
  $("tituloCentro").textContent = centro ? `Corrigir: ${centro.nome}` : "Novo centro de custo";
  $("erroCentro").hidden = true;
  f.elements.nome.focus();
}

function mensagem(texto, erro = false) {
  const el = erro ? $("erroCentro") : $("okCentro");
  el.textContent = texto;
  el.hidden = false;
  if (!erro) $("erroCentro").hidden = true;
}

// ---------- formulário da divisão ----------
function linhaParte(centroId, pct) {
  const opcoes = destinos().map((c) => `<option value="${c.id}"${c.id === centroId ? " selected" : ""}>${escapar(c.nome)}</option>`).join("");
  return `<div class="revisar-linha rateio-parte">
      <label class="campo"><span>Centro de custo</span><select name="parte_centro">${opcoes}</select></label>
      <label class="campo"><span>%</span><input name="parte_pct" type="text" inputmode="decimal" value="${pct == null ? "" : pctBr(pct)}" autocomplete="off"></label>
      <button type="button" class="link" data-parte-tirar>Tirar</button>
    </div>`;
}

const lerPartes = () => [...$("rateioPartes").querySelectorAll(".rateio-parte")].map((l) => ({
  centro_id: Number(l.querySelector("[name=parte_centro]").value),
  pct: lerPct(l.querySelector("[name=parte_pct]").value),
}));

function mostrarSoma() {
  const soma = somaPartes(lerPartes());
  $("rateioSoma").textContent = `Soma: ${pctBr(soma)}%${soma === 100 ? " ✓" : " (tem de dar 100%)"}`;
}

function abrirRateio(centro, divisao) {
  const f = $("formRateio");
  $("formCentro").hidden = true;
  limparAvisos(f);
  f.hidden = false;
  f.elements.id.value = divisao?.id ?? "";
  f.elements.centro_id.value = centro.id;
  f.elements.vale_desde.value = divisao?.vale_desde ?? "";
  f.elements.vale_ate.value = divisao?.vale_ate ?? "";
  f.elements.motivo.value = "";
  $("rateioMotivo").hidden = !divisao;
  $("tituloRateio").textContent = divisao ? `Corrigir a divisão de ${centro.nome}` : `Nova divisão de ${centro.nome}`;
  // nova: começa com a divisão de hoje (para só mudar a %), senão dois centros vazios
  const base = divisao?.partes || divisaoNaData(rateios, centro.id, hoje())?.partes;
  const d = destinos();
  $("rateioPartes").innerHTML = base
    ? base.map((p) => linhaParte(Number(p.centro_id), p.pct)).join("")
    : linhaParte(d[0]?.id, null) + linhaParte(d[1]?.id, null);
  $("rateioSugestao").hidden = true;
  mostrarSoma();
  f.scrollIntoView({ block: "nearest" });
  f.elements.vale_desde.focus();
}

export function ligarCentros(ajudantes) {
  h = ajudantes;
  $("btnNovoCentro").addEventListener("click", () => {
    $("okCentro").hidden = true;
    abrirForm(null);
  });
  $("btnCentroCancelar").addEventListener("click", () => {
    $("formCentro").hidden = true;
  });

  $("formCentro").addEventListener("submit", umDeCadaVez(async (e) => {
    e.preventDefault();
    const f = $("formCentro").elements;
    const nome = f.nome.value.trim().replace(/\s+/g, " ");
    if (nome.length < 2) return mensagem("Escreva o nome do centro.", true);
    if (!navigator.onLine) return mensagem("📴 Precisa de internet para criar ou mudar centros de custo.", true);
    const dados = { nome, tipo: f.tipo.value };
    if (f.id.value) dados.id = Number(f.id.value);
    try {
      await chamar("salvar_centro_custo", { p_fazenda_id: h.fazenda(), p_dados: dados });
    } catch (erro) {
      const msg = /duplicate|centros_custo_nome_ativo/i.test(erro.message) ? `Já existe um centro ativo chamado "${nome}" nesta fazenda.` : erro.message;
      return mensagem(`❌ ${msg}`, true);
    }
    $("formCentro").hidden = true;
    mensagem(`✅ Centro "${nome}" ${dados.id ? "corrigido" : "criado"}.${dados.tipo === "rateio" && !dados.id ? " Agora cadastre a divisão (➕ Nova divisão)." : ""}`);
    await h.depoisDeMudar();
  }));

  // formulário da divisão
  const fr = $("formRateio");
  fr.addEventListener("input", mostrarSoma);
  fr.addEventListener("change", mostrarSoma);
  $("btnRateioMaisCentro").addEventListener("click", () => {
    const usados = new Set(lerPartes().map((p) => p.centro_id));
    const livre = destinos().find((c) => !usados.has(c.id));
    $("rateioPartes").insertAdjacentHTML("beforeend", linhaParte(livre?.id, null));
    mostrarSoma();
  });
  $("rateioPartes").addEventListener("click", (ev) => {
    if (!ev.target.hasAttribute("data-parte-tirar")) return;
    if ($("rateioPartes").querySelectorAll(".rateio-parte").length > 2) ev.target.closest(".rateio-parte").remove();
    mostrarSoma();
  });
  $("btnRateioCancelar").addEventListener("click", () => { fr.hidden = true; });

  // 🐄 sugestão pelo rebanho (script 130): % de Pecuária de Leite e Recria pelas UA de hoje
  $("btnRateioRebanho").addEventListener("click", umDeCadaVez(async (ev) => {
    limparAvisos(fr);
    const botao = ev.currentTarget || $("btnRateioRebanho");
    if (!navigator.onLine) return avisoPerto(botao, "📴 Precisa de internet para calcular pelo rebanho.", { area: fr });
    let r;
    try {
      r = await chamar("rateio_sugerido_rebanho", { p_fazenda_id: h.fazenda() });
    } catch (err) {
      return avisoPerto(botao, `❌ ${err.message}`, { area: fr });
    }
    const uaBr = (v) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
    if (!(r?.pct_leite > 0) || !(r?.pct_recria > 0)) {
      return avisoPerto(botao, r?.pct_leite == null
        ? "A fazenda não tem animais ativos para calcular."
        : "Todo o rebanho está num grupo só (só vacas ou só recria): não há o que dividir pelo rebanho.", { area: fr });
    }
    const ok = (id) => destinos().some((c) => c.id === id);
    if (!ok(r.leite.centro_id) || !ok(r.recria.centro_id)) return avisoPerto(botao, "Os centros Pecuária de Leite e Recria precisam estar ativos.", { area: fr });
    $("rateioPartes").innerHTML = linhaParte(r.leite.centro_id, r.pct_leite) + linhaParte(r.recria.centro_id, r.pct_recria);
    const s = $("rateioSugestao");
    s.textContent = `🐄 Rebanho de ${dataBr(r.data)}: Pecuária de Leite ${r.leite.animais} animais = ${uaBr(r.leite.ua)} UA (${pctBr(r.pct_leite)}%)`
      + ` · Recria ${r.recria.animais} animais = ${uaBr(r.recria.ua)} UA (${pctBr(r.pct_recria)}%).`
      + (r.estimados ? ` ${r.estimados} animal(is) sem pesagem nos últimos 90 dias: peso estimado pela categoria.` : "")
      + " Confira e mude se quiser.";
    s.hidden = false;
    mostrarSoma();
  }));

  fr.addEventListener("submit", umDeCadaVez(async (ev) => {
    ev.preventDefault();
    limparAvisos(fr);
    const e = fr.elements;
    const botao = fr.querySelector("button[type=submit]");
    if (!e.vale_desde.value) return avisoPerto(e.vale_desde, "Escolha a data em que a divisão começa a valer.", { area: fr });
    if (e.vale_ate.value && e.vale_ate.value < e.vale_desde.value) return avisoPerto(e.vale_ate, "O \"vale até\" não pode ser antes do \"vale desde\".", { area: fr });
    const partes = lerPartes();
    const ruim = partes.findIndex((p) => !(p.pct > 0));
    if (ruim >= 0) return avisoPerto(fr.querySelectorAll("[name=parte_pct]")[ruim], "Escreva a % deste centro (maior que zero).", { area: fr });
    const erro = conferirPartes(partes, lista);
    if (erro) return avisoPerto(botao, erro, { area: fr });
    if (e.id.value && !e.motivo.value.trim()) return avisoPerto(e.motivo, "Escreva o motivo da correção.", { area: fr });
    if (!navigator.onLine) return avisoPerto(botao, "📴 Precisa de internet para salvar a divisão.", { area: fr });
    const dados = { vale_desde: e.vale_desde.value, vale_ate: e.vale_ate.value || null, partes };
    if (e.id.value) { dados.id = Number(e.id.value); dados.motivo = e.motivo.value.trim(); }
    let r;
    try {
      r = await chamar("salvar_rateio_periodo", { p_centro_id: Number(e.centro_id.value), p_dados: dados });
    } catch (err) {
      return avisoPerto(botao, `❌ ${err.message}`, { area: fr });
    }
    fr.hidden = true;
    const avisos = (r?.avisos || []).map((a) => ` ${a}`).join("");
    mensagem(`✅ Divisão ${dados.id ? "corrigida" : "salva"}.${avisos}`);
    await h.depoisDeMudar();
  }));

  $("centrosLista").addEventListener("click", umDeCadaVez(async (e) => {
    const alvo = e.target.dataset || {};
    const nova = Number(alvo.rateioNova);
    if (nova) return abrirRateio(lista.find((x) => x.id === nova), null);
    const corrigirDiv = Number(alvo.rateioCorrigir);
    if (corrigirDiv) {
      const d = rateios.find((r) => r.id === corrigirDiv);
      return abrirRateio(lista.find((x) => x.id === d.centro_id), d);
    }
    const anular = Number(alvo.rateioAnular);
    if (anular) {
      const d = rateios.find((r) => r.id === anular);
      if (!navigator.onLine) return avisoPerto(e.target, "📴 Precisa de internet para anular.");
      const motivo = prompt(`Anular a divisão de ${dataBr(d.vale_desde)} ${d.vale_ate ? `a ${dataBr(d.vale_ate)}` : "em diante"}?\n${textoPartes(d.partes, lista)}\n\nMotivo:`);
      if (motivo == null) return;
      if (!motivo.trim()) return avisoPerto(e.target, "Escreva o motivo para anular.");
      try {
        await chamar("anular_rateio_periodo", { p_id: anular, p_motivo: motivo.trim() });
      } catch (err) {
        return avisoPerto(e.target, `❌ ${err.message}`);
      }
      mensagem("✅ Divisão anulada.");
      return h.depoisDeMudar();
    }
    const corrigir = Number(alvo.centroCorrigir);
    if (corrigir) return abrirForm(lista.find((x) => x.id === corrigir));
    const inativar = Number(alvo.centroInativar);
    if (!inativar) return;
    const centro = lista.find((x) => x.id === inativar);
    if (!navigator.onLine) return mensagem("📴 Precisa de internet para inativar.", true);
    const motivo = prompt(`Inativar o centro "${centro.nome}"?\nEle some das listas de escolha; o que já foi lançado nele continua igual.\n\nMotivo:`);
    if (motivo == null) return;
    try {
      await chamar("inativar_centro_custo", { p_centro_id: inativar, p_motivo: motivo });
    } catch (erro) {
      return mensagem(`❌ ${erro.message}`, true);
    }
    mensagem(`✅ Centro "${centro.nome}" inativado.`);
    await h.depoisDeMudar();
  }));
}
