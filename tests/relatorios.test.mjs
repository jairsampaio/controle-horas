import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import XLSX from "xlsx";
import gerarExcel from "../src/utils/gerarRelatorioExcel.js";
import gerarPDF from "../src/utils/gerarRelatorioPDF.js";

const linhas = [
  { data: "2099-08-03", cliente: "Atlas", atividade: "Análise", qtd_horas: "4.25", valor_hora: 100.50, valor_total: "427.13" },
  { data: "2099-07-31", cliente: "Atlas", atividade: "Validação", qtd_horas: 8, valor_hora: 100.50, valor_total: 804 },
];

test("o PDF mostra as datas, o cliente e as horas das linhas efetivamente exportadas", async () => {
  const filtros = { dataInicio: "2000-01-01", dataFim: "", cliente: ["Outro cliente"] };
  const doc = await gerarPDF(linhas, filtros, "Consultor").arrayBuffer();
  const pdf = Buffer.from(doc).toString("latin1");
  for (const trecho of ["31/07/2099 até 03/08/2099", "Atlas", "4,25", "12,25h", "1.231,13"]) {
    assert.ok(pdf.includes(trecho), trecho);
  }
  assert.ok(!pdf.includes("até Hoje") && !pdf.includes("Outro cliente"));

  const unico = Buffer.from(await gerarPDF([linhas[0]], {}, "GP", true).arrayBuffer()).toString("latin1");
  assert.ok(unico.includes("03/08/2099 até 03/08/2099"));
  assert.ok(unico.includes("4,25h") && !unico.includes("Valor Total:"));
});

test("o Excel completo alinha os totais em E, H e J e o arquivo sem valores mantém H numérica", () => {
  const diretorio = mkdtempSync(path.join(tmpdir(), "consultflow-relatorios-"));
  const anterior = process.cwd();
  try {
    process.chdir(diretorio);
    for (const semValores of [false, true]) {
      gerarExcel(linhas, {}, "Consultor", semValores);
      const marcaNome = semValores ? "Horas_Canais" : "Completo";
      const arquivo = readdirSync(diretorio).find((nome) => nome.includes(marcaNome));
      const wb = XLSX.readFile(arquivo, { cellNF: true });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      assert.equal(sheet.E1.v, "Atividade");
      assert.equal(sheet.H1.v, "Qtd Horas");
      assert.equal(sheet.E5.v, "TOTAIS GERAIS:");
      assert.deepEqual([sheet.H2.v, sheet.H3.v, sheet.H5.v], [4.25, 8, 12.25]);
      for (const endereco of ["H2", "H3", "H5"]) {
        assert.equal(sheet[endereco].t, "n");
        assert.equal(sheet[endereco].z, "0.00");
      }
      assert.equal(sheet.A5, undefined);
      if (semValores) {
        assert.equal(sheet.I1.v, "Status");
        assert.equal(sheet.J1.v, "Nota Fiscal");
        assert.equal(sheet.J5, undefined);
        assert.equal(sheet.K1, undefined);
      } else {
        assert.equal(sheet.J1.v, "Valor Total");
        assert.equal(sheet.J5.t, "n");
        assert.equal(sheet.J5.v, 1231.13);
      }
    }
  } finally {
    process.chdir(anterior);
    for (const arquivo of readdirSync(diretorio)) unlinkSync(path.join(diretorio, arquivo));
    rmdirSync(diretorio);
  }
});
