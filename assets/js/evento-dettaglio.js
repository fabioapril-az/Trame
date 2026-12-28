// Pagina dettaglio di un singolo evento (evento.html?id=ID).
// Stessi helper di categoria/formattazione di events.js, duplicati qui
// invece di condivisi: il sito non ha un build step / bundler, e sono
// poche righe — coerente con il resto del progetto (stessa scelta già
// fatta per CATEGORY_LABELS tra events.js e admin.js).
//
// dettagliAttivi=false: l'evento esiste (l'API lo trova) ma i dettagli non
// sono ancora pronti — niente contenuto reale nemmeno con il link diretto,
// vedi mostraErrore("Dettagli in arrivo", ...) più sotto.
// stato="annunciato": pubblicato in anteprima, può non avere ancora una
// data, niente bottone Prenota.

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

  function categoryLabel(category) {
    return CATEGORY_LABELS[category] || category || "Altro";
  }

  function categoryIcon(category) {
    return CATEGORY_ICONS[category] || "🗓️";
  }

  function formattaData(isoDate) {
    if (!isoDate) return "Data da definire";
    var parti = isoDate.split("-");
    return parti[2] + "/" + parti[1] + "/" + parti[0];
  }

  function formattaPrezzo(valore) {
    return Number(valore).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  }

  // Stessa frase/conteggio della card in eventi.html (vedi events.js,
  // notaIscrizioneEvento) — duplicata qui per lo stesso motivo degli altri
  // helper di questo file (nessun build step/bundler).
  // Chi può partecipare: stessi testi della scheda (events.js, testoNotaAccesso).
  function notaAccessoHtml(event, prezzoBase, quotaIscrizioneSoci) {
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
      "<strong>" + formattaPrezzo(Number(prezzoBase) + Number(quotaIscrizioneSoci)) + "</strong></p>";
  }


  function escapeHtml(value) {
    var div = document.createElement("div");
    div.textContent = value == null ? "" : String(value);
    return div.innerHTML;
  }

  // Dall'editor di formattazione in admin (Quill) testoDettaglio/descrizione
  // arrivano come HTML, ma gli eventi creati prima che l'editor esistesse
  // hanno ancora testo semplice con eventuali "\n" come separatori di
  // paragrafo — le due situazioni si distinguono cercando un tag HTML nel
  // valore. Duplicato da events.js, non condiviso: stessa scelta già fatta
  // per gli altri helper di questo file.
  var TAG_HTML = /<[a-z][\s\S]*>/i;

  function contieneHtml(testo) {
    return TAG_HTML.test(testo);
  }

  function sanitizza(html) {
    if (!window.DOMPurify) {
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
  // basta il CSS normale del sito. Duplicato da events.js.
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

  function formattaTestoRicco(testo) {
    if (contieneHtml(testo)) {
      return sanitizza(testo);
    }
    return testo
      .split(/\n+/)
      .map(function (paragrafo) { return paragrafo.trim(); })
      .filter(Boolean)
      .map(function (paragrafo) { return "<p>" + escapeHtml(paragrafo) + "</p>"; })
      .join("");
  }

  // Il titolo deve restare sempre su massimo 2 righe, visibile per intero
  // (richiesto dall'utente): invece di tagliarlo, riduce il carattere a
  // passi di 1px finché non ci sta, con un minimo sotto il quale non
  // scende (resterebbe illeggibile). Va chiamata quando l'elemento è già
  // visibile (contentEl.hidden = false), altrimenti scrollHeight è 0.
  function adattaTitoloA2Righe(el) {
    var fontSize = parseFloat(getComputedStyle(el).fontSize);
    var minFontSize = 18;
    while (fontSize > minFontSize) {
      var lineHeight = parseFloat(getComputedStyle(el).lineHeight);
      if (el.scrollHeight <= lineHeight * 2 + 1) {
        break;
      }
      fontSize -= 1;
      el.style.fontSize = fontSize + "px";
    }
  }

  function disabilitaBottone(el, testo) {
    el.textContent = testo;
    el.classList.remove("btn--primary");
    el.classList.add("btn--outline");
    el.setAttribute("aria-disabled", "true");
    el.style.pointerEvents = "none";
    el.style.opacity = "0.6";
    el.removeAttribute("href");
  }

  document.addEventListener("DOMContentLoaded", function () {
    // evento.html?id=N, oppure la pagina statica generata
    // (/eventi/<slug>-N/) che porta l'id su <body data-evento-id>.
    var id = new URLSearchParams(window.location.search).get("id") || document.body.getAttribute("data-evento-id");
    var preRenderizzata = document.body.hasAttribute("data-prerender");
    var loadingEl = document.getElementById("evento-loading");
    var erroreEl = document.getElementById("evento-errore");
    var erroreIconaEl = document.getElementById("evento-errore-icona");
    var erroreTitoloEl = document.getElementById("evento-errore-titolo");
    var erroreMsgEl = document.getElementById("evento-errore-msg");
    var contentEl = document.getElementById("evento-content");

    // titolo/icona facoltativi: di default lo stesso messaggio "evento non
    // trovato" di sempre, riusato anche per "dettagli non ancora attivi"
    // (dettagliAttivi=false) passando un titolo/icona diversi.
    function mostraErrore(messaggio, titolo, icona) {
      loadingEl.hidden = true;
      contentEl.hidden = true;
      erroreEl.hidden = false;
      erroreIconaEl.textContent = icona || "🔍";
      erroreTitoloEl.textContent = titolo || "Evento non trovato";
      if (messaggio) {
        erroreMsgEl.textContent = messaggio;
      }
    }

    if (!id) {
      mostraErrore("Manca l'identificativo dell'evento nel link.");
      return;
    }

    Promise.all([
      window.trameFetch("/api/eventi/" + encodeURIComponent(id)),
      // Quota tessera per il conteggio "prima partecipazione" sotto il
      // prezzo — pubblica, niente di grave se manca: niente conteggio,
      // resta solo la frase (vedi notaIscrizioneHtml).
      window.trameFetch("/api/impostazioni").catch(function () { return null; })
    ])
      .then(function (risultati) {
        var event = risultati[0];
        var impostazioni = risultati[1];
        // Interruttore manuale per-evento: se spento, niente accesso al
        // contenuto reale nemmeno con il link diretto — l'evento esiste
        // (l'API l'ha trovato) ma i dettagli non sono ancora pronti.
        if (event.dettagliAttivi === false) {
          mostraErrore(
            "Prova a tornare più avanti, oppure scrivici per saperne di più.",
            "Dettagli in arrivo",
            "🕒"
          );
          return;
        }

        loadingEl.hidden = true;
        contentEl.hidden = false;
        document.title = event.titolo + " — Progetto TraMe";

        var immagineEl = document.getElementById("evento-immagine");
        var mediaIconEl = document.getElementById("evento-media-icon");
        if (event.immagineUrl) {
          immagineEl.src = event.immagineUrl;
          immagineEl.alt = event.titolo;
          immagineEl.hidden = false;
        } else {
          mediaIconEl.textContent = categoryIcon(event.categoria);
          mediaIconEl.hidden = false;
        }

        var etichetta = categoryLabel(event.categoria) + (event.categoriaSecondaria && event.categoriaSecondaria !== event.categoria ? " · " + categoryLabel(event.categoriaSecondaria) : "");
        document.getElementById("evento-badge").textContent = etichetta;
        document.getElementById("evento-categoria-label").textContent = etichetta;
        var titoloEl = document.getElementById("evento-titolo");
        titoloEl.textContent = event.titolo;
        adattaTitoloA2Righe(titoloEl);

        if (event.sottotitolo) {
          var sottotitoloEl = document.getElementById("evento-sottotitolo");
          sottotitoloEl.textContent = event.sottotitolo;
          sottotitoloEl.hidden = false;
        }

        // Righe separate (data, ora, luogo, nota), stesso ordine e stesse
        // icone della card in eventi.html — non più una riga unica di testo.
        var metaParts = ["<span>🗓️ " + escapeHtml(formattaData(event.dataEvento)) + "</span>"];
        if (event.ora) {
          metaParts.push("<span>🕐 " + escapeHtml(event.ora) + "</span>");
        }
        if (event.luogo) {
          metaParts.push("<span>📍 " + escapeHtml(event.luogo) + "</span>");
        }
        if (event.notaEvento) {
          metaParts.push("<span>📝 " + escapeHtml(event.notaEvento) + "</span>");
        }
        document.getElementById("evento-meta").innerHTML = metaParts.join("");

        if (event.scadenzaIscrizione) {
          var scadenzaEl = document.getElementById("evento-scadenza");
          scadenzaEl.textContent = "Prenotazioni entro il " + formattaData(event.scadenzaIscrizione);
          scadenzaEl.hidden = false;
        }


        if (event.quotaEvento || event.gratuito) {
          var etichettaEl = document.getElementById("evento-prezzo-socio");
          etichettaEl.textContent = event.apertoNonSoci ? "Aperto a tutti" : "Riservato ai soci";
          etichettaEl.hidden = false;
        }

        // Prezzo in offerta con scadenza: prezzoSingolo resta il pieno.
        var inOfferta = event.offertaAttiva && event.prezzoSingoloInVigore != null && event.prezzoSingolo != null &&
          Number(event.prezzoSingoloInVigore) < Number(event.prezzoSingolo);
        var prezzoMostrato = inOfferta ? event.prezzoSingoloInVigore : event.quotaEvento;
        var quotaIscrizioneSoci = (impostazioni && impostazioni.quotaIscrizioneSoci) || null;
        document.getElementById("evento-nota-iscrizione").innerHTML =
          notaAccessoHtml(event, event.gratuito ? null : prezzoMostrato, quotaIscrizioneSoci);

        // testoDettaglio: testo esteso pensato apposta per questa pagina,
        // facoltativo — finché non è compilato si mostra la descrizione
        // breve (la stessa usata sulla card) così un evento creato prima
        // dell'aggiunta di questo campo non resta senza testo.
        var descEl = document.getElementById("evento-descrizione");
        descEl.innerHTML = formattaTestoRicco(event.testoDettaglio || event.descrizione || "");
        normalizzaListeQuill(descEl);

        var socialEl = document.getElementById("evento-social");
        var igEl = document.getElementById("evento-instagram");
        var fbEl = document.getElementById("evento-facebook");
        var galleriaEl = document.getElementById("evento-galleria");
        var haSocial = false;
        if (event.instagramUrl) {
          igEl.href = event.instagramUrl;
          igEl.hidden = false;
          haSocial = true;
        }
        if (event.facebookUrl) {
          fbEl.href = event.facebookUrl;
          fbEl.hidden = false;
          haSocial = true;
        }
        if (event.galleryUrl) {
          galleriaEl.href = event.galleryUrl;
          galleriaEl.hidden = false;
          haSocial = true;
        }
        if (haSocial) {
          socialEl.hidden = false;
        }

        if (event.gratuito) {
          document.getElementById("evento-prezzo").textContent = "Gratuito";
        } else if (prezzoMostrato) {
          document.getElementById("evento-prezzo").textContent = formattaPrezzo(prezzoMostrato);
        }
        if (inOfferta) {
          // Pieno barrato sulla stessa riga, prima del prezzo in offerta (come la scheda).
          var prezzoEl = document.getElementById("evento-prezzo");
          prezzoEl.innerHTML = '<s class="event-card__price-pieno">' + formattaPrezzo(event.prezzoSingolo) + "</s> " + formattaPrezzo(prezzoMostrato);
          var offertaEl = document.getElementById("evento-offerta");
          var p = String(event.offertaFino).slice(0, 10).split("-");
          offertaEl.textContent = "Offerta fino al " + new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], 12)).toLocaleDateString("it-IT", { day: "numeric", month: "long", timeZone: "UTC" });
          offertaEl.hidden = false;
        }

        var prenotaEl = document.getElementById("evento-prenota");
        var postiEsauriti = event.postiDisponibili != null && event.postiDisponibili <= 0;
        if (event.stato === "annunciato") {
          // Pubblicato in anteprima, niente iscrizioni ancora aperte: al
          // posto di Prenota, si può lasciare l'email per un avviso quando
          // l'evento avrà data/luogo definitivi (richiesta utente).
          prenotaEl.textContent = "Informami quando parte →";
          prenotaEl.href = "interesse-evento.html?id=" + event.id;
        } else if (event.stato !== "aperto") {
          disabilitaBottone(prenotaEl, "Iscrizioni chiuse");
        } else if (postiEsauriti) {
          // postiInPagamento > 0: posti riservati da chi è sulla pagina
          // Stripe (30 minuti), possono tornare liberi a breve.
          disabilitaBottone(prenotaEl, event.postiInPagamento > 0 ? "In prenotazione, riprova tra 30 minuti" : "Posti esauriti");
        } else {
          prenotaEl.href = "iscrizione-evento.html?id=" + event.id;
          if (event.gratuito) prenotaEl.textContent = "Iscriviti gratis →";
        }

        // Statistiche: visita al dettaglio e clic sul vero "Prenota" (non su
        // "Informami" né sui bottoni disattivati).
        if (window.TrameAnalytics) {
          window.TrameAnalytics.visita("evento", event.id);
          prenotaEl.addEventListener("click", function () {
            if (/^iscrizione-evento\.html/.test(prenotaEl.getAttribute("href") || "")) {
              window.TrameAnalytics.clicPrenota("evento", event.id, "dettaglio");
            }
          });
        }
      })
      .catch(function (err) {
        // Pagina statica: se il backend non risponde resta il contenuto
        // già scritto, invece di un errore.
        if (preRenderizzata && !(err && err.status === 404)) {
          return;
        }
        mostraErrore(err && err.message);
      });
  });
})();
