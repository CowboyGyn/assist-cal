// Módulo "Exigência nutricional": energia, proteína, cálcio e fósforo de vacas e novilhas de leite
// pela NASEM (2021), com o equivalente em NDT e PB.
import {
  calcularExigencia,
  REFERENCIAS,
  CATEGORIAS,
  PM_PB,
  PB_MIN_SECA,
  CA_ABSORCAO,
  P_ABSORCAO,
  LACTOSE,
} from "../calc/exigencia.js";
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

const CHAVE_STORAGE = "ateg-cal:exigencia";
const CAMPOS_NUMERICOS = ["pesoKg", "leiteKg", "gorduraPct", "proteinaLeitePct", "del", "ecc", "ganhoKg", "pesoAdultoKg",
  "variacaoPesoKg", "diasGestacao", "caminhadaKm", "fdnPct", "cmsKg"];

const form = $("formExigencia");
const erro = $("erroExigencia");
const resultado = $("resultadoExigencia");

const categoriaAtual = () => form.elements.categoria.value;

function entradaAtual() {
  const entrada = { categoria: categoriaAtual(), primipara: form.elements.primipara.value === "sim" };
  for (const n of CAMPOS_NUMERICOS) entrada[n] = numero(form.elements[n].value);
  return entrada;
}

// Mostra só os campos da categoria; os vazios mostram a referência dela.
function atualizarTela() {
  const categoria = categoriaAtual();
  for (const el of form.querySelectorAll("[data-cat]")) el.hidden = !el.dataset.cat.split(" ").includes(categoria);
  const ref = REFERENCIAS[categoria];
  for (const n of CAMPOS_NUMERICOS) {
    if (n in ref) form.elements[n].placeholder = String(ref[n]).replace(".", ",");
  }
  form.elements.pesoKg.placeholder = "";
  atualizarConsumo();
}

// O consumo previsto depende dos outros campos: mostra no campo enquanto se digita.
function atualizarConsumo() {
  let previsto = "";
  try {
    const entrada = { ...entradaAtual(), cmsKg: null };
    previsto = fmt(calcularExigencia(entrada).cmsPrevistoKg, 1);
  } catch {
    previsto = "";
  }
  form.elements.cmsKg.placeholder = previsto || "Previsto";
}

form.addEventListener("change", (e) => {
  if (e.target.name === "categoria") atualizarTela();
});
form.addEventListener("input", atualizarConsumo);

// ---------- Cálculo ----------

function mostrarErro(msg) {
  erro.textContent = msg;
  erro.hidden = false;
  resultado.hidden = true;
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  erro.hidden = true;
  let r;
  try {
    r = calcularExigencia(entradaAtual());
  } catch (err) {
    mostrarErro(err.message);
    return;
  }
  salvarFormulario(form, CHAVE_STORAGE);
  avisarUso("exigencia-nutricional", "calcular");
  const fazenda = form.elements.fazenda.value.trim();
  const animal = form.elements.animal.value.trim();
  resultado.innerHTML =
    cabecalhoRelatorio("Exigência nutricional", fazenda) +
    renderizarResultado(r, fazenda, animal) +
    renderizarPremissas(r, animal) +
    rodapeRelatorio() +
    botaoPdf();
  resultado.hidden = false;
  resultado.scrollIntoView({ behavior: "smooth", block: "start" });
});

$("btnLimparExigencia").addEventListener("click", () => {
  form.reset();
  atualizarTela();
  erro.hidden = true;
  resultado.hidden = true;
  resultado.innerHTML = "";
  esquecerFormulario(CHAVE_STORAGE);
});

// ---------- Resultado ----------

const pct = (v, casas = 1) => `${fmt(v, casas)}%`;
const tabela = (cabecalho, linhas, rodape = "") => `
  <table>
    <thead><tr>${cabecalho.map((c) => `<th>${c}</th>`).join("")}</tr></thead>
    <tbody>${linhas.map((l) => `<tr>${l.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody>
    ${rodape}
  </table>`;

function descricaoAnimal(r) {
  const partes = [`${fmt(r.pesoKg)} kg`];
  if (r.categoria === "lactacao") partes.push(`${fmt(r.leiteKg, 1)} kg de leite`, `${fmt(r.gorduraPct, 1)}% de gordura`);
  if (r.categoria === "novilha") partes.push(`ganho de ${fmt(r.ganhoKg, 2)} kg/dia`);
  if (r.diasGestacao >= 12) partes.push(`${fmt(r.diasGestacao)} dias de gestação`);
  return partes.join(" · ");
}

function avisos(r) {
  const lista = [];
  if (r.pbPeloMinimo) {
    lista.push(`A PB ficou no mínimo de ${PB_MIN_SECA}% da MS recomendado pela NASEM para vacas secas: a conta pela PM daria menos.`);
  }
  if (r.pmMinimoMe) {
    lista.push(`A PM ficou no mínimo de ${fmt(r.pmMinimoPorMcal)} g por Mcal de EM recomendado para novilhas (a soma das partes daria
      ${fmt(r.pmFatorialG)} g). Abaixo disso, o crescimento e o úbere futuro podem ser prejudicados.`);
  }
  if (r.cmsInformado && Math.abs(r.cmsKg - r.cmsPrevistoKg) / r.cmsPrevistoKg > 0.15) {
    lista.push(`O consumo informado (${fmt(r.cmsKg, 1)} kg) difere mais de 15% do previsto pela NASEM (${fmt(r.cmsPrevistoKg, 1)} kg):
      a exigência por dia não muda, mas a concentração na dieta sim.`);
  }
  return lista.map((t) => `<p class="aviso atencao">${t}</p>`).join("");
}

function renderizarResultado(r, fazenda, animal) {
  const d = r.dieta;
  const porDia = tabela(
    ["Nutriente", "NASEM 2021", "Equivalente"],
    [
      ["Energia", `<b>${fmt(r.ellMcal, 1)}</b> Mcal ELl<span class="decimal">${fmt(r.emMcal, 1)} Mcal EM</span>`, `<b>${fmt(r.ndtKg, 2)}</b> kg NDT`],
      ["Proteína", `<b>${fmt(r.pmG)}</b> g PM`, `<b>${fmt(r.pbG)}</b> g PB`],
      ["Cálcio", `${fmt(r.caAbsG, 1)} g absorvido`, `<b>${fmt(r.caDietaG, 1)}</b> g na dieta`],
      ["Fósforo", `${fmt(r.pAbsG, 1)} g absorvido`, `<b>${fmt(r.pDietaG, 1)}</b> g na dieta`],
    ],
  );
  const naDieta = tabela(
    ["Nutriente", "NASEM 2021", "Equivalente"],
    [
      ["Energia", `<b>${fmt(d.ellMcalKg, 2)}</b> Mcal ELl/kg<span class="decimal">${fmt(d.emMcalKg, 2)} Mcal EM/kg</span>`,
        `<b>${fmt(d.ndtPct * 10)} g</b> NDT/kg<span class="decimal">${pct(d.ndtPct)}</span>`],
      ["Proteína", `${fmt(d.pmGKg)} g PM/kg`, `<b>${fmt(d.pbPct * 10)} g</b> PB/kg<span class="decimal">${pct(d.pbPct)}</span>`],
      ["Cálcio", "", `<b>${fmt(d.caPct * 10, 1)} g</b> Ca/kg<span class="decimal">${pct(d.caPct, 2)}</span>`],
      ["Fósforo", "", `<b>${fmt(d.pPct * 10, 1)} g</b> P/kg<span class="decimal">${pct(d.pPct, 2)}</span>`],
    ],
  );
  const energia = tabela(
    ["Destino", "ELl (Mcal)", "EM (Mcal)"],
    r.energia.map((e) => [e.nome, fmt(e.ell, 1), fmt(e.em, 1)]),
    `<tfoot><tr><td>Total</td><td>${fmt(r.ellMcal, 1)}</td><td>${fmt(r.emMcal, 1)}</td></tr></tfoot>`,
  );
  const somaPm = r.proteina.reduce((s, p) => s + p.pm, 0);
  const proteina = tabela(
    ["Destino", "PM (g)"],
    r.proteina.map((p) => [p.nome, fmt(p.pm)]),
    `<tfoot><tr><td>${r.pmMinimoMe ? "Soma (abaixo do mínimo)" : "Total"}</td><td>${fmt(somaPm)}</td></tr></tfoot>`,
  );
  const destinosMinerais = [...new Set([...r.calcio, ...r.fosforo].map((m) => m.nome))];
  const achar = (lista, nome) => lista.find((m) => m.nome === nome)?.g ?? 0;
  const minerais = tabela(
    ["Destino", "Ca absorvido (g)", "P absorvido (g)"],
    destinosMinerais.map((n) => [n, fmt(achar(r.calcio, n), 1), fmt(achar(r.fosforo, n), 1)]),
    `<tfoot><tr><td>Total</td><td>${fmt(r.caAbsG, 1)}</td><td>${fmt(r.pAbsG, 1)}</td></tr></tfoot>`,
  );

  return `
    <h2>Exigência nutricional</h2>
    <p class="sub">${[fazenda, animal, r.nome].filter(Boolean).map(escapar).join(" · ")}</p>
    <p class="sub">${descricaoAnimal(r)}</p>
    <p class="destaque"><b>${fmt(r.cmsKg, 1)} kg</b><span>de matéria seca por dia${r.cmsInformado ? " (informado)" : " (previsto pela NASEM)"}</span></p>
    <div class="indicadores dois">
      <div class="indicador"><b>${fmt(r.ellMcal, 1)}</b><span>Mcal de ELl por dia</span></div>
      <div class="indicador"><b>${fmt(r.pmG)} g</b><span>de proteína metabolizável</span></div>
      <div class="indicador"><b>${fmt(r.ndtKg, 2)} kg</b><span>de NDT por dia · ${pct(d.ndtPct)} da MS</span></div>
      <div class="indicador"><b>${fmt(r.pbG)} g</b><span>de PB por dia · ${pct(d.pbPct)} da MS</span></div>
    </div>
    ${avisos(r)}
    <h3>Exigência por dia</h3>
    ${porDia}
    <h3>Concentração na dieta (por kg de matéria seca)</h3>
    ${naDieta}
    <h3>Energia por destino</h3>
    ${energia}
    <h3>Proteína metabolizável por destino</h3>
    ${proteina}
    <h3>Cálcio e fósforo por destino</h3>
    ${minerais}
    <p class="nota">Equivalentes: NDT pela EM, com as relações da NRC (2001); PB = PM ÷ ${fmt(PM_PB, 1)}, conversão usada pela NASEM
      na Tabela 11-3; Ca e P na dieta com absorção de ${fmt(CA_ABSORCAO * 100)}% e ${fmt(P_ABSORCAO * 100)}%. A PB real depende da
      degradabilidade da proteína da dieta. A exigência de energia não inclui o gasto extra do pastejo nem o estresse por calor.</p>`;
}

function renderizarPremissas(r, animal) {
  const linhas = [
    ["Animal", `${animal ? `${escapar(animal)} · ` : ""}${r.nome} · ${descricaoAnimal(r)}`],
  ];
  if (r.categoria === "lactacao") {
    linhas.push(
      ["Leite", `${fmt(r.proteinaLeitePct, 2)}% de proteína · lactose de ${fmt(LACTOSE * 100, 2)}% · ${fmt(r.ellLeiteKg, 3)} Mcal ELl/kg (Eq. 3-14a)`],
      ["Vaca", `${fmt(r.del)} DEL · ECC ${fmt(r.ecc, 2)} · ${r.primipara ? "primípara" : "multípara"}`],
    );
  }
  if (r.categoria === "novilha") linhas.push(["Peso adulto", `${fmt(r.pesoAdultoKg)} kg`]);
  if (r.categoria !== "novilha") linhas.push(["Variação de peso", `${fmt(r.variacaoPesoKg, 2)} kg/dia`]);
  if (r.bezerroKg) linhas.push(["Gestação", `${fmt(r.diasGestacao)} dias · bezerro de ${fmt(r.bezerroKg)} kg ao nascer`]);
  linhas.push(
    ["Caminhada", `${fmt(r.caminhadaKm, 1)} km/dia`],
    ["FDN da dieta", `${fmt(r.fdnPct)}% (proteína fecal metabólica${r.categoria === "seca" ? " e consumo" : ""})`],
    ["Consumo de MS", r.cmsInformado
      ? `${fmt(r.cmsKg, 1)} kg/dia informado · previsto pela NASEM: ${fmt(r.cmsPrevistoKg, 1)} kg`
      : `${fmt(r.cmsKg, 1)} kg/dia previsto pela NASEM`],
    ["Referência", "NASEM (2021), Nutrient Requirements of Dairy Cattle, 8ª ed.: consumo (cap. 2 e 12), energia (cap. 3 e 11), "
      + "proteína metabolizável (cap. 6 e 11), cálcio e fósforo (cap. 7)"],
  );
  return premissasRelatorio(linhas);
}

ativarPdf(resultado, () => ["Exigencia nutricional", form.elements.fazenda.value.trim()], "exigencia-nutricional");

restaurarFormulario(form, CHAVE_STORAGE);
if (!CATEGORIAS[categoriaAtual()]) form.elements.categoria.value = "lactacao";
atualizarTela();
