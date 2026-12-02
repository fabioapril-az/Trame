// Pagina admin della campagna di Natale (admin-natale.html): riepilogo della
// donazione (GET /api/campagne/{id}/riepilogo, ruolo VistaSoci), elenco dei
// buoni regalo (GET /api/buoni) e "Segna rimborsato" / "Annulla rimborso"
// su un buono non ancora attivato (ruolo GestioneSoci). I numeri li calcola il
// backend: qui solo visualizzazione.

(function () {
  var authGateNote = document.getElementById("auth-gate-note");
  var areaRiservata = document.getElementById("area-riservata");
  var userLabel = document.getElementById("auth-user-label");
  var btnLogin = document.getElementById("btn-login");
  var btnLogout = document.getElementById("btn-logout");
  var statusEl = document.getElementById("nt-status");
  var campagnaId = null;

  var TIPI = { socio_10: "Regalo socio", natale_15: "Regalo con donazione" };
  var NOMI_SORGENTI = {
    facebook_ads: "Facebook Ads", instagram_ads: "Instagram Ads", altre_campagne: "Altre campagne",
    facebook_organico: "Facebook organico", instagram_organico: "Instagram organico",
    meta_non_distinguibile: "Facebook o Instagram (non distinguibile)", google: "Google",
    altre_sorgenti: "Altri siti", diretto_o_non_identificato: "Diretto o non identificato", non_registrata: "Non registrata"
  };
  var STATI = { pagato: "Da attivare", attivato: "Attivato", scaduto: "Scaduto", rimborsato: "Rimborsato" };

  function apiFetchAuth(path, options) {
    options = options || {};
    return window.trameAuth.getToken().then(function (token) {
      options.headers = Object.assign({}, options.headers, { Authorization: "Bearer " + token });
      return window.trameFetch(path, options);
    });
  }

  function escapeHtml(value) {
    var div = document.createElement("div");
    div.textContent = value == null ? "" : String(value);
    return div.innerHTML;
  }

  function euro(v) {
    return v == null ? "—" : Number(v).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  }

  function data(iso, conOra) {
    if (!iso) return "—";
    var opzioni = { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Rome" };
    if (conOra) { opzioni.hour = "2-digit"; opzioni.minute = "2-digit"; }
    return new Date(iso).toLocaleString("it-IT", opzioni);
  }

  function codiceLeggibile(c) {
    return String(c || "").replace(/(.{5})(?=.)/g, "$1-");
  }

  function mostraStato(testo) {
    statusEl.textContent = testo || "";
    statusEl.hidden = !testo;
  }

  function refreshUi() {
    var account = window.trameAuth.getAccount();
    if (!account) {
      authGateNote.hidden = false;
      areaRiservata.hidden = true;
      btnLogin.hidden = false;
      btnLogout.hidden = true;
      userLabel.textContent = "Non collegato";
      return;
    }
    authGateNote.hidden = true;
    areaRiservata.hidden = false;
    btnLogin.hidden = true;
    btnLogout.hidden = false;
    userLabel.textContent = account.name || account.username;
    caricaTutto();
  }

  btnLogin.addEventListener("click", function () {
    window.trameAuth.login().catch(function (err) {
      authGateNote.textContent = "Accesso non riuscito: " + err.message;
    });
  });
  btnLogout.addEventListener("click", function () {
    window.trameAuth.logout().then(function () { window.location.reload(); });
  });
  window.trameAuth.ready.then(refreshUi);

  function caricaTutto() {
    mostraStato("");
    window.trameFetch("/api/campagne/attiva")
      .then(function (c) {
        campagnaId = c.id;
        return caricaRiepilogo();
      })
      .catch(function (err) {
        if (err && err.status === 404) {
          mostraStato("Nessuna campagna in corso: il riepilogo non è disponibile. L'elenco dei buoni resta qui sotto.");
        } else {
          mostraStato(err.message);
        }
      });
    caricaBuoni();
  }

  function caricaRiepilogo() {
    return apiFetchAuth("/api/campagne/" + campagnaId + "/riepilogo").then(function (r) {
      document.getElementById("nt-pannello-riepilogo").hidden = false;
      document.getElementById("nt-periodo").textContent = r.campagna.nome + ": dal " + data(r.campagna.inizio) + " al " + data(r.campagna.fineVendita) + ".";
      var voci = [
        { etichetta: "Da donare", valore: euro(r.totaleDonazione), nota: r.iscrittiPerDonazione + " × " + euro(r.donazionePerIscritto) },
        { etichetta: "Nuovi soci", valore: r.nuoviSoci, nota: "da qualunque canale" },
        { etichetta: "Buoni 15 € pagati", valore: r.buoniRegaloPagati, nota: "attivati " + r.buoniRegalo.attivati + " · rimborsati " + r.buoniRegalo.rimborsati },
        { etichetta: "Buoni 10 € (soci)", valore: r.buoniSocio.pagati, nota: "attivati " + r.buoniSocio.attivati + " · senza donazione" }
      ];
      document.getElementById("nt-kpi").innerHTML = voci.map(function (v) {
        return '<div class="an-kpi__tile"><span class="an-kpi__etichetta">' + escapeHtml(v.etichetta) + "</span>" +
          '<span class="an-kpi__valore">' + escapeHtml(v.valore) + "</span>" +
          '<span class="an-kpi__nota">' + escapeHtml(v.nota) + "</span></div>";
      }).join("");
      var voti = (r.voti || []).slice().sort(function (a, b) { return b.voti - a.voti; });
      var totale = voti.reduce(function (s, v) { return s + v.voti; }, 0);
      document.getElementById("nt-voti").innerHTML = voti.length
        ? '<table class="admin-table"><thead><tr><th>Ente</th><th>Voti</th><th>Quota</th></tr></thead><tbody>' +
          voti.map(function (v) {
            return "<tr><td>" + escapeHtml(v.nome) + "</td><td>" + v.voti + "</td><td>" + (totale ? Math.round(v.voti / totale * 100) + "%" : "—") + "</td></tr>";
          }).join("") + "</tbody></table>"
        : '<p class="form-note">Nessun voto ancora.</p>';
      disegnaProvenienza(r.perSorgente);
    });
  }

  // Tabella per canale e campagna UTM (backend: riepilogo.perSorgente). Se il
  // campo non c'è ancora (backend precedente) il pannello resta nascosto.
  function disegnaProvenienza(righe) {
    var pannello = document.getElementById("nt-pannello-provenienza");
    if (!righe) { pannello.hidden = true; return; }
    pannello.hidden = false;
    document.getElementById("nt-provenienza").innerHTML = righe.length
      ? '<table class="admin-table"><thead><tr><th>Provenienza</th><th>Campagna</th><th>Visite</th><th>Avvii di pagamento</th><th>Acquisti</th><th>Importo</th></tr></thead><tbody>' +
        righe.map(function (s) {
          return "<tr><td>" + escapeHtml(NOMI_SORGENTI[s.sorgente] || s.sorgente) + "</td><td>" + escapeHtml(s.campagna || "—") + "</td><td>" +
            (s.visitePagina || 0) + "</td><td>" + (s.avviiPagamento || 0) + "</td><td>" + (s.acquisti || 0) + "</td><td>" + euro(s.importo || 0) + "</td></tr>";
        }).join("") + "</tbody></table>"
      : '<p class="form-note">Nessuna visita registrata ancora.</p>';
  }

  function caricaBuoni() {
    var parametri = [];
    var tipo = document.getElementById("nt-tipo").value;
    var stato = document.getElementById("nt-stato").value;
    if (tipo) parametri.push("tipo=" + encodeURIComponent(tipo));
    if (stato) parametri.push("stato=" + encodeURIComponent(stato));
    var contenitore = document.getElementById("nt-buoni");
    contenitore.innerHTML = '<p class="form-note">Caricamento…</p>';
    apiFetchAuth("/api/buoni" + (parametri.length ? "?" + parametri.join("&") : ""))
      .then(function (buoni) {
        if (!buoni.length) {
          contenitore.innerHTML = '<p class="form-note">Nessun buono.</p>';
          return;
        }
        contenitore.innerHTML = '<table class="admin-table"><thead><tr>' +
          "<th>Codice</th><th>Tipo</th><th>Per</th><th>Acquistato da</th><th>Importo</th><th>Pagato</th><th>Voto</th><th>Stato</th><th></th>" +
          "</tr></thead><tbody>" + buoni.map(function (b) {
            var azione = "";
            if (b.stato === "pagato" || b.stato === "scaduto") {
              azione = '<button type="button" class="btn btn--outline btn--small" data-rimborsa="' + b.id + '">Segna rimborsato</button>';
            } else if (b.stato === "rimborsato") {
              azione = '<button type="button" class="btn btn--outline btn--small" data-annulla="' + b.id + '">Annulla rimborso</button>';
            }
            return "<tr><td><a href=\"buono.html?codice=" + encodeURIComponent(b.codice) + "\" target=\"_blank\" rel=\"noopener\"><code>" + escapeHtml(codiceLeggibile(b.codice)) + "</code></a></td>" +
              "<td>" + escapeHtml(TIPI[b.tipo] || b.tipo) + "</td>" +
              "<td>" + escapeHtml(b.nomeDestinatario) + "</td>" +
              "<td>" + escapeHtml(((b.acquirenteNome || "") + " " + (b.acquirenteCognome || "")).trim()) + "<br><small>" + escapeHtml(b.acquirenteEmail) + "</small></td>" +
              "<td>" + euro(b.importo) + "</td>" +
              "<td>" + data(b.pagatoIl, true) + "</td>" +
              "<td>" + escapeHtml(b.votoEnteNome || "—") + "</td>" +
              "<td>" + escapeHtml(STATI[b.stato] || b.stato) + (b.attivatoIl ? "<br><small>" + data(b.attivatoIl) + "</small>" : "") +
              (b.rimborsatoIl ? "<br><small>" + data(b.rimborsatoIl) + "</small>" : "") + "</td>" +
              "<td>" + azione + "</td></tr>";
          }).join("") + "</tbody></table>";
      })
      .catch(function (err) {
        contenitore.innerHTML = '<p class="form-note">' + escapeHtml(err.status === 403 ? "Non hai i permessi per vedere i buoni." : err.message) + "</p>";
      });
  }

  document.getElementById("nt-aggiorna").addEventListener("click", function () {
    caricaBuoni();
    if (campagnaId) caricaRiepilogo().catch(function (err) { mostraStato(err.message); });
  });
  document.getElementById("nt-tipo").addEventListener("change", caricaBuoni);
  document.getElementById("nt-stato").addEventListener("change", caricaBuoni);

  document.getElementById("nt-buoni").addEventListener("click", function (e) {
    var rimborsa = e.target.getAttribute("data-rimborsa");
    var annulla = e.target.getAttribute("data-annulla");
    if (!rimborsa && !annulla) return;
    var domanda = rimborsa
      ? "Hai già restituito i soldi dalla dashboard di Stripe? Il buono non sarà più attivabile e uscirà dal conteggio della donazione."
      : "Annullare il rimborso? Il buono tornerà attivabile e rientrerà nel conteggio.";
    if (!window.confirm(domanda)) return;
    e.target.disabled = true;
    apiFetchAuth("/api/buoni/" + (rimborsa || annulla) + (rimborsa ? "/rimborsato" : "/annulla-rimborsato"), { method: "POST" })
      .then(function () {
        caricaBuoni();
        if (campagnaId) caricaRiepilogo().catch(function () {});
      })
      .catch(function (err) {
        e.target.disabled = false;
        window.alert(err.status === 403 ? "Non hai i permessi per questa operazione." : err.message);
      });
  });
})();
