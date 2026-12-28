// Carica gli eventi da GET /api/eventi (backend .NET del gestionale soci —
// unico sistema ora, sostituisce il vecchio CMS separato su Table Storage)
// e li mostra al posto del messaggio "coming soon", che resta comunque
// nell'HTML come stato di partenza — utile se JS è disabilitato, se l'API
// è momentaneamente giù, o finché non c'è ancora nessun evento aperto.
//
// Ogni contenitore [data-events-mount] può specificare:
//   data-status="aperto|chiuso|annunciato"  quali eventi mostrare (default: aperto).
//                                   Si può indicare più di uno stato separandoli con
//                                   una virgola (es. "aperto,annunciato"): compaiono
//                                   tutti nella stessa griglia, nell'ordine degli stati
//                                   elencati — usato per mostrare aperti e annunciati
//                                   insieme (aperti prima), invece che in sezioni separate.
//   data-max="3"                    quanti mostrarne al massimo
//   data-coming-soon="id"           elemento di fallback da nascondere se non vuoto
//   data-hide-section="id"          sezione intera da nascondere se non ci sono eventi
//                                   (utile per un archivio che non deve comparire affatto
//                                   quando è vuoto, invece di mostrare un titolo senza nulla sotto)
//   data-empty-categoria="id"       elemento da mostrare (invece di data-coming-soon) quando
//                                   si arriva filtrati su una categoria (eventi.html#yoga, dalle
//                                   card "Le nostre trame" in home/footer) e quella categoria
//                                   specifica non ha eventi — deve contenere un elemento con
//                                   [data-categoria-nome], dove viene scritto il nome della categoria
// Da non autenticati (visitatori del sito) l'API restituisce solo eventi
// aperto/chiuso/annunciato — mai bozza/annullato, indipendentemente da cosa si chiede.
// "annunciato": pubblicato in anteprima (può non avere ancora una data),
// niente bottone Prenota — vedi renderEventCard.

(function () {
  var CATEGORY_LABELS = {
    yoga: "Yoga",
    fotografia: "Fotografia",
    pasticceria: "Pasticceria",
    canto: "Canto",
    ballo: "Ballo",
    teatro: "Teatro",
    disegno: "Disegno",
    "trekking-urbano": "Itinerari urbani",
    viaggi: "Viaggi",
  };

  var CATEGORY_ICONS = {
    yoga: "🧘",
    fotografia: "📷",
    pasticceria: "🍰",
    canto: "🎤",
    ballo: "💃",
    teatro: "🎭",
    disegno: "✏️",
    "trekking-urbano": "🥾",
    viaggi: "🧳",
  };

  // Quota tessera socio (GET /api/impostazioni, pubblico): usata nel
  // conteggio "prima partecipazione" sotto il prezzo — vedi
  // notaIscrizioneEvento(). null finché non è ancora arrivata o se manca.
  var quotaIscrizioneSoci = null;

  // "Non sei ancora socio...": sempre mostrato. Il conteggio con il totale
  // (prezzo + tessera) solo se entrambi i valori sono disponibili —
  // altrimenti la frase resta da sola, senza importi inventati. Usata sia
  // per un evento (prezzo singolo) sia per un pacchetto (il minimo tra le
  // date, con "da" davanti al totale — stessa convenzione del prezzo
  // principale "da X€" mostrato sopra per un pacchetto).
  // Prezzo in offerta con scadenza (backend: offertaAttiva, prezzoSingoloInVigore,
  // prezzoSingolo = pieno, offertaFino). Restituisce cosa mostrare in vetrina.
  function prezzoVetrina(event) {
    var offerta = event.offertaAttiva && event.prezzoSingoloInVigore != null && event.prezzoSingolo != null &&
      Number(event.prezzoSingoloInVigore) < Number(event.prezzoSingolo);
    if (offerta) {
      return { prezzo: event.prezzoSingoloInVigore, pieno: event.prezzoSingolo, fino: event.offertaFino };
    }
    return { prezzo: event.quotaEvento, pieno: null, fino: null };
  }

  // "25 dicembre": giorno e mese per esteso, senza anno.
  function dataEstesa(iso) {
    var p = String(iso).slice(0, 10).split("-");
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], 12)).toLocaleDateString("it-IT", { day: "numeric", month: "long", timeZone: "UTC" });
  }

  // Evento gratuito (backend: gratuito=true, nessun prezzo): niente totale
  // "prima partecipazione", solo l'invito ad associarsi se si vuole.
  function notaIscrizioneGratuito() {
    return "<p class=\"event-card__nota-iscrizione\">Aperto a tutti. Se vuoi, durante l'iscrizione puoi anche associarti a TraMe.</p>";
  }

  // Chi può partecipare, sotto il prezzo: i corsi a pagamento sono quasi
  // sempre riservati ai soci (chi non lo è si associa durante la
  // prenotazione), gli eventi aperti a tutti sono di solito gratuiti.
  function etichettaAccesso(event) {
    return event.apertoNonSoci ? "Aperto a tutti" : "Riservato ai soci";
  }

  // Sempre dentro un riquadro ad altezza fissa (.event-card__note), così
  // la riga sopra prezzo e Prenota cade alla stessa altezza su tutte le
  // schede della riga, qualunque sia la nota (richiesto dall'utente).
  function notaAccesso(event, prezzoBase, daPrefix) {
    return '<div class="event-card__note">' + testoNotaAccesso(event, prezzoBase, daPrefix) + "</div>";
  }

  function testoNotaAccesso(event, prezzoBase, daPrefix) {
    if (event.apertoNonSoci) {
      return "<p class=\"event-card__nota-iscrizione\">Se vuoi, durante l'iscrizione puoi anche associarti a TraMe.</p>";
    }
    var tessera = quotaIscrizioneSoci != null ? formattaPrezzo(quotaIscrizioneSoci) : null;
    if (event.gratuito || prezzoBase == null || tessera == null) {
      return "<p class=\"event-card__nota-iscrizione\">Non sei ancora socio? Ti associ durante l'iscrizione" +
        (event.gratuito && tessera ? ": paghi solo la tessera da " + tessera + "." : ".") + "</p>";
    }
    return "<p class=\"event-card__nota-iscrizione\">Non sei ancora socio? Ti associ durante la prenotazione.</p>" +
      '<p class="event-card__nota-iscrizione event-card__nota-iscrizione--prezzo">' +
      "<span>La prima volta, tessera da " + tessera + " inclusa</span>" +
      "<strong>" + (daPrefix ? "da " : "") + formattaPrezzo(Number(prezzoBase) + Number(quotaIscrizioneSoci)) + "</strong>" +
      "</p>";
  }

  function notaIscrizioneEvento(prezzoBase, daPrefix) {
    var domanda = "<p class=\"event-card__nota-iscrizione\">Non sei ancora socio TraMe? Puoi richiedere l'iscrizione durante la prenotazione.</p>";
    if (prezzoBase == null || quotaIscrizioneSoci == null) {
      return domanda;
    }
    var totale = formattaPrezzo(Number(prezzoBase) + Number(quotaIscrizioneSoci));
    return domanda +
      '<p class="event-card__nota-iscrizione event-card__nota-iscrizione--prezzo">' +
      "<span>Prima partecipazione, inclusa tessera da " + formattaPrezzo(quotaIscrizioneSoci) + "</span>" +
      "<strong>" + (daPrefix ? "da " : "") + totale + "</strong>" +
      "</p>";
  }

  function categoryLabel(category) {
    return CATEGORY_LABELS[category] || category || "Altro";
  }

  // Etichetta con la seconda categoria facoltativa: "Fotografia · Itinerari urbani".
  function etichettaCategorie(evento) {
    var nomi = [];
    if (evento.categoria) nomi.push(categoryLabel(evento.categoria));
    if (evento.categoriaSecondaria && evento.categoriaSecondaria !== evento.categoria) nomi.push(categoryLabel(evento.categoriaSecondaria));
    return nomi.join(" · ");
  }

  function haCategoria(evento, categoria) {
    return evento.categoria === categoria || evento.categoriaSecondaria === categoria;
  }

  function categoryIcon(category) {
    return CATEGORY_ICONS[category] || "🗓️";
  }

  function escapeHtml(value) {
    var div = document.createElement("div");
    div.textContent = value == null ? "" : String(value);
    return div.innerHTML;
  }

  // Gli eventi "annunciato" possono non avere ancora una data (solo bozza e
  // annunciato lo permettono — vedi coordinamento con l'API).
  function formattaData(isoDate) {
    if (!isoDate) return "Data da definire";
    var parti = isoDate.split("-");
    return parti[2] + "/" + parti[1] + "/" + parti[0];
  }

  function formattaPrezzo(valore) {
    return Number(valore).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  }

  // Dall'editor di formattazione in admin (Quill) "Descrizione"/testoDettaglio
  // arrivano come HTML (grassetto/corsivo/colore/liste/immagini), ma gli
  // eventi creati prima che l'editor esistesse hanno ancora testo semplice
  // con eventuali "\n" come separatori di paragrafo — le due situazioni si
  // distinguono cercando un tag HTML nel valore (stesso criterio usato in
  // admin per la stessa ragione). Duplicato in evento-dettaglio.js, non
  // condiviso: stessa scelta già fatta per gli altri helper di questo file.
  var TAG_HTML = /<[a-z][\s\S]*>/i;

  function contieneHtml(testo) {
    return TAG_HTML.test(testo);
  }

  function sanitizza(html) {
    if (!window.DOMPurify) {
      // DOMPurify non caricato (CDN irraggiungibile): meglio testo semplice
      // e sicuro che HTML non filtrato.
      var div = document.createElement("div");
      div.innerHTML = html;
      return escapeHtml(div.textContent);
    }
    return window.DOMPurify.sanitize(html, {
      ALLOWED_TAGS: ["p", "br", "strong", "b", "em", "i", "u", "s", "span", "ol", "ul", "li", "a", "img"],
      ALLOWED_ATTR: ["href", "target", "rel", "src", "alt", "style", "class", "data-list"],
    });
  }

  // Quill genera SEMPRE <ol> per gli elenchi, puntati compresi: distingue i
  // due tipi con l'attributo data-list="bullet"/"ordered" su ogni <li>, e li
  // rende visivamente diversi con il proprio CSS (non incluso qui, solo
  // l'HTML che produce). Senza quel CSS un elenco puntato risulterebbe
  // numerato di default: qui si converte in un vero <ul> quando serve, così
  // basta il CSS normale del sito.
  function normalizzaListeQuill(container) {
    container.querySelectorAll("ol").forEach(function (ol) {
      var primoConTipo = ol.querySelector("li[data-list]");
      var puntato = primoConTipo && primoConTipo.getAttribute("data-list") === "bullet";
      ol.querySelectorAll("li[data-list]").forEach(function (li) { li.removeAttribute("data-list"); });
      if (puntato) {
        var ul = document.createElement("ul");
        while (ol.firstChild) { ul.appendChild(ol.firstChild); }
        ol.replaceWith(ul);
      }
    });
  }

  // "Descrizione" è pensata apposta come testo breve per la card (il testo
  // esteso va nel campo separato testoDettaglio, mostrato solo nella pagina
  // di dettaglio — vedi evento-dettaglio.js): qui si mostra per intero,
  // senza troncare.
  function formattaDescrizioneCard(testo) {
    if (contieneHtml(testo)) {
      return sanitizza(testo);
    }
    // Testo semplice "vecchio stile": paragrafi separati da eventuali "\n",
    // non uniti su una riga.
    return testo
      .split(/\n+/)
      .map(function (paragrafo) { return paragrafo.trim(); })
      .filter(Boolean)
      .map(function (paragrafo) { return "<p>" + escapeHtml(paragrafo) + "</p>"; })
      .join("");
  }

  // "11 e 18 ottobre 2026": stesso mese/anno scritti una sola volta se
  // coincidono (il caso comune), altrimenti ogni data per intero. Duplicato
  // da pacchetto-dettaglio.js, stesso motivo degli altri helper di questo
  // file (nessun build step / bundler).
  function formattaDateMultiple(dates) {
    var MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno",
      "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
    var parsed = dates.map(function (iso) {
      if (!iso) return null;
      var p = iso.split("-");
      return { giorno: parseInt(p[2], 10), mese: parseInt(p[1], 10) - 1, anno: p[0] };
    });
    if (parsed.some(function (d) { return !d; })) {
      return "Date da definire";
    }
    var stessoMeseAnno = parsed.every(function (d) { return d.mese === parsed[0].mese && d.anno === parsed[0].anno; });
    if (stessoMeseAnno) {
      return parsed.map(function (d) { return d.giorno; }).join(" e ") + " " + MESI[parsed[0].mese] + " " + parsed[0].anno;
    }
    return parsed.map(function (d) { return d.giorno + " " + MESI[d.mese] + " " + d.anno; }).join(" e ");
  }

  // Un pacchetto ha una forma diversa da un evento (più date, niente
  // categoria, prezzo da calcolare per combinazione) — invece di adattare
  // renderEventCard con rami ovunque, si normalizza qui in un oggetto con
  // solo i campi che la griglia (fillMount/ordinaPerData) già sa leggere, più
  // un marcatore (__pacchetto) che dice a renderEventCard di delegare alla
  // sua card dedicata. dataEvento = la prima data, per l'ordinamento
  // cronologico insieme agli eventi normali — "categoria" resta assente
  // apposta: un pacchetto non appartiene a nessuna categoria, quindi un
  // filtro per categoria lo esclude sempre, correttamente.
  // Un valore mostrato solo se tutte le date del pacchetto lo condividono
  // (il caso comune: stesso luogo/stessa ora per ogni data) — con valori
  // diversi non ha senso una riga sola di meta, si lascia alla pagina di
  // iscrizione il dettaglio data per data. Stesso criterio di
  // pacchetto-dettaglio.js, duplicato qui per lo stesso motivo degli altri
  // helper di questo file.
  function valoreComune(sottoEventi, campo) {
    var valori = sottoEventi.map(function (ev) { return ev[campo]; }).filter(Boolean);
    var comune = valori.length === sottoEventi.length && valori.every(function (v) { return v === valori[0]; });
    return comune ? valori[0] : null;
  }

  function normalizzaPacchetto(pacchetto) {
    var sottoEventi = (pacchetto.sottoEventi || []).slice();
    var dateOrdinate = sottoEventi.map(function (ev) { return ev.dataEvento; }).filter(Boolean).sort();
    var postiNoti = sottoEventi.map(function (ev) { return ev.postiDisponibili; }).filter(function (p) { return p != null; });
    return {
      __pacchetto: true,
      id: pacchetto.id,
      titolo: pacchetto.nome,
      sottotitolo: pacchetto.sottotitolo,
      descrizione: pacchetto.descrizione,
      notaEvento: pacchetto.nota,
      immagineUrl: pacchetto.immagineUrl,
      stato: pacchetto.stato,
      dettagliAttivi: pacchetto.dettagliAttivi,
      dataEvento: dateOrdinate[0] || null,
      numeroDate: sottoEventi.length,
      dateTesto: formattaDateMultiple(dateOrdinate),
      ora: valoreComune(sottoEventi, "ora"),
      luogo: valoreComune(sottoEventi, "luogo"),
      // Qui, a differenza di ora/luogo, il valore condiviso diventa anche
      // "categoria" vera e propria: un pacchetto con tutte le date nella
      // stessa categoria deve comparire nel filtro di quella categoria come
      // un evento normale (richiesto dall'utente). Se le date hanno
      // categorie diverse resta assente, e il filtro lo esclude sempre —
      // comportamento di prima, non un regresso.
      categoria: valoreComune(sottoEventi, "categoria"),
      prezzoMinimo: sottoEventi.map(function (ev) { return ev.prezzoSingolo; }).filter(function (p) { return p != null; }),
      // Esaurito solo se OGNI data lo è davvero (postiDisponibili<=0): se
      // anche una sola data ha ancora posti, si può comunque prenotare
      // quella — la pagina di iscrizione fa i conti veri per combinazione.
      postiDisponibili: postiNoti.length === sottoEventi.length && postiNoti.every(function (p) { return p <= 0; }) ? 0 : null,
      postiInPagamento: sottoEventi.reduce(function (tot, ev) { return tot + (ev.postiInPagamento || 0); }, 0),
    };
  }

  // Posti a zero solo perché qualcuno è sulla pagina Stripe (riserva di 30
  // minuti, backend migrazione 040): non è "esaurito", può liberarsi a breve.
  function etichettaPostiFiniti(postiInPagamento) {
    return postiInPagamento > 0 ? "In prenotazione, riprova tra 30 minuti" : "Posti esauriti";
  }

  function renderPackageCard(pacchetto) {
    var article = document.createElement("article");
    article.className = "event-card";
    if (pacchetto.categoria) {
      article.setAttribute("data-category", pacchetto.categoria);
    }

    var mediaHtml = pacchetto.immagineUrl
      ? '<img src="' + escapeHtml(pacchetto.immagineUrl) + '" alt="' + escapeHtml(pacchetto.titolo) + '" class="event-card__image" loading="lazy">'
      : '<span class="event-card__media-icon" aria-hidden="true">' + categoryIcon(pacchetto.categoria) + "</span>";

    var annunciato = pacchetto.stato === "annunciato";
    var postiEsauriti = pacchetto.postiDisponibili === 0;
    var nonPrenotabile = pacchetto.stato !== "aperto" || postiEsauriti;
    var etichettaNonPrenotabile = pacchetto.stato !== "aperto" ? "Iscrizioni chiuse" : etichettaPostiFiniti(pacchetto.postiInPagamento);

    // "Informami quando parte" non esiste per un pacchetto: quella pagina
    // chiama POST /api/eventi/{id}/interesse-notifica, che si aspetta un id
    // di evento — un pacchetto vive in una tabella e in uno spazio di id
    // completamente separato, usarlo lì sarebbe un id sbagliato silenzioso,
    // non un errore visibile. Finché non esiste l'endpoint equivalente per
    // i pacchetti, un pacchetto "Annunciato" resta solo "in arrivo".
    var azionePrenota = annunciato
      ? '<span class="btn btn--outline btn--small" aria-disabled="true" style="opacity:.6; pointer-events:none;">In arrivo</span>'
      : (nonPrenotabile
        ? '<span class="btn btn--outline btn--small" aria-disabled="true" style="opacity:.6; pointer-events:none;">' + etichettaNonPrenotabile + "</span>"
        : '<a href="iscrizione-pacchetto.html?id=' + pacchetto.id + '" class="btn btn--primary btn--small">Prenota →</a>');

    var prezzoMinimo = pacchetto.prezzoMinimo.length ? Math.min.apply(null, pacchetto.prezzoMinimo) : null;
    var prezzoHtml = prezzoMinimo != null
      ? '<span class="event-card__price-block"><span class="event-card__price">da ' + formattaPrezzo(prezzoMinimo) + "</span>" +
        '<span class="event-card__price-socio">' + etichettaAccesso(pacchetto) + "</span></span>"
      : "<span></span>";

    // dettagliAttivi: interruttore manuale, default true se omesso — stesso
    // principio della card evento. Link testuale alla fine della
    // descrizione breve, non più un bottone nel footer — stessa posizione
    // della card evento, per la stessa impaginazione (richiesto
    // dall'utente dopo aver visto le due card diverse fra loro).
    var dettagliAttivi = pacchetto.dettagliAttivi !== false;
    var azioneDettagli = dettagliAttivi
      ? '<a href="pacchetto.html?id=' + pacchetto.id + '" class="event-card__details-link">Dettagli →</a>'
      : "";

    // Eyebrow sopra il titolo, come la card evento — qui categoria e "2
    // date" insieme.
    var eyebrowParts = [];
    if (pacchetto.categoria) { eyebrowParts.push(escapeHtml(categoryLabel(pacchetto.categoria))); }
    eyebrowParts.push(pacchetto.numeroDate + " date");
    var eyebrowHtml = '<span class="event-card__eyebrow">' + eyebrowParts.join(" · ") + "</span>";

    // Sempre presente, anche vuoto: riserva lo spazio fisso di 2 righe su
    // ogni card a prescindere dal fatto che questo pacchetto abbia o no un
    // sottotitolo (richiesto dall'utente).
    var sottotitoloHtml = '<p class="event-card__subtitle">' +
      (pacchetto.sottotitolo ? escapeHtml(pacchetto.sottotitolo) : "") + "</p>";

    // Righe separate (data/più date, luogo, nota) — stesso principio della
    // card evento, qui con il testo di più date al posto di una sola.
    var metaParts = [
      "<span>🗓️ " + escapeHtml(pacchetto.dateTesto) + "</span>"
    ];
    if (pacchetto.ora) {
      metaParts.push("<span>🕐 " + escapeHtml(pacchetto.ora) + "</span>");
    }
    if (pacchetto.luogo) {
      metaParts.push("<span class=\"event-card__meta-luogo\">📍 " + escapeHtml(pacchetto.luogo) + "</span>");
    }
    if (pacchetto.notaEvento) {
      metaParts.push("<span>📝 " + escapeHtml(pacchetto.notaEvento) + "</span>");
    }

    article.innerHTML =
      '<div class="event-card__media">' +
      mediaHtml +
      '<div class="event-card__badges">' +
      (pacchetto.categoria ? '<span class="event-card__badge">' + escapeHtml(categoryLabel(pacchetto.categoria)) + "</span>" : "") +
      '<span class="event-card__badge event-card__badge--date">' + pacchetto.numeroDate + " date</span>" +
      "</div>" +
      (annunciato ? '<span class="event-card__badge event-card__badge--stato">Prossimamente</span>' : "") +
      "</div>" +
      // Stesso ordine della scheda evento: prima l'evento, poi prezzo e Prenota.
      '<div class="event-card__body">' +
      '<h3 class="event-card__title">' + escapeHtml(pacchetto.titolo) + "</h3>" +
      sottotitoloHtml +
      '<p class="event-card__meta">' + metaParts.join("") + "</p>" +
      '<div class="event-card__desc">' + (pacchetto.descrizione ? formattaDescrizioneCard(pacchetto.descrizione) : "") + "</div>" +
      azioneDettagli +
      '<div class="event-card__footer">' +
      prezzoHtml +
      '<div class="event-card__actions">' +
      azionePrenota +
      "</div>" +
      "</div>" +
      notaAccesso(pacchetto, prezzoMinimo, true) +
      "</div>";

    var descEl = article.querySelector(".event-card__desc");
    if (descEl) {
      normalizzaListeQuill(descEl);
    }

    return article;
  }

  function renderEventCard(event) {
    if (event.__pacchetto) {
      return renderPackageCard(event);
    }
    var article = document.createElement("article");
    article.className = "event-card";
    if (event.categoria) {
      article.setAttribute("data-category", event.categoria);
    }

    // Eyebrow sopra il titolo: solo il tipo di evento (categoria) — luogo e
    // data vanno nelle righe dedicate sotto il sottotitolo, ciascuno sulla
    // propria riga (ordine deciso dall'utente).
    var eyebrowHtml = event.categoria
      ? '<span class="event-card__eyebrow">' + escapeHtml(etichettaCategorie(event)) + "</span>"
      : "";

    // Sempre presente, anche vuoto: riserva lo spazio fisso di 2 righe su
    // ogni card a prescindere dal fatto che questo evento abbia o no un
    // sottotitolo (richiesto dall'utente).
    var sottotitoloHtml = '<p class="event-card__subtitle">' +
      (event.sottotitolo ? escapeHtml(event.sottotitolo) : "") + "</p>";

    // Righe separate, non raggruppate: data, ora, luogo, nota — ciascuna
    // sulla propria riga, ordine deciso dall'utente.
    var metaParts = [];
    metaParts.push("<span>🗓️ " + formattaData(event.dataEvento) + "</span>");
    if (event.ora) {
      metaParts.push("<span>🕐 " + escapeHtml(event.ora) + "</span>");
    }
    if (event.luogo) {
      metaParts.push("<span class=\"event-card__meta-luogo\">📍 " + escapeHtml(event.luogo) + "</span>");
    }
    // Nota libera (es. "Percorso a piedi di circa 4 km", "Evento online"):
    // icona generica, stesso campo per qualsiasi tipo di informazione
    // aggiuntiva — scelta dell'utente invece di un'icona specifica per caso.
    if (event.notaEvento) {
      metaParts.push("<span>📝 " + escapeHtml(event.notaEvento) + "</span>");
    }

    // Se manca immagineUrl, un riquadro con l'icona della categoria al
    // posto della foto, così la card resta ben composta comunque.
    var mediaHtml = event.immagineUrl
      ? '<img src="' + escapeHtml(event.immagineUrl) + '" alt="' + escapeHtml(event.titolo) + '" class="event-card__image" loading="lazy">'
      : '<span class="event-card__media-icon" aria-hidden="true">' + categoryIcon(event.categoria) + "</span>";

    // "annunciato": pubblicato in anteprima, niente iscrizioni ancora aperte
    // — al posto di Prenota, un bottone per lasciare l'email e ricevere un
    // avviso quando l'evento avrà data/luogo definitivi (richiesta utente).
    var annunciato = event.stato === "annunciato";
    var postiEsauriti = event.postiDisponibili != null && event.postiDisponibili <= 0;
    var nonPrenotabile = event.stato !== "aperto" || postiEsauriti;
    var etichettaNonPrenotabile = event.stato !== "aperto" ? "Iscrizioni chiuse" : etichettaPostiFiniti(event.postiInPagamento);

    var azionePrenota = annunciato
      ? '<a href="interesse-evento.html?id=' + event.id + '" class="btn btn--primary btn--small">Informami quando parte →</a>'
      : (nonPrenotabile
        ? '<span class="btn btn--outline btn--small" aria-disabled="true" style="opacity:.6; pointer-events:none;">' + etichettaNonPrenotabile + "</span>"
        : '<a href="iscrizione-evento.html?id=' + event.id + '" class="btn btn--primary btn--small">' + (event.gratuito ? "Iscriviti gratis →" : "Prenota →") + "</a>");

    // dettagliAttivi: interruttore manuale per-evento (default true se
    // omesso) — se spento, niente accesso alla pagina di dettaglio finché
    // non è pronta, indipendentemente dallo stato dell'evento.
    var dettagliAttivi = event.dettagliAttivi !== false;
    var azioneDettagli = dettagliAttivi
      ? '<a href="' + paginaEvento(event.id) + '" class="event-card__details-link">Dettagli →</a>'
      : "";

    var vetrina = prezzoVetrina(event);
    article.innerHTML =
      '<div class="event-card__media">' +
      mediaHtml +
      (event.categoria ? '<span class="event-card__badge">' + escapeHtml(etichettaCategorie(event)) + "</span>" : "") +
      (annunciato ? '<span class="event-card__badge event-card__badge--stato">Prossimamente</span>' : "") +
      (vetrina.pieno ? '<span class="event-card__badge event-card__badge--offerta">Offerta fino al ' + dataEstesa(vetrina.fino) + "</span>" : "") +
      "</div>" +
      // Ordine: prima si capisce l'evento (titolo, quando e dove, descrizione),
      // poi si decide (prezzo, chi può partecipare, Prenota). La categoria
      // sta solo sul badge della foto, non ripetuta sopra il titolo.
      '<div class="event-card__body">' +
      '<h3 class="event-card__title">' + escapeHtml(event.titolo) + "</h3>" +
      sottotitoloHtml +
      '<p class="event-card__meta">' + metaParts.join("") + "</p>" +
      (event.descrizione ? '<div class="event-card__desc">' + formattaDescrizioneCard(event.descrizione) + "</div>" : '<div class="event-card__desc"></div>') +
      azioneDettagli +
      '<div class="event-card__footer">' +
      (event.gratuito || vetrina.prezzo
        ? '<span class="event-card__price-block"><span class="event-card__price">' +
          (event.gratuito ? "Gratuito" :
            (vetrina.pieno ? '<s class="event-card__price-pieno">' + formattaPrezzo(vetrina.pieno) + "</s> " : "") + formattaPrezzo(vetrina.prezzo)) + "</span>" +
          '<span class="event-card__price-socio">' + etichettaAccesso(event) + "</span></span>"
        : "<span></span>") +
      '<div class="event-card__actions">' +
      azionePrenota +
      "</div>" +
      "</div>" +
      notaAccesso(event, event.gratuito ? null : vetrina.prezzo) +
      "</div>";

    var descEl = article.querySelector(".event-card__desc");
    if (descEl) {
      normalizzaListeQuill(descEl);
    }

    return article;
  }

  // Ordine di presentazione, deciso qui e non lasciato all'API: la stessa
  // singola chiamata GET /api/eventi alimenta sia gli eventi in programma
  // sia l'archivio dei passati, che vogliono direzioni opposte (i prossimi
  // dal più vicino, i passati dal più recente), quindi nessun ORDER BY
  // lato server può accontentare entrambi. Confermato dal backend: la
  // query è `ORDER BY data_evento DESC`, unica per la lista pubblica e per
  // quella amministrativa (dove "più recente in cima" è invece corretto).
  //
  // Gli eventi senza data vanno sempre in coda, in entrambe le direzioni:
  // è il caso tipico degli "annunciato", pubblicati in anteprima prima di
  // avere un calendario. Il confronto finale su id è un tiebreaker
  // esplicito, non un vezzo: l'API non ha nessuna chiave secondaria, quindi
  // due eventi con la stessa data (o due senza data) arrivano in un ordine
  // che dipende dal piano di esecuzione e può cambiare senza preavviso.
  function ordinaPerData(events, discendente) {
    return events.slice().sort(function (a, b) {
      if (!a.dataEvento && !b.dataEvento) return (a.id || 0) - (b.id || 0);
      if (!a.dataEvento) return 1;
      if (!b.dataEvento) return -1;
      if (a.dataEvento !== b.dataEvento) {
        var cmp = a.dataEvento < b.dataEvento ? -1 : 1;
        return discendente ? -cmp : cmp;
      }
      return (a.id || 0) - (b.id || 0);
    });
  }

  // Pagina statica dell'evento (generata alla pubblicazione, indirizzo
  // leggibile e indicizzabile) se esiste, altrimenti la pagina dinamica.
  // La mappa la scrive scripts/genera-pagine.mjs in pagine-eventi.js.
  function paginaEvento(id) {
    var mappa = window.TRAME_PAGINE_EVENTI || {};
    return mappa[id] || "evento.html?id=" + id;
  }

  function fillMount(mount, allEvents, categoriaFiltro) {
    // Svuotato ad ogni chiamata: prima fillMount girava una sola volta per
    // pagina, ora il filtro per categoria la richiama più volte per
    // rifiltrare senza ricaricare la pagina — senza questo, le card
    // si accumulerebbero invece di sostituirsi (bug reale, trovato
    // costruendo il filtro).
    mount.innerHTML = "";
    var statuses = (mount.getAttribute("data-status") || "aperto").split(",").map(function (s) { return s.trim(); });
    var max = parseInt(mount.getAttribute("data-max"), 10);
    var comingSoonId = mount.getAttribute("data-coming-soon");
    var comingSoon = comingSoonId ? document.getElementById(comingSoonId) : null;
    var hideSectionId = mount.getAttribute("data-hide-section");
    var section = hideSectionId ? document.getElementById(hideSectionId) : null;
    var emptyCategoriaId = mount.getAttribute("data-empty-categoria");
    var emptyCategoria = emptyCategoriaId ? document.getElementById(emptyCategoriaId) : null;

    // Con più stati (es. "aperto,annunciato") gli eventi restano raggruppati
    // nell'ordine in cui gli stati sono elencati, non mescolati tra loro.
    var events = [];
    statuses.forEach(function (status) {
      var gruppo = allEvents.filter(function (event) { return event.stato === status; });
      // Un archivio si legge dal più recente, un calendario dal più vicino:
      // solo "chiuso" va in ordine decrescente.
      gruppo = ordinaPerData(gruppo, status === "chiuso");
      events = events.concat(gruppo);
    });

    // Arrivo filtrato da una card categoria in home (eventi.html#yoga, ecc.)
    // — vedi lettura di categoriaFiltro dall'hash più sotto.
    if (categoriaFiltro) {
      events = events.filter(function (event) { return haCategoria(event, categoriaFiltro); });
    }

    if (!events.length) {
      if (section) {
        section.hidden = true;
      }
      // Categoria filtrata ma senza eventi propri: messaggio dedicato
      // ("Arriveranno presto"), diverso dal fallback generico sotto che
      // invece è per quando non c'è NESSUN evento pubblicato in nessuna
      // categoria.
      if (categoriaFiltro && emptyCategoria) {
        var nomeEl = emptyCategoria.querySelector("[data-categoria-nome]");
        if (nomeEl) {
          nomeEl.textContent = categoryLabel(categoriaFiltro);
        }
        emptyCategoria.hidden = false;
        if (comingSoon) {
          comingSoon.hidden = true;
        }
        return;
      }
      // Nessun evento: si mostra (di nuovo) il fallback "coming soon",
      // gestito esplicitamente in entrambi i rami — vedi nota su
      // comingSoon.hidden più sotto sul perché non basta lasciarlo com'era.
      if (comingSoon) {
        comingSoon.hidden = false;
      }
      return;
    }

    if (max && events.length > max) {
      events = events.slice(0, max);
    }

    events.forEach(function (event) {
      mount.appendChild(renderEventCard(event));
    });

    mount.hidden = false;
    if (comingSoon) {
      comingSoon.hidden = true;
    }
    if (emptyCategoria) {
      emptyCategoria.hidden = true;
    }
    if (section) {
      section.hidden = false;
    }
  }

  // Categoria scelta da una card "Le nostre trame" in home (eventi.html#yoga,
  // eventi.html#trekking-urbano, ecc. — stessi link anche nel footer). Un
  // hash che non corrisponde a una categoria nota (o assente) non filtra
  // nulla, invece di mostrare per errore "nessun evento" per una categoria
  // inesistente.
  function leggiCategoriaFiltro() {
    var hash = (window.location.hash || "").replace(/^#/, "");
    return hash && CATEGORY_LABELS.hasOwnProperty(hash) ? hash : null;
  }

  // Solo su eventi.html il titolo ha questi id (in home, dove events.js
  // gira anche per la sezione "In programma", non esistono: qui non
  // succede nulla). Aggiorna titolo/sottotitolo per riflettere la
  // categoria scelta, invece di lasciare l'intestazione generica "Tante
  // categorie, un filo comune" su una pagina che ne mostra solo una.
  // Ripristina l'intestazione originale quando il filtro torna a "Tutti"
  // (prima restava bloccata sull'ultima categoria scelta, mai vista finché
  // il filtro arrivava solo da un link esterno con reload della pagina).
  var titoloOriginale = null;
  var sottotitoloOriginale = null;
  function aggiornaIntestazionePerCategoria(categoriaFiltro) {
    var titoloEl = document.getElementById("eventi-titolo");
    var sottotitoloEl = document.getElementById("eventi-sottotitolo");
    if (!titoloEl || !sottotitoloEl) return;
    if (titoloOriginale == null) {
      titoloOriginale = titoloEl.textContent;
      sottotitoloOriginale = sottotitoloEl.textContent;
    }
    if (!categoriaFiltro) {
      titoloEl.textContent = titoloOriginale;
      sottotitoloEl.textContent = sottotitoloOriginale;
      return;
    }
    titoloEl.textContent = categoryLabel(categoriaFiltro);
    sottotitoloEl.textContent = "";
    sottotitoloEl.appendChild(document.createTextNode("Solo gli eventi e i corsi di questa categoria. "));
    var link = document.createElement("a");
    link.href = "eventi.html";
    link.textContent = "Vedi tutte le categorie →";
    sottotitoloEl.appendChild(link);
  }

  // Bottoni filtro (solo su eventi.html, unica pagina col contenitore
  // #eventi-filtro-categoria — in home, dove events.js gira anche per "In
  // programma", non esiste: qui non succede nulla). Prima il filtro per
  // categoria era raggiungibile solo da un link esterno (eventi.html#yoga,
  // dalle card "Le nostre trame" in home/footer), non dalla pagina eventi
  // stessa — segnalato dall'utente.
  function creaBottoniFiltro(contenitore, categoriaAttiva, onScegli) {
    contenitore.innerHTML = "";
    var tutti = document.createElement("button");
    tutti.type = "button";
    tutti.className = "btn btn--small " + (categoriaAttiva ? "btn--outline" : "btn--primary");
    tutti.textContent = "Tutti";
    tutti.addEventListener("click", function () { onScegli(null); });
    contenitore.appendChild(tutti);
    Object.keys(CATEGORY_LABELS).forEach(function (categoria) {
      var bottone = document.createElement("button");
      bottone.type = "button";
      bottone.className = "btn btn--small " + (categoriaAttiva === categoria ? "btn--primary" : "btn--outline");
      bottone.textContent = CATEGORY_LABELS[categoria];
      bottone.addEventListener("click", function () { onScegli(categoria); });
      contenitore.appendChild(bottone);
    });

    // Da cellulare i bottoni andavano a capo su più righe: lì il CSS li
    // nasconde e mostra questo menu a tendina, stesse voci e stesso filtro.
    var select = document.createElement("select");
    select.className = "events-filter__select";
    select.setAttribute("aria-label", "Filtra per categoria");
    var opzioneTutti = document.createElement("option");
    opzioneTutti.value = "";
    opzioneTutti.textContent = "Tutte le categorie";
    select.appendChild(opzioneTutti);
    Object.keys(CATEGORY_LABELS).forEach(function (categoria) {
      var opzione = document.createElement("option");
      opzione.value = categoria;
      opzione.textContent = CATEGORY_LABELS[categoria];
      select.appendChild(opzione);
    });
    select.value = categoriaAttiva || "";
    select.addEventListener("change", function () { onScegli(select.value || null); });
    contenitore.appendChild(select);
  }

  document.addEventListener("DOMContentLoaded", function () {
    var mounts = document.querySelectorAll("[data-events-mount]");
    if (!mounts.length) return;

    var categoriaFiltro = leggiCategoriaFiltro();
    aggiornaIntestazionePerCategoria(categoriaFiltro);

    // Statistiche: visita alla pagina eventi (solo eventi.html, non le
    // altre pagine che riusano questo script).
    if (window.TrameAnalytics && /\/eventi(\.html)?$/.test(window.location.pathname)) {
      window.TrameAnalytics.visitaPaginaEventi();
    }

    // Statistiche: clic su "Prenota" dalla scheda (le schede vengono
    // ricreate a ogni filtro, quindi un solo ascoltatore sul documento).
    // Solo i veri link di prenotazione, non "Informami" né i bottoni
    // disattivati.
    document.addEventListener("click", function (e) {
      var link = e.target.closest && e.target.closest(".event-card a[href]");
      if (!link || !window.TrameAnalytics) {
        return;
      }
      var href = link.getAttribute("href");
      var match = /^iscrizione-(evento|pacchetto)\.html\?id=(\d+)/.exec(href);
      if (match) {
        window.TrameAnalytics.clicPrenota(match[1], match[2], "scheda");
      }
    });

    // Il messaggio "coming soon" resta visibile di default nell'HTML solo
    // come fallback per JS disabilitato — con JS attivo va nascosto SUBITO,
    // prima ancora che la chiamata all'API risponda: altrimenti per la
    // durata della richiesta si vede un lampo di "il calendario arriva
    // presto" anche quando ci sono eventi reali (bug reale segnalato
    // dall'utente). fillMount() lo farà ricomparire lui stesso se, una
    // volta arrivata la risposta, risulta che non ci sono davvero eventi.
    var comingSoonEls = [];
    mounts.forEach(function (mount) {
      var comingSoonId = mount.getAttribute("data-coming-soon");
      var el = comingSoonId ? document.getElementById(comingSoonId) : null;
      if (el) {
        comingSoonEls.push(el);
        el.hidden = true;
      }
    });
    // Schede già scritte nell'HTML dal generatore (data-prerender): niente
    // "Caricamento…", si vedono subito e vengono sostituite dai dati vivi.
    var preRenderizzato = Array.prototype.some.call(mounts, function (m) { return m.hasAttribute("data-prerender"); });
    var loadingEl = null;
    if (comingSoonEls.length && !preRenderizzato) {
      loadingEl = document.createElement("p");
      loadingEl.className = "form-note";
      loadingEl.textContent = "Caricamento eventi…";
      comingSoonEls[0].parentNode.insertBefore(loadingEl, comingSoonEls[0]);
    }

    // I pacchetti (eventi a più date collegate — vedi pacchetto.html) si
    // mostrano nella stessa griglia degli eventi normali, non in una
    // sezione separata: pubblicamente devono sembrare eventi come gli
    // altri, solo con più date. L'endpoint pacchetti è nuovo e potrebbe
    // non esistere ancora durante un rilascio in due tempi col backend:
    // .catch(=>[]) fa degradare a "nessun pacchetto" invece di rompere
    // anche gli eventi normali, che non hanno nessuna colpa.
    Promise.all([
      window.trameFetch("/api/eventi"),
      window.trameFetch("/api/pacchetti-eventi").catch(function () { return []; }),
      // Quota tessera per il conteggio "prima partecipazione" — pubblica,
      // niente di grave se manca: niente conteggio, resta solo la frase.
      window.trameFetch("/api/impostazioni").catch(function () { return null; })
    ])
      .then(function (risultati) {
        if (loadingEl) {
          loadingEl.remove();
        }
        var events = risultati[0] || [];
        var pacchetti = (risultati[1] || []).map(normalizzaPacchetto);
        events = events.concat(pacchetti);
        quotaIscrizioneSoci = (risultati[2] && risultati[2].quotaIscrizioneSoci) || null;

        function renderizza(categoria) {
          categoriaFiltro = categoria;
          // replaceState invece di location.hash=: quest'ultimo fa
          // scorrere la pagina se esistesse un elemento con quell'id, e
          // aggiunge una voce nella cronologia ad ogni click sui bottoni
          // (indesiderato per un filtro, non per una navigazione vera).
          var nuovoHash = categoria ? "#" + categoria : window.location.pathname;
          window.history.replaceState(null, "", nuovoHash);
          aggiornaIntestazionePerCategoria(categoriaFiltro);
          mounts.forEach(function (mount) { fillMount(mount, events, categoriaFiltro); });
          if (filtroEl) {
            creaBottoniFiltro(filtroEl, categoriaFiltro, renderizza);
          }
        }

        var filtroEl = document.getElementById("eventi-filtro-categoria");
        if (filtroEl) {
          creaBottoniFiltro(filtroEl, categoriaFiltro, renderizza);
        }
        mounts.forEach(function (mount) {
          fillMount(mount, events, categoriaFiltro);
        });
      })
      .catch(function () {
        // API non raggiungibile: si torna al fallback "coming soon".
        if (loadingEl) {
          loadingEl.remove();
        }
        // Con le schede già scritte nell'HTML restano quelle, invece del
        // messaggio di riserva.
        if (!preRenderizzato) {
          comingSoonEls.forEach(function (el) { el.hidden = false; });
        }
      });
  });
})();
