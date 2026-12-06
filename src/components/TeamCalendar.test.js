import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import TeamCalendar from "./TeamCalendar";
import supabase from "../services/supabase";

jest.mock("../services/supabase", () => ({ __esModule: true, default: { from: jest.fn() } }));
jest.mock("react-big-calendar", () => ({ Calendar: () => null, dateFnsLocalizer: () => ({}) }));
jest.mock("react-big-calendar/lib/addons/dragAndDrop", () => () => () => null);
jest.mock("date-fns/format", () => (data, formato) => formato === "yyyy-MM-dd" ? "2026-12-09" : "09:00");
jest.mock("date-fns/parse", () => jest.fn());
jest.mock("date-fns/startOfWeek", () => jest.fn());
jest.mock("date-fns/getDay", () => jest.fn());
jest.mock("date-fns/locale/pt-BR", () => ({}));
jest.mock("date-fns", () => ({ addDays: jest.fn(), subDays: jest.fn(), isSameDay: () => true }));

const evento = {
  id: "agenda-1", consultoria_id: "horizonte", consultor_id: "u1", titulo: "Evento anterior",
  inicio: "2026-12-09T12:00:00Z", fim: "2026-12-09T13:00:00Z", tipo: "execucao",
};

function montar({ gravacoes, eventos = [], respostasLista = [] }) {
  const showToast = jest.fn();
  const ler = jest.fn(() => respostasLista.shift() || { data: eventos });
  const writes = [];
  supabase.from.mockImplementation(() => {
    const filtros = {};
    let write;
    return {
      eq(campo, valor) { filtros[campo] = valor; return this; },
      select() { return this; },
      then(resolve) { resolve(ler()); },
      insert(payload) { write = { payload, tipo: "insert", filtros }; writes.push(write); return this; },
      update(payload) { write = { payload, tipo: "update", filtros }; writes.push(write); return this; },
      async single() { return gravacoes.shift(); },
    };
  });
  render(<TeamCalendar userId="u1" userRole="consultor" consultoriaId="horizonte"
    contextoAtivo={() => true} showToast={showToast} />);
  return { showToast, writes, ler };
}

beforeEach(() => {
  jest.clearAllMocks();
  Object.defineProperty(globalThis, "crypto", {
    configurable: true, value: { randomUUID: () => "id-do-rascunho" },
  });
});

test("Agenda mantém os dados quando o insert falha e usa o mesmo ID ao tentar novamente", async () => {
  const { showToast, writes } = montar({ gravacoes: [
    { data: null, error: { code: "42501" } }, { data: { id: "id-do-rascunho" } },
  ] });
  fireEvent.click(screen.getByRole("button", { name: "Novo" }));
  const titulo = screen.getByPlaceholderText("Reunião, Entrega...");
  fireEvent.change(titulo, { target: { value: "Sessão de teste" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Os dados foram mantidos");
  expect(titulo).toHaveValue("Sessão de teste");
  expect(showToast).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
  await waitFor(() => expect(screen.queryByPlaceholderText("Reunião, Entrega...")).not.toBeInTheDocument());
  expect(writes).toHaveLength(2);
  expect(writes[0].payload).toEqual(writes[1].payload);
  expect(writes[0].payload[0]).toMatchObject({ id: "id-do-rascunho", consultoria_id: "horizonte", consultor_id: "u1" });
  expect(showToast).toHaveBeenCalledWith("Salvo com sucesso!", "sucesso");
});

test("Agenda conserva a edição se a Data API não confirmar nenhuma linha", async () => {
  const { showToast, writes } = montar({ gravacoes: [{ data: null }], eventos: [evento] });
  fireEvent.click(await screen.findByText("Evento anterior"));
  const titulo = screen.getByPlaceholderText("Reunião, Entrega...");
  fireEvent.change(titulo, { target: { value: "Edição mantida" } });
  const horarios = [...titulo.closest("form").querySelectorAll('input[type="time"]')];
  fireEvent.change(horarios[1], { target: { value: "10:00" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Os dados foram mantidos");
  expect(titulo).toHaveValue("Edição mantida");
  expect(writes[0].filtros).toEqual({ id: "agenda-1", consultoria_id: "horizonte", consultor_id: "u1" });
  expect(showToast).not.toHaveBeenCalled();
});

test("erro de carregamento fica na Agenda e só repete a consulta após pedir nova tentativa", async () => {
  const consoleErro = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    const { showToast, ler } = montar({
      gravacoes: [], eventos: [evento], respostasLista: [{ error: { code: "PGRST205" } }],
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar a Agenda");
    expect(ler).toHaveBeenCalledTimes(1);
    expect(showToast).not.toHaveBeenCalled();
    expect(screen.queryByText("Agenda livre neste dia.")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("Evento anterior")).toBeInTheDocument();
    expect(ler).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  } finally {
    consoleErro.mockRestore();
  }
});
