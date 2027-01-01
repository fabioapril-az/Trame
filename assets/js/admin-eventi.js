// Gestione eventi (admin.html, sezione "Eventi"). Login condiviso con il
// resto della pagina (Impostazioni) — vedi admin-auth.js per il widget di
// login/logout e la visibilità della sezione riservata: qui ci si limita a
// caricare i dati quando window.trameAuthUiReady si risolve e a mostrare
// gli errori che l'API restituisce (403 compreso). Serve comunque un ruolo
// Azure AD App Roles (Presidente/Admin) sulla App Registration "Trame
// Backoffice" usata anche dal Libro Soci, verificato dall'API .NET a ogni
// chiamata.

(function () {
  var stato = { eventoCorrenteId: null, eventoCorrentePacchettoId: null };

  function apiFetchAuth(path, options) {
    options = options || {};
    return window.trameAuth.getToken().then(function (token) {
      options.headers = Object.assign({}, options.headers, { Authorization: "Bearer " + token });
      return window.trameFetch(path, options);
    });
  }

  function formattaData(isoDate) {
    if (!isoDate) return "—";
    var parti = isoDate.split("-");
    return parti[2] + "/" + parti[1] + "/" + parti[0];
  }

  function escapeHtml(value) {
    var div = document.createElement("div");
    div.textContent = value == null ? "" : String(value);
    return div.innerHTML;
  }

  function mostraMessaggio(el, testo, isErrore) {
    el.textContent = testo;
    el.hidden = false;
    el.style.color = isErrore ? "var(--color-terracotta, #b5533c)" : "inherit";
  }

  // --- Editor rich text (Descrizione/TestoDettaglio) ---
  // Fabio ha scelto un editor di testo libero (Quill) invece di un
  // componente strutturato ad hoc — coordinato con la sessione sul sito
  // pubblico, che sanitizza in lettura (DOMPurify) prima di mostrare
  // l'HTML sulle pagine pubbliche. Qui si sanitizza allo stesso modo
  // quando si ricarica il contenuto per la modifica: un account
  // Presidente/Admin compromesso non deve poter eseguire script anche
  // nel browser di un altro operatore che apre "Modifica evento".
  var TOOLBAR_BASE = [["bold", "italic"], [{ color: [] }], [{ align: [] }], [{ list: "ordered" }, { list: "bullet" }]];
  var TOOLBAR_CON_IMMAGINE = TOOLBAR_BASE.concat([["image"]]);
  var quillEditors = {};

  // Il formato "image" di Quill è di base a blocco: va sempre a riga
  // propria, indipendentemente da quanto è piccola — non basta
  // ridimensionarla per poterci scrivere testo a fianco (stesso difetto
  // segnalato su Talenti, corretto qui allo stesso modo). Variante inline
  // (stesso tag <img> in salvataggio: sul sito pubblico events.js non
  // cambia nulla, legge solo il tag), usata al posto di quella di base nel
  // gestore sotto. Classe ES6 perché le classi Blot di Quill sono ES6 a
  // loro volta: non si possono estendere con costruttori/prototype "a
  // mano" di ES5 (chiamarle senza "new" lancia un errore).
  var EmbedBlot = Quill.import("blots/embed");
  class ImmagineInline extends EmbedBlot {
    static create(url) {
      var node = super.create(url);
      node.setAttribute("src", url);
      node.setAttribute("alt", "");
      return node;
    }
    static value(node) {
      return node.getAttribute("src");
    }
  }
  ImmagineInline.blotName = "immagineInline";
  ImmagineInline.tagName = "IMG";
  Quill.register(ImmagineInline);

  function inizializzaEditor(id, conImmagine) {
    var quill = new Quill("#" + id + "-editor", {
      theme: "snow",
      modules: { toolbar: conImmagine ? TOOLBAR_CON_IMMAGINE : TOOLBAR_BASE }
    });
    if (conImmagine) {
      registraGestoreImmagineInline(quill);
      registraRidimensionamentoImmagini(quill);
    }
    quillEditors[id] = quill;
  }

  // Il bottone immagine è disponibile solo negli editor di "Modifica
  // evento" (serve un eventoId per l'endpoint di upload): in "Nuovo
  // evento" la toolbar non lo include affatto.
  inizializzaEditor("ev-descrizione", false);
  inizializzaEditor("ev-testo-dettaglio", false);
  inizializzaEditor("mod-ev-descrizione", true);
  inizializzaEditor("mod-ev-testo-dettaglio", true);
  // Niente immagini qui, solo grassetto/elenchi: non serve un evento già
  // salvato per usarlo (a differenza di descrizione/testoDettaglio sopra).
  inizializzaEditor("ev-condizioni-cancellazione", false);
  inizializzaEditor("mod-ev-condizioni-cancellazione", false);

  function contenutoQuill(quill) {
    return quill.getText().trim() === "" ? null : quill.root.innerHTML;
  }

  // Compatibilità con gli eventi creati prima dell'editor rich text: se il
  // valore salvato non contiene già tag HTML, è testo semplice (con
  // eventuali "\n" a separare i paragrafi) — lo si converte invece di
  // mostrarlo appiattito su una riga sola (stesso criterio adottato lato
  // sito pubblico, nessuna migrazione dati).
  function sembraHtml(testo) {
    return /<[a-z][\s\S]*>/i.test(testo);
  }

  function testoSempliceInHtml(testo) {
    return testo.split(/\n{2,}/).map(function (paragrafo) {
      return "<p>" + escapeHtml(paragrafo).replace(/\n/g, "<br>") + "</p>";
    }).join("");
  }

  function impostaContenutoQuill(quill, valore) {
    if (!valore) {
      quill.setText("");
      return;
    }
    var html = sembraHtml(valore) ? valore : testoSempliceInHtml(valore);
    quill.root.innerHTML = DOMPurify.sanitize(html);
  }

  function registraGestoreImmagineInline(quill) {
    quill.getModule("toolbar").addHandler("image", function () {
      if (!stato.eventoCorrenteId) {
        window.alert("Salva prima l'evento per poter inserire immagini nel testo.");
        return;
      }
      var input = document.createElement("input");
      input.type = "file";
      input.accept = "image/jpeg,image/png,image/webp";
      input.onchange = function () {
        if (!input.files || !input.files[0]) return;
        var range = quill.getSelection(true);
        ridimensionaImmagine(input.files[0], 1600, 0.8)
          .then(function (blob) {
            var formData = new FormData();
            formData.append("file", blob, "immagine.jpg");
            return apiFetchAuth("/api/eventi/" + stato.eventoCorrenteId + "/immagini-contenuto", {
              method: "POST",
              body: formData
            });
          })
          .then(function (result) {
            quill.insertEmbed(range.index, "immagineInline", result.url, "user");
            quill.setSelection(range.index + 1);
            // Senza una larghezza propria, l'immagine occupa tutta la riga
            // (nessuno spazio per il testo a fianco) e non c'è modo di
            // rimpicciolirla — stesso difetto segnalato su Talenti, corretto
            // qui allo stesso modo. Dimensione di partenza contenuta, che si
            // può cambiare subito cliccandoci sopra (vedi
            // registraRidimensionamentoImmagini).
            var img = quill.root.querySelector('img[src="' + result.url + '"]');
            if (img) {
              img.style.width = "120px";
              img.style.height = "auto";
            }
          })
          .catch(function (err) { window.alert(err.message); });
      };
      input.click();
    });
  }

  // Clic su un'immagine già inserita nel testo → un piccolo popup per
  // impostarne la dimensione esatta (mm, cm o px). Altezza sempre
  // proporzionale alla larghezza, per non deformare un logo. Nessun modulo
  // Quill in più: qui si legge/scrive quill.root.innerHTML direttamente (non
  // il formato Delta di Quill), quindi uno style scritto a mano sull'<img>
  // resta nel testo salvato esattamente come un grassetto o un colore scelti
  // dalla toolbar.
  function registraRidimensionamentoImmagini(quill) {
    quill.root.addEventListener("click", function (e) {
      if (e.target.tagName !== "IMG") return;
      var img = e.target;
      var attuale = img.style.width || Math.round(img.getBoundingClientRect().width) + "px";
      var valore = window.prompt(
        "Larghezza dell'immagine (es. 5mm, 1cm, 40px). L'altezza si adatta da sola, senza deformarla.",
        attuale
      );
      if (valore === null) return; // Annullato: nessuna modifica.
      valore = valore.trim();
      if (!valore) {
        img.style.width = "";
        img.style.height = "";
        return;
      }
      img.style.width = valore;
      img.style.height = "auto";
    });
  }

  // Promise, non un evento: si "ricorda" di essersi già risolta anche se il
  // login si completa prima che questo script (ultimo in ordine di
  // caricamento) sia stato eseguito — con un CustomEvent sparato una sola
  // volta, in quel caso l'elenco restava vuoto finché non si premeva
  // manualmente "Aggiorna elenco" (bug reale segnalato dall'utente).
  window.trameAuthUiReady.then(caricaEventi);

  // --- Eventi ---

  // Il form "Nuovo evento" resta nascosto finché non serve (segnalato
  // dall'utente: prima stava sempre espanso sopra la tabella) — il
  // pulsante vive nella toolbar di "Tutti gli eventi", accanto ad
  // "Aggiorna elenco".
  document.getElementById("btn-mostra-nuovo-evento").addEventListener("click", function () {
    var pannello = document.getElementById("pannello-nuovo-evento");
    pannello.hidden = !pannello.hidden;
    if (!pannello.hidden) {
      pannello.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });

  document.getElementById("btn-annulla-nuovo-evento").addEventListener("click", function () {
    document.getElementById("pannello-nuovo-evento").hidden = true;
  });

  document.getElementById("btn-crea-evento").addEventListener("click", function () {
    var payload = leggiCampiEvento("ev-");
    if (mancaPrezzo(payload)) {
      mostraMessaggio(document.getElementById("crea-evento-status"),
        "Per aprire le iscrizioni inserisci il prezzo a persona, oppure scegli un evento gratuito.", true);
      return;
    }
    var fileImmagine = document.getElementById("ev-immagine-file").files[0];
    apiFetchAuth("/api/eventi", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    })
      .then(function (creato) {
        // L'immagine si carica solo su un evento che esiste: subito dopo la
        // creazione, con lo stesso endpoint di "Modifica".
        if (!fileImmagine || !creato || !creato.id) return { immagine: false };
        return ridimensionaImmagine(fileImmagine, 1600, 0.8)
          .then(function (blob) {
            var formData = new FormData();
            formData.append("file", blob, "evento.jpg");
            return apiFetchAuth("/api/eventi/" + creato.id + "/immagine", { method: "POST", body: formData });
          })
          .then(function () { return { immagine: true }; }, function (err) { return { immagine: false, errore: err.message }; });
      })
      .then(function (esito) {
        mostraMessaggio(document.getElementById("crea-evento-status"),
          esito.errore ? "Evento creato, ma l'immagine non è stata caricata (" + esito.errore + "): caricala da \"Modifica\"." : "Evento creato.",
          Boolean(esito.errore));
        caricaEventi();
      })
      .catch(function (err) { mostraMessaggio(document.getElementById("crea-evento-status"), err.message, true); });
  });

  function numeroODiNull(id) {
    var v = document.getElementById(id).value;
    return v === "" ? null : parseFloat(v);
  }

  function leggiCampiEvento(prefix) {
    var quotaIscrizione = document.getElementById(prefix + "quota-iscrizione").value;
    var posti = document.getElementById(prefix + "posti").value;
    var prezzoSingolo = document.getElementById(prefix + "prezzo-singolo").value;
    var prezzoGruppo = document.getElementById(prefix + "prezzo-gruppo").value;
    var prezzoAperitivo = document.getElementById(prefix + "prezzo-aperitivo").value;
    return {
      titolo: document.getElementById(prefix + "titolo").value.trim(),
      sottotitolo: document.getElementById(prefix + "sottotitolo").value.trim() || null,
      descrizione: contenutoQuill(quillEditors[prefix + "descrizione"]),
      testoDettaglio: contenutoQuill(quillEditors[prefix + "testo-dettaglio"]),
      dataEvento: document.getElementById(prefix + "data").value || null,
      ora: document.getElementById(prefix + "ora").value || null,
      luogo: document.getElementById(prefix + "luogo").value.trim() || null,
      notaEvento: document.getElementById(prefix + "nota").value.trim() || null,
      categoria: document.getElementById(prefix + "categoria").value || null,
      categoriaSecondaria: document.getElementById(prefix + "categoria-secondaria").value || null,
      // Un solo prezzo in admin: quello mostrato sulla scheda (quotaEvento)
      // è sempre uguale a quello pagato (prezzoSingolo), così non possono
      // più divergere.
      quotaEvento: prezzoSingolo ? parseFloat(prezzoSingolo) : null,
      quotaIscrizioneInclusa: quotaIscrizione ? parseFloat(quotaIscrizione) : null,
      postiMax: posti ? parseInt(posti, 10) : null,
      scadenzaIscrizione: document.getElementById(prefix + "scadenza-iscrizione").value || null,
      instagramUrl: document.getElementById(prefix + "instagram").value.trim() || null,
      facebookUrl: document.getElementById(prefix + "facebook").value.trim() || null,
      galleryUrl: document.getElementById(prefix + "galleria").value.trim() || null,
      stato: document.getElementById(prefix + "stato").value,
      apertoNonSoci: document.getElementById(prefix + "aperto-non-soci").checked,
      gratuito: document.getElementById(prefix + "gratuito").checked,
      dettagliAttivi: document.getElementById(prefix + "dettagli-attivi").checked,
      // Le vecchie "modalità di partecipazione" non si usano più (tolte con
      // il modulo di iscrizione senza pagamento, 2026-11-14).
      opzioniPartecipazione: [],
      prezzoSingolo: prezzoSingolo ? parseFloat(prezzoSingolo) : null,
      prezzoGruppoPersona: prezzoGruppo ? parseFloat(prezzoGruppo) : null,
      prezzoSingoloOfferta: numeroODiNull(prefix + "prezzo-singolo-offerta"),
      prezzoGruppoPersonaOfferta: numeroODiNull(prefix + "prezzo-gruppo-offerta"),
      offertaFino: document.getElementById(prefix + "offerta-fino").value || null,
      prezzoAperitivoPersona: prezzoAperitivo ? parseFloat(prezzoAperitivo) : null,
      pagamentoOnlineAttivo: document.getElementById(prefix + "pagamento-online-attivo").checked,
      condizioniCancellazione: contenutoQuill(quillEditors[prefix + "condizioni-cancellazione"])
    };
  }

  // Ci si iscrive solo pagando con i prezzi Singolo/Gruppo/Aperitivo (il
  // vecchio modulo senza prezzi è stato tolto il 2026-11-14): un evento
  // aperto alle iscrizioni deve averne almeno uno. Bozze e annunciati no.
  // Un evento gratuito non ha prezzi (il backend li rifiuta): per lui la regola non vale.
  function mancaPrezzo(payload) {
    var haPrezzi = payload.prezzoSingolo != null || payload.prezzoGruppoPersona != null || payload.prezzoAperitivoPersona != null;
    return payload.stato === "aperto" && !haPrezzi && !payload.gratuito;
  }

  // Con "Evento gratuito" spuntato i campi dei prezzi si svuotano e si
  // disattivano: il backend rifiuta un evento gratuito con prezzi.
  var CAMPI_PREZZO = ["quota", "prezzo-singolo", "prezzo-gruppo", "prezzo-aperitivo", "prezzo-singolo-offerta", "prezzo-gruppo-offerta", "offerta-fino"];
  function aggiornaCampiGratuito(prefix) {
    var gratuito = document.getElementById(prefix + "gratuito").checked;
    CAMPI_PREZZO.forEach(function (campo) {
      var el = document.getElementById(prefix + campo);
      if (!el) return;
      if (gratuito) el.value = "";
      el.disabled = gratuito;
    });
  }
  // --- Modulo evento a blocchi (dicembre 2026) ---
  // "Tipo di evento" e "Stato" sono scelte a riquadri: sotto restano le
  // caselle gratuito/aperto-non-soci e il select dello stato, nascosti, che
  // leggiCampiEvento legge come prima.
  var TIPI = {
    soci: { gratuito: false, aperto: false },
    tutti: { gratuito: false, aperto: true },
    "gratis-tutti": { gratuito: true, aperto: true },
    "gratis-soci": { gratuito: true, aperto: false }
  };
  var immagineAnteprima = { "ev-": null, "mod-ev-": null };
  var quotaTesseraAnteprima = 15;
  window.trameFetch("/api/impostazioni")
    .then(function (imp) { if (imp && imp.quotaIscrizioneSoci != null) quotaTesseraAnteprima = Number(imp.quotaIscrizioneSoci); })
    .catch(function () { /* l'anteprima resta con 15 € */ });

  function applicaTipo(prefix) {
    var scelta = document.querySelector('input[name="' + prefix + 'tipo"]:checked');
    var tipo = TIPI[scelta ? scelta.value : "soci"];
    document.getElementById(prefix + "gratuito").checked = tipo.gratuito;
    document.getElementById(prefix + "aperto-non-soci").checked = tipo.aperto;
    document.getElementById(prefix + "prezzi").hidden = tipo.gratuito;
    document.getElementById(prefix + "gratis-nota").hidden = !tipo.gratuito;
    aggiornaCampiGratuito(prefix);
  }

  function impostaSceltaDaCampi(prefix) {
    var gratuito = document.getElementById(prefix + "gratuito").checked;
    var aperto = document.getElementById(prefix + "aperto-non-soci").checked;
    var valore = gratuito ? (aperto ? "gratis-tutti" : "gratis-soci") : (aperto ? "tutti" : "soci");
    document.querySelector('input[name="' + prefix + 'tipo"][value="' + valore + '"]').checked = true;
    var stato = document.getElementById(prefix + "stato").value || "bozza";
    document.querySelector('input[name="' + prefix + 'stato-scelta"][value="' + stato + '"]').checked = true;
    applicaTipo(prefix);
  }

  var ETICHETTE_ANTEPRIMA = {
    yoga: "Yoga", fotografia: "Fotografia", pasticceria: "Pasticceria", canto: "Canto", ballo: "Ballo",
    teatro: "Teatro", disegno: "Disegno", "trekking-urbano": "Itinerari urbani", viaggi: "Viaggi"
  };
  var ICONE_ANTEPRIMA = { yoga: "🧘", fotografia: "📷", pasticceria: "🧁", canto: "🎤", ballo: "💃", teatro: "🎭", disegno: "🎨", "trekking-urbano": "🥾", viaggi: "🧳" };

  function euroAnteprima(n) {
    return Number(n).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  }

  // Stessa struttura della scheda pubblica (events.js): solo per vedere
  // come apparirà, non salva nulla.
  function aggiornaAnteprimaScheda(prefix) {
    var box = document.getElementById(prefix + "anteprima");
    if (!box) return;
    function v(id) { return document.getElementById(prefix + id).value; }
    var gratuito = document.getElementById(prefix + "gratuito").checked;
    var aperto = document.getElementById(prefix + "aperto-non-soci").checked;
    var stato = v("stato");
    var cat = v("categoria"), cat2 = v("categoria-secondaria");
    var etichetta = [cat && ETICHETTE_ANTEPRIMA[cat], cat2 && cat2 !== cat && ETICHETTE_ANTEPRIMA[cat2]].filter(Boolean).join(" · ");
    var data = v("data");
    var meta = ["<span>🗓️ " + (data ? data.split("-").reverse().join("/") : "Data da definire") + "</span>"];
    if (v("ora")) meta.push("<span>🕐 " + escapeHtml(v("ora")) + "</span>");
    meta.push('<span class="event-card__meta-luogo">📍 ' + escapeHtml(v("luogo") || "Da definire") + "</span>");
    if (v("nota")) meta.push("<span>📝 " + escapeHtml(v("nota")) + "</span>");

    var prezzo = parseFloat(v("prezzo-singolo")), offerta = parseFloat(v("prezzo-singolo-offerta")), fino = v("offerta-fino");
    var oggi = new Date().toISOString().slice(0, 10);
    var inOfferta = !gratuito && !isNaN(offerta) && fino && fino >= oggi && offerta < prezzo;
    var mostrato = inOfferta ? offerta : prezzo;
    var prezzoHtml = gratuito ? "Gratuito" : (isNaN(prezzo) ? "" : (inOfferta ? '<s class="event-card__price-pieno">' + euroAnteprima(prezzo) + "</s> " : "") + euroAnteprima(mostrato));
    var nota;
    if (aperto) {
      nota = "<p class=\"event-card__nota-iscrizione\">Se vuoi, durante l'iscrizione puoi anche associarti a TraMe.</p>";
    } else if (gratuito || isNaN(mostrato)) {
      nota = "<p class=\"event-card__nota-iscrizione\">Non sei ancora socio? Ti associ durante l'iscrizione" +
        (gratuito ? ": paghi solo la tessera da " + euroAnteprima(quotaTesseraAnteprima) + "." : ".") + "</p>";
    } else {
      nota = "<p class=\"event-card__nota-iscrizione\">Non sei ancora socio? Ti associ durante la prenotazione.</p>" +
        '<p class="event-card__nota-iscrizione event-card__nota-iscrizione--prezzo"><span>La prima volta, tessera da ' +
        euroAnteprima(quotaTesseraAnteprima) + " inclusa</span><strong>" + euroAnteprima(mostrato + quotaTesseraAnteprima) + "</strong></p>";
    }
    var pulsante = stato === "annunciato" ? '<span class="btn btn--primary btn--small">Informami quando parte →</span>'
      : stato === "aperto" ? '<span class="btn btn--primary btn--small">' + (gratuito ? "Iscriviti gratis →" : "Prenota →") + "</span>"
      : '<span class="btn btn--outline btn--small" style="opacity:.6;">Iscrizioni chiuse</span>';
    var url = immagineAnteprima[prefix];
    var media = url ? '<img src="' + escapeHtml(url) + '" alt="" class="event-card__image">'
      : '<span class="event-card__media-icon" aria-hidden="true">' + (ICONE_ANTEPRIMA[cat] || "🗓️") + "</span>";
    var avviso = stato === "bozza" || stato === "annullato"
      ? '<p class="form-note" style="margin:0 0 10px;">Con lo stato "' + (stato === "bozza" ? "Bozza" : "Annullato") + '" la scheda non si vede sul sito.</p>' : "";
    var quill = quillEditors[prefix + "descrizione"];
    var descrizione = quill ? quill.root.innerHTML : "";
    var div = document.createElement("div");
    div.innerHTML = descrizione;
    div.querySelectorAll("script, iframe, object, embed").forEach(function (n) { n.remove(); });
    div.querySelectorAll("*").forEach(function (n) {
      Array.prototype.slice.call(n.attributes).forEach(function (a) { if (/^on/i.test(a.name)) n.removeAttribute(a.name); });
    });

    box.innerHTML = avviso +
      '<article class="event-card"><div class="event-card__media">' + media +
      (etichetta ? '<span class="event-card__badge">' + escapeHtml(etichetta) + "</span>" : "") +
      (stato === "annunciato" ? '<span class="event-card__badge event-card__badge--stato">Prossimamente</span>' : "") +
      (inOfferta ? '<span class="event-card__badge event-card__badge--offerta">Offerta fino al ' +
        new Date(fino + "T12:00:00").toLocaleDateString("it-IT", { day: "numeric", month: "long" }) + "</span>" : "") +
      '</div><div class="event-card__body">' +
      '<h3 class="event-card__title">' + escapeHtml(v("titolo") || "Titolo dell'evento") + "</h3>" +
      '<p class="event-card__subtitle">' + escapeHtml(v("sottotitolo")) + "</p>" +
      '<p class="event-card__meta">' + meta.join("") + "</p>" +
      '<div class="event-card__desc">' + div.innerHTML + "</div>" +
      (document.getElementById(prefix + "dettagli-attivi").checked ? '<span class="event-card__details-link">Dettagli →</span>' : "") +
      '<div class="event-card__footer"><span class="event-card__price-block"><span class="event-card__price">' + prezzoHtml + "</span>" +
      '<span class="event-card__price-socio">' + (aperto ? "Aperto a tutti" : "Riservato ai soci") + "</span></span>" +
      '<div class="event-card__actions">' + pulsante + "</div></div>" +
      '<div class="event-card__note">' + nota + "</div></div></article>";

    document.querySelectorAll('[data-conta^="' + prefix + '"]').forEach(function (el) {
      var campo = document.getElementById(el.getAttribute("data-conta"));
      if (!campo) return;
      var n = campo.value.length, max = Number(el.getAttribute("data-max"));
      el.textContent = n + " / " + max;
      el.classList.toggle("ae-contatore--oltre", n > max);
    });
  }

  ["ev-", "mod-ev-"].forEach(function (prefix) {
    document.querySelectorAll('input[name="' + prefix + 'tipo"]').forEach(function (r) {
      r.addEventListener("change", function () { applicaTipo(prefix); aggiornaAnteprimaScheda(prefix); });
    });
    document.querySelectorAll('input[name="' + prefix + 'stato-scelta"]').forEach(function (r) {
      r.addEventListener("change", function () {
        document.getElementById(prefix + "stato").value = r.value;
        aggiornaAnteprimaScheda(prefix);
      });
    });
    var pannello = document.getElementById(prefix === "ev-" ? "pannello-nuovo-evento" : "evento-dettaglio");
    pannello.addEventListener("input", function () { aggiornaAnteprimaScheda(prefix); });
    pannello.addEventListener("change", function () { aggiornaAnteprimaScheda(prefix); });
    var quill = quillEditors[prefix + "descrizione"];
    if (quill) quill.on("text-change", function () { aggiornaAnteprimaScheda(prefix); });
  });

  document.getElementById("ev-immagine-file").addEventListener("change", function () {
    var f = this.files && this.files[0];
    immagineAnteprima["ev-"] = f ? URL.createObjectURL(f) : null;
    aggiornaAnteprimaScheda("ev-");
  });
  document.getElementById("mod-ev-immagine-file").addEventListener("change", function () {
    var f = this.files && this.files[0];
    if (f) { immagineAnteprima["mod-ev-"] = URL.createObjectURL(f); aggiornaAnteprimaScheda("mod-ev-"); }
  });

  impostaSceltaDaCampi("ev-");
  aggiornaAnteprimaScheda("ev-");

  var STATO_EVENTO_LABELS = {
    bozza: "Bozza", annunciato: "Annunciato", aperto: "Aperto", chiuso: "Chiuso", annullato: "Annullato"
  };

  // Stesse etichette delle option del select categoria (vedi admin.html) e
  // di events.js sul sito pubblico — qui mancava del tutto: la tabella
  // mostrava il valore grezzo salvato nel database (es. "trekking-urbano"),
  // mai tradotto. Il pannello Modifica non ne risentiva perché un <select>
  // mostra già il testo dell'opzione corrispondente al value, non il value
  // stesso (segnalato dall'utente dopo la rinomina della categoria).
  var CATEGORY_LABELS = {
    yoga: "Yoga", fotografia: "Fotografia", pasticceria: "Pasticceria", canto: "Canto",
    ballo: "Ballo", teatro: "Teatro", disegno: "Disegno",
    "trekking-urbano": "Itinerari urbani", viaggi: "Viaggi"
  };

  function caricaEventi() {
    var filtroStato = document.getElementById("ev-filtro-stato").value;
    var query = filtroStato ? "?stato=" + encodeURIComponent(filtroStato) : "";
    apiFetchAuth("/api/eventi" + query)
      .then(function (eventi) {
        var tbody = document.getElementById("eventi-tabella-body");
        tbody.innerHTML = "";
        document.getElementById("eventi-empty").hidden = eventi.length > 0;
        eventi.forEach(function (ev) {
          var tr = document.createElement("tr");
          tr.innerHTML =
            // Un sotto-evento di un pacchetto resta un evento gestibile come
            // sempre (posti, iscritti, pagamenti), ma non deve sembrare una
            // riga scollegata — da qui non si capirebbe altrimenti che fa
            // parte di "Itinerario in due tappe" insieme a un'altra riga.
            "<td>" + escapeHtml(ev.titolo) +
            (ev.pacchettoNome ? '<br><small class="form-note" style="margin:0;">fa parte di: ' + escapeHtml(ev.pacchettoNome) + "</small>" : "") +
            "</td>" +
            "<td>" + formattaData(ev.dataEvento) + (ev.ora ? " · " + escapeHtml(ev.ora) : "") + "</td>" +
            "<td>" + escapeHtml(ev.categoria ? (CATEGORY_LABELS[ev.categoria] || ev.categoria) + (ev.categoriaSecondaria ? " · " + (CATEGORY_LABELS[ev.categoriaSecondaria] || ev.categoriaSecondaria) : "") : "—") + "</td>" +
            '<td><span class="status-badge status-badge--' + escapeHtml(ev.stato) + '">' +
            escapeHtml(STATO_EVENTO_LABELS[ev.stato] || ev.stato) + "</span></td>" +
            "<td>" + (ev.postiMax ? ev.postiDisponibili + " / " + ev.postiMax : "illimitati") + "</td>" +
            '<td>' +
            '<button type="button" class="btn btn--outline btn--small" data-action="modifica">Modifica</button> ' +
            '<button type="button" class="btn btn--outline btn--small" data-action="iscritti">Iscritti</button> ' +
            '<a class="btn btn--outline btn--small" href="appello.html?id=' + encodeURIComponent(ev.id) + '">Appello</a> ' +
            '<button type="button" class="btn btn--outline btn--small" data-action="interessati">Interessati</button> ' +
            '<button type="button" class="btn btn--outline btn--small" data-action="elimina">Elimina</button>' +
            '</td>';
          tr.querySelector('[data-action="modifica"]').addEventListener("click", function () { apriModificaEvento(ev); });
          tr.querySelector('[data-action="iscritti"]').addEventListener("click", function () { mostraIscrittiDiretti(ev); });
          tr.querySelector('[data-action="interessati"]').addEventListener("click", function () { mostraInteressatiDiretti(ev); });
          tr.querySelector('[data-action="elimina"]').addEventListener("click", function () { eliminaEvento(ev); });
          tbody.appendChild(tr);
        });
      })
      .catch(function (err) { window.alert(err.message); });
  }

  document.getElementById("btn-carica-eventi").addEventListener("click", caricaEventi);

  function apriModificaEvento(evento) {
    stato.eventoCorrenteId = evento.id;
    stato.eventoCorrenteTitolo = evento.titolo;
    // Serve per il bottone "Rimborsa pacchetto" sulle righe iscritti
    // generate da un acquisto pacchetto: l'URL di rimborso usa l'id del
    // pacchetto (il genitore), non quello di questo sotto-evento.
    stato.eventoCorrentePacchettoId = evento.pacchettoEventoId || null;
    document.getElementById("mod-ev-titolo").value = evento.titolo;
    document.getElementById("mod-ev-sottotitolo").value = evento.sottotitolo || "";
    impostaContenutoQuill(quillEditors["mod-ev-descrizione"], evento.descrizione);
    impostaContenutoQuill(quillEditors["mod-ev-testo-dettaglio"], evento.testoDettaglio);
    document.getElementById("mod-ev-data").value = evento.dataEvento;
    document.getElementById("mod-ev-ora").value = evento.ora || "";
    document.getElementById("mod-ev-luogo").value = evento.luogo || "";
    document.getElementById("mod-ev-nota").value = evento.notaEvento || "";
    document.getElementById("mod-ev-categoria").value = evento.categoria || "";
    document.getElementById("mod-ev-categoria-secondaria").value = evento.categoriaSecondaria || "";
    document.getElementById("mod-ev-quota").value = evento.quotaEvento || "";
    document.getElementById("mod-ev-quota-iscrizione").value = evento.quotaIscrizioneInclusa || "";
    impostaContenutoQuill(quillEditors["mod-ev-condizioni-cancellazione"], evento.condizioniCancellazione);
    document.getElementById("mod-ev-posti").value = evento.postiMax || "";
    document.getElementById("mod-ev-scadenza-iscrizione").value = evento.scadenzaIscrizione || "";
    document.getElementById("mod-ev-instagram").value = evento.instagramUrl || "";
    document.getElementById("mod-ev-facebook").value = evento.facebookUrl || "";
    document.getElementById("mod-ev-galleria").value = evento.galleryUrl || "";
    document.getElementById("mod-ev-aperto-non-soci").checked = Boolean(evento.apertoNonSoci);
    document.getElementById("mod-ev-gratuito").checked = Boolean(evento.gratuito);
    document.getElementById("mod-ev-dettagli-attivi").checked = Boolean(evento.dettagliAttivi);
    // Eventi vecchi con la sola "Quota evento": il prezzo a persona parte da lì.
    var prezzoPersona = evento.prezzoSingolo != null ? evento.prezzoSingolo : evento.quotaEvento;
    document.getElementById("mod-ev-prezzo-singolo").value = prezzoPersona != null ? prezzoPersona : "";
    document.getElementById("mod-ev-prezzo-gruppo").value = evento.prezzoGruppoPersona != null ? evento.prezzoGruppoPersona : "";
    document.getElementById("mod-ev-prezzo-singolo-offerta").value = evento.prezzoSingoloOfferta != null ? evento.prezzoSingoloOfferta : "";
    document.getElementById("mod-ev-prezzo-gruppo-offerta").value = evento.prezzoGruppoPersonaOfferta != null ? evento.prezzoGruppoPersonaOfferta : "";
    document.getElementById("mod-ev-offerta-fino").value = evento.offertaFino ? String(evento.offertaFino).slice(0, 10) : "";
    document.getElementById("mod-ev-prezzo-aperitivo").value = evento.prezzoAperitivoPersona != null ? evento.prezzoAperitivoPersona : "";
    document.getElementById("mod-ev-offerta-box").open = evento.prezzoSingoloOfferta != null || evento.prezzoGruppoPersonaOfferta != null || Boolean(evento.offertaFino);
    // Assente sugli eventi creati prima di questo campo: di default attivo,
    // coerente con "prima non esisteva l'alternativa, Stripe era l'unica via".
    document.getElementById("mod-ev-pagamento-online-attivo").checked = evento.pagamentoOnlineAttivo !== false;
    document.getElementById("mod-ev-stato").value = evento.stato;
    impostaSceltaDaCampi("mod-ev-");
    immagineAnteprima["mod-ev-"] = evento.immagineUrl || null;
    aggiornaAnteprimaScheda("mod-ev-");
    document.getElementById("evento-posti-info").textContent = evento.postiMax
      ? "Posti disponibili: " + evento.postiDisponibili + " / " + evento.postiMax
      : "Nessun limite di posti impostato.";
    aggiornaAnteprimaImmagine(evento.immagineUrl);
    document.getElementById("mod-ev-immagine-file").value = "";
    document.getElementById("immagine-evento-status").hidden = true;
    document.getElementById("evento-dettaglio").hidden = false;
    document.getElementById("evento-dettaglio").scrollIntoView({ behavior: "smooth", block: "start" });
    document.getElementById("iscritti-tabella").hidden = true;
    document.getElementById("modifica-evento-status").hidden = true;
  }

  // Chiude il pannello "Modifica evento" senza salvare (nessuna richiesta
  // API): segnalato dall'utente come mancante, a differenza del pannello
  // "Nuovo evento" che ha già "Annulla" — stesso comportamento, chiude
  // anche l'elenco iscritti se aperto sotto lo stesso evento.
  document.getElementById("btn-chiudi-evento").addEventListener("click", function () {
    document.getElementById("evento-dettaglio").hidden = true;
    document.getElementById("iscritti-tabella").hidden = true;
  });

  function aggiornaAnteprimaImmagine(url) {
    immagineAnteprima["mod-ev-"] = url || null;
    aggiornaAnteprimaScheda("mod-ev-");
    var img = document.getElementById("mod-ev-immagine-anteprima");
    if (url) {
      img.src = url;
      img.hidden = false;
    } else {
      img.hidden = true;
      img.removeAttribute("src");
    }
  }

  document.getElementById("btn-salva-evento").addEventListener("click", function () {
    var payload = leggiCampiEvento("mod-ev-");
    if (mancaPrezzo(payload)) {
      mostraMessaggio(document.getElementById("modifica-evento-status"),
        "Per aprire le iscrizioni inserisci il prezzo a persona, oppure scegli un evento gratuito.", true);
      return;
    }
    apiFetchAuth("/api/eventi/" + stato.eventoCorrenteId, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    })
      .then(function () {
        mostraMessaggio(document.getElementById("modifica-evento-status"), "Modifiche salvate.", false);
        caricaEventi();
      })
      .catch(function (err) { mostraMessaggio(document.getElementById("modifica-evento-status"), err.message, true); });
  });

  var STATO_ISCRIZIONE_LABELS = {
    confermata: "Confermata", in_attesa: "In attesa pagamento", annullata: "Annullata",
    rimborso_richiesto: "Rimborso richiesto", rimborsato: "Rimborsato",
    in_attesa_pagamento_manuale: "In attesa pagamento manuale"
  };
  // "bonifico" e "contante" non arrivano da Stripe ma da un pagamento
  // registrato a mano dalla segreteria: mancavano qui (c'erano solo nella
  // pagina Pagamenti), quindi si sarebbero visti grezzi in questa tabella.
  var METODO_PAGAMENTO_LABELS = {
    card: "Carta", paypal: "PayPal", klarna: "Klarna", satispay: "Satispay",
    amazon_pay: "Amazon Pay", link: "Link", apple_pay: "Apple Pay", google_pay: "Google Pay",
    bonifico: "Bonifico", contante: "Contante",
    // "carta" (manuale, es. POS fisico) è distinto da "card" (Stripe).
    carta: "Carta", altro: "Altro"
  };
  // Il valore a DB è "non_socio": senza etichetta la colonna Tipo mostrava
  // l'underscore così com'era (segnalato dall'utente su uno screenshot).
  var TIPO_ISCRIZIONE_LABELS = { socio: "Socio", socio_attivo: "Socio", non_socio: "Non socio" };

  function caricaIscritti(eventoId) {
    return apiFetchAuth("/api/eventi/" + eventoId + "/iscritti")
      .then(function (iscritti) {
        var tbody = document.getElementById("iscritti-tabella-body");
        tbody.innerHTML = "";
        iscritti.forEach(function (i) {
          var tr = document.createElement("tr");
          // nomeIscrizione/cognomeIscrizione: solo per chi si è iscritto al
          // solo evento senza essere socio (il nome di un socio vive già in
          // anagrafica, non viene richiesto di nuovo — vedi iscrizione-evento.js).
          // Eccezione: la riga "aggiunta aperitivo" (persone extra non
          // nominali) ha nomeIscrizione valorizzato dal backend con lo
          // stesso testo di opzionePartecipazioneNome (es. "Aperitivo") solo
          // come placeholder — non è un nome vero, non va mostrato come tale
          // (la Modalità già lo indica).
          var placeholderAperitivo = i.nomeIscrizione && i.nomeIscrizione === i.opzionePartecipazioneNome && !i.cognomeIscrizione;
          var nomeCompleto = (!placeholderAperitivo && (i.nomeIscrizione || i.cognomeIscrizione))
            ? ((i.nomeIscrizione || "") + " " + (i.cognomeIscrizione || "")).trim()
            : null;
          var emailCella = nomeCompleto
            ? escapeHtml(nomeCompleto) + "<br><small>" + escapeHtml(i.emailIscrizione) + "</small>"
            : escapeHtml(i.emailIscrizione);
          tr.innerHTML =
            "<td>" + escapeHtml(stato.eventoCorrenteTitolo || "—") + "</td>" +
            "<td>" + emailCella + "</td>" +
            "<td>" + escapeHtml(TIPO_ISCRIZIONE_LABELS[i.tipoIscrizione] || i.tipoIscrizione) + "</td>" +
            "<td>" + (i.numeroPersone || 1) + "</td>" +
            "<td>" + escapeHtml(i.opzionePartecipazioneNome || "—") + "</td>" +
            "<td>" + escapeHtml(STATO_ISCRIZIONE_LABELS[i.stato] || i.stato) + "</td>" +
            // importoDovuto (backend migrazione 041): quanto deve chi si è
            // iscritto senza pagamento online. Non è un incasso: diventa
            // importoPagato solo con "Registra pagamento".
            "<td>" + (i.importoPagato != null
              ? i.importoPagato + " €"
              : (i.importoDovuto != null ? "<small>da pagare " + i.importoDovuto + " €</small>" : "—")) + "</td>" +
            "<td>" + escapeHtml(METODO_PAGAMENTO_LABELS[i.metodoPagamento] || i.metodoPagamento || "—") + "</td>" +
            "<td>" + escapeHtml(i.allergieNote || "—") + "</td>" +
            "<td>" + formattaData(i.dataIscrizione) + "</td>" +
            '<td><button type="button" class="btn btn--outline btn--small" data-action="annulla">Annulla</button> ' +
            '<button type="button" class="btn btn--outline btn--small" data-action="elimina">Elimina</button>' +
            (i.stato === "confermata"
              ? (i.checkoutPacchettoId
                // Un acquisto pacchetto può coprire più date e più persone
                // in un solo pagamento: il rimborso è unico sull'intero
                // acquisto (tutte le righe collegate, anche sulle altre
                // date), non riga per riga — stesso principio del gruppo.
                ? ' <button type="button" class="btn btn--outline btn--small" data-action="rimborsa-pacchetto">Rimborsa pacchetto</button>'
                : (i.checkoutEventoId
                  // Un solo pagamento Stripe può generare più righe (gruppo,
                  // o singolo+aperitivo): il rimborso è unico sul pagamento,
                  // quindi va applicato a tutte insieme in un click, non riga
                  // per riga (rischio di lasciarne indietro qualcuna).
                  ? ' <button type="button" class="btn btn--outline btn--small" data-action="rimborsa-gruppo">Rimborsa gruppo</button>'
                  : ' <button type="button" class="btn btn--outline btn--small" data-action="rimborsa">Segna come rimborsato</button>'))
              : "") +
            (i.stato === "in_attesa_pagamento_manuale" ? ' <button type="button" class="btn btn--primary btn--small" data-action="conferma-manuale">Conferma pagamento ricevuto</button>' : "") +
            // Solo sulle righe senza checkout (Stripe evento o Stripe
            // pacchetto). Su una riga pagata online l'importo e il metodo
            // veri sono quelli del checkout, che hanno la precedenza in
            // lettura: scrivere qui un valore a mano non cambierebbe nulla
            // di visibile, cioè sarebbe un bottone che finge di funzionare.
            // Un errore su un pagamento online si rimedia col rimborso, non
            // riscrivendo l'importo.
            (!i.checkoutEventoId && !i.checkoutPacchettoId
              ? ' <button type="button" class="btn btn--outline btn--small" data-action="pagamento">' +
                (i.metodoPagamento ? "Correggi pagamento" : "Registra pagamento") + "</button>"
              : "") +
            '</td>';
          tr.querySelector('[data-action="annulla"]').addEventListener("click", function () { annullaIscrizione(i.id); });
          tr.querySelector('[data-action="elimina"]').addEventListener("click", function () { eliminaIscrizione(i.id); });
          var btnRimborsa = tr.querySelector('[data-action="rimborsa"]');
          if (btnRimborsa) {
            btnRimborsa.addEventListener("click", function () { segnaIscrizioneRimborsata(i.id); });
          }
          var btnRimborsaGruppo = tr.querySelector('[data-action="rimborsa-gruppo"]');
          if (btnRimborsaGruppo) {
            btnRimborsaGruppo.addEventListener("click", function () { segnaGruppoRimborsato(i.checkoutEventoId); });
          }
          var btnRimborsaPacchetto = tr.querySelector('[data-action="rimborsa-pacchetto"]');
          if (btnRimborsaPacchetto) {
            btnRimborsaPacchetto.addEventListener("click", function () { segnaPacchettoRimborsato(i.checkoutPacchettoId); });
          }
          var btnConfermaManuale = tr.querySelector('[data-action="conferma-manuale"]');
          if (btnConfermaManuale) {
            btnConfermaManuale.addEventListener("click", function () { confermaPagamentoManuale(i.id); });
          }
          var btnPagamento = tr.querySelector('[data-action="pagamento"]');
          if (btnPagamento) {
            btnPagamento.addEventListener("click", function () { apriPagamentoIscrizione(i, nomeCompleto); });
          }
          tbody.appendChild(tr);
        });
        document.getElementById("iscritti-tabella").hidden = false;
        document.getElementById("riquadro-adegua-contatore").hidden = false;
        document.getElementById("adegua-contatore-status").hidden = true;
      })
      .catch(function (err) { window.alert(err.message); });
  }

  // Caso non comune: una persona si era iscritta a questo evento da
  // non-socia (o come socia, il backend lo capisce da sé) ed è socia oggi —
  // il contatore che decide lo sconto sui prossimi eventi è fissato al
  // momento dell'iscrizione e non si aggiorna da solo dopo. Alza il
  // contatore a 1 per chi vi ha partecipato ed è socio ora, senza mai
  // abbassarlo: non tocca importi già incassati.
  document.getElementById("btn-adegua-contatore").addEventListener("click", function () {
    var statusEl = document.getElementById("adegua-contatore-status");
    if (!window.confirm(
      "Contare questo evento come \"primo evento\" per lo sconto, per tutti i soci di oggi che vi hanno " +
      "partecipato? Non tocca nessun pagamento già incassato: alza solo il contatore usato per lo sconto sui " +
      "prossimi eventi, e solo per chi ce l'ha più basso."
    )) {
      return;
    }
    statusEl.hidden = true;
    apiFetchAuth("/api/eventi/" + stato.eventoCorrenteId + "/adegua-contatore-partecipanti", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ valoreMinimo: 1 })
    })
      .then(function (risultato) {
        var modificati = risultato.filter(function (r) { return r.modificato; });
        var testo = modificati.length
          ? "Contatore aggiornato per " + modificati.length + " soci: " +
            modificati.map(function (r) { return r.email + " (" + r.valorePrima + " → " + r.valoreDopo + ")"; }).join(", ")
          : "Nessuna modifica: tutti i soci che hanno partecipato a questo evento avevano già il contatore a 1 o più.";
        mostraMessaggio(statusEl, testo, false);
      })
      .catch(function (err) { mostraMessaggio(statusEl, messaggioErrorePagamento(err), true); });
  });

  // Il rimborso vero si fa dal Dashboard Stripe (payment_intent_id non
  // mostrato qui ma disponibile lato backend): questa azione registra solo
  // che è avvenuto, nessun automatismo — stesso pattern validato in Fase 1.
  // Usata solo per iscrizioni senza checkoutEventoId (non-Stripe, es. vecchio
  // wizard o pagamento manuale): per quelle Stripe vedi segnaGruppoRimborsato.
  function segnaIscrizioneRimborsata(iscrizioneId) {
    if (!window.confirm("Segnare questa iscrizione come rimborsata? Il rimborso vero va fatto prima dal Dashboard Stripe.")) {
      return;
    }
    apiFetchAuth("/api/eventi/" + stato.eventoCorrenteId + "/iscritti/" + iscrizioneId + "/rimborsato", { method: "POST" })
      .then(function () { caricaIscritti(stato.eventoCorrenteId); })
      .catch(function (err) { window.alert(err.message); });
  }

  // Un checkout Stripe (Gruppo, o Singolo+Aperitivo) genera più righe
  // collegate dallo stesso checkoutEventoId: il rimborso vero è unico sul
  // pagamento, quindi questa azione segna TUTTE le righe ancora "confermata"
  // di quel checkout in una sola chiamata (il backend fa la transazione).
  function segnaGruppoRimborsato(checkoutEventoId) {
    if (!window.confirm("Segnare come rimborsato l'intero gruppo collegato a questo pagamento? Il rimborso vero va fatto prima dal Dashboard Stripe.")) {
      return;
    }
    apiFetchAuth("/api/eventi/" + stato.eventoCorrenteId + "/checkout/" + checkoutEventoId + "/rimborsato", { method: "POST" })
      .then(function () { caricaIscritti(stato.eventoCorrenteId); })
      .catch(function (err) { window.alert(err.message); });
  }

  // Un acquisto pacchetto può coprire più date e più persone in un solo
  // pagamento: il rimborso è unico sull'intero acquisto, quindi segna anche
  // le righe sulle ALTRE date collegate, non solo quella che si sta
  // guardando qui — il backend scala il contatore sconto una volta per ogni
  // data pagata da ciascun socio coinvolto.
  function segnaPacchettoRimborsato(checkoutPacchettoId) {
    if (!window.confirm("Segnare come rimborsato l'intero acquisto pacchetto? Riguarda anche le altre date collegate, non solo questa. Il rimborso vero va fatto prima dal Dashboard Stripe.")) {
      return;
    }
    apiFetchAuth("/api/pacchetti-eventi/" + stato.eventoCorrentePacchettoId + "/checkout/" + checkoutPacchettoId + "/rimborsato", { method: "POST" })
      .then(function () { caricaIscritti(stato.eventoCorrenteId); })
      .catch(function (err) { window.alert(err.message); });
  }

  // Evento con "Pagamento online" disattivato (vedi checkbox in Modifica
  // evento): l'iscritto risulta "in attesa pagamento manuale" finché la
  // segreteria non incassa a parte (es. PayPal diretto) e conferma qui.
  function confermaPagamentoManuale(iscrizioneId) {
    if (!window.confirm("Confermare che il pagamento per questa iscrizione è stato ricevuto?")) {
      return;
    }
    apiFetchAuth("/api/eventi/" + stato.eventoCorrenteId + "/iscritti/" + iscrizioneId + "/conferma-pagamento-manuale", { method: "POST" })
      .then(function () { caricaIscritti(stato.eventoCorrenteId); })
      .catch(function (err) { window.alert(err.message); });
  }

  // --- Pagamento di una singola iscrizione (registrazione o correzione) ---

  // I quattro metodi che il server accetta per un incasso registrato a mano,
  // cioè quelli nella tendina del pannello. I valori Stripe (card, link,
  // apple_pay…) restano fuori: li scrive Stripe e il vincolo sul database li
  // rifiuta qui. Serve per non pre-selezionare un valore che il salvataggio
  // farebbe poi respingere.
  var METODI_MANUALI = ["contante", "bonifico", "satispay", "paypal"];

  // Il 403 qui non è un problema del dato ma un permesso che manca: chi
  // registra incassi deve avere il ruolo che il backend richiede per
  // scrivere soldi. Il messaggio generico manderebbe a cercare l'errore nei
  // campi compilati.
  function messaggioErrorePagamento(err) {
    if (err.status === 403) {
      return "Non hai il permesso di registrare pagamenti: serve il ruolo che autorizza la gestione degli incassi.";
    }
    return err.message;
  }

  function apriPagamentoIscrizione(iscrizione, nomeCompleto) {
    stato.pagamentoIscrizioneId = iscrizione.id;
    document.getElementById("pag-isc-label").textContent =
      "Iscrizione di " + (nomeCompleto || iscrizione.emailIscrizione) +
      " — " + (iscrizione.numeroPersone || 1) + (iscrizione.numeroPersone > 1 ? " persone" : " persona") +
      (iscrizione.importoPagato != null
        ? " — importo attuale " + iscrizione.importoPagato + " €"
        : (iscrizione.importoDovuto != null ? " — da pagare " + iscrizione.importoDovuto + " €" : " — nessun importo registrato"));
    document.getElementById("pag-isc-data").value = new Date().toISOString().slice(0, 10);
    document.getElementById("pag-isc-metodo").value =
      METODI_MANUALI.indexOf(iscrizione.metodoPagamento) !== -1 ? iscrizione.metodoPagamento : "";
    // Precompilato con quanto dovuto, se non c'è ancora un importo pagato.
    document.getElementById("pag-isc-importo").value =
      iscrizione.importoPagato != null ? iscrizione.importoPagato
        : (iscrizione.importoDovuto != null ? iscrizione.importoDovuto : "");
    document.getElementById("pag-isc-riferimento").value = "";
    document.getElementById("pagamento-iscrizione-status").hidden = true;
    document.getElementById("pannello-pagamento-iscrizione").hidden = false;
    document.getElementById("pannello-pagamento-iscrizione").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  document.getElementById("btn-annulla-pagamento-iscrizione").addEventListener("click", function () {
    document.getElementById("pannello-pagamento-iscrizione").hidden = true;
  });

  document.getElementById("btn-salva-pagamento-iscrizione").addEventListener("click", function () {
    var statusEl = document.getElementById("pagamento-iscrizione-status");
    var metodo = document.getElementById("pag-isc-metodo").value;
    var data = document.getElementById("pag-isc-data").value;
    var importoVal = document.getElementById("pag-isc-importo").value;

    // Tutti e tre obbligatori lato server: controllati anche qui perché un
    // campo dimenticato torni come "manca questo" sul posto. Sull'importo si
    // controlla la stringa vuota e non il valore, perché 0 è valido.
    if (!metodo) { mostraMessaggio(statusEl, "Scegli il metodo di pagamento.", true); return; }
    if (!data) { mostraMessaggio(statusEl, "Indica la data dell'incasso.", true); return; }
    if (importoVal === "") { mostraMessaggio(statusEl, "Indica l'importo (0 se l'ingresso è gratuito).", true); return; }

    var payload = {
      metodoPagamento: metodo,
      importoPagato: parseFloat(importoVal),
      dataPagamento: data,
      riferimentoPagamento: document.getElementById("pag-isc-riferimento").value.trim() || null
    };
    apiFetchAuth("/api/eventi/" + stato.eventoCorrenteId + "/iscritti/" + stato.pagamentoIscrizioneId + "/pagamento", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    })
      .then(function () {
        document.getElementById("pannello-pagamento-iscrizione").hidden = true;
        caricaIscritti(stato.eventoCorrenteId);
      })
      .catch(function (err) { mostraMessaggio(statusEl, messaggioErrorePagamento(err), true); });
  });

  document.getElementById("btn-vedi-iscritti").addEventListener("click", function () {
    caricaIscritti(stato.eventoCorrenteId);
  });

  // Scorciatoia dalla riga della tabella eventi: mostra direttamente
  // l'elenco iscritti senza dover prima aprire "Modifica" (segnalato
  // dall'utente come poco raggiungibile).
  function mostraIscrittiDiretti(evento) {
    stato.eventoCorrenteId = evento.id;
    stato.eventoCorrenteTitolo = evento.titolo;
    stato.eventoCorrentePacchettoId = evento.pacchettoEventoId || null;
    document.getElementById("evento-dettaglio").hidden = true;
    caricaIscritti(evento.id).then(function () {
      document.getElementById("iscritti-tabella").scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  // Chi ha lasciato l'email su "Informami quando partirà" (eventi in stato
  // Annunciato, senza data/dettagli definitivi ancora) — solo consultazione,
  // nessuna azione: la segreteria notifica a mano quando l'evento si
  // concretizza.
  function caricaInteressati(eventoId) {
    return apiFetchAuth("/api/eventi/" + eventoId + "/interessati")
      .then(function (interessati) {
        var tbody = document.getElementById("interessati-tabella-body");
        tbody.innerHTML = "";
        interessati.forEach(function (i) {
          var tr = document.createElement("tr");
          tr.innerHTML =
            "<td>" + escapeHtml(i.email) + "</td>" +
            "<td>" + (i.consensoNewsletter ? "Sì" : "No") + "</td>" +
            "<td>" + escapeHtml(i.data || "—") + "</td>";
          tbody.appendChild(tr);
        });
        document.getElementById("interessati-empty").hidden = interessati.length > 0;
        document.getElementById("interessati-tabella").hidden = false;
      })
      .catch(function (err) { window.alert(err.message); });
  }

  function mostraInteressatiDiretti(evento) {
    document.getElementById("evento-dettaglio").hidden = true;
    caricaInteressati(evento.id).then(function () {
      document.getElementById("interessati-tabella").scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function eliminaEvento(evento) {
    var messaggio = 'Eliminare definitivamente l\'evento "' + evento.titolo + '"? ' +
      'L\'operazione non è reversibile: se ci sono già iscritti, vengono eliminati anche loro.';
    if (!window.confirm(messaggio)) {
      return;
    }
    apiFetchAuth("/api/eventi/" + evento.id, { method: "DELETE" })
      .then(function () { caricaEventi(); })
      .catch(function (err) { window.alert(err.message); });
  }

  // Ridimensiona/comprime l'immagine lato client prima dell'invio (lato
  // massimo ~1600px, JPEG qualità ~80%): una foto da telefono può pesare
  // diversi MB a piena risoluzione, così si evitano sia upload lenti sia
  // pagine pubbliche pesanti, senza bisogno di elaborazione lato server
  // (coordinato con la sessione sul sito pubblico).
  function ridimensionaImmagine(file, latoMassimo, qualita) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var scala = Math.min(1, latoMassimo / Math.max(img.width, img.height));
        var larghezza = Math.round(img.width * scala);
        var altezza = Math.round(img.height * scala);
        var canvas = document.createElement("canvas");
        canvas.width = larghezza;
        canvas.height = altezza;
        canvas.getContext("2d").drawImage(img, 0, 0, larghezza, altezza);
        canvas.toBlob(function (blob) {
          if (!blob) {
            reject(new Error("Impossibile elaborare l'immagine."));
            return;
          }
          resolve(blob);
        }, "image/jpeg", qualita);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("File immagine non valido."));
      };
      img.src = url;
    });
  }

  document.getElementById("btn-carica-immagine").addEventListener("click", function () {
    var input = document.getElementById("mod-ev-immagine-file");
    var status = document.getElementById("immagine-evento-status");
    status.hidden = true;
    if (!input.files || !input.files[0]) {
      mostraMessaggio(status, "Seleziona prima un file immagine.", true);
      return;
    }

    ridimensionaImmagine(input.files[0], 1600, 0.8)
      .then(function (blob) {
        var formData = new FormData();
        formData.append("file", blob, "evento.jpg");
        return apiFetchAuth("/api/eventi/" + stato.eventoCorrenteId + "/immagine", {
          method: "POST",
          body: formData
        });
      })
      .then(function (evento) {
        mostraMessaggio(status, "Immagine caricata.", false);
        aggiornaAnteprimaImmagine(evento.immagineUrl);
        caricaEventi();
      })
      .catch(function (err) { mostraMessaggio(status, err.message, true); });
  });

  document.getElementById("btn-rimuovi-immagine").addEventListener("click", function () {
    var status = document.getElementById("immagine-evento-status");
    apiFetchAuth("/api/eventi/" + stato.eventoCorrenteId + "/immagine", { method: "DELETE" })
      .then(function (evento) {
        mostraMessaggio(status, "Immagine rimossa.", false);
        aggiornaAnteprimaImmagine(evento.immagineUrl);
        document.getElementById("mod-ev-immagine-file").value = "";
        caricaEventi();
      })
      .catch(function (err) { mostraMessaggio(status, err.message, true); });
  });

  function annullaIscrizione(iscrizioneId) {
    var vuoleRimborso = window.confirm("Registrare anche una richiesta di rimborso per questa iscrizione?");
    var note = vuoleRimborso ? (window.prompt("Note sul rimborso (facoltativo):") || null) : null;
    apiFetchAuth("/api/eventi/" + stato.eventoCorrenteId + "/annulla-iscrizione?iscrizioneId=" + iscrizioneId, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ richiediRimborso: vuoleRimborso, noteRimborso: note })
    })
      .then(function () { document.getElementById("btn-vedi-iscritti").click(); })
      .catch(function (err) { window.alert(err.message); });
  }

  // Eliminazione vera (non annullamento): la riga sparisce, non solo il suo
  // stato — pensata per ripulire iscrizioni di prova (segnalato dall'utente:
  // "Annulla" lascia comunque la riga visibile, con decine di test accumulati
  // nella tabella).
  function eliminaIscrizione(iscrizioneId) {
    if (!window.confirm("Eliminare definitivamente questa iscrizione? L'operazione non è reversibile.")) {
      return;
    }
    apiFetchAuth("/api/eventi/" + stato.eventoCorrenteId + "/iscritti/" + iscrizioneId, { method: "DELETE" })
      .then(function () { caricaIscritti(stato.eventoCorrenteId); })
      .catch(function (err) { window.alert(err.message); });
  }
})();
