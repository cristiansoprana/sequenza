# Sequenza

Lavagna per creare sequence diagram ed esportarli in PNG, SVG e PDF. Funziona come app desktop o nel browser, anche offline.

## Comandi

| Comando | Cosa fa |
|---|---|
| `npm install` | Installa le dipendenze |
| `npm start` | Compila e avvia l'app |
| `npm test` | Esegue i test |
| `npm run icon` | Rigenera l'icona da `build/icon.svg` |
| `npm run dist` | Crea l'installer Windows in `release/` |

## Struttura

- `src/model.ts`: dati del diagramma e formato dei file `.seqd`
- `src/layout.ts`, `src/render.ts`: impaginazione e disegno in SVG
- `src/pdf.ts`: suddivisione in pagine A4
- `src/app.ts`: interfaccia
- `electron/`: finestra, file e finestre di dialogo

## Versione web

`npm run build` produce in `dist/` un sito statico. Con GitHub Pages, nelle impostazioni del repository scegli
**Pages → Source → GitHub Actions**: a ogni push su `main` il sito viene testato e pubblicato.

Differenze rispetto all'app desktop:

- I diagrammi restano nel browser (bozza automatica) o nei file che salvi: non vengono inviati a un server.
- In Chrome ed Edge **Salva** può sovrascrivere il file scelto; negli altri browser scarica ogni volta una copia.
- Il PDF si salva dalla finestra di stampa.
- `Ctrl+N` è riservato dal browser: usa il pulsante **Nuovo**.
- Più schede aperte condividono la stessa bozza.
