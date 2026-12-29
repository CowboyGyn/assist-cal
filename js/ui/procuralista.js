// 🔎 Procurar dentro das listas de escolha, em TODO o app (calculadora e Minha Fazenda).
// Toda lista (<select>) com MINIMO opções ou mais ganha um botão 🔎 ao lado (também as que
// aparecerem depois na tela). O botão abre uma caixinha: escreve parte do nome (sem acento,
// maiúscula tanto faz; várias palavras = todas têm de aparecer) e toca na opção.
// A escolha vale igual à da lista normal (dispara "input" e "change").
// Lista que não deve ter a busca: <select data-sem-procura>.

const MINIMO = 8;

// "Forragens" combina com "forrag", "2.01.01 forr"... (sem acento, sem maiúscula, todas as palavras)
export function semAcento(texto) {
  return String(texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
export function combina(texto, busca) {
  const alvo = semAcento(texto);
  return semAcento(busca).split(/\s+/).filter(Boolean).every((p) => alvo.includes(p));
}

let painel = null; // uma caixinha só, para todas as listas
let listaAberta = null;
let larguraAoAbrir = 0; // o teclado do celular muda só a ALTURA da tela: isso não fecha a caixinha

function porBotao(sel) {
  if (sel.dataset.procura || sel.multiple || sel.hasAttribute("data-sem-procura")) return;
  if (sel.options.length < MINIMO) return;
  sel.dataset.procura = "1";
  const caixa = document.createElement("span");
  caixa.className = "lista-procura";
  sel.replaceWith(caixa);
  caixa.append(sel);
  const botao = document.createElement("button");
  botao.type = "button";
  botao.className = "botao-procura";
  botao.setAttribute("aria-label", "Procurar na lista");
  botao.title = "Procurar na lista";
  botao.textContent = "🔎";
  caixa.append(botao);
}

function procurarListas() {
  for (const sel of document.querySelectorAll("select:not([data-procura])")) porBotao(sel);
}

function fechar(voltarFoco) {
  if (!painel || painel.hidden) return;
  painel.hidden = true;
  if (voltarFoco && listaAberta) listaAberta.focus();
  listaAberta = null;
}

function mostrarOpcoes(busca) {
  const sel = listaAberta;
  const caixa = painel.querySelector(".procura-opcoes");
  const achadas = [...sel.options].filter((o) => !o.disabled && !o.hidden
    && combina(`${o.parentElement.tagName === "OPTGROUP" ? o.parentElement.label + " " : ""}${o.textContent}`, busca));
  caixa.replaceChildren(...achadas.slice(0, 300).map((o) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "procura-opcao" + (o.value === sel.value ? " escolhida" : "");
    b.dataset.valor = o.value;
    b.textContent = o.textContent.trim() || "(vazio)";
    if (o.parentElement.tagName === "OPTGROUP") {
      const g = document.createElement("small");
      g.textContent = ` · ${o.parentElement.label}`;
      b.append(g);
    }
    return b;
  }));
  if (!achadas.length) {
    const p = document.createElement("p");
    p.className = "procura-nada";
    p.textContent = "Nada encontrado.";
    caixa.append(p);
  }
}

function escolher(valor) {
  const sel = listaAberta;
  fechar(false);
  if (!sel) return;
  if (sel.value !== valor) {
    sel.value = valor;
    sel.dispatchEvent(new Event("input", { bubbles: true }));
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  }
  sel.focus();
}

function criarPainel() {
  painel = document.createElement("div");
  painel.className = "procura-painel";
  painel.hidden = true;
  painel.innerHTML = `<input type="search" class="procura-texto" placeholder="Escreva parte do nome..." autocomplete="off" aria-label="Procurar">
    <div class="procura-opcoes" role="listbox"></div>`;
  document.body.append(painel);
  const texto = painel.querySelector(".procura-texto");
  texto.addEventListener("input", () => mostrarOpcoes(texto.value));
  texto.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault(); // não envia o formulário
      const primeira = painel.querySelector(".procura-opcao");
      if (primeira) escolher(primeira.dataset.valor);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      painel.querySelector(".procura-opcao")?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      fechar(true);
    }
  });
  painel.addEventListener("keydown", (e) => {
    const atual = e.target.closest(".procura-opcao");
    if (!atual) return;
    if (e.key === "ArrowDown") { e.preventDefault(); atual.nextElementSibling?.focus(); }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      (atual.previousElementSibling || texto).focus();
    }
    if (e.key === "Escape") { e.preventDefault(); fechar(true); }
  });
  painel.addEventListener("click", (e) => {
    const op = e.target.closest(".procura-opcao");
    if (op) escolher(op.dataset.valor);
  });
}

function abrir(sel) {
  if (sel.disabled) return;
  if (!painel) criarPainel();
  listaAberta = sel;
  const r = sel.getBoundingClientRect();
  const largura = Math.min(Math.max(r.width, 320), window.innerWidth - 16);
  painel.style.width = `${largura}px`;
  painel.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - largura - 8)) + window.scrollX}px`;
  painel.style.top = `${r.bottom + window.scrollY + 4}px`;
  painel.hidden = false;
  larguraAoAbrir = window.innerWidth;
  const texto = painel.querySelector(".procura-texto");
  texto.value = "";
  mostrarOpcoes("");
  texto.focus();
}

export function ligarProcuraLista() {
  procurarListas();
  new MutationObserver(procurarListas).observe(document.body, { childList: true, subtree: true });

  document.addEventListener("click", (e) => {
    const botao = e.target.closest(".botao-procura");
    if (botao) {
      e.preventDefault(); // o botão fica dentro do <label>: sem isto o clique vai para a lista
      const sel = botao.parentElement.querySelector("select");
      if (listaAberta === sel && !painel.hidden) fechar(true);
      else abrir(sel);
      return;
    }
    if (painel && !painel.hidden && !painel.contains(e.target)) fechar(false);
  });
  // Android: ao pôr o cursor na caixinha o teclado sobe e a tela fica mais baixa (resize).
  // Antes isso fechava a caixinha na hora. Agora só fecha se a LARGURA mudou (girou o celular).
  window.addEventListener("resize", () => {
    if (!painel || painel.hidden) return;
    if (window.innerWidth !== larguraAoAbrir) return fechar(false);
    painel.scrollIntoView({ block: "nearest" });
  });
  window.addEventListener("hashchange", () => fechar(false));
}
