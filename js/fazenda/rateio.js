// Rateio entre centros (script 127): contas puras, iguais às do banco.
// Um centro de rateio (tipo "rateio", ex.: "Energia e diesel") tem DIVISÕES com "vale desde" e
// "vale até" (vazio = vale até mudar); cada divisão manda X% para cada centro de verdade.
// Um item de despesa também pode ser dividido à mão na aprovação (item.rateio).

// arredonda em centavos como o round() do banco (metade para longe do zero)
const centavos = (v) => Math.sign(v) * Math.round(Math.abs(v) * 100 + 1e-9) / 100;

export const somaPartes = (partes) => centavos((partes || []).reduce((s, p) => s + (Number(p.pct) || 0), 0));

// a divisão ativa de um centro de rateio que vale numa data (aaaa-mm-dd), ou null
export function divisaoNaData(periodos, centroId, data) {
  if (!data) return null;
  return (periodos || [])
    .filter((p) => p.centro_id === centroId && p.situacao === "ativo"
      && data >= p.vale_desde && (!p.vale_ate || data <= p.vale_ate))
    .sort((a, b) => b.vale_desde.localeCompare(a.vale_desde))[0] || null;
}

// as partes de um valor: [{centro_id, valor}]; o centavo que sobra vai para a última (igual ao partes_item)
export function partesDoValor(valor, partes) {
  const v = Number(valor) || 0;
  const lista = (partes || []).map((p) => ({ centro_id: Number(p.centro_id), valor: centavos(v * Number(p.pct) / 100) }));
  if (!lista.length) return [];
  const total = lista.reduce((s, p) => s + p.valor, 0);
  lista[lista.length - 1].valor = centavos(lista[lista.length - 1].valor + (v - total));
  return lista;
}

// confere uma divisão antes de mandar ao banco (as mesmas regras do conferir_partes).
// centros = lista de {id, nome, tipo, ativo}. Devolve o texto do erro ou null.
export function conferirPartes(partes, centros) {
  const lista = partes || [];
  if (lista.length < 2) return "Divida entre pelo menos 2 centros de custo.";
  if (lista.length > 10) return "Divida entre no máximo 10 centros de custo.";
  const vistos = new Set();
  for (const p of lista) {
    const c = (centros || []).find((x) => x.id === Number(p.centro_id));
    if (!c || !c.ativo) return "Escolha centros de custo ativos desta fazenda na divisão.";
    if (c.tipo === "rateio") return `A divisão não pode mandar para outro centro de rateio ("${c.nome}").`;
    if (vistos.has(c.id)) return `O centro "${c.nome}" aparece duas vezes na divisão.`;
    vistos.add(c.id);
    const pct = Number(p.pct);
    if (!(pct > 0) || centavos(pct) !== pct) return `A porcentagem de "${c.nome}" tem de ser maior que zero (até 2 casas).`;
  }
  const soma = somaPartes(lista);
  if (soma !== 100) return `A divisão entre os centros tem de somar 100% (está em ${String(soma).replace(".", ",")}%).`;
  return null;
}

// "Pecuária de Leite 70% · Recria 30%"
export function textoPartes(partes, centros) {
  return (partes || []).map((p) => {
    const c = (centros || []).find((x) => x.id === Number(p.centro_id));
    return `${c ? c.nome : `centro nº ${p.centro_id}`} ${String(Number(p.pct)).replace(".", ",")}%`;
  }).join(" · ");
}
