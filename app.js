const state = {
  records: [],
  filtered: [],
  meta: null,
  filters: { year: "all", subsecretaria: "all", departamento: "all", divisao: "all", sector: "all", indicador: "all", mes: "all", status: "all" },
  search: "",
  kpiRotationInterval: null
};

const months = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const chartIds = ["areaChart", "stackedBarChart", "statusPieChart", "sectorLineChart"];
const charts = {};

const mockFallback = [
  { setorGerencia: "Geoprocessamento", indicador: "Area regularizada (ha)", ano: "2025", periodo: "2025-Q4", valorAlcancado: 128.4, valorMeta: 150, percentualAlcancado: 85.6, numeroMes: 12 },
  { setorGerencia: "Geoprocessamento", indicador: "Area regularizada (ha)", ano: "2026", periodo: "2026-Q1", valorAlcancado: 41.2, valorMeta: 50, percentualAlcancado: 82.4, numeroMes: 3 },
  { setorGerencia: "Transporte Escolar", indicador: "Rotas mapeadas", ano: "2025", periodo: "2025-Q4", valorAlcancado: 48, valorMeta: 48, percentualAlcancado: 100, numeroMes: 12 },
  { setorGerencia: "Infraestrutura", indicador: "Obras concluidas", ano: "2026", periodo: "2026-Q1", valorAlcancado: 6, valorMeta: 10, percentualAlcancado: 60, numeroMes: 3 }
];

function $(id) { return document.getElementById(id); }
function safeText(value, fallback = "Não informado") { return String(value ?? "").trim() || fallback; }
function toNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = String(value ?? "").trim();
  if (!text) return null;
  const normalized = text.replace(/%/g, "").replace(/\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}
function formatNumber(value, digits = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "--";
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: digits }).format(number);
}
function formatPercent(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "--";
  return `${formatNumber(number, 1)}%`;
}
function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
}
function monthIndex(record) {
  const numeric = Number(record.numeroMes);
  if (Number.isInteger(numeric) && numeric >= 1 && numeric <= 12) return numeric;
  const label = normalizeText(record.mes);
  const names = ["JANEIRO", "FEVEREIRO", "MARCO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];
  const index = names.indexOf(label);
  return index >= 0 ? index + 1 : null;
}
function monthLabel(record) {
  const index = monthIndex(record);
  return index ? months[index - 1] : "Sem mês";
}
function periodKind(record) {
  const text = normalizeText(record.periodo);
  if (text.includes("BIMESTRAL")) return "BIMESTRAL";
  if (text.includes("TRIMESTRAL")) return "TRIMESTRAL";
  if (text.includes("SEMESTRAL")) return "SEMESTRAL";
  if (text.includes("ANUAL")) return "ANUAL";
  if (text.includes("MENSAL")) return "MENSAL";
  if (/\bQ[1-4]\b/.test(text)) return "TRIMESTRAL";
  return "MENSAL";
}
function validMonthsForPeriod(record) {
  const rules = {
    MENSAL: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    BIMESTRAL: [2, 4, 6, 8, 10, 12],
    TRIMESTRAL: [3, 6, 9, 12],
    SEMESTRAL: [6, 12],
    ANUAL: [12]
  };
  return rules[periodKind(record)] || rules.MENSAL;
}
function respectsPeriodSchedule(record) {
  const index = monthIndex(record);
  if (index === null) return false;

  const rYear = Number(record.ano);
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;

  // For future years or future months in current year:
  if (rYear > currentYear || (rYear === currentYear && index > currentMonth)) {
    // Only include if a realized value is already filled
    return toNumber(record.valorAlcancado) !== null;
  }

  // For past/present months:
  const theoretical = index !== null && validMonthsForPeriod(record).includes(index);
  if (theoretical) return true;

  // Off-schedule month: only include if a realized value is filled
  return toNumber(record.valorAlcancado) !== null;
}
function periodDisplay(record) {
  const kind = periodKind(record);
  const labels = {
    MENSAL: "Mensal",
    BIMESTRAL: "Bimestral",
    TRIMESTRAL: "Trimestral",
    SEMESTRAL: "Semestral",
    ANUAL: "Anual"
  };
  return labels[kind] || safeText(record.periodo);
}
function isReverseIndicator(record) {
  const name = String(record.indicador ?? "").toLowerCase();
  const formula = String(record.formulaCalculo ?? "").toLowerCase();
  return name.includes("despesa") || 
         name.includes("custo") || 
         name.includes("gasto") || 
         name.includes("redução") || 
         formula.includes("despesa") || 
         formula.includes("custo");
}
function percent(record) {
  const direct = toNumber(record.percentualAlcancado);
  if (direct !== null) return direct <= 1 ? direct * 100 : direct;
  const meta = toNumber(record.valorMeta);
  const value = toNumber(record.valorAlcancado);
  if (meta === null || value === null) return null;
  if (meta === 0) {
    return value === 0 ? 100 : 0;
  }
  
  if (isReverseIndicator(record)) {
    if (value <= meta) {
      return 100;
    } else {
      const calc = (meta / value) * 100;
      return Number.isFinite(calc) ? calc : null;
    }
  }

  const calc = (value / meta) * 100;
  return Number.isFinite(calc) ? calc : null;
}
function statusOf(record) {
  const p = percent(record);
  const meta = toNumber(record.valorMeta);
  if (meta === null) return "Sem meta";
  if (p === null) return "Sem dados";
  if (p >= 100) return "Concluído";
  if (p >= 80) return "Em andamento";
  if (p >= 50) return "Atenção";
  return "Crítico";
}
function statusClass(status) {
  return { "Concluído": "done", "Em andamento": "progress", "Atenção": "attention", "Crítico": "critical" }[status] || "empty";
}
function groupBy(records, getter) {
  return records.reduce((map, record) => {
    const key = safeText(getter(record));
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(record);
    return map;
  }, new Map());
}
function average(values) {
  const valid = values.map(Number).filter(Number.isFinite);
  if (!valid.length) return null;
  return valid.reduce((sum, value) => sum + value, 0) / valid.length;
}
function unique(records, getter) {
  return [...new Set(records.map(getter).map((v) => safeText(v)).filter((v) => v !== "Não informado"))]
    .sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
}
function sectorAbbreviation(value) {
  const original = safeText(value, "Setor");
  const normalized = normalizeText(original);
  if (/^[A-Z0-9]{2,8}$/.test(normalized)) return normalized;

  const explicit = original.match(/(?:\/|\-|\(|\bSIGLA\b)\s*([A-Za-zÀ-ÿ0-9]{2,8})\s*\)?\.?$/i);
  if (explicit) return normalizeText(explicit[1]).slice(0, 8);

  const clean = original
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s*[/\-]\s*[A-Za-zÀ-ÿ0-9]{2,8}\s*\.?$/i, " ");
  const stopWords = new Set(["A", "O", "AS", "OS", "DE", "DA", "DO", "DAS", "DOS", "E", "EM", "NA", "NO", "NAS", "NOS", "PARA", "POR"]);
  const significantWords = normalizeText(clean)
    .split(" ")
    .filter((word) => word && !stopWords.has(word));
  let abbreviation = significantWords.map((word) => word[0]).join("");
  if (significantWords.length === 1 && abbreviation.length === 1) {
    abbreviation = significantWords[0].slice(0, 3);
  }

  return (abbreviation || normalized.slice(0, 6)).slice(0, 8);
}
function sectorPercentItems(records, limit = 20) {
  return [...groupBy(records, (record) => record.setorGerencia)]
    .map(([fullName, rows]) => {
      const avg = average(rows.map(percent));
      return {
        fullName,
        abbreviation: sectorAbbreviation(fullName),
        avg,
        count: rows.filter((row) => percent(row) !== null).length
      };
    })
    .filter((item) => item.avg !== null)
    .sort((a, b) => b.avg - a.avg)
    .slice(0, limit);
}
function short(value, max = 28) {
  const text = String(value ?? "");
  return text.length > max ? `${text.slice(0, max - 1)}...` : text;
}
function initCharts() {
  for (const id of chartIds) {
    const node = $(id);
    if (node && !charts[id]) charts[id] = echarts.init(node);
  }
}
function resizeCharts() { Object.values(charts).forEach((chart) => chart.resize()); }
function renderIcons() {
  if (window.lucide) window.lucide.createIcons();
}
function setSidebarCollapsed(collapsed) {
  const shell = document.querySelector(".app-shell");
  const toggle = $("sidebarToggle");
  if (!shell || !toggle) return;
  shell.classList.toggle("sidebar-collapsed", collapsed);
  toggle.setAttribute("aria-expanded", String(!collapsed));
  toggle.title = collapsed ? "Abrir painel lateral" : "Recolher painel lateral";
  toggle.setAttribute("aria-label", toggle.title);
  toggle.innerHTML = `<i data-lucide="${collapsed ? "panel-right-open" : "panel-right-close"}"></i>`;
  renderIcons();
  window.requestAnimationFrame(resizeCharts);
}
function initSidebarToggle() {
  const toggle = $("sidebarToggle");
  if (!toggle) {
    renderIcons();
    return;
  }
  const collapsed = window.localStorage.getItem("sidebarCollapsed") === "true";
  setSidebarCollapsed(collapsed);
  toggle.addEventListener("click", () => {
    const next = !document.querySelector(".app-shell").classList.contains("sidebar-collapsed");
    window.localStorage.setItem("sidebarCollapsed", String(next));
    setSidebarCollapsed(next);
  });
}

// Registros que respeitam a grade de periodicidade (base da cascata e do dashboard).
function scheduledRecords() {
  return state.records.filter(respectsPeriodSchedule);
}

// Aplica filtros upstream (a esquerda na cascata Ano > Setor > Departamento > Divisao > Indicador) aos registros agendados.
// upstreamKeys indica quais filtros considerar; ano entra sempre na cascata.
function recordsForCascade(upstreamKeys) {
  const year = state.filters.year;
  const keyGetter = {
    subsecretaria: (r) => safeText(r.subsecretaria),
    departamento: (r) => safeText(r.departamento),
    divisao: (r) => safeText(r.divisao),
    sector: (r) => safeText(r.setorGerencia),
    indicador: (r) => safeText(r.indicador)
  };
  return scheduledRecords().filter((record) => {
    if (year !== "all" && String(record.ano) !== year) return false;
    for (const key of upstreamKeys) {
      if (state.filters[key] === "all") continue;
      if (keyGetter[key](record) !== state.filters[key]) return false;
    }
    return true;
  });
}

function filteredRecords() {
  const query = state.search.toLowerCase();
  const mesSelecionado = state.filters.mes !== "all" ? Number(state.filters.mes) : null;
  return state.records.filter((record) => {
    if (!respectsPeriodSchedule(record)) return false;
    if (state.filters.year !== "all" && String(record.ano) !== state.filters.year) return false;
    if (state.filters.subsecretaria !== "all" && safeText(record.subsecretaria) !== state.filters.subsecretaria) return false;
    if (state.filters.departamento !== "all" && safeText(record.departamento) !== state.filters.departamento) return false;
    if (state.filters.divisao !== "all" && safeText(record.divisao) !== state.filters.divisao) return false;
    if (state.filters.sector !== "all" && safeText(record.setorGerencia) !== state.filters.sector) return false;
    if (state.filters.indicador !== "all" && safeText(record.indicador) !== state.filters.indicador) return false;
    if (mesSelecionado !== null && monthIndex(record) !== mesSelecionado) return false;
    if (state.filters.status !== "all" && statusOf(record) !== state.filters.status) return false;
    if (!query) return true;
    const haystack = [record.indicador, record.setorGerencia, record.departamento, record.subsecretaria, record.divisao, record.periodo, record.formulaCalculo]
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });
}

function bestSector(records) {
  const ranked = [...groupBy(records, (r) => r.setorGerencia)]
    .map(([label, rows]) => ({ label, rows, avg: average(rows.map(percent)) }))
    .filter((item) => item.avg !== null)
    .sort((a, b) => b.avg - a.avg);
  return ranked[0] || null;
}
function worstRecord(records) {
  return records
    .map((record) => ({ record, pct: percent(record), status: statusOf(record) }))
    .filter((item) => item.pct !== null && item.pct < 100)
    .sort((a, b) => a.pct - b.pct)[0] || null;
}

function fillSelect(select, options, currentValue, allLabel) {
  const valid = options.includes(currentValue);
  const value = valid ? currentValue : "all";
  select.innerHTML = `<option value="all">${allLabel}</option>` + options.map((option) => `<option value="${escapeHtml(option)}">${escapeHtml(short(option, 60))}</option>`).join("");
  select.value = value;
  return value;
}

function renderControls() {
  // Subsecretaria: opcoes a partir de ano (topo da cascata organizacional).
  const subsecretarias = unique(recordsForCascade([]), (record) => record.subsecretaria);
  state.filters.subsecretaria = fillSelect($("subsecretariaFilter"), subsecretarias, state.filters.subsecretaria, "Todas");

  // Departamento: ano + subsecretaria.
  const departamentos = unique(recordsForCascade(["subsecretaria"]), (record) => record.departamento);
  state.filters.departamento = fillSelect($("departamentoFilter"), departamentos, state.filters.departamento, "Todos");

  // Divisao: ano + subsecretaria + departamento.
  const divisoes = unique(recordsForCascade(["subsecretaria", "departamento"]), (record) => record.divisao);
  state.filters.divisao = fillSelect($("divisaoFilter"), divisoes, state.filters.divisao, "Todas");

  // Setor: ano + subsecretaria + departamento + divisao.
  const sectores = unique(recordsForCascade(["subsecretaria", "departamento", "divisao"]), (record) => record.setorGerencia);
  state.filters.sector = fillSelect($("sectorFilter"), sectores, state.filters.sector, "Todos os setores");

  // Indicador: ano + subsecretaria + departamento + divisao + setor.
  const indicadores = unique(recordsForCascade(["subsecretaria", "departamento", "divisao", "sector"]), (record) => record.indicador);
  state.filters.indicador = fillSelect($("indicadorFilter"), indicadores, state.filters.indicador, "Todos");

  // Mes: derivado de monthIndex, ordenado de 1 a 12; cascata ate setor + indicador.
  const mesesBase = recordsForCascade(["subsecretaria", "departamento", "divisao", "sector", "indicador"]);
  const mesesNum = [...new Set(mesesBase.map(monthIndex).filter((m) => m !== null))].sort((a, b) => a - b);
  const meses = mesesNum.map(String);
  const mesValido = meses.includes(state.filters.mes);
  state.filters.mes = mesValido ? state.filters.mes : "all";
  $("mesFilter").innerHTML = `<option value="all">Todos</option>` + mesesNum.map((m) => `<option value="${m}">${months[m - 1]}</option>`).join("");
  $("mesFilter").value = state.filters.mes;

  // Status: lista estatica (nao cascadeia).
  const statuses = ["Concluído", "Em andamento", "Atenção", "Crítico", "Sem meta", "Sem dados"];
  const statusFilter = $("statusFilter");
  statusFilter.innerHTML = '<option value="all">Todos os status</option>' + statuses.map((status) => `<option value="${status}">${status}</option>`).join("");
  statusFilter.value = statuses.includes(state.filters.status) ? state.filters.status : "all";
  state.filters.status = statusFilter.value;
}

function renderMeta() {
  const meta = state.meta || {};
  const isFallback = meta.connectionStatus === "fallback";
  const status = $("connectionStatus");
  status.textContent = meta.sourceLabel || (isFallback ? "Usando dados de exemplo (fallback)" : "Conectado ao Google Drive");
  status.className = `connection ${isFallback ? "fallback" : "connected"}`;
  $("connectionDetail").textContent = isFallback
    ? "A leitura real falhou ou não encontrou registros; a interface segue funcional com mock."
    : "Leitura sob demanda das planilhas sincronizadas na pasta Google Drive.";
  $("lastUpdate").textContent = meta.updatedAt ? new Date(meta.updatedAt).toLocaleString("pt-BR") : "--";
  const files = meta.files || [];
  const validRows = state.records.filter(respectsPeriodSchedule).length;
  $("sourceFiles").textContent = files.length ? `${files.length} arquivo(s) .xlsx lidos; ${formatNumber(validRows)} lançamento(s) em meses válidos pela periodicidade` : "Sem arquivos reais listados.";
}

function renderFiltersSummary() {
  const tags = [];
  if (state.filters.year !== "all") tags.push(`Ano ${state.filters.year}`);
  if (state.filters.subsecretaria !== "all") tags.push(`Subsec: ${short(state.filters.subsecretaria, 22)}`);
  if (state.filters.departamento !== "all") tags.push(`Depto: ${short(state.filters.departamento, 24)}`);
  if (state.filters.divisao !== "all") tags.push(`Div: ${short(state.filters.divisao, 24)}`);
  if (state.filters.sector !== "all") tags.push(short(state.filters.sector, 28));
  if (state.filters.indicador !== "all") tags.push(`KPI: ${short(state.filters.indicador, 22)}`);
  if (state.filters.mes !== "all") tags.push(`Mes: ${months[Number(state.filters.mes) - 1]}`);
  if (state.filters.status !== "all") tags.push(state.filters.status);
  if (state.search) tags.push(`Busca: ${short(state.search, 24)}`);
  $("activeFilters").innerHTML = tags.length ? tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join("") : "Todos os dados";
}

function getTopSectors(records) {
  const ranked = [...groupBy(records, (r) => r.setorGerencia)]
    .map(([label, rows]) => ({ label, rows, avg: average(rows.map(percent)) }))
    .filter((item) => item.avg !== null)
    .sort((a, b) => b.avg - a.avg);

  const top = ranked.filter((item) => item.avg >= 100);
  return top.length > 0 ? top : ranked.slice(0, 1);
}

function renderKpis(records) {
  const grouped = groupBy(records, (r) => safeText(r.indicador));
  
  let achievedCount = 0;
  let criticalCount = 0;
  let totalUniqueIndicators = 0;

  for (const [name, rows] of grouped.entries()) {
    if (name === "Não informado") continue;
    totalUniqueIndicators++;
    
    const pcts = rows.map(percent).filter((p) => p !== null);
    if (pcts.length === 0) continue;
    const avg = average(pcts);

    if (avg >= 100) {
      achievedCount++;
    } else if (avg < 80) {
      criticalCount++;
    }
  }

  // Clear existing rotation timer if active
  if (state.kpiRotationInterval) {
    clearInterval(state.kpiRotationInterval);
    state.kpiRotationInterval = null;
  }

  const topSectors = getTopSectors(records);
  const cardElement = $("kpiBestSector").closest(".kpi-card");
  const titleText = cardElement ? cardElement.querySelector("span") : null;

  function showSector(index) {
    const s = topSectors[index];
    const cardValue = $("kpiBestSector");
    const cardSub = $("kpiBestSectorSub");

    if (cardValue && cardSub) {
      // Trigger smooth fade animation
      cardValue.classList.remove("animate-fade");
      cardSub.classList.remove("animate-fade");
      void cardValue.offsetWidth; // force layout reflow
      
      cardValue.textContent = s ? short(s.label, 22) : "--";
      cardSub.textContent = s ? `${formatPercent(s.avg)} de desempenho médio` + (topSectors.length > 1 ? ` (${index + 1}/${topSectors.length})` : "") : "Sem dados";
      
      cardValue.classList.add("animate-fade");
      cardSub.classList.add("animate-fade");
    }

    if (titleText) {
      titleText.textContent = s && s.avg >= 100 ? "Setores Destaques" : "Melhor Setor";
    }
  }

  if (topSectors.length === 0) {
    const cardValue = $("kpiBestSector");
    const cardSub = $("kpiBestSectorSub");
    if (cardValue) cardValue.textContent = "--";
    if (cardSub) cardSub.textContent = "Sem dados";
    if (titleText) titleText.textContent = "Setores Destaques";
  } else if (topSectors.length === 1) {
    showSector(0);
  } else {
    let currentIndex = 0;
    showSector(0);
    state.kpiRotationInterval = setInterval(() => {
      currentIndex = (currentIndex + 1) % topSectors.length;
      showSector(currentIndex);
    }, 3000);
  }

  $("kpiIndicators").textContent = formatNumber(totalUniqueIndicators);
  $("kpiAchieved").textContent = formatNumber(achievedCount);
  $("kpiCritical").textContent = formatNumber(criticalCount);
}

function renderInsight(records) {
  const pcts = records.map(percent).filter((p) => p !== null);
  const avgPerformance = average(pcts);

  if (avgPerformance === null) {
    $("insightTitle").textContent = "Sem dados no recorte atual";
    $("insightText").textContent = "Não há dados de metas e valores alcançados suficientes para gerar a análise.";
    return;
  }

  const deviation = Math.max(0, 100 - avgPerformance);
  
  $("insightTitle").textContent = `Desempenho médio de ${formatPercent(avgPerformance)}`;
  $("insightText").textContent = `O desvio médio de alcance das metas para toda a secretaria é de ${formatPercent(deviation)} no recorte selecionado.`;
}

function renderHighlight(records) {
  const best = bestSector(records);
  $("highlightSector").textContent = best ? best.label : "--";
  $("highlightText").textContent = best ? `${best.rows.length} registro(s) no recorte, com média de ${formatPercent(best.avg)}.` : "Sem registros suficientes para ranking.";
  $("highlightMeter").style.width = best ? `${Math.min(100, Math.max(0, best.avg))}%` : "0";
}

function renderVariation(records) {
  const byIndicator = [...groupBy(records, (r) => `${safeText(r.setorGerencia)} | ${safeText(r.indicador)}`)]
    .map(([label, rows]) => {
      const y2025 = average(rows.filter((r) => String(r.ano) === "2025").map(percent));
      const y2026 = average(rows.filter((r) => String(r.ano) === "2026").map(percent));
      return { label, y2025, y2026, diff: y2025 !== null && y2026 !== null ? y2026 - y2025 : null };
    })
    .filter((item) => item.diff !== null)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
    .slice(0, 6);
  $("variationList").innerHTML = byIndicator.length
    ? byIndicator.map((item) => `<div class="variation-item"><strong>${escapeHtml(short(item.label, 46))}</strong><span>2025: ${formatPercent(item.y2025)} | 2026: ${formatPercent(item.y2026)} | variação ${formatPercent(item.diff)}</span></div>`).join("")
    : '<div class="variation-item"><strong>Sem comparativo</strong><span>O recorte atual não possui dados nos dois anos.</span></div>';
}

function showMissingRecordsDropdown(records) {
  const dropdown = $("missingRecordsDropdown");
  const listContainer = $("missingRecordsList");
  if (!dropdown || !listContainer) return;

  const missing = records.filter((record) => toNumber(record.valorAlcancado) === null);

  if (missing.length === 0) {
    listContainer.innerHTML = '<div class="missing-empty">Todos os registros deste recorte estão preenchidos!</div>';
  } else {
    const sorted = [...missing].sort((a, b) => safeText(a.setorGerencia).localeCompare(safeText(b.setorGerencia), "pt-BR"));
    listContainer.innerHTML = sorted
      .map((r) => {
        const sector = safeText(r.setorGerencia);
        const kpi = safeText(r.indicador);
        const formula = safeText(r.formulaCalculo, "Não informada");
        const year = r.ano ? ` - ${r.ano}` : "";
        const month = monthLabel(r) !== "Sem mês" ? ` (${monthLabel(r)})` : "";
        return `
          <div class="missing-item">
            <div class="missing-item-sector">${escapeHtml(sector)}</div>
            <div class="missing-item-kpi">${escapeHtml(kpi)}${escapeHtml(year)}${escapeHtml(month)}</div>
            <div class="missing-item-formula">Fórmula: ${escapeHtml(formula)}</div>
          </div>
        `;
      })
      .join("");
  }

  const closeBtn = $("closeMissingDropdown");
  if (closeBtn) {
    closeBtn.onclick = (e) => {
      e.stopPropagation();
      dropdown.style.display = "none";
    };
  }

  if (dropdown.style.display === "none") {
    dropdown.style.display = "flex";
  } else {
    dropdown.style.display = "none";
  }
}

function renderCharts(records) {
  initCharts();
  const dropdown = $("missingRecordsDropdown");
  if (dropdown) dropdown.style.display = "none";
  const baseForCompare = state.records.filter((record) => respectsPeriodSchedule(record) && (state.filters.sector === "all" || safeText(record.setorGerencia) === state.filters.sector));
  const sectorPercent = sectorPercentItems(records, 20);
  charts.areaChart.setOption({
    color: ["#2563eb"],
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (params) => {
        const item = sectorPercent[params[0]?.dataIndex];
        if (!item) return "Sem dados";
        return `<strong>${escapeHtml(item.fullName)}</strong><br/>Abreviação: ${escapeHtml(item.abbreviation)}<br/>Média alcançada: ${formatPercent(item.avg)}<br/>Registros considerados: ${formatNumber(item.count)}`;
      }
    },
    legend: { show: false },
    grid: { left: 78, right: 60, top: 18, bottom: 36 },
    xAxis: { type: "value", min: 0, axisLabel: { formatter: "{value}%" } },
    yAxis: { type: "category", inverse: true, data: sectorPercent.map((item) => item.abbreviation) },
    series: [
      {
        name: "Media percentual",
        type: "bar",
        barMaxWidth: 22,
        label: { show: true, position: "right", formatter: ({ value }) => formatPercent(value) },
        data: sectorPercent.map((item) => Number(item.avg.toFixed(1)))
      }
    ]
  }, true);

  charts.areaChart.off("click");
  charts.areaChart.on("click", (params) => {
    const item = sectorPercent[params.dataIndex];
    if (!item) return;
    const name = safeText(item.fullName);
    state.filters.sector = state.filters.sector === name ? "all" : name;
    render();
  });

  const allSectors = sectorPercentItems(records, 999);
  const sectorLabels = allSectors.map((item) => short(item.fullName, 28)).reverse();
  const sectorValues = allSectors.map((item) => Number(item.avg.toFixed(1))).reverse();
  const visibleCount = Math.min(10, allSectors.length);
  const startPercent = allSectors.length > visibleCount ? 100 - (visibleCount / allSectors.length) * 100 : 0;
  charts.stackedBarChart.setOption({
    color: ["#2563eb"],
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (params) => {
        const idx = params[0]?.dataIndex;
        const item = allSectors[allSectors.length - 1 - idx];
        if (!item) return "Sem dados";
        return `<strong>${escapeHtml(item.fullName)}</strong><br/>Média alcançada: ${formatPercent(item.avg)}<br/>Registros: ${formatNumber(item.count)}`;
      }
    },
    legend: { show: false },
    grid: { left: 140, right: 90, top: 18, bottom: 24 },
    xAxis: { type: "value", min: 0, axisLabel: { formatter: "{value}%" } },
    yAxis: { type: "category", data: sectorLabels, axisLabel: { width: 130, overflow: "truncate", ellipsis: "...", align: "right" } },
    dataZoom: [
      {
        type: "slider",
        yAxisIndex: 0,
        right: 8,
        start: startPercent,
        end: 100,
        width: 18,
        brushSelect: false,
        showDetail: false,
        showDataShadow: false,
        handleSize: "60%"
      }
    ],
    series: [
      {
        name: "Média percentual",
        type: "bar",
        barMaxWidth: 22,
        label: { show: true, position: "right", formatter: ({ value }) => formatPercent(value) },
        data: sectorValues
      }
    ]
  }, true);

  charts.stackedBarChart.off("click");
  charts.stackedBarChart.on("click", (params) => {
    const item = allSectors[allSectors.length - 1 - params.dataIndex];
    if (!item) return;
    const name = safeText(item.fullName);
    state.filters.sector = state.filters.sector === name ? "all" : name;
    render();
  });

  const colorMap = {
    "Concluído": "#16a34a",
    "Sem dados": "#94a3b8"
  };
  const statusOrder = ["Concluído", "Sem dados"];
  const statusData = statusOrder.map((name) => {
    const value = records.filter((record) => {
      const val = toNumber(record.valorAlcancado);
      return name === "Concluído" ? (val !== null) : (val === null);
    }).length;
    return { name, value };
  }).filter((item) => item.value > 0);

  charts.statusPieChart.setOption({
    color: statusData.map((item) => colorMap[item.name] || "#94a3b8"),
    tooltip: { trigger: "item" },
    legend: { bottom: 0, type: "scroll" },
    series: [{ type: "pie", radius: ["42%", "72%"], center: ["50%", "45%"], label: { formatter: "{b}: {c}" }, data: statusData }]
  }, true);

  charts.statusPieChart.off("click");
  charts.statusPieChart.on("click", () => {
    showMissingRecordsDropdown(records);
  });

  const topLineSectors = [...groupBy(records, (r) => r.setorGerencia)]
    .map(([label, rows]) => ({ label, total: rows.length, rows }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);
  charts.sectorLineChart.setOption({
    color: ["#06b6d4", "#2563eb", "#16a34a", "#f59e0b", "#dc2626"],
    tooltip: { trigger: "axis" },
    legend: { top: 0, type: "scroll" },
    grid: { left: 44, right: 18, top: 62, bottom: 32 },
    xAxis: { type: "category", data: months },
    yAxis: { type: "value", min: 0, max: 120, axisLabel: { formatter: "{value}%" } },
    series: topLineSectors.map((item) => ({
      name: short(item.label, 18),
      type: "line",
      smooth: true,
      symbol: "circle",
      data: months.map((_, index) => average(item.rows.filter((r) => monthIndex(r) === index + 1).map(percent)))
    }))
  }, true);
}

function renderTable(records) {
  const shown = records.slice(0, 700);
  const rows = shown.map((record) => {
    const status = statusOf(record);
    return `<tr>
      <td>${escapeHtml(safeText(record.setorGerencia))}</td>
      <td>${escapeHtml(safeText(record.indicador))}</td>
      <td>${escapeHtml(record.ano)}</td>
      <td>${escapeHtml(periodDisplay(record))}</td>
      <td>${escapeHtml(monthLabel(record))}</td>
      <td class="num">${formatNumber(toNumber(record.valorAlcancado), 2)}</td>
      <td class="num">${formatNumber(toNumber(record.valorMeta), 2)}</td>
      <td><span class="status-pill ${statusClass(status)}">${escapeHtml(status)}</span></td>
    </tr>`;
  }).join("");
  $("recordsBody").innerHTML = rows || '<tr><td colspan="8">Nenhum indicador encontrado para os filtros atuais.</td></tr>';
  const countChip = $("tableCount");
  if (countChip) {
    const total = state.filtered.length;
    countChip.textContent = `${formatNumber(shown.length)} de ${formatNumber(total)} registro${total === 1 ? "" : "s"}`;
  }
}

function render() {
  // 1. Recriar os selects em cascata (pode resetar filtros downstream invalidados).
  renderControls();
  // 2. So depois aplicar os filtros ao estado final.
  state.filtered = filteredRecords();

  console.log("--- RENDERIZANDO PAINEL ---");
  console.log("Filtro de Ano Selecionado:", state.filters.year);
  console.log("Total de registros carregados:", state.records.length);
  console.log("Total de registros no filtro atual:", state.filtered.length);
  console.log("Total de registros Sem Preenchimento (Sem dados):", state.filtered.filter(r => toNumber(r.valorAlcancado) === null).length);

  renderMeta();
  renderFiltersSummary();
  renderKpis(state.filtered);
  renderInsight(state.filtered);
  renderVariation(state.filtered);
  renderHighlight(state.filtered);
  renderCharts(state.filtered);
  renderTable(state.filtered);
}

async function loadData() {
  $("connectionStatus").textContent = "Lendo planilhas...";
  try {
    let data;
    if (window.STATIC_KPI_DATA) {
      data = window.STATIC_KPI_DATA;
    } else {
      let response = await fetch("/api/kpis", { cache: "no-store" }).catch(() => null);
      if (!response || !response.ok) {
        response = await fetch("data.json");
      }
      if (!response.ok) throw new Error("Falha ao carregar os dados.");
      data = await response.json();
    }
    state.records = Array.isArray(data.records) && data.records.length ? data.records : mockFallback;
    state.meta = { ...data, connectionStatus: data.connectionStatus || "connected" };
  } catch (error) {
    state.records = mockFallback;
    state.meta = {
      updatedAt: new Date().toISOString(),
      connectionStatus: "fallback",
      sourceLabel: "Usando dados de exemplo (fallback)",
      files: [],
      error: error.message
    };
  }
  // Sincroniza o estado inicial do ano com o valor real do select no HTML (resolve cache do navegador)
  const yFilter = $("yearFilter");
  if (yFilter) {
    state.filters.year = yFilter.value;
  }
  render();
}

$("yearFilter").addEventListener("change", (event) => { state.filters.year = event.target.value; render(); });
$("subsecretariaFilter").addEventListener("change", (event) => { state.filters.subsecretaria = event.target.value; render(); });
$("departamentoFilter").addEventListener("change", (event) => { state.filters.departamento = event.target.value; render(); });
$("divisaoFilter").addEventListener("change", (event) => { state.filters.divisao = event.target.value; render(); });
$("sectorFilter").addEventListener("change", (event) => { state.filters.sector = event.target.value; render(); });
$("indicadorFilter").addEventListener("change", (event) => { state.filters.indicador = event.target.value; render(); });
$("mesFilter").addEventListener("change", (event) => { state.filters.mes = event.target.value; render(); });
$("statusFilter").addEventListener("change", (event) => { state.filters.status = event.target.value; render(); });
$("searchInput").addEventListener("input", (event) => { state.search = event.target.value.trim(); render(); });
$("refreshButton").addEventListener("click", () => loadData());
$("clearFilters").addEventListener("click", () => {
  state.filters = { year: "all", subsecretaria: "all", departamento: "all", divisao: "all", sector: "all", indicador: "all", mes: "all", status: "all" };
  state.search = "";
  $("yearFilter").value = "all";
  $("searchInput").value = "";
  render();
});

document.querySelectorAll(".rail-item").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".rail-item").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    const target = document.getElementById(button.dataset.section);
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
  });
});

const headerHelpBtn = $("headerHelpBtn");
if (headerHelpBtn) {
  headerHelpBtn.addEventListener("click", () => {
    document.querySelectorAll(".rail-item").forEach((item) => {
      if (item.dataset.section === "docs") {
        item.classList.add("active");
      } else {
        item.classList.remove("active");
      }
    });
    const target = $("docs");
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

initSidebarToggle();
window.addEventListener("resize", resizeCharts);
loadData();








