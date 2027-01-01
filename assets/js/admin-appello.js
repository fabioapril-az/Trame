// Appello dal telefono (appello.html). Legge gli iscritti di un evento da
// GET /api/eventi/{id}/iscritti (stesso endpoint e stesso login del
// backoffice) e permette di segnare chi è presente con un tocco.
//
// Le spunte restano solo su questo dispositivo (scelta dell'utente, 1/1/2027):
// in localStorage, chiave "trame-appello-<idEvento>", si salvano soltanto
// { idIscrizione: orario della spunta } — nessun nome né email, così sul
// telefono non resta una copia dei dati personali. L'elenco vero si rilegge
// ogni volta dal server.
//
// Campi usati (con ripiego, perché alcuni sono additivi lato backend):
// nomeVisualizzato/cognomeVisualizzato (nome anche per i soci) altrimenti
// nomeIscrizione/cognomeIscrizione; consensoFoto (true/false/null);
// telefono; numeroTessera; numeroPersone; tipoIscrizione; stato.

(function () {
  var authGateNote = document.getElementById("auth-gate-note");
  var areaRiservata = document.getElementById("area-riservata");
  var userLabel = document.getElementById("auth-user-label");
  var btnLogin = document.getElementById("btn-login");
  var btnLogout = document.getElementById("btn-logout");

  var selEvento = document.getElementById("ap-evento");
  var barra = document.getElementById("ap-barra");
  var elPresenti = document.getElementById("ap-presenti");
  var elTotale = document.getElementById("ap-totale");
  var elNoFoto = document.getElementById("ap-nofoto");
  var inCerca = document.getElementById("ap-cerca");
  var chkMancanti = document.getElementById("ap-solo-mancanti");
  var statusEl = document.getElementById("ap-status");
  var lista = document.getElementById("ap-lista");
  var fondo = document.getElementById("ap-fondo");

  var STATI_VALIDI = { confermata: true, in_attesa_pagamento_manuale: true };
  var stato = { eventoId: null, righe: [], spunte: {} };

  function apiFetchAuth(path, options) {
    options = options || {};
    return window.trameAuth.getToken().then(function (token) {
      options.headers = Object.assign({}, options.headers, { Authorization: "Bearer " + token });
      return window.trameFetch(path, options);
    });
  }

  function mostraStato(testo) {
    statusEl.textContent = testo || "";
    statusEl.hidden = !testo;
  }

  // ---- spunte su questo telefono ----
  function chiave(id) { return "trame-appello-" + id; }
  function leggiSpunte(id) {
    try { return JSON.parse(window.localStorage.getItem(chiave(id)) || "{}") || {}; }
    catch (e) { return {}; }
  }
  function salvaSpunte() {
    try { window.localStorage.setItem(chiave(stato.eventoId), JSON.stringify(stato.spunte)); }
    catch (e) { mostraStato("Attenzione: questo browser non riesce a salvare le spunte (navigazione privata?). Se ricarichi la pagina si perdono."); }
  }

  // ---- testi ----
  function maiuscoleGiuste(s) {
    // "GIANLUCA CASELLA" -> "Gianluca Casella"; lascia stare chi ha già
    // scritto con maiuscole e minuscole ("Anna R.", "Di Sevo").
    if (!s) return "";
    s = String(s).trim();
    if (s !== s.toUpperCase() && s !== s.toLowerCase()) return s;
    return s.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, function (m, p, c) { return p + c.toUpperCase(); });
  }
  function nomeDi(i) {
    var nome = i.nomeVisualizzato != null || i.cognomeVisualizzato != null
      ? [i.nomeVisualizzato, i.cognomeVisualizzato]
      : [i.nomeIscrizione, i.cognomeIscrizione];
    // riga "aggiunta aperitivo": nomeIscrizione = nome dell'opzione, non una persona
    if (nome[0] && nome[0] === i.opzionePartecipazioneNome && !nome[1]) return null;
    var completo = (maiuscoleGiuste(nome[0]) + " " + maiuscoleGiuste(nome[1])).trim();
    return completo || null;
  }
  function cognomePerOrdine(i) {
    var c = i.cognomeVisualizzato || i.cognomeIscrizione || i.nomeVisualizzato || i.nomeIscrizione || i.emailIscrizione || "";
    return String(c).toLocaleLowerCase("it");
  }
  function ora(ts) {
    var d = new Date(ts);
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }
  function dataBreve(iso) {
    if (!iso) return "senza data";
    var p = iso.split("-");
    return p[2] + "/" + p[1] + "/" + p[0];
  }

  // ---- disegno ----
  function persone(i) { return Math.max(1, Number(i.numeroPersone) || 1); }

  function aggiornaConteggi() {
    var tot = 0, pres = 0, nofoto = [];
    stato.righe.forEach(function (i) {
      tot += persone(i);
      if (stato.spunte[i.id]) pres += persone(i);
      if (i.consensoFoto === false) nofoto.push(nomeDi(i) || i.emailIscrizione);
    });
    elPresenti.textContent = pres;
    elTotale.textContent = tot;
    elNoFoto.hidden = nofoto.length === 0;
    elNoFoto.textContent = nofoto.length === 1 ? "1 non vuole foto" : nofoto.length + " non vogliono foto";
  }

  function disegna() {
    var q = inCerca.value.trim().toLocaleLowerCase("it");
    var soloMancanti = chkMancanti.checked;
    lista.innerHTML = "";
    var mostrate = 0;
    stato.righe.forEach(function (i) {
      var nome = nomeDi(i);
      var testoRicerca = ((nome || "") + " " + (i.emailIscrizione || "")).toLocaleLowerCase("it");
      if (q && testoRicerca.indexOf(q) === -1) return;
      var presente = !!stato.spunte[i.id];
      if (soloMancanti && presente) return;
      mostrate++;

      var li = document.createElement("li");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ap-riga" + (presente ? " is-presente" : "") + (i.consensoFoto === false ? " is-nofoto" : "");
      btn.setAttribute("aria-pressed", presente ? "true" : "false");

      var segno = document.createElement("span");
      segno.className = "ap-riga__segno";
      segno.setAttribute("aria-hidden", "true");
      segno.textContent = presente ? "✓" : "";

      var corpo = document.createElement("span");
      corpo.className = "ap-riga__corpo";
      var titolo = document.createElement("span");
      titolo.className = "ap-riga__nome";
      titolo.textContent = nome || i.emailIscrizione || "—";
      corpo.appendChild(titolo);

      var etichette = document.createElement("span");
      etichette.className = "ap-riga__etichette";
      function etichetta(testo, cls) {
        var s = document.createElement("span");
        s.className = "ap-tag" + (cls ? " " + cls : "");
        s.textContent = testo;
        etichette.appendChild(s);
      }
      if (i.consensoFoto === false) etichetta("NO foto", "ap-tag--nofoto");
      else if (i.consensoFoto == null && "consensoFoto" in i) etichetta("foto: non indicato", "ap-tag--grigio");
      if (String(i.tipoIscrizione || "").indexOf("socio") === 0) etichetta(i.numeroTessera ? "Socio · tessera " + i.numeroTessera : "Socio");
      if (persone(i) > 1) etichetta("× " + persone(i) + " persone");
      if (!nome && i.opzionePartecipazioneNome) etichetta(i.opzionePartecipazioneNome);
      if (i.stato === "in_attesa_pagamento_manuale") {
        etichetta("da pagare" + (i.importoDovuto != null ? " " + String(i.importoDovuto).replace(".", ",") + " €" : ""), "ap-tag--avviso");
      }
      if (presente) etichetta("segnato alle " + ora(stato.spunte[i.id]), "ap-tag--ok");
      if (etichette.childNodes.length) corpo.appendChild(etichette);

      if (nome && i.emailIscrizione) {
        var sotto = document.createElement("span");
        sotto.className = "ap-riga__email";
        sotto.textContent = i.emailIscrizione;
        corpo.appendChild(sotto);
      }

      btn.appendChild(segno);
      btn.appendChild(corpo);
      btn.addEventListener("click", function () {
        if (stato.spunte[i.id]) delete stato.spunte[i.id];
        else stato.spunte[i.id] = Date.now();
        salvaSpunte();
        aggiornaConteggi();
        disegna();
      });
      li.appendChild(btn);

      if (i.telefono) {
        var tel = document.createElement("a");
        tel.className = "ap-tel";
        tel.href = "tel:" + String(i.telefono).replace(/[^\d+]/g, "");
        tel.textContent = "📞";
        tel.setAttribute("aria-label", "Chiama " + (nome || ""));
        li.appendChild(tel);
      }
      lista.appendChild(li);
    });

    if (!stato.righe.length) mostraStato("Nessun iscritto confermato per questo evento.");
    else if (!mostrate) mostraStato(soloMancanti && !q ? "Ci sono tutti! 🎉" : "Nessun nome corrisponde alla ricerca.");
    else mostraStato("");
  }

  // ---- caricamento ----
  function caricaIscritti(id) {
    stato.eventoId = id;
    stato.spunte = leggiSpunte(id);
    barra.hidden = true;
    fondo.hidden = true;
    lista.innerHTML = "";
    mostraStato("Carico gli iscritti…");
    try { history.replaceState(null, "", "?id=" + encodeURIComponent(id)); } catch (e) { /* ok */ }
    return apiFetchAuth("/api/eventi/" + encodeURIComponent(id) + "/iscritti")
      .then(function (iscritti) {
        stato.righe = (iscritti || [])
          .filter(function (i) { return STATI_VALIDI[i.stato]; })
          .sort(function (a, b) { return cognomePerOrdine(a).localeCompare(cognomePerOrdine(b), "it"); });
        barra.hidden = false;
        fondo.hidden = false;
        aggiornaConteggi();
        disegna();
      })
      .catch(function (err) { mostraStato("Non riesco a caricare gli iscritti: " + err.message); });
  }

  function caricaEventi() {
    mostraStato("Carico gli eventi…");
    return apiFetchAuth("/api/eventi")
      .then(function (eventi) {
        var oggi = new Date();
        var oggiIso = oggi.getFullYear() + "-" + String(oggi.getMonth() + 1).padStart(2, "0") + "-" + String(oggi.getDate()).padStart(2, "0");
        eventi = (eventi || []).filter(function (e) { return e.stato !== "bozza"; });
        // Prima i prossimi (dal più vicino), poi quelli passati (dal più recente).
        var futuri = eventi.filter(function (e) { return e.dataEvento && e.dataEvento >= oggiIso; })
          .sort(function (a, b) { return a.dataEvento.localeCompare(b.dataEvento); });
        var altri = eventi.filter(function (e) { return !(e.dataEvento && e.dataEvento >= oggiIso); })
          .sort(function (a, b) { return String(b.dataEvento || "").localeCompare(String(a.dataEvento || "")); });
        var ordinati = futuri.concat(altri);
        selEvento.innerHTML = "";
        ordinati.forEach(function (e) {
          var o = document.createElement("option");
          o.value = e.id;
          o.textContent = dataBreve(e.dataEvento) + (e.ora ? " " + String(e.ora).slice(0, 5) : "") + " · " + e.titolo;
          selEvento.appendChild(o);
        });
        if (!ordinati.length) { mostraStato("Nessun evento."); return; }
        var daUrl = new URLSearchParams(window.location.search).get("id");
        var scelto = daUrl && ordinati.some(function (e) { return String(e.id) === daUrl; }) ? daUrl : String(ordinati[0].id);
        selEvento.value = scelto;
        return caricaIscritti(scelto);
      })
      .catch(function (err) { mostraStato("Non riesco a caricare gli eventi: " + err.message); });
  }

  selEvento.addEventListener("change", function () { caricaIscritti(selEvento.value); });
  inCerca.addEventListener("input", disegna);
  chkMancanti.addEventListener("change", disegna);
  document.getElementById("ap-aggiorna").addEventListener("click", function () { caricaIscritti(stato.eventoId); });
  document.getElementById("ap-azzera").addEventListener("click", function () {
    if (!window.confirm("Togliere tutte le spunte di questo evento da questo telefono?")) return;
    stato.spunte = {};
    salvaSpunte();
    aggiornaConteggi();
    disegna();
  });

  // Solo per le prove automatiche senza login: disegna righe finte passate
  // a mano. Non legge né scrive nulla sul server.
  window.__apDisegnaProva = function (righe) {
    authGateNote.hidden = true;
    areaRiservata.hidden = false;
    stato.eventoId = "prova";
    stato.spunte = leggiSpunte("prova");
    stato.righe = righe.filter(function (i) { return STATI_VALIDI[i.stato]; })
      .sort(function (a, b) { return cognomePerOrdine(a).localeCompare(cognomePerOrdine(b), "it"); });
    barra.hidden = false;
    fondo.hidden = false;
    aggiornaConteggi();
    disegna();
  };

  // ---- login (stesso schema di admin-natale.js) ----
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
    caricaEventi();
  }
  btnLogin.addEventListener("click", function () {
    window.trameAuth.login().catch(function (err) {
      authGateNote.textContent = "Accesso non riuscito: " + err.message;
    });
  });
  btnLogout.addEventListener("click", function () {
    window.trameAuth.logout().then(function () { window.location.reload(); });
  });
  if (window.trameAuth) window.trameAuth.ready.then(refreshUi);

})();
