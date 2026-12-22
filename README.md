# Quadro — leitor de HQ e livros

Leitor de HQs e livros feito para tablet, pensado para o Surface em modo tablet. Também funciona no celular (Android e iPhone). É uma PWA: roda no navegador e pode ser instalada como app pelo Edge.

## O que faz

**Formatos:**
- **HQs:** PDF, CBR, CBZ, CB7 e CBT, com páginas em JPG, PNG, WebP, GIF, AVIF ou SVG. O app descobre o formato pelo conteúdo, então funciona até .cbr que na verdade é ZIP.
- **Livros:** EPUB, MOBI, AZW3 e FB2. O texto se reorganiza na tela, em duas colunas em paisagem, com ajuste de tamanho de letra e tema escuro, sépia ou claro.


- **Virada de página realista:** arraste o canto e a folha dobra com sombra. A capa vira como capa dura.
- **Página dupla automática:** em paisagem mostra duas páginas, em retrato uma só.
- **Páginas duplas da HQ:** os splashes de duas páginas são cortados em metades que se reencaixam lado a lado em paisagem.
- **Zoom em balão (IA):** um modelo detecta os balões e textos de cada página, direto no aparelho, sem servidor.
  - Toque num balão para ampliá-lo com destaque. O recorte é renderizado em alta resolução, então o texto sai nítido.
  - Use ‹ › (ou toque nas laterais, swipe ou setas do teclado) para ir de balão em balão. No fim da página, ele vira sozinho e continua.
  - O botão ▶ começa a leitura balão por balão.
  - A detecção roda em segundo plano e fica guardada. A segunda leitura é instantânea.
- **Zoom livre:** duplo toque ou pinça.
- **Controles sempre à mão:** com o menu escondido, um mini-botão discreto no canto superior direito fecha a HQ e volta à biblioteca. Em tela cheia, aparece ao lado dele um botão para sair da tela cheia. Fechar a HQ não tira da tela cheia, e a biblioteca também tem "Sair da tela cheia".
- **Brilho e tom quente:** botão ☀ no menu e na biblioteca, com predefinições Dia, Noite e Escuro. Escurece o app por cima do brilho do aparelho e fica guardado.
- **Livros:** toque nas bordas ou use as setas para virar. Botão **Aa** para letra, tema e colunas. A barra de baixo mostra a porcentagem e o capítulo, e arrastar pula para qualquer ponto.
- **Biblioteca:**
  - capas geradas automaticamente;
  - "Continuar lendo" e progresso salvo por HQ;
  - arrastar e soltar PDFs.
- **Instalado como app, também dá para:**
  - escolher a **pasta** das HQs, que é lida direto, com subpastas;
  - ler **offline**;
  - **"Abrir com → Quadro"** nos PDFs do Windows.

## Gestos

| Onde | Gesto | Ação |
|---|---|---|
| Página | toque na borda direita / esquerda | próxima / anterior |
| Página | arrastar o canto, swipe | virar com animação |
| Página | toque num balão | zoom no balão |
| Página | toque no centro | mostra/esconde o menu |
| Canto superior direito | ✕ / ⤡ (discretos) | fecha a HQ / sai da tela cheia |
| Página | duplo toque, pinça, Ctrl+roda | zoom livre |
| Zoom no balão | toque à direita / esquerda, swipe, ‹ › | próximo / anterior balão |
| Zoom no balão | toque no centro | fecha |

## Instalar no Surface

1. Abra o site publicado no GitHub Pages pelo **Edge**.
2. Escolha **Instalar Quadro**: no menu ⋯ → Apps, ou no ícone de instalar na barra de endereço.
3. No app, toque em **Escolher pasta** e aponte para a pasta das HQs.

## Desenvolvimento

```sh
npm ci
npm run build       # gera dist/
npm run serve       # http://localhost:8765
npm run sample      # gera as amostras de teste: PDF, CBZ, CBR, EPUB e FB2
npm test            # testes de ponta a ponta com Playwright (com o serve rodando)
```

Estrutura:

- `src/app.js`: biblioteca, leitor, zoom e balões.
- `src/sources.js`: fontes de páginas (PDF e arquivos de imagens) com a mesma interface para o leitor.
- `src/ebook.js`: leitura de livros com o foliate-js.
- `src/detector.worker.js`: IA num Web Worker, com onnxruntime-web.
- `src/sw.js`: cache offline.
- `models/ctd-int8.onnx`: modelo de detecção (8 MB). Para regerar, use `tools/exportar-modelo.py`.

O deploy é automático. Cada push no `main` publica no GitHub Pages pelo workflow `.github/workflows/pages.yml`.

## Créditos e licenças

- [pdf.js](https://github.com/mozilla/pdf.js) (Apache-2.0). Usa o build *legacy*, que traz polyfills para Safari e Chrome de celular.
- [StPageFlip](https://github.com/Nodlik/StPageFlip) (MIT)
- [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT)
- [libarchive.js](https://github.com/nika-begiashvili/libarchivejs) (MIT), para abrir CBR, CBZ e CB7 via WebAssembly.
- [foliate-js](https://github.com/johnfactotum/foliate-js) (MIT), para ebooks. Fica copiado em `vendor/foliate` (versão em `vendor/foliate/VERSION`) e traz junto [zip.js](https://github.com/gildas-lormeau/zip.js) (BSD-3) e [fflate](https://github.com/101arrowz/fflate) (MIT).
- **Modelo de balões:** [comic-text-detector](https://github.com/dmMaze/comic-text-detector), pesos de [manga-image-translator](https://github.com/zyddnys/manga-image-translator), licença **GPL-3.0**. Aqui ele foi recortado só na saída de caixas e quantizado para int8. Uso pessoal sem restrição. Distribuir o app junto com o modelo implica seguir a GPL-3.0.
