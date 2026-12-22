# Šachový trenér (webová verze pro telefon)

Rozbor poslední dohrané partie z Chess.com přímo v prohlížeči. Stockfish běží
ve tvém zařízení, nic se nikam neposílá. Partie se stahují z veřejného archivu
Chess.com až po dohrání, aplikace nijak nezasahuje do rozehrané hry.

## Jak to dát na internet (zdarma, GitHub Pages)

1. Vytvoř si účet na https://github.com.
2. Klikni na **New repository**, pojmenuj ho třeba `sachovy-trener`, nastav **Public** a vytvoř ho.
3. V repozitáři zvol **Add file → Upload files**, přetáhni tam VŠECHNY soubory z rozbalené složky
   (ne zip) a potvrď **Commit changes**.
4. Jdi do **Settings → Pages**, v části *Branch* vyber `main` a složku `/ (root)`, ulož.
5. Za minutu nebo dvě bude stránka na adrese
   `https://TVOJE_JMENO.github.io/sachovy-trener/`.
6. Na telefonu ji otevři v prohlížeči a přidej na plochu:
   - **iPhone (Safari):** tlačítko Sdílet → *Přidat na plochu*.
   - **Android (Chrome):** menu ⋮ → *Přidat na plochu* / *Nainstalovat aplikaci*.

Stránka musí běžet přes internet (https). Otevření souboru `index.html` přímo
z disku nefunguje, protože prohlížeče takhle nepustí šachový engine.

## Soubory

- `index.html`, `app.js`, `core.js` – vzhled a logika (čitelný zdrojový kód, bez minifikace)
- `stockfish-19-lite-single.js/.wasm` – Stockfish 19 pro prohlížeč (stockfish.js, Nathan Rugg), GPL-3
- `chess.js` – šachová knihovna chess.js (Jeff Hlywa), licence BSD-2 (`LICENSE-chess.js.txt`)
- `pieces.js` – figurky, sada cburnett
- `LICENSE` – GNU GPL v3

## Licence a zdrojové kódy

Program je šířen pod GNU GPL v3 (text v souboru `LICENSE`).

- Stockfish: https://github.com/official-stockfish/Stockfish
- stockfish.js (WASM verze): https://github.com/nmrugg/stockfish.js
- chess.js: https://github.com/jhlywa/chess.js
- Sada figurek cburnett: https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces

## Co může jít špatně

- Rozbor je na telefonu pomalejší než na počítači. Pomůže volba *Rychlý*.
- Když Chess.com chvíli neodpovídá, zkus to za chvíli znovu.
