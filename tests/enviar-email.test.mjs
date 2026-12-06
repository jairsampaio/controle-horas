import assert from "node:assert/strict";
import test from "node:test";
import nodemailer from "nodemailer";
import handler from "../api/enviar-email.js";
import { distribuirHorasRapidas } from "../src/utils/lancamentoRapido.js";

const uuid = (suffix) => "00000000-0000-4000-8000-" + String(suffix).padStart(12, "0");
const userId = uuid(1);
const consultoriaId = uuid(2);
const clienteId = uuid(3);
const firstService = uuid(4);
const secondService = uuid(5);
const selection = { clienteId, servicoIds: [firstService] };

const contacts = [
  { id: uuid(6), nome: "Pessoa A", email: "pessoa-a@example.test", coordenador_id: uuid(8) },
  { id: uuid(7), nome: "Pessoa B", email: "pessoa-b@example.test", coordenador_id: uuid(8) },
  { id: uuid(8), nome: "Coordenação", email: "coordenacao@example.test" },
];

function row(id, solicitante, atividade) {
  return { id, data: "2026-08-01", cliente: "Cliente fictício", solicitante, atividade,
    os_op_dpc: "ORDEM", qtd_horas: 8, valor_total: 800, status: "Pago" };
}

function setup(t, overrides = {}) {
  t.mock.method(console, "error", () => {});
  const previousEnv = { ...process.env };
  Object.assign(process.env, {
    REACT_APP_SUPABASE_URL: "https://supabase.example.test",
    REACT_APP_SUPABASE_KEY: "public-test-key",
    EMAIL_USER: "smtp@example.test",
    EMAIL_PASS: "smtp-fixture",
  });
  t.after(() => {
    for (const key of ["REACT_APP_SUPABASE_URL", "REACT_APP_SUPABASE_KEY", "EMAIL_USER", "EMAIL_PASS"]) {
      if (key in previousEnv) process.env[key] = previousEnv[key];
      else delete process.env[key];
    }
  });

  const messages = [];
  const requests = [];
  t.mock.method(nodemailer, "createTransport", () => ({
    async sendMail(message) {
      messages.push(message);
      return overrides.sendMail ? overrides.sendMail(message) : { rejected: [] };
    },
  }));

  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(input);
    const headers = new Headers(init?.headers);
    assert.equal(url.origin, "https://supabase.example.test");
    assert.equal(headers.get("authorization"), "Bearer fixture-session-token");
    requests.push(url);

    if (url.pathname === "/auth/v1/user") {
      if (overrides.authError) return Response.json({ message: "Invalid JWT" }, { status: 401 });
      return Response.json({ id: userId, email: "autor@example.test" });
    }

    const table = url.pathname.split("/").at(-1);
    if (table === "profiles") {
      assert.equal(url.searchParams.get("id"), "eq." + userId);
      const profile = {
        nome: "Autor do relatório",
        role: "consultor",
        ativo: true,
        consultoria_id: consultoriaId,
        consultorias: { id: consultoriaId, status: "ativa" },
        ...overrides.profile,
      };
      return Response.json([profile]);
    }
    if (table === "clientes") {
      assert.equal(url.searchParams.get("id"), "eq." + clienteId);
      assert.equal(url.searchParams.get("consultoria_id"), "eq." + consultoriaId);
      return Response.json(overrides.hiddenClient ? [] : [{ id: clienteId, nome: "Cliente fictício" }]);
    }
    if (table === "servicos_prestados") {
      assert.equal(url.searchParams.get("consultoria_id"), "eq." + consultoriaId);
      assert.equal(url.searchParams.get("cliente"), "eq.Cliente fictício");
      if (overrides.profile?.role === "gp") {
        assert.equal(url.searchParams.get("user_id"), null);
        assert.ok(!url.searchParams.get("select").includes("valor_total"));
      } else {
        assert.equal(url.searchParams.get("user_id"), "eq." + userId);
      }
      const ids = url.searchParams.get("id").slice(4, -1).split(",");
      const records = overrides.services ?? [row(firstService, "Pessoa A", "MARCADOR-ATIVIDADE-A")];
      return Response.json(records.filter((record) => ids.includes(record.id)));
    }
    if (table === "solicitantes") {
      assert.equal(url.searchParams.get("consultoria_id"), "eq." + consultoriaId);
      assert.equal(url.searchParams.get("cliente_id"), "eq." + clienteId);
      assert.equal(url.searchParams.get("ativo"), "eq.true");
      return Response.json(overrides.contacts ?? contacts);
    }
    if (table === "configuracoes") {
      assert.equal(url.searchParams.get("user_id"), "eq." + userId);
      return Response.json([]);
    }
    assert.fail("Unexpected request to " + url.pathname);
  });

  return { messages, requests };
}

async function post(body, headers = { authorization: "Bearer fixture-session-token" }, method = "POST") {
  const res = {
    setHeader() {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
  await handler({ method, body, headers }, res);
  return res;
}

test("exige sessão e rejeita corpo que tenta fornecer o conteúdo ou destinatário", async (t) => {
  const { messages, requests } = setup(t);
  assert.equal((await post(selection, {})).statusCode, 401);
  assert.equal((await post({ ...selection, pdfBase64: "fixture", email: "outro@example.test" })).statusCode, 400);
  assert.equal((await post(selection, {}, "GET")).statusCode, 405);
  assert.equal(messages.length, 0);
  assert.equal(requests.length, 0);
});

test("nega sessão rejeitada sem buscar dados nem enviar e-mail", async (t) => {
  const { messages, requests } = setup(t, { authError: true });
  assert.equal((await post(selection)).statusCode, 401);
  assert.equal(requests.length, 1);
  assert.equal(messages.length, 0);
});

test("nega perfil inativo, consultoria bloqueada e papel sem permissão", async (t) => {
  for (const profile of [
    { ativo: false },
    { consultorias: { id: consultoriaId, status: "bloqueada" } },
    { role: "papel-desconhecido" },
  ]) {
    await t.test(JSON.stringify(profile), async (sub) => {
      const { messages, requests } = setup(sub, { profile });
      assert.equal((await post(selection)).statusCode, 403);
      assert.equal(requests.length, 2);
      assert.equal(messages.length, 0);
    });
  }
});

test("nega a seleção inteira se cliente ou serviço não estiver visível", async (t) => {
  await t.test("cliente", async (sub) => {
    const { messages } = setup(sub, { hiddenClient: true });
    assert.equal((await post(selection)).statusCode, 403);
    assert.equal(messages.length, 0);
  });
  await t.test("serviço", async (sub) => {
    const { messages } = setup(sub);
    const result = await post({ clienteId, servicoIds: [firstService, secondService] });
    assert.equal(result.statusCode, 403);
    assert.equal(messages.length, 0);
  });
});

test("gera PDFs do banco e separa cópias de solicitantes do mesmo coordenador", async (t) => {
  const { messages } = setup(t, { services: [
    row(firstService, "Pessoa A", "MARCADOR-ATIVIDADE-A"),
    row(secondService, "Pessoa B", "MARCADOR-ATIVIDADE-B"),
  ] });
  const res = await post({ clienteId, servicoIds: [firstService, secondService] });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { enviados: 2, falhas: 0, semDestinatario: 0 });
  const [first, second] = messages;
  assert.equal(first.to.address, "coordenacao@example.test");
  assert.equal(second.to.address, first.to.address);
  assert.equal(first.cc.address, "pessoa-a@example.test");
  assert.equal(second.cc.address, "pessoa-b@example.test");
  const firstPdf = first.attachments[0].content.toString("latin1");
  const secondPdf = second.attachments[0].content.toString("latin1");
  assert.match(firstPdf, /^%PDF-/);
  assert.ok(firstPdf.includes("MARCADOR-ATIVIDADE-A"));
  assert.ok(!firstPdf.includes("MARCADOR-ATIVIDADE-B"));
  assert.ok(secondPdf.includes("MARCADOR-ATIVIDADE-B"));
  assert.ok(!secondPdf.includes("MARCADOR-ATIVIDADE-A"));
  assert.ok(firstPdf.includes("Valor Total:"));
  assert.ok(firstPdf.includes("01/08/2026"));
});

test("GP recebe PDF sem valores e rejeições de SMTP aparecem no resultado", async (t) => {
  const { messages } = setup(t, { profile: { role: "gp" }, sendMail: () => ({ rejected: ["pessoa-a@example.test"] }) });
  const res = await post(selection);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { enviados: 0, falhas: 1, semDestinatario: 0 });
  assert.ok(!messages[0].attachments[0].content.toString("latin1").includes("Valor Total:"));
});

test("envia apenas para contatos válidos encontrados sob o cliente", async (t) => {
  const { messages } = setup(t, { contacts: [] });
  assert.equal((await post(selection)).statusCode, 422);
  assert.equal(messages.length, 0);
});

test("o relatório por e-mail inclui as duas datas e as horas fracionadas do modo rápido", async (t) => {
  const services = distribuirHorasRapidas("2026-07-31", "12.25").map((dia, index) => ({
    ...row([firstService, secondService][index], "Pessoa A", "Lançamento rápido"),
    data: dia.data,
    qtd_horas: dia.horas,
    valor_total: dia.horas * 100,
  }));
  const { messages } = setup(t, { services });
  const res = await post({ clienteId, servicoIds: [firstService, secondService] });
  assert.deepEqual(res.body, { enviados: 1, falhas: 0, semDestinatario: 0 });
  const pdf = messages[0].attachments[0].content.toString("latin1");
  for (const trecho of ["31/07/2026", "03/08/2026", "8,00", "4,25", "12,25", "1.225,00"]) {
    assert.ok(pdf.includes(trecho), trecho);
  }
});
