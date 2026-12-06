export function dataLocal(data) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

export function periodoDoDashboard(periodo, hoje = new Date()) {
  const ano = hoje.getFullYear();
  const mes = hoje.getMonth();
  if (periodo === "mes_anterior") {
    return { inicio: dataLocal(new Date(ano, mes - 1, 1)), fim: dataLocal(new Date(ano, mes, 0)) };
  }
  if (periodo === "ano_atual" || periodo === "mes_atual") {
    return { inicio: dataLocal(new Date(ano, periodo === "ano_atual" ? 0 : mes, 1)), fim: dataLocal(hoje) };
  }
  return { inicio: "", fim: "" };
}

export const dataNoPeriodo = (data, { inicio, fim }) =>
  (!inicio || data >= inicio) && (!fim || data <= fim);
