import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "./App";
import supabase from "./services/supabase";

jest.mock("./services/supabase", () => ({
  __esModule: true,
  default: {
    auth: { onAuthStateChange: jest.fn(), getSession: jest.fn() },
    from: jest.fn(),
  },
}));
jest.mock("./components/Auth", () => () => <h1>Área Restrita</h1>);
jest.mock("./components/Sidebar", () => ({ setActiveTab }) =>
  <><button onClick={() => setActiveTab("servicos")}>Abrir serviços</button>
    <button onClick={() => setActiveTab("demandas")}>Abrir demandas</button></>);
jest.mock("./components/Dashboard", () => ({ onAbrirServicos }) =>
  <button onClick={() => onAbrirServicos({
    clientes: ["Atlas"], consultores: ["consultor"], inicio: "2026-12-01", fim: "2026-12-07",
  })}>Ver serviços</button>);
jest.mock("./components/ServiceModal", () => ({ isOpen, onSalvo, onClose, formData }) => isOpen
  ? <div>
      <output>{[formData.demanda_id, formData.cliente, formData.canal_id, formData.os_op_dpc].filter(Boolean).join(" | ")}</output>
      <button onClick={() => { onSalvo(); onClose(); }}>Simular serviço salvo</button>
    </div> : null);
jest.mock("./components/DemandList", () => ({ onApontar }) =>
  <><button onClick={() => onApontar("da")}>Apontar Atlas</button>
    <button onClick={() => onApontar("df")}>Apontar Farol</button></>);
jest.mock("./components/Reports", () => () => null);
jest.mock("./components/TeamCalendar", () => () => null);
jest.mock("./utils/gerarRelatorioPDF", () => jest.fn());
jest.mock("./components/ServicesTable", () => ({ servicos, setSelectedIds }) =>
  <div>{servicos.map((item) => (
    <button key={item.id} onClick={() => setSelectedIds((anteriores) => [...anteriores, item.id])}>
      {item.atividade}
    </button>
  ))}</div>);

const contas = {
  primeiro: { user: { id: "user-h", email: "h@example.test" }, access_token: "token-h" },
  segundo: { user: { id: "user-f", email: "f@example.test" }, access_token: "token-f" },
};
const perfil = (id, consultoria_id) => ({
  id, consultoria_id, ativo: true, role: "admin", consultorias: { id: consultoria_id, status: "ativa" },
});
const servico = (id, servicoDoCliente, atividade, consultoria_id) => ({
  id, cliente: servicoDoCliente, atividade, consultoria_id, user_id: "consultor", data: "2026-12-07",
  status: "Pendente", qtd_horas: 4.25, valor_total: 425,
});
const chave = "consultflow:estado-da-sessao";
let emitirEvento;
let sessaoAtual;
let perfis;
let retornoEmMassa;
let gravacoes;
let aguardarConsulta;

function emitir(evento, sessao) {
  sessaoAtual = sessao;
  emitirEvento(evento, sessao);
}

beforeEach(() => {
  jest.clearAllMocks();
  sessionStorage.clear();
  retornoEmMassa = [];
  gravacoes = [];
  aguardarConsulta = null;
  perfis = [perfil("user-h", "horizonte"), perfil("user-f", "farol"),
    { ...perfil("consultor", "horizonte"), nome: "Consultor teste", role: "consultor" }];
  supabase.auth.onAuthStateChange.mockImplementation((callback) => {
    emitirEvento = callback;
    return { data: { subscription: { unsubscribe: jest.fn() } } };
  });
  supabase.auth.getSession.mockImplementation(async () => ({ data: { session: sessaoAtual } }));
  const linhas = {
    clientes: [
      { id: "atlas", nome: "Atlas", consultoria_id: "horizonte" },
      { id: "ipe", nome: "Ipê", consultoria_id: "horizonte" },
      { id: "rubi", nome: "Rubi", consultoria_id: "farol" },
    ],
    solicitantes: [
      { id: "a", nome: "Pessoa Atlas", cliente_id: "atlas", consultoria_id: "horizonte", ativo: true },
      { id: "i", nome: "Pessoa Ipê", cliente_id: "ipe", consultoria_id: "horizonte", ativo: true },
      { id: "f", nome: "Pessoa Farol", cliente_id: "rubi", consultoria_id: "farol", ativo: true },
    ],
    demandas: [
      { id: "da", codigo: 1, titulo: "Demanda Atlas", cliente_id: "atlas", consultoria_id: "horizonte",
        canal_id: "operacoes", os_op_dpc: "OS-123", clientes: { nome: "Atlas", consultoria_id: "horizonte", ativo: true },
        canais: { id: "operacoes", consultoria_id: "horizonte" } },
      { id: "di", codigo: 2, titulo: "Demanda Ipê", cliente_id: "ipe", consultoria_id: "horizonte" },
      { id: "df", codigo: 3, titulo: "Demanda Farol", cliente_id: "rubi", consultoria_id: "farol" },
    ],
    servicos_prestados: [
      servico("a1", "Atlas", "Atlas Um", "horizonte"),
      servico("a2", "Atlas", "Atlas Dois", "horizonte"),
      servico("i1", "Ipê", "Ipê Um", "horizonte"),
      servico("r1", "Rubi", "Rubi Um", "farol"),
    ],
  };
  supabase.from.mockImplementation((tabela) => {
    const filtros = {};
    const listas = {};
    let atualizacao = null;
    const dados = () => (tabela === "profiles" ? perfis : linhas[tabela] || [])
      .filter((linha) => Object.entries(filtros).every(([campo, valor]) => linha[campo] === valor))
      .filter((linha) => Object.entries(listas).every(([campo, valores]) => valores.includes(linha[campo])));
    return {
      select() { return this; },
      eq(campo, valor) { filtros[campo] = valor; return this; },
      in(campo, valores) { listas[campo] = valores; return this; },
      neq() { return this; },
      update(valores) { atualizacao = valores; return this; },
      async order() {
        if (tabela === "servicos_prestados" && aguardarConsulta) await aguardarConsulta;
        return { data: dados() };
      },
      async single() { return { data: dados()[0] }; },
      async maybeSingle() { return { data: dados()[0] ?? null }; },
      then(resolve) {
        if (atualizacao) {
          gravacoes.push({ filtros, listas, atualizacao });
          resolve({ data: retornoEmMassa });
        } else resolve({ data: dados() });
      },
    };
  });
});

async function abrirArea(sessao = contas.primeiro, servicoVisivel = "Atlas Um") {
  act(() => emitir("SIGNED_IN", sessao));
  fireEvent.click(await screen.findByRole("button", { name: "Abrir serviços" }));
  await screen.findAllByRole("button", { name: servicoVisivel });
}

const selecionar = (nome) => fireEvent.click(screen.getAllByRole("button", { name: nome })[0]);

test("a troca de usuário desmonta a seleção, os filtros e a confirmação pendente", async () => {
  localStorage.setItem("filtrosConsultFlow", JSON.stringify({ cliente: ["Outro contexto"] }));
  const { container } = render(<App />);
  await abrirArea();
  selecionar("Atlas Um");
  selecionar("Atlas Dois");
  const inicio = container.querySelector('input[type="date"]');
  fireEvent.change(inicio, { target: { value: "2026-12-01" } });
  expect(screen.getByText("2 selecionado(s)")).toBeInTheDocument();
  fireEvent.change(screen.getByDisplayValue("Alterar Status..."), { target: { value: "Aprovado" } });
  expect(screen.getByText("Alterar Status em Massa?")).toBeInTheDocument();
  expect(JSON.parse(sessionStorage.getItem(chave)).filtros.dataInicio).toBe("2026-12-01");

  act(() => emitir("SIGNED_OUT", null));
  expect(screen.getByText("Área Restrita")).toBeInTheDocument();
  await abrirArea(contas.segundo, "Rubi Um");
  expect(screen.queryByText(/selecionado\(s\)/)).toBeNull();
  expect(screen.queryByText("Alterar Status em Massa?")).toBeNull();
  expect(screen.queryByText("Atlas Um")).toBeNull();
  expect(container.querySelector('input[type="date"]').value).toBe("");
});

test("a alteração da consultoria no mesmo usuário descarta a seleção anterior", async () => {
  render(<App />);
  await abrirArea();
  selecionar("Atlas Um");
  expect(screen.getByText("1 selecionado(s)")).toBeInTheDocument();
  perfis[0] = perfil("user-h", "farol");
  act(() => emitir("SIGNED_IN", contas.primeiro));
  await screen.findByRole("heading", { name: "Dashboard" });
  fireEvent.click(screen.getByRole("button", { name: "Abrir serviços" }));
  expect((await screen.findAllByText("Rubi Um")).length).toBeGreaterThan(0);
  expect(screen.queryByText("1 selecionado(s)")).toBeNull();
  expect(screen.queryByText("Atlas Um")).toBeNull();
});

test("envia pelos serviços selecionados sem filtro e recusa a mistura de clientes", async () => {
  const fetchAnterior = global.fetch;
  const enviar = jest.fn(async () => ({
    ok: true, json: async () => ({ enviados: 2, falhas: 0, semDestinatario: 0 }),
  }));
  global.fetch = enviar;
  try {
    render(<App />);
    await abrirArea();
    selecionar("Atlas Um");
    selecionar("Atlas Dois");
    fireEvent.click(screen.getByTitle("Enviar por Email"));
    await screen.findByText("Pacotes enviados: 2.");
    expect(enviar).toHaveBeenCalledWith("/api/enviar-email", expect.objectContaining({
      headers: expect.objectContaining({ Authorization: "Bearer token-h" }),
      body: JSON.stringify({ clienteId: "atlas", servicoIds: ["a1", "a2"] }),
    }));

    selecionar("Ipê Um");
    await waitFor(() => expect(screen.getByTitle("Enviar por Email")).toBeEnabled());
    fireEvent.click(screen.getByTitle("Enviar por Email"));
    expect(await screen.findByText("Selecione serviços de um único cliente para enviar.")).toBeInTheDocument();
    expect(enviar).toHaveBeenCalledTimes(1);
  } finally {
    global.fetch = fetchAnterior;
  }
});

test("a interface informa retorno parcial sem afirmar que todo o lote foi atualizado", async () => {
  retornoEmMassa = [{ id: "a1", status: "Aprovado" }];
  render(<App />);
  await abrirArea();
  selecionar("Atlas Um");
  selecionar("Atlas Dois");
  fireEvent.change(screen.getByDisplayValue("Alterar Status..."), { target: { value: "Aprovado" } });
  fireEvent.click(screen.getByRole("button", { name: "Sim, alterar" }));
  expect(await screen.findByText(/O banco confirmou 1 de 2 serviços/)).toBeInTheDocument();
  expect(gravacoes).toEqual([{
    filtros: { consultoria_id: "horizonte" },
    listas: { id: ["a1", "a2"] },
    atualizacao: { status: "Aprovado" },
  }]);
  expect(await screen.findByText("1 selecionado(s)")).toBeInTheDocument();
});

test("o filtro de cliente reduz as opções aos vínculos da consultoria atual", async () => {
  render(<App />);
  await abrirArea();
  const abrirFiltro = (label) => {
    const item = screen.getByText(label, { exact: true });
    fireEvent.mouseDown(item);
    fireEvent.click(item);
  };
  abrirFiltro("Clientes...");
  fireEvent.click(screen.getByText("Atlas", { exact: true }));
  abrirFiltro("Solicitantes...");
  expect(screen.getByText("Pessoa Atlas", { exact: true })).toBeInTheDocument();
  expect(screen.queryByText("Pessoa Ipê", { exact: true })).toBeNull();
  expect(screen.queryByText("Pessoa Farol", { exact: true })).toBeNull();
  fireEvent.click(screen.getByText("Pessoa Atlas", { exact: true }));
  abrirFiltro("Demandas...");
  expect(screen.getByText("#1 - Demanda Atlas", { exact: true })).toBeInTheDocument();
  expect(screen.queryByText("#2 - Demanda Ipê", { exact: true })).toBeNull();
  expect(screen.queryByText("#3 - Demanda Farol", { exact: true })).toBeNull();
  abrirFiltro("Atlas");
  fireEvent.click(screen.getByText("Ipê", { exact: true }));
  fireEvent.click(screen.getAllByText("Atlas", { exact: true }).at(-1));
  expect(screen.getByText("Solicitantes...", { exact: true })).toBeInTheDocument();
});

test("Ver serviços usa o mesmo recorte e a confirmação de salvamento faz uma leitura preservando a rolagem", async () => {
  const { container } = render(<App />);
  act(() => emitir("SIGNED_IN", contas.primeiro));
  fireEvent.click(await screen.findByRole("button", { name: "Ver serviços" }));
  await screen.findAllByText("Atlas Um");
  expect(screen.queryByText("Ipê Um")).not.toBeInTheDocument();
  const main = container.querySelector("main");
  expect([...main.querySelectorAll('input[type="date"]')].map(({ value }) => value))
    .toEqual(["2026-12-01", "2026-12-07"]);
  const antes = JSON.parse(sessionStorage.getItem(chave)).filtros;
  expect(antes.cliente).toEqual(["Atlas"]);
  expect(antes.consultor).toEqual(["consultor"]);

  main.scrollTop = 310;
  let finalizar;
  aguardarConsulta = new Promise((resolve) => { finalizar = resolve; });
  fireEvent.click(screen.getByRole("button", { name: "Novo Serviço" }));
  supabase.from.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Simular serviço salvo" }));
  expect(screen.queryByText("Carregando Dados...")).toBeNull();
  main.scrollTop = 0;
  await act(async () => { finalizar(); await aguardarConsulta; });
  await screen.findByText("Serviço cadastrado com sucesso!");
  expect(supabase.from.mock.calls).toEqual([["servicos_prestados"]]);
  expect(container.querySelector("main")).toBe(main);
  expect(main.scrollTop).toBe(310);
  expect(JSON.parse(sessionStorage.getItem(chave)).filtros).toEqual(antes);
});

test("o atalho da demanda recusa outro contexto e preenche os vínculos cadastrados", async () => {
  render(<App />);
  act(() => emitir("SIGNED_IN", contas.primeiro));
  fireEvent.click(await screen.findByRole("button", { name: "Abrir demandas" }));
  fireEvent.click(screen.getByRole("button", { name: "Apontar Farol" }));
  expect(await screen.findByText("A demanda ou seus vínculos não estão disponíveis para lançamento.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Simular serviço salvo" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Apontar Atlas" }));
  expect(await screen.findByText("da | Atlas | operacoes | OS-123")).toBeInTheDocument();
  const tabelas = supabase.from.mock.calls.flat();
  expect(tabelas).toContain("demandas");
});
