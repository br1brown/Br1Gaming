# Grafica fatta con Blender

I due giochi (Umarell e Burocrazia), le illustrazioni dei generatori, le scene delle storie e la strada della home sono modellati e resi in Blender
da questi script. Non girano nel build: si lanciano a mano quando si vuole cambiare la grafica, e il
risultato è committato.

| Script | Cosa rende |
| :--- | :--- |
| `umarell_persone.py`, `umarell_cantiere.py` | l'umarell (anche le faccette del fumetto) e l'operaio; il palazzo, la gru, i mattoni |
| `umarell_citta.py` | la città attorno al cantiere, vista da terra: riusa il cantiere e i palazzi di Burocrazia |
| `terra.py` | la vista da terra di Umarell: posizione degli occhi e obiettivo |
| `burocrazia_quartiere.py` | non rende niente: dalle vie di un quartiere vero (OpenStreetMap) ricava la pianta `burocrazia.quartiere.ts` |
| `burocrazia_palazzi.py`, `burocrazia_strada.py`, `burocrazia_persone.py` | gli 8 palazzi di giorno e le loro finestre accese; auto, uffici, casa, alberi, arredi e transenne; l'impiegato |
| `burocrazia_modelli.py` | gli stessi palazzi, auto e arredi come modelli 3D leggeri per la prima persona: `modelli.bin` e `burocrazia.modelli.ts` |
| `copertine_giochi.py` | le copertine dei due giochi |
| `corporate.py`, `generatori.py` | le illustrazioni piatte dei generatori: grande e, con prefisso `mini_`, la miniatura (stesso personaggio, altra scena) |
| `quadri.py`, `storia_*.py` | gli attrezzi di scena e le immagini delle tre storie, una per scena |
| `strada_home.py`, `strada_home_sito.py` | gli edifici della strada in home, uno per gioco, storia e app, e l'anteprima social |
| `comune.py`, `iso.py` | materiali, luci e scatto; la vista isometrica 2:1 |
| `atlante.py` | dai PNG ai fogli WebP in `src/assets/files/`, più il manifest `*.sprites.ts` di ogni gioco |

Servono Blender 4.5, Python con `numpy` e `Pillow` e, per i personaggi, il kit delle storie animate (`personaggi.py`),
che sta fuori dal repo: se non è in `~/.claude/skills/storie-animate/templates/blender`, la cartella si indica con `KIT_BLENDER`.

```bash
cd frontend/blender
blender -b -P burocrazia_strada.py -- /percorso/scatti              # tutto
blender -b -P burocrazia_modelli.py -- /percorso/scatti modelli     # i modelli della prima persona, scritti direttamente nel sito
blender -b -P burocrazia_strada.py -- /percorso/scatti auto.coupe   # solo i fotogrammi che iniziano così
python atlante.py burocrazia /percorso/scatti                       # fogli e manifest: vuole tutti gli scatti del gioco
```

Da sapere:

- **Il dev server va fermato prima di `atlante.py`** e riavviato dopo: tiene in memoria le immagini già servite.
- **Nessun foglio oltre 1920 px di lato**: il server ridurrebbe l'immagine e i ritagli del manifest non tornerebbero.
- **Le misure sono condivise con i giochi**: `BUILDINGS` e `ROOF` in `burocrazia.engine.ts` ripetono i semilati dei palazzi
  e l'altezza dei tetti delle auto; le quote del cantiere sono quelle di `umarell.scene.ts`. Si cambiano insieme.
- **La sera è una sola per i due giochi** (`core/services/daylight.ts`): le immagini sono di giorno, il gioco ci stende sopra
  la luce e accende le finestre (`luci.*`: gli stessi palazzi resi al buio). I colori del tramonto si cambiano lì, senza Blender.
- **Questi script non servono al sito**: build, Docker e deploy usano solo i `.webp` e i manifest già nel repo.
- **La mappa di Burocrazia gira a quarti di giro**: i palazzi hanno pianta quadrata e bastano così, le auto hanno 16 versi.
- **Umarell si guarda da un punto solo**: `OCCHIO`, `DISTANZA` e `FUOCO` in `terra.py` sono `EYE`, `DISTANCE` e `FOCAL` in
  `umarell.scene.ts`. Si cambiano insieme.
- **Mappa e prima persona hanno la stessa grafica**: cambiando un palazzo o un'auto si rilanciano sia gli scatti sia
  `burocrazia_modelli.py`.
- **Ogni scena di una storia ha la sua immagine per nome**: `backend/data/stories/<slug>/<idScena>.jpg`
  (`og.jpg` è la copertina). La serve il backend, che le legge all'avvio: dopo averne aggiunta una si riavvia. Una scena nuova
  senza immagine mostra solo il testo.
- **La pianta di Burocrazia viene da dati OpenStreetMap** (licenza ODbL): la scritta «© OpenStreetMap contributors» nel gioco resta.
- **Auto e uffici si colorano nel gioco**: accanto a ogni fotogramma c'è la sagoma `.tinta` delle parti colorate.
