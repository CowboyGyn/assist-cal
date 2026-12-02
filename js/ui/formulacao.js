// Módulo "Formulação de dieta": dieta de lucro máximo (lactação), de maior sobra pelo valor do
// ganho (novilha) ou de menor custo (vaca seca), com os alimentos e preços da fazenda.
import { REFERENCIAS, CATEGORIAS } from "../calc/exigencia.js";
import {
  formular,
  avaliarDieta,
  ALIMENTOS_NASEM,
  LIMITES_PADRAO,
  CAMPOS_ALIMENTO,
  TIPOS,
  KG_POR_LITRO,
  PISO_LEITE,
  CMS_MIN,
} from "../calc/formulacao.js";
import {
  $,
  fmt,
  numero,
  escapar,
  cabecalhoRelatorio,
  premissasRelatorio,
  rodapeRelatorio,
  botaoPdf,
  ativarPdf,
  avisarUso,
  salvarFormulario,
  restaurarFormulario,
  esquecerFormulario,
} from "./comum.js";

const CHAVE_STORAGE = "ateg-cal:formulacao";
const CHAVE_ALIMENTOS = "ateg-cal:formulacao-alimentos";
const CAMPOS_ANIMAL = ["pesoKg", "leiteKg", "gorduraPct", "proteinaLeitePct", "del", "ecc", "ganhoKg", "pesoAdultoKg",
  "variacaoPesoKg", "diasGestacao", "caminhadaKm", "fdnPct", "cmsKg"];
const CAMPOS_LIMITES = ["fdnMinPct", "fdnForragemMinPct", "concentradoMaxPct", "eeMaxPct", "fdnMaxPctPv"];
// Campos editáveis de cada alimento, na ordem do formulário (além do nome e do tipo).
const CAMPOS_EDICAO = [
  ["msPct", "MS (% MN)"], ["pbPct", "PB (%)"], ["ndtPct", "NDT (%)"], ["fdnPct", "FDN (%)"], ["eePct", "EE (%)"],
  ["caPct", "Ca (%)"], ["pPct", "P (%)"], ["minPct", "Mínimo (% MS)"], ["maxPct", "Máximo (% MS)"],
];

const form = $("formFormulacao");
const erro = $("erroFormulacao");
const resultado = $("resultadoFormulacao");
const lista = $("listaAlimentosFd");

const categoriaAtual = () => form.elements.categoria.value;
const fmtR = (v) => `R$ ${fmt(v, 2)}`;
const pct = (v, casas = 1) => `${fmt(v, casas)}%`;
const valorTexto = (v) => (v === null || v === undefined ? "" : String(v).replace(".", ","));
// Valor de <input type="number">: sempre com ponto (com vírgula o campo aparece vazio).
const valorCampo = (v) => (v === null || v === undefined ? "" : String(v));

// ---------- Alimentos (guardados no aparelho) ----------

const biblioteca = new Map(ALIMENTOS_NASEM.map((a) => [a.id, a]));
let alimentos = carregarAlimentos();

// Junta o que está guardado com a lista da NASEM: alimento novo na lista aparece sem apagar nada.
function carregarAlimentos() {
  let guardados = [];
  try {
    const dados = JSON.parse(localStorage.getItem(CHAVE_ALIMENTOS));
    if (dados && Array.isArray(dados.alimentos)) guardados = dados.alimentos;
  } catch {
    guardados = [];
  }
  const porId = new Map(guardados.filter((a) => a && typeof a.id === "string").map((a) => [a.id, a]));
  const resultadoLista = ALIMENTOS_NASEM.map((a) => ({ usar: false, precoKgMn: null, ...a, ...limparGuardado(porId.get(a.id)),
    id: a.id, fonte: a.fonte, proprio: false }));
  for (const g of guardados) {
    if (g && g.proprio && typeof g.id === "string") resultadoLista.push({ ...limparGuardado(g), id: g.id, proprio: true });
  }
  return resultadoLista;
}

// Só os campos conhecidos, com os tipos certos (o armazenamento pode ter sido alterado).
function limparGuardado(g) {
  if (!g || typeof g !== "object") return {};
  const limpo = {};
  for (const [campo] of CAMPOS_EDICAO) if (typeof g[campo] === "number" || g[campo] === null) limpo[campo] = g[campo];
  if (typeof g.precoKgMn === "number" || g.precoKgMn === null) limpo.precoKgMn = g.precoKgMn;
  if (typeof g.usar === "boolean") limpo.usar = g.usar;
  if (g.proprio) {
    limpo.nome = typeof g.nome === "string" ? g.nome.slice(0, 60) : "Alimento";
    limpo.tipo = TIPOS[g.tipo] ? g.tipo : "concentrado";
  }
  return limpo;
}

function guardarAlimentos() {
  const dados = alimentos.map((a) => {
    const g = { id: a.id, usar: a.usar, precoKgMn: a.precoKgMn };
    for (const [campo] of CAMPOS_EDICAO) g[campo] = a[campo];
    if (a.proprio) Object.assign(g, { proprio: true, nome: a.nome, tipo: a.tipo });
    return g;
  });
  try {
    localStorage.setItem(CHAVE_ALIMENTOS, JSON.stringify({ versao: 1, alimentos: dados }));
  } catch {
    // Sem armazenamento: segue sem lembrar.
  }
}

const resumoComposicao = (a) =>
  `MS ${valorTexto(a.msPct) || "?"}% · PB ${valorTexto(a.pbPct) || "?"}% · NDT ${valorTexto(a.ndtPct) || "?"}%`;

function difereDaNasem(a) {
  const ref = biblioteca.get(a.id);
  return ref && CAMPOS_EDICAO.some(([campo]) => (ref[campo] ?? null) !== (a[campo] ?? null));
}

function htmlAlimento(a) {
  const ref = biblioteca.get(a.id);
  const campos = CAMPOS_EDICAO.map(([campo, rotulo]) => `
    <label class="campo"><span>${rotulo}</span>
      <input data-f="${campo}" type="number" inputmode="decimal" min="0" step="any" value="${valorCampo(a[campo])}"
        placeholder="${campo === "minPct" || campo === "maxPct" ? "Sem limite" : ""}"></label>`).join("");
  const nomeTipo = a.proprio
    ? `<div class="grade">
        <label class="campo"><span>Nome</span><input data-f="nome" type="text" maxlength="60" value="${escapar(a.nome)}"></label>
        <label class="campo"><span>Tipo</span><select data-f="tipo">
          ${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}"${a.tipo === k ? " selected" : ""}>${t.nome}</option>`).join("")}
        </select></label>
      </div>`
    : "";
  const origem = ref
    ? `<p class="nota">NASEM (2021): ${escapar(ref.fonte)}.${ref.nota ? ` ${escapar(ref.nota)}` : ""}${difereDaNasem(a) ? " <b>Valores alterados.</b>" : ""}</p>`
    : `<p class="nota">Alimento cadastrado neste aparelho.</p>`;
  const botao = ref
    ? `<button type="button" class="link" data-acao="restaurar">Voltar aos valores da NASEM</button>`
    : `<button type="button" class="link fd-remover" data-acao="remover">Remover alimento</button>`;
  return `
    <div class="fd-alimento${a.usar ? " usado" : ""}" data-id="${escapar(a.id)}">
      <div class="fd-linha">
        <label class="check fd-usar"><input type="checkbox" data-f="usar"${a.usar ? " checked" : ""}>
          <span><b>${escapar(a.nome)}</b><small>${resumoComposicao(a)}</small></span></label>
        <input data-f="precoKgMn" type="number" inputmode="decimal" min="0" step="0.01" value="${valorCampo(a.precoKgMn)}"
          placeholder="R$/kg" aria-label="Preço de ${escapar(a.nome)} (R$/kg de matéria natural)">
        <button type="button" class="fd-editar" data-acao="editar" aria-expanded="false" aria-label="Editar ${escapar(a.nome)}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg></button>
      </div>
      <div class="fd-detalhe" hidden>
        ${nomeTipo}
        <div class="grade grade-3">${campos}</div>
        ${origem}
        ${botao}
      </div>
    </div>`;
}

function desenharAlimentos(abrirId = null) {
  const grupos = Object.entries(TIPOS).map(([tipo, t]) => {
    const doTipo = alimentos.filter((a) => a.tipo === tipo);
    if (!doTipo.length) return "";
    return `<h4 class="fd-grupo">${t.nome}s</h4>${doTipo.map(htmlAlimento).join("")}`;
  });
  lista.innerHTML = grupos.join("");
  if (abrirId) alternarDetalhe(lista.querySelector(`[data-id="${CSS.escape(abrirId)}"]`), true);
}

function alternarDetalhe(bloco, abrir) {
  if (!bloco) return;
  const detalhe = bloco.querySelector(".fd-detalhe");
  const botao = bloco.querySelector(".fd-editar");
  detalhe.hidden = !abrir;
  botao.setAttribute("aria-expanded", String(abrir));
  if (abrir) bloco.querySelector(".fd-detalhe input")?.focus({ preventScroll: true });
}

const alimentoDo = (el) => {
  const bloco = el.closest(".fd-alimento");
  return bloco ? [bloco, alimentos.find((a) => a.id === bloco.dataset.id)] : [null, null];
};

lista.addEventListener("input", (e) => {
  const [bloco, a] = alimentoDo(e.target);
  const campo = e.target.dataset.f;
  if (!a || !campo) return;
  if (campo === "usar") {
    a.usar = e.target.checked;
    bloco.classList.toggle("usado", a.usar);
  } else if (campo === "nome") {
    a.nome = e.target.value.trim().slice(0, 60) || "Alimento";
    bloco.querySelector(".fd-usar b").textContent = a.nome;
  } else if (campo === "tipo") {
    a.tipo = TIPOS[e.target.value] ? e.target.value : a.tipo;
  } else {
    a[campo] = numero(e.target.value);
    if (campo === "precoKgMn" && a.precoKgMn !== null && !a.usar) {
      a.usar = true; // quem informa o preço quer usar o alimento
      bloco.querySelector('[data-f="usar"]').checked = true;
      bloco.classList.add("usado");
    }
    bloco.querySelector(".fd-usar small").textContent = resumoComposicao(a);
  }
  guardarAlimentos();
});

// O tipo muda o grupo em que o alimento aparece: redesenha ao sair do campo.
lista.addEventListener("change", (e) => {
  if (e.target.dataset.f !== "tipo") return;
  const [, a] = alimentoDo(e.target);
  if (a) desenharAlimentos(a.id);
});

lista.addEventListener("click", (e) => {
  const botao = e.target.closest("[data-acao]");
  if (!botao) return;
  const [bloco, a] = alimentoDo(botao);
  if (!a) return;
  if (botao.dataset.acao === "editar") {
    alternarDetalhe(bloco, bloco.querySelector(".fd-detalhe").hidden);
  } else if (botao.dataset.acao === "restaurar") {
    const ref = biblioteca.get(a.id);
    for (const [campo] of CAMPOS_EDICAO) a[campo] = ref[campo];
    guardarAlimentos();
    desenharAlimentos(a.id);
  } else if (botao.dataset.acao === "remover") {
    if (!window.confirm(`Remover "${a.nome}" deste aparelho?`)) return;
    alimentos = alimentos.filter((x) => x !== a);
    guardarAlimentos();
    desenharAlimentos();
  }
});

$("btnNovoAlimentoFd").addEventListener("click", () => {
  const novo = { id: `p-${Date.now().toString(36)}`, nome: "Alimento novo", tipo: "volumoso", proprio: true, usar: true,
    precoKgMn: null, msPct: null, pbPct: null, ndtPct: null, fdnPct: null, eePct: null, caPct: null, pPct: null,
    minPct: null, maxPct: null };
  alimentos.push(novo);
  guardarAlimentos();
  desenharAlimentos(novo.id);
  lista.querySelector(`[data-id="${novo.id}"] [data-f="nome"]`)?.select();
});

// ---------- Formulário ----------

function entradaAnimal() {
  const entrada = { categoria: categoriaAtual(), primipara: form.elements.primipara.value === "sim" };
  for (const n of CAMPOS_ANIMAL) entrada[n] = numero(form.elements[n].value);
  if (entrada.categoria === "novilha" && entrada.ganhoKg === null) entrada.ganhoKg = REFERENCIAS.novilha.ganhoKg;
  return entrada;
}

function limitesAtuais() {
  const l = {};
  for (const n of CAMPOS_LIMITES) {
    const v = numero(form.elements[n].value);
    l[n] = v === null ? LIMITES_PADRAO[n] : v;
  }
  return l;
}

function atualizarTela() {
  const categoria = categoriaAtual();
  for (const el of form.querySelectorAll("[data-cat]")) el.hidden = !el.dataset.cat.split(" ").includes(categoria);
  const ref = REFERENCIAS[categoria];
  for (const n of CAMPOS_ANIMAL) {
    if (n in ref) form.elements[n].placeholder = valorTexto(ref[n]);
  }
  form.elements.pesoKg.placeholder = "";
  form.elements.cmsKg.placeholder = "Previsto";
  for (const n of CAMPOS_LIMITES) form.elements[n].placeholder = valorTexto(LIMITES_PADRAO[n]);
}

form.addEventListener("change", (e) => {
  if (e.target.name === "categoria") atualizarTela();
});

function mostrarErro(msg) {
  erro.textContent = msg;
  erro.hidden = false;
  resultado.hidden = true;
}

// Último resultado: o ajuste à mão recalcula a partir dele.
let atual = null;

form.addEventListener("submit", (e) => {
  e.preventDefault();
  erro.hidden = true;
  const escolhidos = alimentos.filter((a) => a.usar);
  const semPreco = escolhidos.filter((a) => a.precoKgMn === null);
  if (semPreco.length) {
    mostrarErro(`Informe o preço de: ${semPreco.map((a) => a.nome).join(", ")}.`);
    return;
  }
  const entrada = entradaAnimal();
  const limites = limitesAtuais();
  let r;
  try {
    r = formular({
      entrada,
      precoLeite: numero(form.elements.precoLeite.value),
      valorGanho: numero(form.elements.valorGanho.value),
      alimentos: escolhidos.map((a) => ({ ...a })),
      limites,
    });
  } catch (err) {
    mostrarErro(err.message);
    return;
  }
  salvarFormulario(form, CHAVE_STORAGE);
  if (!r.melhor) {
    const causas = r.potencial.dieta.causas;
    mostrarErro(`Não há dieta que atenda com estes alimentos e limites.${causas.length
      ? ` O que impede: ${causas.join("; ")}.` : " Mais de uma restrição impede ao mesmo tempo."} Acrescente alimentos, mude os limites ou confira os valores.`);
    return;
  }
  avisarUso("formulacao-dieta", "calcular");
  atual = {
    r,
    entrada,
    limites,
    alimentos: r.melhor.dieta.itens.map((it) => it.alimento),
    kgMs: r.melhor.dieta.itens.map((it) => it.kgMs),
    manual: false,
    fazenda: form.elements.fazenda.value.trim(),
    animal: form.elements.animal.value.trim(),
  };
  resultado.innerHTML = `<div id="fdCorpo"></div>${htmlAjuste()}`;
  desenharCorpo();
  resultado.hidden = false;
  resultado.scrollIntoView({ behavior: "smooth", block: "start" });
});

$("btnLimparFormulacao").addEventListener("click", () => {
  form.reset();
  atualizarTela();
  erro.hidden = true;
  resultado.hidden = true;
  resultado.innerHTML = "";
  atual = null;
  esquecerFormulario(CHAVE_STORAGE);
});

// ---------- Resultado ----------

const tabela = (cabecalho, linhas, rodape = "") => `
  <table>
    <thead><tr>${cabecalho.map((c) => `<th>${c}</th>`).join("")}</tr></thead>
    <tbody>${linhas.map((l) => `<tr>${l.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody>
    ${rodape}
  </table>`;

const unidadeNivel = (r) => (r.campo === "leiteKg" ? "kg de leite" : "kg/dia de ganho");
const fmtNivel = (r, v) => (r.campo === "leiteKg" ? fmt(v, 1) : fmt(v, 2));

function descricaoAnimal(ex) {
  const partes = [ex.nome, `${fmt(ex.pesoKg)} kg`];
  if (ex.categoria === "lactacao") partes.push(`${fmt(ex.gorduraPct, 1)}% de gordura`);
  if (ex.diasGestacao >= 12) partes.push(`${fmt(ex.diasGestacao)} dias de gestação`);
  return partes.join(" · ");
}

// Dieta mostrada: a calculada ou a ajustada à mão, sempre conferida contra a exigência do nível.
function dietaMostrada() {
  const { r, alimentos: als, kgMs, limites } = atual;
  return avaliarDieta({ exigencia: r.melhor.exigencia, alimentos: als, kgMs, limites });
}

function avisos(d) {
  const { r } = atual;
  const lista = [];
  const pot = r.potencial;
  if (atual.manual) {
    lista.push(d.atende
      ? "Dieta ajustada à mão: atende a exigência e os limites."
      : "Dieta ajustada à mão: não atende tudo. Veja na conferência o que falta ou passa do limite.");
  }
  if (r.modo === "lucro" && r.melhor.nivel < pot.nivel) {
    const u = unidadeNivel(r);
    if (!pot.dieta.ok) {
      lista.push(`Com estes alimentos e limites não há dieta para ${fmtNivel(r, pot.nivel)} ${u}${pot.dieta.causas.length
        ? ` (impede: ${pot.dieta.causas.join("; ")})` : ""}. O maior nível possível foi testado.`);
    } else {
      const custoExtra = pot.dieta.custoDia - r.melhor.dieta.custoDia;
      const receitaExtra = pot.receita - r.melhor.receita;
      lista.push(`Buscar ${fmtNivel(r, pot.nivel)} ${u} custaria ${fmtR(custoExtra)} a mais por dia na dieta e renderia
        ${fmtR(receitaExtra)}: a sobra cairia ${fmtR(r.melhor.margem - pot.margem)} por animal por dia.`);
    }
  }
  if (r.modo === "lucro" && r.campo === "leiteKg" && r.melhor.nivel <= pot.nivel * PISO_LEITE + 1e-9) {
    lista.push(`A maior sobra ficou no menor nível testado (metade do potencial). Confira o preço do leite e o dos alimentos.`);
  }
  if (r.modo === "lucro" && r.melhor.margem < 0) {
    lista.push("Mesmo na melhor dieta, o custo da alimentação passa do que o animal rende.");
  }
  const usa = (id) => d.itens.some((it) => it.alimento.id === id && it.kgMs > 0.001);
  if (usa("ureia") && usa("soja-grao")) {
    lista.push("Ureia e soja grão crua na mesma dieta: a urease da soja crua libera a amônia da ureia rápido demais.");
  }
  return lista.map((t) => `<p class="aviso atencao">${t}</p>`).join("");
}

function indicadores(d) {
  const { r } = atual;
  const ind = (valor, texto, classe = "") => `<div class="indicador"><b${classe ? ` class="${classe}"` : ""}>${valor}</b><span>${texto}</span></div>`;
  if (r.modo === "custo") {
    return ind(fmtR(d.custoDia), "custo da dieta por vaca por dia")
      + ind(`${fmt(d.oferta.msKg, 1)} kg`, `de MS por dia · ${pct(d.oferta.volumosoPct, 0)} de volumoso`);
  }
  const margem = r.melhor.receita - d.custoDia;
  const porUnidade = r.campo === "leiteKg"
    ? ind(fmtR(d.custoDia / (r.melhor.nivel / KG_POR_LITRO || 1)), "de dieta por litro de leite")
    : ind(r.melhor.nivel > 0 ? fmtR(d.custoDia / r.melhor.nivel) : "—", "de dieta por kg de ganho");
  return ind(fmtR(margem),
    `sobra por ${r.campo === "leiteKg" ? "vaca" : "novilha"} por dia (${r.campo === "leiteKg" ? "leite" : "ganho"} − dieta)`,
    margem < 0 ? "negativo" : "")
    + ind(fmtR(d.custoDia), "custo da dieta por dia")
    + porUnidade
    + ind(`${fmt(d.oferta.msKg, 1)} kg`, `de MS por dia · ${pct(d.oferta.volumosoPct, 0)} de volumoso`);
}

function tabelaDieta(d) {
  const linhas = d.itens.filter((it) => it.kgMs > 0.0005).map((it) => [
    escapar(it.alimento.nome), fmt(it.kgMn, 2), fmt(it.kgMs, 2), pct(it.pctMs), fmt(it.custoDia, 2),
  ]);
  return tabela(["Alimento", "kg MN", "kg MS", "% MS", "R$/dia"], linhas,
    `<tfoot><tr><td>Total</td><td>${fmt(d.itens.reduce((s, it) => s + it.kgMn, 0), 2)}</td><td>${fmt(d.oferta.msKg, 2)}</td>
      <td>100%</td><td>${fmt(d.custoDia, 2)}</td></tr></tfoot>`);
}

function tabelaConferencia(d) {
  const linhas = d.conferencia.map((c) => {
    const alvo = c.tipo === "faixa"
      ? `${fmt(c.minimo, c.casas)} a ${fmt(c.alvo, c.casas)} ${c.unidade}`
      : `${c.tipo === "min" ? "mín." : "máx."} ${fmt(c.alvo, c.casas)} ${c.unidade}`;
    const falha = c.tipo === "max" || (c.tipo === "faixa" && c.oferta > c.alvo) ? "passa" : "falta";
    return [
      escapar(c.nome),
      alvo,
      `<span class="${c.ok ? "" : "negativo"}">${fmt(c.oferta, c.casas)} ${c.unidade}</span>`,
      c.ok ? "ok" : `<span class="negativo">${falha}</span>`,
    ];
  });
  return tabela(["Item", "Exigência ou limite", "Dieta", ""], linhas);
}

function tabelaNiveis() {
  const { r } = atual;
  if (r.modo !== "lucro") return "";
  const passoInteiro = r.campo === "leiteKg" ? 1 : 0.1;
  const testes = r.testes.filter((t, i) =>
    t === r.melhor || i === 0 || Math.abs(((r.potencial.nivel - t.nivel) / passoInteiro) % 1) < 1e-6);
  const linhas = testes.map((t) => {
    const nivel = t === r.melhor ? `<b>${fmtNivel(r, t.nivel)}</b>` : fmtNivel(r, t.nivel);
    if (!t.dieta.ok) return [nivel, "sem dieta", "", ""];
    const m = `<span class="${t.margem < 0 ? "negativo" : ""}">${fmt(t.margem, 2)}</span>`;
    return [nivel, fmt(t.dieta.custoDia, 2), fmt(t.receita, 2), t === r.melhor ? `<b>${m}</b>` : m];
  });
  const titulo = r.campo === "leiteKg" ? "Leite (kg)" : "Ganho (kg/dia)";
  const receita = r.campo === "leiteKg" ? "Leite (R$)" : "Ganho (R$)";
  return `<h3>Sobra por nível testado (por animal por dia)</h3>
    ${tabela([titulo, "Dieta (R$)", receita, "Sobra (R$)"], linhas)}`;
}

function destaque() {
  const { r } = atual;
  if (r.modo === "custo") return `<p class="destaque"><b>Menor custo</b><span>que atende a exigência da vaca seca</span></p>`;
  const noPotencial = r.melhor.nivel === r.potencial.nivel;
  const texto = r.campo === "leiteKg"
    ? `de leite por vaca dão o maior lucro${noPotencial ? " (o potencial informado)" : ""}`
    : `de ganho por dia dão a maior sobra${noPotencial ? " (o máximo informado)" : ""}`;
  return `<p class="destaque"><b>${fmtNivel(atual.r, r.melhor.nivel)} kg</b><span>${texto}</span></p>`;
}

function desenharCorpo() {
  const d = dietaMostrada();
  const { r, fazenda, animal } = atual;
  const ex = r.melhor.exigencia;
  $("fdCorpo").innerHTML =
    cabecalhoRelatorio("Formulação de dieta", fazenda) + `
    <h2>Formulação de dieta</h2>
    <p class="sub">${[fazenda, animal].filter(Boolean).map(escapar).join(" · ")}${fazenda || animal ? " · " : ""}${descricaoAnimal(ex)}</p>
    ${destaque()}
    <div class="indicadores dois">${indicadores(d)}</div>
    ${avisos(d)}
    <h3>Dieta por ${r.categoria === "novilha" ? "novilha" : "vaca"} por dia${atual.manual ? " (ajustada à mão)" : ""}</h3>
    ${tabelaDieta(d)}
    <h3>Conferência com a exigência e os limites</h3>
    ${tabelaConferencia(d)}
    <p class="aviso ok">${textoDesconto(d)}</p>
    ${tabelaNiveis()}
    <p class="nota">Exigência pela NASEM (2021), com o equivalente em NDT e PB do módulo Exigência nutricional. Composição dos
      alimentos: valores informados (referência: NASEM, Tabela 19-1). Matéria natural (MN) é o alimento como vai ao cocho.
      ${r.campo === "leiteKg" ? `Receita do leite: kg ÷ ${fmt(KG_POR_LITRO, 3)} × preço por litro.` : ""}
      Confira a dieta com o técnico e com a análise dos alimentos da fazenda.</p>` +
    premissas(d) + rodapeRelatorio() + botaoPdf();
}

// Desconto de energia pelo consumo (NRC 2001, Equação 2-9), aplicado ao NDT da dieta.
function textoDesconto(d) {
  const o = d.oferta;
  const efetivo = o.ndt1xPct * o.desconto;
  const base = `NDT da dieta de ${pct(o.ndt1xPct)} em mantença; consumo de ${fmt(o.multiploMantenca, 1)} vezes a mantença`;
  return o.desconto < 1
    ? `Energia: ${base}, desconto de ${pct((1 - o.desconto) * 100)} na digestão (NRC 2001): NDT efetivo de ${pct(efetivo)}.`
    : `Energia: ${base}; sem desconto na digestão (NRC 2001: só acima de 60% de NDT).`;
}

function premissas(d) {
  const { r, entrada, limites, animal } = atual;
  const ex = r.melhor.exigencia;
  const linhas = [["Animal", `${animal ? `${escapar(animal)} · ` : ""}${descricaoAnimal(ex)}`]];
  if (r.campo === "leiteKg") {
    linhas.push(["Leite", `potencial de ${fmt(entrada.leiteKg, 1)} kg/dia · preço de ${fmtR(r.precoLeite)}/L · testado de
      ${fmt(entrada.leiteKg, 1)} a ${fmt(r.testes.at(-1).nivel, 1)} kg, de 0,5 em 0,5 kg`]);
    linhas.push(["Vaca", `${fmt(ex.del)} DEL · ECC ${fmt(ex.ecc, 2)} · ${ex.primipara ? "primípara" : "multípara"}`]);
  }
  if (r.campo === "ganhoKg") {
    linhas.push(["Ganho", `máximo de ${fmt(r.potencial.nivel, 2)} kg/dia · ${fmtR(r.valorGanho)} por kg · peso adulto de ${fmt(ex.pesoAdultoKg)} kg`]);
  }
  linhas.push(
    ["Exigência no nível escolhido", `${fmt(ex.cmsKg, 1)} kg de MS (${ex.cmsInformado ? "informado" : "previsto pela NASEM"};
      a dieta pode ter de ${fmt(CMS_MIN * 100)}% a 100% disso) ·
      ${fmt(ex.ndtKg, 2)} kg de NDT · ${fmt(ex.pbG)} g de PB · ${fmt(ex.caDietaG, 1)} g de Ca · ${fmt(ex.pDietaG, 1)} g de P`],
    ["Desconto de energia", textoDesconto(d).replace("Energia: ", "")],
    ["Limites da dieta", `FDN mín. ${pct(limites.fdnMinPct, 0)} · FDN de forragem mín. ${pct(limites.fdnForragemMinPct, 0)} ·
      concentrado máx. ${pct(limites.concentradoMaxPct, 0)} · extrato etéreo máx. ${pct(limites.eeMaxPct, 1)} da MS ·
      FDN máx. ${fmt(limites.fdnMaxPctPv, 2)}% do peso vivo`],
    ["Alimentos", atual.alimentos.map((a) => `${escapar(a.nome)}: ${fmtR(a.precoKgMn)}/kg MN · MS ${fmt(a.msPct, 1)}% · PB
      ${fmt(a.pbPct, 1)}% · NDT ${fmt(a.ndtPct, 1)}% · FDN ${fmt(a.fdnPct, 1)}%${a.maxPct !== null && a.maxPct !== undefined
        ? ` · máx. ${pct(a.maxPct, 0)} da MS` : ""}`).join("<br>")],
    ["Referência", "NASEM (2021), Nutrient Requirements of Dairy Cattle, 8ª ed.: exigências (cap. 2, 3, 6, 7, 11 e 12) e "
      + "composição dos alimentos (Tabelas 19-1 e 19-3); desconto de energia pelo consumo: NRC (2001), Equação 2-9; "
      + "limites de FDN: NRC (2001), Tabela 4-3, e Mertens (1,2% do peso vivo)"],
  );
  if (atual.manual) linhas.push(["Dieta", d.atende ? "ajustada à mão; atende" : "ajustada à mão; não atende tudo"]);
  return premissasRelatorio(linhas);
}

// ---------- Ajuste à mão ----------

function htmlAjuste() {
  const { alimentos: als, kgMs } = atual;
  const campos = als.map((a, i) => `
    <label class="campo"><span>${escapar(a.nome)} (kg MN)</span>
      <input data-i="${i}" type="number" inputmode="decimal" min="0" step="0.1" value="${valorCampo(Math.round((kgMs[i] / (a.msPct / 100)) * 100) / 100)}"></label>`).join("");
  return `
    <details class="pesos so-tela fd-ajuste">
      <summary>Ajustar a dieta à mão</summary>
      <p class="nota">Mude os kg de matéria natural por animal por dia. A conferência e a sobra acima são refeitas na hora,
        para o mesmo nível de ${atual.r.modo === "lucro" ? (atual.r.campo === "leiteKg" ? "leite" : "ganho") : "exigência"}.</p>
      <div class="grade">${campos}</div>
      <button type="button" class="link" data-acao="voltar-calculada">Voltar à dieta calculada</button>
    </details>`;
}

resultado.addEventListener("input", (e) => {
  const i = e.target.dataset.i;
  if (i === undefined || !atual) return;
  const a = atual.alimentos[i];
  const kgMn = numero(e.target.value);
  atual.kgMs[i] = kgMn === null || !(kgMn >= 0) ? 0 : kgMn * (a.msPct / 100);
  atual.manual = true;
  desenharCorpo();
});

resultado.addEventListener("click", (e) => {
  if (!e.target.closest('[data-acao="voltar-calculada"]') || !atual) return;
  atual.kgMs = atual.r.melhor.dieta.itens.map((it) => it.kgMs);
  atual.manual = false;
  const aberto = resultado.querySelector(".fd-ajuste").open;
  resultado.querySelector(".fd-ajuste").outerHTML = htmlAjuste();
  resultado.querySelector(".fd-ajuste").open = aberto;
  desenharCorpo();
});

ativarPdf(resultado, () => ["Formulacao de dieta", form.elements.fazenda.value.trim()], "formulacao-dieta");

restaurarFormulario(form, CHAVE_STORAGE);
if (!CATEGORIAS[categoriaAtual()]) form.elements.categoria.value = "lactacao";
atualizarTela();
desenharAlimentos();
