import assert from "node:assert/strict";
import test from "node:test";
import { distribuirHorasRapidas, gravarLancamentoRapido } from "../src/utils/lancamentoRapido.js";

const sexta = "2026-07-31";
Object.defineProperty(globalThis, "sessionStorage", {
  configurable: true,
  value: { getItem() {}, setItem() {}, removeItem() {} },
});

test("distribui cada quantidade em dias úteis sem perder frações", () => {
  for (const [horas, esperado] of [
    ["0.01", [0.01]], ["7.5", [7.5]], ["8", [8]], ["8.25", [8, 0.25]],
    ["12", [8, 4]], ["16", [8, 8]], ["23.99", [8, 8, 7.99]], ["24", [8, 8, 8]],
    ["24.01", [8, 8, 8, 0.01]], ["32,4", [8, 8, 8, 8, 0.4]],
  ]) {
    const linhas = distribuirHorasRapidas(sexta, horas);
    assert.deepEqual(linhas.map((dia) => dia.horas), esperado, horas);
    for (const dia of linhas) {
      const segundos = (hora) => hora.split(":").reduce((total, parte) => total * 60 + Number(parte), 0);
      assert.equal(segundos(dia.hora_final) - segundos(dia.hora_inicial), Math.round(dia.horas * 100) * 36);
    }
  }
});

test("pula sábado e domingo na virada de mês e usa a data civil", () => {
  const linhas = distribuirHorasRapidas(sexta, "24.01");
  assert.deepEqual(linhas.map((dia) => dia.data), [sexta, "2026-08-03", "2026-08-04", "2026-08-05"]);
  assert.equal(linhas[0].hora_final, "17:00:00");
  assert.equal(linhas[3].hora_final, "09:00:36");
  assert.equal(distribuirHorasRapidas("2026-08-01", "4")[0].data, "2026-08-03");
  assert.equal(distribuirHorasRapidas("2026-08-02", "4")[0].data, "2026-08-03");
  assert.equal(distribuirHorasRapidas("2026-12-31", "9")[1].data, "2027-01-01");
});

test("rejeita entradas inválidas e preserva o limite operacional do lote", () => {
  for (const valor of ["", "0", "-3", "NaN", "1.001", "8 horas", "2e2", "8000.01"]) {
    assert.deepEqual(distribuirHorasRapidas(sexta, valor), [], valor);
  }
  for (const data of ["", "2026-02-30", "2026-13-01", "0000-12-31"]) {
    assert.deepEqual(distribuirHorasRapidas(data, "8"), [], data);
  }
  assert.equal(distribuirHorasRapidas(sexta, "8000").length, 1000);
});

function exemplo(t, { rate, total, attempts, select } = {}) {
  const linhas = distribuirHorasRapidas(sexta, "8.01").map((dia) => ({
    ...dia,
    user_id: "consultor-teste",
    consultoria_id: "consultoria-teste",
    atividade: t.name,
    ...(rate !== undefined ? { valor_hora: rate } : {}),
  }));
  const registradas = new Map();
  const payloads = [];
  const store = new Map();
  t.mock.method(globalThis.sessionStorage, "getItem", (key) => store.get(key) ?? null);
  t.mock.method(globalThis.sessionStorage, "setItem", (key, value) => store.set(key, value));
  t.mock.method(globalThis.sessionStorage, "removeItem", (key) => store.delete(key));

  function persistir(lote) {
    return lote.map((linha, index) => ({
      ...linha,
      qtd_horas: String(linha.horas),
      ...(total ? { valor_total: total[index] } : {}),
    }));
  }

  const supabase = {
    from(tabela) {
      assert.equal(tabela, "servicos_prestados");
      return {
        insert(lote) {
          payloads.push(lote);
          assert.ok(lote.every((linha) => !("qtd_horas" in linha) && !("valor_total" in linha)));
          return {
            async select(colunas) {
              assert.equal(colunas.includes("valor_total"), rate !== undefined);
              const comportamento = attempts?.[payloads.length - 1];
              if (comportamento === "rejeitado") return { error: { code: "23514" } };
              if (lote.some((linha) => registradas.has(linha.id))) return { error: { code: "23505" } };
              const retorno = persistir(lote);
              retorno.forEach((linha) => registradas.set(linha.id, linha));
              if (comportamento === "perdido") throw new Error("Conexão perdida");
              return { data: retorno };
            },
          };
        },
        select(colunas) {
          assert.equal(colunas.includes("valor_total"), rate !== undefined);
          const filtros = new Map();
          return {
            eq(campo, valor) { filtros.set(campo, valor); return this; },
            async in(campo, ids) {
              assert.equal(campo, "id");
              assert.equal(filtros.get("user_id"), "consultor-teste");
              assert.equal(filtros.get("consultoria_id"), "consultoria-teste");
              return select?.(registradas, ids) ?? { data: ids.map((id) => registradas.get(id)).filter(Boolean) };
            },
          };
        },
      };
    },
  };

  return { supabase, linhas, registradas, payloads, store };
}

test("confirma horas geradas e arredondamento monetário por lançamento", async (t) => {
  const { supabase, linhas, registradas, store } = exemplo(t, { rate: 100.50, total: ["804.00", "1.01"] });
  assert.equal(await gravarLancamentoRapido(supabase, linhas, true), true);
  assert.equal(registradas.size, 2);
  assert.equal(store.size, 0);
});

test("preserva valor nulo e GP não envia nem consulta financeiro", async (t) => {
  const gp = exemplo(t);
  assert.equal(await gravarLancamentoRapido(gp.supabase, gp.linhas, false), true);
  assert.ok(gp.payloads[0].every((linha) => !("valor_hora" in linha)));
  const financeiro = exemplo(t, { rate: null, total: [null, null] });
  assert.equal(await gravarLancamentoRapido(financeiro.supabase, financeiro.linhas, true), true);
});

test("mantém o rascunho e os UUIDs quando o banco recusa o lote", async (t) => {
  const { supabase, linhas, registradas, payloads, store } = exemplo(t, { attempts: ["rejeitado"] });
  assert.equal(await gravarLancamentoRapido(supabase, linhas, false), false);
  assert.equal(registradas.size, 0);
  assert.equal(store.size, 1);
  assert.equal(await gravarLancamentoRapido(supabase, linhas, false), true);
  assert.deepEqual(payloads[1], payloads[0]);
  assert.equal(registradas.size, 2);
});

test("reconcilia uma resposta perdida sem reenviar quando consegue reler", async (t) => {
  const { supabase, linhas, registradas, payloads } = exemplo(t, { attempts: ["perdido"] });
  assert.equal(await gravarLancamentoRapido(supabase, linhas, false), true);
  assert.equal(payloads.length, 1);
  assert.equal(registradas.size, 2);
});

test("recupera os UUIDs após recarregar e uma repetição não duplica o lote", async (t) => {
  let leitura = 0;
  const { supabase, linhas, registradas, payloads, store } = exemplo(t, {
    attempts: ["perdido"],
    select: (linhas, ids) => leitura++ === 0
      ? { error: { code: "offline" } }
      : { data: ids.map((id) => linhas.get(id)) },
  });
  assert.equal(await gravarLancamentoRapido(supabase, linhas, false), false);
  assert.equal(registradas.size, 2);
  assert.equal(store.size, 1);
  const reloaded = await import("../src/utils/lancamentoRapido.js?reloaded");
  assert.equal(await reloaded.gravarLancamentoRapido(supabase, linhas, false), true);
  assert.deepEqual(payloads[1], payloads[0]);
  assert.equal(registradas.size, 2);
  assert.equal(store.size, 0);
});

test("não confirma leitura parcial nem totais monetários incoerentes", async (t) => {
  const parcial = exemplo(t, { attempts: ["perdido"], select: (linhas, ids) => ({ data: [linhas.get(ids[0])] }) });
  assert.equal(await gravarLancamentoRapido(parcial.supabase, parcial.linhas, false), false);
  const valorErrado = exemplo(t, { rate: 100.50, total: [804, 1.00] });
  assert.equal(await gravarLancamentoRapido(valorErrado.supabase, valorErrado.linhas, true), false);
});
