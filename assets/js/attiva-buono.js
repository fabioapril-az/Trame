// Attivazione di un buono regalo (attiva-buono.html?codice=…), campagna di
// Natale. Chi ha ricevuto il buono inserisce i propri dati e consensi
// (GDPR: li dà la persona stessa, mai chi ha regalato) e diventa socio, o
// rinnova la tessera scaduta: POST /api/buoni/{codice}/attiva.
// Senza ?codice mostra prima un campo per scriverlo a mano.

(function () {
  var CONSENSO_VERSIONE = "1.0"; // versione corrente di privacy.html

  var cercaForm = document.getElementById("ab-cerca");
  var caricamentoEl = document.getElementById("ab-caricamento");
  var nonValidoEl = document.getElementById("ab-non-valido");
  var modulo = document.getElementById("ab-modulo");
  var esitoEl = document.getElementById("ab-esito");
  var codice = null;

  function pulisciCodice(valore) {
    return String(valore || "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  }

  function dataBreve(iso) {
    var p = String(iso).slice(0, 10).split("-");
    return p[2] + "/" + p[1] + "/" + p[0];
  }

  function dataEstesa(iso) {
    return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" });
  }

  function eta(dataNascita) {
    var oggi = new Date();
    var nascita = new Date(dataNascita);
    var anni = oggi.getFullYear() - nascita.getFullYear();
    var m = oggi.getMonth() - nascita.getMonth();
    if (m < 0 || (m === 0 && oggi.getDate() < nascita.getDate())) anni--;
    return anni;
  }

  function mostraNonValido(titolo, testo) {
    caricamentoEl.hidden = true;
    modulo.hidden = true;
    nonValidoEl.hidden = false;
    document.getElementById("ab-non-valido-titolo").textContent = titolo;
    document.getElementById("ab-non-valido-testo").textContent = testo;
  }

  function carica(valore) {
    codice = pulisciCodice(valore);
    cercaForm.hidden = true;
    nonValidoEl.hidden = true;
    caricamentoEl.hidden = false;
    window.trameFetch("/api/buoni/" + encodeURIComponent(codice))
      .then(function (b) {
        caricamentoEl.hidden = true;
        if (b.stato === "attivato") {
          return mostraNonValido("Buono già attivato", "Questo buono è già stato usato. Se pensi che sia un errore, scrivici.");
        }
        if (b.stato === "scaduto") {
          return mostraNonValido("Buono scaduto", "Il termine per attivare questo buono era il " + dataEstesa(b.scadenza) + ".");
        }
        if (b.stato === "rimborsato") {
          return mostraNonValido("Buono non più valido", "Questo buono è stato rimborsato a chi l'aveva acquistato.");
        }
        document.getElementById("ab-saluto").textContent = "Ciao " + b.nomeDestinatario + ", benvenuto in TraMe!";
        if (b.messaggio) {
          var msg = document.getElementById("ab-messaggio");
          msg.textContent = "“" + b.messaggio + "”";
          msg.hidden = false;
        }
        modulo.hidden = false;
      })
      .catch(function (err) {
        caricamentoEl.hidden = true;
        if (err && err.status === 404) {
          cercaForm.hidden = false;
          var s = document.getElementById("ab-cerca-status");
          s.textContent = "Codice non trovato: controlla di averlo scritto per intero.";
          s.hidden = false;
        } else {
          mostraNonValido("Verifica non riuscita", (err && err.message) || "Riprova tra qualche istante.");
        }
      });
  }

  var daUrl = new URLSearchParams(window.location.search).get("codice");
  if (daUrl) {
    carica(daUrl);
  } else {
    cercaForm.hidden = false;
  }

  cercaForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var campo = document.getElementById("ab-codice");
    if (pulisciCodice(campo.value).length < 20) {
      var s = document.getElementById("ab-cerca-status");
      s.textContent = "Il codice ha 20 caratteri: controlla di averlo scritto per intero.";
      s.hidden = false;
      return;
    }
    carica(campo.value);
  });

  modulo.addEventListener("submit", function (e) {
    e.preventDefault();
    var statusEl = document.getElementById("ab-status");
    statusEl.hidden = true;
    var campi = modulo.querySelectorAll("input");
    for (var i = 0; i < campi.length; i++) {
      if (!campi[i].checkValidity()) { campi[i].reportValidity(); return; }
    }
    var dataNascita = document.getElementById("ab-data-nascita").value;
    if (eta(dataNascita) < 18) {
      statusEl.textContent = "L'iscrizione online è riservata ai maggiorenni: per i minorenni scrivici a info@progettotrame.org.";
      statusEl.hidden = false;
      return;
    }
    var valore = function (id) { return document.getElementById(id).value.trim(); };
    var payload = {
      nome: valore("ab-nome"),
      cognome: valore("ab-cognome"),
      email: valore("ab-email"),
      telefono: valore("ab-telefono") || null,
      dataNascita: dataNascita,
      codiceFiscale: valore("ab-cf").toUpperCase(),
      indirizzo: valore("ab-indirizzo") || null,
      citta: valore("ab-citta") || null,
      cap: valore("ab-cap") || null,
      consensoAccettato: document.getElementById("ab-consenso").checked,
      consensoVersione: CONSENSO_VERSIONE,
      consensoNewsletter: document.getElementById("ab-newsletter").checked,
      consensoFoto: document.querySelector('input[name="ab-foto"]:checked').value === "si"
    };
    var btn = document.getElementById("ab-attiva");
    btn.disabled = true;
    btn.textContent = "Attivazione in corso…";
    window.trameFetch("/api/buoni/" + encodeURIComponent(codice) + "/attiva", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    })
      .then(function (r) {
        modulo.hidden = true;
        esitoEl.innerHTML = "<h3>" + (r.esito === "rinnovo" ? "Tessera rinnovata! 🎉" : "Benvenuto in TraMe! 🎉") + "</h3>" +
          "<p>La tua tessera n. <strong>" + r.numeroTessera + "</strong> è valida fino al <strong>" + dataBreve(r.dataScadenza) + "</strong>. " +
          "Tra pochi minuti la riceverai anche via email.</p>" +
          '<p><a href="eventi.html" class="btn btn--primary">Scopri gli eventi →</a></p>';
        esitoEl.hidden = false;
        esitoEl.scrollIntoView({ behavior: "smooth", block: "start" });
      })
      .catch(function (err) {
        btn.disabled = false;
        btn.textContent = "Attiva la tessera";
        statusEl.textContent = err.message;
        statusEl.hidden = false;
      });
  });
})();
