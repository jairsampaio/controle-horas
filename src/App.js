/* eslint-disable no-restricted-globals */
import gerarRelatorioPDF from "./utils/gerarRelatorioPDF";
import { resolveProfileRole } from "./utils/resolveProfileRole";
import gerarRelatorioExcel from "./utils/gerarRelatorioExcel";
import { atualizarStatusSelecionados, obterServicosSelecionados, prepararEnvioRelatorio } from "./utils/selecaoServicos";
import React, { useState, useEffect, useCallback, useLayoutEffect, useMemo, useRef } from "react";
import {
  Plus,
  Filter,
  Users,
  Mail,
  LayoutDashboard,
  Briefcase,
  Building2,
  Menu,
  Eye,
  EyeOff,
  ShieldCheck,
  LayoutList,
  Kanban,
  Target,
  Calendar,
  ChevronDown,
  DollarSign,
  Clock,
  FileText,
} from "lucide-react";

import supabase from "./services/supabase";

import ClientModal from "./components/ClientModal";
import ServicesTable from "./components/ServicesTable";
import ServicesKanban from "./components/ServicesKanban";
import ClientsTable from "./components/ClientsTable";
import ServiceModal from "./components/ServiceModal";
import Auth from "./components/Auth";
import ConfigModal from "./components/ConfigModal";
import Dashboard from "./components/Dashboard";
import ConfirmModal from "./components/ConfirmModal";
import SolicitantesModal from "./components/SolicitantesModal";
import MultiSelect from "./components/MultiSelect";
import ChannelsManagement from "./components/ChannelsManagement";
import Sidebar from "./components/Sidebar";
import AdminTenants from "./components/AdminTenants";
import AdminModal from "./components/AdminModal";
import TeamManagement from "./components/TeamManagement";
import AccessDenied from "./components/AccessDenied";
import DemandList from "./components/DemandList";
import TeamCalendar from "./components/TeamCalendar";
import Reports from "./components/Reports";

import { formatHours, formatCurrency } from "./utils/formatters";
import { resolverFiltrosServicos } from "./utils/filtrosCascata";
import { dataLocal, dataNoPeriodo } from "./utils/periodoServicos";
import { consultarDemandaParaLancamento } from "./utils/vinculoServico";
import { prepararDuplicacaoServico } from "./utils/duplicarServico";

const CHAVE_ESTADO_CONTEXTO = "consultflow:estado-da-sessao";
const FILTROS_SERVICOS_VAZIOS = {
  canal: [], cliente: [], status: [], demanda: [], dataInicio: "", dataFim: "", solicitantes: [], consultor: [],
};
const identificarContexto = (perfil) =>
  `${perfil.id}:${perfil.consultoria_id}:${resolveProfileRole(perfil)}`;

const bloqueioDoPerfil = (perfil) => {
  if (perfil.ativo === false) return "usuario_bloqueado";
  if (perfil.consultorias?.status === "bloqueada") return "consultoria_bloqueada";
  return null;
};

const App = () => {
  const [session, setSession] = useState(undefined);
  const [perfil, setPerfil] = useState(null);
  const [revisaoPerfil, setRevisaoPerfil] = useState(0);
  const usuarioAtual = useRef(undefined);
  const perfilAtual = useRef(null);
  const consultaPerfil = useRef(0);
  const geracaoContexto = useRef(0);
  const usuarioId = session?.user?.id;

  useEffect(() => {
    try {
      localStorage.removeItem("filtrosConsultFlow");
      localStorage.removeItem("lastActiveTab");
    } catch {
      // A sessão funciona mesmo sem armazenamento do navegador.
    }
    const { data } = supabase.auth.onAuthStateChange((evento, novaSessao) => {
      const novoUsuario = novaSessao?.user?.id;
      if (usuarioAtual.current !== novoUsuario || !novoUsuario) {
        if (usuarioAtual.current !== undefined || !novoUsuario) {
          try {
            sessionStorage.removeItem(CHAVE_ESTADO_CONTEXTO);
          } catch {
            // O estado em memória é descartado ao desmontar a área autenticada.
          }
        }
        usuarioAtual.current = novoUsuario;
        perfilAtual.current = null;
        consultaPerfil.current += 1;
        geracaoContexto.current += 1;
        setPerfil(null);
      }
      if (evento === "SIGNED_IN") setRevisaoPerfil((anterior) => anterior + 1);
      setSession((anterior) => anterior !== undefined && anterior?.access_token === novaSessao?.access_token
        ? anterior : novaSessao);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const atualizarPerfil = useCallback(async () => {
    if (!usuarioId || usuarioAtual.current !== usuarioId) return null;
    const consulta = ++consultaPerfil.current;
    const { data, error } = await supabase.from("profiles")
      .select("*, consultorias(id, status)")
      .eq("id", usuarioId)
      .single();
    if (consulta !== consultaPerfil.current || usuarioAtual.current !== usuarioId) return null;

    const perfilConsultado = !error && data?.id === usuarioId ? data : null;
    const anterior = perfilAtual.current;
    if (anterior && (!perfilConsultado || identificarContexto(anterior) !== identificarContexto(perfilConsultado) ||
      bloqueioDoPerfil(anterior) !== bloqueioDoPerfil(perfilConsultado))) {
      geracaoContexto.current += 1;
    }
    perfilAtual.current = perfilConsultado;
    setPerfil({ usuarioId, dados: perfilConsultado });
    return perfilConsultado;
  }, [usuarioId]);

  useEffect(() => {
    if (usuarioId) atualizarPerfil();
    return () => { consultaPerfil.current += 1; };
  }, [usuarioId, revisaoPerfil, atualizarPerfil]);

  if (session === undefined || (session && perfil?.usuarioId !== usuarioId)) {
    return (
      <div className="min-h-screen bg-white dark:bg-gray-950 flex items-center justify-center">
        <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-indigo-600" />
      </div>
    );
  }
  if (!session) return <Auth />;

  const dados = perfil.dados;
  const sair = () => supabase.auth.signOut();
  const bloqueio = dados && bloqueioDoPerfil(dados);
  if (bloqueio) return <AccessDenied type={bloqueio} onLogout={sair} />;
  if (!dados?.consultoria_id) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-4 dark:bg-gray-950 dark:text-white">
        <p>Não foi possível identificar a consultoria desta sessão.</p>
        <button type="button" onClick={sair}>Voltar ao login</button>
      </main>
    );
  }

  const contexto = identificarContexto(dados);
  const geracao = geracaoContexto.current;
  const contextoAtivo = () => geracao === geracaoContexto.current && usuarioAtual.current === usuarioId && perfilAtual.current &&
    identificarContexto(perfilAtual.current) === contexto && !bloqueioDoPerfil(perfilAtual.current);
  return <AreaAutenticada key={geracao} contexto={contexto} contextoAtivo={contextoAtivo}
    session={session} profileData={dados} atualizarPerfil={atualizarPerfil} />;
};

const AreaAutenticada = ({ contexto, contextoAtivo, session, profileData, atualizarPerfil }) => {
  const usuarioId = session.user.id;
  const consultoriaId = profileData.consultoria_id;
  const userRole = resolveProfileRole(profileData);
  // =========================================================
  // ESTADOS
  // =========================================================
  const [servicos, setServicos] = useState([]);
  const [clientes, setClientes] = useState([]);
  const [canais, setCanais] = useState([]);
  const [consultores, setConsultores] = useState([]);
  const [catalogoPronto, setCatalogoPronto] = useState(false);

  const [listaDemandas, setListaDemandas] = useState([]);
  const [listaSolicitantesGeral, setListaSolicitantesGeral] = useState([]);

  const [loading, setLoading] = useState(true);

  const [estadoInicial] = useState(() => {
    try {
      const estado = JSON.parse(sessionStorage.getItem(CHAVE_ESTADO_CONTEXTO));
      return estado?.contexto === contexto ? estado : {};
    } catch {
      return {};
    }
  });
  const [activeTab, setActiveTab] = useState(estadoInicial.activeTab || "dashboard");

  const [viewMode, setViewMode] = useState("list");
  const [selectedTenantId, setSelectedTenantId] = useState(null);

  const [showModal, setShowModal] = useState(false);
  const [origemDemanda, setOrigemDemanda] = useState(null);
  const [preparandoDemanda, setPreparandoDemanda] = useState(null);
  const aberturaDemanda = useRef(false);
  const conteudoRef = useRef(null);
  const posicaoServicos = useRef(null);
  const consultaServicos = useRef(0);

  const [emailEnviando, setEmailEnviando] = useState(false);
  const emailEmAndamento = useRef(false);
  const atualizacaoEmMassa = useRef(false);

  const [toast, setToast] = useState({
    mensagem: "",
    tipo: "",
    visivel: false,
  });

  const [aviso, setAviso] = useState({
    mensagem: "",
    tipo: "",
  });

  const [showClienteModal, setShowClienteModal] = useState(false);

  const [editingService, setEditingService] = useState(null);

  const [editingCliente, setEditingCliente] = useState(null);

  const [showConfigModal, setShowConfigModal] = useState(false);

  const [confirmModalOpen, setConfirmModalOpen] = useState(false);

  const [clientToInactivate, setClientToInactivate] = useState(null);

  const [servicoParaExcluir, setServicoParaExcluir] = useState(null);

  const [statusEmMassaPendente, setStatusEmMassaPendente] = useState(null);

  const [mostrarInativos, setMostrarInativos] = useState(false);

  const [valorHoraPadrao, setValorHoraPadrao] = useState("150.00");

  const [nomeConsultor, setNomeConsultor] = useState("");

  const [showSolicitantesModal, setShowSolicitantesModal] = useState(false);

  const [clienteParaSolicitantes, setClienteParaSolicitantes] = useState(null);

  const [sortConfig, setSortConfig] = useState({
    key: "data",
    direction: "desc",
  });

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const [selectedIds, setSelectedIds] = useState([]);

  // =========================================================
  // PERMISSÕES
  // =========================================================
  const isAdmin = ["admin", "dono", "super_admin"].includes(userRole);

  const isGP = userRole === "gp";

  const canManageOperation = isAdmin || isGP;
  const contextoOperacoes = { usuarioId, consultoriaId, podeGerenciar: canManageOperation, ativo: contextoAtivo };

  const canViewFinancial = [
    "admin",
    "dono",
    "super_admin",
    "consultor",
  ].includes(userRole);

  const isSuperAdmin = userRole === "super_admin";

  // =========================================================
  // PROTEÇÃO DAS ABAS
  // =========================================================
  useEffect(() => {
    if (!userRole) {
      return;
    }

    const tabsPermitidas = [
      "dashboard",
      "servicos",
      "demandas",
      "channels",
      "clientes",
      "agenda",
    ];

    if (isAdmin) {
      tabsPermitidas.push("reports", "team");
    }

    if (isSuperAdmin) {
      tabsPermitidas.push("admin-tenants");
    }

    if (!tabsPermitidas.includes(activeTab)) {
      setActiveTab("dashboard");
    }
  }, [activeTab, userRole, isAdmin, isSuperAdmin]);

  // =========================================================
  // MENU PDF / EXCEL
  // =========================================================
  const [showPdfMenu, setShowPdfMenu] = useState(false);

  const [showExcelMenu, setShowExcelMenu] = useState(false);

  const pdfMenuRef = useRef(null);
  const excelMenuRef = useRef(null);

  // =========================================================
  // FILTROS
  // =========================================================
  const [filtrosSalvos, setFiltros] = useState(() => ({
    ...FILTROS_SERVICOS_VAZIOS,
    ...estadoInicial.filtros,
  }));
  const [preservarFiltros, setPreservarFiltros] = useState(false);
  const alterarFiltros = (valores) => {
    setPreservarFiltros(false);
    setFiltros(valores);
  };

  useLayoutEffect(() => {
    const posicao = posicaoServicos.current;
    if (posicao !== null && activeTab === "servicos" && conteudoRef.current) {
      conteudoRef.current.scrollTop = posicao;
    }
    posicaoServicos.current = null;
  }, [servicos, activeTab]);

  useEffect(() => {
    try {
      sessionStorage.setItem(CHAVE_ESTADO_CONTEXTO, JSON.stringify({ contexto, activeTab, filtros: filtrosSalvos }));
    } catch {
      // Preferências ficam em memória quando a sessão do navegador não é gravável.
    }
  }, [contexto, activeTab, filtrosSalvos]);

  // =========================================================
  // FORMULÁRIO SERVIÇO
  // =========================================================
  const [formData, setFormData] = useState({
    data: new Date().toISOString().split("T")[0],

    hora_inicial: "09:00",
    hora_final: "18:00",
    valor_hora: "120.00",
    atividade: "",
    solicitante: "",
    cliente: "",
    canal_id: "",
    status: "Pendente",
    numero_nfs: "",
    os_op_dpc: "",
    observacoes: "",
  });

  // =========================================================
  // FORMULÁRIO CLIENTE
  // =========================================================
  const [clienteFormData, setClienteFormData] = useState({
    nome: "",
    email: "",
    telefone: "",
    ativo: true,
  });

  // =========================================================
  // FECHAR MENUS AO CLICAR FORA
  // =========================================================
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (pdfMenuRef.current && !pdfMenuRef.current.contains(event.target)) {
        setShowPdfMenu(false);
      }

      if (
        excelMenuRef.current &&
        !excelMenuRef.current.contains(event.target)
      ) {
        setShowExcelMenu(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);

    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // =========================================================
  // CONFIGURAÇÕES
  // =========================================================
  const carregarConfiguracao = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from("configuracoes")
        .select("chave, valor")
        .in("chave", ["valor_hora_padrao", "nome_consultor"])
        .eq("user_id", usuarioId);

      if (error) {
        console.error("Erro config:", error);
      }

      if (data) {
        const valorConf = data.find(
          (config) => config.chave === "valor_hora_padrao"
        );

        const nomeConf = data.find(
          (config) => config.chave === "nome_consultor"
        );

        if (valorConf) {
          setValorHoraPadrao(valorConf.valor);
        }

        if (nomeConf) {
          setNomeConsultor(nomeConf.valor);
        }
      }
    } catch (error) {
      console.error("Erro config:", error);
    }
  }, [usuarioId]);

  // =========================================================
  // TOAST
  // =========================================================
  const showToast = useCallback((mensagem, tipo = "sucesso") => {
    setToast({
      visivel: true,
      mensagem,
      tipo,
    });

    setTimeout(() => {
      setToast((prev) => ({
        ...prev,
        visivel: false,
      }));
    }, 3000);
  }, []);

  // =========================================================
  // CARREGAR DADOS
  // =========================================================
  const carregarServicos = useCallback(async () => {
    const consulta = ++consultaServicos.current;
    const camposServicos =
      userRole === "gp"
        ? `
                id,
                user_id,
                consultoria_id,
                data,
                hora_inicial,
                hora_final,
                atividade,
                solicitante,
                cliente,
                canal_id,
                status,
                numero_nfs,
                os_op_dpc,
                observacoes,
                demanda_id,
                horas,
                qtd_horas,
                canais(nome),
                profiles(nome),
                demandas(codigo, titulo, cliente_id, canal_id, consultoria_id)
              `
        : `
                *,
                canais(nome),
                profiles(nome),
                demandas(codigo, titulo, cliente_id, canal_id, consultoria_id)
              `;

    let query = supabase
      .from("servicos_prestados")
      .select(camposServicos)
      .eq("consultoria_id", consultoriaId);

    if (!canManageOperation) {
      query = query.eq("user_id", usuarioId);
    }

    const { data: dataServicos, error: errorServicos } = await query.order(
      "data",
      {
        ascending: false,
      }
    );

    if (errorServicos) {
      throw errorServicos;
    }

    const servicosSeguros =
      userRole === "gp"
        ? (dataServicos || []).map((servico) => {
            const dadosOperacionais = {
              ...servico,
            };

            delete dadosOperacionais.valor_hora;
            delete dadosOperacionais.valor_total;

            return dadosOperacionais;
          })
        : dataServicos || [];
    if (consulta === consultaServicos.current) setServicos(servicosSeguros);
  }, [consultoriaId, usuarioId, userRole, canManageOperation]);

  const carregarDados = useCallback(async () => {
    try {
      await carregarServicos();

      const { data: dataClientes, error: errorClientes } = await supabase
        .from("clientes")
        .select("*")
        .eq("consultoria_id", consultoriaId)
        .order("nome", {
          ascending: true,
        });

      if (errorClientes) {
        throw errorClientes;
      }


      // =================================================
      // CANAIS
      // =================================================
      const { data: dataCanais, error: errorCanais } = await supabase
        .from("canais")
        .select("*")
        .eq("ativo", true)
        .eq("consultoria_id", consultoriaId)
        .order("nome", {
          ascending: true,
        });

      // =================================================
      // DEMANDAS
      // =================================================
      let consultaDemandas = supabase
        .from("demandas")
        .select("id, codigo, titulo, cliente_id, canal_id, consultoria_id")
        .eq("consultoria_id", consultoriaId)
        .neq("status", "Cancelada");
      if (!canManageOperation) consultaDemandas = consultaDemandas.eq("vencedor_id", usuarioId);
      const { data: dataDemandas, error: errorDemandas } = await consultaDemandas
        .order("created_at", { ascending: false });

      // =================================================
      // SOLICITANTES
      // =================================================
      const idsClientes = (dataClientes || []).map((cliente) => cliente.id);
      const [resultadoSolicitantes, resultadoConsultores] = await Promise.all([
        idsClientes.length ? supabase
          .from("solicitantes")
          .select("id, nome, cliente_id")
          .eq("consultoria_id", consultoriaId)
          .in("cliente_id", idsClientes)
          .eq("ativo", true)
          .order("nome") : { data: [] },
        canManageOperation ? supabase.from("profiles")
          .select("id, nome, email, consultoria_id")
          .eq("consultoria_id", consultoriaId)
          .eq("ativo", true)
          .order("nome") : { data: [] },
      ]);

      setClientes(dataClientes || []);
      if (!errorCanais) setCanais(dataCanais || []);
      if (!errorDemandas) setListaDemandas(dataDemandas || []);
      if (!resultadoSolicitantes.error) setListaSolicitantesGeral(resultadoSolicitantes.data || []);
      if (!resultadoConsultores.error) setConsultores(resultadoConsultores.data || []);
      setCatalogoPronto(!errorCanais && !errorDemandas && !resultadoSolicitantes.error && !resultadoConsultores.error);
    } catch (error) {
      console.error("Erro ao carregar dados:", error);
    }
  }, [consultoriaId, usuarioId, canManageOperation, carregarServicos]);

  // =========================================================
  // SALVAR CONFIGURAÇÃO
  // =========================================================
  const handleSaveConfig = async (dadosDoModal) => {
    setLoading(true);

    try {
      let avatarUrl = null;

      if (dadosDoModal.fotoArquivo) {
        const file = dadosDoModal.fotoArquivo;

        const fileExt = file.name.split(".").pop();

        const fileName = `${session.user.id}-${Math.random()}.${fileExt}`;

        const filePath = `${fileName}`;

        const { error: uploadError } = await supabase.storage
          .from("avatars")
          .upload(filePath, file);

        if (uploadError) {
          throw uploadError;
        }

        const { data: urlData } = supabase.storage
          .from("avatars")
          .getPublicUrl(filePath);

        avatarUrl = urlData.publicUrl;
      }

      const updates = {
        nome: dadosDoModal.nome,

        whatsapp: dadosDoModal.whatsapp,

        valor_hora: dadosDoModal.valor_hora,

        banco: dadosDoModal.banco,

        agencia: dadosDoModal.agencia,

        conta: dadosDoModal.conta,

        chave_pix: dadosDoModal.chave_pix,

        updated_at: new Date(),
      };

      if (avatarUrl) {
        updates.avatar_url = avatarUrl;
      }

      const { error } = await supabase
        .from("profiles")
        .update(updates)
        .eq("id", session.user.id);

      if (error) {
        throw error;
      }

      await supabase.from("configuracoes").upsert(
        {
          chave: "valor_hora_padrao",

          valor: dadosDoModal.valor_hora,

          user_id: session.user.id,
        },
        {
          onConflict: "chave, user_id",
        }
      );

      setValorHoraPadrao(dadosDoModal.valor_hora);

      showToast("Perfil atualizado com sucesso!", "sucesso");

      setShowConfigModal(false);
      await atualizarPerfil();
    } catch (error) {
      console.error("Erro ao salvar perfil:", error);

      showToast("Erro ao salvar: " + error.message, "erro");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    Promise.all([carregarDados(), carregarConfiguracao()]).finally(() => setLoading(false));
  }, [carregarDados, carregarConfiguracao]);

  // =========================================================
  // HISTÓRICO / VOLTAR
  // =========================================================
  useEffect(() => {
    const algumModalAberto =
      showModal || showClienteModal || showSolicitantesModal || showConfigModal;

    if (algumModalAberto) {
      if (window.location.hash !== "#modal") {
        window.history.pushState(
          {
            type: "modal",
          },
          "",
          "#modal"
        );
      }
    } else if (activeTab !== "dashboard") {
      if (window.location.hash !== `#${activeTab}`) {
        window.history.pushState(
          {
            type: "tab",
          },
          "",
          `#${activeTab}`
        );
      }
    }

    const handlePopState = () => {
      if (
        showModal ||
        showClienteModal ||
        showSolicitantesModal ||
        showConfigModal
      ) {
        setShowModal(false);
        setShowClienteModal(false);
        setShowSolicitantesModal(false);
        setShowConfigModal(false);

        return;
      }

      if (activeTab !== "dashboard") {
        setActiveTab("dashboard");
      }
    };

    window.addEventListener("popstate", handlePopState);

    return () => window.removeEventListener("popstate", handlePopState);
  }, [
    activeTab,
    showModal,
    showClienteModal,
    showSolicitantesModal,
    showConfigModal,
  ]);

  // =========================================================
  // UPDATE EM MASSA
  // =========================================================
  const selecionarServicosDoContexto = (ids = selectedIds) => {
    const selecionados = contextoAtivo() && obterServicosSelecionados(ids, servicosDoContexto);
    if (!selecionados) {
      setSelectedIds([]);
      showToast("A seleção não está mais disponível nesta sessão. Selecione os serviços novamente.", "aviso");
      return null;
    }
    return selecionados;
  };

  const tokenDaOperacao = async () => {
    if (!contextoAtivo()) return null;
    const { data, error } = await supabase.auth.getSession();
    const sessaoAtual = data?.session;
    if (error || sessaoAtual?.user?.id !== usuarioId || !contextoAtivo()) return null;
    const perfilRecente = await atualizarPerfil();
    return perfilRecente && contextoAtivo() ? sessaoAtual.access_token : null;
  };

  const handleBulkStatusUpdate = (novoStatus) => {
    const selecionados = selecionarServicosDoContexto();
    if (!selecionados?.length) return;
    setStatusEmMassaPendente({ status: novoStatus, ids: selecionados.map(({ id }) => id) });
  };

  const confirmarBulkStatusUpdate = async () => {
    if (!statusEmMassaPendente || atualizacaoEmMassa.current) return;
    const { status, ids } = statusEmMassaPendente;
    if (!selecionarServicosDoContexto(ids)) return;

    atualizacaoEmMassa.current = true;
    setLoading(true);
    try {
      if (!await tokenDaOperacao()) {
        showToast("Não foi possível confirmar a sessão para atualizar a seleção.", "erro");
        return;
      }

      const { indisponiveis, confirmados } = await atualizarStatusSelecionados(supabase, ids, status, {
        consultoriaId, usuarioId, podeGerenciar: canManageOperation, ativo: contextoAtivo,
      });
      if (!contextoAtivo()) return;

      if (indisponiveis) {
        setSelectedIds([]);
        showToast("Alguns serviços não estão mais disponíveis. Selecione os registros novamente.", "aviso");
      } else {
        setSelectedIds((atuais) => atuais.filter((id) => !confirmados.includes(id)));
        if (confirmados.length === ids.length) {
          showToast(`${confirmados.length} serviço(s) com status atualizado.`, "sucesso");
        } else {
          showToast(`O banco confirmou ${confirmados.length} de ${ids.length} serviços. Confira a lista antes de tentar novamente.`, "aviso");
        }
      }
      await carregarDados();
    } catch (error) {
      console.error("Erro no update em massa:", error);
      showToast("Não foi possível confirmar a atualização em massa. Confira a lista antes de tentar novamente.", "erro");
    } finally {
      atualizacaoEmMassa.current = false;
      setLoading(false);
      setStatusEmMassaPendente(null);
    }
  };

  // =========================================================
  // ATUALIZAR A LISTA APÓS A GRAVAÇÃO
  // =========================================================
  const atualizarListaAposSalvar = async () => {
    if (!contextoAtivo()) return;
    if (activeTab === "servicos") {
      posicaoServicos.current = conteudoRef.current?.scrollTop ?? null;
      setPreservarFiltros(true);
    }
    try {
      await carregarServicos();
      if (contextoAtivo()) {
        showToast(editingService ? "Serviço atualizado com sucesso!" : "Serviço cadastrado com sucesso!", "sucesso");
      }
    } catch {
      posicaoServicos.current = null;
      if (contextoAtivo()) showToast("Serviço salvo. Não foi possível atualizar a lista; recarregue a tela para conferir.", "aviso");
    }
  };

  const executarExclusaoServico = async (id) => {
    try {
      const { error } = await supabase
        .from("servicos_prestados")
        .delete()
        .eq("id", id);

      if (error) {
        throw error;
      }

      showToast("Serviço excluído!", "sucesso");

      carregarDados();
    } catch (error) {
      console.error("Erro deletar:", error);

      showToast("Erro ao excluir serviço!", "erro");
    }
  };

  // Pergunta antes de excluir (abre o ConfirmModal).
  // Usada pela linha da ServicesTable/Kanban, que não tem confirmação própria.
  const deletarServico = (id) => {
    const servico = servicos.find((item) => item.id === id);

    setServicoParaExcluir({
      id,
      atividade: servico?.atividade,
      cliente: servico?.cliente,
    });
  };

  const confirmarExclusaoServico = async () => {
    if (!servicoParaExcluir) {
      return;
    }

    await executarExclusaoServico(servicoParaExcluir.id);

    setServicoParaExcluir(null);
  };

  // =========================================================
  // ALTERAR STATUS
  // =========================================================
  const alterarStatusRapido = async (id, novoStatus) => {
    try {
      const { error } = await supabase
        .from("servicos_prestados")
        .update({
          status: novoStatus,
        })
        .eq("id", id);

      if (error) {
        throw error;
      }

      carregarDados();
    } catch (error) {
      console.error("Erro status:", error);

      alert("Erro ao alterar status!");
    }
  };

  // =========================================================
  // CLIENTE
  // =========================================================
  const salvarCliente = async () => {
    if (!clienteFormData.nome.trim()) {
      showToast("Nome do cliente é obrigatório!", "erro");

      return;
    }

    try {
      setLoading(true);

      if (!profileData?.consultoria_id) {
        throw new Error("Consultoria não identificada.");
      }

      const dadosCliente = {
        ...clienteFormData,

        user_id: session.user.id,

        consultoria_id: profileData.consultoria_id,
      };

      let clienteSalvo = null;

      if (editingCliente) {
        const { error } = await supabase
          .from("clientes")
          .update(dadosCliente)
          .eq("id", editingCliente.id);

        if (error) {
          throw error;
        }

        showToast("Cliente atualizado!", "sucesso");
      } else {
        const { data, error } = await supabase
          .from("clientes")
          .insert([dadosCliente])
          .select()
          .single();

        if (error) {
          throw error;
        }

        clienteSalvo = data;

        showToast("Cliente criado! Cadastre os contatos agora.", "sucesso");
      }

      setShowClienteModal(false);

      setEditingCliente(null);

      resetClienteForm();

      await carregarDados();

      if (clienteSalvo) {
        setTimeout(() => {
          handleManageTeam(clienteSalvo);
        }, 500);
      }
    } catch (error) {
      console.error("Erro ao salvar cliente:", error);

      showToast("Erro ao salvar cliente!", "erro");
    } finally {
      setLoading(false);
    }
  };

  const handleRequestInactivate = (cliente) => {
    setClientToInactivate(cliente);

    setConfirmModalOpen(true);
  };

  const confirmInactivation = async () => {
    if (!clientToInactivate) {
      return;
    }

    try {
      const { error } = await supabase
        .from("clientes")
        .update({
          ativo: false,
        })
        .eq("id", clientToInactivate.id);

      if (error) {
        throw error;
      }

      showToast("Cliente inativado e oculto da lista.", "sucesso");

      carregarDados();
    } catch (error) {
      console.error("Erro inativar:", error);

      showToast("Erro ao inativar cliente!", "erro");
    }
  };

  const reativarCliente = async (id) => {
    try {
      const { error } = await supabase
        .from("clientes")
        .update({
          ativo: true,
        })
        .eq("id", id);

      if (error) {
        throw error;
      }

      showToast("Cliente restaurado com sucesso!", "sucesso");

      carregarDados();
    } catch (error) {
      console.error("Erro reativar:", error);

      showToast("Erro ao reativar cliente.", "erro");
    }
  };

  // =========================================================
  // LOGOUT
  // =========================================================
  const handleLogout = async () => {
    setLoading(true);

    const { error } = await supabase.auth.signOut();

    if (error) {
      console.error(error);
    }

    setLoading(false);
  };

  // =========================================================
  // RELATÓRIOS / EMAIL
  // =========================================================

  const handleGerarPDF = (semValores = false) => {
    const semValoresEfetivo = canViewFinancial ? semValores : true;

    const selecionados = selecionarServicosDoContexto();
    if (!selecionados) return;
    const dadosParaRelatorio = selecionados.length ? selecionados : servicosFiltradosData;

    if (dadosParaRelatorio.length === 0) {
      showToast("Nenhum serviço disponível para gerar o relatório.", "erro");

      return;
    }

    const nomeParaRelatorio =
      nomeConsultor || profileData?.nome || session?.user?.email || "Consultor";

    const pdfBlob = gerarRelatorioPDF(
      dadosParaRelatorio,
      filtros,
      nomeParaRelatorio,
      semValoresEfetivo
    );

    const url = URL.createObjectURL(pdfBlob);

    const a = document.createElement("a");

    a.href = url;

    a.download = semValoresEfetivo
      ? "relatorio-horas-canais.pdf"
      : "relatorio-completo.pdf";

    a.click();

    URL.revokeObjectURL(url);

    setShowPdfMenu(false);
  };

  const handleExportarExcel = (semValores = false) => {
    const semValoresEfetivo = canViewFinancial ? semValores : true;

    const selecionados = selecionarServicosDoContexto();
    if (!selecionados) return;
    const dadosParaExportar = selecionados.length ? selecionados : servicosFiltradosData;

    if (dadosParaExportar.length === 0) {
      showToast("Nenhum serviço disponível para exportar.", "erro");

      return;
    }

    const nomeParaRelatorio =
      nomeConsultor || session?.user?.email || "Consultor";

    gerarRelatorioExcel(
      dadosParaExportar,
      filtros,
      nomeParaRelatorio,
      semValoresEfetivo
    );

    showToast("Planilha Excel gerada com sucesso!", "sucesso");

    setShowExcelMenu(false);
  };

  const handleEnviarEmail = async () => {
    if (emailEmAndamento.current) return;

    const selecionados = selecionarServicosDoContexto();
    if (!selecionados) return;
    const envio = prepararEnvioRelatorio(selecionados, servicosFiltradosData,
      clientes.filter((cliente) => cliente.consultoria_id === consultoriaId), filtros.cliente);
    if (envio.erro) {
      showToast(envio.erro, "aviso");
      return;
    }

    emailEmAndamento.current = true;
    setEmailEnviando(true);
    try {
      const token = await tokenDaOperacao();
      if (!token || !contextoAtivo()) {
        showToast("Entre novamente para enviar relatórios.", "erro");
        return;
      }

      const response = await fetch("/api/enviar-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify(envio),
      });
      const resultado = await response.json().catch(() => null);
      if (!response.ok || !resultado) {
        showToast(resultado?.error || "Erro no processo de envio.", "erro");
        return;
      }

      const { enviados, falhas, semDestinatario } = resultado;
      if (![enviados, falhas, semDestinatario].every((contagem) => Number.isInteger(contagem) && contagem >= 0)) {
        throw new Error("Retorno do envio inválido");
      }
      const mensagens = ["Pacotes enviados: " + enviados + "."];
      if (semDestinatario) mensagens.push(semDestinatario + " serviço(s) sem destinatário válido.");
      if (falhas) mensagens.push(falhas + " pacote(s) com falha ou entrega parcial. Confira antes de reenviar.");
      showToast(mensagens.join(" "), !enviados || falhas || semDestinatario ? "aviso" : "sucesso");
    } catch {
      showToast("O resultado do envio não foi confirmado. Confira antes de reenviar.", "erro");
    } finally {
      emailEmAndamento.current = false;
      setEmailEnviando(false);
    }
  };

  // =========================================================
  // FORMULÁRIOS
  // =========================================================
  const resetForm = (vinculos = {}) => {
    setFormData({
      data: dataLocal(new Date()),

      hora_inicial: "09:00",

      hora_final: "18:00",

      valor_hora: parseFloat(valorHoraPadrao || "0").toFixed(2),

      atividade: "",

      solicitante: "",

      cliente: "",

      canal_id: "",

      status: "Pendente",

      numero_nfs: "",

      os_op_dpc: "",

      observacoes: "",
      ...vinculos,
    });
  };

  const apontarPelaDemanda = async (demandaId) => {
    if (aberturaDemanda.current || !contextoAtivo()) return;
    aberturaDemanda.current = true;
    setPreparandoDemanda(demandaId);
    try {
      if (!await tokenDaOperacao()) return;
      const demanda = await consultarDemandaParaLancamento(supabase, demandaId, contextoOperacoes);
      if (!contextoAtivo()) return;
      if (!demanda) {
        showToast("A demanda ou seus vínculos não estão disponíveis para lançamento.", "aviso");
        return;
      }
      setEditingService(null);
      setOrigemDemanda(demanda);
      resetForm({
        demanda_id: demanda.id,
        cliente: demanda.clientes.nome,
        canal_id: demanda.canal_id || "",
        os_op_dpc: demanda.os_op_dpc || "",
      });
      setShowModal(true);
    } catch {
      if (contextoAtivo()) showToast("Não foi possível carregar a demanda para lançamento.", "erro");
    } finally {
      aberturaDemanda.current = false;
      setPreparandoDemanda(null);
    }
  };

  const abrirServicosDoDashboard = ({ clientes: nomes, consultores: ids, inicio, fim }) => {
    if (!contextoAtivo()) return;
    alterarFiltros({
      ...FILTROS_SERVICOS_VAZIOS,
      cliente: nomes,
      consultor: canManageOperation ? ids : [],
      dataInicio: inicio,
      dataFim: fim,
    });
    setSelectedIds([]);
    setStatusEmMassaPendente(null);
    if (conteudoRef.current) conteudoRef.current.scrollTop = 0;
    setActiveTab("servicos");
  };

  const resetClienteForm = () => {
    setClienteFormData({
      nome: "",
      email: "",
      telefone: "",
      ativo: true,
    });
  };

  const editarServico = (servico) => {
    setOrigemDemanda(null);
    setEditingService(servico);

    setFormData({
      id: servico.id,

      data: servico.data,

      hora_inicial: servico.hora_inicial,

      hora_final: servico.hora_final,

      valor_hora: canViewFinancial ? servico.valor_hora : undefined,

      atividade: servico.atividade,

      solicitante: servico.solicitante || "",

      cliente: servico.cliente,

      canal_id: servico.canal_id || "",

      status: servico.status,

      numero_nfs: servico.numero_nfs || "",

      os_op_dpc: servico.os_op_dpc || "",

      observacoes: servico.observacoes || "",

      demanda_id: servico.demanda_id || null,
    });

    setShowModal(true);
  };

  const handleDuplicateService = (servicoOriginal) => {
    const original = contextoAtivo() && servicosDoContexto.find(({ id }) => id === servicoOriginal.id);
    if (!original) {
      showToast("Este serviço não está disponível nesta sessão.", "aviso");
      return;
    }
    const rascunho = prepararDuplicacaoServico(original, {
      clientes, canais, solicitantes: listaSolicitantesGeral, demandas: listaDemandas,
    }, consultoriaId);
    setEditingService(null);
    setOrigemDemanda(rascunho.demanda);
    resetForm(rascunho.campos);
    setShowModal(true);
    if (rascunho.vinculosRemovidos) {
      showToast("Alguns vínculos do serviço original não estão disponíveis. Confira o novo lançamento.", "aviso");
    }
  };

  const editarCliente = (cliente) => {
    setEditingCliente(cliente);

    setClienteFormData(cliente);

    setShowClienteModal(true);
  };

  const handleManageTeam = (cliente) => {
    setClienteParaSolicitantes(cliente);

    setShowSolicitantesModal(true);
  };

  // =========================================================
  // ORDENAÇÃO
  // =========================================================
  const handleSort = (key) => {
    let direction = "asc";

    if (sortConfig.key === key && sortConfig.direction === "asc") {
      direction = "desc";
    }

    setSortConfig({
      key,
      direction,
    });
  };

  // =========================================================
  // FILTROS DOS SERVIÇOS
  // =========================================================
  const servicosDoContexto = useMemo(() => servicos.filter((servico) =>
    servico.consultoria_id === consultoriaId && (canManageOperation || servico.user_id === usuarioId)
  ), [servicos, consultoriaId, canManageOperation, usuarioId]);
  const cascata = useMemo(() => {
    const demandas = new Map(listaDemandas.filter((item) => item.consultoria_id === consultoriaId)
      .map((item) => [item.id, item]));
    for (const servico of servicosDoContexto) {
      if (servico.demanda_id && !demandas.has(servico.demanda_id) &&
        servico.demandas?.consultoria_id === consultoriaId) {
        demandas.set(servico.demanda_id, { ...servico.demandas, id: servico.demanda_id });
      }
    }
    return resolverFiltrosServicos(filtrosSalvos, {
      servicos: servicosDoContexto,
      canais: canais.filter((item) => item.consultoria_id === consultoriaId),
      clientes: clientes.filter((item) => item.consultoria_id === consultoriaId),
      consultores: consultores.filter((item) => item.consultoria_id === consultoriaId),
      solicitantes: listaSolicitantesGeral,
      demandas: [...demandas.values()],
    }, preservarFiltros);
  }, [filtrosSalvos, servicosDoContexto, canais, clientes, consultores, listaSolicitantesGeral, listaDemandas, consultoriaId, preservarFiltros]);
  const { filtros, opcoes } = cascata;

  useEffect(() => {
    if (catalogoPronto && filtros !== filtrosSalvos) {
      setFiltros((atuais) => atuais === filtrosSalvos ? filtros : atuais);
    }
  }, [catalogoPronto, filtros, filtrosSalvos]);
  const servicosFiltrados = () => {
    const result = servicosDoContexto.filter((servico) =>
      cascata.filtrarServico(servico) &&
      (!filtros.status.length || filtros.status.includes(servico.status)) &&
      dataNoPeriodo(servico.data, { inicio: filtros.dataInicio, fim: filtros.dataFim })
    );

    if (sortConfig.key) {
      result.sort((a, b) => {
        let valA = a[sortConfig.key];

        let valB = b[sortConfig.key];

        if (
          sortConfig.key === "valor_total" ||
          sortConfig.key === "qtd_horas"
        ) {
          valA = parseFloat(valA || 0);

          valB = parseFloat(valB || 0);
        }

        if (valA < valB) {
          return sortConfig.direction === "asc" ? -1 : 1;
        }

        if (valA > valB) {
          return sortConfig.direction === "asc" ? 1 : -1;
        }

        return 0;
      });
    }

    return result;
  };

  const filtrarClientes = (todosClientes) => {
    return mostrarInativos
      ? todosClientes
      : todosClientes.filter((cliente) => cliente.ativo !== false);
  };

  const servicosFiltradosData = servicosFiltrados();

  const clientesParaTabela = filtrarClientes(clientes);

  // =========================================================
  // OPÇÕES DE FILTRO
  // =========================================================
  const opcoesStatus = [
    "Pendente",
    "Em aprovação",
    "Aprovado",
    "NF Emitida",
    "Pago",
  ];

  const clientesAtivos = clientes.filter((cliente) => cliente.ativo !== false);

  // =========================================================
  // ESTATÍSTICAS
  // =========================================================
  const statsTabela = {
    totalHoras: servicosFiltradosData.reduce(
      (sum, servico) =>
        sum + parseFloat(servico.qtd_horas || servico.horas || 0),
      0
    ),

    totalValor: canViewFinancial
      ? servicosFiltradosData.reduce(
          (sum, servico) => sum + parseFloat(servico.valor_total || 0),
          0
        )
      : 0,

    totalServicos: servicosFiltradosData.length,
  };

  // =========================================================
  // RENDER
  // =========================================================
  return (
    <div className="flex h-screen bg-gray-50 dark:bg-gray-950 overflow-hidden">
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isOpen={isMobileMenuOpen}
        onClose={() => setIsMobileMenuOpen(false)}
        onLogout={handleLogout}
        onOpenConfig={() => setShowConfigModal(true)}
        showToast={showToast}
        userEmail={session?.user?.email}
        userProfile={profileData}
      />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
        {/* ================================================= */}
        {/* HEADER */}
        {/* ================================================= */}
        <header className="bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 h-16 flex items-center justify-between px-6 shadow-sm z-10">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsMobileMenuOpen(true)}
              className="md:hidden p-2 -ml-2 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              <Menu size={24} />
            </button>

            <h1 className="text-xl font-bold text-gray-800 dark:text-white flex items-center gap-2">
              {activeTab === "dashboard" && (
                <>
                  <LayoutDashboard className="text-indigo-600 dark:text-indigo-400" />
                  Dashboard
                </>
              )}

              {activeTab === "servicos" && (
                <>
                  <Briefcase className="text-indigo-600 dark:text-indigo-400" />

                  {canManageOperation ? "Serviços da Equipe" : "Meus Serviços"}
                </>
              )}

              {activeTab === "clientes" && (
                <>
                  <Users className="text-indigo-600 dark:text-indigo-400" />
                  Clientes
                </>
              )}

              {activeTab === "demandas" && (
                <>
                  <Target className="text-indigo-600 dark:text-indigo-400" />
                  Mural de Oportunidades
                </>
              )}

              {activeTab === "agenda" && (
                <>
                  <Calendar className="text-indigo-600 dark:text-indigo-400" />
                  Agenda da Equipe
                </>
              )}

              {activeTab === "channels" && (
                <>
                  <Building2 className="text-indigo-600 dark:text-indigo-400" />
                  Canais & Parceiros
                </>
              )}

              {activeTab === "reports" && isAdmin && (
                <>
                  <FileText className="text-indigo-600 dark:text-indigo-400" />
                  Relatórios Financeiros
                </>
              )}

              {activeTab === "team" && isAdmin && (
                <>
                  <Users className="text-indigo-600 dark:text-indigo-400" />
                  Gestão de Equipe
                </>
              )}

              {activeTab === "admin-tenants" && isSuperAdmin && (
                <>
                  <ShieldCheck className="text-yellow-600 dark:text-yellow-400" />
                  Gestão de Assinantes
                </>
              )}

            </h1>
          </div>

          {activeTab === "servicos" && (
            <button
              onClick={() => {
                setOrigemDemanda(null);
                setEditingService(null);
                resetForm();

                setShowModal(true);
              }}
              className="bg-indigo-600 dark:bg-indigo-600 text-white px-4 py-2 rounded-xl flex items-center gap-2 hover:bg-indigo-700 dark:hover:bg-indigo-500 transition-all duration-200 hover:scale-105 active:scale-95 text-sm font-bold shadow-md shadow-indigo-200 dark:shadow-none"
            >
              <Plus size={18} />

              <span className="hidden sm:inline">Novo Serviço</span>
            </button>
          )}
        </header>

        {/* ================================================= */}
        {/* CONTEÚDO */}
        {/* ================================================= */}
        <main ref={conteudoRef} className="flex-1 overflow-y-auto bg-gray-50 dark:bg-gray-950">
          <div className="w-full max-w-full px-4 md:px-8 py-6 animate-fade-in-up pb-10">
            {loading ? (
              <div className="text-center py-12">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 mx-auto" />

                <p className="mt-4 text-gray-600 dark:text-gray-400">
                  Carregando Dados...
                </p>
              </div>
            ) : (
              <>
                {/* DASHBOARD */}
                {activeTab === "dashboard" && (
                  <Dashboard
                    servicos={servicosDoContexto}
                    clientes={clientes}
                    userRole={userRole}
                    canViewFinancial={canViewFinancial}
                    onAbrirServicos={abrirServicosDoDashboard}
                  />
                )}

                {/* SERVIÇOS */}
                {activeTab === "servicos" && (
                  <div className="space-y-6">
                    {/* RESUMO */}
                    <div
                      className={`grid grid-cols-1 ${
                        canViewFinancial ? "md:grid-cols-3" : "md:grid-cols-2"
                      } gap-4`}
                    >
                      <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-100 dark:border-gray-700 flex items-center justify-between shadow-sm">
                        <div>
                          <p className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                            Total Horas
                          </p>

                          <p className="text-xl font-black text-indigo-600 dark:text-indigo-400">
                            {formatHours(statsTabela.totalHoras)}
                          </p>
                        </div>

                        <div className="p-3 bg-indigo-50 dark:bg-indigo-900/30 rounded-lg">
                          <Clock
                            className="text-indigo-600 dark:text-indigo-400"
                            size={24}
                          />
                        </div>
                      </div>

                      {canViewFinancial && (
                        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-100 dark:border-gray-700 flex items-center justify-between shadow-sm">
                          <div>
                            <p className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                              Valor Total
                            </p>

                            <p className="text-xl font-black text-green-600 dark:text-green-400 truncate max-w-[150px]">
                              {formatCurrency(statsTabela.totalValor)}
                            </p>
                          </div>

                          <div className="p-3 bg-green-50 dark:bg-green-900/30 rounded-lg">
                            <DollarSign
                              className="text-green-600 dark:text-green-400"
                              size={24}
                            />
                          </div>
                        </div>
                      )}

                      <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-100 dark:border-gray-700 flex items-center justify-between shadow-sm">
                        <div>
                          <p className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                            Quantidade
                          </p>

                          <p className="text-xl font-black text-gray-700 dark:text-white">
                            {statsTabela.totalServicos}

                            <span className="text-xs font-medium text-gray-400">
                              {" "}
                              serviços
                            </span>
                          </p>
                        </div>

                        <div className="p-3 bg-gray-50 dark:bg-gray-700 rounded-lg">
                          <FileText
                            className="text-gray-600 dark:text-gray-300"
                            size={24}
                          />
                        </div>
                      </div>
                    </div>

                    {/* FILTROS */}
                    <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 space-y-4">
                      <div className="flex justify-between items-center">
                        <div className="flex items-center gap-2 text-gray-800 dark:text-white font-bold">
                          <Filter
                            size={20}
                            className="text-indigo-600 dark:text-indigo-400"
                          />
                          Filtros Avançados
                        </div>

                        <div className="hidden md:flex bg-gray-100 dark:bg-gray-700 p-1 rounded-lg border border-gray-200 dark:border-gray-600">
                          <button
                            onClick={() => setViewMode("list")}
                            className={`p-2 rounded-md transition-colors ${
                              viewMode === "list"
                                ? "bg-white dark:bg-gray-600 text-indigo-600 dark:text-indigo-400 shadow-sm"
                                : "text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                            }`}
                          >
                            <LayoutList size={20} />
                          </button>

                          <button
                            onClick={() => setViewMode("kanban")}
                            className={`p-2 rounded-md transition-colors ${
                              viewMode === "kanban"
                                ? "bg-white dark:bg-gray-600 text-indigo-600 dark:text-indigo-400 shadow-sm"
                                : "text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                            }`}
                          >
                            <Kanban size={20} />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                        <div className="col-span-full md:col-span-3 lg:col-span-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                          <MultiSelect
                            options={opcoes.canais}
                            selected={filtros.canal}
                            onChange={(novos) =>
                              alterarFiltros({
                                ...filtros,
                                canal: novos,
                              })
                            }
                            placeholder="Canais..."
                          />

                          <MultiSelect
                            options={opcoes.clientes}
                            selected={filtros.cliente}
                            onChange={(novos) =>
                              alterarFiltros({
                                ...filtros,
                                cliente: novos,
                              })
                            }
                            placeholder="Clientes..."
                          />

                          {canManageOperation && (
                            <MultiSelect
                              options={opcoes.consultores.map(({ id, nome, email }) => ({
                                value: id, label: nome || email || "Consultor",
                              }))}
                              selected={filtros.consultor}
                              onChange={(novos) => alterarFiltros({ ...filtros, consultor: novos })}
                              placeholder="Consultores..."
                            />
                          )}

                          <MultiSelect
                            options={opcoes.solicitantes}
                            selected={filtros.solicitantes}
                            onChange={(novos) =>
                              alterarFiltros({
                                ...filtros,
                                solicitantes: novos,
                              })
                            }
                            placeholder="Solicitantes..."
                          />

                          <MultiSelect
                            options={opcoesStatus}
                            selected={filtros.status}
                            onChange={(novos) =>
                              alterarFiltros({
                                ...filtros,
                                status: novos,
                              })
                            }
                            placeholder="Status..."
                          />

                          <MultiSelect
                            options={opcoes.demandas}
                            selected={filtros.demanda}
                            onChange={(novos) =>
                              alterarFiltros({
                                ...filtros,
                                demanda: novos,
                              })
                            }
                            placeholder="Demandas..."
                          />
                        </div>

                        <div className="col-span-full md:col-span-2 lg:col-span-2 grid grid-cols-2 gap-4">
                          <input
                            type="date"
                            value={filtros.dataInicio}
                            onChange={(event) =>
                              alterarFiltros({
                                ...filtros,
                                dataInicio: event.target.value,
                              })
                            }
                            className="border border-gray-200 dark:border-gray-700 dark:bg-gray-900 dark:text-white rounded-lg px-3 pb-2 pt-5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none w-full h-[46px]"
                          />

                          <input
                            type="date"
                            value={filtros.dataFim}
                            onChange={(event) =>
                              alterarFiltros({
                                ...filtros,
                                dataFim: event.target.value,
                              })
                            }
                            className="border border-gray-200 dark:border-gray-700 dark:bg-gray-900 dark:text-white rounded-lg px-3 pb-2 pt-5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none w-full h-[46px]"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end gap-3 pt-2 items-center">
                        {selectedIds.length > 0 && (
                          <div className="flex items-center gap-2 mr-auto bg-indigo-50 dark:bg-indigo-900/20 px-3 py-1.5 rounded-lg border border-indigo-100 dark:border-indigo-800 animate-in fade-in slide-in-from-left-5">
                            <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300 whitespace-nowrap">
                              {selectedIds.length} selecionado(s)
                            </span>

                            <div className="h-4 w-px bg-indigo-200 dark:bg-indigo-700 mx-1" />

                            <select
                              className="text-sm bg-transparent border-none focus:ring-0 text-gray-700 dark:text-gray-200 font-medium cursor-pointer py-0 pl-0 pr-6"
                              onChange={(event) => {
                                if (event.target.value) {
                                  handleBulkStatusUpdate(event.target.value);
                                }

                                event.target.value = "";
                              }}
                            >
                              <option value="">Alterar Status...</option>

                              <option value="Pendente">Pendente</option>

                              <option value="Em aprovação">Em aprovação</option>

                              <option value="Aprovado">Aprovado</option>

                              <option value="NF Emitida">NF Emitida</option>

                              <option value="Pago">Pago</option>
                            </select>
                          </div>
                        )}

                        {/* EXCEL */}
                        <div className="relative" ref={excelMenuRef}>
                          <button
                            onClick={() => setShowExcelMenu(!showExcelMenu)}
                            className={`flex items-center gap-2 border px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                              showExcelMenu
                                ? "bg-green-50 border-green-200 text-green-700 dark:bg-green-900/30 dark:border-green-700 dark:text-green-300 ring-2 ring-green-100 dark:ring-green-900/50"
                                : "bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 hover:border-gray-300"
                            }`}
                            title="Opções de Excel"
                          >
                            <FileText
                              size={18}
                              className={
                                showExcelMenu
                                  ? "text-green-600"
                                  : "text-green-600 dark:text-green-400"
                              }
                            />

                            <span>Excel</span>

                            <ChevronDown
                              size={14}
                              className={`transition-transform duration-300 ${
                                showExcelMenu ? "rotate-180" : ""
                              }`}
                            />
                          </button>

                          {showExcelMenu && (
                            <div className="absolute right-0 top-full mt-2 w-48 bg-white dark:bg-gray-800 rounded-xl shadow-2xl border border-gray-100 dark:border-gray-700 overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-200 origin-top-right">
                              <div className="p-2 space-y-1">
                                {canViewFinancial && (
                                  <button
                                    onClick={() => handleExportarExcel(false)}
                                    className="w-full text-left px-3 py-3 hover:bg-gray-50 dark:hover:bg-gray-700/50 rounded-lg flex items-center gap-3 transition-colors group"
                                  >
                                    <div className="p-2 bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400 rounded-lg group-hover:bg-green-200 dark:group-hover:bg-green-900/50 transition-colors">
                                      <DollarSign size={18} />
                                    </div>

                                    <div>
                                      <p className="text-sm font-bold text-gray-800 dark:text-white leading-tight">
                                        Completo
                                      </p>

                                      <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">
                                        Com valores (R$)
                                      </p>
                                    </div>
                                  </button>
                                )}

                                <button
                                  onClick={() => handleExportarExcel(true)}
                                  className="w-full text-left px-3 py-3 hover:bg-gray-50 dark:hover:bg-gray-700/50 rounded-lg flex items-center gap-3 transition-colors group"
                                >
                                  <div className="p-2 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-lg group-hover:bg-blue-200 dark:group-hover:bg-blue-900/50 transition-colors">
                                    <Clock size={18} />
                                  </div>

                                  <div>
                                    <p className="text-sm font-bold text-gray-800 dark:text-white leading-tight">
                                      Apenas Horas
                                    </p>

                                    <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">
                                      Para Canais e Parceiros
                                    </p>
                                  </div>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* PDF */}
                        <div className="relative" ref={pdfMenuRef}>
                          <button
                            onClick={() => setShowPdfMenu(!showPdfMenu)}
                            className={`flex items-center gap-2 border px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                              showPdfMenu
                                ? "bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-900/30 dark:border-indigo-700 dark:text-indigo-300 ring-2 ring-indigo-100 dark:ring-indigo-900/50"
                                : "bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 hover:border-gray-300"
                            }`}
                            title="Opções de PDF"
                          >
                            <FileText
                              size={18}
                              className={
                                showPdfMenu
                                  ? "text-indigo-600"
                                  : "text-red-600 dark:text-red-400"
                              }
                            />

                            <span>PDF</span>

                            <ChevronDown
                              size={14}
                              className={`transition-transform duration-300 ${
                                showPdfMenu ? "rotate-180" : ""
                              }`}
                            />
                          </button>

                          {showPdfMenu && (
                            <div className="absolute right-0 top-full mt-2 w-48 bg-white dark:bg-gray-800 rounded-xl shadow-2xl border border-gray-100 dark:border-gray-700 overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-200 origin-top-right">
                              <div className="p-2 space-y-1">
                                {canViewFinancial && (
                                  <button
                                    onClick={() => handleGerarPDF(false)}
                                    className="w-full text-left px-3 py-3 hover:bg-gray-50 dark:hover:bg-gray-700/50 rounded-lg flex items-center gap-3 transition-colors group"
                                  >
                                    <div className="p-2 bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400 rounded-lg group-hover:bg-green-200 dark:group-hover:bg-green-900/50 transition-colors">
                                      <DollarSign size={18} />
                                    </div>

                                    <div>
                                      <p className="text-sm font-bold text-gray-800 dark:text-white leading-tight">
                                        Relatório Completo
                                      </p>

                                      <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">
                                        Inclui valores financeiros (R$)
                                      </p>
                                    </div>
                                  </button>
                                )}

                                <button
                                  onClick={() => handleGerarPDF(true)}
                                  className="w-full text-left px-3 py-3 hover:bg-gray-50 dark:hover:bg-gray-700/50 rounded-lg flex items-center gap-3 transition-colors group"
                                >
                                  <div className="p-2 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-lg group-hover:bg-blue-200 dark:group-hover:bg-blue-900/50 transition-colors">
                                    <Clock size={18} />
                                  </div>

                                  <div>
                                    <p className="text-sm font-bold text-gray-800 dark:text-white leading-tight">
                                      Apenas Horas
                                    </p>

                                    <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">
                                      Para Canais e Parceiros
                                    </p>
                                  </div>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        <button
                          onClick={handleEnviarEmail}
                          disabled={emailEnviando}
                          className={`flex items-center gap-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                            emailEnviando ? "opacity-50 cursor-not-allowed" : ""
                          }`}
                          title="Enviar por Email"
                        >
                          {emailEnviando ? (
                            "Enviando..."
                          ) : (
                            <>
                              <Mail
                                size={18}
                                className="text-blue-600 dark:text-blue-400"
                              />
                              Enviar
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* MOBILE */}
                    <div className="md:hidden">
                      <ServicesTable
                        servicos={servicosFiltradosData}
                        onStatusChange={alterarStatusRapido}
                        onEdit={editarServico}
                        onDelete={deletarServico}
                        onSort={handleSort}
                        sortConfig={sortConfig}
                        isAdmin={canManageOperation}
                        canViewFinancial={canViewFinancial}
                        onDuplicate={handleDuplicateService}
                        selectedIds={selectedIds}
                        setSelectedIds={setSelectedIds}
                      />
                    </div>

                    {/* DESKTOP */}
                    <div className="hidden md:block">
                      {viewMode === "list" ? (
                        <ServicesTable
                          servicos={servicosFiltradosData}
                          onStatusChange={alterarStatusRapido}
                          onEdit={editarServico}
                          onDelete={deletarServico}
                          onSort={handleSort}
                          sortConfig={sortConfig}
                          isAdmin={canManageOperation}
                          canViewFinancial={canViewFinancial}
                          onDuplicate={handleDuplicateService}
                          selectedIds={selectedIds}
                          setSelectedIds={setSelectedIds}
                        />
                      ) : (
                        <div className="h-[600px]">
                          <ServicesKanban
                            servicos={servicosFiltradosData}
                            onEditService={editarServico}
                            onDuplicate={handleDuplicateService}
                            onStatusChange={alterarStatusRapido}
                            canViewFinancial={canViewFinancial}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* CLIENTES */}
                {activeTab === "clientes" && (
                  <div className="space-y-6">
                    <div className="flex flex-col gap-4 bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700">
                      <div className="flex justify-between items-center">
                        <h2 className="text-lg font-bold text-gray-800 dark:text-white">
                          Base de Clientes
                        </h2>

                        <div className="flex gap-2 md:gap-3">
                          <button
                            onClick={() => setMostrarInativos(!mostrarInativos)}
                            className={`px-3 md:px-4 py-2 rounded-lg text-sm font-medium border flex items-center gap-2 transition-colors ${
                              mostrarInativos
                                ? "bg-orange-50 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400 border-orange-200 dark:border-orange-800"
                                : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700"
                            }`}
                            title={
                              mostrarInativos
                                ? "Ocultar Inativos"
                                : "Ver Inativos"
                            }
                          >
                            {mostrarInativos ? (
                              <EyeOff size={18} />
                            ) : (
                              <Eye size={18} />
                            )}

                            <span className="hidden md:inline">
                              {mostrarInativos
                                ? "Ocultar Inativos"
                                : "Exibir Inativos"}
                            </span>
                          </button>

                          {canManageOperation && (
                            <button
                              onClick={() => {
                                resetClienteForm();

                                setShowClienteModal(true);
                              }}
                              className="bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-400 px-3 md:px-4 py-2 rounded-lg text-sm font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors flex items-center gap-2"
                              title="Cadastrar Novo"
                            >
                              <Plus size={18} />

                              <span className="hidden md:inline">Cadastrar</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <ClientsTable
                      clientes={clientesParaTabela}
                      onEdit={editarCliente}
                      onDeleteClick={handleRequestInactivate}
                      onReactivate={reativarCliente}
                      onManageTeam={handleManageTeam}
                      isAdmin={canManageOperation}
                    />
                  </div>
                )}

                {/* DEMANDAS */}
                {activeTab === "demandas" && (
                  <DemandList
                    userId={session?.user?.id}
                    userRole={userRole}
                    consultoriaId={profileData?.consultoria_id}
                    showToast={showToast}
                    onApontar={apontarPelaDemanda}
                    preparandoDemanda={preparandoDemanda}
                  />
                )}

                {/* AGENDA */}
                {activeTab === "agenda" && (
                  <TeamCalendar
                    userId={session?.user?.id}
                    userRole={userRole}
                    consultoriaId={consultoriaId}
                    contextoAtivo={contextoAtivo}
                    showToast={showToast}
                  />
                )}

                {/* CANAIS */}
                {activeTab === "channels" && (
                  <ChannelsManagement
                    userId={session?.user?.id}
                    showToast={showToast}
                    isAdmin={canManageOperation}
                  />
                )}

                {/* RELATÓRIOS - ADMIN/DONO/SUPER ADMIN */}
                {activeTab === "reports" && isAdmin && <Reports demandasDaConsultoria={listaDemandas} />}

                {/* EQUIPE - ADMIN/DONO/SUPER ADMIN */}
                {activeTab === "team" && isAdmin && (
                  <TeamManagement showToast={showToast} />
                )}

                {/* SUPER ADMIN */}
                {activeTab === "admin-tenants" && isSuperAdmin && (
                  <AdminTenants
                    onViewDetails={(id) => setSelectedTenantId(id)}
                    showToast={showToast}
                  />
                )}

              </>
            )}
          </div>
        </main>
      </div>

      {/* =================================================== */}
      {/* MODAIS */}
      {/* =================================================== */}

      {isSuperAdmin && (
        <AdminModal
          isOpen={!!selectedTenantId}
          onClose={() => setSelectedTenantId(null)}
          tenantId={selectedTenantId}
        />
      )}

      <ServiceModal
        isOpen={showModal}
        onClose={() => {
          setShowModal(false);

          setEditingService(null);
          setOrigemDemanda(null);

          resetForm();
        }}
        onSalvo={atualizarListaAposSalvar}
        onDelete={executarExclusaoServico}
        contexto={contextoOperacoes}
        origemDemanda={origemDemanda}
        demandaEditada={editingService?.demandas}
        formData={formData}
        setFormData={setFormData}
        clientes={clientesAtivos}
        isEditing={!!editingService}
        canViewFinancial={canViewFinancial}
      />

      <ClientModal
        isOpen={showClienteModal}
        onClose={() => {
          setShowClienteModal(false);

          setEditingCliente(null);

          resetClienteForm();
        }}
        onSave={salvarCliente}
        formData={clienteFormData}
        setFormData={setClienteFormData}
        isEditing={!!editingCliente}
      />

      <SolicitantesModal
        isOpen={showSolicitantesModal}
        onClose={() => {
          setShowSolicitantesModal(false);

          setClienteParaSolicitantes(null);
        }}
        cliente={clienteParaSolicitantes}
        userId={session?.user?.id}
        showToast={showToast}
      />

      <ConfigModal
        isOpen={showConfigModal}
        onClose={() => setShowConfigModal(false)}
        onSave={handleSaveConfig}
        profileData={profileData}
        userEmail={session?.user?.email}
      />

      <ConfirmModal
        isOpen={confirmModalOpen}
        onClose={() => setConfirmModalOpen(false)}
        onConfirm={confirmInactivation}
        title="Inativar Cliente?"
        message={`Deseja realmente inativar "${clientToInactivate?.nome}"? Ele ficará oculto das novas seleções, mas o histórico financeiro será mantido.`}
        confirmText="Sim, inativar"
        cancelText="Cancelar"
        type="danger"
      />

      <ConfirmModal
        isOpen={!!servicoParaExcluir}
        onClose={() => setServicoParaExcluir(null)}
        onConfirm={confirmarExclusaoServico}
        title="Excluir Serviço?"
        message={`Deseja realmente excluir o serviço "${
          servicoParaExcluir?.atividade || "sem atividade"
        }"${
          servicoParaExcluir?.cliente ? ` (cliente: ${servicoParaExcluir.cliente})` : ""
        }? Esta ação não pode ser desfeita.`}
        confirmText="Sim, excluir"
        cancelText="Cancelar"
        type="danger"
      />

      <ConfirmModal
        isOpen={!!statusEmMassaPendente}
        onClose={() => setStatusEmMassaPendente(null)}
        onConfirm={confirmarBulkStatusUpdate}
        title="Alterar Status em Massa?"
        message={`Tem certeza que deseja alterar o status de ${statusEmMassaPendente?.ids.length} serviço(s) para "${statusEmMassaPendente?.status}"?`}
        confirmText="Sim, alterar"
        cancelText="Cancelar"
        type="info"
      />

      {/* =================================================== */}
      {/* TOAST */}
      {/* =================================================== */}
      <div
        className={`fixed top-6 right-6 w-96 max-w-xs px-6 py-3 rounded-xl shadow-lg text-white transform transition-all duration-500 z-[90] ${
          toast.visivel
            ? "translate-x-0 opacity-100"
            : "translate-x-24 opacity-0 pointer-events-none"
        } ${toast.tipo === "sucesso" ? "bg-green-600" : "bg-red-600"}`}
      >
        {toast.mensagem}
      </div>

      {aviso.mensagem && (
        <div
          className={`fixed top-4 right-4 px-4 py-2 rounded shadow-lg text-white transition-all z-[90] pointer-events-auto ${
            aviso.tipo === "sucesso" ? "bg-green-600" : "bg-red-600"
          }`}
          onAnimationEnd={() =>
            setAviso({
              mensagem: "",
              tipo: "",
            })
          }
        >
          {aviso.mensagem}
        </div>
      )}
    </div>
  );
};

export default App;
