"use strict";
const $ = (s, r = document) => r.querySelector(s);
const vue = $("#vue");
let etat = null, minuterie = 0, page = "", passage = 0;
let filtre = "fil";       // le fil, les articles écartés ou les anciens articles enregistrés
const TITRES = {
  fil: ["Fil", "Les évolutions importantes du métier de VTC en France, et rien d'autre.", "Revenir au fil"],
  ecartes: ["Articles écartés", "Ce que le tri a laissé de côté. Vous pouvez remettre un article dans le fil.", "Voir les articles écartés"],
  gardes: ["Articles enregistrés", "Ceux que vous aviez enregistrés.", "Voir les articles enregistrés"],
};
const conversation = [];
let reponse = null;       // demande en cours dans « Demander »
let redaction = null;     // synthèse en cours de rédaction : {jours, texte, refs}

/* Construction du DOM : le texte passe toujours par textContent, jamais par innerHTML. */
function el(tag, props, ...enfants) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else if (k in e && typeof v !== "string") e[k] = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...enfants.flat().filter(x => x != null && x !== false));
  return e;
}
const lien = (url, texte, props) => el("a", { href: /^https?:/i.test(url) ? url : "#", target: "_blank", rel: "noopener noreferrer", ...props }, texte);

async function api(chemin, corps) {
  let r;
  try {
    r = await fetch("/api/" + chemin, corps && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
  } catch { throw new Error("L'outil ne répond plus. Relancez-le."); }
  const d = await r.json();
  if (!r.ok) throw new Error(d.erreur || "Erreur inattendue");
  return d;
}
async function flux(chemin, corps, recevoir) {
  let r;
  try {
    r = await fetch("/api/" + chemin, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
  } catch { throw new Error("L'outil ne répond plus. Relancez-le."); }
  if (!r.ok) throw new Error((await r.json()).erreur);
  const lecteur = r.body.getReader(), dec = new TextDecoder();
  let reste = "", fini = false;
  for (;;) {
    const { value, done } = await lecteur.read();
    if (done) break;
    reste += dec.decode(value, { stream: true });
    const lignes = reste.split("\n");
    reste = lignes.pop();
    for (const l of lignes) {
      const d = JSON.parse(l);
      if (d.erreur) throw new Error(d.erreur);
      if (d.fin) fini = true;
      recevoir(d);
    }
  }
  if (!fini) throw new Error("La réponse a été interrompue. Réessayez.");
}
function avis(t) {
  const a = $("#avis");
  a.textContent = t; a.classList.add("la");
  clearTimeout(avis.m); avis.m = setTimeout(() => a.classList.remove("la"), 3500);
}
const tenter = f => async (...a) => { try { await f(...a); } catch (e) { avis(e.message); } };

/* Dates */
const minuit = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
function nomJour(ts) {
  const d = new Date(ts * 1000), n = Math.round((minuit(new Date()) - minuit(d)) / 864e5);
  if (n === 0) return "Aujourd'hui";
  if (n === 1) return "Hier";
  const t = d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  return t[0].toUpperCase() + t.slice(1);
}
const heure = ts => new Date(ts * 1000).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const periode = j => ({ 1: "24 dernières heures", 7: "7 derniers jours", 30: "30 derniers jours" }[j] || j + " derniers jours");

/* Rendu d'un Markdown simple, avec les citations [n] reliées aux articles */
function enLigne(t, refs) {
  const out = [];
  for (const m of t.split(/(\*\*[^*]+\*\*|\[\d+(?:\s*[,;]\s*\d+)*\])/)) {
    if (/^\*\*.+\*\*$/.test(m)) out.push(el("strong", {}, enLigne(m.slice(2, -2), refs)));
    else if (/^\[\d/.test(m)) {
      for (const n of m.match(/\d+/g)) {
        const r = refs.find(x => x.n === +n);
        if (r) out.push(lien(r.url, n, { class: "ref", title: r.source + " : " + r.titre }));
      }
    } else if (m) out.push(m);
  }
  return out;
}
function markdown(t, refs) {
  const bloc = el("div", { class: "texte" });
  let liste = null;
  for (const l of t.split("\n")) {
    const s = l.trim();
    let m;
    if ((m = s.match(/^[-*•]\s+(.*)/))) {
      if (!liste) bloc.append(liste = el("ul"));
      liste.append(el("li", {}, enLigne(m[1], refs)));
      continue;
    }
    if (!s) continue;
    liste = null;
    if ((m = s.match(/^(#{1,4})\s+(.*)/))) bloc.append(el(m[1].length > 2 ? "h3" : "h2", {}, enLigne(m[2].replace(/\*\*/g, ""), refs)));
    else bloc.append(el("p", {}, enLigne(s, refs)));
  }
  return bloc;
}
const listeRefs = refs => el("details", { class: "refs" }, el("summary", {}, refs.length > 1 ? `${refs.length} articles consultés` : "1 article consulté"),
  el("ol", {}, refs.map(r => el("li", {}, lien(r.url, r.titre), " ", `(${r.source})`))));

function besoinIA() {
  if (!etat || etat.modele) return null;
  return el("div", { class: "vide" }, el("strong", {}, "Ajoutez votre clé d'IA gratuite"),
    "Elle se crée en quelques minutes chez Groq, Google ou Mistral. Le fil d'actualités marche sans.", el("br"),
    el("a", { class: "noir", href: "#reglages" }, "Ajouter une clé"));
}

/* ---------- À venir ---------- */
// Dernière visite et dernière notification, gardées dans ce navigateur
const memoire = {
  lire: k => { try { return +localStorage.getItem(k) || 0; } catch { return 0; } },
  noter: (k, v) => { try { localStorage.setItem(k, v); } catch { /* navigation privée */ } },
};
const nouveautes = () => { const vu = memoire.lire("avenir-vu"); return vu ? (etat?.avenir || []).filter(t => t > vu).length : 0; };
function echeance(c) {
  const [a, m, j] = c.date.split("-").map(Number), d = new Date(a, m - 1, j);
  if (c.precision === "annee") return [String(a)];
  if (c.precision === "mois") { const t = d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" }); return [t[0].toUpperCase() + t.slice(1)]; }
  const n = Math.round((d - minuit(new Date())) / 864e5);
  return [d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }), n <= 0 ? "Aujourd'hui" : n === 1 ? "Demain" : `Dans ${n} jours`];
}
function annonce(c, vu) {
  const [quand, delai] = c.date ? echeance(c) : [];
  const autres = c.refs.slice(1);
  const bloc = el("article", { class: c.date ? "annonce" : "" },
    c.date && el("div", { class: "quand" }, quand, delai && el("small", {}, delai)),
    el("div", {}, el("h2", {}, lien(c.refs[0].url, c.quoi)), c.effet && el("p", { class: "extrait" }, c.effet),
      el("div", { class: "pied" }, el("span", { class: c.statut === "Décidé" ? "tag" : "tag gris" }, c.statut), vu > 0 && c.cree > vu && el("strong", {}, "Nouveau"),
        lien(c.refs[0].url, c.refs[0].source), autres.slice(0, 3).map(r => lien(r.url, r.source)), autres.length > 3 && `et ${autres.length - 3} autres`,
        el("span", {}, "Publié le " + new Date(c.refs[0].publie * 1000).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })), c.ia > 0 && el("span", {}, "Relevé par IA"),
        el("div", { class: "actions" }, el("button", { type: "button", onclick: tenter(async e => {
          const retire = !bloc.classList.contains("lu");
          await api("changements/" + c.id, { masque: retire });
          bloc.classList.toggle("lu", retire); e.target.textContent = retire ? "Annuler le retrait" : "Retirer";
        }) }, "Retirer")))));
  return bloc;
}
async function vueAvenir() {
  const moment = passage, liste = await api("avenir");
  if (moment !== passage) return;
  const vu = vueAvenir.vu ??= memoire.lire("avenir-vu");
  const dates = liste.filter(c => c.date), sans = liste.filter(c => !c.date);
  const groupe = (titre, texte, l) => l.length > 0 && el("section", {}, el("h2", {}, titre), el("p", {}, texte), l.map(c => annonce(c, vu)));
  vue.replaceChildren(el("h1", {}, "À venir"), el("p", { class: "sous" }, "Les changements annoncés pour les VTC en France."), el("p", { class: "sous", id: "resume-etat", style: "margin-top:0" }),
    ...[groupe("Dates connues", "De la plus proche à la plus lointaine.", dates), groupe("En préparation", "Textes, négociations et recours sans date fixée.", sans)].filter(Boolean));
  if (!liste.length) vue.append(el("div", { class: "vide" }, ...(etat?.collecte || !etat?.derniere ? [el("strong", {}, "Première collecte en cours"), "Les annonces arrivent dans quelques secondes."]
    : [el("strong", {}, "Aucun changement annoncé"), "Les prochains apparaîtront ici dès qu'un article en parle."])));
  if (liste.length) memoire.noter("avenir-vu", Math.max(memoire.lire("avenir-vu"), ...liste.map(c => c.cree)));
  majEtat();
}
async function prevenir() {
  const dernier = Math.max(0, ...(etat.avenir || [])), connu = memoire.lire("avenir-prevenu");
  if (dernier <= connu) return;
  memoire.noter("avenir-prevenu", dernier);
  if (!connu || !memoire.lire("prevenir") || !("Notification" in window) || Notification.permission !== "granted") return;
  if (document.visibilityState === "visible" && page === "avenir") return;
  const neufs = (await api("avenir")).filter(c => c.cree > connu);
  if (!neufs.length) return;
  const n = new Notification(neufs.length > 1 ? `${neufs.length} changements annoncés pour les VTC` : "Changement annoncé pour les VTC", { body: neufs[0].quoi, icon: "icone.svg", tag: "avenir" });
  n.onclick = () => { window.focus(); location.hash = "#avenir"; n.close(); };
}

/* ---------- Fil ---------- */
function vueFil() {
  vue.replaceChildren(el("h1", {}, TITRES[filtre][0]), el("p", { class: "sous" }, TITRES[filtre][1]), el("p", { class: "sous", id: "resume-etat", style: "margin-top:0" }),
    el("div", { id: "liste" }), el("div", { class: "outils bas" }, Object.keys(TITRES).filter(f => f !== filtre && (f !== "gardes" || etat?.gardes)).map(f =>
      el("button", { class: "lien", type: "button", onclick: () => { filtre = f; scrollTo(0, 0); vueFil(); } }, TITRES[f][2]))));
  majEtat(); chargerFil();
}
let tour = 0;
const chargerFil = tenter(async function (suite) {
  const n = ++tour, liste = $("#liste");
  if (!liste) return;
  const debut = suite === true ? liste.querySelectorAll(":scope > article").length : 0;
  const p = new URLSearchParams({ debut });
  if (filtre !== "fil") p.set(filtre, 1);
  if (filtre !== "gardes") p.set("jours", 60);
  const d = await api("articles?" + p);
  if (n !== tour || !liste.isConnected) return;
  d.importants ??= [];      // réponse d'une version plus ancienne de l'outil
  $(".plus", liste)?.remove();
  if (!debut) { liste.replaceChildren(); chargerFil.jour = ""; }
  if (!debut && d.importants.length) liste.append(el("section", { class: "une" }, el("h2", {}, "Important"), d.importants.map(carte)));
  for (const a of d.articles) {
    const j = nomJour(a.publie);
    if (j !== chargerFil.jour) { liste.append(el("div", { class: "jour" }, j)); chargerFil.jour = j; }
    liste.append(carte(a));
  }
  if (debut + d.articles.length < d.nombre) liste.append(el("button", { class: "clair plus", type: "button", onclick: () => chargerFil(true) }, "Afficher la suite"));
  if (!d.nombre && !d.importants.length) liste.append(filVide());
});
function filVide() {
  const [titre, texte] = filtre === "gardes" ? ["Aucun article enregistré", "Revenez au fil."]
    : filtre === "ecartes" ? ["Aucun article écarté", "Les actualités hors de France ou sans effet sur le métier apparaissent ici."]
    : etat?.collecte || !etat?.derniere ? ["Première collecte en cours", "Les articles arrivent dans quelques secondes."]
    : etat.pannes ? ["Aucune actualité", "Des sources ne répondent pas. Vérifiez votre connexion, puis les sources dans les réglages."]
    : ["Rien d'important ces 60 derniers jours", "Les prochaines évolutions du métier apparaîtront ici."];
  return el("div", { class: "vide" }, el("strong", {}, titre), texte);
}
function carte(a) {
  const lu = () => { if (!a.lu) { a.lu = 1; bloc.classList.add("lu"); api("articles/" + a.id, { lu: 1 }).catch(() => {}); } };
  const texte = el("p", { class: "extrait" });
  const ecrire = () => {
    const t = a.resume || a.extrait;
    texte.textContent = !a.resume && t.length > 260 ? t.slice(0, 260).replace(/\s+\S*$/, "") + "…" : t;
    texte.hidden = !t;
  };
  ecrire();
  const garder = filtre === "gardes" && el("button", { type: "button", "aria-pressed": String(!!a.garde), onclick: tenter(async () => {
    await api("articles/" + a.id, { garde: !a.garde });
    a.garde = !a.garde; garder.textContent = a.garde ? "Enregistré" : "Enregistrer"; garder.setAttribute("aria-pressed", String(a.garde));
  }) }, a.garde ? "Enregistré" : "Enregistrer");
  const remettre = filtre === "ecartes" && el("button", { type: "button", onclick: tenter(async () => {
    await api("articles/" + a.id, { avis: 1 }); bloc.remove(); avis("Article remis dans le fil");
  }) }, "Remettre dans le fil");
  const ecarter = filtre === "fil" && el("button", { type: "button", onclick: tenter(async () => {
    await api("articles/" + a.id, { avis: 0 }); bloc.remove(); avis("Article écarté");
  }) }, "Écarter");
  const resumer = !a.resume && a.ia !== 3 && etat?.modele && el("button", { type: "button", onclick: async () => {
    resumer.disabled = true; resumer.textContent = "Résumé en cours"; resumer.className = "attente";
    try {
      const r = await api(`articles/${a.id}/resumer`, {});
      if (r.ia === 1) { a.resume = r.resume; ecrire(); resumer.remove(); origine.hidden = false; return; }
      avis(r.ia === 3 ? "Pas assez de texte accessible pour résumer cet article." : "Le résumé a échoué. Réessayez.");
      if (r.ia === 3) return resumer.remove();
    } catch (e) { avis(e.message); }
    resumer.disabled = false; resumer.className = ""; resumer.textContent = "Résumer";
  } }, "Résumer");
  const origine = el("span", { hidden: !a.resume }, "Résumé par IA");
  const bloc = el("article", { class: a.lu ? "lu" : "" },
    el("h2", {}, lien(a.url, a.titre, { onclick: lu, onauxclick: lu })), texte,
    el("div", { class: "pied" }, a.medias && el("span", { class: "tag" }, `${a.medias} médias en parlent`), el("span", {}, a.source), el("time", { datetime: new Date(a.publie * 1000).toISOString() }, a.medias ? nomJour(a.publie) : heure(a.publie)), origine,
      el("div", { class: "actions" }, resumer, garder, ecarter, remettre)));
  if (a.autres.length) bloc.append(el("div", { class: "pied" }, "Aussi dans", a.autres.slice(0, 6).map(x => lien(x.url, x.source, { onclick: lu })), a.autres.length > 6 && `et ${a.autres.length - 6} autres`));
  return bloc;
}

/* ---------- Synthèse ---------- */
let dureeSynthese = 7;
async function vueSynthese(id) {
  const moment = passage;
  const liste = await api("syntheses");
  if (moment !== passage) return;
  const occupe = !!redaction;
  const choix = el("select", { "aria-label": "Période à résumer", disabled: occupe, onchange: e => { dureeSynthese = +e.target.value; } },
    [1, 7, 30].map(j => el("option", { value: String(j), selected: j === dureeSynthese }, periode(j))));
  const tete = [el("h1", {}, "Synthèse"), el("p", { class: "sous" }, "Ce qui arrive et ce qui change pour les VTC en France, avec le lien vers chaque source.")];
  const corps = el("div", { id: "corps-synthese" });
  vue.replaceChildren(...tete);
  const manque = besoinIA();
  if (manque) { if (!liste.length) { vue.append(manque); return; } }
  else vue.append(el("div", { class: "barre" }, choix, el("button", { class: "noir", type: "button", disabled: occupe, onclick: rediger }, occupe ? "Rédaction en cours" : "Rédiger la synthèse")));
  vue.append(corps);
  if (occupe) return peindreRedaction();
  if (!liste.length) { corps.append(el("div", { class: "vide" }, el("strong", {}, "Aucune synthèse pour le moment"), "Choisissez une période, puis lancez la rédaction.")); return; }
  const s = await api("syntheses/" + (id || liste[0].id));
  if (moment !== passage) return;
  const quand = x => `${nomJour(x.cree)} à ${heure(x.cree)}, ${periode(x.jours)}`;
  const md = () => `# Veille VTC, ${new Date(s.cree * 1000).toLocaleDateString("fr-FR")}\n\n${s.texte}\n\n## Sources\n\n` + s.refs.map(r => `${r.n}. [${r.titre.replace(/[[\]]/g, "")}](${r.url}) (${r.source})`).join("\n") + "\n";
  corps.append(el("p", { class: "sous", style: "margin-top:32px" }, `${quand(s)}. Rédigée par ${s.modele}, à vérifier avant de diffuser.`), markdown(s.texte, s.refs),
    el("div", { class: "outils" },
      el("button", { class: "clair", type: "button", onclick: tenter(async () => { await navigator.clipboard.writeText(md()); avis("Synthèse copiée"); }) }, "Copier"),
      el("button", { class: "clair", type: "button", onclick: () => {
        const u = URL.createObjectURL(new Blob([md()], { type: "text/markdown" }));
        el("a", { href: u, download: `veille-vtc-${new Date(s.cree * 1000).toLocaleDateString("sv")}.md` }).click();
        setTimeout(() => URL.revokeObjectURL(u), 1000);
      } }, "Télécharger"),
      el("button", { class: "clair", type: "button", onclick: tenter(async e => {
        if (!s.sur) { s.sur = true; e.target.textContent = "Confirmer la suppression"; return; }
        await api(`syntheses/${s.id}/supprimer`, {}); location.hash = "#synthese"; aller(true);
      }) }, "Supprimer")),
    listeRefs(s.refs));
  if (liste.length > 1) corps.append(el("section", {}, el("h2", {}, "Synthèses précédentes"),
    liste.filter(x => x.id !== s.id).map(x => el("a", { class: "ligne", href: "#synthese/" + x.id }, el("div", {}, quand(x))))));
}
function peindreRedaction() {
  const c = $("#corps-synthese");
  if (!c || !redaction) return;
  c.replaceChildren(redaction.texte ? markdown(redaction.texte, redaction.refs) : "",
    el("p", { class: "attente", style: "margin-top:32px" }, redaction.texte ? "Rédaction en cours" : `Lecture de ${redaction.refs.length || "vos"} articles`));
}
async function rediger() {
  redaction = { texte: "", refs: [] };
  if (page === "synthese") vueSynthese().catch(e => avis(e.message));
  try {
    await flux("synthese", { jours: dureeSynthese }, d => {
      if (d.refs) redaction.refs = d.refs;
      if (d.t) redaction.texte += d.t;
      peindreRedaction();
    });
  } catch (e) { avis(e.message); }
  redaction = null;
  if (page === "synthese") { if (location.hash !== "#synthese") location.hash = "#synthese"; else aller(true); }
  else avis("La synthèse est prête");
}

/* ---------- Demander ---------- */
const IDEES = ["Quels changements arrivent pour les VTC, et à quelle date ?", "Quels textes sont en préparation ?", "Qu'est-ce qui va changer pour les revenus et les cotisations ?", "Où en sont les robotaxis ?"];
function vueDemander() {
  vue.replaceChildren(el("h1", {}, "Demander"), el("p", { class: "sous" }, "Posez une question, l'IA répond à partir des articles collectés."));
  const manque = besoinIA();
  if (manque) return vue.append(manque);
  const zone = el("textarea", { rows: 1, placeholder: "Votre question", "aria-label": "Votre question",
    oninput: () => { zone.style.height = "auto"; zone.style.height = zone.scrollHeight + "px"; },
    onkeydown: e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); envoyer(); } } });
  const envoyer = () => { if (!reponse && zone.value.trim()) questionner(zone.value.trim()); };
  vue.append(el("div", { class: "fil-ia", id: "fil-ia" }),
    el("div", { class: "saisie" }, el("form", { onsubmit: e => { e.preventDefault(); envoyer(); } }, zone, el("button", { class: "noir", id: "envoyer" }, "Envoyer"))));
  peindreConversation();
  zone.focus({ preventScroll: true });
}
function bulle(m) {
  if (m.role === "user") return el("div", { class: "moi" }, m.texte);
  return el("div", { class: "lui" }, m.texte && markdown(m.texte, m.refs), m === reponse && el("p", { class: "attente" }, m.texte ? "Réponse en cours" : "Lecture des articles"),
    m.erreur && el("p", { class: "erreur" }, m.erreur), m !== reponse && !m.erreur && m.refs.length > 0 && listeRefs(m.refs));
}
function peindreConversation() {
  const f = $("#fil-ia");
  if (!f) return;
  $("#envoyer").disabled = !!reponse;
  if (!conversation.length) return f.replaceChildren(el("div", { class: "idees", style: "margin-top:0" }, IDEES.map(i => el("button", { type: "button", onclick: () => questionner(i) }, i))));
  f.replaceChildren(...conversation.map(bulle),
    reponse ? "" : el("button", { class: "lien", type: "button", style: "align-self:flex-start", onclick: () => { conversation.length = 0; vueDemander(); } }, "Nouvelle conversation"));
}
async function questionner(question) {
  const historique = conversation.filter(m => m.texte && !m.erreur).map(({ role, texte }) => ({ role, texte }));
  const m = reponse = { role: "ia", texte: "", refs: [] };
  conversation.push({ role: "user", texte: question }, m);
  if (page === "demander") { vueDemander(); scrollTo(0, document.body.scrollHeight); }
  try {
    await flux("demander", { question, historique }, d => {
      if (d.refs) m.refs = d.refs;
      if (!d.t) return;
      m.texte += d.t;
      const enBas = innerHeight + scrollY > document.body.scrollHeight - 80;
      $("#fil-ia")?.lastElementChild?.replaceWith(bulle(m));
      if (enBas && page === "demander") scrollTo(0, document.body.scrollHeight);
    });
  } catch (e) { m.erreur = e.message; }
  reponse = null;
  peindreConversation();
}

/* ---------- Réglages ---------- */
// Conditions relevées dans les documentations officielles en décembre 2026
const OFFRES = {
  groq: { cles: "https://console.groq.com/keys", texte: "Environ 100 demandes par jour. Par défaut, Groq ne conserve pas vos demandes." },
  gemini: { cles: "https://aistudio.google.com/apikey", texte: "Un compte Google suffit. Google peut utiliser vos demandes pour améliorer ses produits." },
  mistral: { cles: "https://console.mistral.ai/api-keys", texte: "Service français. Prenez l'offre « Experiment », avec un numéro de téléphone. Vos demandes peuvent servir à l'entraînement." },
  claude: { cles: "https://platform.claude.com/settings/keys", payant: true, texte: "Payant à l'usage, avec une clé API. Un abonnement Claude ne se relie pas directement, mais Max, Ultra et Team incluent des crédits API mensuels." },
};
// Coût estimé d'une synthèse : environ 5 000 tokens lus et 2 000 écrits, aux tarifs de décembre 2026
const CLAUDES = [["claude-opus-5-6", "Opus 5.6, le plus capable, environ 0,06 $ par synthèse"], ["claude-sonnet-5-6", "Sonnet 5.6, environ 0,03 $ par synthèse"], ["claude-haiku-5-5", "Haiku 5.5, moins de 0,01 $ par synthèse"]];
let serviceVu = "";
function blocCle() {
  const choisi = etat.services.find(s => s.id === (serviceVu || etat.service)), offre = OFFRES[choisi.id];
  const rangs = etat.services.map(s => el("label", { class: "ligne choix" }, el("div", {}, el("b", {}, s.nom, s.cle && el("span", { class: "tag" }, s.id === etat.service ? "Utilisé" : "Clé enregistrée"), OFFRES[s.id].payant && el("span", { class: "tag gris" }, "Payant")), el("small", {}, OFFRES[s.id].texte)),
    el("input", { type: "radio", name: "service", checked: s.id === choisi.id, onchange: tenter(async () => {
      serviceVu = s.id;
      if (s.cle) { await api("reglages", { service: s.id }); await lireEtat(); avis(s.nom + " est utilisé"); return aller(true); }
      $("#bloc-cle").replaceWith(blocCle());
    }) })));
  const cle = el("input", { class: "champ", type: "password", autocomplete: "off", spellcheck: "false", placeholder: choisi.cle ? "Clé enregistrée, collez-en une autre pour la remplacer" : "Collez votre clé " + choisi.nom, "aria-label": "Clé " + choisi.nom });
  const modele = offre.payant ? el("select", { "aria-label": "Modèle Claude" }, CLAUDES.map(([v, t]) => el("option", { value: v, selected: v === choisi.modele }, t)))
    : el("input", { class: "champ", spellcheck: "false", value: choisi.modele, "aria-label": "Modèle" });
  const valider = el("button", { class: "noir" }, "Enregistrer");
  const envoyer = async e => {
    e.preventDefault(); valider.disabled = true; valider.textContent = "Vérification";
    try {
      await api("cle", { service: choisi.id, cle: cle.value, modele: modele.value });
      cle.value = ""; await lireEtat(); avis(choisi.nom + " est prêt"); if (page === "reglages") aller(true); return;
    } catch (x) { avis(x.message); }
    valider.disabled = false; valider.textContent = "Enregistrer";
  };
  return el("div", { id: "bloc-cle" }, rangs, el("form", { onsubmit: envoyer },
    el("div", { class: "barre", style: "margin-top:20px" }, cle, valider),
    el("div", { class: "outils", style: "margin-top:12px;gap:8px 20px" }, lien(offre.cles, offre.payant ? "Créer une clé API Claude" : "Créer une clé gratuite chez " + choisi.nom, { class: "souligne" }),
      choisi.cle && el("button", { class: "lien", type: "button", onclick: tenter(async () => { await api("cle", { service: choisi.id, effacer: true }); await lireEtat(); avis("Clé effacée"); $("#bloc-cle").replaceWith(blocCle()); }) }, "Effacer la clé")),
    el("details", { class: "refs", open: !!offre.payant, style: "border:0;padding:0;margin-top:12px" }, el("summary", {}, "Changer de modèle"), el("div", { class: "barre", style: "margin-top:10px" }, modele))));
}
async function vueReglages() {
  const moment = passage;
  const [sources] = await Promise.all([api("sources"), lireEtat()]);
  if (moment !== passage) return;
  const r = etat.reglages;
  const regler = d => tenter(async () => { await api("reglages", d()); await lireEtat(); avis("Réglage enregistré"); });
  const bascule = (cle, titre, texte) => {
    const c = el("input", { type: "checkbox", class: "bascule", role: "switch", checked: r[cle], "aria-label": titre, onchange: regler(() => ({ [cle]: c.checked })) });
    return el("div", { class: "ligne" }, el("div", {}, el("b", {}, titre), el("small", {}, texte)), c);
  };
  serviceVu = "";
  const ia = el("section", {}, el("h2", {}, "Intelligence artificielle"),
    el("p", {}, "Choisissez un service, créez une clé, collez-la ici. Elle reste sur votre ordinateur et n'est envoyée qu'à ce service. Groq, Gemini et Mistral sont gratuits tant que vous n'activez pas la facturation chez eux."), blocCle());
  ia.append(bascule("tri_auto", "Affiner le tri avec l'IA", etat.service === "claude" ? "Quelques demandes par jour, facturées sur votre compte Claude." : "L'IA relève les changements à venir et leur date, rattrape les sujets manqués et écarte le reste."),
    bascule("resumes_auto", "Résumer les nouveaux articles", etat.service === "claude" ? "20 par jour au maximum, facturés sur votre compte Claude." : "20 par jour au maximum, pour garder du quota pour vos questions."),
    bascule("synthese_auto", "Préparer la synthèse du jour", etat.service === "claude" ? "Une fois par jour, facturée sur votre compte Claude." : "Une fois par jour, quand l'outil est ouvert."));

  const champ = el("input", { class: "champ", placeholder: "Adresse RSS ou mots à surveiller", "aria-label": "Nouvelle source" });
  const tri = el("input", { type: "checkbox" });
  const valider = el("button", { class: "noir" }, "Ajouter");
  const bloc = el("section", {}, el("h2", {}, "Sources"), el("p", {}, "Des mots créent une veille Google Actualités, une adresse suit un flux RSS."),
    el("form", { onsubmit: async e => {
      e.preventDefault(); valider.disabled = true;
      try { await api("sources", { cible: champ.value, filtrer: tri.checked }); avis("Source ajoutée"); aller(true); } catch (x) { avis(x.message); }
      valider.disabled = false;
    } }, el("div", { class: "barre", style: "margin-top:16px" }, champ, valider), el("label", { class: "coche" }, tri, "Garder seulement les articles qui parlent de VTC")),
    sources.map(s => {
      const c = el("input", { type: "checkbox", class: "bascule", role: "switch", checked: !!s.actif, "aria-label": "Suivre " + s.nom, onchange: tenter(async () => { await api("sources/" + s.id, { actif: c.checked }); }) });
      const suppr = el("button", { class: "lien", type: "button", "aria-label": "Retirer " + s.nom, onclick: tenter(async () => {
        if (suppr.textContent === "Retirer") { suppr.textContent = "Confirmer"; return; }
        await api(`sources/${s.id}/supprimer`, {}); aller(true);
      }) }, "Retirer");
      return el("div", { class: "ligne" }, el("div", {}, el("b", {}, s.nom), s.erreur ? el("small", { class: "erreur" }, s.erreur) : el("small", {}, s.vu ? `${s.nombre} articles lus à ${heure(s.vu)}` : "Pas encore lue")), suppr, c);
    }));

  const cadence = el("section", {}, el("h2", {}, "Collecte"), el("div", { class: "ligne" }, el("div", {}, el("b", {}, "Rechercher les nouveautés")),
    el("select", { "aria-label": "Fréquence", onchange: e => regler(() => ({ intervalle: +e.target.value }))() },
      [[30, "Toutes les 30 minutes"], [60, "Toutes les heures"], [180, "Toutes les 3 heures"], [720, "Toutes les 12 heures"]].map(([v, t]) => el("option", { value: String(v), selected: v === r.intervalle }, t)))));
  if ("Notification" in window) {
    const c = el("input", { type: "checkbox", class: "bascule", role: "switch", checked: memoire.lire("prevenir") > 0 && Notification.permission === "granted", "aria-label": "Me prévenir des changements annoncés", onchange: async () => {
      if (c.checked && await Notification.requestPermission() !== "granted") { c.checked = false; avis("Le navigateur bloque les notifications. Autorisez-les pour cette page."); return; }
      memoire.noter("prevenir", c.checked ? 1 : 0); avis("Réglage enregistré");
    } });
    cadence.append(el("div", { class: "ligne" }, el("div", {}, el("b", {}, "Me prévenir des changements annoncés"), el("small", {}, "Une notification du navigateur, tant que cette page reste ouverte.")), c));
  }
  vue.replaceChildren(el("h1", {}, "Réglages"), ia, bloc, cadence);
}
/* ---------- État général et navigation ---------- */
async function lireEtat() {
  clearTimeout(minuterie);
  const avant = etat;
  try {
    etat = await api("etat");
    if (avant && avant.version !== etat.version && !reponse && !redaction) return location.reload();
    majEtat();
    prevenir().catch(() => {});
    if (avant && page === "avenir" && String(avant.avenir) !== String(etat.avenir) && scrollY < 300) aller(true);
    if (avant && page === "fil" && (avant.derniere !== etat.derniere || (avant.resumes && !etat.resumes)) && scrollY < 300) chargerFil();
    if (avant && !!avant.modele !== !!etat.modele && (page === "demander" || page === "synthese")) aller(true);
    if (avant?.synthese && !etat.synthese && page === "synthese" && !redaction) aller(true);
  } catch (e) {
    const p = $("#resume-etat"); if (p) p.textContent = e.message;
  }
  minuterie = setTimeout(lireEtat, etat && (etat.collecte || etat.resumes || etat.synthese || !etat.derniere) ? 2500 : 20000);
}
function majEtat() {
  const b = $("#actualiser"), p = $("#resume-etat");
  if (!etat) return;
  const n = page === "avenir" ? 0 : nouveautes();
  document.title = n ? `(${n}) Veille VTC` : "Veille VTC";
  $("nav a").textContent = n ? `À venir (${n})` : "À venir";
  b.disabled = etat.collecte; b.textContent = etat.collecte ? "Collecte en cours" : "Actualiser";
  if (!p) return;
  p.replaceChildren(etat.collecte ? "Recherche des nouveautés" : etat.derniere ? `Mis à jour à ${heure(etat.derniere)}` : "Démarrage",
    etat.resumes ? `, ${etat.resumes} ${etat.resumes > 1 ? "résumés" : "résumé"} à écrire` : "",
    ...(etat.pannes && !etat.collecte ? [", ", el("a", { href: "#reglages", class: "erreur" }, etat.pannes > 1 ? `${etat.pannes} sources en panne` : "1 source en panne")] : []));
}
$("#actualiser").addEventListener("click", tenter(async () => { await api("collecter", {}); $("#actualiser").disabled = true; setTimeout(lireEtat, 400); }));
function aller(garder) {
  const [p, id] = location.hash.slice(1).split("/");
  page = ["avenir", "fil", "synthese", "demander", "reglages"].includes(p) ? p : "avenir";
  passage++;
  document.querySelectorAll("nav a").forEach(a => a.getAttribute("href") === "#" + page ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  if (garder !== true) { vue.replaceChildren(); scrollTo(0, 0); }
  if (garder !== true) vueAvenir.vu = undefined;
  tenter({ avenir: vueAvenir, fil: vueFil, synthese: () => vueSynthese(+id || 0), demander: vueDemander, reglages: vueReglages }[page])();
}
addEventListener("hashchange", aller);
lireEtat().then(aller);
