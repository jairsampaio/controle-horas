const HORAS_POR_DIA = 8;
const MAX_DIAS_POR_LOTE = 1000;
export const MAX_HORAS_RAPIDAS = HORAS_POR_DIA * MAX_DIAS_POR_LOTE;

export function distribuirHorasRapidas(data, horas) {
  const quantidade = String(horas).trim().replace(",", ".");
  if (!/^\d+(?:\.\d{1,2})?$/.test(quantidade)) return [];

  const total = Number(quantidade);
  if (total <= 0 || total > MAX_HORAS_RAPIDAS) return [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || data.startsWith("0000")) return [];

  const dia = new Date(`${data}T00:00:00Z`);
  if (!Number.isFinite(dia.getTime()) || dia.toISOString().slice(0, 10) !== data) {
    return [];
  }

  const distribuicao = [];
  let restantes = Math.round(total * 100);
  while (restantes > 0) {
    if (dia.getUTCFullYear() > 9999) return [];
    if (dia.getUTCDay() !== 0 && dia.getUTCDay() !== 6) {
      const centesimos = Math.min(restantes, HORAS_POR_DIA * 100);
      // Um centésimo de hora são 36 segundos. A duração no banco fica exata.
      const segundos = 9 * 3600 + centesimos * 36;
      const fim = new Date(segundos * 1000).toISOString().slice(11, 19);
      distribuicao.push({
        data: dia.toISOString().slice(0, 10),
        hora_inicial: "09:00:00",
        hora_final: fim,
        horas: centesimos / 100,
      });
      restantes -= centesimos;
    }
    dia.setUTCDate(dia.getUTCDate() + 1);
  }
  return distribuicao;
}

const lotesPendentes = new Map();
const COLUNAS_HORAS = "id,data,hora_inicial,hora_final,horas,qtd_horas";

async function identificarLote(linhas) {
  // A sessão guarda apenas o hash do lote e seus UUIDs para repetir a mesma operação.
  const bytes = new TextEncoder().encode(JSON.stringify(linhas));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const chave = "consultflow:lancamento-rapido:" +
    Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");

  let ids = lotesPendentes.get(chave);
  if (!ids) {
    try {
      ids = JSON.parse(sessionStorage.getItem(chave));
    } catch {
      // A sessão pode estar indisponível em navegadores com armazenamento bloqueado.
    }

    if (!Array.isArray(ids) || ids.length !== linhas.length) {
      ids = linhas.map(() => crypto.randomUUID());
    }
    lotesPendentes.set(chave, ids);
    try {
      sessionStorage.setItem(chave, JSON.stringify(ids));
    } catch {
      // Os IDs continuam disponíveis em memória enquanto a página estiver aberta.
    }
  }
  return { chave, ids };
}

function conferirLote(retorno, lote, incluirFinanceiro) {
  if (retorno?.length !== lote.length) return false;
  const porId = new Map(retorno.map((linha) => [linha.id, linha]));
  return lote.every((esperado) => {
    const linha = porId.get(esperado.id);
    if (
      !linha || linha.data !== esperado.data ||
      linha.hora_inicial !== esperado.hora_inicial ||
      linha.hora_final !== esperado.hora_final ||
      Number(linha.horas) !== esperado.horas ||
      Number(linha.qtd_horas) !== esperado.horas
    ) return false;

    if (!incluirFinanceiro) return true;
    if (esperado.valor_hora === null) {
      return linha.valor_hora === null && linha.valor_total === null;
    }

    const centavosPorHora = Math.round(esperado.valor_hora * 100);
    const centesimosDeHora = Math.round(esperado.horas * 100);
    const bruto = centavosPorHora * centesimosDeHora;
    const total = Math.sign(bruto) * Math.round(Math.abs(bruto) / 100) / 100;
    return linha.valor_total !== null && linha.valor_hora !== null &&
      Number(linha.valor_hora) === centavosPorHora / 100 &&
      Number(linha.valor_total) === total;
  });
}

export async function gravarLancamentoRapido(supabase, linhas, incluirFinanceiro) {
  const { chave, ids } = await identificarLote(linhas);
  const lote = linhas.map((linha, index) => ({ ...linha, id: ids[index] }));
  const colunas = incluirFinanceiro ? COLUNAS_HORAS + ",valor_hora,valor_total" : COLUNAS_HORAS;
  let confirmado = false;

  try {
    const { data, error } = await supabase.from("servicos_prestados").insert(lote).select(colunas);
    confirmado = !error && conferirLote(data, lote, incluirFinanceiro);
  } catch {
    // Uma resposta de rede perdida não informa se o banco concluiu a operação.
  }

  if (!confirmado) {
    try {
      const encontrados = [];
      for (let inicio = 0; inicio < ids.length; inicio += 100) {
        const { data, error } = await supabase.from("servicos_prestados")
          .select(colunas)
          .eq("user_id", linhas[0].user_id)
          .eq("consultoria_id", linhas[0].consultoria_id)
          .in("id", ids.slice(inicio, inicio + 100));
        if (error) return false;
        encontrados.push(...data);
      }
      confirmado = conferirLote(encontrados, lote, incluirFinanceiro);
    } catch {
      return false;
    }
  }

  if (confirmado) {
    lotesPendentes.delete(chave);
    try {
      sessionStorage.removeItem(chave);
    } catch {
      // O banco já confirmou o lote.
    }
  }
  return confirmado;
}
