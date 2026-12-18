# Webshoppen

Intern "shop" for webafdelingen hos Best One A/S. Medarbejdere optjener **Webcoins** automatisk ud fra faktureringsark, anmeldelser m.m., og bruger dem på ting fra menuen (sodavand, Monster …), eller gaver til kolleger. Fælles mål pr. måned udløser en belønning for hele holdet (fx teamfrokost). Admin (Rasmus, `rmu`) får besked ved hver bestilling og kan rette i alt.

Læs altid `NOTES.md` for status, næste skridt og beslutninger, før du går i gang.

## Arkitektur

```
GitHub Pages (statisk frontend, custom domæne via CNAME, DNS hos Curanet)
   │  fetch POST (Content-Type: text/plain → ingen CORS-preflight)
   ▼
Google Apps Script web app (apps-script/Code.gs + shared/core.js som "Core.gs" + shared/sortiment.js som "Sortiment.gs")
   │  bundet til Google Sheet "Webshoppen DB" (= databasen)
   ├─ læser faktureringsark / anmeldelser (fanen Kilder) via timer-trigger
   ├─ læser teambudget-arket (Config-nøgler TEAMBUDGET_*)
   ├─ sender notifikation (Google Chat webhook og/eller mail)
   └─ læser admins kalender: "Ikke til stede" → shoppen lukker
```

- **Login:** Google Identity Services i browseren giver et ID-token. Backend verificerer det mod `oauth2.googleapis.com/tokeninfo` (aud = CLIENT_ID, domæne = best-one.dk) og slår mailen op i fanen `Brugere`. Ukendt mail → "Du er desværre ikke registreret".
- **Grupper:** Hjemmeside, Redaktør, Fotograf, Support, Ny (midlertidig til nye kolleger uden fast gruppe – kun anmeldelser). Alle ser samme dashboard; tallene afhænger af bruger og gruppe (optjeningsregler pr. gruppe i fanen `Regler`).
- **Saldoen må aldrig gå i minus.** Alle handlinger der trækker Webcoins (`bestil`, `koeb_drej`, `admin_justering`, `admin_saldo`) tjekker saldoen i backend under lås. Nye handlinger skal gøre det samme.
- **Webcoins er en posteringslog** (fanen `Posteringer`). Saldo = sum af posteringer. Typer: `optjent`, `koeb`, `gave`, `gave_modtaget` (0 Webcoins, kun historik), `projekt` (donation til et event – Events er fjernet fra UI'et 2026-11-10, typen findes stadig), `refusion`, `justering`, `hjul` (betaling for lykkehjul), `gevinst`, `donation` (−n: Webcoins doneret til en kollega) og `donation_modtaget` (+n, samme ref).
- **Lykkehjulet er to trin:** `koeb_drej` (betaling, gemmes i fanen `Spil`) og `spin` (resultat). Drej-knappen er låst, indtil der er købt et drej. Hvert resultat registreres i `Spil`, og admin får **altid** besked med "via lykkehjulet". **Visningen er en tombola-rulle i CS-kasse-stil** (ikke et hjul): hvid rulle (passer til siden), præmiekort med ikon + tekst (Webcoins-gevinster bruger `coin()`, Nitte emoji; ingen bjælke i bunden; hovedpræmien er et guld-kort). **Siden 2026-11-22 er alle gevinster Webcoins** (Nitte, 5–75, 125 = hovedpræmie; 25 Webcoins pr. drej) – koden kan stadig håndtere varegevinster (`type: 'vare'`), men de bruges ikke, hvid markørstreg. Rullen fyldes med kort trukket efter chancen, vinderen (fra backend) lægges på plads 62, ca. 8,5 sek. med langsom afslutning, og rullen glider lidt forbi og retter sig ind (`reelKoer()`). "Køb et drej" og "Drej hjulet" er lige store; åben Drej-knap har 🎰. **Højst ét købt drej pr. dag** (2026-12-18, `DREJ_PR_DAG` i core.js – efter CTO vandt +425 på 68 drej på tre dage); fredagsdrejet kommer oven i. Brugt: knappen er låst med "Næste drej i morgen" (`hjul.dagensBrugt`). **Gratis fredagsdrej** (2026-12-10): hver fredag kl. 08:00–16:00 kan alle trykke "Unlock Free Friday Spin!" (`gratis_drej`, ingen betaling) og få ét drej, der skal bruges inden kl. 16 – ellers forsvinder det (Spil-id `fredag:<dato>:<INI>`, status `udloebet`). Aktiv knap: blå med nedtælling "Udløber om t:mm:ss"; ellers låst med nedtælling "Klar om 5 dage 21:59:58" til næste fredag kl. 08:00 (`fredag.naeste`; ved 0 skifter knappen lokalt). Backend afgør tiden; admin får besked med "Fredagsdrej".
- **Tilfældighed og afstemninger afgøres altid i backend** (`spin` og `stem` i core.js) – aldrig i browseren. Chancerne pr. præmie vises åbent (i-ikon) – vægtene står i `shared/sortiment.js`. Stemmetal sendes kun til admin.
- **Optjening er idempotent og pr. dato:** én postering pr. enhed – pr. anmeldelse, sag og session, eller pr. 10. tekst – på den dato i kildearket, hvor den blev nået (`ref` = `optjent:<kilde>:<YYYY-MM>:<initialer>:<nr>`; klub-bonus `optjent:<kilde>-klub:<YYYY-MM>:<initialer>`). Synken sender rækkerne pr. dato (`opts.dage`). Gamle månedsposteringer (`optjent:<kilde>:<YYYY-MM>:<initialer>`, før 2026-11-17) lægges om af sig selv i ulåste måneder og står tilbage med 0 (vises ikke). Posteringerne opdateres ved hver synk – men **kun opad**: tjente Webcoins tages aldrig fra nogen, regler gælder kun fremad, og afsluttede måneder er låst fra den 4. i næste måned.
- **Økonomi: 1 kr = 2 Webcoins.** Priser, gevinster, præmier og optjeningsregler er sat efter det (kostpris i kr er uændret). **Kostpris = det der sendes til RAB** – kun varer firmaet har købt (Sodavand, Monster). Varer købt for teamkassen har `kostpris: 0`.
- Personer identificeres **altid med initialer** (JST, DSI …) i kildeark. **Initialer kan aldrig ændres**, når en bruger er oprettet (alt hænger på dem).

## Filer

| Sti | Indhold |
|---|---|
| `index.html` | Skal for hele appen |
| `assets/config.js` | `API_URL` (Apps Script web app-URL) og `GOOGLE_CLIENT_ID` – **sat og live siden 2026-11-10**. Tom `API_URL` = demo-tilstand (tøm den kun lokalt til test, og commit den aldrig tom) |
| `assets/app.js` | Al UI-logik (vanilla JS, hash-routing `#/`, `#/profil`, `#/tv`, `#/admin/bestillinger`, `…/brugere`, `…/konkurrencer`, `…/regler`, `…/posteringer`) |
| `assets/app.css` | Design (lyst shop-look med blå + guld, mørkt tema som valg) |
| `assets/mock.js` | Demo-backend i browseren (localStorage), bruger `shared/core.js` |
| `shared/sortiment.js` | Lykkehjul (præmier/vægte/pris), startmenuen og events (ikke vist længere). **Menuen rettes af admin** under Bestillinger → Lager (fanen `Menu`); listen her bruges kun, til admin første gang retter i menuen, og til "Andet?"-rækken |
| `shared/core.js` | **Al forretningslogik**, delt mellem demo og Apps Script. Ingen Google-API'er her |
| `apps-script/Code.gs` | Sheet-adapter, auth, doPost, synk, notifikationer, kalenderfravær, opsætning af arket |
| `tools/udskaer.py` | Skærer produktbilleder ud til Bestil-listen (Pillow) – se NOTES.md |
| `tools/deploy.sh` | Udruller backend til Apps Script med clasp (se Kør lokalt) |
| `tests/core.test.js` | Logiktest af core.js – køres med macOS' indbyggede `jsc` (se NOTES.md → Test) |
| `CNAME` | Custom domæne til GitHub Pages: `webshoppen.leksione.dk` |

## Konventioner

- Ingen build-step, ingen npm. Ren HTML/CSS/JS, så det kan køre direkte fra GitHub Pages.
- Forretningslogik ændres i `shared/core.js` og kopieres derefter ind i Apps Script-projektet som `Core.gs`. Lykkehjulet ændres i `shared/sortiment.js` → `Sortiment.gs`; menuen (varer, priser, varianter) retter admin selv i admin. Event-id'er må ikke ændres.
- **Skriv altid "Webcoins" helt ud** ("1 Webcoin" i ental) – aldrig WC eller andre forkortelser. Brug `wc(n)` i app.js. Mønt-ikonet (`coin()`) står **kun én gang og til sidst** efter beløbet, f.eks. "245 af 1.500 Webcoins 🪙" – aldrig foran eller midt i. **Undtagelser:** den store saldo i saldo-kortet øverst på Overblik og præmien i Månedens Webber har mønten **foran** (🪙 67 Webcoins / 🪙 50 Webcoins).
- **Primært laptop (MacBook) og desktop.** Mobil skal bare fungere (ingen vandret scroll) – brug ikke tid på at finpudse mobil.
- **Intet må brække over 2 linjer** i lister, regel-boksen, knapper og labels på laptop/desktop – brug `white-space: nowrap` og bredere felter frem for linjeskift.
- UI-tekster på dansk, korte. Ingen lange forklaringer i UI'et — funktionalitet og god UI.
- Branding: Montserrat, Best One-blå `#225581`. **Farver: kun blå eller hvid/grå/mørk** – ingen gul/guld baggrunde, bjælker eller flader. Guld (`--gold`) bruges **kun** i selve Webcoin-mønten (`coin()`) **og** som baggrund på lykkehjulets hovedpræmie (største Webcoins-gevinst, `hoved` i state). Lyst tema som standard, mørkt som valg. Skal bevidst **ikke** ligne det mørke salgsdashboard 1:1. Favicon = Webcoin-mønten (`favicon.svg`).
- Medarbejdere får topmenu (Overblik, Min profil, TV) – intet sidepanel. **TV** (`pageTv`, også i admins sidepanel) viser fælles mål i stort format til skærmen på kontoret: "⛶ Fuld skærm" sætter hele siden i fuld skærm (`html.tv-fuld` skjuler menuer, alt skaleres i `vw`), tallene hentes igen hvert 5. minut, og skærmen holdes tændt (Wake Lock). Kun admin har sidepanel – det kan foldes sammen til kun ikoner («-knappen øverst, huskes i `localStorage` `ws-side-foldet`).
- **Luk shoppen:** Config `VEDLIGEHOLD` = ja → medarbejdere ser kun "Shoppen opdateres / Vi åbner snart igen", og `handle()` afviser alle skrivende handlinger for ikke-admins. Nye skrivende handlinger skal i `SKRIVER`, så de også blokeres.
- **Admin-overblik** (`pageAdminOverblik`, route `#/` for admin): nye bestillinger **øverst** med Udleveret/Annullér, så tre nøgletal (Brugt i måneden = alle Webcoins brugt, ikke kun RAB-varer, Teambudget tilbage, Webcoins i omløb ≈ kr). Øverst i sidehovedet står fast "Brugt siden start: X Webcoins ≈ kr Y" (alle Webcoins brugt) ved siden af "↻ Hentet …" (knap: henter optjening og tal nu), Fælles mål (belønning + status pr. mål) ved siden af Månedens Webber (præmie/stilling), under dem tre stats-kasser (Største forbruger og Største donor: måned + all time; Højeste beholdning: lige nu + all time – `adminTop`), seneste aktivitet og opgørelse pr. måned. Admin ser **ikke** medarbejdernes forside og har ingen Min profil; den gamle Opgørelse-side er lagt ind i overblikket.
- **Logo = det officielle "best One"-ordmærke som SVG** (`boLogo()`, `LOGO_PATHS` i app.js). Må **kun** vises i blå (`--brand`) eller hvid (mørkt tema). Ikke en tekst-efterligning. "Webshoppen" ved siden af er fed og en anelse mindre end logoet.
- **b-mærket** (`bMark()`, samme glyf som b'et i logoet) bruges som halvskjult dekoration i højre side af saldo-kortet og profilkortet – hvidt, lav opacitet.
- Min profil: topkort (gruppe, navn, saldo uden ordet "Saldo"), tre visuelle nøgletal (Optjent, Brugt, Donationer) og faner Bestillinger / Aktivitet (Bestillinger åbner først). Aktivitet = optjening og forbrug samlet pr. måned med +/− sum i månedens overskrift; optjening vises med dato uden klokkeslæt (`postDato()`). Ingen initialer i toppen.
- "Donationer" = gaver givet til kolleger.
- **Events er fjernet** (2026-11-10 – kollegerne ville næppe donere). I stedet har **Fælles mål** en belønning pr. måned: "Hvis vi når X ud af Y mål i <måned>: <belønning>" (med ikon valgt i admin) (fanen `MaalPraemie`, sat under Admin → Konkurrencer). Handlingen `indskyd` og `projekter` i state er fjernet; posteringstypen `projekt` tælles stadig i statistikken, og `SORTIMENT.events` står urørt. Genindfør det ikke uden aftale.
- **Admin (rmu) deltager ikke**: står kun i `ADMIN_EMAILS`, ikke i `Brugere`. Ingen bestilling, hjul, donation, stemme eller profil – kun moderering. Admin-sider: Overblik, Bestillinger, Brugere, Konkurrencer (Fælles mål: belønning + selve målene for denne/næste måned, Månedens Webber), Regler, Posteringer, Feedback. Menuen rettes under Bestillinger → Lager; lykkehjulet i `shared/sortiment.js`. Plus **Vis som medarbejder** (kun visning, alle handlinger blokeres i `api()`).
- **Demobrugere bruger opdigtede mails** (`demo.<ini>@best-one.dk`, `ade@…` osv.) – aldrig kollegernes rigtige adresser.
- **Demo-saldo er altid 67 Webcoins** for alle testbrugere (justering til sidst i seed i `mock.js`). Ændres demo-data, skal saldoen stadig ende på 67 – og bump `KEY` i mock.js, så demoen nulstilles.
- **Ingen rigtige navne/mails i repoet** (det er offentligt). Rigtig brugerliste ligger i `brugere.local.csv` (gitignored). Demo bruger "Demo …"-navne.
- Forsidens prioritet: 1) saldo + teambudget (stort tal = rest i alt, derunder kun "Brugt i sæsonen", sæson som tag fra `TEAMBUDGET_SAESON`) + regler (i-ikon), 2) menu/bestil (kompakt liste), 3) Feelin' Lucky?, 4) midterstillet overskrift "Månedlige konkurrencer og mål" med "<Måned år>" i en blå pill over 5) Månedens Webber og 6) Fælles mål med belønning øverst og "Tidligere resultater" under (én sammenfoldet linje pr. måned, de seneste 12) (nederst – "Fælles mål | Se status" i regel-boksen scroller hertil). Optjent, forbrug, bevægelser og bestillinger ligger **kun** på Min profil.
- Bestil-listen har faste kolonner (billede | indhold | beløb | knapper) – hold dem aligned.
- **Tilbud** (Admin → Bestillinger → Lager): Config `TILBUD` = `id:pris, …`. Normalprisen vises overstreget foran tilbudsprisen. Backend bruger altid `prisFor()` – aldrig `vare.pris` direkte ved køb.
### Faste tekster og farver (aftalt med Rasmus)
- Knappen i Bestil hedder **"Donér"** (2026-11-17). I vinduet: "Til mig | Donér", og under Donér: **En kollega | Team <navn> | Afdelingen | Vælg selv** (Vælg selv = klik flere til/fra: "Dig selv", kolleger og ekstra modtagere; `hvem: 'valgt'`, `liste`). Købsvinduet er 540px bredt, så varenavn og valg står på én linje. Team = alle aktive i ens team (kolonnen `team` i `Brugere`: Gators/Sharks/Owls/Seals – nye hold fra 2026-12-01, `TEAMS` i core.js) inkl. en selv; Afdelingen = alle aktive med gruppe inkl. en selv. Pris = antal × varens pris. Én `gave`-postering til giveren (ref = fælles id) og én bestilling pr. person (`<id>.<nr>`), så admin kan udlevere/annullere hver for sig. Ekstra modtagere, der ikke er brugere (fx en fra bogholderiet), står i Config `EKSTRA_MODTAGERE` (navne adskilt af `;`, nøgler `EKS1`, `EKS2` …) og vises sidst i kollega-listen – **aldrig i repoet**. Bekræftelse "Din donation er sendt 🎁".
- **Donér Webcoins** (2026-12-01): knap "Donér Webcoins" på saldo-kortet → vindue med **kun** kollega (én person, aktive brugere med gruppe – aldrig ekstra modtagere som bogholderiet, aldrig en selv), antal Webcoins (1 til hele saldoen) og besked (valgfri). Derefter et **bekræft-trin** ("Du donerer X Webcoins til <navn>" + saldo efter → Bekræft), så ingen donerer ved en fejl. Overføres direkte – admin godkender ikke, men får besked (Chat). Handlingen `doner_coins`. Tæller som donation (Donationer, Største donor), men **ikke** som forbrug i admins "Brugt" (Webcoins flytter bare). Modtageren ser den i gave-popuppen.
- Ventetid: **"Personlig levering, forvent lidt ventetid."**
- **Besked** (valgfri, maks. 300 tegn) kan altid vedhæftes i købsvinduet – både Bestil og Donér (alle varianter). Gemmes i kolonnen `besked` i `Bestillinger` på hver bestilling, står i Chat/mail til admin, under varen i Admin → Bestillinger og Nye bestillinger (💬), og vises for modtageren i gave-popuppen. Nye bestillingstyper skal også tage `besked` med.
- Knappen afgør vinduet: **Bestil** = til dig selv (ingen Donér-valg), **Donér** = kun donér-valgene (intet "Til mig"). Bestil har **Antal** (− n +, 1–10): én `koeb`-postering med det samlede beløb ("3 × Sodavand", ref = id) og én bestilling pr. stk. (`<id>.<nr>`), så admin kan udlevere/annullere hver for sig.
- Bestil-listen bruger **emojis**, ikke produktfotos, og har kun en undertekst, hvis admin har skrevet en **besked** på varen (valgfri). I bestillingsvinduet styres det pr. vare: `varianter` → valgknapper (udsolgte varianter er låst), `oenske = ja` → "Dit ønske"-felt (eksempel i feltet via `oenskeTekst`), ellers direkte bestilling.
- **Tilbud i Bestil-listen** (2026-11-22, forslag A): lille blåt "På tilbud!"-mærke (tag-ikon) ved varenavnet; den nye pris står på den normale plads i blå, og normalprisen står overstreget til venstre for den (absolut placeret, så priskolonnen ikke flytter sig).
- **Menuen styres af admin** (2026-11-22): Admin → Bestillinger → Lager har Ret / Tilbud / Udsolgt / Fjern pr. vare, + Tilføj vare og "Tidligere varer" (skjulte – hentes frem igen med samme id og navn). Gemmes i fanen `Menu` (`admin_vare`). Samme navn kan kun findes én gang; et navn, der ligner en tidligere vare, giver "Mente du …?". Varianter kan være udsolgt hver for sig (alle udsolgt = hele varen udsolgt). Varer slettes aldrig – gamle bestillinger beholder navnet fra bestillingstidspunktet.
- "Andet?"-rækken i menuen ("Har du en idé?") har én hvid knap **"Send forslag"**. Forslag og feedback sendes via backend (`forslag`): gemmes i fanen `Forslag` og vises under **Admin → Feedback** (+ mail/Chat til admin), ikke mailto. Fælles mål har nederst "Har du en idé til hvad vi skal lave næste gang?" + "Send forslag" (type `praemie`).
- Saldo-kortet: **"Hvordan optjener jeg?"** + i-ikon; klik åbner en boks med gruppens regler, hover viser en boble.
- Teambudget: rest i alt som stort tal; "Brugt i sæsonen" står i **mild rød** (`.tb-sub .brugt`).
- **Navnet er "Månedens Webber"** (omdøbt fra Månedens Webkollega 2026-11-22) i al tekst; fanen i arket hedder stadig `Webkollega`, og koden bruger stadig `mdk`.
- **Stem-banner** (2026-11-22): de sidste 10 dage af måneden står øverst på forsiden et blåt banner "Husk at stemme på Månedens Webber" med antal dage tilbage – kun for medarbejdere, der ikke har stemt endnu (ikke admin). Klik ruller ned til sektionen (`#mdk`).
- Månedens Webber: begrundelse frivillig (alt godtages, også tomt); præmien er "Coming soon" ved ny måned, indtil admin vælger en (`MDK_PRAEMIE_MAANED`); tekst: "Stem på en i web der har hjulpet dig, gjort noget ekstra eller bare løftet stemningen. Giv din bedste begrundelse og stem én gang hver måned."
- Røde tal = brugt/minus, grønne = optjent/plus. **Fælles mål:** fyldet i progressbaren går fra lyseblå (0 %) til Best One-blå (99 %) (`maalFarve()` → CSS-variablen `--p`, `color-mix`), **dyb grøn** (#1f8a55) når målet er nået, og ✓ (grøn) / ✕ (rød) / – (ingen status) til højre. Ellers kun blå, hvid, grå og mørk.

- Escape altid brugerdata med `esc()` i app.js før det sættes ind i HTML. Tekst til arket neutraliseres i `SheetDB` (= + - @ foran → ren tekst), så fritekst aldrig bliver en formel.
- Danske Google Sheets bruger `;` i formler.
- Hemmeligheder (webhook-URL'er m.m.) ligger i fanen `Config` i arket — aldrig i repoet.

## Kør lokalt

```bash
cd ~/code/webshoppen && python3 -m http.server 8765
```
Åbn http://localhost:8765 — den kører mod den rigtige backend (localhost:8765 er godkendt i Google-login). Til demo-tilstand med testbrugere: åbn http://localhost:8765/?demo (`?demo` virker kun på localhost) eller tøm `API_URL` i `assets/config.js` midlertidigt og sæt den tilbage før commit. Port 8080 er optaget af qBittorrent på den private Mac.

Test af kernen (ingen Node nødvendig):
```bash
cd ~/code/webshoppen && /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc shared/core.js tests/core.test.js
```
Efter ændringer: kør testen, klik siderne igennem i demo, bump `?v=` i `index.html`, opdatér NOTES.md, commit og push.
Ændres `shared/core.js`, `shared/sortiment.js` eller `apps-script/Code.gs`: udrul backend med **`tools/deploy.sh "kort beskrivelse"`** (clasp – tester, skubber Kode/Core/Sortiment og udgiver en ny version på den eksisterende web app, så URL'en er uændret). Udrul altid backend **før** frontend pushes (ny frontend mod gammel backend kan give forkerte køb). Kræver `.deploy/.clasp.json` (gitignored) og clasp logget ind som rmu@ (`npx -y @google/clasp login --user rmu`). Nødløsning: Rasmus kopierer filen ind (`LC_ALL=en_US.UTF-8 pbcopy < fil` – uden UTF-8 bliver æøå og emojis forvanskede) og udgiver en ny version.
