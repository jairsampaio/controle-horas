import * as XLSX from 'xlsx';

const gerarRelatorioExcel = (servicos, filtros, nomeConsultor, semValores = false) => {
  // 1. Prepara os dados (Ordena por data)
  const servicosOrdenados = [...servicos].sort((a, b) => new Date(b.data) - new Date(a.data));

  // 2. Mapeia para o formato do Excel
  const dadosFormatados = servicosOrdenados.map(s => {
    const linha = {
        "Data": new Date(s.data + 'T00:00:00').toLocaleDateString('pt-BR'),
        "Canal": s.canais?.nome || 'Direto',
        "Cliente": s.cliente,
        "Consultor": s.profiles?.nome || 'N/A',
        "Atividade": s.atividade,
        "Solicitante": s.solicitante || '-',
        "OS/OP/DPC": s.os_op_dpc || '-',
        "Qtd Horas": parseFloat(s.qtd_horas || 0)
    };

    // Só adiciona financeiro se NÃO for versão "Sem Valores"
    if (!semValores) {
        linha["Valor Hora"] = parseFloat(s.valor_hora || 0);
        linha["Valor Total"] = parseFloat(s.valor_total || 0);
    }

    linha["Status"] = s.status; // Status sempre vai
    
    // Formatação da nota fiscal
    linha["Nota Fiscal"] = s.numero_nfs || '-';

    return linha;
  });

  // 3. Cria a Planilha
  const colunas = ["Data", "Canal", "Cliente", "Consultor", "Atividade", "Solicitante", "OS/OP/DPC", "Qtd Horas"];
  if (!semValores) colunas.push("Valor Hora", "Valor Total");
  colunas.push("Status", "Nota Fiscal");
  const ws = XLSX.utils.json_to_sheet(dadosFormatados, { header: colunas });

  // 4. Adiciona Totais no final (Opcional, mas fica chique)
  const totalHoras = servicosOrdenados.reduce((acc, s) => acc + parseFloat(s.qtd_horas || 0), 0);
  const totalValor = servicosOrdenados.reduce((acc, s) => acc + parseFloat(s.valor_total || 0), 0);

  // Adiciona uma linha vazia e depois os totais
  const totais = { "Atividade": "TOTAIS GERAIS:", "Qtd Horas": totalHoras };
  if (!semValores) totais["Valor Total"] = totalValor;
  const linhaTotais = dadosFormatados.length + 2;
  XLSX.utils.sheet_add_json(ws, [totais], {
    header: colunas, skipHeader: true, origin: { r: linhaTotais, c: 0 },
  });

  const colunaHoras = colunas.indexOf("Qtd Horas");
  for (let linha = 1; linha <= linhaTotais; linha++) {
    const celula = ws[XLSX.utils.encode_cell({ r: linha, c: colunaHoras })];
    if (celula?.t === 'n') celula.z = '0.00';
  }

  // 5. Gera o Arquivo
  const wb = XLSX.utils.book_new();
  const nomeAba = semValores ? "Horas (Canais)" : "Relatório Completo";
  XLSX.utils.book_append_sheet(wb, ws, nomeAba);

  const sulfixo = semValores ? "Horas_Canais" : "Completo";
  const nomeArquivo = `Relatorio_Servicos_${sulfixo}_${new Date().toISOString().split('T')[0]}.xlsx`;

  XLSX.writeFile(wb, nomeArquivo);
};

export default gerarRelatorioExcel;
