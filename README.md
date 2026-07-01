# 📊 Dashboard KPI SEMED

👉 **[CLIQUE AQUI PARA ACESSAR O DASHBOARD ONLINE](https://mauriciodepaulasouza-byte.github.io/KPI-SEMED/)**

---

Aplicação local para consolidar os arquivos XLSX de KPI das pastas `ANO 2025`, `ANO 2026` e próximos anos que seguirem o mesmo padrão.

## Como executar

```powershell
npm start
```

Depois acesse:

```text
http://localhost:5173
```

## Atualização dos dados

A API relê os arquivos `.xlsx` dentro de cada pasta `ANO XXXX\01 XLS` sempre que o dashboard carrega ou quando o botão de atualizar é acionado. Para novos anos, basta criar uma pasta no mesmo padrão, por exemplo `ANO 2027\01 XLS`, e manter os cabeçalhos da planilha.
