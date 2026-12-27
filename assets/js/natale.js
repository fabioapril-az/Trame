// Pagina della campagna di Natale (natale.html). Due proposte:
//  - "socio_10": un socio attivo regala la tessera a prezzo speciale, senza
//    donazione;
//  - "Un Natale che fa bene due volte": tessera per sé (checkout soci normale
//    con campagna e voto) oppure buono regalo "natale_15", con voto per l'ente.
// Ogni regalo è un buono: chi paga riceve per email il link a buono.html,
// da stampare; chi lo riceve lo attiva su attiva-buono.html.
// Prezzi, date ed enti arrivano da GET /api/campagne/attiva: qui non c'è
// nessun prezzo scritto a mano, e il server ricalcola comunque tutto.

(function () {
  var CONSENSO_VERSIONE = "1.0"; // versione corrente di privacy.html
  var CODICE_CAMPAGNA = "natale-2026";

  var caricamentoEl = document.getElementById("natale-caricamento");
  var chiusaEl = document.getElementById("natale-chiusa");
  var proposteEl = document.getElementById("natale-proposte");
  var esitoEl = document.getElementById("natale-esito");
  var moduloRegalo = document.getElementById("modulo-regalo");
  var moduloPerMe = document.getElementById("modulo-per-me");
  var campagna = null;
  var tipoRegalo = null; // "socio_10" | "natale_15"

  function escapeHtml(value) {
    var div = document.createElement("div");
    div.textContent = value == null ? "" : String(value);
    return div.innerHTML;
  }

  function euro(valore) {
    return Number(valore).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  }

  function dataEstesa(iso, conAnno) {
    var opzioni = { day: "numeric", month: "long", timeZone: "Europe/Rome" };
    if (conAnno) opzioni.year = "numeric";
    return new Date(iso).toLocaleDateString("it-IT", opzioni);
  }

  function riempi(selettore, testo) {
    document.querySelectorAll(selettore).forEach(function (el) { el.textContent = testo; });
  }

  function nuovoRichiestaId() {
    return (window.crypto && window.crypto.randomUUID) ? window.crypto.randomUUID() : (Date.now() + "-" + Math.random());
  }

  function eta(dataNascita) {
    var oggi = new Date();
    var nascita = new Date(dataNascita);
    var anni = oggi.getFullYear() - nascita.getFullYear();
    var m = oggi.getMonth() - nascita.getMonth();
    if (m < 0 || (m === 0 && oggi.getDate() < nascita.getDate())) anni--;
    return anni;
  }

  function mostraStato(el, messaggio) {
    el.textContent = messaggio;
    el.hidden = !messaggio;
  }

  // Statistiche: visita alla pagina e provenienza degli acquisti (link con UTM
  // dai social), come per eventi e pacchetti.
  if (window.TrameAnalytics) {
    window.TrameAnalytics.visitaPaginaNatale();
  }

  function conStatistiche(payload) {
    return window.TrameAnalytics ? Object.assign(payload, window.TrameAnalytics.datiCheckout()) : payload;
  }

  // --- Ritorno da Stripe ---------------------------------------------------

  var esito = new URLSearchParams(window.location.search).get("pagamento");
  if (esito === "confermato") {
    esitoEl.innerHTML = "<h3>Grazie, pagamento ricevuto! 🎄</h3>" +
      "<p>Se hai regalato dei buoni, tra pochi minuti riceverai un'email con un link per ciascun buono: aprilo e stampalo, " +
      "oppure salvalo in PDF dal browser. Se hai fatto la tessera per te, riceverai la tessera via email.</p>" +
      "<p class=\"form-note\">Non trovi l'email? Controlla nello spam, oppure scrivici a " +
      "<a href=\"mailto:info@progettotrame.org\">info@progettotrame.org</a>.</p>";
    esitoEl.hidden = false;
  } else if (esito === "annullato") {
    esitoEl.innerHTML = "<p>Pagamento annullato: non ti è stato addebitato nulla. Puoi riprovare qui sotto.</p>";
    esitoEl.hidden = false;
  }

  // --- Campagna ------------------------------------------------------------

  function mostraChiusa(titolo, testo, conAttivazione) {
    caricamentoEl.hidden = true;
    chiusaEl.hidden = false;
    document.getElementById("natale-chiusa-titolo").textContent = titolo;
    document.getElementById("natale-chiusa-testo").textContent = testo;
    chiusaEl.querySelector("a").hidden = !conAttivazione;
    // A vendita chiusa la pagina serve solo ad attivare i buoni: niente
    // "Regala TraMe" in testa e niente secondo link "Attivalo qui" sotto il pulsante.
    document.getElementById("natale-attiva-link").hidden = true;
    if (conAttivazione) {
      document.getElementById("natale-titolo").textContent = "Hai ricevuto TraMe in regalo?";
      document.getElementById("natale-sottotitolo").textContent = "Attiva il tuo buono: è il tuo posto nella comunità, per un anno di persone ed esperienze da vivere insieme.";
    }
  }

  window.trameFetch("/api/campagne/attiva")
    .then(function (c) {
      campagna = c;
      if (!c.venditaAperta) {
        mostraChiusa(c.attivazioneAperta ? "La vendita dei buoni è chiusa" : "La campagna di Natale è terminata",
          c.attivazioneAperta
            ? "Grazie a chi ha partecipato! Se hai ricevuto un buono regalo, attivalo entro il " + dataEstesa(c.fineAttivazione, true) + "."
            : "Grazie a chi ha partecipato!",
          c.attivazioneAperta);
        return;
      }
      riempi("[data-prezzo-socio]", euro(c.prezzoBuonoSocio));
      riempi("[data-prezzo-regalo]", euro(c.prezzoBuonoRegalo));
      riempi("[data-donazione]", euro(c.donazionePerIscritto));
      riempi("[data-fine-vendita]", dataEstesa(c.fineVendita, false));
      riempi("[data-fine-attivazione]", dataEstesa(c.fineAttivazione, true));

      var entiEl = document.getElementById("natale-enti");
      entiEl.innerHTML = (c.enti || []).map(function (ente) {
        return "<li><strong>" + escapeHtml(ente.nome) + "</strong>" + (ente.descrizione ? " — " + escapeHtml(ente.descrizione) : "") + "</li>";
      }).join("");
      if (!c.pronta) {
        document.getElementById("natale-enti-attesa").hidden = false;
        document.getElementById("natale-azioni-dono").hidden = true;
      }
      ["rg-voto", "pm-voto"].forEach(function (id) {
        document.getElementById(id).innerHTML = (c.enti || []).map(function (ente) {
          return '<label class="natale-voto__scelta"><input type="radio" name="' + id + '" value="' + ente.id + '" required> ' +
            "<span><strong>" + escapeHtml(ente.nome) + "</strong>" + (ente.descrizione ? "<br><small>" + escapeHtml(ente.descrizione) + "</small>" : "") + "</span></label>";
        }).join("");
      });
      caricamentoEl.hidden = true;
      proposteEl.hidden = false;
    })
    .catch(function (err) {
      if (err && err.status === 404) {
        mostraChiusa("Nessuna campagna in corso", "Al momento non ci sono campagne attive. Torna a trovarci!", false);
      } else {
        mostraChiusa("Campagna non disponibile", (err && err.message) || "Riprova tra qualche istante.", false);
      }
    });

  // --- Apertura dei moduli -------------------------------------------------

  function apri(tipo) {
    moduloRegalo.hidden = true;
    moduloPerMe.hidden = true;
    if (tipo === "per_me") {
      aggiornaTotalePerMe();
      moduloPerMe.hidden = false;
      moduloPerMe.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    tipoRegalo = tipo;
    var socio = tipo === "socio_10";
    document.getElementById("regalo-titolo").textContent = socio ? "Regala TraMe a un amico" : "Regala TraMe — un Natale che fa bene due volte";
    document.getElementById("regalo-intro").textContent = socio
      ? "Riservato ai soci con la tessera attiva. Questo regalo non rientra nella donazione in beneficenza."
      : "Per ogni buono, " + euro(campagna.donazionePerIscritto) + " vanno all'ente che scegli tu.";
    document.getElementById("regalo-nota-socio").hidden = !socio;
    document.getElementById("rg-voto-blocco").hidden = socio;
    disegnaBuoni();
    moduloRegalo.hidden = false;
    moduloRegalo.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  document.querySelectorAll("[data-apri]").forEach(function (btn) {
    btn.addEventListener("click", function () { apri(btn.getAttribute("data-apri")); });
  });
  document.querySelectorAll("[data-chiudi]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      moduloRegalo.hidden = true;
      moduloPerMe.hidden = true;
      proposteEl.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });

  // --- Modulo buoni regalo -------------------------------------------------

  var selNumero = document.getElementById("rg-numero");
  var buoniEl = document.getElementById("rg-buoni");

  function prezzoBuono() {
    return tipoRegalo === "socio_10" ? campagna.prezzoBuonoSocio : campagna.prezzoBuonoRegalo;
  }

  // Ridisegna i blocchi destinatario tenendo quanto già scritto.
  function disegnaBuoni() {
    var precedenti = Array.prototype.map.call(buoniEl.querySelectorAll(".natale-buono"), function (b) {
      return { nome: b.querySelector(".rg-dest").value, messaggio: b.querySelector(".rg-msg").value };
    });
    var n = parseInt(selNumero.value, 10) || 1;
    var html = "";
    for (var i = 0; i < n; i++) {
      html += '<fieldset class="natale-buono"><legend>Buono ' + (i + 1) + "</legend>" +
        '<div class="form-row"><label>Nome della persona a cui lo regali</label><input type="text" class="rg-dest" required maxlength="100"></div>' +
        '<div class="form-row"><label>Messaggio sul buono (facoltativo, max 300 caratteri)</label><textarea class="rg-msg" maxlength="300" rows="3"></textarea></div>' +
        "</fieldset>";
    }
    buoniEl.innerHTML = html;
    buoniEl.querySelectorAll(".natale-buono").forEach(function (b, i) {
      if (precedenti[i]) {
        b.querySelector(".rg-dest").value = precedenti[i].nome;
        b.querySelector(".rg-msg").value = precedenti[i].messaggio;
      }
    });
    document.getElementById("rg-totale").textContent = "Totale: " + euro(prezzoBuono() * n) +
      (n > 1 ? " (" + n + " buoni da " + euro(prezzoBuono()) + ")" : "");
  }
  selNumero.addEventListener("change", disegnaBuoni);

  function votoScelto(nome) {
    var scelto = document.querySelector('input[name="' + nome + '"]:checked');
    return scelto ? parseInt(scelto.value, 10) : null;
  }

  function campiValidi(contenitore) {
    var campi = contenitore.querySelectorAll("input, select, textarea");
    for (var i = 0; i < campi.length; i++) {
      // I campi nascosti non contano: per il regalo dei soci la scelta
      // dell'ente è nascosta, e altrimenti bloccava l'invio senza dire nulla.
      if (campi[i].closest("[hidden]")) continue;
      if (!campi[i].checkValidity()) {
        campi[i].reportValidity();
        return false;
      }
    }
    return true;
  }

  function avviaPagamento(btn, statusEl, percorso, payload) {
    var testo = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Reindirizzamento al pagamento…";
    window.trameFetch(percorso, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    })
      .then(function (risposta) { window.location.href = risposta.url; })
      .catch(function (err) {
        btn.disabled = false;
        btn.textContent = testo;
        mostraStato(statusEl, err.message);
      });
  }

  moduloRegalo.addEventListener("submit", function (e) {
    e.preventDefault();
    var statusEl = document.getElementById("rg-status");
    mostraStato(statusEl, "");
    if (!campiValidi(moduloRegalo)) return;
    var voto = votoScelto("rg-voto");
    if (tipoRegalo === "natale_15" && !voto) {
      mostraStato(statusEl, "Scegli l'ente a cui destinare la donazione.");
      return;
    }
    var payload = {
      richiestaId: nuovoRichiestaId(),
      tipo: tipoRegalo,
      acquirente: {
        nome: document.getElementById("rg-nome").value.trim(),
        cognome: document.getElementById("rg-cognome").value.trim(),
        email: document.getElementById("rg-email").value.trim()
      },
      buoni: Array.prototype.map.call(buoniEl.querySelectorAll(".natale-buono"), function (b) {
        return { nomeDestinatario: b.querySelector(".rg-dest").value.trim(), messaggio: b.querySelector(".rg-msg").value.trim() || null };
      }),
      origine: window.location.origin
    };
    if (tipoRegalo === "natale_15") payload.votoEnteId = voto;
    avviaPagamento(document.getElementById("rg-paga"), statusEl, "/api/buoni/checkout-session", conStatistiche(payload));
  });

  // --- Tessera per sé --------------------------------------------------------

  function aggiornaTotalePerMe() {
    if (campagna) {
      document.getElementById("pm-totale").textContent = "Totale: " + euro(campagna.prezzoBuonoRegalo);
    }
  }

  moduloPerMe.addEventListener("submit", function (e) {
    e.preventDefault();
    var statusEl = document.getElementById("pm-status");
    mostraStato(statusEl, "");
    if (!campiValidi(moduloPerMe)) return;
    var dataNascita = document.getElementById("pm-data-nascita").value;
    if (eta(dataNascita) < 18) {
      mostraStato(statusEl, "L'iscrizione online è riservata ai maggiorenni: per i minorenni scrivici a info@progettotrame.org.");
      return;
    }
    var voto = votoScelto("pm-voto");
    if (!voto) {
      mostraStato(statusEl, "Scegli l'ente a cui destinare la donazione.");
      return;
    }
    var valore = function (id) { return document.getElementById(id).value.trim(); };
    var payload = {
      richiestaId: nuovoRichiestaId(),
      origine: window.location.origin,
      campagna: CODICE_CAMPAGNA,
      votoEnteId: voto,
      persone: [{
        nome: valore("pm-nome"),
        cognome: valore("pm-cognome"),
        email: valore("pm-email"),
        telefono: valore("pm-telefono") || null,
        dataNascita: dataNascita,
        codiceFiscale: valore("pm-cf").toUpperCase(),
        indirizzo: valore("pm-indirizzo") || null,
        citta: valore("pm-citta") || null,
        cap: valore("pm-cap") || null,
        consensoAccettato: document.getElementById("pm-consenso").checked,
        consensoVersione: CONSENSO_VERSIONE,
        consensoNewsletter: document.getElementById("pm-newsletter").checked,
        consensoFoto: document.querySelector('input[name="pm-foto"]:checked').value === "si"
      }]
    };
    avviaPagamento(document.getElementById("pm-paga"), statusEl, "/api/soci/checkout-session", conStatistiche(payload));
  });
})();
