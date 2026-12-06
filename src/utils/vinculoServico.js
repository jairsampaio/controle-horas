export function escopoDaDemanda(query, contexto) {
  const escopo = query.eq("consultoria_id", contexto.consultoriaId);
  return contexto.podeGerenciar ? escopo : escopo.eq("vencedor_id", contexto.usuarioId);
}

export async function consultarDemandaParaLancamento(supabase, demandaId, contexto) {
  const query = supabase.from("demandas")
    .select("id,codigo,titulo,cliente_id,canal_id,os_op_dpc,clientes(id,nome,ativo,consultoria_id),canais(id,nome,consultoria_id)")
    .eq("id", demandaId)
    .neq("status", "Cancelada");
  const { data, error } = await escopoDaDemanda(query, contexto).maybeSingle();
  if (error) throw error;

  const cliente = data?.clientes;
  if (!cliente?.nome || cliente.ativo === false || cliente.consultoria_id !== contexto.consultoriaId) return null;
  if (data.canal_id && data.canais?.consultoria_id !== contexto.consultoriaId) return null;
  return data;
}
