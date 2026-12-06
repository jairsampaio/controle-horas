import assert from "node:assert/strict";
import test from "node:test";
import { atualizarStatusSelecionados, obterServicosSelecionados, prepararEnvioRelatorio } from "../src/utils/selecaoServicos.js";

const atlas = { id: "1", cliente: "Atlas" };
const outroAtlas = { id: "2", cliente: "Atlas" };
const ipe = { id: "3", cliente: "Ipê" };
const servicos = [atlas, outroAtlas, ipe];
const clientes = [{ id: "atlas", nome: "Atlas" }, { id: "ipe", nome: "Ipê" }];

test("uma seleção inválida é recusada por inteiro e IDs repetidos são deduplicados", () => {
  assert.equal(obterServicosSelecionados(["1", "outra-consultoria"], servicos), null);
  assert.deepEqual(obterServicosSelecionados(["1", "1", "2"], servicos), [atlas, outroAtlas]);
});

test("a seleção define o cliente e o filtro atende o envio sem seleção individual", () => {
  assert.deepEqual(prepararEnvioRelatorio([atlas, outroAtlas], [ipe], clientes, ["Ipê"]),
    { clienteId: "atlas", servicoIds: ["1", "2"] });
  assert.deepEqual(prepararEnvioRelatorio([], servicos, clientes, ["Ipê"]),
    { clienteId: "ipe", servicoIds: ["3"] });
  assert.match(prepararEnvioRelatorio([atlas, ipe], servicos, clientes, []).erro, /um único cliente/);
  assert.match(prepararEnvioRelatorio([], servicos, clientes, ["Atlas", "Ipê"]).erro, /um único cliente/);
  assert.match(prepararEnvioRelatorio([], servicos, clientes, []).erro, /filtro/);
});

function banco(atuais, retornados) {
  const consultas = [];
  return {
    consultas,
    from(nome) {
      assert.equal(nome, "servicos_prestados");
      let consulta;
      const query = {
        select(colunas) {
          if (!consulta) {
            consulta = { tipo: "leitura", filtros: {} };
            consultas.push(consulta);
          }
          consulta.colunas = colunas;
          return this;
        },
        update(dados) {
          consulta = { tipo: "update", dados, filtros: {} };
          consultas.push(consulta);
          return this;
        },
        eq(campo, valor) { consulta.filtros[campo] = valor; return this; },
        in(campo, ids) { consulta.filtros[campo] = ids; return this; },
        then(resolve) { resolve({ data: consulta.tipo === "leitura" ? atuais : retornados }); },
      };
      return query;
    },
  };
}

const contexto = { consultoriaId: "horizonte", usuarioId: "consultor", podeGerenciar: false, ativo: () => true };

test("não envia atualização se uma linha não estiver autorizada ou se o contexto mudar durante a leitura", async () => {
  const parcial = banco([atlas], []);
  assert.deepEqual(await atualizarStatusSelecionados(parcial, ["1", "2"], "Pago", contexto),
    { indisponiveis: true, confirmados: [] });
  assert.deepEqual(parcial.consultas.map(({ tipo }) => tipo), ["leitura"]);

  let chamadas = 0;
  const contextoTrocado = banco([atlas], []);
  assert.deepEqual(await atualizarStatusSelecionados(contextoTrocado, ["1"], "Pago", {
    ...contexto, ativo: () => ++chamadas === 1,
  }), { indisponiveis: true, confirmados: [] });
  assert.equal(contextoTrocado.consultas.length, 1);
});

test("restringe leitura e update ao mesmo escopo e confirma apenas o status realmente retornado", async () => {
  const parcial = banco([atlas, outroAtlas], [{ id: "1", status: "Pago" }, { id: "2", status: "Aprovado" }]);
  assert.deepEqual(await atualizarStatusSelecionados(parcial, ["1", "2"], "Pago", contexto),
    { indisponiveis: false, confirmados: ["1"] });
  const filtros = { consultoria_id: "horizonte", user_id: "consultor", id: ["1", "2"] };
  assert.deepEqual(parcial.consultas.map((consulta) => consulta.filtros), [filtros, filtros]);
  assert.equal(parcial.consultas[1].colunas, "id,status");

  const zero = banco([atlas], []);
  assert.deepEqual(await atualizarStatusSelecionados(zero, ["1"], "Pago", { ...contexto, podeGerenciar: true }),
    { indisponiveis: false, confirmados: [] });
  assert.equal(zero.consultas[1].filtros.user_id, undefined);
});
