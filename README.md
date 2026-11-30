# Grace Browser

> Navegador desktop em Electron projetado para **conforto sensorial, previsibilidade e acessibilidade (TEA & TDAH)** - com personalização local e Janela Privada em processo isolado 100% em RAM.
>
> *Desktop web browser built with Electron focused on **sensory comfort, predictability, and accessibility (Autism / ADHD)** - featuring local customization and an isolated RAM-only Private Window.*

---

## Português (PT-BR)

### Por que o Grace Browser existe?
Navegadores tradicionais expõem pessoas com **TEA (Transtorno do Espectro Autista)** e **TDAH** a estímulos agressivos: animações contínuas, autoplay sonoro inesperado, telas excessivamente brancas e excesso de elementos competindo por atenção. Como não existe uma pessoa neurodivergente igual à outra, o Grace Browser foi desenhado como um ambiente **modular e adaptável à rotina de cada usuário**.

### Principais Recursos
- **Painel de Conforto Sensorial (TEA/TDAH):** chaves independentes com aplicação imediata em qualquer site (compatível com CSP estrita do YouTube):
  - **Trava de Animações:** congela transições CSS e pausa vídeos de prévia fora do player principal.
  - **Filtro Papel Quente (`Alt+Shift+W`):** reduz brilho agressivo e fadiga ocular.
  - **Régua de Leitura (`Alt+Shift+R`):** faixa-guia ajustável (*Fina*, *Média*, *Larga*) que acompanha o cursor.
  - **Tipografia Calma:** fonte aberta com maior espaçamento entre letras, palavras e linhas.
  - **Abas Silenciosas:** bloqueia sustos de autoplay e devolve o áudio sem recarregar a página ao desativar.
- **Nova Aba Modular & Personalizável:**
  - Botão **Personalizar** para ligar/desligar cada bloco (*Relógio, Foto/Banner, Âncora do Mês, Missões, Contas, Pensamento Rápido e Citações*), além do **Modo Minimalista**.
  - **4 modos de Âncora/Almanaque do Mês:** *Calma & Foco* (padrão), *Cristão & Clássicos*, *Personalizado* (editável por mês) e *Oculto*.
  - **Banner editável por mês:** escolha qualquer imagem local e ajuste o enquadramento vertical com slider ao vivo (salvo em `%APPDATA%\grace-browser\custom-banners\`).
- **Janela Privada em Processo Isolado (`--grace-private-only`):** roda em processo filho dedicado com `--user-data-dir` temporário descartado ao fechar, partíção em RAM e Conforto Sensorial independente da janela principal.
- **Apoio à Função Executiva:** Âncora de Intenção (TDAH), Modo Dividir Tela (Split View), Modo Leitura, Timer de Foco, Cofre de Sessão e Cofre de Credenciais criptografado via DPAPI (`safeStorage`).
- **Manual Interativo TEA/TDAH:** abra [`docs/Manual-Interativo-TEA-Grace-Browser.html`](docs/Manual-Interativo-TEA-Grace-Browser.html) no navegador para fazer o tour visual interativo com controles sensoriais ao vivo.

### Arquitetura Técnica
| Camada | Implementação |
| :--- | :--- |
| **Processo Principal** | `main.js` - `BrowserWindow` + `WebContentsView` por aba (`sandbox: true`, `contextIsolation: true`, `webSecurity: true`) |
| **Processo Privado Isolado** | `private-main.js` - spawn isolado com `--grace-private-only`, leitura *read-only* de favoritos/banners e motor sensorial V3 100% em RAM |
| **Motor Sensorial (CSP-safe)** | Fila assíncrona serializada com `insertCSS` / `removeInsertedCSS` e overlays via DOM puro (`document.createElement`) |
| **Estabilidade & Segurança** | Guarda anti-encolhimento de bounds (`V4`), whitelist `ALLOWED_FILE_PATHS` para `file://`, sanitizador de rastreadores UTM e escudo de downloads |
| **Separação Core vs. Perfil** | Código público 100% limpo; dados e mídias do usuário persistem exclusivamente em `%APPDATA%\grace-browser\` |

### Como Rodar Localmente (Desenvolvimento)
```bash
git clone [https://github.com/cjbrcosta15/grace-browser.git](https://github.com/cjbrcosta15/grace-browser.git)
cd grace-browser
npm install
npm run audit
npm start
```

### Aviso sobre o Windows SmartScreen
Os executáveis disponibilizados em **GitHub Releases** são compilados de forma independente e open-source, sem certificado digital comercial pago (EV Code Signing). Por isso, o Windows pode exibir o alerta *"O Windows protegeu o computador"*.
- Para abrir: clique em **Mais informações** → **Executar assim mesmo**.
- Se preferir máxima transparência, valide o hash **SHA-256** publicado na Release ou compile você mesmo direto do código-fonte (`npm install && npm run build:win`).

---

## English

### Overview
**Grace Browser** is an open-source Electron desktop browser engineered for **sensory comfort, low cognitive load, and neurodivergent accessibility (Autism & ADHD)**. Every user can tailor both web pages and the New Tab dashboard to their own sensory thresholds without touching code.

### Key Highlights
- **Disjoint Sensory Comfort Engine (CSP-safe):** independent toggles for *Animation Freeze*, *Warm Paper Filter* (`Alt+Shift+W`), *Reading Ruler* (`Alt+Shift+R`), *Calm Typography*, and *Silent Tabs* (autoplay mute with instant DOM unmute without page reload).
- **Modular New Tab Dashboard:** toggle individual widgets (*Clock, Monthly Banner, Anchor/Almanac, Missions, Bills, Quick Thought, Quotes*), switch between *Calm & Focus*, *Christian & Classics*, *Custom*, or *Hidden* modes, and upload/frame custom monthly banners stored locally in `%APPDATA%\grace-browser\`.
- **Truly Isolated Private Window:** spawned as a dedicated child process (`--grace-private-only`) with an ephemeral temporary user-data directory wiped on exit, RAM-only session partition, and independent sensory toggles.
- **Security & Robustness:** `WebContentsView` tab isolation (`sandbox` + `contextIsolation`), `file://` path whitelist, download shield, DPAPI-encrypted credential vault (`safeStorage`), and automated pre-push privacy audit (`npm run audit`).

### Quick Start
```bash
git clone [https://github.com/cjbrcosta15/grace-browser.git](https://github.com/cjbrcosta15/grace-browser.git)
cd grace-browser
npm install
npm run audit
npm start
```

> **Windows SmartScreen Notice:** Because this is an independent open-source project without a paid EV code-signing certificate, Windows Defender SmartScreen may show an *"Unknown publisher"* prompt on Release binaries. You can verify the SHA-256 checksum on the Release page or build directly from source with `npm run build:win`.

---

## Autor / Author
**Gabriel Costa** - Portfólio: [cjbrcosta15.github.io](https://cjbrcosta15.github.io)  
Licença / License: [MIT](LICENSE)
