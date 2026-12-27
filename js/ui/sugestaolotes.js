// 🧮 Sugestão de lotes e dietas (aba 🥛 Leite, depois do controle leiteiro).
// Divide as vacas em lactação pelo último controle (até 30 dias) e sugere a dieta de maior margem
// de cada lote com os alimentos da fazenda (contas em js/fazenda/agrupar.js). Só calcula e mostra:
// nada é gravado aqui. Funciona sem internet (cópias do aparelho: rebanho, histórico, pastos, dietas).
// Quem vê: quem vê o custo das dietas (dono, gerente, técnicos, admin), porque a conta usa os preços.
import { $, escapar, numero, avisoPerto, limparAvisos } from "./comum.js";
import { PADRAO, vacasParaAgrupar, sugerirLotes, compararOpcoes } from "../fazenda/agrupar.js";
import { LIMITES_PADRAO } from "../calc/formulacao.js";
import { lancar } from "../fazenda/sincronizar.js";
import { umDeCadaVez } from "../fazenda/trava.js";
import { GUARDAR_EXIGENCIA } from "./dietas.js";

const CHAVE = "minha-fazenda:sugestao-lotes";
let h = null;          // ajudantes do fazenda.js: hoje(), dataBr(), fazenda(), depoisDeLancar()
let copias = null;     // { rebanho, historico, pastos, dietas }
let resultado = null;  // o último Calcular
let escolhida = null;  // nº de lotes da opção aberta

const n = (v, casas = 1) => (v == null ? "-" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: casas }));
const reais = (v) => (v == null ? "-" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const paraCampo = (v) => (v == null ? "" : String(v).replace(".", ","));

function lerGuardado() {
  try { return JSON.parse(localStorage.getItem(CHAVE) || "{}"); } catch { return {}; }
}

export function ligarSugestaoLotes(ajudantes) {
  h = ajudantes;
  const g = lerGuardado();
  $("sugMaxLotes").value = g.maxLotes ?? PADRAO.maxLotes;
  $("sugMinimo").value = g.minimo ?? PADRAO.minimo;
  $("formSugestao").addEventListener("submit", (e) => {
    e.preventDefault();
    calcular();
  });
  $("sugResultado").addEventListener("click", umDeCadaVez(async (e) => {
    const b = e.target.closest("[data-sug-opcao]");
    if (b) {
      escolhida = Number(b.dataset.sugOpcao);
      desenharResultado();
      return;
    }
    if (e.target.closest("[data-sug-aplicar]")) await aplicar(e.target.closest("[data-sug-aplicar]"));
  }));
}

export function esconderSugestaoLotes() {
  $("fazendaSugestaoLotes").hidden = true;
}

// Chamado pelo fazenda.js a cada redesenho, com as cópias do aparelho
export function desenharSugestaoLotes(c) {
  if (!h) return;
  copias = c;
  const d = c.dietas?.valor;
  const cartao = $("fazendaSugestaoLotes");
  cartao.hidden = !d?.pode_ver || !d.ve_custo || h.fazenda() == null;
  if (cartao.hidden) return;
  const campo = $("sugPrecoLeite");
  if (!campo.value && d.preco_leite?.valor) campo.value = paraCampo(Math.round(d.preco_leite.valor * 100) / 100);
  const de = d.preco_leite ? `Preço bruto do último demonstrativo (${escapar(d.preco_leite.referencia || "")}).` : "Sem demonstrativo de leite: informe o preço.";
  $("sugPrecoInfo").textContent = de;
  const comPreco = (d.alimentos || []).filter((a) => Number(a.preco_kg_mn) > 0);
  const semPreco = (d.alimentos || []).filter((a) => !(Number(a.preco_kg_mn) > 0));
  $("sugAlimentos").innerHTML = comPreco.length
    ? `Alimentos usados (todos os da fazenda com preço): ${comPreco.map((a) => escapar(a.nome)).join(", ")}.`
      + (semPreco.length ? ` <span class="animal-alerta">Sem preço, ficam de fora: ${semPreco.map((a) => escapar(a.nome)).join(", ")}.</span>` : "")
    : `<span class="animal-alerta">Nenhum alimento com preço: cadastre no 🌾 Alimentos da fazenda (aba 🥗 Dietas).</span>`;
  // a cópia mudou depois do cálculo: o resultado antigo sai
  if (resultado && resultado.em !== copiaEm()) {
    resultado = null;
    $("sugResultado").innerHTML = "";
  }
}

const copiaEm = () => `${copias?.historico?.em || ""}|${copias?.dietas?.em || ""}`;

// alimento do banco → formato da conta (js/calc/formulacao.js)
function paraConta(a) {
  return { id: String(a.id), nome: a.nome, tipo: a.tipo, msPct: Number(a.ms_pct), pbPct: Number(a.pb_pct),
    ndtPct: Number(a.ndt_pct), fdnPct: Number(a.fdn_pct), eePct: Number(a.ee_pct),
    amidoPct: a.amido_pct == null ? null : Number(a.amido_pct), caPct: Number(a.ca_pct), pPct: Number(a.p_pct),
    minPct: a.min_pct == null ? null : Number(a.min_pct), maxPct: a.max_pct == null ? null : Number(a.max_pct),
    precoKgMn: Number(a.preco_kg_mn) };
}

function calcular() {
  const area = $("formSugestao");
  limparAvisos(area);
  const maxLotes = numero($("sugMaxLotes").value);
  const minimo = numero($("sugMinimo").value);
  const preco = numero($("sugPrecoLeite").value);
  if (!Number.isInteger(maxLotes) || maxLotes < 1 || maxLotes > 6) return avisoPerto($("sugMaxLotes"), "De 1 a 6 lotes.", { area });
  if (!Number.isInteger(minimo) || minimo < 2 || minimo > 100) return avisoPerto($("sugMinimo"), "De 2 a 100 vacas.", { area });
  if (preco == null || Number.isNaN(preco) || preco <= 0 || preco > 50) return avisoPerto($("sugPrecoLeite"), "Preço do litro em R$ (ex.: 2,50).", { area });
  try { localStorage.setItem(CHAVE, JSON.stringify({ maxLotes, minimo })); } catch { /* sem espaço */ }

  const d = copias.dietas.valor;
  const alimentos = (d.alimentos || []).filter((a) => Number(a.preco_kg_mn) > 0).map(paraConta);
  if (!alimentos.length) return avisoPerto($("btnSugCalcular"), "Nenhum alimento com preço: cadastre no 🌾 Alimentos da fazenda.", { area });
  if (!copias.historico?.valor) return avisoPerto($("btnSugCalcular"), "Sem o histórico do rebanho no aparelho: sincronize.", { area });

  const hoje = h.hoje();
  const { vacas, semPesagem } = vacasParaAgrupar({
    animais: copias.rebanho?.valor?.animais || [], historico: copias.historico.valor,
    carencias: copias.rebanho?.valor?.carencias || [], lotes: copias.pastos?.valor?.lotes || [], hoje,
  });
  if (!vacas.length) return avisoPerto($("btnSugCalcular"), "Nenhuma vaca em lactação com pesagem nos últimos 30 dias: lance o controle leiteiro primeiro.", { area });
  const { opcoes, avisos } = sugerirLotes(vacas, { maxLotes, minimo });
  const pesoPadrao = d.grupos?.lactacao?.peso_medio_kg ? Math.round(Number(d.grupos.lactacao.peso_medio_kg)) : null;
  const botao = $("btnSugCalcular");
  botao.disabled = true;
  botao.textContent = "Calculando...";
  // deixa a tela mostrar o "Calculando..." antes da conta (pode levar alguns segundos)
  setTimeout(() => {
    try {
      const r = compararOpcoes(opcoes, { alimentos, precoLeite: preco, limites: LIMITES_PADRAO, pesoPadrao });
      resultado = { ...r, vacas, semPesagem, avisos, preco, pesoPadrao, alimentos, em: copiaEm(), hoje };
      escolhida = r.melhor?.total ?? r.opcoes[0]?.total ?? null;
      desenharResultado();
    } catch (err) {
      avisoPerto(botao, `Não consegui calcular: ${err.message}`, { area });
    } finally {
      botao.disabled = false;
      botao.textContent = "Calcular a sugestão";
    }
  }, 30);
}

function desenharResultado() {
  const r = resultado;
  const alvo = $("sugResultado");
  if (!r) { alvo.innerHTML = ""; return; }
  const maisVelha = r.vacas.reduce((m, v) => (!m || v.dataLeite < m ? v.dataLeite : m), null);
  const partes = [];
  partes.push(`<p class="animal-cat">${r.vacas.length} vaca${r.vacas.length > 1 ? "s" : ""} em lactação com pesagem (a mais antiga de ${h.dataBr(maisVelha)}).
    ${r.semPesagem.length ? `<span class="animal-alerta">Sem pesagem nos últimos 30 dias, ficam de fora: ${r.semPesagem.map((v) => escapar(v.rotulo)).join(", ")}.</span>` : ""}</p>`);
  for (const a of r.avisos) partes.push(`<p class="aviso atencao">${escapar(a)}</p>`);
  if (!r.opcoes.length) { alvo.innerHTML = partes.join(""); return; }

  // as opções lado a lado
  const um = r.opcoes.find((o) => o.total === 1 && o.ok);
  partes.push(`<div class="tabela-rolagem"><table class="tabela-dre sug-opcoes">
    <tr><td>Divisão</td><td class="num">Margem por dia</td><td class="num">Por mês (30 dias)</td><td class="num">× 1 lote só</td><td></td></tr>
    ${r.opcoes.map((o) => {
      const dif = um && o.ok ? o.margemDia - um.margemDia : null;
      return `<tr class="${o.total === escolhida ? "escolhida" : ""}">
        <td><button type="button" class="link" data-sug-opcao="${o.total}">${o.total} lote${o.total > 1 ? "s" : ""}${o === r.melhor ? " ⭐" : ""}</button>
          <span class="animal-cat sug-nomes">${o.lotes.map((l) => `${escapar(l.nome)} (${l.n})`).join(" · ")}</span></td>
        <td class="num">${o.ok ? reais(o.margemDia) : "sem dieta"}</td><td class="num">${o.ok ? reais(o.margemMes) : "-"}</td>
        <td class="num">${dif == null || o.total === 1 ? "-" : `<span class="${dif < 0 ? "negativo" : ""}">${dif > 0 ? "+" : ""}${reais(dif)}/dia</span>`}</td>
        <td>${o === r.melhor ? "maior margem" : ""}</td></tr>`;
    }).join("")}
  </table></div>`);
  if (r.melhor && r.ganhoDia != null) {
    partes.push(r.ganhoDia >= 1
      ? `<p class="aviso ok">⭐ Com <b>${r.melhor.total} lotes</b> a margem sobre a alimentação sobe <b>${reais(r.ganhoDia)} por dia</b> (≈ ${reais(r.ganhoDia * 30)} por mês) em relação a 1 lote só.</p>`
      : `<p class="aviso">Dividir em lotes quase não muda a margem: pode manter 1 lote.</p>`);
  }

  const op = r.opcoes.find((o) => o.total === escolhida);
  if (op) partes.push(desenharOpcao(op));
  partes.push(`<details class="pastos-mais"><summary>Como a conta é feita</summary><ul class="lista-alertas">
    <li>Leite de cada vaca = a última pesagem dos últimos 30 dias (total do dia).</li>
    <li>Lotes cortados pelo leite, com a produção mais parecida possível dentro de cada lote. Recém-paridas (DEL até 21) e primíparas ganham lote próprio quando há o mínimo; recém-parida sem lote próprio vai para o lote alto; fim de lactação (DEL acima de 250 ou parto em até 120 dias) vai para o baixo.</li>
    <li>Leite alvo da dieta = média do lote + fator × desvio padrão (alto 1; médio e primíparas 0,75; baixo 0,5), nunca acima da maior vaca do lote.</li>
    <li>Margem = leite × ${reais(r.preco)}/L − custo da dieta. Cada vaca dá o menor entre o leite dela e o que a dieta sustenta; todas comem a dieta do lote.</li>
    <li>Gordura do leite 3,5% e proteína 3,2% (sem análise); peso = média das vacas pesadas do lote quando há 3 ou mais, senão ${r.pesoPadrao ? `${n(r.pesoPadrao, 0)} kg (média das vacas em lactação)` : "sem peso"}; limites da dieta padrão (FDN, volumoso, gordura).</li>
    <li>É uma sugestão: confira com o técnico, principalmente a dieta das recém-paridas.</li>
  </ul></details>`);
  alvo.innerHTML = partes.join("");
}

function desenharOpcao(op) {
  const blocos = op.lotes.map((l) => {
    const s = l.sugestao;
    const cab = `<p><b>${escapar(l.nome)}</b> · ${l.n} vaca${l.n > 1 ? "s" : ""} · leite ${n(l.media)} L (DP ${n(l.dp)}, CV ${n(l.cv, 0)}%) · DEL ${n(l.delMedio, 0)}
      · ${l.primiparas} primípara${l.primiparas === 1 ? "" : "s"} · peso ${l.pesoMedio ? `${n(l.pesoMedio, 0)} kg (${l.pesados} pesadas)` : `médio da fazenda${l.pesados ? ` (só ${l.pesados} pesada${l.pesados > 1 ? "s" : ""} no lote)` : ""}`}
      · alvo ${n(l.alvo)} L</p>`;
    let dieta;
    if (!s.ok) {
      dieta = `<p class="aviso atencao">❌ ${escapar(s.erro)}${s.causas?.length ? `: ${s.causas.map(escapar).join("; ")}` : ""}.</p>`;
    } else {
      const itens = s.dieta.itens.filter((it) => it.kgMs > 0.0005);
      dieta = `<p class="animal-cat">🥗 Dieta: sustenta <b>${n(s.litros)} L</b>/vaca${s.cortouLeite ? " (menos que o alvo: dar mais não paga)" : ""}
        · custo ${reais(s.custoVaca)}/vaca/dia · ${reais(s.custoLitro)} por litro · margem <b>${reais(s.margemVaca)}/vaca/dia</b> (${reais(s.margemLote)} o lote)
        ${s.dieta.atende ? "" : ` · <span class="animal-alerta">⚠️ não atende tudo</span>`}</p>
        <div class="tabela-rolagem"><table class="tabela-dre"><tr><td>Alimento</td><td class="num">kg MN/vaca</td><td class="num">kg MN do lote</td><td class="num">% da MS</td></tr>
          ${itens.map((it) => `<tr><td>${escapar(it.alimento.nome)}</td><td class="num">${n(it.kgMn, 2)}</td><td class="num">${n(it.kgMn * l.n, 1)}</td><td class="num">${n(it.pctMs, 1)}%</td></tr>`).join("")}
        </table></div>`;
    }
    const vacas = [...l.vacas].sort((a, b) => b.leite - a.leite).map((v) => {
      const marcas = [v.recem ? "🍼 recém-parida" : "", v.primipara ? "1ª cria" : "", v.fim ? "fim da lactação" : "", v.carencia ? "💊 carência" : ""].filter(Boolean);
      return `<tr><td>${escapar(v.rotulo)}${marcas.length ? ` <span class="animal-cat">${marcas.join(" · ")}</span>` : ""}</td><td class="num">${n(v.leite)}</td>
        <td class="num">${v.del ?? "-"}</td><td>${v.lote ? escapar(v.lote.nome) : "sem lote"}</td></tr>`;
    }).join("");
    return `<div class="pastos-form sug-lote">${cab}${dieta}
      ${l.avisos.length ? `<ul class="lista-alertas">${l.avisos.map((a) => `<li>⚠️ ${escapar(a)}</li>`).join("")}</ul>` : ""}
      <details class="pastos-mais"><summary>As ${l.n} vacas</summary><div class="tabela-rolagem"><table class="tabela-dre">
        <tr><td>Vaca</td><td class="num">Leite (L)</td><td class="num">DEL</td><td>Lote hoje</td></tr>${vacas}</table></div></details></div>`;
  }).join("");
  return `<h4 class="analise-titulo">${op.total} lote${op.total > 1 ? "s" : ""}${op.ok ? ` · margem ${reais(op.margemDia)} por dia` : ""}</h4>
    ${op.avisos.length ? `<ul class="lista-alertas">${op.avisos.map((a) => `<li>${escapar(a)}</li>`).join("")}</ul>` : ""}
    ${blocos}
    <p class="animal-cat">Kg de matéria natural (MN) = como vai ao cocho. Conferir a sobra no cocho nos primeiros dias.</p>
    ${op.ok && copias?.dietas?.valor?.pode_registrar ? `<div class="sug-aplicar">
      <p class="animal-cat">✅ <b>Aplicar</b> = hoje, cada lote acima passa a existir (usa o lote ativo de mesmo nome ou cria um novo), as vacas vão para ele e a dieta dele é salva (a dieta em uso do lote fecha hoje). Tudo de uma vez; funciona sem internet.</p>
      <button type="button" class="primario" data-sug-aplicar="${op.total}">✅ Aplicar esta divisão</button></div>` : ""}`;
}

// ---------- ✅ Aplicar (script 114: operação lotes_aplicar, pela fila) ----------
const r1 = (v) => Math.round(v * 10) / 10;

function pacoteDieta(l, preco) {
  const s = l.sugestao;
  const ex = s.exigencia;
  return {
    categoria: "lactacao", nome: `Sugestão: ${l.nome}`, modo: "formulada",
    animal: s.entrada, limites: LIMITES_PADRAO,
    exigencia: Object.fromEntries(GUARDAR_EXIGENCIA.filter((k) => ex[k] !== undefined).map((k) => [k, ex[k]])),
    oferta: s.dieta.oferta,
    conferencia: s.dieta.conferencia.map(({ nome, unidade, oferta, alvo, minimo, tipo, ok }) => ({ nome, unidade, oferta, alvo, minimo, tipo, ok })),
    atende: s.dieta.atende,
    leite_previsto_kg: r1(s.leiteKg), preco_leite: preco,
    observacoes: `Sugestão de lotes do app: ${l.n} vacas, leite médio ${n(l.media)} L (DP ${n(l.dp)}), alvo ${n(l.alvo)} L, a dieta sustenta ${n(s.litros)} L.`,
    itens: s.dieta.itens.filter((it) => it.kgMs > 0.0005)
      .map((it) => ({ alimento_id: Number(it.alimento.id), kg_mn: Math.round(it.kgMn * 1000) / 1000, preco_kg_mn: null })),
  };
}

async function aplicar(botao) {
  const r = resultado;
  const op = r?.opcoes.find((o) => o.total === Number(botao.dataset.sugAplicar));
  if (!op?.ok) return;
  const nomesAtivos = new Set((copias.pastos?.valor?.lotes || []).map((l) => String(l.nome).toLowerCase()));
  const novos = op.lotes.filter((l) => !nomesAtivos.has(l.nome.toLowerCase())).map((l) => l.nome);
  const mudam = op.lotes.reduce((t, l) => t + l.vacas.filter((v) => v.lote?.nome !== l.nome).length, 0);
  const texto = [`Aplicar a divisão em ${op.total} lote${op.total > 1 ? "s" : ""} hoje?`, "",
    ...op.lotes.map((l) => `• ${l.nome}: ${l.n} vaca${l.n > 1 ? "s" : ""}, dieta de ${n(l.sugestao.litros)} L`),
    "", novos.length ? `Lotes novos: ${novos.join(", ")}.` : "Usa lotes que já existem.",
    `${mudam} vaca${mudam === 1 ? "" : "s"} muda${mudam === 1 ? "" : "m"} de lote.`].join("\n");
  if (!confirm(texto)) return;
  const dados = {
    data: r.hoje,
    lotes: op.lotes.map((l) => ({ nome: l.nome, animais: l.vacas.map((v) => v.id), dieta: pacoteDieta(l, r.preco) })),
  };
  await lancar(h.fazenda(), "lotes_aplicar", dados,
    `🧮 Lotes de alimentação: ${op.lotes.map((l) => `${l.nome} (${l.n})`).join(", ")}`);
  const ok = $("okSugestao");
  ok.textContent = navigator.onLine ? "Na fila: enviando... O resultado aparece no 🔄 Sincronização." : "📴 Guardado no aparelho: sobe quando a internet voltar.";
  ok.hidden = false;
  await h.depoisDeLancar();
}
