/**
 * IDNARI COSMÉTICOS & JMF COSMÉTICOS
 * Backend 100% Gratuito via Google Apps Script + Google Planilhas
 *
 * COMO INSTALAR NA SUA PLANILHA:
 * 1. Abra uma Planilha Google nova em https://sheets.new
 * 2. Vá no menu: Extensões -> Apps Script
 * 3. Apague tudo que estiver lá, cole este código inteiro e salve (Ctrl+S)
 * 4. No topo do Apps Script, selecione a função "setupPlanilha" e clique em "Executar"
 *    (Na primeira vez, autorize o acesso à sua própria planilha)
 * 5. Clique em "Implantar" -> "Nova implantação":
 *    - Tipo: App da Web
 *    - Executar como: Eu (seu e-mail)
 *    - Quem pode acessar: Qualquer pessoa
 * 6. Copie a URL gerada (termina com /exec) e cole no aplicativo!
 */

var SHEET_DASHBOARD = 'Dashboard';
var SHEET_LANCAMENTOS = 'Lancamentos';
var SHEET_CLIENTES = 'Clientes_Rota';
var SHEET_FECHADOS = 'Dias_Fechados';
var SHEET_RELATORIO = 'Relatorio_A4';

var PROP_PIN_HASH = 'GESTAO_PIN_HASH';
var PROP_PIN_SALT = 'GESTAO_PIN_SALT';
var TOKEN_TTL_SECONDS = 43200; // 12 horas

var VALID_ORIGINS = ['Nota já Vendida', 'Venda Feita no Dia'];
var VALID_STATUSES = ['Quitando Tudo', 'Haver'];
var VALID_PAYMENTS = ['Dinheiro', 'PIX', 'Cartão de Débito', 'Cartão de Crédito'];

/**
 * Adiciona menu personalizado na Planilha Google ao abrir.
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Idnari & JMF Rotas')
    .addItem('1. Criar / Atualizar Abas e Dashboards', 'setupPlanilha')
    .addItem('2. Recriar Gráficos do Dashboard', 'rebuildDashboardCharts')
    .addSeparator()
    .addItem('3. Resetar PIN da Gestão (Permite criar novo PIN no App)', 'resetGestaoPinFromMenu')
    .addToUi();
}

/**
 * Permite resetar o PIN da Gestão diretamente pelo menu da planilha caso esqueça.
 */
function resetGestaoPinFromMenu() {
  var props = PropertiesService.getScriptProperties();
  props.deleteProperty(PROP_PIN_HASH);
  props.deleteProperty(PROP_PIN_SALT);
  SpreadsheetApp.getUi().alert(
    'PIN da Gestão resetado! No próximo acesso à aba Gestão no aplicativo, você poderá definir um novo PIN.'
  );
}

/**
 * Cria todas as abas, cabeçalhos, formatações, fórmulas de Dashboard e gráficos nativos.
 */
function setupPlanilha() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var tz = ss.getSpreadsheetTimeZone() || 'America/Sao_Paulo';

  // 1. Aba Lancamentos
  var shLanc = getOrCreateSheet_(ss, SHEET_LANCAMENTOS);
  var lancHeaders = [
    'ID',
    'Data da Rota',
    'Consultora',
    'Código Cliente',
    'Duplicata',
    'Cliente Titular',
    'Pago por Terceiro',
    'Nome Pagador (3º)',
    'Tipo Recebimento',
    'Situação Título',
    'Forma Pagamento',
    'Valor (R$)',
    'Observação',
    'Criado Em',
    'Dispositivo',
  ];
  setupDataSheet_(shLanc, lancHeaders, '#0a0a0a', '#b58938');
  shLanc.getRange('B2:B').setNumberFormat('dd/mm/yyyy');
  shLanc.getRange('L2:L').setNumberFormat('"R$ "#,##0.00');
  shLanc.setColumnWidth(1, 135);
  shLanc.setColumnWidth(2, 110);
  shLanc.setColumnWidth(3, 155);
  shLanc.setColumnWidth(4, 105);
  shLanc.setColumnWidth(5, 95);
  shLanc.setColumnWidth(6, 220);
  shLanc.setColumnWidth(7, 125);
  shLanc.setColumnWidth(8, 190);
  shLanc.setColumnWidth(9, 150);
  shLanc.setColumnWidth(10, 130);
  shLanc.setColumnWidth(11, 150);
  shLanc.setColumnWidth(12, 120);
  shLanc.setColumnWidth(13, 240);
  shLanc.setColumnWidth(14, 150);
  shLanc.setColumnWidth(15, 130);

  // 2. Aba Clientes_Rota
  var shCli = getOrCreateSheet_(ss, SHEET_CLIENTES);
  var cliHeaders = [
    'ID',
    'Data da Rota',
    'Consultora',
    'Código Cliente',
    'Nome do Cliente',
    'Status na Data',
  ];
  setupDataSheet_(shCli, cliHeaders, '#1f4e78', '#ffffff');
  shCli.getRange('B2:B').setNumberFormat('dd/mm/yyyy');
  shCli.setColumnWidth(1, 135);
  shCli.setColumnWidth(2, 115);
  shCli.setColumnWidth(3, 165);
  shCli.setColumnWidth(4, 115);
  shCli.setColumnWidth(5, 250);
  shCli.setColumnWidth(6, 150);

  // 3. Aba Dias_Fechados
  var shClosed = getOrCreateSheet_(ss, SHEET_FECHADOS);
  var closedHeaders = ['Data da Rota', 'Fechado Em', 'Observação'];
  setupDataSheet_(shClosed, closedHeaders, '#262626', '#ffffff');
  shClosed.getRange('A2:A').setNumberFormat('dd/mm/yyyy');
  shClosed.setColumnWidth(1, 130);
  shClosed.setColumnWidth(2, 190);
  shClosed.setColumnWidth(3, 280);

  // 4. Aba Dashboard (com KPIs, tabelas consolidadas e gráficos)
  var shDash = getOrCreateSheet_(ss, SHEET_DASHBOARD);
  buildDashboardSheet_(shDash, tz);

  // 5. Aba Relatorio_A4 (espelho de impressão corporativa dentro da própria planilha)
  var shRel = getOrCreateSheet_(ss, SHEET_RELATORIO);
  buildA4Sheet_(shRel);

  // Organiza a ordem das abas deixando Dashboard em 1º
  ss.setActiveSheet(shDash);
  ss.moveActiveSheet(1);
  ss.setActiveSheet(shLanc);
  ss.moveActiveSheet(2);
  ss.setActiveSheet(shCli);
  ss.moveActiveSheet(3);
  ss.setActiveSheet(shRel);
  ss.moveActiveSheet(4);
  ss.setActiveSheet(shClosed);
  ss.moveActiveSheet(5);
  ss.setActiveSheet(shDash);

  rebuildDashboardCharts();
}

function getOrCreateSheet_(ss, name) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  return sheet;
}

function setupDataSheet_(sheet, headers, bgHex, fgHex) {
  if (sheet.getMaxColumns() < headers.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
  }
  var headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange.setValues([headers]);
  headerRange
    .setBackground(bgHex)
    .setFontColor(fgHex)
    .setFontWeight('bold')
    .setFontSize(10)
    .setHorizontalAlignment('left')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(1, 30);
  sheet.setFrozenRows(1);

  if (!sheet.getFilter()) {
    sheet.getRange(1, 1, Math.max(sheet.getLastRow(), 2), headers.length).createFilter();
  }
}

function buildDashboardSheet_(sh, tz) {
  sh.clear();
  sh.setHiddenGridlines(true);

  if (sh.getMaxColumns() < 12) {
    sh.insertColumnsAfter(sh.getMaxColumns(), 12 - sh.getMaxColumns());
  }
  if (sh.getMaxRows() < 40) {
    sh.insertRowsAfter(sh.getMaxRows(), 40 - sh.getMaxRows());
  }

  var widths = [210, 120, 145, 25, 210, 110, 145, 25, 190, 160, 160, 40];
  for (var i = 0; i < widths.length; i++) {
    sh.setColumnWidth(i + 1, widths[i]);
  }

  // Cabeçalho Corporativo
  sh.getRange('A1:K1').merge();
  sh.getRange('A1')
    .setValue('IDNARI COSMÉTICOS  |  JMF COSMÉTICOS  —  DASHBOARD DE ROTAS E RECEBIMENTOS')
    .setBackground('#0a0a0a')
    .setFontColor('#b58938')
    .setFontWeight('bold')
    .setFontSize(13)
    .setVerticalAlignment('middle')
    .setHorizontalAlignment('left');
  sh.setRowHeight(1, 42);

  sh.getRange('A2:K2').merge();
  sh.getRange('A2')
    .setValue('Painel automático conectado ao aplicativo da consultora. Altere a Data ou Consultora na linha 4 para filtrar.')
    .setBackground('#171717')
    .setFontColor('#e5e5e5')
    .setFontSize(9)
    .setVerticalAlignment('middle');
  sh.setRowHeight(2, 24);

  sh.setRowHeight(3, 10);

  // Barra de Filtros (Linha 4)
  sh.getRange('A4').setValue('DATA SELECIONADA:').setFontWeight('bold').setBackground('#f5f5f4').setVerticalAlignment('middle');
  sh.getRange('B4')
    .setFormula('=TODAY()')
    .setNumberFormat('dd/mm/yyyy')
    .setBackground('#eff6ff')
    .setFontColor('#1e3a8a')
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setBorder(true, true, true, true, false, false, '#1f4e78', SpreadsheetApp.BorderStyle.SOLID);

  sh.getRange('C4').setValue('CONSULTORA:').setFontWeight('bold').setBackground('#f5f5f4').setHorizontalAlignment('right').setVerticalAlignment('middle');
  sh.getRange('E4')
    .setValue('Todas')
    .setBackground('#eff6ff')
    .setFontColor('#1e3a8a')
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setBorder(true, true, true, true, false, false, '#1f4e78', SpreadsheetApp.BorderStyle.SOLID);

  var ruleConsultora = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Todas', 'JÔSE BARBOSA'], true)
    .setAllowInvalid(true)
    .build();
  sh.getRange('E4').setDataValidation(ruleConsultora);

  sh.getRange('G4').setValue('STATUS DO DIA:').setFontWeight('bold').setBackground('#f5f5f4').setHorizontalAlignment('right').setVerticalAlignment('middle');
  sh.getRange('I4:J4').merge();
  sh.getRange('I4')
    .setFormula('=IF(COUNTIF(Dias_Fechados!$A:$A,$B$4)>0,"DIA FECHADO / BLOQUEADO","EM ABERTO PARA RECEBIMENTOS")')
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setBackground('#fef3c7')
    .setFontColor('#78350f');
  sh.setRowHeight(4, 30);
  sh.setRowHeight(5, 12);

  // Cartões de KPI (Linhas 6 e 7)
  var kpis = [
    {
      col: 'A',
      title: 'TOTAL RECEBIDO NO DIA',
      formula: '=IF($E$4="Todas",SUMIFS(Lancamentos!$L:$L,Lancamentos!$B:$B,$B$4),SUMIFS(Lancamentos!$L:$L,Lancamentos!$B:$B,$B$4,Lancamentos!$C:$C,$E$4))',
      fmt: '"R$ "#,##0.00',
      bg: '#0a0a0a',
      fg: '#b58938',
    },
    {
      col: 'B',
      title: 'DINHEIRO EM MÃOS',
      formula: '=IF($E$4="Todas",SUMIFS(Lancamentos!$L:$L,Lancamentos!$B:$B,$B$4,Lancamentos!$K:$K,"Dinheiro"),SUMIFS(Lancamentos!$L:$L,Lancamentos!$B:$B,$B$4,Lancamentos!$C:$C,$E$4,Lancamentos!$K:$K,"Dinheiro"))',
      fmt: '"R$ "#,##0.00',
      bg: '#ecfdf5',
      fg: '#065f46',
    },
    {
      col: 'C',
      title: 'PIX / BANCO',
      formula: '=IF($E$4="Todas",SUMIFS(Lancamentos!$L:$L,Lancamentos!$B:$B,$B$4,Lancamentos!$K:$K,"PIX"),SUMIFS(Lancamentos!$L:$L,Lancamentos!$B:$B,$B$4,Lancamentos!$C:$C,$E$4,Lancamentos!$K:$K,"PIX"))',
      fmt: '"R$ "#,##0.00',
      bg: '#eff6ff',
      fg: '#1e3a8a',
    },
    {
      col: 'E',
      title: 'CARTÃO (DÉBITO + CRÉDITO)',
      formula: '=IF($E$4="Todas",SUMIFS(Lancamentos!$L:$L,Lancamentos!$B:$B,$B$4,Lancamentos!$K:$K,"Cartão de Débito")+SUMIFS(Lancamentos!$L:$L,Lancamentos!$B:$B,$B$4,Lancamentos!$K:$K,"Cartão de Crédito"),SUMIFS(Lancamentos!$L:$L,Lancamentos!$B:$B,$B$4,Lancamentos!$C:$C,$E$4,Lancamentos!$K:$K,"Cartão de Débito")+SUMIFS(Lancamentos!$L:$L,Lancamentos!$B:$B,$B$4,Lancamentos!$C:$C,$E$4,Lancamentos!$K:$K,"Cartão de Crédito"))',
      fmt: '"R$ "#,##0.00',
      bg: '#f5f5f4',
      fg: '#171717',
    },
    {
      col: 'F',
      title: 'QTD. RECEBIMENTOS',
      formula: '=IF($E$4="Todas",COUNTIFS(Lancamentos!$B:$B,$B$4),COUNTIFS(Lancamentos!$B:$B,$B$4,Lancamentos!$C:$C,$E$4))',
      fmt: '0',
      bg: '#f5f5f4',
      fg: '#171717',
    },
    {
      col: 'G',
      title: 'PAGOS POR TERCEIROS',
      formula: '=IF($E$4="Todas",COUNTIFS(Lancamentos!$B:$B,$B$4,Lancamentos!$G:$G,"Sim"),COUNTIFS(Lancamentos!$B:$B,$B$4,Lancamentos!$C:$C,$E$4,Lancamentos!$G:$G,"Sim"))',
      fmt: '0',
      bg: '#fffbeb',
      fg: '#92400e',
    },
  ];

  sh.setRowHeight(6, 22);
  sh.setRowHeight(7, 34);

  for (var k = 0; k < kpis.length; k++) {
    var kpi = kpis[k];
    sh.getRange(kpi.col + '6')
      .setValue(kpi.title)
      .setBackground(kpi.bg)
      .setFontColor(kpi.bg === '#0a0a0a' ? '#e5e5e5' : '#525252')
      .setFontWeight('bold')
      .setFontSize(8)
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
    sh.getRange(kpi.col + '7')
      .setFormula(kpi.formula)
      .setNumberFormat(kpi.fmt)
      .setBackground(kpi.bg)
      .setFontColor(kpi.fg)
      .setFontWeight('bold')
      .setFontSize(13)
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
    sh.getRange(kpi.col + '6:' + kpi.col + '7').setBorder(true, true, true, true, false, false, '#d4d4d4', SpreadsheetApp.BorderStyle.SOLID);
  }

  sh.setRowHeight(8, 14);

  // BLOCO 1: Tabela por Forma de Pagamento (A9:C15)
  sh.getRange('A9:C9').merge();
  sh.getRange('A9')
    .setValue('RECEBIMENTO CONSOLIDADO POR FORMA DE PAGAMENTO')
    .setBackground('#1f4e78')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontSize(10)
    .setVerticalAlignment('middle');
  sh.setRowHeight(9, 26);

  sh.getRange('A10:C10')
    .setValues([['Forma de Pagamento', 'Qtd.', 'Valor (R$)']])
    .setBackground('#e5e7eb')
    .setFontWeight('bold')
    .setFontSize(9);

  var methods = ['Dinheiro', 'PIX', 'Cartão de Débito', 'Cartão de Crédito'];
  for (var m = 0; m < methods.length; m++) {
    var row = 11 + m;
    var method = methods[m];
    sh.getRange(row, 1).setValue(method);
    sh.getRange(row, 2)
      .setFormula('=IF($E$4="Todas",COUNTIFS(Lancamentos!$B:$B,$B$4,Lancamentos!$K:$K,A' + row + '),COUNTIFS(Lancamentos!$B:$B,$B$4,Lancamentos!$C:$C,$E$4,Lancamentos!$K:$K,A' + row + '))')
      .setHorizontalAlignment('center');
    sh.getRange(row, 3)
      .setFormula('=IF($E$4="Todas",SUMIFS(Lancamentos!$L:$L,Lancamentos!$B:$B,$B$4,Lancamentos!$K:$K,A' + row + '),SUMIFS(Lancamentos!$L:$L,Lancamentos!$B:$B,$B$4,Lancamentos!$C:$C,$E$4,Lancamentos!$K:$K,A' + row + '))')
      .setNumberFormat('"R$ "#,##0.00');
  }

  sh.getRange('A15').setValue('TOTAL GERAL');
  sh.getRange('B15').setFormula('=SUM(B11:B14)').setHorizontalAlignment('center');
  sh.getRange('C15').setFormula('=SUM(C11:C14)').setNumberFormat('"R$ "#,##0.00');
  sh.getRange('A15:C15').setBackground('#fef3c7').setFontWeight('bold');
  sh.getRange('A10:C15').setBorder(true, true, true, true, true, true, '#525252', SpreadsheetApp.BorderStyle.SOLID);

  // BLOCO 2: Origem do Recebimento & Situação do Título (E9:G15)
  sh.getRange('E9:G9').merge();
  sh.getRange('E9')
    .setValue('ORIGEM DA VENDA E SITUAÇÃO DOS TÍTULOS')
    .setBackground('#0a0a0a')
    .setFontColor('#b58938')
    .setFontWeight('bold')
    .setFontSize(10)
    .setVerticalAlignment('middle');

  sh.getRange('E10:G10')
    .setValues([['Classificação', 'Qtd.', 'Valor (R$)']])
    .setBackground('#e5e7eb')
    .setFontWeight('bold')
    .setFontSize(9);

  var classRows = [
    { label: 'Nota já Vendida', colLetter: 'I' },
    { label: 'Venda Feita no Dia', colLetter: 'I' },
    { label: 'Quitando Tudo', colLetter: 'J' },
    { label: 'Haver', colLetter: 'J' },
  ];
  for (var c = 0; c < classRows.length; c++) {
    var crow = 11 + c;
    var item = classRows[c];
    sh.getRange(crow, 5).setValue(item.label);
    sh.getRange(crow, 6)
      .setFormula('=IF($E$4="Todas",COUNTIFS(Lancamentos!$B:$B,$B$4,Lancamentos!$' + item.colLetter + ':$' + item.colLetter + ',E' + crow + '),COUNTIFS(Lancamentos!$B:$B,$B$4,Lancamentos!$C:$C,$E$4,Lancamentos!$' + item.colLetter + ':$' + item.colLetter + ',E' + crow + '))')
      .setHorizontalAlignment('center');
    sh.getRange(crow, 7)
      .setFormula('=IF($E$4="Todas",SUMIFS(Lancamentos!$L:$L,Lancamentos!$B:$B,$B$4,Lancamentos!$' + item.colLetter + ':$' + item.colLetter + ',E' + crow + '),SUMIFS(Lancamentos!$L:$L,Lancamentos!$B:$B,$B$4,Lancamentos!$C:$C,$E$4,Lancamentos!$' + item.colLetter + ':$' + item.colLetter + ',E' + crow + '))')
      .setNumberFormat('"R$ "#,##0.00');
  }
  sh.getRange('E15').setValue('Pago por Terceiro (Sim)');
  sh.getRange('F15')
    .setFormula('=IF($E$4="Todas",COUNTIFS(Lancamentos!$B:$B,$B$4,Lancamentos!$G:$G,"Sim"),COUNTIFS(Lancamentos!$B:$B,$B$4,Lancamentos!$C:$C,$E$4,Lancamentos!$G:$G,"Sim"))')
    .setHorizontalAlignment('center');
  sh.getRange('G15')
    .setFormula('=IF($E$4="Todas",SUMIFS(Lancamentos!$L:$L,Lancamentos!$B:$B,$B$4,Lancamentos!$G:$G,"Sim"),SUMIFS(Lancamentos!$L:$L,Lancamentos!$B:$B,$B$4,Lancamentos!$C:$C,$E$4,Lancamentos!$G:$G,"Sim"))')
    .setNumberFormat('"R$ "#,##0.00');
  sh.getRange('E10:G15').setBorder(true, true, true, true, true, true, '#525252', SpreadsheetApp.BorderStyle.SOLID);

  sh.setRowHeight(16, 14);

  // BLOCO 3: Evolução dos últimos 14 dias (A17:C32)
  sh.getRange('A17:C17').merge();
  sh.getRange('A17')
    .setValue('EVOLUÇÃO DIÁRIA (ÚLTIMOS 14 DIAS)')
    .setBackground('#1f4e78')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontSize(10);
  sh.setRowHeight(17, 26);

  sh.getRange('A18:C18')
    .setValues([['Data', 'Qtd.', 'Total Recebido (R$)']])
    .setBackground('#e5e7eb')
    .setFontWeight('bold')
    .setFontSize(9);

  for (var d = 0; d < 14; d++) {
    var drow = 19 + d;
    var offset = 13 - d;
    sh.getRange(drow, 1)
      .setFormula('=$B$4-' + offset)
      .setNumberFormat('dd/mm');
    sh.getRange(drow, 2)
      .setFormula('=IF($E$4="Todas",COUNTIFS(Lancamentos!$B:$B,A' + drow + '),COUNTIFS(Lancamentos!$B:$B,A' + drow + ',Lancamentos!$C:$C,$E$4))')
      .setHorizontalAlignment('center');
    sh.getRange(drow, 3)
      .setFormula('=IF($E$4="Todas",SUMIFS(Lancamentos!$L:$L,Lancamentos!$B:$B,A' + drow + '),SUMIFS(Lancamentos!$L:$L,Lancamentos!$B:$B,A' + drow + ',Lancamentos!$C:$C,$E$4))')
      .setNumberFormat('"R$ "#,##0.00');
  }
  sh.getRange('A18:C32').setBorder(true, true, true, true, true, true, '#d4d4d4', SpreadsheetApp.BorderStyle.SOLID);
}

/**
 * Remove gráficos antigos do Dashboard e cria 2 gráficos nativos atualizados.
 */
function rebuildDashboardCharts() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_DASHBOARD);
  if (!sh) return;

  var existing = sh.getCharts();
  for (var i = 0; i < existing.length; i++) {
    sh.removeChart(existing[i]);
  }

  // Gráfico 1: Pizza por Forma de Pagamento
  var pieChart = sh
    .newChart()
    .setChartType(Charts.ChartType.PIE)
    .addRange(sh.getRange('A10:A14'))
    .addRange(sh.getRange('C10:C14'))
    .setOption('title', 'Recebimentos por Forma de Pagamento (Dia)')
    .setOption('pieHole', 0.42)
    .setOption('colors', ['#065f46', '#1f4e78', '#b58938', '#404040'])
    .setOption('legend', { position: 'right' })
    .setPosition(9, 9, 0, 0)
    .build();
  sh.insertChart(pieChart);

  // Gráfico 2: Colunas dos últimos 14 dias
  var barChart = sh
    .newChart()
    .setChartType(Charts.ChartType.COLUMN)
    .addRange(sh.getRange('A18:A32'))
    .addRange(sh.getRange('C18:C32'))
    .setOption('title', 'Evolução Diária de Recebimentos (R$)')
    .setOption('colors', ['#1f4e78'])
    .setOption('legend', { position: 'none' })
    .setPosition(17, 5, 0, 0)
    .build();
  sh.insertChart(barChart);
}

/**
 * Monta a aba Relatorio_A4 espelhando o formulário corporativo pronto para Ctrl+P na planilha.
 */
function buildA4Sheet_(sh) {
  sh.clear();
  if (sh.getMaxColumns() < 7) {
    sh.insertColumnsAfter(sh.getMaxColumns(), 7 - sh.getMaxColumns());
  }

  var widths = [85, 85, 250, 105, 105, 110, 145];
  for (var i = 0; i < widths.length; i++) {
    sh.setColumnWidth(i + 1, widths[i]);
  }

  // Cabeçalho A4
  sh.getRange('A1:B2').merge();
  sh.getRange('A1')
    .setValue('IDNARI\ncosméticos')
    .setFontFamily('Georgia')
    .setFontWeight('bold')
    .setFontColor('#b58938')
    .setBackground('#ffffff')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  sh.getRange('C1:E1').merge();
  sh.getRange('C1')
    .setValue('Idnari Cosméticos / JMF Cosméticos — Prestação de Contas')
    .setFontWeight('bold')
    .setFontSize(11)
    .setHorizontalAlignment('center');

  sh.getRange('C2:E2').merge();
  sh.getRange('C2')
    .setFormula('="Data: " & TEXT(Dashboard!B4,"dd/mm/yyyy") & "   |   Consultora: " & Dashboard!E4')
    .setFontSize(10)
    .setHorizontalAlignment('center');

  sh.getRange('F1:G2').merge();
  sh.getRange('F1')
    .setValue('JMF\nCOSMÉTICOS')
    .setFontWeight('bold')
    .setFontColor('#333333')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  sh.getRange('A1:G2').setBorder(true, true, true, true, false, false, '#000000', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);

  // Bloco 1: Relatório de Recebimento de Clientes
  sh.getRange('A4:G4').merge();
  sh.getRange('A4')
    .setValue('RELATÓRIO DE RECEBIMENTO DE CLIENTES')
    .setBackground('#d4d4d4')
    .setFontWeight('bold')
    .setFontSize(10)
    .setHorizontalAlignment('center')
    .setBorder(true, true, true, true, false, false, '#000000', SpreadsheetApp.BorderStyle.SOLID);

  sh.getRange('A5:G5')
    .setValues([['CÓDIGO', 'DUPLICATA', 'CLIENTE TITULAR / PAGADOR (3º)', 'DINHEIRO', 'PIX / BANCO', 'CARTÃO', 'ORIGEM / SITUAÇÃO']])
    .setBackground('#f5f5f4')
    .setFontWeight('bold')
    .setFontSize(9)
    .setHorizontalAlignment('center')
    .setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID);

  // Fórmula dinâmica que puxa os lançamentos da data/consultora selecionados no Dashboard
  sh.getRange('A6').setFormula(
    '=IFERROR(IF(Dashboard!E4="Todas",' +
      'ARRAYFORMULA(FILTER({Lancamentos!D2:D,Lancamentos!E2:E,IF(Lancamentos!G2:G="Sim",Lancamentos!F2:F&" (Pago 3º: "&Lancamentos!H2:H&")",Lancamentos!F2:F),IF(Lancamentos!K2:K="Dinheiro",Lancamentos!L2:L,""),IF(Lancamentos!K2:K="PIX",Lancamentos!L2:L,""),IF(Lancamentos!K2:K="Cartão de Débito",TEXT(Lancamentos!L2:L,"R$ #,##0.00")&" (D)",IF(Lancamentos!K2:K="Cartão de Crédito",TEXT(Lancamentos!L2:L,"R$ #,##0.00")&" (C)","")),Lancamentos!I2:I&" · "&Lancamentos!J2:J},Lancamentos!B2:B=Dashboard!B4)),' +
      'ARRAYFORMULA(FILTER({Lancamentos!D2:D,Lancamentos!E2:E,IF(Lancamentos!G2:G="Sim",Lancamentos!F2:F&" (Pago 3º: "&Lancamentos!H2:H&")",Lancamentos!F2:F),IF(Lancamentos!K2:K="Dinheiro",Lancamentos!L2:L,""),IF(Lancamentos!K2:K="PIX",Lancamentos!L2:L,""),IF(Lancamentos!K2:K="Cartão de Débito",TEXT(Lancamentos!L2:L,"R$ #,##0.00")&" (D)",IF(Lancamentos!K2:K="Cartão de Crédito",TEXT(Lancamentos!L2:L,"R$ #,##0.00")&" (C)","")),Lancamentos!I2:I&" · "&Lancamentos!J2:J},(Lancamentos!B2:B=Dashboard!B4)*(Lancamentos!C2:C=Dashboard!E4)))' +
      ',{"","","Nenhum recebimento encontrado para os filtros do Dashboard","","","",""})'
  );
  sh.getRange('D6:E35').setNumberFormat('"R$ "#,##0.00');
}

// ============================================================================
// API WEB (doGet / doPost) PARA O APLICATIVO NO GITHUB PAGES / CELULAR
// ============================================================================

function doGet(e) {
  return jsonOutput_({
    ok: true,
    app: 'Idnari & JMF Cosméticos — Rotas API',
    pinClaimed: isPinConfigured_(),
  });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOutput_({ ok: false, error: 'Corpo da requisição vazio.' });
    }
    var body = JSON.parse(e.postData.contents);
    var action = String(body.action || '');

    if (action === 'ping') {
      return jsonOutput_({ ok: true, pinClaimed: isPinConfigured_() });
    }

    if (action === 'claimGestaoPin') {
      return handleClaimGestaoPin_(body);
    }

    if (action === 'loginGestao') {
      return handleLoginGestao_(body);
    }

    if (action === 'logoutGestao') {
      revokeToken_(body.token);
      return jsonOutput_({ ok: true });
    }

    if (action === 'changeGestaoPin') {
      if (!verifyToken_(body.token)) {
        return jsonOutput_({ ok: false, error: 'Sessão da Gestão expirada. Entre novamente com o PIN.' });
      }
      return handleChangeGestaoPin_(body);
    }

    if (action === 'sync') {
      return handleSync_(body);
    }

    if (action === 'addEntry') {
      return handleAddEntry_(body);
    }

    if (action === 'deleteEntry') {
      return handleDeleteEntry_(body);
    }

    if (action === 'addRouteClients') {
      if (!verifyToken_(body.token)) {
        return jsonOutput_({ ok: false, error: 'Ação exclusiva da Gestão.' });
      }
      return handleAddRouteClients_(body);
    }

    if (action === 'deleteRouteClient') {
      if (!verifyToken_(body.token)) {
        return jsonOutput_({ ok: false, error: 'Ação exclusiva da Gestão.' });
      }
      return handleDeleteRouteClient_(body);
    }

    if (action === 'closeDay') {
      if (!verifyToken_(body.token)) {
        return jsonOutput_({ ok: false, error: 'Ação exclusiva da Gestão.' });
      }
      return handleCloseDay_(body);
    }

    if (action === 'reopenDay') {
      if (!verifyToken_(body.token)) {
        return jsonOutput_({ ok: false, error: 'Ação exclusiva da Gestão.' });
      }
      return handleReopenDay_(body);
    }

    if (action === 'seedSamples') {
      if (!verifyToken_(body.token)) {
        return jsonOutput_({ ok: false, error: 'Ação exclusiva da Gestão.' });
      }
      return handleSeedSamples_(body);
    }

    if (action === 'clearDayEntries') {
      if (!verifyToken_(body.token)) {
        return jsonOutput_({ ok: false, error: 'Ação exclusiva da Gestão.' });
      }
      return handleClearDayEntries_(body);
    }

    return jsonOutput_({ ok: false, error: 'Ação desconhecida: ' + action });
  } catch (err) {
    return jsonOutput_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function jsonOutput_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function ensureSheetsReady_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss.getSheetByName(SHEET_LANCAMENTOS) || !ss.getSheetByName(SHEET_FECHADOS)) {
    setupPlanilha();
  }
  return ss;
}

// ---------- Segurança / PIN ----------

function isPinConfigured_() {
  var props = PropertiesService.getScriptProperties();
  return Boolean(props.getProperty(PROP_PIN_HASH));
}

function hashPin_(pin, salt) {
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    salt + ':' + pin,
    Utilities.Charset.UTF_8
  );
  return digest
    .map(function (b) {
      var v = b < 0 ? b + 256 : b;
      return ('0' + v.toString(16)).slice(-2);
    })
    .join('');
}

function issueToken_() {
  var token = Utilities.getUuid() + '-' + Utilities.getUuid();
  CacheService.getScriptCache().put('tok_' + token, 'gestao', TOKEN_TTL_SECONDS);
  return token;
}

function verifyToken_(token) {
  if (!token || typeof token !== 'string') return false;
  return CacheService.getScriptCache().get('tok_' + token) === 'gestao';
}

function revokeToken_(token) {
  if (!token || typeof token !== 'string') return;
  CacheService.getScriptCache().remove('tok_' + token);
}

function handleClaimGestaoPin_(body) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (isPinConfigured_()) {
      return jsonOutput_({ ok: false, error: 'O PIN da Gestão já foi definido anteriormente.' });
    }
    var pin = String(body.pin || '').trim();
    if (pin.length < 4 || pin.length > 20) {
      return jsonOutput_({ ok: false, error: 'O PIN deve ter entre 4 e 20 caracteres.' });
    }
    var salt = Utilities.getUuid();
    var hash = hashPin_(pin, salt);
    var props = PropertiesService.getScriptProperties();
    props.setProperty(PROP_PIN_SALT, salt);
    props.setProperty(PROP_PIN_HASH, hash);
    return jsonOutput_({ ok: true, token: issueToken_(), pinClaimed: true });
  } finally {
    lock.releaseLock();
  }
}

function handleLoginGestao_(body) {
  var props = PropertiesService.getScriptProperties();
  var salt = props.getProperty(PROP_PIN_SALT);
  var storedHash = props.getProperty(PROP_PIN_HASH);
  if (!salt || !storedHash) {
    return jsonOutput_({ ok: false, needsClaim: true, error: 'Crie primeiro o PIN da Gestão.' });
  }
  var pin = String(body.pin || '').trim();
  if (hashPin_(pin, salt) !== storedHash) {
    return jsonOutput_({ ok: false, error: 'PIN da Gestão incorreto.' });
  }
  return jsonOutput_({ ok: true, token: issueToken_(), pinClaimed: true });
}

function handleChangeGestaoPin_(body) {
  var newPin = String(body.newPin || '').trim();
  if (newPin.length < 4 || newPin.length > 20) {
    return jsonOutput_({ ok: false, error: 'O novo PIN deve ter entre 4 e 20 caracteres.' });
  }
  var salt = Utilities.getUuid();
  var hash = hashPin_(newPin, salt);
  var props = PropertiesService.getScriptProperties();
  props.setProperty(PROP_PIN_SALT, salt);
  props.setProperty(PROP_PIN_HASH, hash);
  return jsonOutput_({ ok: true });
}

// ---------- Helpers de Data ----------

function isoToSheetDate_(isoStr) {
  var parts = String(isoStr || '').split('-');
  if (parts.length !== 3) return new Date();
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}

function cellToIsoDate_(val, tz) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
  }
  var s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) {
    var p = s.split('/');
    return p[2] + '-' + p[1] + '-' + p[0];
  }
  return s;
}

function getTodayIso_(tz) {
  return Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
}

function isDateLockedInSheets_(ss, tz, dataRota) {
  var shClosed = ss.getSheetByName(SHEET_FECHADOS);
  if (shClosed && shClosed.getLastRow() > 1) {
    var closedVals = shClosed.getRange(2, 1, shClosed.getLastRow() - 1, 1).getValues();
    for (var i = 0; i < closedVals.length; i++) {
      if (cellToIsoDate_(closedVals[i][0], tz) === dataRota) {
        return true;
      }
    }
  }
  var todayIso = getTodayIso_(tz);
  if (dataRota < todayIso) {
    var shLanc = ss.getSheetByName(SHEET_LANCAMENTOS);
    if (shLanc && shLanc.getLastRow() > 1) {
      var lancDates = shLanc.getRange(2, 2, shLanc.getLastRow() - 1, 1).getValues();
      for (var j = 0; j < lancDates.length; j++) {
        if (cellToIsoDate_(lancDates[j][0], tz) === dataRota) {
          return true;
        }
      }
    }
  }
  return false;
}

// ---------- Sincronização ----------

function handleSync_(body) {
  var ss = ensureSheetsReady_();
  var tz = ss.getSpreadsheetTimeZone() || 'America/Sao_Paulo';
  var role = String(body.role || 'jose');
  var deviceId = String(body.deviceId || '');

  var isManager = role === 'gestao';
  if (isManager && !verifyToken_(body.token)) {
    return jsonOutput_({ ok: false, authRequired: true, error: 'Sessão da Gestão expirada.' });
  }

  var shLanc = ss.getSheetByName(SHEET_LANCAMENTOS);
  var entries = [];
  if (shLanc && shLanc.getLastRow() > 1) {
    var rows = shLanc.getRange(2, 1, shLanc.getLastRow() - 1, 15).getValues();
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!r[0]) continue;
      var rowDevice = String(r[14] || '');
      if (!isManager && (!deviceId || rowDevice !== deviceId)) {
        continue;
      }
      entries.push({
        id: String(r[0]),
        dataRota: cellToIsoDate_(r[1], tz),
        consultora: String(r[2] || ''),
        codigoCliente: String(r[3] || ''),
        duplicata: String(r[4] || ''),
        nomeCliente: String(r[5] || ''),
        pagoPorTerceiro: String(r[6]) === 'Sim',
        nomePagador: String(r[7] || ''),
        tipoRecebimento: String(r[8] || ''),
        situacaoTitulo: String(r[9] || ''),
        formaPagamento: String(r[10] || ''),
        valor: Number(r[11] || 0),
        observacao: String(r[12] || ''),
        criadoEm: String(r[13] || ''),
        createdByUid: rowDevice,
      });
    }
  }

  var shCli = ss.getSheetByName(SHEET_CLIENTES);
  var routeClients = [];
  if (shCli && shCli.getLastRow() > 1) {
    var cliRows = shCli.getRange(2, 1, shCli.getLastRow() - 1, 5).getValues();
    for (var c = 0; c < cliRows.length; c++) {
      var cr = cliRows[c];
      if (!cr[0]) continue;
      routeClients.push({
        id: String(cr[0]),
        dataRota: cellToIsoDate_(cr[1], tz),
        consultora: String(cr[2] || ''),
        codigoCliente: String(cr[3] || ''),
        nomeCliente: String(cr[4] || ''),
      });
    }
  }

  var shClosed = ss.getSheetByName(SHEET_FECHADOS);
  var closedDays = [];
  if (shClosed && shClosed.getLastRow() > 1) {
    var closedRows = shClosed.getRange(2, 1, shClosed.getLastRow() - 1, 2).getValues();
    for (var d = 0; d < closedRows.length; d++) {
      var dr = closedRows[d];
      if (!dr[0]) continue;
      closedDays.push({
        dataRota: cellToIsoDate_(dr[0], tz),
        fechadoEm: String(dr[1] || ''),
      });
    }
  }

  return jsonOutput_({
    ok: true,
    pinClaimed: isPinConfigured_(),
    entries: entries,
    routeClients: routeClients,
    closedDays: closedDays,
  });
}

// ---------- Mutações ----------

function handleAddEntry_(body) {
  var entry = body.entry || {};
  var deviceId = String(body.deviceId || '').slice(0, 80);
  var dataRota = String(entry.dataRota || '').trim();
  var consultora = String(entry.consultora || '').trim().slice(0, 80);
  var nomeCliente = String(entry.nomeCliente || '').trim().slice(0, 120);
  var pagoPorTerceiro = Boolean(entry.pagoPorTerceiro);
  var nomePagador = pagoPorTerceiro ? String(entry.nomePagador || '').trim().slice(0, 120) : '';
  var tipoRecebimento = String(entry.tipoRecebimento || '');
  var situacaoTitulo = String(entry.situacaoTitulo || '');
  var formaPagamento = String(entry.formaPagamento || '');
  var valor = Number(entry.valor || 0);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataRota) || !consultora || !nomeCliente) {
    return jsonOutput_({ ok: false, error: 'Dados obrigatórios incompletos.' });
  }
  if (VALID_ORIGINS.indexOf(tipoRecebimento) === -1 || VALID_STATUSES.indexOf(situacaoTitulo) === -1 || VALID_PAYMENTS.indexOf(formaPagamento) === -1) {
    return jsonOutput_({ ok: false, error: 'Tipo de recebimento, situação ou pagamento inválido.' });
  }
  if (pagoPorTerceiro && !nomePagador) {
    return jsonOutput_({ ok: false, error: 'Nome do pagador (terceiro) é obrigatório.' });
  }
  if (!isFinite(valor) || valor <= 0) {
    return jsonOutput_({ ok: false, error: 'Valor inválido.' });
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = ensureSheetsReady_();
    var tz = ss.getSpreadsheetTimeZone() || 'America/Sao_Paulo';

    if (isDateLockedInSheets_(ss, tz, dataRota)) {
      return jsonOutput_({ ok: false, error: 'Esta data está fechada ou bloqueada para novos lançamentos.' });
    }

    var shLanc = ss.getSheetByName(SHEET_LANCAMENTOS);
    var entryId = String(entry.id || ('entry-' + new Date().getTime())).slice(0, 64);

    // Idempotência para sincronização offline sem duplicar linha
    if (shLanc.getLastRow() > 1) {
      var ids = shLanc.getRange(2, 1, shLanc.getLastRow() - 1, 1).getValues();
      for (var i = 0; i < ids.length; i++) {
        if (String(ids[i][0]) === entryId) {
          return jsonOutput_({ ok: true, id: entryId, duplicateIdempotent: true });
        }
      }
    }

    var nowText = Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy HH:mm:ss');
    shLanc.appendRow([
      entryId,
      isoToSheetDate_(dataRota),
      consultora,
      String(entry.codigoCliente || '').slice(0, 24),
      String(entry.duplicata || '').slice(0, 32),
      nomeCliente,
      pagoPorTerceiro ? 'Sim' : 'Não',
      nomePagador,
      tipoRecebimento,
      situacaoTitulo,
      formaPagamento,
      Math.round(valor * 100) / 100,
      String(entry.observacao || '').slice(0, 300),
      nowText,
      deviceId,
    ]);
    var lastRow = shLanc.getLastRow();
    shLanc.getRange(lastRow, 2).setNumberFormat('dd/mm/yyyy');
    shLanc.getRange(lastRow, 12).setNumberFormat('"R$ "#,##0.00');

    return jsonOutput_({ ok: true, id: entryId });
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteEntry_(body) {
  var entryId = String(body.id || '');
  var deviceId = String(body.deviceId || '');
  var isManager = verifyToken_(body.token);
  if (!entryId) return jsonOutput_({ ok: false, error: 'ID inválido.' });

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = ensureSheetsReady_();
    var tz = ss.getSpreadsheetTimeZone() || 'America/Sao_Paulo';
    var shLanc = ss.getSheetByName(SHEET_LANCAMENTOS);
    if (shLanc.getLastRow() <= 1) return jsonOutput_({ ok: true });

    var rows = shLanc.getRange(2, 1, shLanc.getLastRow() - 1, 15).getValues();
    for (var i = rows.length - 1; i >= 0; i--) {
      if (String(rows[i][0]) === entryId) {
        var rowDate = cellToIsoDate_(rows[i][1], tz);
        var rowDevice = String(rows[i][14] || '');
        if (!isManager && (!deviceId || rowDevice !== deviceId)) {
          return jsonOutput_({ ok: false, error: 'Sem permissão para excluir este lançamento.' });
        }
        if (isDateLockedInSheets_(ss, tz, rowDate)) {
          return jsonOutput_({ ok: false, error: 'Dia bloqueado: não é permitido excluir lançamentos.' });
        }
        shLanc.deleteRow(i + 2);
        return jsonOutput_({ ok: true });
      }
    }
    return jsonOutput_({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

function handleAddRouteClients_(body) {
  var clients = body.clients || [];
  var dataRota = String(body.dataRota || '');
  var consultora = String(body.consultora || 'JÔSE BARBOSA').slice(0, 80);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataRota) || !clients.length) {
    return jsonOutput_({ ok: false, error: 'Lista de clientes ou data inválida.' });
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = ensureSheetsReady_();
    var shCli = ss.getSheetByName(SHEET_CLIENTES);
    var dateVal = isoToSheetDate_(dataRota);
    var ts = new Date().getTime();

    for (var i = 0; i < clients.length; i++) {
      var c = clients[i];
      var id = 'cli-' + ts + '-' + i;
      var code = String(c.codigoCliente || '').slice(0, 24);
      var name = String(c.nomeCliente || '').trim().slice(0, 120);
      if (!name) continue;
      shCli.appendRow([id, dateVal, consultora, code, name, '']);
      var r = shCli.getLastRow();
      shCli.getRange(r, 2).setNumberFormat('dd/mm/yyyy');
      shCli
        .getRange(r, 6)
        .setFormula(
          '=IF(E' + r + '="","",IF(COUNTIFS(Lancamentos!$B:$B,B' + r + ',Lancamentos!$F:$F,E' + r + ')>0,"Lançado","Aguardando"))'
        );
    }
    return jsonOutput_({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteRouteClient_(body) {
  var clientId = String(body.id || '');
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = ensureSheetsReady_();
    var shCli = ss.getSheetByName(SHEET_CLIENTES);
    if (shCli.getLastRow() <= 1) return jsonOutput_({ ok: true });
    var ids = shCli.getRange(2, 1, shCli.getLastRow() - 1, 1).getValues();
    for (var i = ids.length - 1; i >= 0; i--) {
      if (String(ids[i][0]) === clientId) {
        shCli.deleteRow(i + 2);
        break;
      }
    }
    return jsonOutput_({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

function handleCloseDay_(body) {
  var dataRota = String(body.dataRota || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataRota)) {
    return jsonOutput_({ ok: false, error: 'Data inválida.' });
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = ensureSheetsReady_();
    var tz = ss.getSpreadsheetTimeZone() || 'America/Sao_Paulo';
    var shClosed = ss.getSheetByName(SHEET_FECHADOS);
    if (shClosed.getLastRow() > 1) {
      var dates = shClosed.getRange(2, 1, shClosed.getLastRow() - 1, 1).getValues();
      for (var i = 0; i < dates.length; i++) {
        if (cellToIsoDate_(dates[i][0], tz) === dataRota) {
          return jsonOutput_({ ok: true });
        }
      }
    }
    var nowText = Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy HH:mm:ss');
    shClosed.appendRow([isoToSheetDate_(dataRota), nowText, 'Fechado pela Gestão']);
    shClosed.getRange(shClosed.getLastRow(), 1).setNumberFormat('dd/mm/yyyy');
    return jsonOutput_({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

function handleReopenDay_(body) {
  var dataRota = String(body.dataRota || '');
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = ensureSheetsReady_();
    var tz = ss.getSpreadsheetTimeZone() || 'America/Sao_Paulo';
    if (dataRota < getTodayIso_(tz)) {
      return jsonOutput_({ ok: false, error: 'Datas passadas não podem ser reabertas.' });
    }
    var shClosed = ss.getSheetByName(SHEET_FECHADOS);
    if (shClosed.getLastRow() > 1) {
      var dates = shClosed.getRange(2, 1, shClosed.getLastRow() - 1, 1).getValues();
      for (var i = dates.length - 1; i >= 0; i--) {
        if (cellToIsoDate_(dates[i][0], tz) === dataRota) {
          shClosed.deleteRow(i + 2);
        }
      }
    }
    return jsonOutput_({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

function handleSeedSamples_(body) {
  var ss = ensureSheetsReady_();
  var tz = ss.getSpreadsheetTimeZone() || 'America/Sao_Paulo';
  var today = getTodayIso_(tz);
  var deviceId = String(body.deviceId || 'gestao');

  var samples = [
    {
      id: 'seed-' + new Date().getTime() + '-0',
      dataRota: today,
      consultora: 'JÔSE BARBOSA',
      codigoCliente: '1042',
      duplicata: '01/02',
      nomeCliente: 'Salão Beleza Pura Ltda',
      pagoPorTerceiro: false,
      nomePagador: '',
      tipoRecebimento: 'Nota já Vendida',
      situacaoTitulo: 'Quitando Tudo',
      formaPagamento: 'Dinheiro',
      valor: 245.5,
      observacao: 'Quitação da parcela 01/02 em espécie.',
    },
    {
      id: 'seed-' + new Date().getTime() + '-1',
      dataRota: today,
      consultora: 'JÔSE BARBOSA',
      codigoCliente: '1089',
      duplicata: '02/03',
      nomeCliente: 'Maria Aparecida Ferreira',
      pagoPorTerceiro: true,
      nomePagador: 'João Carlos Ferreira (Esposo)',
      tipoRecebimento: 'Nota já Vendida',
      situacaoTitulo: 'Haver',
      formaPagamento: 'PIX',
      valor: 180.0,
      observacao: 'PIX enviado da conta do esposo; abatimento parcial (Haver).',
    },
    {
      id: 'seed-' + new Date().getTime() + '-2',
      dataRota: today,
      consultora: 'JÔSE BARBOSA',
      codigoCliente: '1124',
      duplicata: '01/01',
      nomeCliente: 'Camila Mendes Studio Hair',
      pagoPorTerceiro: false,
      nomePagador: '',
      tipoRecebimento: 'Venda Feita no Dia',
      situacaoTitulo: 'Quitando Tudo',
      formaPagamento: 'Cartão de Crédito',
      valor: 365.9,
      observacao: '',
    },
  ];

  for (var i = 0; i < samples.length; i++) {
    handleAddEntry_({ entry: samples[i], deviceId: deviceId });
  }
  return jsonOutput_({ ok: true });
}

function handleClearDayEntries_(body) {
  var dataRota = String(body.dataRota || '');
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = ensureSheetsReady_();
    var tz = ss.getSpreadsheetTimeZone() || 'America/Sao_Paulo';
    if (isDateLockedInSheets_(ss, tz, dataRota)) {
      return jsonOutput_({ ok: false, error: 'Dia bloqueado: não é permitido limpar os dados.' });
    }
    var shLanc = ss.getSheetByName(SHEET_LANCAMENTOS);
    if (shLanc.getLastRow() > 1) {
      var dates = shLanc.getRange(2, 2, shLanc.getLastRow() - 1, 1).getValues();
      for (var i = dates.length - 1; i >= 0; i--) {
        if (cellToIsoDate_(dates[i][0], tz) === dataRota) {
          shLanc.deleteRow(i + 2);
        }
      }
    }
    return jsonOutput_({ ok: true });
  } finally {
    lock.releaseLock();
  }
}
