const fs = require("fs");
const path = require("path");
const http = require("http");
const zlib = require("zlib");

const PORT = process.env.PORT || 5173;
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const mockIndicadores = [
  {
    ano: "2025",
    arquivo: "fallback-desenvolvimento.xlsx",
    aba: "Mock",
    subsecretaria: "SUBSECRETARIA DE PLANEJAMENTO",
    departamento: "Setor de Planejamento",
    divisao: "Planejamento",
    setorGerencia: "Geoprocessamento",
    indicador: "Area regularizada (ha)",
    dimensaoResultado: "EFETIVIDADE",
    periodo: "2025-Q4",
    formulaCalculo: "Valor realizado / meta planejada",
    valorPeriodo: "4",
    unidadeMedida: "ha",
    mes: "DEZEMBRO",
    numeroMes: 12,
    valorMeta: 150,
    valorAlcancado: 128.4,
    percentualAlcancado: 85.6
  },
  {
    ano: "2026",
    arquivo: "fallback-desenvolvimento.xlsx",
    aba: "Mock",
    subsecretaria: "SUBSECRETARIA DE PLANEJAMENTO",
    departamento: "Setor de Planejamento",
    divisao: "Planejamento",
    setorGerencia: "Geoprocessamento",
    indicador: "Area regularizada (ha)",
    dimensaoResultado: "EFETIVIDADE",
    periodo: "2026-Q1",
    formulaCalculo: "Valor realizado / meta planejada",
    valorPeriodo: "1",
    unidadeMedida: "ha",
    mes: "MARCO",
    numeroMes: 3,
    valorMeta: 50,
    valorAlcancado: 41.2,
    percentualAlcancado: 82.4
  },
  {
    ano: "2025",
    arquivo: "fallback-desenvolvimento.xlsx",
    aba: "Mock",
    subsecretaria: "SUBSECRETARIA DE INFRAESTRUTURA",
    departamento: "Transporte Escolar",
    divisao: "Rotas",
    setorGerencia: "Transporte Escolar",
    indicador: "Rotas mapeadas",
    dimensaoResultado: "COBERTURA",
    periodo: "2025-Q4",
    formulaCalculo: "Rotas mapeadas / rotas previstas",
    valorPeriodo: "4",
    unidadeMedida: "rotas",
    mes: "DEZEMBRO",
    numeroMes: 12,
    valorMeta: 48,
    valorAlcancado: 48,
    percentualAlcancado: 100
  },
  {
    ano: "2026",
    arquivo: "fallback-desenvolvimento.xlsx",
    aba: "Mock",
    subsecretaria: "SUBSECRETARIA DE INFRAESTRUTURA",
    departamento: "Infraestrutura",
    divisao: "Obras",
    setorGerencia: "Infraestrutura",
    indicador: "Obras concluidas",
    dimensaoResultado: "ENTREGA",
    periodo: "2026-Q1",
    formulaCalculo: "Obras concluidas / obras previstas",
    valorPeriodo: "1",
    unidadeMedida: "obras",
    mes: "MARCO",
    numeroMes: 3,
    valorMeta: 10,
    valorAlcancado: 6,
    percentualAlcancado: 60
  }
];

const COLUMN_ALIASES = {
  SUBSECRETARIA: "subsecretaria",
  DEPARTAMENTO: "departamento",
  DIVISAO: "divisao",
  "SETOR GERENCIA": "setorGerencia",
  INDICADOR: "indicador",
  "DIMENSAO DE RESULTADO": "dimensaoResultado",
  PERIODO: "periodo",
  "FORMULA DE CALCULO": "formulaCalculo",
  "VALOR DO PERIODO": "valorPeriodo",
  "VALOR PERIODO": "valorPeriodo",
  "UNIDADE DE MEDIDA": "unidadeMedida",
  MES: "mes",
  "NUMERO DO MES": "numeroMes",
  "N DO MES": "numeroMes",
  "NÃ‚Âº DO MES": "numeroMes",
  "NÂº DO MES": "numeroMes",
  "VALOR META": "valorMeta",
  "VALOR META NUMERO ABSOLUTO 2026": "valorMeta",
  "VALOR ALCANCADO": "valorAlcancado",
  "VALOR ALCANCADO 2026": "valorAlcancado",
  "PERCENTUAL ALCANCADO": "percentualAlcancado"
};

const FORWARD_FILL_FIELDS = [
  "subsecretaria",
  "departamento",
  "divisao",
  "setorGerencia",
  "indicador",
  "dimensaoResultado",
  "periodo",
  "formulaCalculo",
  "valorPeriodo",
  "unidadeMedida"
];

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[Ã‚ÂªÃ‚ÂºÃ‚Â°]/g, "")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
}

function decodeXml(value) {
  return String(value ?? "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'");
}

function getAttr(xml, name) {
  const match = xml.match(new RegExp(`${name}="([^"]*)"`, "i"));
  return match ? decodeXml(match[1]) : "";
}

function stripTags(value) {
  return decodeXml(String(value ?? "").replace(/<[^>]*>/g, ""));
}

function columnIndex(cellRef) {
  const letters = String(cellRef || "").match(/[A-Z]+/i)?.[0] || "";
  let index = 0;
  for (const letter of letters.toUpperCase()) {
    index = index * 26 + letter.charCodeAt(0) - 64;
  }
  return index - 1;
}

function findZipEntries(filePath) {
  const buffer = fs.readFileSync(filePath);
  let eocd = -1;
  for (let i = buffer.length - 22; i >= 0; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error(`Arquivo XLSX invÃƒÂ¡lido: ${filePath}`);

  const centralDirOffset = buffer.readUInt32LE(eocd + 16);
  const entries = new Map();
  let offset = centralDirOffset;

  while (offset < buffer.length && buffer.readUInt32LE(offset) === 0x02014b50) {
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const fileNameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer
      .slice(offset + 46, offset + 46 + fileNameLength)
      .toString("utf8")
      .replace(/\\/g, "/");

    const localNameLength = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLength + localExtraLength;
    const compressed = buffer.slice(dataStart, dataStart + compressedSize);
    entries.set(name, () => {
      if (method === 0) return compressed;
      if (method === 8) return zlib.inflateRawSync(compressed);
      throw new Error(`MÃƒÂ©todo ZIP nÃƒÂ£o suportado (${method}) em ${name}`);
    });

    offset += 46 + fileNameLength + extraLength + commentLength;
  }

  return entries;
}

function readEntryText(entries, name) {
  const reader = entries.get(name);
  return reader ? reader().toString("utf8") : "";
}

function parseRelationships(xml) {
  const relationships = new Map();
  const regex = /<Relationship\b([^>]*)\/?>/gi;
  let match;
  while ((match = regex.exec(xml))) {
    const attrs = match[1];
    relationships.set(getAttr(attrs, "Id"), getAttr(attrs, "Target").replace(/\\/g, "/"));
  }
  return relationships;
}

function parseSharedStrings(xml) {
  const strings = [];
  const regex = /<si\b[^>]*>([\s\S]*?)<\/si>/gi;
  let match;
  while ((match = regex.exec(xml))) {
    const textParts = [];
    const textRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/gi;
    let textMatch;
    while ((textMatch = textRegex.exec(match[1]))) textParts.push(decodeXml(textMatch[1]));
    strings.push(textParts.join(""));
  }
  return strings;
}

function parseSheetRows(xml, sharedStrings) {
  const rows = [];
  const rowRegex = /<row\b([^>]*)>([\s\S]*?)<\/row>/gi;
  const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/gi;
  let rowMatch;
  while ((rowMatch = rowRegex.exec(xml))) {
    const cells = [];
    let cellMatch;
    while ((cellMatch = cellRegex.exec(rowMatch[2]))) {
      const attrs = cellMatch[1];
      const body = cellMatch[2];
      const type = getAttr(attrs, "t");
      const ref = getAttr(attrs, "r");
      const index = columnIndex(ref);
      const valueMatch = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/i);
      let value = valueMatch ? decodeXml(valueMatch[1]) : "";

      if (type === "s") value = sharedStrings[Number(value)] ?? "";
      if (type === "inlineStr") value = stripTags(body.match(/<is\b[^>]*>([\s\S]*?)<\/is>/i)?.[1] || "");
      if (type === "str") value = stripTags(value);
      cells[index >= 0 ? index : cells.length] = value;
    }
    rows.push(cells);
  }
  return rows;
}

function discoverSheets(entries) {
  const workbookXml = readEntryText(entries, "xl/workbook.xml");
  const relsXml = readEntryText(entries, "xl/_rels/workbook.xml.rels");
  const relationships = parseRelationships(relsXml);
  const sheets = [];
  const regex = /<sheet\b([^>]*)\/?>/gi;
  let match;
  while ((match = regex.exec(workbookXml))) {
    const attrs = match[1];
    const relId = getAttr(attrs, "r:id");
    let target = relationships.get(relId) || "";
    if (target && !target.startsWith("xl/")) target = `xl/${target.replace(/^\//, "")}`;
    sheets.push({ name: getAttr(attrs, "name"), path: target });
  }
  return sheets;
}

function mapHeader(row) {
  const map = new Map();
  row.forEach((cell, index) => {
    const key = normalizeText(cell);
    const field = COLUMN_ALIASES[key];
    if (field) map.set(field, index);
  });
  return map;
}

function numberValue(value) {
  if (typeof value === "number") return value;
  const text = String(value ?? "").trim();
  if (!text) return null;
  const cleaned = text
    .replace(/%/g, "")
    .replace(/\s/g, "")
    .replace(/\.(?=\d{3}(\D|$))/g, "")
    .replace(",", ".");
  const number = Number(cleaned);
  return Number.isFinite(number) ? number : null;
}

function pick(row, headerMap, field) {
  const index = headerMap.get(field);
  return index === undefined ? "" : String(row[index] ?? "").trim();
}

function parseWorkbook(filePath) {
  const entries = findZipEntries(filePath);
  const sharedStrings = parseSharedStrings(readEntryText(entries, "xl/sharedStrings.xml"));
  const sheets = discoverSheets(entries);
  const year = path.basename(path.dirname(path.dirname(filePath))).match(/\d{4}/)?.[0] || "";
  const records = [];

  for (const sheet of sheets) {
    if (!sheet.path || !entries.has(sheet.path)) continue;

    // Ignorar abas com ano incompatÃ­vel para evitar duplicaÃ§Ã£o de dados histÃ³ricos (ex: aba "KPI 2025" em arquivos de 2026)
    const isYearInSheetName = sheet.name.match(/\d{4}/);
    if (isYearInSheetName && isYearInSheetName[0] !== year) {
      continue;
    }

    // Apenas processar abas que começam com "KPI" (ignora abas como "RETIRADA DO BI", "QUADRO_METAS", etc.)
    if (!sheet.name.toUpperCase().trim().startsWith("KPI")) {
      continue;
    }

    const rows = parseSheetRows(readEntryText(entries, sheet.path), sharedStrings);
    const headerIndex = rows.findIndex((row) => mapHeader(row).size >= 8);
    if (headerIndex < 0) continue;

    const headerMap = mapHeader(rows[headerIndex]);
    const last = {};
    for (const row of rows.slice(headerIndex + 1)) {
      const record = {
        ano: year,
        arquivo: path.basename(filePath),
        aba: sheet.name
      };

      for (const field of new Set([...headerMap.keys()])) {
        record[field] = pick(row, headerMap, field);
      }

      // Reset indicator-specific fields when the indicator changes to prevent leakage
      if (record.indicador && record.indicador !== last.indicador) {
        delete last.indicador;
        delete last.dimensaoResultado;
        delete last.periodo;
        delete last.formulaCalculo;
        delete last.valorPeriodo;
        delete last.unidadeMedida;
      }

      for (const field of FORWARD_FILL_FIELDS) {
        if (record[field]) last[field] = record[field];
        else if (last[field]) record[field] = last[field];
      }

      record.numeroMes = numberValue(record.numeroMes);
      record.valorMeta = numberValue(record.valorMeta);
      record.valorAlcancado = numberValue(record.valorAlcancado);
      record.percentualAlcancado = numberValue(record.percentualAlcancado);
      if (record.percentualAlcancado !== null && record.percentualAlcancado <= 1) {
        record.percentualAlcancado *= 100;
      }

      const hasMonth = record.mes || record.numeroMes;
      if (record.indicador && hasMonth) records.push(record);
    }
  }

  return records;
}

function findWorkbooks() {
  const workbooks = [];
  for (const yearDir of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (!yearDir.isDirectory() || !/^ANO\s+\d{4}$/i.test(yearDir.name)) continue;
    const xlsDir = path.join(ROOT, yearDir.name, "01 XLS");
    if (!fs.existsSync(xlsDir)) continue;
    for (const file of fs.readdirSync(xlsDir, { withFileTypes: true })) {
      if (file.isFile() && /\.xlsx$/i.test(file.name) && !file.name.startsWith("~$")) {
        workbooks.push(path.join(xlsDir, file.name));
      }
    }
  }
  return workbooks;
}

function loadKpis() {
  const errors = [];
  const records = [];
  const workbooks = findWorkbooks();
  for (const workbook of workbooks) {
    try {
      records.push(...parseWorkbook(workbook));
    } catch (error) {
      errors.push({ arquivo: path.basename(workbook), erro: error.message });
    }
  }
  const usingFallback = records.length === 0;
  const finalRecords = usingFallback ? mockIndicadores : records;
  return {
    updatedAt: new Date().toISOString(),
    total: finalRecords.length,
    source: usingFallback ? "fallback" : "google-drive-sync",
    sourceLabel: usingFallback ? "Usando dados de exemplo (fallback)" : "Conectado ao Google Drive",
    connectionStatus: usingFallback ? "fallback" : "connected",
    files: workbooks.map((file) => path.relative(ROOT, file)),
    errors,
    records: finalRecords
  };
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(body);
}

function serveStatic(req, res) {
  const urlPath = decodeURIComponent(new URL(req.url, `http://${req.headers.host}`).pathname);
  const safePath = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const filePath = path.normalize(path.join(PUBLIC_DIR, safePath));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const types = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8"
  };
  res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  if (req.url.startsWith("/api/kpis")) {
    try {
      sendJson(res, 200, loadKpis());
    } catch (error) {
      sendJson(res, 500, { error: error.message });
    }
    return;
  }
  serveStatic(req, res);
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Dashboard KPI SEMED em http://localhost:${PORT}`);
  });
}

module.exports = { loadKpis, parseWorkbook, findWorkbooks, server };



