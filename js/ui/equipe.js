// Equipe da fazenda (script 131): quem participa e com qual papel.
// O dono convida e tira qualquer papel; o gerente só funcionário. A pessoa convidada ACEITA no
// app (📨 Convites para você, na tela da fazenda): quem ainda não tem conta cria a conta com o
// celular do convite. O acesso pode ter prazo. Todo membro vê nome e papel dos colegas (nunca o
// celular). Vai direto ao banco, sem fila (precisa de internet); sem internet mostra a última cópia.
import { $, escapar, avisoPerto, limparAvisos } from "./comum.js";
import { chamar } from "../fazenda/api.js";
import { guardar, ler } from "../fazenda/local.js";
import { umDeCadaVez } from "../fazenda/trava.js";

const PAPEIS = {
  dono: "Dono",
  gerente: "Gerente",
  funcionario: "Funcionário",
  tecnico_zootecnico: "Técnico zootécnico",
  tecnico_financeiro_gerencial: "Técnico financeiro/gerencial",
};
const SITUACAO = { aceito: "✅ aceito", recusado: "✋ recusado", cancelado: "🚫 cancelado", vencido: "⌛ vencido" };

let h = null;            // { depoisDeMudar }
let fazendaAtual = null;
let dados = null;        // a última resposta do equipe_app
let buscadoEm = 0;

const dataBr = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const quando = (iso) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const podePapel = (papel) => !!dados && (dados.pode_tudo || (dados.pode_funcionario && papel === "funcionario"));

// ---------- 📨 Convites para você (na tela da fazenda) ----------
export async function buscarConvites() {
  const caixa = $("fazendaConvites");
  if (!caixa || !navigator.onLine) return;
  try {
    const lista = await chamar("meus_convites", {});
    if (!lista?.length) {
      caixa.hidden = true;
      caixa.innerHTML = "";
      return;
    }
    caixa.hidden = false;
    caixa.innerHTML = `<strong>📨 Convites para você</strong>` + lista.map((c) => `
      <div class="animal convite-recebido">
        <span><b>${escapar(c.convidado_por || "Alguém")}</b> convidou você para ser <b>${escapar(c.nome_papel)}</b>
          da <b>${escapar(c.fazenda)}</b>${c.municipio ? ` (${escapar(c.municipio)}${c.uf ? `/${escapar(c.uf)}` : ""})` : ""}${c.acesso_ate ? `, até ${dataBr(c.acesso_ate)}` : ""}.</span>
        <span class="animal-cat">O convite vale até ${dataBr(c.vence_em)}.</span>
        <div class="san-botoes">
          <button type="button" class="primario" data-convite-aceitar="${c.id}">Aceitar</button>
          <button type="button" class="link" data-convite-recusar="${c.id}">Recusar</button>
        </div>
      </div>`).join("");
  } catch {
    // sem internet ou erro passageiro: tenta na próxima vez
  }
}

async function responder(botao, id, aceitar) {
  if (!aceitar && !confirm("Recusar este convite? Para entrar depois, a pessoa precisa convidar você de novo.")) return;
  if (!navigator.onLine) return avisoPerto(botao, "📴 Sem internet: responder o convite precisa de internet.");
  try {
    const texto = await chamar("responder_convite_fazenda", { p_id: Number(id), p_aceitar: aceitar });
    await buscarConvites();
    await h?.depoisDeMudar?.();
    const caixa = $("fazendaConvites");
    caixa.hidden = false;
    caixa.insertAdjacentHTML("beforeend", `<p class="aviso ok">${escapar(texto)}</p>`);
  } catch (erro) {
    avisoPerto(botao, erro.message);
  }
}

// ---------- 👥 Equipe da fazenda ----------
export async function mostrarEquipe(fazenda, forcar = false) {
  const cartao = $("fazendaEquipe");
  if (!cartao) return;
  cartao.hidden = fazenda == null;
  if (fazenda == null) return;
  const outra = fazenda !== fazendaAtual;
  fazendaAtual = fazenda;
  if (outra) {
    dados = (await ler(fazenda, "equipe").catch(() => null))?.valor || null;
    desenhar(navigator.onLine ? "" : "offline");
  }
  if (!navigator.onLine) return desenhar("offline");
  if (!forcar && !outra && Date.now() - buscadoEm < 60000) return;
  try {
    const r = await chamar("equipe_app", { p_fazenda_id: fazenda });
    if (fazendaAtual !== fazenda) return;
    dados = r;
    buscadoEm = Date.now();
    await guardar(fazenda, "equipe", r).catch(() => {});
    desenhar("");
  } catch (erro) {
    if (fazendaAtual === fazenda) desenhar(erro.semInternet ? "offline" : erro.message);
  }
}

function desenhar(problema) {
  const sit = $("equipeSituacao");
  const online = !problema;
  sit.textContent = problema === "offline"
    ? "📴 Sem internet: mostrando a última lista guardada (para convidar ou mudar, precisa de internet)."
    : problema || "";
  if (!dados) {
    $("equipeLista").innerHTML = problema ? "" : `<p class="login-texto">Carregando...</p>`;
    $("btnEquipeConvidar").hidden = true;
    $("equipeConvites").innerHTML = "";
    $("equipeAnteriores").innerHTML = "";
    $("equipeAlteracoes").innerHTML = "";
    return;
  }
  const gere = dados.pode_tudo || dados.pode_funcionario;
  $("btnEquipeConvidar").hidden = !gere || !online || !$("formConvite").hidden;

  // uma pessoa por bloco, com os papéis dela
  const pessoas = new Map();
  for (const m of dados.membros || []) {
    if (!pessoas.has(m.perfil_id)) pessoas.set(m.perfil_id, { nome: m.nome, papeis: [] });
    pessoas.get(m.perfil_id).papeis.push(m);
  }
  $("equipeLista").innerHTML = [...pessoas.entries()].map(([id, p]) => `
    <div class="animal">
      <div class="animal-linha"><strong>${escapar(p.nome)}${id === dados.eu ? " (você)" : ""}</strong>
        ${id === dados.titular ? `<span class="animal-cat">👑 titular (responde pela assinatura)</span>` : ""}</div>
      ${p.papeis.map((m) => {
        const minha = id === dados.eu;
        const gerir = podePapel(m.papel);
        return `<div class="equipe-papel" data-membro="${m.id}">
          <span><b>${escapar(PAPEIS[m.papel] || m.nome_papel)}</b> · desde ${dataBr(m.desde)}${m.ate ? ` · <b>até ${dataBr(m.ate)}</b>` : ""}${m.liberado_por ? ` · convidado por ${escapar(m.liberado_por)}` : ""}</span>
          ${online && (gerir || minha) ? `<div class="san-botoes">
            ${gerir && m.papel !== "dono" ? `<button type="button" class="link" data-equipe-prazo="${m.id}">Prazo</button>` : ""}
            <button type="button" class="link" data-equipe-encerrar="${m.id}">${minha && !gerir ? "Sair desta fazenda" : "Encerrar"}</button>
          </div>` : ""}
        </div>`;
      }).join("")}
    </div>`).join("") || `<p class="login-texto">Ninguém na equipe.</p>`;

  // convites (só quem convida vê)
  const convites = dados.convites || [];
  const esperando = convites.filter((c) => c.situacao === "esperando");
  const outros = convites.filter((c) => c.situacao !== "esperando");
  $("equipeConvites").innerHTML = !gere ? "" : `
    ${esperando.length ? `<h3 class="secao">Convites esperando (${esperando.length})</h3>` + esperando.map((c) => `
      <div class="animal">
        <span>📨 <b>${escapar(c.celular)}</b> como ${escapar(PAPEIS[c.papel] || c.nome_papel)}${c.ate ? ` até ${dataBr(c.ate)}` : ""}</span>
        <span class="animal-cat">Feito por ${escapar(c.convidado_por || "")} em ${quando(c.criado_em)}; vale até ${dataBr(c.vence_em)}.</span>
        ${online && podePapel(c.papel) ? `<div class="san-botoes"><button type="button" class="link" data-convite-cancelar="${c.id}">Cancelar o convite</button></div>` : ""}
      </div>`).join("") : ""}
    ${outros.length ? `<details class="manejo"><summary>Convites dos últimos 90 dias (${outros.length})</summary>${outros.map((c) =>
      `<p class="login-texto">${escapar(c.celular)} como ${escapar(PAPEIS[c.papel] || c.nome_papel)}, convidado por ${escapar(c.convidado_por || "?")} em ${quando(c.criado_em)}: ${SITUACAO[c.situacao] || escapar(c.situacao)}${c.cancelado_por || c.quem_respondeu ? ` por ${escapar(c.cancelado_por || c.quem_respondeu)}` : ""}${c.respondido_em ? ` em ${quando(c.respondido_em)}` : c.situacao === "vencido" ? ` em ${dataBr(c.vence_em)}` : ""}${c.motivo ? ` (${escapar(c.motivo)})` : ""}</p>`).join("")}</details>` : ""}`;

  const alt = dados.alteracoes || [];
  const prazoTxt = (d) => (d ? dataBr(d) : "sem prazo");
  $("equipeAlteracoes").innerHTML = !gere || !alt.length ? "" :
    `<details class="manejo"><summary>Mudanças de prazo (${alt.length})</summary>${alt.map((a) =>
      `<p class="login-texto"><b>${escapar(a.nome)}</b>, ${escapar(PAPEIS[a.papel] || a.nome_papel)}: de ${prazoTxt(a.antes)} para ${prazoTxt(a.depois)}, por ${escapar(a.quem || "?")} em ${quando(a.feita_em)}: ${escapar(a.motivo || "")}</p>`).join("")}</details>`;

  const ant = dados.anteriores || [];
  $("equipeAnteriores").innerHTML = !gere || !ant.length ? "" :
    `<details class="manejo"><summary>Já saíram (${ant.length})</summary>${ant.map((a) =>
      `<p class="login-texto"><b>${escapar(a.nome)}</b>, ${escapar(PAPEIS[a.papel] || a.nome_papel)}: ${dataBr(a.desde)} a ${dataBr(a.ate)}${a.liberado_por ? ` (convidado por ${escapar(a.liberado_por)})` : ""}. Encerrado${a.encerrado_por ? ` por ${escapar(a.encerrado_por)}` : " pelo sistema"}${a.encerrado_em ? ` em ${quando(a.encerrado_em)}` : ""}${a.motivo ? `: ${escapar(a.motivo)}` : ""}</p>`).join("")}</details>`;
}

function abrirConvite(sim) {
  const f = $("formConvite");
  f.hidden = !sim;
  limparAvisos(f);
  if (!sim) return desenhar(navigator.onLine ? "" : "offline");
  f.reset();
  const papeis = Object.entries(PAPEIS).filter(([p]) => podePapel(p));
  f.elements.papel.innerHTML = papeis.map(([p, n]) => `<option value="${p}"${p === "funcionario" ? " selected" : ""}>${n}</option>`).join("");
  f.elements.ate.min = hoje();
  ajustarPrazoConvite();
  $("btnEquipeConvidar").hidden = true;
  f.elements.celular.focus();
}
function ajustarPrazoConvite() {
  const f = $("formConvite");
  const dono = f.elements.papel.value === "dono";
  f.querySelector("[data-convite-ate]").hidden = dono;
  if (dono) f.elements.ate.value = "";
}

function abrirPrazo(id) {
  const linha = $("equipeLista").querySelector(`[data-membro="${id}"]`);
  if (!linha || linha.querySelector("form")) return;
  const m = (dados.membros || []).find((x) => x.id === Number(id));
  linha.insertAdjacentHTML("beforeend", `
    <form class="pastos-form" data-prazo-form="${id}" novalidate>
      <label class="campo"><span>Acesso até (vazio = sem prazo)</span><input name="ate" type="date" min="${hoje()}" value="${m?.ate || ""}"></label>
      <label class="campo"><span>Motivo</span><input name="motivo" type="text" maxlength="200" autocomplete="off"></label>
      <button type="submit" class="primario">Salvar o prazo</button>
      <button type="button" class="link" data-prazo-cancelar>Cancelar</button>
    </form>`);
  linha.querySelector("form").elements.ate.focus();
}

export function ligarEquipe(ganchos) {
  h = ganchos;

  $("fazendaConvites").addEventListener("click", (e) => {
    const a = e.target.closest("[data-convite-aceitar]");
    const r = e.target.closest("[data-convite-recusar]");
    if (a) responder(a, a.dataset.conviteAceitar, true);
    if (r) responder(r, r.dataset.conviteRecusar, false);
  });

  $("btnEquipeConvidar").addEventListener("click", () => abrirConvite(true));
  $("btnConviteCancelar").addEventListener("click", () => abrirConvite(false));
  $("formConvite").elements.papel.addEventListener("change", ajustarPrazoConvite);

  $("formConvite").addEventListener("submit", umDeCadaVez(async (e) => {
    e.preventDefault();
    const f = e.target;
    const el = f.elements;
    const botao = f.querySelector('button[type="submit"]');
    limparAvisos(f);
    const digitos = el.celular.value.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
    if (digitos.length < 10 || digitos.length > 11) {
      return avisoPerto(el.celular, "Digite o celular com o DDD, ex.: (62) 99999-0000.", { area: f });
    }
    if (el.ate.value && el.ate.value < hoje()) {
      return avisoPerto(el.ate, "O fim do acesso não pode ser antes de hoje.", { area: f });
    }
    if (!navigator.onLine) return avisoPerto(botao, "📴 Sem internet: convidar precisa de internet.", { area: f });
    try {
      const r = await chamar("dar_papel_fazenda", { p_fazenda_id: fazendaAtual,
        p_dados: { celular: digitos, papel: el.papel.value, acesso_ate: el.ate.value || null } });
      abrirConvite(false);
      await mostrarEquipe(fazendaAtual, true);
      $("equipeSituacao").textContent = r.texto;
    } catch (erro) {
      avisoPerto(botao, erro.semInternet ? "📴 Sem internet: tente de novo quando voltar." : erro.message, { area: f });
    }
  }));

  $("fazendaEquipe").addEventListener("click", async (e) => {
    const prazo = e.target.closest("[data-equipe-prazo]");
    const enc = e.target.closest("[data-equipe-encerrar]");
    const canc = e.target.closest("[data-convite-cancelar]");
    const cancPrazo = e.target.closest("[data-prazo-cancelar]");
    if (prazo) return abrirPrazo(prazo.dataset.equipePrazo);
    if (cancPrazo) return cancPrazo.closest("form").remove();
    if (enc) {
      const m = (dados.membros || []).find((x) => x.id === Number(enc.dataset.equipeEncerrar));
      if (!m) return;
      const minha = m.perfil_id === dados.eu;
      const motivo = prompt(minha
        ? `Sair desta fazenda como ${PAPEIS[m.papel]}?\nVocê deixa de ver e de lançar com este papel. Para voltar, alguém precisa convidar você de novo.\n\nMotivo:`
        : `Encerrar o acesso de ${m.nome} como ${PAPEIS[m.papel]}?\nA pessoa deixa de ver e de lançar com este papel agora. Fica no histórico.\n\nMotivo:`);
      if (motivo == null) return;
      if (!motivo.trim()) return avisoPerto(enc, "Diga o motivo.");
      if (!navigator.onLine) return avisoPerto(enc, "📴 Sem internet: precisa de internet.");
      try {
        const texto = await chamar("encerrar_papel_fazenda", { p_id: m.id, p_motivo: motivo.trim() });
        await mostrarEquipe(fazendaAtual, true);
        $("equipeSituacao").textContent = texto;
        if (minha) await h?.depoisDeMudar?.();
      } catch (erro) {
        avisoPerto(enc, erro.message);
      }
      return;
    }
    if (canc) {
      const motivo = prompt("Cancelar este convite?\n\nMotivo:");
      if (motivo == null) return;
      if (!motivo.trim()) return avisoPerto(canc, "Diga o motivo.");
      if (!navigator.onLine) return avisoPerto(canc, "📴 Sem internet: precisa de internet.");
      try {
        const texto = await chamar("cancelar_convite_fazenda", { p_id: Number(canc.dataset.conviteCancelar), p_motivo: motivo.trim() });
        await mostrarEquipe(fazendaAtual, true);
        $("equipeSituacao").textContent = texto;
      } catch (erro) {
        avisoPerto(canc, erro.message);
      }
    }
  });

  // o formulário do prazo nasce dentro da lista (um por papel): ouvido pelo cartão
  const salvarPrazo = umDeCadaVez(async (e) => {
    const f = e.target;
    e.preventDefault();
    const el = f.elements;
    const botao = f.querySelector('button[type="submit"]');
    limparAvisos(f);
    if (el.ate.value && el.ate.value < hoje()) {
      return avisoPerto(el.ate, "O fim do acesso não pode ser antes de hoje (para tirar agora, use Encerrar).", { area: f });
    }
    if (!el.motivo.value.trim()) return avisoPerto(el.motivo, "Diga o motivo.", { area: f });
    if (!navigator.onLine) return avisoPerto(botao, "📴 Sem internet: precisa de internet.", { area: f });
    try {
      const texto = await chamar("prazo_papel_fazenda", { p_id: Number(f.dataset.prazoForm),
        p_acesso_ate: el.ate.value || null, p_motivo: el.motivo.value.trim() });
      await mostrarEquipe(fazendaAtual, true);
      $("equipeSituacao").textContent = texto;
    } catch (erro) {
      avisoPerto(botao, erro.message, { area: f });
    }
  });
  $("fazendaEquipe").addEventListener("submit", (e) => {
    if (e.target.matches("[data-prazo-form]")) salvarPrazo(e);
  });
}
