# Grace Browser

Navegador desktop em **Electron** projetado com foco em **conforto sensorial, previsibilidade e acessibilidade cognitiva**, reduzindo estímulos visuais excessivos sem comprometer a compatibilidade com sites modernos.

- **Documentação Interativa (Online):** [Abrir Manual Interativo (TEA)](https://cjbrcosta15.github.io/Manual-Interativo-TEA-Grace-Browser.html)
- **Portfólio do Autor:** [cjbrcosta15.github.io](https://cjbrcosta15.github.io/)

---

## Motivação Técnica

A maioria dos navegadores prioriza densidade visual, animações contínuas e notificações competitivas. O **Grace Browser** nasceu da necessidade prática de construir um ambiente de navegação estável e configurável para pessoas neurodivergentes (especialmente no Transtorno do Espectro Autista - TEA) e profissionais que precisam de foco sustentado durante longas jornadas.

## Recursos Principais

- **Motor Sensorial CSP-safe:** Aplicação de ajustes visuais e comportamentais sem violar políticas rígidas de *Content Security Policy* das páginas:
  - **Trava de Animações:** Reduz movimento contínuo e transições abruptas.
  - **Filtro Papel Quente:** Atenua o brilho frio de telas brancas para leitura prolongada.
  - **Régua de Leitura & Tipografia Calma:** Auxilia o rastreamento ocular e a legibilidade.
  - **Abas Silenciosas:** Controle previsível de mídia e estímulos sonoros.
- **Arquitetura Electron + IPC:** Separação explícita entre processo principal (`main`), camada de ponte segura (`preload` / IPC) e interface modular.
- **Privacidade & Isolamento:** Sessão privada isolada em memória e persistência local enxuta das preferências do usuário.
- **Distribuição Windows:** Empacotamento preparado para instalador **NSIS** e versão **Portable**.

## Arquitetura em Alto Nível

```text
+---------------------------------------------------------------+
|                     Interface (Renderer)                      |
|   Barra de Navegação  |  Nova Aba Modular  |  Painel Sensorial|
+-------------------------------+-------------------------------+
                                | IPC (ContextBridge / Preload)
+-------------------------------v-------------------------------+
|                     Processo Principal (Main)                 |
|  Gerenciamento de Janelas  |  Sessoes Isoladas  |  Persistencia|
+-------------------------------+-------------------------------+
                                | Injecao Controlada (CSP-safe)
+-------------------------------v-------------------------------+
|                     WebContents / Paginas Web                 |
+---------------------------------------------------------------+
```

## Executando Localmente

```bash
# Instalar dependencias
npm install

# Iniciar em modo de desenvolvimento
npm start
```

## Autor

Desenvolvido por **Gabriel Costa** - Analista de Suporte a Sistemas, Dados & Desenvolvimento.
- GitHub: [@CjbrCosta15](https://github.com/CjbrCosta15)
- LinkedIn: [Gabriel Costa](https://www.linkedin.com/in/gabriel-costa-17bb7bb3/)
- Portfólio: [cjbrcosta15.github.io](https://cjbrcosta15.github.io/)