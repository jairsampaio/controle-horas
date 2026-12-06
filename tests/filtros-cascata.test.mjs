import assert from "node:assert/strict";
import test from "node:test";
import { filtrarDemandasPorCanal, resolverFiltrosServicos, restringirPorVinculo } from "../src/utils/filtrosCascata.js";

const filtros = { canal: [], cliente: [], consultor: [], solicitantes: [], demanda: [], status: ["Pago"], dataInicio: "2026-12-01" };
const atlas = { id: "atlas", nome: "Atlas" };
const ipe = { id: "ipe", nome: "Ipê" };
const catalogo = {
  clientes: [atlas, ipe],
  canais: [{ id: "parc", nome: "Parceria" }],
  consultores: [{ id: "u1" }, { id: "u2" }],
  solicitantes: [
    { nome: "Pessoa Atlas", cliente_id: "atlas" },
    { nome: "Pessoa Ipê", cliente_id: "ipe" },
    { nome: "Contato novo", cliente_id: "atlas" },
  ],
  demandas: [
    { id: "a", codigo: 1, titulo: "Atlas", cliente_id: "atlas", canal_id: "parc" },
    { id: "i", codigo: 2, titulo: "Ipê", cliente_id: "ipe", canal_id: null },
    { id: "a2", codigo: 3, titulo: "Atlas futura", cliente_id: "atlas", canal_id: null },
  ],
  servicos: [
    { id: "s1", cliente: "Atlas", user_id: "u1", solicitante: " Pessoa Atlas ", canal_id: "parc", demanda_id: "a" },
    { id: "s2", cliente: "Ipê", user_id: "u2", solicitante: "Pessoa Ipê", canal_id: null, demanda_id: "i" },
    { id: "s3", cliente: "Atlas", user_id: "u2", solicitante: "Contato antigo", canal_id: null, demanda_id: null },
  ],
};

test("o cliente preserva o solicitante e a demanda compatíveis e exibe cadastro sem apontamentos", () => {
  const resultado = resolverFiltrosServicos({
    ...filtros, cliente: ["Atlas"], solicitantes: ["Pessoa Atlas", "Pessoa Ipê"], demanda: ["#1 - Atlas", "#2 - Ipê"],
  }, catalogo);
  assert.deepEqual(resultado.opcoes.solicitantes, ["Contato antigo", "Contato novo", "Pessoa Atlas"]);
  assert.deepEqual(resultado.opcoes.demandas, ["#1 - Atlas", "#3 - Atlas futura", "Sem Demanda"]);
  assert.deepEqual(resultado.filtros.solicitantes, ["Pessoa Atlas"]);
  assert.deepEqual(resultado.filtros.demanda, ["#1 - Atlas"]);
  assert.deepEqual(resultado.filtros.status, ["Pago"]);
  assert.equal(resultado.filtros.dataInicio, "2026-12-01");
  assert.deepEqual(catalogo.servicos.filter(resultado.filtrarServico).map(({ id }) => id), ["s1"]);
});

test("o canal usa os apontamentos de cada cliente e retira só o consultor incompatível", () => {
  const resultado = resolverFiltrosServicos({
    ...filtros, canal: ["Parceria"], cliente: ["Atlas", "Ipê"], consultor: ["u1", "u2"],
    solicitantes: ["Contato antigo", "Pessoa Atlas"], demanda: ["#1 - Atlas", "Sem Demanda"],
  }, catalogo);
  assert.deepEqual(resultado.opcoes.clientes, ["Atlas"]);
  assert.deepEqual(resultado.filtros.cliente, ["Atlas"]);
  assert.deepEqual(resultado.filtros.consultor, ["u1"]);
  assert.deepEqual(resultado.filtros.solicitantes, ["Pessoa Atlas"]);
  assert.deepEqual(resultado.filtros.demanda, ["#1 - Atlas"]);
  const direto = resolverFiltrosServicos({ ...filtros, canal: ["Direto"], cliente: ["Atlas"] }, catalogo);
  assert.deepEqual(direto.opcoes.clientes, ["Atlas", "Ipê"]);
  assert.deepEqual(direto.opcoes.consultores, [{ id: "u2" }]);
  assert.deepEqual(direto.opcoes.demandas, ["#3 - Atlas futura", "Sem Demanda"]);
});

test("sem canal e canal de uma demanda são vínculos diretos para listas e relatórios", () => {
  const resultado = restringirPorVinculo(catalogo.clientes,
    filtrarDemandasPorCanal(catalogo.demandas, ["sem-canal"]), (demanda) => demanda.cliente_id);
  assert.deepEqual(resultado, [atlas, ipe]);
  assert.deepEqual(filtrarDemandasPorCanal(catalogo.demandas, ["parc"]).map(({ id }) => id), ["a"]);
});
