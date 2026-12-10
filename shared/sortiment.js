/*
 * Sortiment – menu, lykkehjul og events. Rettes her i koden (ikke i admin eller arket).
 * Bruges af både demoen og Apps Script (kopiér ind som "Sortiment.gs" ved siden af Core.gs).
 *
 * Økonomi: 1 kr = 2 Webcoins. pris/beloeb/maal er i Webcoins, kostpris i kr = det der sendes til RAB.
 * Kun varer firmaet har købt (Sodavand, Monster) har kostpris. Varer købt for teamkassen har kostpris 0
 * (betalt på forhånd – sendes ikke til RAB; indkøbsprisen står i kommentaren).
 *
 * Menu:   id (fast – bruges i bestillinger), navn, ikon (emoji), pris, kostpris,
 *         varianter ("A, B" → valgknapper), oenske: true → "Dit ønske"-felt (oenskeTekst = eksempel i feltet),
 *         snart: true → "Andet?"-række med "Send forslag", aktiv: false → skjult.
 * Hjul:   type 'webcoins' | 'vare' | 'intet', beloeb (ved webcoins), kostpris (kr, ved vare),
 *         vaegt = chance i promille (summen behøver ikke være 1000). Største Webcoins-gevinst = guld-kort.
 * Events: id (fast – donationer peger på det, skift det aldrig), navn, ikon, maal, aaben: false → skjult.
 */
var SORTIMENT = {
  hjulPris: 25,
  // Alle brugere starter med dette antal Webcoins (gives én gang, når de er oprettet i Brugere)
  startWebcoins: 5,

  menu: [
    { id: 'sodavand', navn: 'Sodavand', ikon: '🥤', pris: 20, kostpris: 10, oenske: true },
    { id: 'monster', navn: 'Hvid Monster', ikon: '⚡', pris: 30, kostpris: 15 },
    // Teamkassen (kostpris 0 – ikke til RAB). Indkøb (Nemlig 2026-11-11): Celebrations 419,25 kr / ca. 160 stk ≈ 2,62 kr,
    // Lay's mini 16 kr / 6 poser ≈ 2,67 kr, Mini Mix Slikposer 49,95 kr / 17 poser ≈ 2,94 kr
    { id: 'candybar', navn: 'Mini Candybar', ikon: '🍫', pris: 3, kostpris: 0 },
    { id: 'chips', navn: 'Mini Chipspose', ikon: '🥔', pris: 6, kostpris: 0 },
    { id: 'slik', navn: 'Mini Slikpose', ikon: '🍬', pris: 5, kostpris: 0 },
    { id: 'andet', navn: 'Andet?', ikon: '💡', pris: 0, kostpris: 0, snart: true }
  ],

  // Kun Webcoins (2026-11-22, model B): snit ca. 21,3 Webcoins tilbage pr. drej til 25 (85 %),
  // 33 % af drejene giver mindst prisen tilbage, 22 % giver mere. Hovedpræmien (125) ca. hvert 50. drej.
  // RTP 96 % (2026-12-10): i snit 24 af 25 Webcoins tilbage pr. drej – som en almindelig spilleautomat (før 85 %)
  hjul: [
    { id: 'h-125', navn: '125 Webcoins', ikon: '🏆', type: 'webcoins', beloeb: 125, vaegt: 25 },
    { id: 'h-nitte', navn: 'Nitte', ikon: '❌', type: 'intet', vaegt: 95 },
    { id: 'h-5', navn: '5 Webcoins', ikon: '🪙', type: 'webcoins', beloeb: 5, vaegt: 105 },
    { id: 'h-10', navn: '10 Webcoins', ikon: '✨', type: 'webcoins', beloeb: 10, vaegt: 142 },
    { id: 'h-15', navn: '15 Webcoins', ikon: '⭐', type: 'webcoins', beloeb: 15, vaegt: 140 },
    { id: 'h-20', navn: '20 Webcoins', ikon: '💫', type: 'webcoins', beloeb: 20, vaegt: 130 },
    { id: 'h-25', navn: '25 Webcoins', ikon: '🎯', type: 'webcoins', beloeb: 25, vaegt: 125 },
    { id: 'h-30', navn: '30 Webcoins', ikon: '💎', type: 'webcoins', beloeb: 30, vaegt: 100 },
    { id: 'h-50', navn: '50 Webcoins', ikon: '💰', type: 'webcoins', beloeb: 50, vaegt: 90 },
    { id: 'h-75', navn: '75 Webcoins', ikon: '🔥', type: 'webcoins', beloeb: 75, vaegt: 48 }
  ],

  events: [
    { id: 'frokost', navn: 'Teamfrokost', ikon: '🍽️', maal: 3000 },
    { id: 'biograf', navn: 'Tur i biografen', ikon: '🎬', maal: 1600 },
    { id: 'kage', navn: 'Kagefredag', ikon: '🍰', maal: 400 }
  ]
};
