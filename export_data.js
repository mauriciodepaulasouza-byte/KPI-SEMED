const fs = require("fs");
const path = require("path");
const { loadKpis } = require("./server.js");

try {
  console.log("Lendo planilhas XLSX e gerando arquivo de dados estático...");
  const data = loadKpis();
  const outputPath = path.join(__dirname, "public", "data.json");
  
  // Salva o JSON formatado na pasta public
  fs.writeFileSync(outputPath, JSON.stringify(data, null, 2), "utf8");
  
  console.log(`Sucesso! Arquivo estático gerado em: ${outputPath}`);
  console.log(`Total de registros exportados: ${data.records.length}`);
} catch (error) {
  console.error("Falha ao exportar dados:", error);
  process.exit(1);
}
