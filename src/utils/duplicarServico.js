export function prepararDuplicacaoServico(servico, catalogo, consultoriaId) {
  const cliente = catalogo.clientes.find((item) => item.consultoria_id === consultoriaId &&
    item.nome === servico.cliente && item.ativo !== false);
  const solicitante = cliente && catalogo.solicitantes.find((item) => item.cliente_id === cliente.id &&
    item.nome && item.nome.trim() === servico.solicitante?.trim());
  const demanda = cliente && catalogo.demandas.find((item) => item.id === servico.demanda_id &&
    item.consultoria_id === consultoriaId && item.cliente_id === cliente.id && item.status !== "Cancelada");
  const canal = catalogo.canais.find((item) => item.id === servico.canal_id &&
    item.consultoria_id === consultoriaId && item.ativo !== false);
  return {
    demanda: demanda || null,
    campos: {
      data: servico.data,
      hora_inicial: servico.hora_inicial,
      hora_final: servico.hora_final,
      atividade: servico.atividade || "",
      solicitante: solicitante?.nome || "",
      cliente: cliente?.nome || "",
      canal_id: canal?.id || "",
      status: "Pendente",
      numero_nfs: "",
      os_op_dpc: servico.os_op_dpc || "",
      observacoes: servico.observacoes || "",
      demanda_id: demanda?.id || null,
    },
    vinculosRemovidos: Boolean((servico.cliente && !cliente) || (servico.solicitante && !solicitante) ||
      (servico.demanda_id && !demanda) || (servico.canal_id && !canal)),
  };
}
