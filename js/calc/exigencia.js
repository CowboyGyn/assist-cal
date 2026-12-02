// Exigência nutricional de bovinos de leite pela NASEM (2021), Nutrient Requirements of Dairy
// Cattle, 8ª edição: energia (ELl e EM), proteína metabolizável (PM), cálcio e fósforo, com o
// equivalente em NDT e PB. Funções puras, sem interface. Páginas citadas são as do livro.
import { consumoLactacaoNasemKg, consumoVacaSecaPct, consumoNovilhaKg } from "./nasem.js";

export const CATEGORIAS = {
  lactacao: { nome: "Vaca em lactação" },
  seca: { nome: "Vaca seca" },
  novilha: { nome: "Novilha" },
};

// Valores usados quando o campo fica vazio. Peso, leite e gordura são obrigatórios.
export const REFERENCIAS = {
  lactacao: { proteinaLeitePct: 3.2, del: 150, ecc: 3, primipara: false, diasGestacao: 0, variacaoPesoKg: 0, caminhadaKm: 0, fdnPct: 35 },
  seca: { diasGestacao: 250, variacaoPesoKg: 0, caminhadaKm: 0, fdnPct: 50 },
  novilha: { ganhoKg: 0.7, pesoAdultoKg: 500, diasGestacao: 0, caminhadaKm: 0, fdnPct: 40 },
};

export const LACTOSE = 0.0485; // kg/kg de leite, quando não é medida (p. 30)
export const PV_LEITE = 0.951; // proteína verdadeira ÷ proteína bruta do leite (p. 85)
export const ELL_EM = 0.66; // eficiência de EM em ELl (Equação 3-12)
export const EF_PM = 0.69; // eficiência-alvo da PM (Tabela 6-4)
export const EF_GESTACAO = 0.33; // PM para gestação (Equação 6-14)
export const PM_PB = 0.7; // PB = PM ÷ 0,7, conversão usada na Tabela 11-3
export const PB_MIN_SECA = 12; // % da MS para vacas secas (p. 86)
export const CA_ABSORCAO = 0.45; // absorção verdadeira média de Ca medida em vacas de alta produção (p. 108)
export const P_ABSORCAO = 0.7; // absorção de P de dietas totais (p. 113)

const vazio = (v) => v === null || v === undefined || Number.isNaN(v);

function exigirNumero(valor, nome, min, max) {
  if (typeof valor !== "number" || !Number.isFinite(valor)) throw new Error(`${nome}: informe um número válido.`);
  if (valor < min || valor > max) throw new Error(`${nome}: o valor deve estar entre ${min} e ${max}.`);
}

// Campo vazio usa a referência; preenchido, é validado.
function valor(entrada, ref, nome, rotulo, min, max) {
  const v = vazio(entrada[nome]) ? ref[nome] : entrada[nome];
  exigirNumero(v, rotulo, min, max);
  return v;
}

// ---------- Gestação (Equações 3-15 a 3-18, 6-11a, 7-3 e 7-7) ----------

const expGestacao = (a, b, c, t) => Math.exp((b - c * t) * t) * a;

export function gestacao(dias, pesoBezerroKg, pesoKg) {
  if (!(dias >= 12)) return { ganhoKg: 0, ell: 0, np: 0, ca: 0, p: 0 };
  const d = Math.min(280, dias);
  const k = 0.0243 - 0.0000245 * d;
  const uteroKg = pesoBezerroKg * 1.825 * Math.exp(-k * (280 - d));
  const ganhoKg = k * uteroKg;
  // Ca e P do feto só a partir de 190 dias, escalados para o peso da vaca (715 kg no estudo).
  const escala = pesoKg / 715;
  const ca = d > 190 ? (expGestacao(0.02456, 0.05581, 0.00007, d) - expGestacao(0.02456, 0.05581, 0.00007, d - 1)) * escala : 0;
  const p = d > 190 ? (expGestacao(0.02743, 0.05527, 0.000075, d) - expGestacao(0.02743, 0.05527, 0.000075, d - 1)) * escala : 0;
  return { ganhoKg, ell: ganhoKg * 4.16, np: ganhoKg * 125, ca, p };
}

// ---------- Equivalentes ----------

// NDT da dieta pela EM, com as relações da NRC (2001): EM = 1,01 × ED − 0,45 e ED = 0,04409 × NDT.
export const ndtPorEm = (emMcalKg) => (emMcalKg + 0.45) / 1.01 / 0.04409;

function concluir(r) {
  const { cmsKg } = r;
  const pbPorPm = r.pmG / PM_PB;
  const pbMin = r.categoria === "seca" ? (PB_MIN_SECA / 100) * cmsKg * 1000 : 0;
  const pbG = Math.max(pbPorPm, pbMin);
  const emKg = r.emMcal / cmsKg;
  const ndtPct = ndtPorEm(emKg);
  const caDietaG = r.caAbsG / CA_ABSORCAO;
  const pDietaG = r.pAbsG / P_ABSORCAO;
  return {
    ...r,
    pbG,
    pbPeloMinimo: pbMin > pbPorPm,
    ndtKg: (ndtPct / 100) * cmsKg,
    caDietaG,
    pDietaG,
    dieta: {
      ellMcalKg: r.ellMcal / cmsKg,
      emMcalKg: emKg,
      ndtPct,
      pmGKg: r.pmG / cmsKg,
      pbPct: (pbG / 1000 / cmsKg) * 100,
      caPct: (caDietaG / 1000 / cmsKg) * 100,
      pPct: (pDietaG / 1000 / cmsKg) * 100,
    },
  };
}

// ---------- Vacas (lactação e secas) ----------

function calcularVaca(entrada, categoria) {
  const ref = REFERENCIAS[categoria];
  const lactando = categoria === "lactacao";
  const pesoKg = entrada.pesoKg;
  exigirNumero(pesoKg, "Peso", 200, 1000);
  let leiteKg = 0;
  let gorduraPct = 0;
  let proteinaLeitePct = 0;
  if (lactando) {
    leiteKg = entrada.leiteKg;
    gorduraPct = entrada.gorduraPct;
    exigirNumero(leiteKg, "Leite", 0, 80);
    exigirNumero(gorduraPct, "Gordura do leite", 1.5, 8);
    proteinaLeitePct = valor(entrada, ref, "proteinaLeitePct", "Proteína do leite", 2, 5);
  }
  const del = lactando ? valor(entrada, ref, "del", "DEL", 1, 600) : null;
  const ecc = lactando ? valor(entrada, ref, "ecc", "ECC", 1, 5) : null;
  const primipara = lactando ? (vazio(entrada.primipara) ? ref.primipara : !!entrada.primipara) : false;
  const diasGestacao = valor(entrada, ref, "diasGestacao", "Dias de gestação", 0, 283);
  const variacaoPesoKg = valor(entrada, ref, "variacaoPesoKg", "Variação de peso", -2, 2);
  const caminhadaKm = valor(entrada, ref, "caminhadaKm", "Caminhada", 0, 20);
  const fdnPct = valor(entrada, ref, "fdnPct", "FDN da dieta", 15, 80);

  // Leite: ELl pela Equação 3-14a, com a lactose de 4,85%.
  const ellLeiteKg = 9.29 * (gorduraPct / 100) + 5.5 * (proteinaLeitePct / 100) + 3.95 * LACTOSE;
  const ellLeite = leiteKg * ellLeiteKg;

  // Consumo: Equação 2-1 na lactação; Equação 12-1 na vaca seca, pelas semanas até o parto.
  let cmsPrevistoKg;
  if (lactando) {
    cmsPrevistoKg = consumoLactacaoNasemKg({ pesoKg, energiaLeiteMcal: ellLeite, ecc, del, primipara });
  } else {
    const semana = diasGestacao > 0 ? (Math.min(280, diasGestacao) - 280) / 7 : -3;
    cmsPrevistoKg = (pesoKg * consumoVacaSecaPct(fdnPct, semana)) / 100;
  }
  const cmsKg = vazio(entrada.cmsKg) ? cmsPrevistoKg : entrada.cmsKg;
  exigirNumero(cmsKg, "Consumo de MS", 1, 40);

  // Energia (ELl): mantença (3-13), leite, gestação (3-18), reservas (3-19) e caminhada (p. 31).
  const bezerroKg = 0.063 * pesoKg;
  const gest = gestacao(diasGestacao, bezerroKg, pesoKg);
  const ellMantenca = 0.1 * pesoKg ** 0.75;
  const ellCaminhada = 0.00035 * pesoKg * caminhadaKm;
  const ellReservas = variacaoPesoKg >= 0 ? variacaoPesoKg * (lactando ? 5.6 : 6.9) : variacaoPesoKg * 5.6;
  const energia = [
    { nome: "Mantença", ell: ellMantenca },
    ...(lactando ? [{ nome: "Leite", ell: ellLeite }] : []),
    ...(gest.ell > 0 ? [{ nome: "Gestação", ell: gest.ell }] : []),
    ...(variacaoPesoKg !== 0 ? [{ nome: variacaoPesoKg > 0 ? "Ganho de reservas" : "Perda de reservas (crédito)", ell: ellReservas }] : []),
    ...(caminhadaKm > 0 ? [{ nome: "Caminhada", ell: ellCaminhada }] : []),
  ].map((e) => ({ ...e, em: e.ell / ELL_EM }));
  const ellMcal = energia.reduce((s, e) => s + e.ell, 0);
  if (ellMcal <= 0) throw new Error("A perda de peso informada cobre toda a exigência de energia. Confira a variação de peso.");

  // Proteína metabolizável (Equações 6-7a, 6-8a, 6-9, 6-11a, 6-12a e 6-14).
  const npPele = 0.17 * pesoKg ** 0.6;
  const npFecal = 0.73 * (11.62 + 0.134 * fdnPct) * cmsKg;
  const npLeite = leiteKg * (proteinaLeitePct / 100) * PV_LEITE * 1000;
  const npGanho = Math.max(0, variacaoPesoKg) * 1000 * 0.11 * 0.86;
  const pmUrina = 53 * 6.25 * pesoKg * 0.001;
  const efGanho = lactando ? EF_PM : 0.4;
  const proteina = [
    { nome: "Pele e pelos", pm: npPele / EF_PM },
    { nome: "Fecal metabólica", pm: npFecal / EF_PM },
    { nome: "Urinária endógena", pm: pmUrina },
    ...(lactando ? [{ nome: "Leite", pm: npLeite / EF_PM }] : []),
    ...(gest.np > 0 ? [{ nome: "Gestação", pm: gest.np / EF_GESTACAO }] : []),
    ...(npGanho > 0 ? [{ nome: "Ganho de peso", pm: npGanho / efGanho }] : []),
  ];

  // Cálcio (7-1, 7-3 e 7-4) e fósforo (7-5b, 7-7 e 7-8b), absorvidos.
  const pvLeitePct = proteinaLeitePct * PV_LEITE;
  const calcio = [
    { nome: "Mantença", g: 0.9 * cmsKg },
    ...(lactando ? [{ nome: "Leite", g: (0.295 + 0.239 * pvLeitePct) * leiteKg }] : []),
    ...(gest.ca > 0 ? [{ nome: "Gestação", g: gest.ca }] : []),
  ];
  const fosforo = [
    { nome: "Mantença", g: 1.0 * cmsKg + 0.0006 * pesoKg },
    ...(lactando ? [{ nome: "Leite", g: leiteKg * (0.49 + 0.13 * pvLeitePct) }] : []),
    ...(gest.p > 0 ? [{ nome: "Gestação", g: gest.p }] : []),
  ];

  return concluir({
    categoria,
    nome: CATEGORIAS[categoria].nome,
    pesoKg,
    leiteKg,
    gorduraPct,
    proteinaLeitePct,
    del,
    ecc,
    primipara,
    diasGestacao,
    variacaoPesoKg,
    caminhadaKm,
    fdnPct,
    cmsKg,
    cmsPrevistoKg,
    cmsInformado: !vazio(entrada.cmsKg),
    ellLeiteKg,
    bezerroKg: diasGestacao >= 12 ? bezerroKg : null,
    energia,
    ellMcal,
    emMcal: ellMcal / ELL_EM,
    proteina,
    pmG: proteina.reduce((s, p) => s + p.pm, 0),
    pmMinimoMe: false,
    calcio,
    caAbsG: calcio.reduce((s, c) => s + c.g, 0),
    fosforo,
    pAbsG: fosforo.reduce((s, c) => s + c.g, 0),
  });
}

// ---------- Novilhas (capítulo 11) ----------

function calcularNovilha(entrada) {
  const ref = REFERENCIAS.novilha;
  const pesoKg = entrada.pesoKg;
  exigirNumero(pesoKg, "Peso", 50, 800);
  const pesoAdultoKg = valor(entrada, ref, "pesoAdultoKg", "Peso adulto", 300, 1000);
  if (pesoKg >= pesoAdultoKg) throw new Error("O peso da novilha deve ser menor que o peso adulto.");
  const ganhoKg = valor(entrada, ref, "ganhoKg", "Ganho de peso", 0, 1.5);
  const diasGestacao = valor(entrada, ref, "diasGestacao", "Dias de gestação", 0, 283);
  const caminhadaKm = valor(entrada, ref, "caminhadaKm", "Caminhada", 0, 20);
  const fdnPct = valor(entrada, ref, "fdnPct", "FDN da dieta", 15, 80);

  const cmsPrevistoKg = consumoNovilhaKg(pesoKg, pesoAdultoKg); // Equação 2-3
  const cmsKg = vazio(entrada.cmsKg) ? cmsPrevistoKg : entrada.cmsKg;
  exigirNumero(cmsKg, "Consumo de MS", 1, 30);

  const relacao = pesoKg / pesoAdultoKg;
  // Composição do ganho (11-5 e 11-6): gordura, proteína e energia retida por kg de ganho.
  const gorduraGanho = 0.067 + 0.375 * relacao;
  const proteinaGanho = 0.215 * (1 - gorduraGanho);
  const erGanho = 0.85 * (9.4 * gorduraGanho + 5.55 * proteinaGanho); // Mcal/kg de ganho de peso
  const proteinaRetidaG = 0.85 * proteinaGanho * ganhoKg * 1000;

  const bezerroKg = 0.058 * pesoAdultoKg;
  const gest = gestacao(diasGestacao, bezerroKg, pesoKg);

  // Energia em EM (11-2 e 11-7); a ELl equivalente usa a eficiência de 0,66.
  const energia = [
    { nome: "Mantença", em: 0.16 * pesoKg ** 0.75 },
    ...(ganhoKg > 0 ? [{ nome: "Crescimento", em: (erGanho * ganhoKg) / 0.4 }] : []),
    ...(gest.ell > 0 ? [{ nome: "Gestação", em: gest.ell / ELL_EM }] : []),
    ...(caminhadaKm > 0 ? [{ nome: "Caminhada", em: (0.00035 * pesoKg * caminhadaKm) / ELL_EM }] : []),
  ].map((e) => ({ ...e, ell: e.em * ELL_EM }));
  const emMcal = energia.reduce((s, e) => s + e.em, 0);

  // PM (11-3, 11-8, 11-9 e 11-11): o total não fica abaixo do mínimo por Mcal de EM.
  const efCrescimento = 0.64 - 0.3 * relacao;
  const proteina = [
    { nome: "Pele e pelos", pm: (0.2 * pesoKg ** 0.6) / 0.67 },
    { nome: "Fecal metabólica", pm: ((11.62 + 0.134 * fdnPct) * cmsKg) / 0.67 },
    { nome: "Urinária endógena", pm: 53 * 6.25 * pesoKg * 0.001 },
    ...(ganhoKg > 0 ? [{ nome: "Crescimento", pm: proteinaRetidaG / efCrescimento }] : []),
    ...(gest.np > 0 ? [{ nome: "Gestação", pm: gest.np / EF_GESTACAO }] : []),
  ];
  const pmFatorial = proteina.reduce((s, p) => s + p.pm, 0);
  const pmMinimoPorMcal = 53 - 25 * relacao;
  const pmMinimo = pmMinimoPorMcal * emMcal;

  // Ca (7-1, 7-2 e 7-3) e P (7-5a, 7-6 e 7-7), absorvidos.
  const tamanho = pesoAdultoKg ** 0.22 * pesoKg ** -0.22;
  const calcio = [
    { nome: "Mantença", g: 0.9 * cmsKg },
    ...(ganhoKg > 0 ? [{ nome: "Crescimento", g: 9.83 * tamanho * ganhoKg }] : []),
    ...(gest.ca > 0 ? [{ nome: "Gestação", g: gest.ca }] : []),
  ];
  const fosforo = [
    { nome: "Mantença", g: 0.8 * cmsKg + 0.0006 * pesoKg },
    ...(ganhoKg > 0 ? [{ nome: "Crescimento", g: (1.2 + 4.635 * tamanho) * ganhoKg }] : []),
    ...(gest.p > 0 ? [{ nome: "Gestação", g: gest.p }] : []),
  ];

  return concluir({
    categoria: "novilha",
    nome: CATEGORIAS.novilha.nome,
    pesoKg,
    pesoAdultoKg,
    ganhoKg,
    diasGestacao,
    caminhadaKm,
    fdnPct,
    cmsKg,
    cmsPrevistoKg,
    cmsInformado: !vazio(entrada.cmsKg),
    bezerroKg: diasGestacao >= 12 ? bezerroKg : null,
    energia,
    ellMcal: emMcal * ELL_EM,
    emMcal,
    proteina,
    pmFatorialG: pmFatorial,
    pmMinimoPorMcal,
    pmG: Math.max(pmFatorial, pmMinimo),
    pmMinimoMe: pmMinimo > pmFatorial,
    calcio,
    caAbsG: calcio.reduce((s, c) => s + c.g, 0),
    fosforo,
    pAbsG: fosforo.reduce((s, c) => s + c.g, 0),
  });
}

// entrada: { categoria, pesoKg, leiteKg, gorduraPct, proteinaLeitePct, del, ecc, primipara,
// diasGestacao, variacaoPesoKg, ganhoKg, pesoAdultoKg, caminhadaKm, fdnPct, cmsKg }.
export function calcularExigencia(entrada) {
  if (!CATEGORIAS[entrada.categoria]) throw new Error("Escolha a categoria do animal.");
  if (entrada.categoria === "novilha") return calcularNovilha(entrada);
  return calcularVaca(entrada, entrada.categoria);
}
