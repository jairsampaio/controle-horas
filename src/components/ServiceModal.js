import React, { useState, useEffect, useRef } from "react";
import ReactDOM from "react-dom";
import {
  X,
  Save,
  Clock,
  User,
  FileText,
  Calendar,
  Activity,
  RotateCcw,
  Building2,
  AlertCircle,
  Info,
  Trash2,
  Briefcase,
  Check,
  Search,
  FileDigit,
  DollarSign,
  AlertTriangle,
} from "lucide-react";
import supabase from "../services/supabase";
import ConfirmModal from "./ConfirmModal";
import { formatHours } from "../utils/formatters";
import { resolveProfileRole } from "../utils/resolveProfileRole";
import { consultarDemandaParaLancamento, escopoDaDemanda } from "../utils/vinculoServico";
import {
  distribuirHorasRapidas,
  gravarLancamentoRapido,
  MAX_HORAS_RAPIDAS,
} from "../utils/lancamentoRapido";

// --- HELPER DE CÁLCULO DE HORAS (INPUT) ---
const calcularDiferencaHoras = (inicio, fim) => {
  if (!inicio || !fim) return 0;

  try {
    const [h1, m1, s1 = 0] = inicio.split(":").map(Number);
    const [h2, m2, s2 = 0] = fim.split(":").map(Number);

    if (![h1, m1, s1, h2, m2, s2].every(Number.isFinite)) {
      return 0;
    }

    const segundosInicio = h1 * 3600 + m1 * 60 + s1;
    const segundosFim = h2 * 3600 + m2 * 60 + s2;

    let diffSegundos = segundosFim - segundosInicio;

    if (diffSegundos < 0) {
      diffSegundos += 24 * 3600;
    }

    return diffSegundos / 3600;
  } catch (e) {
    return 0;
  }
};

const ServiceModal = ({
  isOpen,
  onClose,
  onSalvo,
  onDelete,
  contexto,
  origemDemanda,
  demandaEditada,
  formData,
  setFormData,
  clientes,
  isEditing,

  // Admin e Consultor = true
  // GP = false
  canViewFinancial = true,
}) => {
  const [loading, setLoading] = useState(false);

  // Listas
  const [listaSolicitantes, setListaSolicitantes] = useState([]);
  const [loadingSolicitantes, setLoadingSolicitantes] = useState(false);
  const [listaCanais, setListaCanais] = useState([]);
  const [listaDemandas, setListaDemandas] = useState([]);

  // Controle de Demanda
  const [vincularDemanda, setVincularDemanda] = useState(true);
  const [buscaDemanda, setBuscaDemanda] = useState("");
  const [mostrarListaDemandas, setMostrarListaDemandas] = useState(false);

  // Saldo da Demanda
  const [saldoDemanda, setSaldoDemanda] = useState({
    total: 0,
    usadasAntigas: 0,
    carregando: false,
  });

  // Visuais
  const [valorVisual, setValorVisual] = useState("");
  const [erroValidacao, setErroValidacao] = useState("");
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  // Lote
  const [modoLancamento, setModoLancamento] = useState("detalhado");
  const [horasTotais, setHorasTotais] = useState("");
  const salvando = useRef(false);

  const dropdownRef = useRef(null);
  const { consultoriaId, usuarioId, podeGerenciar } = contexto;
  const clienteAtualId = clientes.find(({ nome }) => nome === formData.cliente)?.id;

  // =========================================================
  // 1. INICIALIZAÇÃO
  // =========================================================
  useEffect(() => {
    if (!isOpen) return;

    // -------------------------------------------------------
    // VALOR HORA
    // Somente quem possui acesso financeiro carrega o valor.
    // O GP não busca valor_hora.
    // -------------------------------------------------------
    if (canViewFinancial) {
      if (isEditing && formData.valor_hora) {
        const valorNumerico = Number(formData.valor_hora) || 0;

        setValorVisual(
          valorNumerico.toLocaleString("pt-BR", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })
        );
      } else if (!isEditing) {
        const fetchUserRate = async () => {
          const {
            data: { user },
          } = await supabase.auth.getUser();

          if (!user) return;

          const { data } = await supabase
            .from("profiles")
            .select("valor_hora")
            .eq("id", user.id)
            .single();

          if (data && data.valor_hora) {
            const val = Number(data.valor_hora) || 0;

            setValorVisual(
              val.toLocaleString("pt-BR", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })
            );

            setFormData((prev) => ({
              ...prev,
              valor_hora: val,
            }));
          }
        };

        fetchUserRate();
      } else {
        setValorVisual("");
      }
    } else {
      // GP não carrega e não manipula valor financeiro.
      setValorVisual("");
    }

    setErroValidacao("");
    setHorasTotais("");

    setSaldoDemanda({
      total: 0,
      usadasAntigas: 0,
      carregando: false,
    });

    setShowConfirmModal(false);

    setModoLancamento("detalhado");

    // Lógica de Vinculação na Edição
    if (formData.demanda_id) {
      setVincularDemanda(true);
      const demanda = origemDemanda || demandaEditada;
      setBuscaDemanda(demanda ? `#${demanda.codigo} - ${demanda.titulo}` : "");
    } else {
      setVincularDemanda(false);
      setBuscaDemanda("");
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isEditing, canViewFinancial]);

  // =========================================================
  // 2. CARREGAR LISTAS
  // =========================================================
  useEffect(() => {
    const carregarDadosAuxiliares = async () => {
      const consulta = supabase.from("demandas")
        .select("id, codigo, titulo, cliente_id, status")
        .neq("status", "Cancelada");
      const [{ data: canais }, { data: demandas, error }] = await Promise.all([
        supabase.from("canais").select("id, nome").eq("consultoria_id", consultoriaId).eq("ativo", true).order("nome"),
        escopoDaDemanda(consulta, { consultoriaId, usuarioId, podeGerenciar }).order("created_at", { ascending: false }),
      ]);

      if (cancelado) return;
      if (canais) setListaCanais(canais);

      if (error) console.error("Erro ao buscar demandas:", error);
      if (demandas) {
        setListaDemandas(demandas);
        const demandaSelecionada = demandas.find((item) => item.id === formData.demanda_id);
        if (demandaSelecionada) {
          setBuscaDemanda((busca) => busca || `#${demandaSelecionada.codigo} - ${demandaSelecionada.titulo}`);
        }
      }
    };

    let cancelado = false;
    if (isOpen) {
      carregarDadosAuxiliares();
    }
    return () => { cancelado = true; };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, consultoriaId, usuarioId, podeGerenciar]);

  // =========================================================
  // 3. MONITOR DE DEMANDA
  // =========================================================
  useEffect(() => {
    const buscarDadosReaisNoBanco = async () => {
      if (!formData.demanda_id || !vincularDemanda) {
        setSaldoDemanda({
          total: 0,
          usadasAntigas: 0,
          carregando: false,
        });

        return;
      }

      setSaldoDemanda((prev) => ({
        ...prev,
        carregando: true,
      }));

      try {
        // A) ESTIMATIVA DA DEMANDA
        const { data: demandaData, error: errDem } = await supabase
          .from("demandas")
          .select("estimativa")
          .eq("id", formData.demanda_id)
          .maybeSingle();

        if (errDem) {
          throw errDem;
        }

        const totalEstimado = parseFloat(demandaData?.estimativa) || 0;

        // B) CONSUMIDO
        let query = supabase
          .from("servicos_prestados")
          .select("horas, hora_inicial, hora_final")
          .eq("demanda_id", formData.demanda_id);

        if (isEditing && formData.id) {
          query = query.neq("id", formData.id);
        }

        const { data: servicosData, error: errServ } = await query;

        if (errServ) {
          throw errServ;
        }

        const totalConsumido = servicosData.reduce((acc, item) => {
          let h = parseFloat(item.horas);

          if (!h || h === 0) {
            h = calcularDiferencaHoras(item.hora_inicial, item.hora_final);
          }

          return acc + (h || 0);
        }, 0);

        setSaldoDemanda({
          total: totalEstimado,

          usadasAntigas: totalConsumido,

          carregando: false,
        });
      } catch (error) {
        console.error("Erro no cálculo de saldo:", error);

        setSaldoDemanda({
          total: 0,
          usadasAntigas: 0,
          carregando: false,
        });
      }
    };

    buscarDadosReaisNoBanco();
  }, [formData.demanda_id, vincularDemanda, isEditing, formData.id]);

  // =========================================================
  // 4. CARREGAR SOLICITANTES
  // =========================================================
  useEffect(() => {
    if (!isOpen || !clienteAtualId) {
      setListaSolicitantes([]);
      setLoadingSolicitantes(false);
      return;
    }

    let cancelado = false;
    setLoadingSolicitantes(true);
    setListaSolicitantes([]);
    async function carregarSolicitantes() {
      const { data } = await supabase.from("solicitantes")
        .select("nome")
        .eq("consultoria_id", consultoriaId)
        .eq("cliente_id", clienteAtualId)
        .eq("ativo", true)
        .order("nome");
      if (cancelado) return;
      setListaSolicitantes(data || []);
      setLoadingSolicitantes(false);
    }
    carregarSolicitantes();
    return () => { cancelado = true; };
  }, [isOpen, consultoriaId, clienteAtualId]);

  // =========================================================
  // FECHAR DROPDOWN
  // =========================================================
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setMostrarListaDemandas(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);

    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (!isOpen) {
    return null;
  }

  // =========================================================
  // HANDLERS
  // =========================================================

  const handleValorChange = (e) => {
    // Segurança adicional no frontend.
    if (!canViewFinancial) {
      return;
    }

    const v = e.target.value.replace(/\D/g, "");

    if (v === "") {
      setValorVisual("");

      setFormData((prev) => ({
        ...prev,
        valor_hora: 0,
      }));

      return;
    }

    const float = parseFloat(v) / 100;

    setValorVisual(
      float.toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    );

    setFormData((prev) => ({
      ...prev,
      valor_hora: float,
    }));
  };

  const handleChange = (field, value) => {
    let val = value;

    if (field === "canal_id" && value === "") {
      val = null;
    }

    setFormData((prev) => ({
      ...prev,
      [field]: val,
    }));

    if (["solicitante", "cliente", "demanda_id"].includes(field)) {
      setErroValidacao("");
    }
  };

  const selecionarDemanda = (demanda) => {
    setFormData((prev) => ({
      ...prev,
      demanda_id: demanda.id,
    }));

    setBuscaDemanda(`#${demanda.codigo} - ${demanda.titulo}`);

    setMostrarListaDemandas(false);

    const clienteObj = clientes.find(
      (cliente) => cliente.id === demanda.cliente_id
    );

    if (clienteObj) {
      setFormData((prev) => ({
        ...prev,
        demanda_id: demanda.id,
        cliente: clienteObj.nome,
        solicitante: "",
      }));
    }

    setErroValidacao("");
  };

  const limparSelecaoDemanda = () => {
    setFormData((prev) => ({
      ...prev,
      demanda_id: null,
    }));

    setBuscaDemanda("");

    setSaldoDemanda({
      total: 0,
      usadasAntigas: 0,
      carregando: false,
    });

    setMostrarListaDemandas(true);
  };

  const toggleVincularDemanda = () => {
    if (vincularDemanda) {
      limparSelecaoDemanda();
    }

    setVincularDemanda(!vincularDemanda);
  };

  const modoRapido = !isEditing && modoLancamento === "rapido";
  const distribuicao = modoRapido ? distribuirHorasRapidas(formData.data, horasTotais) : [];
  const horarioComSegundos = [formData.hora_inicial, formData.hora_final]
    .some((hora) => Number(hora?.split(":")[2]) > 0);
  const casasSaldo = modoRapido ? 2 : 1;

  // =========================================================
  // CÁLCULO VISUAL
  // =========================================================
  const getProgressData = () => {
    if (!vincularDemanda) {
      return null;
    }

    let horasDigitando = 0;

    if (modoRapido) {
      horasDigitando = distribuicao.length ? Number(horasTotais) : 0;
    } else {
      horasDigitando = calcularDiferencaHoras(
        formData.hora_inicial,
        formData.hora_final
      );
    }

    const consumidoTotal = saldoDemanda.usadasAntigas + horasDigitando;

    const teto = saldoDemanda.total || 0;

    const restante = teto - consumidoTotal;

    let percentual = 0;

    if (teto > 0) {
      percentual = (consumidoTotal / teto) * 100;
    } else if (consumidoTotal > 0) {
      percentual = 100;
    }

    let color = "bg-green-500";

    if (percentual > 80) {
      color = "bg-yellow-500";
    }

    if (percentual > 100) {
      color = "bg-red-500";
    }

    return {
      consumidoTotal,
      percentual,
      color,
      teto,
      horasDigitando,
      restante,

      carregando: saldoDemanda.carregando,
    };
  };

  const pg = getProgressData();

  // =========================================================
  // LIMPEZA DE UUID
  // =========================================================
  const limparUUID = (valor) => {
    if (valor === undefined || valor === null) {
      return null;
    }

    const strVal = String(valor).trim();

    if (strVal === "" || strVal === "undefined" || strVal === "null") {
      return null;
    }

    return strVal;
  };

  // =========================================================
  // SALVAR EM LOTE
  // =========================================================
  const contextoDaGravacao = async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || data?.user?.id !== usuarioId || !contexto.ativo()) {
      throw new Error("A sessão mudou. Abra o lançamento novamente.");
    }

    const { data: perfil, error: erroPerfil } = await supabase.from("profiles")
      .select("consultoria_id, ativo, role, cargo, consultorias(status)")
      .eq("id", usuarioId)
      .single();
    if (erroPerfil || perfil?.consultoria_id !== consultoriaId || perfil.ativo === false ||
      perfil.consultorias?.status === "bloqueada" || !contexto.ativo()) {
      throw new Error("A consultoria desta sessão não está disponível para gravação.");
    }

    const papel = resolveProfileRole(perfil);
    const gerencia = ["admin", "dono", "super_admin", "gp"].includes(papel);
    const financeiro = ["admin", "dono", "super_admin", "consultor"].includes(papel);
    if (gerencia !== podeGerenciar || financeiro !== canViewFinancial) {
      throw new Error("Suas permissões mudaram. Abra o lançamento novamente.");
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (salvando.current) return;
    setErroValidacao("");

    if (vincularDemanda && !formData.demanda_id) {
      setErroValidacao("Selecione uma Demanda.");
      return;
    }
    if (!formData.cliente) {
      setErroValidacao("Cliente inválido.");
      return;
    }
    if (!formData.solicitante) {
      setErroValidacao("Informe o Solicitante.");
      return;
    }
    if (modoRapido && !distribuicao.length) {
      setErroValidacao("Informe uma data e uma quantidade de horas válidas para ver a distribuição.");
      return;
    }

    const horas = calcularDiferencaHoras(formData.hora_inicial, formData.hora_final);
    if (!modoRapido && horas <= 0) {
      setErroValidacao("O total de horas deve ser maior que zero.");
      return;
    }

    salvando.current = true;
    setLoading(true);
    try {
      await contextoDaGravacao();
      const demandaId = vincularDemanda ? limparUUID(formData.demanda_id) : null;
      if (origemDemanda && demandaId) {
        const demanda = await consultarDemandaParaLancamento(supabase, demandaId, contexto);
        if (demanda?.clientes.nome !== formData.cliente) {
          throw new Error("A demanda ou o cliente vinculado deixou de estar disponível.");
        }
      }

      let dono = usuarioId;
      if (isEditing) {
        let consulta = supabase.from("servicos_prestados").select("user_id")
          .eq("id", formData.id).eq("consultoria_id", consultoriaId);
        if (!podeGerenciar) consulta = consulta.eq("user_id", usuarioId);
        const { data, error } = await consulta.single();
        if (error || !data?.user_id) throw new Error("O serviço não está disponível para edição.");
        dono = data.user_id;
      }

      const payload = {
        ...formData, horas, demanda_id: demandaId,
        user_id: dono, consultoria_id: consultoriaId,
        canal_id: limparUUID(formData.canal_id), os_op_dpc: formData.os_op_dpc || null,
      };
      delete payload.id;
      delete payload.valor_total;
      if (!canViewFinancial) delete payload.valor_hora;
      if (!contexto.ativo()) throw new Error("A sessão mudou. Abra o lançamento novamente.");

      if (modoRapido) {
        if (canViewFinancial) {
          const valor = payload.valor_hora;
          payload.valor_hora = valor == null || valor === "" ? null : Number(valor);
          if (payload.valor_hora !== null && !Number.isFinite(payload.valor_hora)) {
            throw new Error("Informe um valor hora válido.");
          }
        }
        const lote = distribuicao.map((dia) => ({ ...payload, ...dia }));
        if (!await gravarLancamentoRapido(supabase, lote, canViewFinancial)) {
          throw new Error("Não foi possível confirmar a gravação. Para tentar novamente, mantenha os dados do lote.");
        }
      } else {
        const query = supabase.from("servicos_prestados");
        const gravacao = isEditing
          ? query.update(payload).eq("id", formData.id).eq("consultoria_id", consultoriaId).eq("user_id", dono)
          : query.insert([payload]);
        const { data, error } = await gravacao.select("id").single();
        if (error || !data?.id) throw new Error(error?.message || "A gravação não foi confirmada.");
      }

      if (contexto.ativo()) {
        onSalvo();
        onClose();
      }
    } catch (erro) {
      setErroValidacao(erro.message || "Não foi possível confirmar a gravação.");
    } finally {
      salvando.current = false;
      setLoading(false);
    }
  };

  // =========================================================
  // EXCLUSÃO
  // =========================================================
  const handleRequestDelete = () => {
    setShowConfirmModal(true);
  };

  const handleConfirmDelete = async () => {
    if (onDelete && formData.id) {
      await onDelete(formData.id);

      setShowConfirmModal(false);

      onClose();
    }
  };

  const headerColor = isEditing ? "bg-orange-500" : "bg-indigo-600";

  const buttonColor = isEditing
    ? "bg-orange-600 hover:bg-orange-700"
    : "bg-indigo-600 hover:bg-indigo-700";

  return ReactDOM.createPortal(
    <>
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-[9999] animate-fade-in w-screen h-screen">
        <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh] border border-gray-200 dark:border-gray-800">
          {/* ================================================= */}
          {/* HEADER */}
          {/* ================================================= */}
          <div
            className={`${headerColor} p-6 flex justify-between items-center text-white shadow-lg shrink-0`}
          >
            <div>
              <h2 className="text-xl font-bold flex items-center gap-2">
                {isEditing ? <RotateCcw size={24} /> : <Clock size={24} />}

                {isEditing ? "Editar Lançamento" : "Apontar Horas"}
              </h2>

              <p className="text-blue-100 text-sm mt-1 opacity-90">
                {isEditing
                  ? "Ajustar registro existente"
                  : "Registre sua atividade"}
              </p>
            </div>

            <button
              onClick={onClose}
              disabled={loading}
              className="hover:bg-white/20 p-2 rounded-full transition-colors"
            >
              <X size={24} />
            </button>
          </div>

          {/* ================================================= */}
          {/* BODY */}
          {/* ================================================= */}
          <div className="p-6 overflow-y-auto flex-1 custom-scrollbar">
            <form onSubmit={handleSubmit} className="space-y-6">
              {erroValidacao && (
                <div className="bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 p-3 rounded-lg text-sm flex items-center gap-2 border border-red-100 dark:border-red-900/50">
                  <AlertCircle size={16} />

                  {erroValidacao}
                </div>
              )}

              {!isEditing && (
                <div className="flex justify-center">
                  <div className="bg-gray-100 dark:bg-gray-800 p-1 rounded-xl inline-flex shadow-inner">
                    <button
                      type="button"
                      onClick={() => setModoLancamento("detalhado")}
                      disabled={loading}
                      className={`px-4 py-2 text-xs font-bold rounded-lg transition-all flex items-center gap-2 ${
                        modoLancamento === "detalhado"
                          ? "bg-white dark:bg-gray-700 text-indigo-600 dark:text-white shadow-sm"
                          : "text-gray-500 dark:text-gray-400"
                      }`}
                    >
                      <Clock size={14} />
                      Detalhado
                    </button>

                    <button
                      type="button"
                      onClick={() => setModoLancamento("rapido")}
                      className={`px-4 py-2 text-xs font-bold rounded-lg transition-all flex items-center gap-2 ${
                        modoLancamento === "rapido"
                          ? "bg-white dark:bg-gray-700 text-indigo-600 dark:text-white shadow-sm"
                          : "text-gray-500 dark:text-gray-400"
                      }`}
                    >
                      <RotateCcw size={14} />
                      Rápido (Lote)
                    </button>
                  </div>
                </div>
              )}

              {/* ================================================= */}
              {/* DEMANDA / CLIENTE / SOLICITANTE */}
              {/* ================================================= */}
              <div className="bg-gray-50 dark:bg-gray-800/50 p-5 rounded-xl border border-gray-100 dark:border-gray-700 space-y-4">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase flex items-center gap-1">
                    <Briefcase size={12} />
                    Demanda (Projeto)
                  </label>

                  <div
                    className="flex items-center gap-2 cursor-pointer"
                    onClick={toggleVincularDemanda}
                  >
                    <span
                      className={`text-xs font-bold ${
                        vincularDemanda ? "text-indigo-600" : "text-gray-400"
                      }`}
                    >
                      {vincularDemanda ? "Vinculado" : "Sem vínculo"}
                    </span>

                    <div
                      className={`w-10 h-5 rounded-full p-1 transition-colors ${
                        vincularDemanda
                          ? "bg-indigo-600"
                          : "bg-gray-300 dark:bg-gray-600"
                      }`}
                    >
                      <div
                        className={`w-3 h-3 bg-white rounded-full shadow-sm transform transition-transform ${
                          vincularDemanda ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </div>
                  </div>
                </div>

                {vincularDemanda && (
                  <div className="relative" ref={dropdownRef}>
                    <div className="relative">
                      <input
                        type="text"
                        value={buscaDemanda}
                        onChange={(e) => {
                          setBuscaDemanda(e.target.value);

                          setMostrarListaDemandas(true);
                        }}
                        onFocus={(e) => {
                          e.target.select();

                          setMostrarListaDemandas(true);
                        }}
                        placeholder="Digite para buscar a demanda..."
                        className="w-full border rounded-xl pl-10 pr-10 py-3 outline-none focus:ring-2 focus:ring-indigo-500 bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white font-medium"
                      />

                      <Search
                        size={18}
                        className="absolute left-3 top-3.5 text-gray-400"
                      />

                      {formData.demanda_id && (
                        <Check
                          size={18}
                          className="absolute right-3 top-3.5 text-green-500"
                        />
                      )}

                      {buscaDemanda && !formData.demanda_id && (
                        <button
                          type="button"
                          onClick={limparSelecaoDemanda}
                          className="absolute right-3 top-3.5 text-gray-400 hover:text-red-500"
                        >
                          <X size={16} />
                        </button>
                      )}

                      {formData.demanda_id && (
                        <button
                          type="button"
                          onClick={limparSelecaoDemanda}
                          className="absolute right-10 top-3.5 text-gray-400 hover:text-red-500 mr-1"
                        >
                          <X size={16} />
                        </button>
                      )}
                    </div>

                    {mostrarListaDemandas && (
                      <div className="absolute z-10 w-full mt-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl max-h-60 overflow-y-auto custom-scrollbar animate-fade-in">
                        {listaDemandas.filter(
                          (demanda) =>
                            demanda.titulo
                              .toLowerCase()
                              .includes(buscaDemanda.toLowerCase()) ||
                            String(demanda.codigo).includes(buscaDemanda)
                        ).length > 0 ? (
                          listaDemandas
                            .filter(
                              (demanda) =>
                                demanda.titulo
                                  .toLowerCase()
                                  .includes(buscaDemanda.toLowerCase()) ||
                                String(demanda.codigo).includes(buscaDemanda)
                            )
                            .map((demanda) => (
                              <div
                                key={demanda.id}
                                onClick={() => selecionarDemanda(demanda)}
                                className="p-3 hover:bg-gray-50 dark:hover:bg-gray-700 cursor-pointer border-b border-gray-100 dark:border-gray-700/50 last:border-0"
                              >
                                <div className="text-sm font-bold text-gray-800 dark:text-white">
                                  #{demanda.codigo} - {demanda.titulo}
                                </div>
                              </div>
                            ))
                        ) : (
                          <div className="p-3 text-sm text-gray-500 text-center">
                            Nenhuma demanda encontrada.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* SALDO DA DEMANDA */}
                {vincularDemanda && pg && (
                  <div className="mt-2 animate-fade-in bg-white dark:bg-gray-900 p-3 rounded-lg border border-gray-200 dark:border-gray-700">
                    {pg.carregando ? (
                      <div className="text-xs text-gray-400 text-center py-1">
                        Calculando saldo...
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between items-end text-xs mb-2 text-gray-600 dark:text-gray-400">
                          <div className="flex flex-col">
                            <span className="text-[10px] uppercase text-gray-400 font-bold">
                              Consumido
                            </span>

                            <span className="font-bold text-sm text-gray-800 dark:text-gray-200">
                              {pg.consumidoTotal.toFixed(casasSaldo)}h
                            </span>
                          </div>

                          <div className="flex flex-col items-center">
                            <span className="text-[10px] uppercase text-indigo-500 font-bold">
                              Total Previsto
                            </span>

                            <span className="font-black text-sm text-indigo-600 dark:text-indigo-400">
                              {pg.teto.toFixed(casasSaldo)}h
                            </span>
                          </div>

                          <div className="flex flex-col items-end">
                            <span className="text-[10px] uppercase text-gray-400 font-bold">
                              Restante
                            </span>

                            <span
                              className={`font-bold text-sm ${
                                pg.restante < 0
                                  ? "text-red-500"
                                  : "text-green-600"
                              }`}
                            >
                              {pg.restante.toFixed(casasSaldo)}h
                            </span>
                          </div>
                        </div>

                        <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-3 overflow-hidden shadow-inner">
                          <div
                            className={`h-3 rounded-full ${pg.color} transition-all duration-500 relative`}
                            style={{
                              width: `${Math.min(pg.percentual, 100)}%`,
                            }}
                          />
                        </div>

                        {pg.percentual > 100 && (
                          <div className="flex items-center gap-1 text-[10px] text-red-500 mt-2 font-bold justify-center">
                            <AlertTriangle size={12} />
                            Atenção: Orçamento da demanda excedido!
                          </div>
                        )}

                        {pg.horasDigitando > 0 && (
                          <p className="text-[10px] text-center mt-1 text-gray-400">
                            Incluindo +{pg.horasDigitando.toFixed(casasSaldo)}h deste
                            apontamento
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* CLIENTE E SOLICITANTE */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1.5 flex items-center gap-1">
                      <User size={12} />
                      Cliente
                    </label>

                    <div className="relative">
                      {vincularDemanda ? (
                        <input
                          type="text"
                          value={formData.cliente || ""}
                          readOnly
                          className="w-full border rounded-xl pl-4 pr-3 py-3 bg-gray-100 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 cursor-not-allowed font-medium outline-none"
                          placeholder="Selecione a demanda"
                        />
                      ) : (
                        <select
                          value={formData.cliente || ""}
                          onChange={(e) =>
                            setFormData((prev) => ({
                              ...prev,
                              cliente: e.target.value,
                              solicitante: "",
                            }))
                          }
                          className="w-full border rounded-xl px-3 py-3 bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                        >
                          <option value="">Selecione...</option>

                          {clientes.map((cliente) => (
                            <option key={cliente.id} value={cliente.nome}>
                              {cliente.nome}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1.5 flex items-center gap-1">
                      <User size={12} />
                      Solicitante
                      <span className="text-red-500">*</span>
                    </label>

                    <select
                      value={formData.solicitante}
                      onChange={(e) =>
                        handleChange("solicitante", e.target.value)
                      }
                      className={`w-full border rounded-xl px-3 py-3 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer ${
                        !formData.cliente
                          ? "bg-gray-100 dark:bg-gray-800 text-gray-400"
                          : "bg-white dark:bg-gray-900 dark:text-white"
                      }`}
                      disabled={!formData.cliente || loadingSolicitantes}
                      required
                    >
                      {!formData.cliente ? (
                        <option value="">...</option>
                      ) : loadingSolicitantes ? (
                        <option value="">Carregando...</option>
                      ) : listaSolicitantes.length === 0 ? (
                        <option value="">Sem solicitantes</option>
                      ) : (
                        <>
                          <option value="">Quem pediu?</option>

                          {listaSolicitantes.map((solicitante, index) => (
                            <option key={index} value={solicitante.nome}>
                              {solicitante.nome}
                            </option>
                          ))}
                        </>
                      )}
                    </select>
                  </div>
                </div>
              </div>

              {/* ================================================= */}
              {/* DATA / HORAS */}
              {/* ================================================= */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1">
                    <Calendar size={12} />
                    Data
                  </label>

                  <input
                    type="date"
                    value={formData.data}
                    onChange={(e) => handleChange("data", e.target.value)}
                    className="w-full border rounded-xl px-3 py-2.5 outline-none focus:ring-2 focus:ring-indigo-500 bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white"
                    required
                  />
                </div>

                {!modoRapido ? (
                  <>
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1">
                        <Clock size={12} />
                        Início
                      </label>

                      <input
                        type="time"
                        step={horarioComSegundos ? 1 : undefined}
                        value={formData.hora_inicial}
                        onChange={(e) =>
                          handleChange("hora_inicial", e.target.value)
                        }
                        className="w-full border rounded-xl px-3 py-2.5 outline-none focus:ring-2 focus:ring-indigo-500 bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white"
                        required
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1">
                        <Clock size={12} />
                        Fim
                      </label>

                      <input
                        type="time"
                        step={horarioComSegundos ? 1 : undefined}
                        value={formData.hora_final}
                        onChange={(e) =>
                          handleChange("hora_final", e.target.value)
                        }
                        className="w-full border rounded-xl px-3 py-2.5 outline-none focus:ring-2 focus:ring-indigo-500 bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white"
                        required
                      />
                    </div>
                  </>
                ) : (
                  <div className="col-span-2 space-y-1">
                    <label htmlFor="horas-rapidas" className="text-xs font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider flex items-center gap-1">
                      <Clock size={12} />
                      Qtd. Horas Totais
                    </label>

                    <input
                      id="horas-rapidas"
                      type="number"
                      step="0.01"
                      min="0.01"
                      max={MAX_HORAS_RAPIDAS}
                      value={horasTotais}
                      onChange={(e) => setHorasTotais(e.target.value)}
                      className="w-full border-2 border-indigo-100 rounded-xl px-3 py-2.5 outline-none focus:ring-2 focus:ring-indigo-500 bg-white dark:bg-gray-900 text-gray-900 dark:text-white font-bold"
                      placeholder="Ex: 8"
                      required
                    />
                  </div>
                )}
              </div>

              {distribuicao.length > 0 && (
                <div className="bg-blue-50 dark:bg-blue-900/20 p-3 rounded-lg border border-blue-100 dark:border-blue-800 flex gap-3 items-start">
                  <Info className="text-blue-600 mt-0.5 shrink-0" size={18} />
                  <div className="text-sm text-blue-700 dark:text-blue-300">
                    <p className="font-semibold">Distribuição em dias úteis</p>
                    <ul className="mt-1 max-h-36 overflow-y-auto">
                      {distribuicao.map((dia) => (
                        <li key={dia.data}>
                          {dia.data.split("-").reverse().join("/")}{" · "}
                          {dia.hora_inicial.slice(0, 5)} às {dia.hora_final.replace(/:00$/, "")}{" · "}
                          {formatHours(dia.horas)}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {/* ================================================= */}
              {/* DADOS DO SERVIÇO */}
              {/* ================================================= */}
              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1">
                    <Activity size={12} />
                    Atividade
                  </label>

                  <input
                    type="text"
                    value={formData.atividade}
                    onChange={(e) => handleChange("atividade", e.target.value)}
                    className="w-full border rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-indigo-500 bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white"
                    required
                    placeholder="O que foi feito?"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* CANAL */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1">
                      <Building2 size={12} />
                      Canal (Opc)
                    </label>

                    <select
                      value={formData.canal_id || ""}
                      onChange={(e) => handleChange("canal_id", e.target.value)}
                      className="w-full border rounded-xl px-3 py-2.5 outline-none focus:ring-2 focus:ring-indigo-500 bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white"
                    >
                      <option value="">-- Direto --</option>

                      {origemDemanda?.canais && !listaCanais.some(({ id }) => id === origemDemanda.canal_id) && (
                        <option value={origemDemanda.canal_id}>{origemDemanda.canais.nome}</option>
                      )}
                      {listaCanais.map((canal) => (
                        <option key={canal.id} value={canal.id}>
                          {canal.nome}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* NF */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1">
                      <FileText size={12} />
                      N.F. (Opcional)
                    </label>

                    <input
                      type="text"
                      value={formData.numero_nfs}
                      onChange={(e) =>
                        handleChange("numero_nfs", e.target.value)
                      }
                      className="w-full border rounded-xl px-3 py-2.5 outline-none focus:ring-2 focus:ring-indigo-500 bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white"
                      placeholder="Número"
                    />
                  </div>

                  {/* OS */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1">
                      <FileDigit size={12} />
                      OS/OP/DPC
                    </label>

                    <input
                      type="text"
                      value={formData.os_op_dpc}
                      onChange={(e) =>
                        handleChange("os_op_dpc", e.target.value)
                      }
                      className="w-full border rounded-xl px-3 py-2.5 outline-none focus:ring-2 focus:ring-indigo-500 bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white"
                      placeholder="Interno"
                    />
                  </div>
                </div>

                {/* ================================================= */}
                {/* VALOR HORA - SOMENTE ADMIN/CONSULTOR */}
                {/* GP NÃO VÊ ESTE CAMPO */}
                {/* ================================================= */}
                {canViewFinancial && !vincularDemanda && (
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1">
                      <DollarSign size={12} />
                      Valor Hora (R$)
                    </label>

                    <input
                      type="text"
                      value={valorVisual}
                      onChange={handleValorChange}
                      className="w-full border rounded-xl px-3 py-2.5 outline-none focus:ring-2 focus:ring-indigo-500 bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white"
                      required
                    />
                  </div>
                )}

                {/* OBSERVAÇÕES */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    Observações
                  </label>

                  <textarea
                    rows="2"
                    value={formData.observacoes}
                    onChange={(e) =>
                      handleChange("observacoes", e.target.value)
                    }
                    className="w-full border rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500 resize-none bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white text-sm"
                    placeholder="Detalhes técnicos..."
                  />
                </div>
              </div>

              {/* ================================================= */}
              {/* FOOTER */}
              {/* ================================================= */}
              <div className="pt-6 border-t border-gray-100 dark:border-gray-700 flex justify-between gap-2">
                {isEditing && (
                  <button
                    type="button"
                    onClick={handleRequestDelete}
                    className="px-4 py-2.5 text-sm text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-colors font-bold flex items-center gap-2"
                  >
                    <Trash2 size={18} />

                    <span className="hidden sm:inline">Excluir</span>
                  </button>
                )}

                <div className="flex gap-3 ml-auto">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={loading}
                    className="px-5 py-2.5 text-sm text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 rounded-xl hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors font-bold flex items-center gap-2"
                  >
                    Cancelar
                  </button>

                  <button
                    type="submit"
                    disabled={loading || (modoRapido && !distribuicao.length)}
                    className={`px-6 py-2.5 text-sm text-white rounded-xl shadow-lg transition-all transform active:scale-95 flex items-center gap-2 font-bold ${buttonColor}`}
                  >
                    {loading ? (
                      "Salvando..."
                    ) : (
                      <>
                        <Save size={18} />
                        {modoRapido ? "Confirmar lançamento" : "Salvar"}
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      </div>

      <ConfirmModal
        isOpen={showConfirmModal}
        onClose={() => setShowConfirmModal(false)}
        onConfirm={handleConfirmDelete}
        title="Excluir Serviço?"
        message="Essa ação afetará o saldo total de horas e não pode ser desfeita."
        confirmText="Sim, excluir"
        cancelText="Cancelar"
        type="danger"
      />
    </>,

    document.body
  );
};

export default ServiceModal;
