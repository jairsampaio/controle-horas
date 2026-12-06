import React, { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ServiceModal from "./ServiceModal";
import supabase from "../services/supabase";
import { gravarLancamentoRapido } from "../utils/lancamentoRapido";

jest.mock("../services/supabase", () => ({
  __esModule: true,
  default: { auth: { getUser: jest.fn() }, from: jest.fn() },
}));
jest.mock("../utils/lancamentoRapido", () => ({
  ...jest.requireActual("../utils/lancamentoRapido"),
  gravarLancamentoRapido: jest.fn(),
}));

const clientes = [{ id: "cliente-1", nome: "Cliente de teste" }];
const base = {
  cliente: clientes[0].nome, solicitante: "Pessoa de teste", data: "2026-07-31",
  hora_inicial: "10:15", hora_final: "12:45", atividade: "Atividade fictícia",
  canal_id: "", demanda_id: "", numero_nfs: "", observacoes: "", os_op_dpc: "", status: "Pendente",
};
const update = jest.fn();
const insert = jest.fn();
const onSalvo = jest.fn();
const onClose = jest.fn();

function Modal({ initial = base, isEditing = false }) {
  const [formData, setFormData] = useState(initial);
  return <ServiceModal isOpen isEditing={isEditing} onClose={onClose} onSalvo={onSalvo}
    contexto={{ usuarioId: "user-1", consultoriaId: "consultoria-1", podeGerenciar: true, ativo: () => true }}
    formData={formData} setFormData={setFormData} clientes={clientes} canViewFinancial={false} />;
}

function gravacao(resultado) {
  return { eq() { return this; }, select() { return this; }, single: async () => resultado };
}

beforeEach(() => {
  jest.clearAllMocks();
  supabase.auth.getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
  supabase.from.mockImplementation((tabela) => ({
    select: () => ({
      eq() { return this; },
      neq() { return this; },
      order: async () => ({ data: tabela === "solicitantes" ? [{ nome: base.solicitante }] : [] }),
      single: async () => ({ data: { consultoria_id: "consultoria-1", user_id: "dono-original", role: "gp", ativo: true } }),
    }),
    update,
    insert,
  }));
});

test("mostra a distribuição antes de confirmar e preserva horários detalhados", async () => {
  const { baseElement } = render(<Modal />);
  await screen.findByRole("option", { name: base.solicitante });
  fireEvent.click(screen.getByRole("button", { name: "Rápido (Lote)" }));
  const confirmar = screen.getByRole("button", { name: "Confirmar lançamento" });
  expect(confirmar).toBeDisabled();
  fireEvent.change(screen.getByRole("spinbutton", { name: /qtd. horas totais/i }), { target: { value: "12.25" } });
  expect(screen.getByText("31/07/2026 · 09:00 às 17:00 · 8,00h")).toBeInTheDocument();
  expect(screen.getByText("03/08/2026 · 09:00 às 13:15 · 4,25h")).toBeInTheDocument();
  expect(gravarLancamentoRapido).not.toHaveBeenCalled();
  expect(confirmar).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Detalhado" }));
  const horarios = Array.from(baseElement.querySelectorAll('input[type="time"]'));
  expect(horarios.map((input) => input.value)).toEqual(["10:15", "12:45"]);
});

test("dois envios durante a gravação geram uma chamada e a falha mantém a prévia", async () => {
  let concluir;
  gravarLancamentoRapido.mockImplementationOnce(() => new Promise((resolve) => { concluir = resolve; }));
  render(<Modal />);
  await screen.findByRole("option", { name: base.solicitante });
  fireEvent.click(screen.getByRole("button", { name: "Rápido (Lote)" }));
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "16" } });
  const form = screen.getByRole("button", { name: "Confirmar lançamento" }).closest("form");
  fireEvent.submit(form);
  fireEvent.submit(form);
  await waitFor(() => expect(gravarLancamentoRapido).toHaveBeenCalledTimes(1));
  const lote = gravarLancamentoRapido.mock.calls[0][1];
  expect(lote.map(({ data, horas }) => [data, horas])).toEqual([["2026-07-31", 8], ["2026-08-03", 8]]);
  expect(lote[0]).not.toHaveProperty("valor_hora");
  concluir(false);
  expect(await screen.findByText(/não foi possível confirmar a gravação/i)).toBeInTheDocument();
  expect(screen.getByRole("spinbutton")).toHaveValue(16);
  expect(screen.getByText("03/08/2026 · 09:00 às 17:00 · 8,00h")).toBeInTheDocument();
});

test("editar um lançamento fracionário preserva os segundos e o dono original", async () => {
  update.mockReturnValue(gravacao({ error: { message: "Falha simulada" } }));
  const { baseElement } = render(<Modal isEditing initial={{
    ...base, id: "registro-1", hora_inicial: "09:00:00", hora_final: "09:00:36",
  }} />);
  await screen.findByRole("option", { name: base.solicitante });
  const fim = baseElement.querySelectorAll('input[type="time"]')[1];
  expect(fim).toHaveAttribute("step", "1");
  expect(fim).toBeValid();
  fireEvent.submit(screen.getByRole("button", { name: "Salvar" }).closest("form"));
  await screen.findByText(/falha simulada/i);
  expect(update).toHaveBeenCalledWith(expect.objectContaining({
    horas: 0.01, hora_final: "09:00:36", user_id: "dono-original",
  }));
  expect(onSalvo).not.toHaveBeenCalled();
});

test("confirma cadastro e edição sem recarregar a página nem gravar duas vezes", async () => {
  insert.mockReturnValue(gravacao({ data: { id: "novo" } }));
  update.mockReturnValue(gravacao({ data: { id: "existente" } }));
  const primeiro = render(<Modal />);
  await screen.findByRole("option", { name: base.solicitante });
  fireEvent.submit(screen.getByRole("button", { name: "Salvar" }).closest("form"));
  await waitFor(() => expect(onSalvo).toHaveBeenCalledTimes(1));
  expect(insert).toHaveBeenCalledTimes(1);
  expect(update).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalledTimes(1);
  primeiro.unmount();

  render(<Modal isEditing initial={{ ...base, id: "existente" }} />);
  await screen.findByRole("option", { name: base.solicitante });
  fireEvent.submit(screen.getByRole("button", { name: "Salvar" }).closest("form"));
  await waitFor(() => expect(onSalvo).toHaveBeenCalledTimes(2));
  expect(insert).toHaveBeenCalledTimes(1);
  expect(update).toHaveBeenCalledTimes(1);
});
