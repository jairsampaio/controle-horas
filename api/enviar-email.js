import { createClient } from "@supabase/supabase-js";
import nodemailer from "nodemailer";
import gerarRelatorioPDF from "../src/utils/gerarRelatorioPDF.js";
import { resolveProfileRole } from "../src/utils/resolveProfileRole.js";

const MANAGER_ROLES = ["admin", "dono", "super_admin", "gp"];
const SENDER_ROLES = [...MANAGER_ROLES, "consultor", "colaborador"];
const FINANCIAL_ROLES = ["admin", "dono", "super_admin", "consultor"];
const SERVICE_COLUMNS = "id,data,cliente,solicitante,atividade,os_op_dpc,status,qtd_horas";
const ID_FORMAT = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const MAX_SERVICES = 1000;
const MAX_PACKAGES = 25;
const MAX_BODY_BYTES = 45 * 1024;
const MAX_PDF_BYTES = 4 * 1024 * 1024;
const QUERY_BATCH_SIZE = 100;

function isUuid(value) {
  return typeof value === "string" && value.length === 36 && ID_FORMAT.test(value);
}

function parseRequest(body) {
  let request;
  try {
    if (typeof body === "string" && Buffer.byteLength(body) > MAX_BODY_BYTES) return null;
    request = typeof body === "string" ? JSON.parse(body) : body;
  } catch {
    return null;
  }
  if (!request || typeof request !== "object" || Array.isArray(request)) return null;

  const { clienteId, servicoIds } = request;
  if (
    Object.keys(request).some((key) => !["clienteId", "servicoIds"].includes(key)) ||
    !isUuid(clienteId) ||
    !Array.isArray(servicoIds) ||
    servicoIds.length === 0 ||
    servicoIds.length > MAX_SERVICES ||
    !servicoIds.every(isUuid)
  ) {
    return null;
  }

  const ids = servicoIds.map((id) => id.toLowerCase());
  return new Set(ids).size === ids.length ? { clienteId: clienteId.toLowerCase(), servicoIds: ids } : null;
}

function cleanEmail(value) {
  const address = typeof value === "string" ? value.trim() : "";
  // Accept one mailbox address. Nodemailer must never parse a list from this field.
  return address.length <= 254 &&
    /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?)+$/i.test(address)
    ? address
    : null;
}

function groupByRecipient(servicos, solicitantes) {
  const byId = new Map(solicitantes.map((record) => [String(record.id), record]));
  const byName = new Map();
  for (const record of solicitantes) {
    const name = record.nome?.trim().toLowerCase();
    if (name) byName.set(name, byName.has(name) ? null : record);
  }

  const groups = new Map();
  let semDestinatario = 0;
  for (const servico of servicos) {
    const solicitante = byName.get(servico.solicitante?.trim().toLowerCase());
    const coordenador = solicitante?.coordenador_id
      ? byId.get(String(solicitante.coordenador_id))
      : null;
    const to = cleanEmail(solicitante?.coordenador_id ? coordenador?.email : solicitante?.email);
    if (!to) {
      semDestinatario++;
      continue;
    }

    let cc = coordenador ? cleanEmail(solicitante.email) : null;
    if (cc === to) cc = null;
    // Requesters sharing a coordinator must not receive each other's service rows.
    const key = JSON.stringify([to, cc]);
    if (!groups.has(key)) groups.set(key, { to, cc, servicos: [] });
    groups.get(key).servicos.push(servico);
  }
  return { groups, semDestinatario };
}

async function loadServices(supabase, request, consultoriaId, cliente, role, userId) {
  const columns = FINANCIAL_ROLES.includes(role) ? SERVICE_COLUMNS + ",valor_total" : SERVICE_COLUMNS;
  const servicos = [];
  for (let offset = 0; offset < request.servicoIds.length; offset += QUERY_BATCH_SIZE) {
    const ids = request.servicoIds.slice(offset, offset + QUERY_BATCH_SIZE);
    let query = supabase.from("servicos_prestados")
      .select(columns)
      .eq("consultoria_id", consultoriaId)
      .eq("cliente", cliente.nome)
      .in("id", ids);

    if (!MANAGER_ROLES.includes(role)) query = query.eq("user_id", userId);

    const { data, error } = await query;
    if (error) throw error;
    if (!data || data.length !== ids.length) return null;
    servicos.push(...data);
  }
  return servicos;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Método não permitido." });
  }

  const header = req.headers?.authorization;
  const token = typeof header === "string" ? /^Bearer ([^\s,]+)$/i.exec(header)?.[1] : null;
  if (!token) return res.status(401).json({ error: "Sessão obrigatória." });

  const request = parseRequest(req.body);
  if (!request) return res.status(400).json({ error: "Seleção de serviços inválida." });

  const { REACT_APP_SUPABASE_URL: url, REACT_APP_SUPABASE_KEY: key, EMAIL_USER, EMAIL_PASS } = process.env;
  if (!url || !key || !EMAIL_USER || !EMAIL_PASS) {
    return res.status(503).json({ error: "Envio temporariamente indisponível." });
  }

  try {
    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: "Bearer " + token } },
    });

    const { data: auth, error: authError } = await supabase.auth.getUser(token);
    if (authError || !auth?.user) {
      return res.status(401).json({ error: "Sessão inválida ou expirada." });
    }

    const { data: profile, error: profileError } = await supabase.from("profiles")
      .select("nome,role,cargo,ativo,consultoria_id,consultorias(id,status)")
      .eq("id", auth.user.id)
      .maybeSingle();

    if (profileError) throw profileError;
    const role = profile ? resolveProfileRole(profile) : null;
    const consultoriaId = profile?.consultoria_id;
    if (
      profile?.ativo !== true ||
      !consultoriaId ||
      profile.consultorias?.id !== consultoriaId ||
      profile.consultorias.status !== "ativa" ||
      !SENDER_ROLES.includes(role)
    ) {
      return res.status(403).json({ error: "Você não tem permissão para enviar relatórios." });
    }

    const { data: cliente, error: clienteError } = await supabase.from("clientes")
      .select("id,nome")
      .eq("consultoria_id", consultoriaId)
      .eq("id", request.clienteId)
      .maybeSingle();
    if (clienteError) throw clienteError;
    if (!cliente?.nome) {
      return res.status(403).json({ error: "Cliente ou serviços indisponíveis para esta sessão." });
    }

    const servicos = await loadServices(supabase, request, consultoriaId, cliente, role, auth.user.id);
    if (!servicos) {
      return res.status(403).json({ error: "Cliente ou serviços indisponíveis para esta sessão." });
    }

    const [{ data: solicitantes, error: solicitantesError }, { data: config }] = await Promise.all([
      supabase.from("solicitantes")
        .select("id,nome,email,coordenador_id")
        .eq("consultoria_id", consultoriaId)
        .eq("cliente_id", cliente.id)
        .eq("ativo", true),
      supabase.from("configuracoes")
        .select("valor")
        .eq("user_id", auth.user.id)
        .eq("chave", "nome_consultor")
        .maybeSingle(),
    ]);
    if (solicitantesError) throw solicitantesError;

    const { groups, semDestinatario } = groupByRecipient(servicos, solicitantes || []);
    if (!groups.size) {
      return res.status(422).json({ error: "Nenhum destinatário válido para a seleção." });
    }
    if (groups.size > MAX_PACKAGES) {
      return res.status(422).json({ error: "Separe a seleção em grupos menores para enviar." });
    }

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user: EMAIL_USER, pass: EMAIL_PASS },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    const semValores = !FINANCIAL_ROLES.includes(role);
    const nomeConsultor = config?.valor || profile.nome || auth.user.email || "Consultor";
    let enviados = 0;
    let falhas = 0;

    for (const group of groups.values()) {
      try {
        const dates = group.servicos.map((servico) => servico.data).filter(Boolean).sort();
        const pdf = gerarRelatorioPDF(group.servicos, {
          cliente: [cliente.nome],
          dataInicio: dates[0],
          dataFim: dates.at(-1),
        }, nomeConsultor, semValores);
        if (pdf.size > MAX_PDF_BYTES) {
          falhas++;
          continue;
        }

        const info = await transporter.sendMail({
          from: { name: "Sistema de Relatórios", address: EMAIL_USER },
          to: { address: group.to },
          cc: group.cc ? { address: group.cc } : undefined,
          subject: "Relatório de Serviços",
          text: "Olá " + cliente.nome + ", segue em anexo o seu relatório de serviços prestados.",
          attachments: [{
            filename: "relatorio-servicos.pdf",
            content: Buffer.from(await pdf.arrayBuffer()),
            contentType: "application/pdf",
          }],
        });

        if (info.rejected?.length) falhas++;
        else enviados++;
      } catch {
        falhas++;
      }
    }

    if (falhas) console.error("Falha ou entrega parcial em pacote de relatório.");
    return res.status(200).json({ enviados, falhas, semDestinatario });
  } catch {
    console.error("Falha ao preparar o envio de relatório.");
    return res.status(502).json({ error: "Não foi possível preparar o envio." });
  }
}
