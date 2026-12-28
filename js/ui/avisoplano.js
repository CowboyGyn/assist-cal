// 📲 Aviso semanal do Planejado × executado pelo WhatsApp (script 115).
// Fica no fim do cartão 📊 Planejado × executado. O DONO (ou o admin) escolhe quem recebe, entre
// quem já vê o financeiro da fazenda (dono, gerente, técnico financeiro) e tem celular cadastrado.
// O robô manda na segunda-feira de manhã, só se houver alerta. Ver = cópia do aparelho
// (assunto "planejamento"); salvar vai direto ao banco, sem fila (precisa de internet).
import { $, escapar, avisoPerto, limparAvisos } from "./comum.js";
import { chamar } from "../fazenda/api.js";
import { umDeCadaVez } from "../fazenda/trava.js";

let h = null;
let dados = null;   // avisos_app

const PAPEIS = { dono: "dono", gerente: "gerente", tecnico_financeiro_gerencial: "técnico financeiro" };
const SITUACAO = { enviado: "✅ enviado", sem_alerta: "😌 sem alerta (não mandou)", falhou: "❌ não conseguiu mandar" };
const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");

export function desenharAvisoPlano(planejamento) {
  if (!h) return;
  const area = $("planoExecAviso");
  dados = planejamento?.valor?.avisos || null;
  if (!dados?.financeiro) { area.innerHTML = ""; return; }
  const escolhidos = new Set(dados.escolhidos || []);
  const pode = Boolean(dados.pode_escolher);
  const candidatos = dados.candidatos || [];
  const envios = dados.envios || [];
  const linhas = candidatos.map((c) => {
    const papeis = (c.papeis || []).map((p) => PAPEIS[p] || p).join(", ");
    const sem = !c.tem_celular;
    return `<label class="aviso-plano-pessoa">
        <input type="checkbox" value="${escapar(c.perfil_id)}" ${escolhidos.has(c.perfil_id) ? "checked" : ""}
          ${pode && !sem ? "" : "disabled"}>
        <span><b>${escapar(c.nome || "(sem nome)")}</b> · ${escapar(papeis)}${sem ? ' · <span class="negativo">sem celular cadastrado</span>' : ""}</span>
      </label>`;
  }).join("");
  const quem = candidatos.filter((c) => escolhidos.has(c.perfil_id)).map((c) => escapar(c.nome)).join(", ");
  area.innerHTML = `<details class="aviso-plano" ${escolhidos.size ? "" : "open"}>
      <summary>📲 Aviso semanal no WhatsApp · ${escolhidos.size ? `recebem: ${quem}` : "ninguém recebe ainda"}</summary>
      <p class="login-texto">Toda <b>segunda-feira de manhã</b> o robô manda pelo WhatsApp os alertas do 📊 Planejado × executado do ano (por competência). <b>Só manda se houver alerta.</b> Só pode receber quem já vê o financeiro da fazenda (dono, gerente ou técnico financeiro) e tem celular cadastrado.</p>
      ${candidatos.length ? `<div class="aviso-plano-lista">${linhas}</div>` : `<p class="aviso">Ninguém desta fazenda vê o financeiro.</p>`}
      ${pode
        ? `<button type="button" id="btnAvisoPlano" class="primario aviso-plano-salvar">💾 Salvar quem recebe</button>
           <p id="okAvisoPlano" class="aviso ok" hidden></p>`
        : `<p class="login-texto">Só o dono da fazenda escolhe quem recebe.</p>`}
      ${envios.length ? `<p class="login-texto"><b>Últimas semanas:</b></p>
        <div class="tabela-rolagem"><table class="tabela-dre"><tbody>
          <tr><td>Semana de</td><td>Pessoa</td><td>O que aconteceu</td><td class="num">Alertas</td></tr>
          ${envios.map((e) => `<tr><td>${dataBr(e.semana)}</td><td>${escapar(e.nome || "")}</td>
            <td>${SITUACAO[e.situacao] || escapar(e.situacao)}</td><td class="num">${Number(e.alertas) || 0}</td></tr>`).join("")}
        </tbody></table></div>` : ""}
    </details>`;
}

export function ligarAvisoPlano(ajudantes) {
  h = ajudantes;
  $("planoExecAviso").addEventListener("click", umDeCadaVez(async (ev) => {
    const botao = ev.target.closest("#btnAvisoPlano");
    if (!botao) return;
    const area = $("planoExecAviso");
    limparAvisos(area);
    $("okAvisoPlano").hidden = true;
    if (!navigator.onLine) return avisoPerto(botao, "📴 Precisa de internet para salvar quem recebe.", { area });
    const perfis = [...area.querySelectorAll(".aviso-plano-lista input:checked")].map((x) => x.value);
    botao.disabled = true;
    try {
      await chamar("definir_avisos_plano", { p_fazenda_id: h.fazenda(), p_perfis: perfis });
    } catch (erro) {
      botao.disabled = false;
      return avisoPerto(botao, `❌ ${erro.message || erro}`, { area });
    }
    await h.depoisDeMudar();
    const ok = $("okAvisoPlano");
    if (ok) {
      ok.textContent = perfis.length ? `✅ Salvo: ${perfis.length} pessoa(s) recebe(m) o aviso.` : "✅ Salvo: ninguém recebe o aviso.";
      ok.hidden = false;
    }
  }));
}
