# Idnari & JMF Cosméticos — Controle de Rotas (100% Gratuito)

Sistema leve (PWA instalável no celular + folha A4 de impressão) conectado diretamente ao **Google Planilhas** via **Google Apps Script** e hospedado gratuitamente no **GitHub Pages**.

## 1. Configurar a Planilha Google e Dashboards
1. Crie uma planilha em [https://sheets.new](https://sheets.new).
2. Abra **Extensões → Apps Script**.
3. Copie todo o conteúdo de `google-apps-script/Code.gs`, cole no editor e salve (`Ctrl + S`).
4. Selecione a função `setupPlanilha` no topo e clique em **Executar** (autorize o acesso à sua planilha).
   - Serão criadas automaticamente as abas: `Dashboard` (com KPIs e 2 gráficos), `Lancamentos`, `Clientes_Rota`, `Relatorio_A4` e `Dias_Fechados`.
5. Clique em **Implantar → Nova implantação → Tipo: App da Web**:
   - **Executar como:** Eu
   - **Quem pode acessar:** Qualquer pessoa
6. Copie a URL gerada (`/exec`).

## 2. Publicar no GitHub Pages
1. Suba este projeto para um repositório no GitHub (branch `main`).
2. No GitHub, abra **Settings → Pages** e em **Source** escolha **GitHub Actions**.
3. (Opcional) Em **Settings → Secrets and variables → Actions → Variables**, crie `VITE_APPS_SCRIPT_URL` com a URL `/exec` do Apps Script — ou cole a URL direto na tela inicial do aplicativo.
4. Após a publicação, abra o link do GitHub Pages no notebook, entre em **Gestão**, defina seu PIN e clique em **Link da Jôse** para copiar o link pronto para o celular dela.
