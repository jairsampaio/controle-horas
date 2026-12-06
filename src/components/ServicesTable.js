import React, { useEffect, useRef } from "react";
import {
  Edit2,
  Trash2,
  Calendar,
  ArrowUp,
  ArrowDown,
  Building2,
  Copy,
  Clock,
} from "lucide-react";

import { formatCurrency, formatHours } from "../utils/formatters";

const ServicesTable = ({
  servicos,
  onStatusChange,
  onEdit,
  onDelete,
  onDuplicate,
  onSort,
  sortConfig,

  // Neste componente, isAdmin significa:
  // pode visualizar/gerenciar a operação da equipe.
  // Portanto, Admin e GP recebem true.
  isAdmin,

  // Controla exclusivamente a exibição de valores financeiros.
  canViewFinancial = true,

  // Props de seleção
  selectedIds = [],
  setSelectedIds,
}) => {
  const headerCheckboxRef = useRef(null);

  // =========================================================
  // SELEÇÃO
  // =========================================================

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      const idsVisiveis = servicos.map((servico) => servico.id);

      const novaSelecao = [...new Set([...selectedIds, ...idsVisiveis])];

      setSelectedIds(novaSelecao);
    } else {
      const idsVisiveis = servicos.map((servico) => servico.id);

      const novaSelecao = selectedIds.filter((id) => !idsVisiveis.includes(id));

      setSelectedIds(novaSelecao);
    }
  };

  const handleSelectOne = (id) => {
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((itemId) => itemId !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  const allSelected =
    servicos.length > 0 &&
    servicos.every((servico) => selectedIds.includes(servico.id));

  const isIndeterminate =
    servicos.some((servico) => selectedIds.includes(servico.id)) &&
    !allSelected;

  useEffect(() => {
    if (headerCheckboxRef.current) {
      headerCheckboxRef.current.indeterminate = isIndeterminate;
    }
  }, [isIndeterminate]);

  // =========================================================
  // HELPERS
  // =========================================================

  const formatData = (dataStr) => {
    return new Date(dataStr + "T00:00:00").toLocaleDateString("pt-BR");
  };

  const getAvatarColor = (name) => {
    const colors = [
      "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
      "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
      "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
      "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300",
      "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300",
      "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300",
    ];

    const index = (name || "?").charCodeAt(0) % colors.length;

    return colors[index];
  };

  const SortIcon = ({ column }) => {
    if (sortConfig.key !== column) {
      return <div className="w-4" />;
    }

    return sortConfig.direction === "asc" ? (
      <ArrowUp size={14} />
    ) : (
      <ArrowDown size={14} />
    );
  };

  const getCanalNome = (servico) => {
    if (servico.canais && servico.canais.nome) {
      return servico.canais.nome;
    }

    if (servico.canal_id) {
      return "Parceiro";
    }

    return "-";
  };

  // =========================================================
  // SEM DADOS
  // =========================================================

  if (servicos.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm">
        <div className="bg-indigo-50 dark:bg-indigo-900/20 p-4 rounded-full mb-4 animate-pulse">
          <Calendar size={40} className="text-indigo-400" />
        </div>

        <h3 className="text-xl font-semibold text-gray-800 dark:text-white">
          Nenhum serviço encontrado
        </h3>

        <p className="text-gray-500 dark:text-gray-400 max-w-sm mt-2">
          Sua lista está limpa.
        </p>
      </div>
    );
  }

  return (
    <>
      {/* =================================================== */}
      {/* MOBILE */}
      {/* =================================================== */}

      <div className="md:hidden space-y-4">
        {servicos.map((servico) => {
          const isSelected = selectedIds.includes(servico.id);

          return (
            <div
              key={servico.id}
              className={`bg-white dark:bg-gray-800 p-4 rounded-xl shadow-sm border transition-all relative overflow-hidden ${
                isSelected
                  ? "border-indigo-500 ring-1 ring-indigo-500 dark:border-indigo-400"
                  : "border-gray-100 dark:border-gray-700"
              }`}
            >
              {/* CHECKBOX */}
              <div className="absolute top-4 right-4 z-10">
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => handleSelectOne(servico.id)}
                  className="w-5 h-5 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                />
              </div>

              {getCanalNome(servico) !== "-" && (
                <div className="absolute left-0 top-0 bottom-0 w-1 bg-indigo-500 dark:bg-indigo-400" />
              )}

              <div className="flex justify-between items-start pl-2 pr-8">
                <div className="flex flex-col">
                  <span className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider flex items-center gap-1">
                    {getCanalNome(servico) !== "-" && <Building2 size={10} />}

                    {getCanalNome(servico)}
                  </span>

                  <div className="flex items-center gap-2 text-gray-600 dark:text-gray-300 font-medium text-sm mt-1">
                    <Calendar size={16} />

                    {formatData(servico.data)}
                  </div>
                </div>
              </div>

              {/* CLIENTE */}
              <div className="space-y-1 pl-2 mt-2">
                <div className="flex items-center gap-2 font-bold text-gray-800 dark:text-white text-lg">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-xs ${getAvatarColor(
                      servico.cliente
                    )}`}
                  >
                    {(servico.cliente || "?").charAt(0)}
                  </div>

                  {servico.cliente}
                </div>

                <div className="text-sm text-gray-500 dark:text-gray-400 pl-10 flex flex-col">
                  <span className="font-medium text-gray-700 dark:text-gray-300">
                    {servico.atividade}
                  </span>

                  <span className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                    Solicitante: {servico.solicitante || "-"}
                  </span>

                  {/* ADMIN E GP VEEM O CONSULTOR */}
                  {isAdmin && (
                    <span className="text-xs text-indigo-500 dark:text-indigo-400 mt-1">
                      Consultor: {servico.profiles?.nome || "Não identificado"}
                    </span>
                  )}
                </div>
              </div>

              {/* VALOR / HORAS / STATUS */}
              <div className="pt-3 border-t border-gray-50 dark:border-gray-700 flex justify-between items-center pl-2 mt-2">
                <div className="flex flex-col">
                  {/* SOMENTE QUEM PODE VER FINANCEIRO */}
                  {canViewFinancial && (
                    <div className="font-bold text-gray-900 dark:text-white text-lg">
                      {formatCurrency(servico.valor_total)}
                    </div>
                  )}

                  {/* GP VÊ HORAS EM DESTAQUE */}
                  {!canViewFinancial && (
                    <div className="font-bold text-indigo-600 dark:text-indigo-400 text-lg flex items-center gap-1">
                      <Clock size={17} />

                      {formatHours(servico.qtd_horas)}
                    </div>
                  )}

                  {/* QUEM VÊ FINANCEIRO TAMBÉM VÊ AS HORAS */}
                  {canViewFinancial && (
                    <span className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                      {formatHours(servico.qtd_horas)}
                    </span>
                  )}

                  <span
                    className={`text-xs px-2 py-0.5 rounded-full font-bold w-fit mt-1 ${
                      servico.status === "Pago"
                        ? "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300"
                        : servico.status === "NF Emitida"
                        ? "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300"
                        : servico.status === "Aprovado"
                        ? "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-300"
                        : servico.status === "Em aprovação"
                        ? "bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300"
                        : "bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300"
                    }`}
                  >
                    {servico.status}
                  </span>
                </div>

                <div className="flex gap-2">
                  {onDuplicate && (
                    <button
                      type="button"
                      onClick={() => onDuplicate(servico)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-600 dark:bg-indigo-900/20 dark:text-indigo-400"
                    >
                      <Copy size={14} /> Duplicar
                    </button>
                  )}

                  <button
                    onClick={() => onEdit(servico)}
                    className="p-2 text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 rounded-lg"
                    title="Editar"
                  >
                    <Edit2 size={16} />
                  </button>

                  <button
                    onClick={() => onDelete(servico.id)}
                    className="p-2 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 rounded-lg"
                    title="Excluir"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {servicos.length === 0 && (
          <div className="text-center py-8 text-gray-500">
            Nenhum serviço encontrado.
          </div>
        )}
      </div>

      {/* =================================================== */}
      {/* DESKTOP */}
      {/* =================================================== */}

      <div className="hidden md:block rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm bg-white dark:bg-gray-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px]">
            <thead className="bg-gray-50 dark:bg-gray-900/50">
              <tr>
                {/* CHECKBOX */}
                <th className="px-4 py-4 w-10">
                  <input
                    type="checkbox"
                    ref={headerCheckboxRef}
                    checked={allSelected}
                    onChange={handleSelectAll}
                    className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                </th>

                {/* DATA */}
                <th
                  className="px-6 py-4 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700/50 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors group select-none w-32"
                  onClick={() => onSort("data")}
                >
                  <div className="flex items-center gap-1">
                    Data
                    <SortIcon column="data" />
                  </div>
                </th>

                {/* CANAL */}
                <th className="px-6 py-4 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider w-40">
                  Canal
                </th>

                {/* CLIENTE */}
                <th className="px-6 py-4 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Cliente / Solicitante
                </th>

                {/* CONSULTOR - ADMIN E GP */}
                {isAdmin && (
                  <th className="px-6 py-4 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    Consultor
                  </th>
                )}

                {/* ATIVIDADE */}
                <th className="px-6 py-4 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider min-w-[200px]">
                  Atividade
                </th>

                {/* FINANCEIRO / HORAS */}
                <th className="px-6 py-4 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  {canViewFinancial ? "Valor / Horas" : "Horas"}
                </th>

                {/* STATUS */}
                <th className="px-6 py-4 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Status
                </th>

                {/* AÇÕES */}
                <th className="px-6 py-4 text-right text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Ações
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {servicos.map((servico) => {
                const isSelected = selectedIds.includes(servico.id);

                return (
                  <tr
                    key={servico.id}
                    className={`group transition-colors duration-150 ${
                      isSelected
                        ? "bg-indigo-50 dark:bg-indigo-900/10"
                        : "hover:bg-gray-50 dark:hover:bg-gray-700/30"
                    }`}
                  >
                    {/* CHECKBOX */}
                    <td className="px-4 py-4 whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleSelectOne(servico.id)}
                        className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      />
                    </td>

                    {/* DATA */}
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600 dark:text-gray-300">
                      <div className="flex items-center gap-2">
                        <Calendar
                          size={14}
                          className="text-gray-400 dark:text-gray-500"
                        />

                        {formatData(servico.data)}
                      </div>
                    </td>

                    {/* CANAL */}
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        {getCanalNome(servico) !== "-" ? (
                          <>
                            <Building2 size={14} className="text-indigo-400" />

                            <span
                              className="text-sm font-medium text-gray-700 dark:text-gray-300 max-w-[150px] truncate"
                              title={getCanalNome(servico)}
                            >
                              {getCanalNome(servico)}
                            </span>
                          </>
                        ) : (
                          <span className="text-xs text-gray-400 dark:text-gray-500 italic">
                            Direto
                          </span>
                        )}
                      </div>
                    </td>

                    {/* CLIENTE */}
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <div
                          className={`flex-shrink-0 h-8 w-8 rounded-full flex items-center justify-center font-bold text-xs ${getAvatarColor(
                            servico.cliente
                          )}`}
                        >
                          {(servico.cliente || "?").charAt(0)}
                        </div>

                        <div className="ml-3">
                          <div className="text-sm font-bold text-gray-900 dark:text-white">
                            {servico.cliente}
                          </div>

                          <div className="text-xs text-gray-500 dark:text-gray-400">
                            {servico.solicitante || "-"}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* CONSULTOR */}
                    {isAdmin && (
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm font-medium text-gray-700 dark:text-gray-300">
                          {servico.profiles?.nome || "Não identificado"}
                        </div>
                      </td>
                    )}

                    {/* ATIVIDADE */}
                    <td className="px-6 py-4">
                      <div
                        className="text-sm text-gray-600 dark:text-gray-300 max-w-xs truncate"
                        title={servico.atividade}
                      >
                        {servico.atividade}
                      </div>
                    </td>

                    {/* VALOR / HORAS */}
                    <td className="px-6 py-4 whitespace-nowrap">
                      {canViewFinancial && (
                        <div className="text-sm font-bold text-gray-900 dark:text-white">
                          {formatCurrency(servico.valor_total)}
                        </div>
                      )}

                      <div
                        className={`${
                          canViewFinancial
                            ? "text-xs text-gray-500 dark:text-gray-400 mt-0.5"
                            : "text-sm font-bold text-indigo-600 dark:text-indigo-400"
                        }`}
                      >
                        {formatHours(servico.qtd_horas)}
                      </div>
                    </td>

                    {/* STATUS */}
                    <td className="px-6 py-4 whitespace-nowrap">
                      <select
                        value={servico.status}
                        onChange={(e) =>
                          onStatusChange(servico.id, e.target.value)
                        }
                        className={`text-xs font-semibold px-3 py-1 rounded-full border-0 cursor-pointer transition-colors focus:ring-2 focus:ring-offset-1 dark:focus:ring-offset-gray-800 ${
                          servico.status === "Pago"
                            ? "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 hover:bg-green-200"
                            : servico.status === "NF Emitida"
                            ? "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 hover:bg-blue-200"
                            : servico.status === "Aprovado"
                            ? "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-300 hover:bg-yellow-200"
                            : servico.status === "Em aprovação"
                            ? "bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300 hover:bg-orange-200"
                            : "bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200"
                        }`}
                      >
                        <option value="Pendente">Pendente</option>

                        <option value="Em aprovação">Em aprovação</option>

                        <option value="Aprovado">Aprovado</option>

                        <option value="NF Emitida">NF Emitida</option>

                        <option value="Pago">Pago</option>
                      </select>
                    </td>

                    {/* AÇÕES */}
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <div className="flex items-center justify-end gap-2">
                        {onDuplicate && (
                          <button
                            type="button"
                            onClick={() => onDuplicate(servico)}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-900/20"
                          >
                            <Copy size={14} /> Duplicar
                          </button>
                        )}

                        <div className="flex gap-2 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100">
                        <button
                          onClick={() => onEdit(servico)}
                          className="text-gray-400 dark:text-gray-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors p-1 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 rounded"
                          title="Editar"
                        >
                          <Edit2 size={18} />
                        </button>

                        <button
                          onClick={() => onDelete(servico.id)}
                          className="text-gray-400 dark:text-gray-500 hover:text-red-600 dark:hover:text-red-400 transition-colors p-1 hover:bg-red-50 dark:hover:bg-red-900/20 rounded"
                          title="Excluir"
                        >
                          <Trash2 size={18} />
                        </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {servicos.length === 0 && (
                <tr>
                  <td
                    colSpan={isAdmin ? 9 : 8}
                    className="text-center py-8 text-gray-500"
                  >
                    Nenhum serviço encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
};

export default ServicesTable;
