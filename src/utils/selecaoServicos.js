export function obterServicosSelecionados(ids, servicos) {
  const porId = new Map(servicos.map((servico) => [servico.id, servico]));
  const selecionados = [...new Set(ids)].map((id) => porId.get(id));
  return selecionados.every(Boolean) ? selecionados : null;
}

export function prepararEnvioRelatorio(selecionados, servicosFiltrados, clientes, clientesFiltrados) {
  const nomes = selecionados.length
    ? [...new Set(selecionados.map((servico) => servico.cliente))]
    : clientesFiltrados;
  if (nomes.length > 1) {
    return { erro: "Selecione serviços de um único cliente para enviar." };
  }
  if (!nomes[0]) {
    return { erro: selecionados.length ? "A seleção contém serviços sem cliente." : "Selecione um cliente no filtro." };
  }

  const cliente = clientes.find((item) => item.nome === nomes[0]);
  if (!cliente) return { erro: "Cliente indisponível nesta consultoria." };

  const servicos = selecionados.length
    ? selecionados
    : servicosFiltrados.filter((servico) => servico.cliente === cliente.nome);
  if (!servicos.length) return { erro: "Não há serviços deste cliente para enviar." };
  return { clienteId: String(cliente.id), servicoIds: servicos.map(({ id }) => String(id)) };
}

export async function atualizarStatusSelecionados(supabase, ids, novoStatus, contexto) {
  if (!ids.length || !contexto.ativo()) return { indisponiveis: true, confirmados: [] };
  const solicitados = new Set(ids);
  const escopo = (query) => {
    const lote = query.eq("consultoria_id", contexto.consultoriaId).in("id", ids);
    return contexto.podeGerenciar ? lote : lote.eq("user_id", contexto.usuarioId);
  };
  const { data: atuais, error: consultaFalhou } = await escopo(
    supabase.from("servicos_prestados").select("id")
  );
  if (consultaFalhou) throw consultaFalhou;
  const encontrados = new Set(atuais?.map(({ id }) => id));
  if (encontrados.size !== solicitados.size || ids.some((id) => !encontrados.has(id))) {
    return { indisponiveis: true, confirmados: [] };
  }

  // O contexto pode trocar enquanto a leitura está em andamento.
  if (!contexto.ativo()) return { indisponiveis: true, confirmados: [] };

  const { data: retornados, error: updateFalhou } = await escopo(
    supabase.from("servicos_prestados").update({ status: novoStatus })
  ).select("id,status");
  if (updateFalhou) throw updateFalhou;
  const confirmados = new Set((retornados || [])
    .filter((linha) => linha.status === novoStatus && solicitados.has(linha.id))
    .map((linha) => linha.id));
  return { indisponiveis: false, confirmados: [...confirmados] };
}
