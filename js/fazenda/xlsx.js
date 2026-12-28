// Minha Fazenda: ler e criar planilhas .xlsx SEM biblioteca (sem tela: testado no Node).
// Um .xlsx é um .zip com arquivos XML dentro. Para LER: acha os arquivos no zip, descompacta
// (DecompressionStream "deflate-raw", que o navegador e o Node já têm) e lê a 1ª aba (ou a de
// nome pedido) como uma matriz de textos; data do Excel vira "aaaa-mm-dd". Para CRIAR: monta os
// XML e guarda no zip sem compactar (mais simples; o arquivo do modelo é pequeno).

const texto = new TextDecoder();
const bytes = (s) => new TextEncoder().encode(s);

// ---------- zip: ler ----------
function u16(d, i) { return d[i] | (d[i + 1] << 8); }
function u32(d, i) { return (d[i] | (d[i + 1] << 8) | (d[i + 2] << 16) | (d[i + 3] << 24)) >>> 0; }

async function inflar(dados) {
  const fluxo = new Blob([dados]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(fluxo).arrayBuffer());
}

// buffer -> Map(nome -> função que devolve os bytes)
export function abrirZip(buffer) {
  const d = new Uint8Array(buffer);
  let fim = -1;
  for (let i = d.length - 22; i >= Math.max(0, d.length - 65557); i--) {
    if (u32(d, i) === 0x06054b50) { fim = i; break; }
  }
  if (fim < 0) throw new Error("O arquivo não é uma planilha .xlsx (salve no Excel como .xlsx).");
  const total = u16(d, fim + 10);
  let p = u32(d, fim + 16);
  const arquivos = new Map();
  for (let k = 0; k < total; k++) {
    if (u32(d, p) !== 0x02014b50) throw new Error("Planilha estragada.");
    const metodo = u16(d, p + 10);
    const tamanho = u32(d, p + 20);
    const nomeLen = u16(d, p + 28), extraLen = u16(d, p + 30), comentLen = u16(d, p + 32);
    const local = u32(d, p + 42);
    const nome = texto.decode(d.subarray(p + 46, p + 46 + nomeLen));
    const inicio = local + 30 + u16(d, local + 26) + u16(d, local + 28);
    const dados = d.subarray(inicio, inicio + tamanho);
    arquivos.set(nome, async () => (metodo === 0 ? dados : inflar(dados)));
    p += 46 + nomeLen + extraLen + comentLen;
  }
  return arquivos;
}

// ---------- XML simples (só o que o Excel escreve) ----------
const ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function desfazer(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
    return ENTIDADES[e] ?? m;
  });
}
const atributo = (tag, nome) => {
  const m = tag.match(new RegExp(`\\s${nome}="([^"]*)"`));
  return m ? desfazer(m[1]) : null;
};
// junta todos os <t>...</t> (texto com formatação vem em pedaços)
const textoDe = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => desfazer(m[1])).join("");

// formatos de número que são datas (os de fábrica 14–22 e 45–47, ou os próprios com d/m/a)
function formatosDeData(estilos) {
  if (!estilos) return [];
  const proprios = {};
  for (const m of estilos.matchAll(/<numFmt\s[^>]*>/g)) {
    proprios[atributo(m[0], "numFmtId")] = atributo(m[0], "formatCode") || "";
  }
  const xfs = estilos.match(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/);
  if (!xfs) return [];
  return [...xfs[1].matchAll(/<xf\s[^>]*?\/?>/g)].map((m) => {
    const id = Number(atributo(m[0], "numFmtId") || 0);
    if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47)) return true;
    const f = (proprios[id] || "").replace(/"[^"]*"|\[[^\]]*\]/g, "").toLowerCase();
    return /[dy]/.test(f) || (/m/.test(f) && !/[hs]/.test(f) && /[/-]/.test(f));
  });
}

const serialParaData = (n) => new Date(Math.round((n - 25569) * 86400000)).toISOString().slice(0, 10);

// coluna "AB" -> 27 (1 = A)
function coluna(ref) {
  let n = 0;
  for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + ch.charCodeAt(0) - 64;
  return n;
}

// buffer do .xlsx -> { aba, abas, matriz: [[texto]] }
export async function lerXlsx(buffer, abaPreferida = null) {
  const zip = abrirZip(buffer);
  const ler = async (nome) => (zip.has(nome) ? texto.decode(await zip.get(nome)()) : null);
  const livro = await ler("xl/workbook.xml");
  if (!livro) throw new Error("O arquivo não é uma planilha .xlsx (salve no Excel como .xlsx).");
  const rels = (await ler("xl/_rels/workbook.xml.rels")) || "";
  const alvo = {};
  for (const m of rels.matchAll(/<Relationship\s[^>]*>/g)) alvo[atributo(m[0], "Id")] = atributo(m[0], "Target");
  const abas = [...livro.matchAll(/<sheet\s[^>]*>/g)].map((m) => ({
    nome: atributo(m[0], "name"), alvo: alvo[atributo(m[0], "r:id")],
  }));
  if (!abas.length) throw new Error("A planilha não tem nenhuma aba.");
  const aba = abas.find((a) => abaPreferida && a.nome?.toLowerCase() === abaPreferida.toLowerCase()) || abas[0];
  const caminho = aba.alvo.startsWith("/") ? aba.alvo.slice(1) : `xl/${aba.alvo.replace(/^\.\//, "")}`;
  const folha = await ler(caminho);
  if (!folha) throw new Error(`Não achei a aba ${aba.nome}.`);

  const compartilhados = [];
  const sst = await ler("xl/sharedStrings.xml");
  if (sst) for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>/g)) compartilhados.push(textoDe(m[1]));
  const ehData = formatosDeData(await ler("xl/styles.xml"));

  const matriz = [];
  for (const r of folha.matchAll(/<row\s[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const numero = Number(atributo(r[0].slice(0, r[0].indexOf(">") + 1), "r")) || matriz.length + 1;
    const linha = [];
    for (const c of (r[1] || "").matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const tag = `<c ${c[1]}>`;
      const ref = atributo(tag, "r");
      const tipo = atributo(tag, "t");
      const corpo = c[2] || "";
      const v = corpo.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let valor = "";
      if (tipo === "s") valor = compartilhados[Number(v)] ?? "";
      else if (tipo === "inlineStr") valor = textoDe(corpo);
      else if (tipo === "b") valor = v === "1" ? "Sim" : "Não";
      else if (tipo === "str" || tipo === "e") valor = v != null ? desfazer(v) : "";
      else if (v != null) {
        const n = Number(v);
        valor = ehData[Number(atributo(tag, "s") || 0)] && n > 0 ? serialParaData(n) : String(n);
      }
      linha[(ref ? coluna(ref) : linha.length + 1) - 1] = valor;
    }
    matriz[numero - 1] = Array.from(linha, (x) => x ?? "");
  }
  return { aba: aba.nome, abas: abas.map((a) => a.nome), matriz: Array.from(matriz, (x) => x ?? []) };
}

// ---------- zip: criar (sem compactar) ----------
const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(d) {
  let c = 0xffffffff;
  for (let i = 0; i < d.length; i++) c = TABELA_CRC[(c ^ d[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// [{nome, conteudo (texto)}] -> Uint8Array do zip
export function criarZip(arquivos) {
  const partes = [];
  const central = [];
  let pos = 0;
  for (const a of arquivos) {
    const nome = bytes(a.nome);
    const dados = bytes(a.conteudo);
    const crc = crc32(dados);
    const cab = new DataView(new ArrayBuffer(30));
    cab.setUint32(0, 0x04034b50, true); cab.setUint16(4, 20, true); cab.setUint16(6, 0x0800, true);
    cab.setUint32(14, crc, true); cab.setUint32(18, dados.length, true); cab.setUint32(22, dados.length, true);
    cab.setUint16(26, nome.length, true);
    partes.push(new Uint8Array(cab.buffer), nome, dados);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true); cen.setUint32(16, crc, true);
    cen.setUint32(20, dados.length, true); cen.setUint32(24, dados.length, true);
    cen.setUint16(28, nome.length, true); cen.setUint32(42, pos, true);
    central.push(new Uint8Array(cen.buffer), nome);
    pos += 30 + nome.length + dados.length;
  }
  const tamCentral = central.reduce((s, p) => s + p.length, 0);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, arquivos.length, true); fim.setUint16(10, arquivos.length, true);
  fim.setUint32(12, tamCentral, true); fim.setUint32(16, pos, true);
  const tudo = [...partes, ...central, new Uint8Array(fim.buffer)];
  const saida = new Uint8Array(tudo.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of tudo) { saida.set(p, i); i += p.length; }
  return saida;
}

// ---------- criar o .xlsx ----------
export const xml = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const letra = (n) => { let s = ""; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
const celTexto = (ref, t, estilo = 0) => `<c r="${ref}" t="inlineStr"${estilo ? ` s="${estilo}"` : ""}><is><t xml:space="preserve">${xml(t)}</t></is></c>`;

// estilos: 0 normal, 1 título laranja (obrigatória), 2 título azul, 3 data dd/mm/aaaa, 4 texto (@), 5 negrito
const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF4B183"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFBDD7EE"/></patternFill></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"><alignment wrapText="1" vertical="center"/></xf>
<xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"><alignment wrapText="1" vertical="center"/></xf>
<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

// colunas = [{titulo, obrig, lista: {cod: nome}, tipo, explica}]; linhas = até onde valem as listas
export function criarModeloXlsx(colunas, { linhas = 500, instrucoes = [] } = {}) {
  const ultima = linhas + 1;
  const cols = colunas.map((c, i) => {
    const estilo = c.tipo === "data" ? 3 : (c.tipo === "texto" ? 4 : 0);
    const largura = Math.max(14, Math.min(30, c.titulo.length + 4));
    return `<col min="${i + 1}" max="${i + 1}" width="${largura}" customWidth="1"${estilo ? ` style="${estilo}"` : ""}/>`;
  }).join("");
  const titulos = colunas.map((c, i) => celTexto(`${letra(i + 1)}1`, c.titulo + (c.obrig ? " *" : ""), c.obrig ? 1 : 2)).join("");
  const validacoes = [];
  colunas.forEach((c, i) => {
    const faixa = `${letra(i + 1)}2:${letra(i + 1)}${ultima}`;
    if (c.lista) {
      validacoes.push(`<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="${xml(c.titulo)}" error="Escolha um valor da lista." sqref="${faixa}"><formula1>"${xml(Object.values(c.lista).join(","))}"</formula1></dataValidation>`);
    } else if (c.tipo === "data") {
      validacoes.push(`<dataValidation type="date" operator="greaterThan" allowBlank="1" showErrorMessage="1" errorTitle="${xml(c.titulo)}" error="Digite uma data: dd/mm/aaaa." sqref="${faixa}"><formula1>1</formula1></dataValidation>`);
    }
    if (c.explica) {
      validacoes.push(`<dataValidation allowBlank="1" showInputMessage="1" promptTitle="${xml(c.titulo.slice(0, 32))}" prompt="${xml(c.explica.slice(0, 250))}" sqref="${letra(i + 1)}1"/>`);
    }
  });
  const folha = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${cols}</cols>
<sheetData><row r="1" ht="45" customHeight="1">${titulos}</row></sheetData>
<dataValidations count="${validacoes.length}">${validacoes.join("")}</dataValidations>
</worksheet>`;
  const linhasInstr = instrucoes.map((t, i) => `<row r="${i + 1}">${celTexto(`A${i + 1}`, t, i === 0 ? 5 : 0)}</row>`).join("");
  const instr = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<cols><col min="1" max="1" width="120" customWidth="1"/></cols><sheetData>${linhasInstr}</sheetData></worksheet>`;
  const ns = "http://schemas.openxmlformats.org";
  return criarZip([
    { nome: "[Content_Types].xml", conteudo: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
    { nome: "_rels/.rels", conteudo: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { nome: "xl/workbook.xml", conteudo: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="Animais" sheetId="1" r:id="rId1"/><sheet name="Instruções" sheetId="2" r:id="rId2"/></sheets></workbook>` },
    { nome: "xl/_rels/workbook.xml.rels", conteudo: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { nome: "xl/styles.xml", conteudo: ESTILOS },
    { nome: "xl/worksheets/sheet1.xml", conteudo: folha },
    { nome: "xl/worksheets/sheet2.xml", conteudo: instr },
  ]);
}
