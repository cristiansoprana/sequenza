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

## Dettagli dei messaggi

Ogni messaggio può avere, se serve, dei riquadri nel pannello a destra: **Indirizzo**, **Parametri**, **Corpo** ed **Esito**
per le chiamate API, **Campi** per i passaggi tra componenti interni. Non compaiono sulle frecce né nelle immagini esportate.

## Importare un file HAR

**Importa HAR** (barra in alto) crea un diagramma dal traffico di rete registrato dagli strumenti per sviluppatori del browser
(scheda Rete → *Salva tutto come HAR*). Sulle frecce scrive metodo, percorso ed esito; cliccandone una, a destra compaiono
i dettagli, formattati e modificabili: indirizzo e parametri (GET) o corpo (JSON o form),
e per le risposte esito e corpo; con le pagine registrate aggiunge i separatori di fase.

- Si possono scegliere i server da mostrare, il livello di dettaglio e il numero di campi per sezione.
- Per impostazione predefinita restano fuori immagini, stili, script e font.
- Password, token, cookie e campi con nomi simili vengono sostituiti da `***`; gli altri valori restano, quindi controlla il risultato prima di condividerlo.

## Struttura

- `src/model.ts`: dati del diagramma e formato dei file `.seqd`
- `src/layout.ts`, `src/render.ts`: impaginazione e disegno in SVG
- `src/har.ts`, `src/har-import.ts`: da file HAR a diagramma, e finestra delle opzioni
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
