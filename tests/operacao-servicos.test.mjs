import assert from "node:assert/strict";
import test from "node:test";
import { dataNoPeriodo, periodoDoDashboard } from "../src/utils/periodoServicos.js";
import { consultarDemandaParaLancamento } from "../src/utils/vinculoServico.js";
import { resolverFiltrosServicos } from "../src/utils/filtrosCascata.js";

test("o recorte do Dashboard usa as mesmas datas civis inclusivas na lista e cobre a virada de ano", () => {
  const hoje = new Date(2027, 0, 5, 23, 30);
  assert.deepEqual(periodoDoDashboard("mes_anterior", hoje), { inicio: "2026-12-01", fim: "2026-12-31" });
  const atual = periodoDoDashboard("ano_atual", hoje);
  assert.deepEqual(atual, { inicio: "2027-01-01", fim: "2027-01-05" });
  assert.equal(dataNoPeriodo("2027-01-05", atual), true);
  assert.equal(dataNoPeriodo("2027-01-06", atual), false);
  assert.equal(dataNoPeriodo("1980-01-01", periodoDoDashboard("tudo", hoje)), true);
});

test("o atalho de demanda consulta a consultoria e o responsável e rejeita vínculo externo", async () => {
  const filtros = [];
  const demanda = { id: "d1", canal_id: "c1", clientes: { nome: "Atlas", consultoria_id: "horizonte" },
    canais: { id: "c1", consultoria_id: "farol" } };
  const query = {
    select() { return this; },
    eq(campo, valor) { filtros.push([campo, valor]); return this; },
    neq(campo, valor) { filtros.push([campo, valor]); return this; },
    async maybeSingle() { return { data: demanda }; },
  };
  const contexto = { consultoriaId: "horizonte", usuarioId: "u1", podeGerenciar: false };
  assert.equal(await consultarDemandaParaLancamento({ from: () => query }, "d1", contexto), null);
  assert.deepEqual(filtros, [["id", "d1"], ["status", "Cancelada"], ["consultoria_id", "horizonte"], ["vencedor_id", "u1"]]);
  demanda.canais.consultoria_id = "horizonte";
  assert.equal(await consultarDemandaParaLancamento({ from: () => query }, "d1", contexto), demanda);
});

test("salvar a última linha compatível deixa o recorte vazio e mantém os filtros ativos", () => {
  const filtros = { cliente: ["Atlas"], canal: ["Operações"], consultor: ["u1"], solicitantes: ["Pessoa A"], demanda: ["#1 - Entrega"] };
  const catalogo = {
    clientes: [{ id: "a", nome: "Atlas" }, { id: "i", nome: "Ipê" }],
    canais: [{ id: "c", nome: "Operações" }],
    consultores: [{ id: "u1" }, { id: "u2" }],
    solicitantes: [],
    demandas: [],
    servicos: [{ cliente: "Ipê", canal_id: "c", user_id: "u2" }],
  };
  const aposSalvar = resolverFiltrosServicos(filtros, catalogo, true);
  assert.deepEqual(aposSalvar.filtros, filtros);
  assert.equal(catalogo.servicos.filter(aposSalvar.filtrarServico).length, 0);
  assert.deepEqual(aposSalvar.opcoes.consultores.map(({ id }) => id), ["u1"]);
  assert.deepEqual(resolverFiltrosServicos(filtros, catalogo).filtros.cliente, []);
});
