const fs = require("fs");
const path = require("path");
const { loadKpis } = require("./server.js");

try {
  console.log("Compilando painel em um único arquivo HTML autônomo...");
  const data = loadKpis();

  // Ler arquivos fonte
  let html = fs.readFileSync(path.join(__dirname, "public", "index.html"), "utf8");
  const css = fs.readFileSync(path.join(__dirname, "public", "styles.css"), "utf8");
  let js = fs.readFileSync(path.join(__dirname, "public", "app.js"), "utf8");

  // Injetar dados estáticos no JavaScript
  const staticDataJs = `window.STATIC_KPI_DATA = ${JSON.stringify(data)};\n`;
  js = staticDataJs + js;

  // Substituir o link do stylesheet por tag style interna
  html = html.replace(
    '<link rel="stylesheet" href="/styles.css" />',
    `<style>\n${css}\n</style>`
  );

  // Substituir o script externo por tag script interna
  html = html.replace(
    '<script src="/app.js"></script>',
    `<script>\n${js}\n</script>`
  );

  const outputPath = path.join(__dirname, "dashboard_estatico.html");
  fs.writeFileSync(outputPath, html, "utf8");

  console.log(`Sucesso! Arquivo HTML autônomo gerado em: ${outputPath}`);
  console.log(`Lançamentos embutidos: ${data.records.length}`);
} catch (error) {
  console.error("Falha ao gerar HTML estático:", error);
  process.exit(1);
}
