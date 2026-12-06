export const correspondeFiltro = (valores, valor) => !valores.length || valores.includes(valor);

export function manterOpcoesDisponiveis(selecao, valores) {
  const disponiveis = new Set(valores);
  const mantidos = selecao.filter((valor) => disponiveis.has(valor));
  return mantidos.length === selecao.length ? selecao : mantidos;
}

export function restringirPorVinculo(opcoes, registros, lerVinculo, lerOpcao = (item) => item.id) {
  const ids = new Set(registros.map(lerVinculo));
  return opcoes.filter((item) => ids.has(lerOpcao(item)));
}

export const rotuloDemanda = ({ codigo, titulo }) => `#${codigo} - ${titulo}`;
const semDemanda = "Sem Demanda";
const direto = "Direto";
const nomeSolicitante = (nome) => (nome || "").trim();

export function resolverFiltrosServicos(filtros, { servicos, canais, clientes, consultores, solicitantes, demandas }, preservar = false) {
  const canalPorId = new Map(canais.map(({ id, nome }) => [id, nome]));
  const canalDoServico = ({ canal_id }) => canal_id ? canalPorId.get(canal_id) : direto;
  const nomesCanais = [direto, ...canalPorId.values()];
  const canal = manterOpcoesDisponiveis(filtros.canal, nomesCanais);
  const servicosDoCanal = servicos.filter((linha) => correspondeFiltro(canal, canalDoServico(linha)));

  const clientesVinculados = new Set(servicosDoCanal.map(({ cliente }) => cliente));
  const clientesDisponiveis = canal.length
    ? clientes.filter(({ nome }) => clientesVinculados.has(nome) || (preservar && filtros.cliente.includes(nome)))
    : clientes;
  const nomesClientes = clientesDisponiveis.map(({ nome }) => nome);
  const cliente = manterOpcoesDisponiveis(filtros.cliente, nomesClientes);
  const idsClientes = new Set(clientesDisponiveis.filter(({ nome }) => correspondeFiltro(cliente, nome))
    .map(({ id }) => id));
  const servicosDoCliente = servicosDoCanal.filter((linha) => correspondeFiltro(cliente, linha.cliente));

  const consultoresVinculados = new Set(servicosDoCliente.map(({ user_id }) => user_id));
  const consultoresDisponiveis = canal.length || cliente.length
    ? consultores.filter(({ id }) => consultoresVinculados.has(id) || (preservar && filtros.consultor.includes(id)))
    : consultores;
  const consultor = manterOpcoesDisponiveis(filtros.consultor, consultoresDisponiveis.map(({ id }) => id));
  const vinculados = servicosDoCliente.filter((linha) => correspondeFiltro(consultor, linha.user_id));

  const nomesHistoricos = vinculados.map((linha) => nomeSolicitante(linha.solicitante)).filter(Boolean);
  const nomesCadastrados = canal.length || consultor.length ? [] : solicitantes
    .filter(({ cliente_id }) => idsClientes.has(cliente_id))
    .map(({ nome }) => nomeSolicitante(nome)).filter(Boolean);
  const nomesSolicitantes = [...new Set([...nomesCadastrados, ...nomesHistoricos, ...(preservar ? filtros.solicitantes : [])])]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  const solicitantesSelecionados = manterOpcoesDisponiveis(filtros.solicitantes, nomesSolicitantes);

  const demandasUsadas = new Set(vinculados.map(({ demanda_id }) => demanda_id));
  const demandasDisponiveis = demandas.filter((demanda) =>
    idsClientes.has(demanda.cliente_id) &&
    (demandasUsadas.has(demanda.id) || (!consultor.length && correspondeFiltro(canal, canalDoServico(demanda))))
  );
  const nomesDemandas = [...demandasDisponiveis.map(rotuloDemanda), ...(preservar ? filtros.demanda : [])];
  if ((!canal.length && !cliente.length && !consultor.length) || demandasUsadas.has(null) || demandasUsadas.has(undefined)) {
    nomesDemandas.push(semDemanda);
  }
  const demanda = manterOpcoesDisponiveis(filtros.demanda, nomesDemandas);

  const rotulosPorId = new Map(demandas.map((item) => [item.id, rotuloDemanda(item)]));
  const filtrarServico = (linha) =>
    correspondeFiltro(canal, canalDoServico(linha)) &&
    correspondeFiltro(cliente, linha.cliente) &&
    correspondeFiltro(consultor, linha.user_id) &&
    correspondeFiltro(solicitantesSelecionados, nomeSolicitante(linha.solicitante)) &&
    correspondeFiltro(demanda, linha.demanda_id ? rotulosPorId.get(linha.demanda_id) : semDemanda);

  const selecionados = { canal, cliente, consultor, solicitantes: solicitantesSelecionados, demanda };
  return {
    filtros: Object.keys(selecionados).some((campo) => filtros[campo] !== selecionados[campo])
      ? { ...filtros, ...selecionados }
      : filtros,
    opcoes: {
      canais: nomesCanais, clientes: nomesClientes, consultores: consultoresDisponiveis,
      solicitantes: nomesSolicitantes, demandas: [...new Set(nomesDemandas)],
    },
    filtrarServico,
  };
}

export const canalDaDemanda = (demanda) => demanda.canal_id || "sem-canal";

export function filtrarDemandasPorCanal(demandas, canais) {
  return demandas.filter((demanda) => correspondeFiltro(canais, canalDaDemanda(demanda)));
}
