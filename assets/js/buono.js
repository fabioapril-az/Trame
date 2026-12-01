// Buono regalo da stampare (buono.html?codice=…): il link arriva via email
// a chi ha comprato il buono (campagna di Natale). Legge GET
// /api/buoni/{codice}: nome del destinatario, messaggio, scadenza e stato,
// mai i dati di chi l'ha comprato. Il QR porta ad attiva-buono.html con il
// codice già inserito. Si stampa su A4 orizzontale da piegare a metà (vedi
// @media print in style.css).

(function () {
  var codice = (new URLSearchParams(window.location.search).get("codice") || "").trim();
  var caricamentoEl = document.getElementById("buono-caricamento");
  var erroreEl = document.getElementById("buono-errore");

  function mostraErrore(titolo, testo) {
    caricamentoEl.hidden = true;
    erroreEl.hidden = false;
    document.getElementById("buono-errore-titolo").textContent = titolo;
    if (testo) document.getElementById("buono-errore-testo").textContent = testo;
  }

  // 20 caratteri in gruppi da 5: più facile da ricopiare a mano.
  function codiceLeggibile(valore) {
    var pulito = String(valore || "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
    return pulito.replace(/(.{5})(?=.)/g, "$1-");
  }

  function dataEstesa(iso) {
    return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" });
  }

  if (!codice) {
    mostraErrore("Manca il codice del buono", "Apri il link completo ricevuto via email.");
    return;
  }

  window.trameFetch("/api/buoni/" + encodeURIComponent(codice))
    .then(function (b) {
      caricamentoEl.hidden = true;
      var linkAttiva = "attiva-buono.html?codice=" + encodeURIComponent(b.codice);
      document.getElementById("buono-nome").textContent = b.nomeDestinatario;
      if (b.messaggio) {
        var msg = document.getElementById("buono-messaggio");
        msg.textContent = "“" + b.messaggio + "”";
        msg.hidden = false;
      }
      document.getElementById("buono-dono").hidden = b.tipo !== "natale_15";
      document.getElementById("buono-codice").textContent = codiceLeggibile(b.codice);
      document.getElementById("buono-scadenza").textContent = dataEstesa(b.scadenza);
      document.getElementById("buono-attiva-link").href = linkAttiva;

      if (window.qrcode) {
        var qr = window.qrcode(0, "M");
        qr.addData(window.location.origin + "/" + linkAttiva);
        qr.make();
        document.getElementById("buono-qr").innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
      }

      var stati = {
        pagato: "",
        attivato: "Questo buono è già stato attivato: la tessera è stata emessa.",
        scaduto: "Questo buono è scaduto: non si può più attivare.",
        rimborsato: "Questo buono è stato rimborsato e non è più valido."
      };
      var statoEl = document.getElementById("buono-stato");
      statoEl.textContent = stati[b.stato] || "";
      statoEl.hidden = !stati[b.stato];
      document.getElementById("buono-attiva-link").hidden = b.stato !== "pagato";
      document.getElementById("buono-strumenti").hidden = false;
      document.getElementById("buono").hidden = false;
      document.getElementById("buono").classList.toggle("buono--non-valido", b.stato !== "pagato");
    })
    .catch(function (err) {
      if (err && err.status === 404) {
        mostraErrore("Buono non trovato", "Controlla di aver aperto il link completo ricevuto via email. Se il problema resta, scrivici a info@progettotrame.org.");
      } else {
        mostraErrore("Buono non disponibile", (err && err.message) || "Riprova tra qualche istante.");
      }
    });

  document.getElementById("buono-stampa").addEventListener("click", function () { window.print(); });
})();
