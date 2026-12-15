// Parser de linguagem natural do FinanZas (PT-BR).
//
// Funções puras, sem I/O: recebem o texto da mensagem e devolvem a transação
// interpretada. Ficam separadas do index.js (que cuida do WhatsApp e da API)
// para poderem ser testadas com `node --test` (ver parser.test.js).

const TZ = "America/Sao_Paulo";

const semAcento = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ }); // AAAA-MM-DD
const mesAtualSP = () => hojeSP().slice(0, 7);
const formatarDataBR = (iso) => iso.split("-").reverse().join("/");

const somarDias = (iso, dias) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + dias)).toISOString().slice(0, 10);
};

const CATEGORIAS_SAIDA = {
    alimentacao: {
        icone: "🍽️",
        nome: "Alimentação",
        palavras: ["mercado", "supermercado", "padaria", "restaurante", "lanche", "almoco", "jantar", "cafe", "pizza", "ifood", "comida", "coca", "refrigerante", "bebida", "acai", "hamburguer", "feira", "acougue", "sorvete", "delivery", "marmita", "agua", "suco", "cerveja"],
    },
    transporte: {
        icone: "🚗",
        nome: "Transporte",
        palavras: ["uber", "taxi", "onibus", "metro", "gasolina", "combustivel", "estacionamento", "pedagio", "passagem", "oficina", "ipva", "corrida", "etanol", "trem"],
    },
    moradia: {
        icone: "🏠",
        nome: "Moradia",
        palavras: ["aluguel", "condominio", "luz", "energia", "gas", "iptu", "internet", "reforma", "moveis", "limpeza"],
    },
    lazer: {
        icone: "🎮",
        nome: "Lazer",
        palavras: ["cinema", "bar", "festa", "show", "jogo", "viagem", "passeio", "balada", "ingresso", "parque", "hotel", "game"],
    },
    saude: {
        icone: "💊",
        nome: "Saúde",
        palavras: ["farmacia", "remedio", "medico", "consulta", "dentista", "exame", "hospital", "psicologo", "academia", "plano", "vacina"],
    },
    educacao: {
        icone: "📚",
        nome: "Educação",
        palavras: ["curso", "faculdade", "escola", "livro", "mensalidade", "matricula", "udemy", "apostila", "material"],
    },
    assinaturas: {
        icone: "📺",
        nome: "Assinaturas",
        palavras: ["netflix", "spotify", "disney", "prime", "hbo", "youtube", "icloud", "assinatura", "deezer", "globoplay", "max"],
    },
    outros: { icone: "💸", nome: "Outros", palavras: [] },
};

const CATEGORIAS_ENTRADA = {
    salario: {
        icone: "💼",
        nome: "Salário",
        palavras: ["salario", "ordenado", "holerite", "ferias", "13o", "decimo"],
    },
    freelance: {
        icone: "💻",
        nome: "Freelance",
        palavras: ["freela", "freelance", "freelancer", "bico", "servico", "projeto"],
    },
    investimento: {
        icone: "📈",
        nome: "Investimento",
        palavras: ["rendimento", "dividendo", "dividendos", "juros", "cdb", "tesouro", "fii", "acoes", "lucro"],
    },
    presente: {
        icone: "🎁",
        nome: "Presente",
        palavras: ["presente", "mesada", "doacao", "premio", "aniversario"],
    },
    reembolso: {
        icone: "↩️",
        nome: "Reembolso",
        palavras: ["reembolso", "estorno", "devolucao", "cashback"],
    },
    outros: { icone: "💰", nome: "Outros", palavras: [] },
};

const PALAVRAS_FIXAS = [
    "aluguel", "condominio", "luz", "energia", "agua", "internet", "iptu", "netflix", "spotify",
    "disney", "prime", "hbo", "youtube", "icloud", "globoplay", "deezer", "assinatura",
    "mensalidade", "seguro", "financiamento", "parcela", "fixa", "fixo",
];

const palavrasDe = (descNorm) => descNorm.split(/[^a-z0-9]+/).filter(Boolean);

function inferirCategoria(mapa, descNorm) {
    const palavras = palavrasDe(descNorm);
    for (const [chave, cfg] of Object.entries(mapa)) {
        if (palavras.some((p) => cfg.palavras.includes(p))) return chave;
    }
    return null;
}

const PALAVRAS_SAIDA = new Set(["saida", "saidas", "gasto", "gastei", "despesa", "paguei", "comprei", "compra", "debito"]);
const PALAVRAS_ENTRADA = new Set(["entrada", "entradas", "recebi", "ganhei", "receita", "recebimento", "credito"]);
const RUIDO = new Set(["r$", "reais", "real"]);

function parseValor(tok) {
    const t = tok.replace(/^r\$/i, "");
    if (!/^\d[\d.,]*$/.test(t)) return null;

    let limpo;
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) {
        limpo = t.replace(/\./g, "").replace(",", ".");
    } else if (/^\d+(,\d{1,2})?$/.test(t)) {
        limpo = t.replace(",", ".");
    } else if (/^\d+\.\d{1,2}$/.test(t)) {
        limpo = t; // 35.50
    } else {
        return null;
    }

    const v = Number(limpo);
    return v > 0 && v < 1e9 ? Math.round(v * 100) / 100 : null;
}

function parseData(norm) {
    const hoje = hojeSP();
    if (norm === "hoje") return hoje;
    if (norm === "ontem") return somarDias(hoje, -1);
    if (norm === "anteontem") return somarDias(hoje, -2);

    const m = norm.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/);
    if (!m) return null;

    const dia = Number(m[1]);
    const mes = Number(m[2]);
    let ano = m[3] ? Number(m[3]) : Number(hoje.slice(0, 4));
    if (m[3] && m[3].length === 2) ano += 2000;

    const teste = new Date(Date.UTC(ano, mes - 1, dia));
    if (teste.getUTCFullYear() !== ano || teste.getUTCMonth() !== mes - 1 || teste.getUTCDate() !== dia) {
        return null;
    }

    let iso = teste.toISOString().slice(0, 10);
    if (!m[3] && iso > hoje) iso = `${ano - 1}-${iso.slice(5)}`;
    return iso;
}

function interpretarTransacao(texto) {
    const tokens = texto.trim().replace(/\s+/g, " ").split(" ");
    let tipo = null;
    let valor = null;
    let dataISO = null;
    const descTokens = [];

    for (const tok of tokens) {
        const norm = semAcento(tok.toLowerCase());

        if (RUIDO.has(norm)) continue;
        if (!tipo && PALAVRAS_SAIDA.has(norm)) { tipo = "saida"; continue; }
        if (!tipo && PALAVRAS_ENTRADA.has(norm)) { tipo = "entrada"; continue; }
        if (valor === null) {
            const v = parseValor(tok);
            if (v !== null) { valor = v; continue; }
        }
        if (!dataISO) {
            const d = parseData(norm);
            if (d) { dataISO = d; continue; }
        }
        descTokens.push(tok);
    }

    if (valor === null) return null;

    // "gastei 35 no mercado" -> tira a preposição do começo da descrição
    let descricao = descTokens.join(" ").replace(/^((no|na|nos|nas|em|de|do|da|com|para|pra|pro|um|uma)\s+)+/i, "").trim();
    if (descricao) descricao = descricao.charAt(0).toUpperCase() + descricao.slice(1);

    return { tipo, valor, dataISO, descricao };
}

// Decide tipo/categoria (e fixa/variável, para saídas) a partir da descrição,
// quando a mensagem não diz explicitamente "entrada"/"saída".
function classificarTransacao(t) {
    const descNorm = semAcento((t.descricao || "").toLowerCase());
    const tipo = t.tipo || (inferirCategoria(CATEGORIAS_ENTRADA, descNorm) ? "entrada" : "saida");
    if (tipo === "entrada") {
        return { tipo, categoria: inferirCategoria(CATEGORIAS_ENTRADA, descNorm) || "outros", fixa: false };
    }
    return {
        tipo,
        categoria: inferirCategoria(CATEGORIAS_SAIDA, descNorm) || "outros",
        fixa: palavrasDe(descNorm).some((p) => PALAVRAS_FIXAS.includes(p)),
    };
}

module.exports = {
    TZ,
    semAcento,
    hojeSP,
    mesAtualSP,
    formatarDataBR,
    somarDias,
    CATEGORIAS_SAIDA,
    CATEGORIAS_ENTRADA,
    PALAVRAS_FIXAS,
    palavrasDe,
    inferirCategoria,
    parseValor,
    parseData,
    interpretarTransacao,
    classificarTransacao,
};
