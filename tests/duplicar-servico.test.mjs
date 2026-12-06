import assert from "node:assert/strict";
import test from "node:test";
import { prepararDuplicacaoServico } from "../src/utils/duplicarServico.js";

const catalogo = {
  clientes: [{ id: "atlas", nome: "Atlas", consultoria_id: "horizonte", ativo: true }],
  canais: [{ id: "c1", consultoria_id: "horizonte", ativo: true }],
  solicitantes: [{ nome: "Solicitante Atlas", cliente_id: "atlas" }],
  demandas: [{ id: "d1", cliente_id: "atlas", consultoria_id: "horizonte" }],
};
const original = Object.freeze({
  id: "original", user_id: "outro-consultor", consultoria_id: "horizonte", status: "Pago",
  data: "2026-12-04", hora_inicial: "09:00:00", hora_final: "09:00:36",
  cliente: "Atlas", solicitante: "Solicitante Atlas", demanda_id: "d1", canal_id: "c1",
  atividade: "Entrega", os_op_dpc: "OS-100", observacoes: "Observação técnica",
  numero_nfs: "NF-40", valor_hora: 200, valor_total: 2, pago_em: "2026-12-05",
});

test("o rascunho copia os campos operacionais válidos sem ID, titular ou dados de faturamento", () => {
  const copia = prepararDuplicacaoServico(original, catalogo, "horizonte");
  assert.equal(copia.vinculosRemovidos, false);
  assert.deepEqual(copia.campos, {
    data: "2026-12-04", hora_inicial: "09:00:00", hora_final: "09:00:36",
    atividade: "Entrega", solicitante: "Solicitante Atlas", cliente: "Atlas", canal_id: "c1",
    status: "Pendente", numero_nfs: "", os_op_dpc: "OS-100", observacoes: "Observação técnica", demanda_id: "d1",
  });
  assert.equal(original.status, "Pago");
  assert.equal(original.numero_nfs, "NF-40");
});

test("não transfere vínculos inativos, de outro cliente ou da outra consultoria", () => {
  const outro = prepararDuplicacaoServico(original, {
    ...catalogo,
    canais: [{ id: "c1", consultoria_id: "farol", ativo: true }],
    demandas: [{ id: "d1", cliente_id: "ipe", consultoria_id: "horizonte" }],
    solicitantes: [{ nome: "Solicitante Atlas", cliente_id: "ipe" }],
  }, "horizonte");
  assert.equal(outro.vinculosRemovidos, true);
  assert.equal(outro.campos.cliente, "Atlas");
  assert.equal(outro.campos.solicitante, "");
  assert.equal(outro.campos.demanda_id, null);
  assert.equal(outro.campos.canal_id, "");

  const inativo = prepararDuplicacaoServico(original, {
    ...catalogo, clientes: [{ ...catalogo.clientes[0], ativo: false }],
  }, "horizonte");
  assert.equal(inativo.campos.cliente, "");
  assert.equal(inativo.campos.demanda_id, null);
});
