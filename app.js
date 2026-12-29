'use strict';

const CLE = 'g5school_bulletins_v3';
const ANCIENNE_CLE = 'g5school_bulletins_v2';
const MAX_CLASSES = 15;
const TRIMESTRES = ['Premier', 'Deuxième', 'Troisième'];
const POLICES = ['Arial', 'Times New Roman', 'Georgia', 'Verdana', 'Trebuchet MS', 'Courier New'];
const MISE_PAR_DEFAUT = { police: 'Times New Roman', taille: 12, titre: 16, couleur: '#000000', filigrane: 0.08 };
const $ = (sel, racine = document) => racine.querySelector(sel);
const vue = $('#vue');
let filtre = '';
let apercu = null; // import en attente de confirmation (non enregistré)

// Thèmes de couleurs : choix propre à chaque appareil
const THEMES = {
  bleu: '#1877f2', vert: '#16a34a', violet: '#7c3aed',
  orange: '#ea580c', bordeaux: '#9f1239', sombre: '#1e293b',
};
function themeCourant() {
  try { return localStorage.getItem('bulletin-theme') || 'bleu'; } catch { return 'bleu'; }
}
function appliquerTheme(nom) {
  Object.keys(THEMES).forEach(t => document.documentElement.classList.remove('theme-' + t));
  if (nom && nom !== 'bleu') document.documentElement.classList.add('theme-' + nom);
  try { localStorage.setItem('bulletin-theme', nom || 'bleu'); } catch { /* ignoré */ }
}
appliquerTheme(themeCourant());

// Détecte l'appareil pour adapter le style (iPhone, Mac, Windows, Android)
function detecterPlateforme() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'plat-ios';
  if (/Android/.test(ua)) return 'plat-android';
  if (/Macintosh|Mac OS X/.test(ua)) return 'plat-mac';
  if (/Windows/.test(ua)) return 'plat-windows';
  return 'plat-autre';
}
document.documentElement.classList.add(detecterPlateforme());
let matiereEnAttente = null; // matière en attente de la question « toutes les classes ? »

/* ================= Données ================= */

function nouvelEtat() {
  return { ecole: 'G5 School', annee: '2026-2027', trim: 'Premier', classes: [], classeActive: null, mise: { ...MISE_PAR_DEFAUT }, logo: null, admin: null, comptes: [] };
}

function nouvelleClasse(nom) {
  return { id: uid('c'), nom, matieres: [], eleves: [] };
}

// Accepte la version actuelle, la version à une classe (v2) et les sauvegardes JSON.
function normaliser(d) {
  const e = { ...nouvelEtat(), ...(d || {}) };
  e.mise = { ...MISE_PAR_DEFAUT, ...(e.mise || {}) };
  e.logo = e.logo || null;
  if (!e.ecole || e.ecole === 'Bulletin de notes') e.ecole = 'G5 School';
  e.admin = e.admin || null;
  e.comptes = Array.isArray(e.comptes) ? e.comptes : [];
  if (d && !Array.isArray(d.classes)) {
    e.classes = (d.matieres || d.eleves)
      ? [{ ...nouvelleClasse(d.classe || 'Classe 1'), matieres: d.matieres || [], eleves: d.eleves || [] }]
      : [];
  }
  e.classes = e.classes.slice(0, MAX_CLASSES);
  if (!e.classes.some(c => c.id === e.classeActive)) e.classeActive = e.classes[0]?.id ?? null;
  return e;
}

function charger() {
  try {
    const d = JSON.parse(localStorage.getItem(CLE) || 'null')
      || JSON.parse(localStorage.getItem(ANCIENNE_CLE) || 'null');
    return normaliser(d);
  } catch {
    return normaliser(null);
  }
}

let etat = charger();
const cl = () => etat.classes.find(c => c.id === etat.classeActive) || null;

function sauver() {
  try {
    localStorage.setItem(CLE, JSON.stringify(etat));
    flash('Enregistré');
  } catch {
    flash('Sauvegarde indisponible');
  }
}

let flashT;
function flash(msg) {
  const s = $('#statut');
  s.textContent = msg;
  clearTimeout(flashT);
  flashT = setTimeout(() => (s.textContent = ''), 1500);
}

const uid = prefixe => prefixe + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* ================= Utilitaires ================= */

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

const nb = x => (x === null || x === undefined ? '—' : String(+x.toFixed(2)));
const f2 = x => (x === null || x === undefined ? '—' : x.toFixed(2));
const initiales = nom => nom.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
const stat = (valeur, libelle) => `<div class="stat"><b>${valeur}</b><small>${libelle}</small></div>`;

// Clé de comparaison : sans accents, sans casse, sans ordre des mots
// (« DUPONT Jean » = « Jean Dupont »).
const cle = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');

// Une matière porte trois notes : interrogation, devoir et composition.
// Moyenne de classe = moyenne(interrogation, devoir) ; note définitive = moyenne(moyenne de classe, composition).
// Les notes absentes ne comptent pas. Ancien format (un seul nombre) = note de composition.
function detailNote(e, mid) {
  const v = e.notes[mid];
  if (v === undefined || v === null) return {};
  if (typeof v === 'number') return { comp: v };
  return v;
}

const moyenneDe = valeurs => {
  const v = valeurs.filter(x => typeof x === 'number');
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

function noteDef(e, mid) {
  const d = detailNote(e, mid);
  const def = moyenneDe([moyenneDe([d.inter, d.dev]), d.comp]);
  return def === null ? undefined : def;
}

function moyenne(c, eleve) {
  let total = 0, coefs = 0;
  c.matieres.forEach(m => {
    const n = noteDef(eleve, m.id);
    if (n !== undefined) { total += n * m.coef; coefs += m.coef; }
  });
  return coefs ? total / coefs : null;
}

function rangDe(moy, toutes) {
  if (moy === null) return null;
  return 1 + toutes.filter(x => x !== null && x > moy).length;
}

function appreciation(moy) {
  if (moy === null) return '—';
  if (moy >= 16) return 'Très bien';
  if (moy >= 14) return 'Bien';
  if (moy >= 12) return 'Assez bien';
  if (moy >= 10) return 'Passable';
  return 'Insuffisant';
}

function classement(c) {
  const moys = c.eleves.map(e => moyenne(c, e));
  return c.eleves.map((e, i) => ({ e, moy: moys[i], rang: rangDe(moys[i], moys) }));
}

const sansClasse = () =>
  '<div class="carte vide">Aucune classe sélectionnée. Ouvrez ou importez une classe dans l\'onglet Classes.</div>';

/* ================= Import des listes ================= */

function lireTexte(fichier) {
  return new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = ko;
    r.readAsText(fichier, 'utf-8');
  });
}

function detecterSeparateur(lignes) {
  const compte = s => lignes.reduce((n, l) => n + (l.split(s).length - 1), 0);
  const meilleur = [';', '\t', ','].map(s => [s, compte(s)]).reduce((a, b) => (b[1] > a[1] ? b : a));
  return meilleur[1] > 0 ? meilleur[0] : ',';
}

// Découpe une ligne en respectant les guillemets.
function decouper(ligne, sep) {
  const out = [];
  let cur = '', entre = false;
  for (const ch of ligne) {
    if (ch === '"') entre = !entre;
    else if (ch === sep && !entre) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

// Renvoie [{classe, nom}] à partir du texte d'un fichier (lignes séparées par des retours à la ligne,
// colonnes séparées par ; , ou tabulation).
function analyser(texte, nomFichier) {
  const lignes = texte.replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!lignes.length) return [];

  const sep = detecterSeparateur(lignes);
  const tableau = lignes.map(l => decouper(l, sep));

  // Ligne d'en-tête : cherchée parmi les 10 premières lignes (un titre peut précéder le tableau).
  const iEntete = tableau.slice(0, 10).findIndex(cols =>
    cols.some(c => /nom|élève|eleve|prénom|prenom|classe/i.test(c)) &&
    (cols.length >= 2 || /^(nom|élèves?|eleves?|nom et pr[ée]nom|nom complet)$/i.test(cols[0])));
  const entete = iEntete >= 0 ? tableau[iEntete].map(c => c.toLowerCase()) : null;
  const donnees = tableau.slice(iEntete >= 0 ? iEntete + 1 : 0);

  const iPrenom = entete ? entete.findIndex(c => /^pr[ée]nom$/.test(c)) : -1;
  const iNom = entete ? entete.findIndex(c => /nom|élève|eleve/.test(c) && !/^pr[ée]nom$/.test(c)) : -1;
  const iClasse = entete ? entete.findIndex(c => /classe/.test(c)) : -1;
  const defaut = nomFichier.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Classe';

  const sortie = [];
  donnees.forEach(cols => {
    // Sans en-tête (PDF, texte) : premier champ contenant des lettres, qui n'est pas un numéro.
    const col = iNom >= 0 ? iNom : (entete ? 0 : cols.findIndex(c => /[a-zA-ZÀ-ÿ]{2}/.test(c) && !/^\d/.test(c)));
    let nom = (cols[col] || '').trim();
    if (iPrenom >= 0 && cols[iPrenom]) nom = `${nom} ${cols[iPrenom]}`.trim();
    if (!nom || !/[a-zA-ZÀ-ÿ]/.test(nom)) return;
    // Lignes de titre ou de pied de page
    if (!entete && /\b(liste|classe|élèves?|eleves?|bulletin|total|effectif|page)\b/i.test(nom)) return;
    const classe = (iClasse >= 0 && cols[iClasse] ? cols[iClasse] : defaut).trim();
    sortie.push({ classe, nom });
  });
  return sortie;
}

function lireBinaire(fichier) {
  return new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = ko;
    r.readAsArrayBuffer(fichier);
  });
}

/* ----- Word (.docx) : un .docx est une archive ZIP contenant word/document.xml ----- */

async function lireZip(buf) {
  const v = new DataView(buf);
  let fin = -1;
  for (let i = buf.byteLength - 22; i >= 0; i--) {
    if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  }
  if (fin < 0) throw new Error('archive Word illisible');
  const nombre = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  const dec = new TextDecoder('utf-8');
  const entrees = {};
  for (let n = 0; n < nombre; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const lNom = v.getUint16(p + 28, true);
    const lExtra = v.getUint16(p + 30, true);
    const lCom = v.getUint16(p + 32, true);
    entrees[dec.decode(new Uint8Array(buf, p + 46, lNom))] = {
      methode: v.getUint16(p + 10, true),
      taille: v.getUint32(p + 20, true),
      decalage: v.getUint32(p + 42, true),
    };
    p += 46 + lNom + lExtra + lCom;
  }
  return entrees;
}

async function extraireZip(buf, entree) {
  const v = new DataView(buf);
  const d = entree.decalage;
  const debut = d + 30 + v.getUint16(d + 26, true) + v.getUint16(d + 28, true);
  const octets = new Uint8Array(buf, debut, entree.taille);
  if (entree.methode === 0) return octets;
  if (entree.methode === 8) {
    const flux = new Blob([octets]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(flux).arrayBuffer());
  }
  throw new Error('compression Word non prise en charge');
}

async function texteDuDocx(fichier) {
  const buf = await lireBinaire(fichier);
  const entree = (await lireZip(buf))['word/document.xml'];
  if (!entree) throw new Error('document Word illisible');
  const xml = new TextDecoder('utf-8').decode(await extraireZip(buf, entree));
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

  const texteParagraphe = p => Array.from(p.getElementsByTagNameNS(W, 't')).map(t => t.textContent).join('');
  const lignes = [];
  const corps = doc.getElementsByTagNameNS(W, 'body')[0];
  Array.from(corps.children).forEach(el => {
    if (el.localName === 'p') {
      lignes.push(texteParagraphe(el));
    } else if (el.localName === 'tbl') {
      // Chaque ligne de tableau devient une ligne de colonnes séparées par des tabulations
      Array.from(el.getElementsByTagNameNS(W, 'tr')).forEach(tr => {
        lignes.push(Array.from(tr.getElementsByTagNameNS(W, 'tc'))
          .map(tc => Array.from(tc.getElementsByTagNameNS(W, 'p')).map(texteParagraphe).join(' '))
          .join('\t'));
      });
    }
  });
  return lignes.join('\n');
}

/* ----- PDF : lecture du texte avec pdf.js (chargé à la demande depuis cdnjs) ----- */

const PDFJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
let pdfjsPret = null;

function chargerPdfJs() {
  if (!pdfjsPret) {
    pdfjsPret = new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = PDFJS_URL + 'pdf.min.js';
      s.onload = () => {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_URL + 'pdf.worker.min.js';
        ok(window.pdfjsLib);
      };
      s.onerror = () => { pdfjsPret = null; ko(new Error('lecteur PDF indisponible (connexion internet requise)')); };
      document.head.appendChild(s);
    });
  }
  return pdfjsPret;
}

async function texteDuPdf(fichier) {
  const lib = await chargerPdfJs();
  const pdf = await lib.getDocument({ data: new Uint8Array(await lireBinaire(fichier)) }).promise;
  const lignes = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const contenu = await (await pdf.getPage(p)).getTextContent();
    const morceaux = contenu.items
      .filter(i => i.str.trim())
      .map(i => ({ s: i.str, x: i.transform[4], y: Math.round(i.transform[5]), fin: i.transform[4] + (i.width || 0) }))
      .sort((a, b) => b.y - a.y || a.x - b.x);

    // Regroupe les morceaux de même hauteur en une ligne ; un écart horizontal important = tabulation
    let ligne = null;
    morceaux.forEach(m => {
      if (!ligne || Math.abs(ligne.y - m.y) > 2) {
        if (ligne) lignes.push(ligne.txt);
        ligne = { y: m.y, txt: m.s, fin: m.fin };
      } else {
        ligne.txt += (m.x - ligne.fin > 12 ? '\t' : ' ') + m.s;
        ligne.fin = m.fin;
      }
    });
    if (ligne) lignes.push(ligne.txt);
  }
  return lignes.join('\n');
}

async function texteDuFichier(fichier) {
  const ext = (fichier.name.split('.').pop() || '').toLowerCase();
  if (ext === 'csv' || ext === 'txt') return lireTexte(fichier);
  if (ext === 'docx') return texteDuDocx(fichier);
  if (ext === 'pdf') return texteDuPdf(fichier);
  if (ext === 'doc') throw new Error('ancien format Word (.doc) : enregistrez le fichier en .docx');
  throw new Error('format non pris en charge (CSV, TXT, DOCX ou PDF)');
}

async function preparerImport(fichiers) {
  const groupes = new Map(); // clé de classe -> {classe, eleves: [{nom, cle}]}
  const avert = [];
  for (const f of fichiers) {
    let lignes;
    try {
      lignes = analyser(await texteDuFichier(f), f.name);
    } catch (err) {
      avert.push(`« ${f.name} » : ${err.message}.`);
      continue;
    }
    if (!lignes.length) avert.push(`« ${f.name} » : aucun élève trouvé.`);
    lignes.forEach(({ classe, nom }) => {
      const k = cle(classe);
      if (!groupes.has(k)) groupes.set(k, { classe, eleves: [] });
      groupes.get(k).eleves.push({ nom, cle: cle(nom) });
    });
  }
  return { groupes: [...groupes.values()], avert };
}

async function importerFichiers(fichiers) {
  if (!fichiers.length) return;
  apercu = await preparerImport(fichiers);
  location.hash = 'classes';
  rendre();
}

function confirmerImport() {
  // Fusionne les groupes dont le nom a pu être modifié dans l'aperçu.
  const parClasse = new Map();
  apercu.groupes.forEach(g => {
    const k = cle(g.classe);
    if (!parClasse.has(k)) parClasse.set(k, { classe: g.classe, eleves: [] });
    parClasse.get(k).eleves.push(...g.eleves);
  });

  const nouvelles = [...parClasse.keys()].filter(k => !etat.classes.some(c => cle(c.nom) === k)).length;
  if (etat.classes.length + nouvelles > MAX_CLASSES) {
    return alert(`Limite de ${MAX_CLASSES} classes dépassée : ${etat.classes.length} existante(s) + ${nouvelles} nouvelle(s). Supprimez une classe ou réduisez l'import.`);
  }

  parClasse.forEach((g, k) => {
    let c = etat.classes.find(x => cle(x.nom) === k);
    if (!c) {
      c = nouvelleClasse(g.classe);
      etat.classes.push(c);
    }
    g.eleves.forEach(e => {
      if (!c.eleves.some(x => cle(x.nom) === e.cle)) c.eleves.push({ id: uid('e'), nom: e.nom, notes: {} });
    });
  });

  if (!cl() && etat.classes.length) etat.classeActive = etat.classes[0].id;
  const nb_classes = parClasse.size;
  apercu = null;
  sauver();
  rendre();
  flash(`${nb_classes} classe(s) importée(s)`);
}

function vueApercu() {
  if (!apercu) return '';
  const avert = apercu.avert.map(a => `<p class="alerte">${esc(a)}</p>`).join('');
  const blocs = apercu.groupes.map((g, i) => {
    const doublons = g.eleves.length - new Set(g.eleves.map(e => e.cle)).size;
    const existe = etat.classes.some(c => cle(c.nom) === cle(g.classe));
    return `
      <div class="carte apercu">
        <div class="ligne">
          <input value="${esc(g.classe)}" data-apercu-classe="${i}" aria-label="Nom de la classe">
          <span class="badge">${g.eleves.length} élève(s)</span>
          <span class="badge ${existe ? '' : 'fort'}">${existe ? 'classe existante : fusion' : 'nouvelle classe'}</span>
        </div>
        ${doublons ? `<p class="gris">${doublons} doublon(s) seront ignorés.</p>` : ''}
        <ul class="apercu-liste">${g.eleves.map(e => `<li>${esc(e.nom)}</li>`).join('')}</ul>
      </div>`;
  }).join('');

  return `
    <div class="carte">
      <h2>Aperçu de l'import</h2>
      ${avert}
      ${apercu.groupes.length
        ? '<p class="gris">Vérifiez les noms des classes et les élèves avant de confirmer. Les élèves déjà présents ne sont pas dupliqués.</p>'
        : '<p class="vide">Rien à importer.</p>'}
      <div class="ligne-actions">
        ${apercu.groupes.length ? '<button class="bouton" data-action="confirmerImport">Confirmer l\'import</button>' : ''}
        <button class="bouton secondaire" data-action="annulerImport">Annuler</button>
      </div>
    </div>${blocs}`;
}

// Liste déroulante des enseignants définis dans la page Enseignants
function optionsEnseignants(selection) {
  const liste = etat.comptes.map(cp =>
    `<option value="${cp.id}" ${cp.id === selection ? 'selected' : ''}>${esc(cp.nom)}</option>`).join('');
  const vide = etat.comptes.length ? '— Choisir l\'enseignant —' : '— Aucun enseignant défini —';
  return `<option value="">${vide}</option>${liste}`;
}

// Ajoute une matière à une classe, sauf si la classe la possède déjà.
function ajouterMatiereA(c, nom, coef, prof = '', profId = '') {
  if (c.matieres.some(m => cle(m.nom) === cle(nom))) return false;
  c.matieres.push({ id: uid('m'), nom, coef, prof, profId });
  return true;
}

function panelAttenteMatiere(c) {
  const m = matiereEnAttente;
  const autres = etat.classes.filter(x => x.id !== c.id);
  return `
    <div class="carte apercu">
      <h2>Ajouter « ${esc(m.nom)} » (coef ${nb(m.coef)})</h2>
      <p>Voulez-vous aussi l'ajouter dans les autres classes ?</p>
      <p class="gris">${autres.map(x => esc(x.nom)).join(', ')}</p>
      <div class="ligne-actions">
        <button class="bouton" data-action="matiereToutes">Oui, dans toutes les classes</button>
        <button class="bouton secondaire" data-action="matiereSeule">Non, seulement dans ${esc(c.nom)}</button>
        <button class="bouton secondaire" data-action="matiereAnnuler">Annuler</button>
      </div>
    </div>`;
}

/* ================= Lecture Firebase (étape 9 : lecture seule des classes) ================= */

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBetTUHIiUezGNhXywRKdlvCn_duU3-ORw",
  authDomain: "bulletin-de-notes-gestion.firebaseapp.com",
  projectId: "bulletin-de-notes-gestion",
  storageBucket: "bulletin-de-notes-gestion.firebasestorage.app",
  messagingSenderId: "516784925636",
  appId: "1:516784925636:web:f3928d23a4e17d613cd291"
};
const DOMAINE_TECH = "@bulletins-g5.com";

let fbModules = null;     // modules Firebase chargés à la demande
let fbDb = null;
let fbAuth = null;
let diagnosticFb = null;  // résultat du test de lecture affiché sur l'accueil

async function chargerFirebase() {
  if (fbModules) return fbModules;
  const appMod = await import("https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js");
  const authMod = await import("https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js");
  const fsMod = await import("https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js");
  const instance = appMod.initializeApp(FIREBASE_CONFIG);
  fbAuth = authMod.getAuth(instance);
  fbDb = fsMod.getFirestore(instance);
  fbModules = { auth: authMod, fs: fsMod };
  return fbModules;
}

// Ouvre la session Firebase de l'administrateur puis lit la liste des classes
async function diagnosticLecture(identifiant, mdp) {
  try {
    const { auth, fs } = await chargerFirebase();
    await auth.signInWithEmailAndPassword(fbAuth, identifiant.trim().toLowerCase() + DOMAINE_TECH, mdp);
    const snap = await fs.getDocs(fs.collection(fbDb, "classes"));
    return { ok: true, classes: snap.docs.map(d => d.id) };
  } catch (err) {
    return { ok: false, erreur: err.code || err.message };
  }
}

function blocFirebase() {
  if (!diagnosticFb) return "";
  if (diagnosticFb.attente) return '<div class="carte">Lecture de la base Firebase en cours…</div>';
  if (!diagnosticFb.ok) {
    return `<div class="carte"><h2>Base Firebase</h2>
      <p class="alerte">Lecture impossible : ${esc(diagnosticFb.erreur)}</p></div>`;
  }
  const liste = diagnosticFb.classes.length ? ` (${diagnosticFb.classes.map(esc).join(", ")})` : "";
  return `<div class="carte"><h2>Base Firebase</h2>
    <p>Connexion réussie. Classes lues dans la base : <b>${diagnosticFb.classes.length}</b>${liste}</p></div>`;
}

/* ================= Synchronisation de la structure vers Firebase (administrateur) ================= */

// Envoie classes, matières, élèves et enseignants vers Firestore.
// Les notes seront envoyées à l'étape suivante.
async function synchroniserVersFirebase() {
  const { fs } = await chargerFirebase();
  if (!fbAuth.currentUser) {
    throw new Error("session Firebase absente : reconnectez-vous en administrateur");
  }
  let total = 0;

  for (const cp of etat.comptes) {
    await fs.setDoc(fs.doc(fbDb, "enseignants", cp.identifiant), { nom: cp.nom }, { merge: true });
    total++;
  }

  for (const c of etat.classes) {
    await fs.setDoc(fs.doc(fbDb, "classes", c.id), { nom: c.nom }, { merge: true });
    total++;
    for (const m of c.matieres) {
      const enseignant = etat.comptes.find(x => x.id === m.profId)?.identifiant || "";
      await fs.setDoc(fs.doc(fbDb, "classes", c.id, "matieres", m.id),
        { nom: m.nom, coef: m.coef, enseignant }, { merge: true });
      total++;
    }
    for (const e of c.eleves) {
      await fs.setDoc(fs.doc(fbDb, "classes", c.id, "eleves", e.id),
        { nom: e.nom, matricule: e.matricule || "", sexe: e.sexe || "", statut: e.statut || "" }, { merge: true });
      total++;
    }
  }
  return total;
}

/* ================= Comptes Firebase des enseignants (créés par l'administrateur) ================= */

// Crée le compte Firebase d'un enseignant avec une application secondaire :
// l'administrateur reste connecté sur le site.
async function creerCompteFirebase(identifiant, mdp) {
  const appMod = await import("https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js");
  const authMod = await import("https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js");
  const secondaire = appMod.initializeApp(FIREBASE_CONFIG, "creation-" + Date.now());
  try {
    const auth2 = authMod.getAuth(secondaire);
    await authMod.createUserWithEmailAndPassword(auth2, identifiant + DOMAINE_TECH, mdp);
    await authMod.signOut(auth2);
  } finally {
    await appMod.deleteApp(secondaire);
  }
}

/* ================= Notes partagées (Firestore) ================= */

// Connexion à Firebase avec le même identifiant et mot de passe que le site
async function connecterFirebase(identifiant, mdp) {
  const { auth } = await chargerFirebase();
  await auth.signInWithEmailAndPassword(fbAuth, identifiant.trim().toLowerCase() + DOMAINE_TECH, mdp);
}

// Envoie les trois notes d'une matière pour un élève vers Firestore (ou les supprime si vides)
async function enregistrerNoteFb(classeId, eleveId, matiereId, d) {
  if (!fbAuth || !fbAuth.currentUser) return;
  const { fs } = await chargerFirebase();
  const ref = fs.doc(fbDb, "classes", classeId, "eleves", eleveId, "notes", matiereId);
  if (Object.keys(d).length) await fs.setDoc(ref, d);
  else await fs.deleteDoc(ref);
}

// Récupère les notes depuis Firestore.
// Administrateur : toutes les notes. Enseignant : uniquement celles de ses matières.
async function chargerNotesFb() {
  const { fs } = await chargerFirebase();
  if (session?.role === "admin") {
    for (const c of etat.classes) {
      for (const e of c.eleves) {
        const snap = await fs.getDocs(fs.collection(fbDb, "classes", c.id, "eleves", e.id, "notes"));
        snap.forEach(d => { e.notes[d.id] = d.data(); });
      }
    }
  } else {
    const compte = compteCourant();
    if (!compte) return;
    for (const a of affectationsValides(compte)) {
      for (const e of a.classe.eleves) {
        const snap = await fs.getDoc(fs.doc(fbDb, "classes", a.classeId, "eleves", e.id, "notes", a.matiereId));
        if (snap.exists()) e.notes[a.matiereId] = snap.data();
      }
    }
  }
}

/* ================= Chargement de la structure depuis Firebase ================= */

const ADMIN_ID = "026619";

// Lit enseignants, classes, matières et élèves dans Firestore, pour reconstruire le site dans ce navigateur
async function chargerStructureFb() {
  const { fs } = await chargerFirebase();
  const comptes = [];
  if (session?.role === "admin") {
    const snap = await fs.getDocs(fs.collection(fbDb, "enseignants"));
    snap.forEach(d => comptes.push({ id: d.id, identifiant: d.id, nom: d.data().nom || d.id, affectations: [] }));
  } else {
    const snap = await fs.getDoc(fs.doc(fbDb, "enseignants", session.id));
    comptes.push({ id: session.id, identifiant: session.id, nom: snap.data()?.nom || session.id, affectations: [] });
  }

  const classes = [];
  const csnap = await fs.getDocs(fs.collection(fbDb, "classes"));
  for (const cd of csnap.docs) {
    const c = { id: cd.id, nom: cd.data().nom || cd.id, matieres: [], eleves: [] };
    const msnap = await fs.getDocs(fs.collection(fbDb, "classes", cd.id, "matieres"));
    msnap.forEach(m => {
      const v = m.data();
      const cp = comptes.find(x => x.identifiant === v.enseignant);
      c.matieres.push({ id: m.id, nom: v.nom, coef: v.coef, prof: cp?.nom || "", profId: cp?.id || "" });
    });
    const esnap = await fs.getDocs(fs.collection(fbDb, "classes", cd.id, "eleves"));
    esnap.forEach(e => {
      const v = e.data();
      c.eleves.push({ id: e.id, nom: v.nom, matricule: v.matricule || "", sexe: v.sexe || "", statut: v.statut || "", notes: {} });
    });
    classes.push(c);
  }
  return { comptes, classes };
}

/* ================= Suppressions propagées vers Firebase ================= */

async function supprimerEleveFb(classeId, eleveId) {
  const { fs } = await chargerFirebase();
  const notes = await fs.getDocs(fs.collection(fbDb, "classes", classeId, "eleves", eleveId, "notes"));
  for (const d of notes.docs) await fs.deleteDoc(d.ref);
  await fs.deleteDoc(fs.doc(fbDb, "classes", classeId, "eleves", eleveId));
}

async function supprimerMatiereFb(classeId, matiereId) {
  const { fs } = await chargerFirebase();
  const eleves = await fs.getDocs(fs.collection(fbDb, "classes", classeId, "eleves"));
  for (const e of eleves.docs) {
    const notes = await fs.getDocs(fs.collection(fbDb, "classes", classeId, "eleves", e.id, "notes"));
    for (const d of notes.docs) if (d.id === matiereId) await fs.deleteDoc(d.ref);
  }
  await fs.deleteDoc(fs.doc(fbDb, "classes", classeId, "matieres", matiereId));
}

async function supprimerClasseFb(classeId) {
  const { fs } = await chargerFirebase();
  const eleves = await fs.getDocs(fs.collection(fbDb, "classes", classeId, "eleves"));
  for (const e of eleves.docs) await supprimerEleveFb(classeId, e.id);
  const matieres = await fs.getDocs(fs.collection(fbDb, "classes", classeId, "matieres"));
  for (const m of matieres.docs) await fs.deleteDoc(m.ref);
  await fs.deleteDoc(fs.doc(fbDb, "classes", classeId));
}

// Supprime la fiche de l'enseignant (il ne pourra plus se connecter) et le retire de ses matières
async function supprimerEnseignantFb(identifiant) {
  const { fs } = await chargerFirebase();
  await fs.deleteDoc(fs.doc(fbDb, "enseignants", identifiant));
  const classes = await fs.getDocs(fs.collection(fbDb, "classes"));
  for (const c of classes.docs) {
    const matieres = await fs.getDocs(fs.collection(fbDb, "classes", c.id, "matieres"));
    for (const m of matieres.docs) {
      if (m.data().enseignant === identifiant) await fs.updateDoc(m.ref, { enseignant: "" });
    }
  }
}

async function retirerEnseignantMatiereFb(classeId, matiereId) {
  const { fs } = await chargerFirebase();
  await fs.updateDoc(fs.doc(fbDb, "classes", classeId, "matieres", matiereId), { enseignant: "" });
}

/* ================= Vidage de la base partagée (administrateur) ================= */

async function viderFirebase() {
  const { fs, auth } = await chargerFirebase();
  if (!fbAuth.currentUser) {
    throw new Error("session Firebase absente : reconnectez-vous en administrateur");
  }
  const classes = await fs.getDocs(fs.collection(fbDb, "classes"));
  for (const c of classes.docs) await supprimerClasseFb(c.id);
  const enseignants = await fs.getDocs(fs.collection(fbDb, "enseignants"));
  for (const e of enseignants.docs) await fs.deleteDoc(e.ref);
  await auth.signOut(fbAuth);
}

/* ================= Comptes, connexion et accès par matière ================= */

let session = null;        // { role: 'admin' } ou { role: 'enseignant', id }
let accesSaisie = null;    // { classeId, matiereId } choisi par l'enseignant
let erreurConnexion = '';

// Empreinte du mot de passe (SHA-256 avec sel). Repli si le navigateur n'offre pas crypto.subtle.
async function hacher(sel, mdp) {
  const texte = `${sel}|${mdp}`;
  if (window.crypto && crypto.subtle) {
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte));
    return Array.from(new Uint8Array(h)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 2166136261;
  for (const ch of texte) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return 'x' + h.toString(16);
}

function identifiantPris(identifiant) {
  return (etat.admin && etat.admin.identifiant === identifiant) || etat.comptes.some(c => c.identifiant === identifiant);
}

// Connexion : Firebase vérifie l'identifiant et le mot de passe, pour tout navigateur
async function connecter(identifiant, mdp) {
  const id = (identifiant || "").trim().toLowerCase();
  try {
    await connecterFirebase(id, mdp);
  } catch (err) {
    const mauvais = ["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found", "auth/invalid-email"];
    erreurConnexion = mauvais.includes(err.code)
      ? "Identifiant ou mot de passe incorrect."
      : "Connexion impossible : " + (err.code || err.message);
    return false;
  }
  if (id === ADMIN_ID) {
    session = { role: "admin" };
    return true;
  }
  const { auth, fs } = await chargerFirebase();
  const snap = await fs.getDoc(fs.doc(fbDb, "enseignants", id));
  if (!snap.exists()) {
    await auth.signOut(fbAuth);
    erreurConnexion = "Ce compte n'est pas un enseignant enregistré.";
    return false;
  }
  session = { role: "enseignant", id };
  return true;
}

function compteCourant() {
  return session?.role === 'enseignant' ? etat.comptes.find(c => c.id === session.id) || null : null;
}

// Affectations de l'enseignant : celles qui ont été données, plus les matières dont il est le professeur
function affectationsValides(compte) {
  const liste = [...(compte.affectations || [])];
  etat.classes.forEach(c => c.matieres.forEach(m => {
    if (m.profId === compte.id && !liste.some(a => a.classeId === c.id && a.matiereId === m.id)) {
      liste.push({ classeId: c.id, matiereId: m.id });
    }
  }));
  return liste.map(a => {
    const classe = etat.classes.find(c => c.id === a.classeId);
    const matiere = classe?.matieres.find(m => m.id === a.matiereId);
    return classe && matiere ? { classeId: a.classeId, matiereId: a.matiereId, classe, matiere } : null;
  }).filter(Boolean);
}

// Avancement des saisies d'un enseignant : un élève est « complet » dans une matière
// quand ses trois notes (interrogation, devoir, composition) sont saisies.
function suiviEnseignant(compte) {
  const lignes = affectationsValides(compte).map(a => {
    const eleves = a.classe.eleves;
    let saisis = 0, complets = 0;
    eleves.forEach(e => {
      const d = detailNote(e, a.matiereId);
      const n = ['inter', 'dev', 'comp'].filter(t => typeof d[t] === 'number').length;
      if (n > 0) saisis++;
      if (n === 3) complets++;
    });
    return { ...a, total: eleves.length, saisis, complets };
  });
  const classes = new Set(lignes.map(l => l.classeId));
  const classesTerminees = [...classes].filter(cid =>
    lignes.filter(l => l.classeId === cid).every(l => l.total > 0 && l.complets === l.total)).length;
  const total = lignes.reduce((s, l) => s + l.total, 0);
  const complets = lignes.reduce((s, l) => s + l.complets, 0);
  const saisis = lignes.reduce((s, l) => s + l.saisis, 0);
  const pct = total ? Math.round(complets / total * 100) : 0;
  const statut = !lignes.length ? 'Aucune matière' : saisis === 0 ? 'Aucune note' : complets === total ? 'Terminé' : 'En cours';
  return { lignes, classes: classes.size, classesTerminees, total, complets, saisis, pct, statut };
}

const classeStatut = s => ({ 'Terminé': 'termine', 'En cours': 'cours' }[s] || 'aucun');

// Tableau de suivi affiché à l'administrateur
function vueSuivi() {
  if (!etat.comptes.length) return '<div class="carte vide">Aucun enseignant défini.</div>';
  const suivis = etat.comptes.map(cp => ({ cp, s: suiviEnseignant(cp) }));
  const termines = suivis.filter(x => x.s.statut === 'Terminé').length;
  const lignes = suivis.map(({ cp, s }) => `
    <tr>
      <td class="gauche"><b>${esc(cp.nom)}</b></td>
      <td>${s.lignes.length}</td>
      <td>${s.classes}</td>
      <td>${s.classesTerminees} / ${s.classes}</td>
      <td>${s.complets} / ${s.total}</td>
      <td><div class="barre"><span style="width:${s.pct}%"></span></div><small>${s.pct} %</small></td>
      <td><span class="statut-${classeStatut(s.statut)}">${s.statut}</span></td>
    </tr>`).join('');

  return `
    <div class="carte">
      <h2>Suivi des saisies de notes</h2>
      <p>${termines} enseignant(s) sur ${etat.comptes.length} ont terminé leurs saisies.</p>
      <p class="gris petit">Élèves complets : élèves dont les trois notes (interrogation, devoir, composition) sont saisies dans la matière.
        Classe terminée : tous ses élèves sont complets dans toutes les matières de l'enseignant.</p>
      <table class="saisie suivi">
        <thead>
          <tr>
            <th class="gauche">Enseignant</th><th>Matières</th><th>Classes</th><th>Classes terminées</th>
            <th>Élèves complets</th><th>Avancement</th><th>Statut</th>
          </tr>
        </thead>
        <tbody>${lignes}</tbody>
      </table>
      <p class="gris petit">Ce suivi lit les notes enregistrées dans ce navigateur. Les saisies faites sur un autre ordinateur
        n'apparaissent ici qu'une fois le site relié à un serveur.</p>
    </div>`;
}

function vueCreationAdmin() {
  return `
    <div class="carte connexion">
      <h2>Création du compte administrateur</h2>
      <p class="gris">Ce compte gère les classes, les matières et les enseignants. Il n'est créé qu'une seule fois.</p>
      <form class="colonne" data-form="creerAdmin">
        <label>Identifiant<input name="identifiant" required autocomplete="username"></label>
        <label>Mot de passe (6 caractères minimum)<input name="mdp" type="password" required autocomplete="new-password"></label>
        <label>Confirmer le mot de passe<input name="mdp2" type="password" required autocomplete="new-password"></label>
        <button class="bouton">Créer le compte</button>
      </form>
      ${erreurConnexion ? `<p class="alerte">${esc(erreurConnexion)}</p>` : ''}
    </div>`;
}

function vueConnexion() {
  return `
    <div class="carte connexion">
      <h2>Connexion</h2>
      <p class="gris">Entrez votre identifiant et votre mot de passe.</p>
      <form class="colonne" data-form="connexion">
        <label>Identifiant<input name="identifiant" required autocomplete="username"></label>
        <label>Mot de passe<input name="mdp" type="password" required autocomplete="current-password"></label>
        <button class="bouton">Se connecter</button>
      </form>
      ${erreurConnexion ? `<p class="alerte">${esc(erreurConnexion)}</p>` : ''}
    </div>`;
}

document.getElementById('deconnexion').addEventListener('click', () => {
  session = null;
  accesSaisie = null;
  erreurConnexion = '';
  location.hash = '';
  rendre();
});

/* ================= Vues ================= */

const vues = {

  accueil() {
    const c = cl();
    let resume = '<div class="carte vide">Aucune classe. Importez vos listes dans l\'onglet Classes.</div>';
    if (c) {
      const cls = classement(c);
      const valeurs = cls.map(x => x.moy).filter(m => m !== null);
      const moyClasse = valeurs.length ? valeurs.reduce((a, b) => a + b, 0) / valeurs.length : null;
      const meilleure = valeurs.length ? Math.max(...valeurs) : null;
      const tops = cls.filter(x => x.moy !== null).sort((a, b) => b.moy - a.moy).slice(0, 5);
      resume = `
        <div class="stats">
          ${stat(c.eleves.length, 'élèves')}
          ${stat(c.matieres.length, 'matières')}
          ${stat(f2(moyClasse), 'moyenne de classe')}
          ${stat(f2(meilleure), 'meilleure moyenne')}
        </div>
        <div class="carte">
          <h2>Meilleures moyennes : ${esc(c.nom)}</h2>
          ${tops.length
            ? `<ol class="classement">${tops.map(x => `<li><span>${esc(x.e.nom)}</span><b>${f2(x.moy)} / 20</b></li>`).join('')}</ol>`
            : '<p class="vide">Aucune note saisie pour le moment.</p>'}
        </div>`;
    }
    return `
      ${blocFirebase()}
      <div class="carte">
        <h2>${esc(etat.ecole)}</h2>
        <p class="gris">${esc(etat.trim)} trimestre · Année ${esc(etat.annee)} · ${etat.classes.length} / ${MAX_CLASSES} classes</p>
      </div>
      ${resume}`;
  },

  classes() {
    const n = etat.classes.length;
    const cartes = etat.classes.map(carteClasse).join('') || '<div class="carte vide">Aucune classe pour le moment.</div>';
    return `
      <div class="carte">
        <h2>Importer des listes</h2>
        <p class="gris">Fichiers CSV, TXT, Word (.docx) ou PDF, jusqu'à ${MAX_CLASSES} classes au total (${n} actuellement). Chaque fichier peut contenir une classe, ou plusieurs si la colonne « Classe » est présente.</p>
        <input type="file" accept=".csv,.txt,.docx,.pdf" multiple data-import-fichiers>
      </div>
      ${vueApercu()}
      <div class="carte">
        <h2>Créer une classe</h2>
        <form class="ligne" data-form="creerClasse">
          <input name="nom" placeholder="ex. 6e A" required>
          <button class="bouton">Créer</button>
        </form>
      </div>
      <h2 class="titre-section">Mes classes (${n} / ${MAX_CLASSES})</h2>
      ${cartes}`;
  },

  eleves() {
    const c = cl();
    if (!c) return sansClasse();
    const q = filtre.trim().toLowerCase();
    const liste = classement(c).filter(x => !q || x.e.nom.toLowerCase().includes(q));
    const formulaire = `
      <div class="carte">
        <h2>Ajouter un élève à ${esc(c.nom)}</h2>
        <form class="ligne" data-form="ajouterEleve">
          <input name="nom" placeholder="Nom et prénom" required>
          <button class="bouton">Ajouter</button>
        </form>
      </div>`;
    if (!c.matieres.length) {
      return formulaire + '<div class="carte vide">Ajoutez d\'abord des matières dans l\'onglet Matières.</div>';
    }
    return formulaire + (liste.map(x => carteEleve(c, x)).join('') || '<div class="carte vide">Aucun élève trouvé.</div>');
  },

  matieres() {
    const c = cl();
    if (!c) return sansClasse();
    const attente = matiereEnAttente ? panelAttenteMatiere(c) : '';
    const chips = c.matieres.map(m => `
      <div class="chip">
        <div><b>${esc(m.nom)}</b><br><small class="gris">coef ${nb(m.coef)}</small><br>
          <select class="prof-input" data-prof-select="${m.id}">${optionsEnseignants(m.profId || '')}</select></div>
        <button class="bouton danger petit" data-action="supprimerMatiere" data-id="${m.id}">Supprimer</button>
      </div>`).join('');
    return `
      ${attente}
      <div class="carte">
        <h2>Ajouter une matière à ${esc(c.nom)}</h2>
        <form class="ligne" data-form="ajouterMatiere">
          <input name="nom" placeholder="Nom de la matière" required>
          <input name="coef" type="number" min="0.5" step="0.5" placeholder="Coef." style="width:110px" required>
          <select name="profId">${optionsEnseignants('')}</select>
          <button class="bouton">Ajouter</button>
        </form>
      </div>
      <div class="carte">
        <h2>Matières (${c.matieres.length})</h2>
        ${c.matieres.length ? `<div class="liste-mat">${chips}</div>` : '<p class="vide">Aucune matière enregistrée.</p>'}
      </div>`;
  },

  bulletins() {
    const c = cl();
    if (!c) return sansClasse();
    const pret = pretPourBulletins(c);
    return `
      <div class="carte noprint">
        <h2>Bulletins : ${esc(c.nom)}</h2>
        <div class="ligne-actions">
          <button class="bouton" data-action="imprimer">Imprimer</button>
          <button class="bouton" data-action="telechargerPdf">Télécharger PDF</button>
          <button class="bouton secondaire" data-action="telecharger">Télécharger (HTML)</button>
        </div>
        <p class="gris">Aperçu ci-dessous : une page par élève.</p>
      </div>
      <div id="zone">${pret ? construireBulletins(c) : '<div class="carte vide">Ajoutez au moins une matière et un élève.</div>'}</div>`;
  },

  parametres() {
    const m = etat.mise;
    const options = TRIMESTRES.map(t => `<option ${t === etat.trim ? 'selected' : ''}>${t}</option>`).join('');
    return `
      <div class="carte">
        <h2>Informations générales</h2>
        <form class="grille" data-form="parametres">
          <label>Établissement<input name="ecole" value="${esc(etat.ecole)}"></label>
          <label>Quartier / adresse<input name="adresse" value="${esc(etat.adresse || '')}" placeholder="ex. Nyékonakpoè"></label>
          <label>Année scolaire<input name="annee" value="${esc(etat.annee)}"></label>
          <label>Trimestre<select name="trim">${options}</select></label>
          <button class="bouton">Enregistrer</button>
        </form>
      </div>
      <div class="carte">
        <h2>Thème du site</h2>
        <p class="gris">Choisissez les couleurs de l'affichage. Ce choix est propre à cet appareil.</p>
        <div class="pastilles">
          ${Object.keys(THEMES).map(t => `<button class="pastille ${t === themeCourant() ? 'choisie' : ''}"
            data-action="choisirTheme" data-theme="${t}" style="background:${THEMES[t]}"
            aria-label="Thème ${t}" title="${t}"></button>`).join('')}
        </div>
      </div>
      <div class="carte">
        <h2>Logo de l'établissement</h2>
        <div class="ligne-actions">
          ${etat.logo ? `<img src="${etat.logo}" class="logo-apercu" alt="Logo">` : '<span class="gris">Aucun logo téléversé.</span>'}
          <label class="bouton secondaire" style="cursor:pointer">Téléverser un logo
            <input type="file" accept="image/*" data-logo hidden>
          </label>
          ${etat.logo ? '<button class="bouton danger petit" data-action="supprimerLogo">Supprimer le logo</button>' : ''}
        </div>
        <p class="gris">Le logo apparaît en haut du bulletin et en filigrane en arrière-plan.</p>
      </div>
      <div class="carte">
        <h2>Mise en page du bulletin</h2>
        <form class="grille" data-form="mise">
          <label>Police<select name="police">${POLICES.map(p => `<option ${p === m.police ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
          <label>Taille du texte (px)<input name="taille" type="number" min="10" max="18" value="${m.taille}"></label>
          <label>Taille du titre (px)<input name="titre" type="number" min="14" max="34" value="${m.titre}"></label>
          <label>Couleur principale<input name="couleur" type="color" value="${m.couleur}"></label>
          <label>Intensité du filigrane<input name="filigrane" type="range" min="0" max="0.3" step="0.01" value="${m.filigrane}"></label>
        </form>
        <h3 class="gris">Aperçu</h3>
        <div id="apercuMise">${apercuMiseHtml()}</div>
      </div>
      <div class="carte">
        <h2>Synchronisation avec Firebase</h2>
        <p class="gris">Envoie les classes, les matières, les élèves et les enseignants vers la base partagée.
          Il faut être connecté en administrateur.</p>
        <div class="ligne-actions">
          <button class="bouton" data-action="synchroniser">Synchroniser avec Firebase</button>
        </div>
      </div>
      <div class="carte">
        <h2>Sauvegarde</h2>
        <p class="gris">Les données sont stockées dans ce navigateur. Exportez-les pour les garder ou les transférer sur un autre appareil.</p>
        <div class="ligne-actions">
          <button class="bouton secondaire" data-action="exporter">Exporter (JSON)</button>
          <label class="bouton secondaire" style="cursor:pointer">Importer
            <input type="file" accept="application/json" data-import-json hidden>
          </label>
          <button class="bouton danger" data-action="reinitialiser">Tout effacer</button>
        </div>
      </div>`;
  },
};

Object.assign(vues, {

  // Vue de l'enseignant : uniquement les matières qui lui sont attribuées
  saisie() {
    const compte = compteCourant();
    if (!compte) return vueConnexion();
    const aff = affectationsValides(compte);
    if (!aff.length) return '<div class="carte vide">Aucune matière ne vous est attribuée. Contactez l\'administrateur.</div>';

    if (!accesSaisie) {
      return `
        <div class="carte">
          <h2>Bonjour ${esc(compte.nom)}</h2>
          <p class="gris">Choisissez la matière et la classe à renseigner.</p>
          <div class="liste-aff">
            ${aff.map(a => `<button class="bouton" data-action="ouvrirSaisie" data-classe="${a.classeId}" data-matiere="${a.matiereId}">${esc(a.matiere.nom)} — ${esc(a.classe.nom)}</button>`).join('')}
          </div>
        </div>`;
    }

    const c = etat.classes.find(x => x.id === accesSaisie.classeId);
    const m = c?.matieres.find(x => x.id === accesSaisie.matiereId);
    if (!c || !m) { accesSaisie = null; return vues.saisie(); }
    etat.classeActive = c.id;

    const lignes = c.eleves.map(e => {
      const d = detailNote(e, m.id);
      const champ = t => `<td><input type="number" min="0" max="20" step="0.25" value="${d[t] ?? ''}"
        data-note-eleve="${e.id}" data-note-matiere="${m.id}" data-note-type="${t}"></td>`;
      return `<tr><td class="gauche">${esc(e.nom)}</td>${champ('inter')}${champ('dev')}${champ('comp')}
        <td><b data-def="${e.id}-${m.id}">${nb(noteDef(e, m.id))}</b></td></tr>`;
    }).join('');

    return `
      <div class="carte">
        <div class="ligne-entre">
          <h2>${esc(m.nom)} — ${esc(c.nom)}</h2>
          <button class="bouton secondaire petit" data-action="retourSaisie">Changer de matière</button>
        </div>
        <p class="gris">Interrogation, devoir et composition sur 20. La note définitive se calcule automatiquement.</p>
        ${c.eleves.length ? `
        <table class="saisie">
          <thead><tr><th class="gauche">Élève</th><th>Interrogation</th><th>Devoir</th><th>Composition</th><th>Définitive</th></tr></thead>
          <tbody>${lignes}</tbody>
        </table>` : '<p class="vide">Aucun élève dans cette classe.</p>'}
      </div>`;
  },

  // Gestion des enseignants : réservée à l'administrateur
  enseignants() {
    if (session?.role !== 'admin') return '<div class="carte vide">Accès réservé à l\'administrateur.</div>';
    const combos = etat.classes.flatMap(c => c.matieres.map(m =>
      `<option value="${c.id}|${m.id}">${esc(c.nom)} — ${esc(m.nom)}</option>`)).join('');

    const comptes = etat.comptes.map(cp => {
      const aff = affectationsValides(cp);
      return `
        <article class="carte">
          <div class="ligne-entre">
            <div>
              <h3>${esc(cp.nom)}</h3>
              <p class="gris">Identifiant : ${esc(cp.identifiant)}</p>
            </div>
            <button class="bouton danger petit" data-action="supprimerCompte" data-id="${cp.id}">Supprimer</button>
          </div>
          <div class="liste-aff">
            ${aff.length ? aff.map(a => `<span class="badge">${esc(a.matiere.nom)} — ${esc(a.classe.nom)}
              <button class="lien" data-action="retirerAffectation" data-id="${cp.id}" data-classe="${a.classeId}" data-matiere="${a.matiereId}">×</button></span>`).join('')
              : '<span class="gris">Aucune matière attribuée</span>'}
          </div>
          ${combos ? `
          <form class="ligne" data-form="ajouterAffectation" data-id="${cp.id}">
            <select name="affectation">${combos}</select>
            <button class="bouton petit">Attribuer</button>
          </form>` : ''}
          <form class="ligne" data-form="mdpEnseignant" data-id="${cp.id}">
            <input type="password" name="mdp" placeholder="Nouveau mot de passe" autocomplete="new-password">
            <button class="bouton secondaire petit">Changer le mot de passe</button>
          </form>
        </article>`;
    }).join('');

    return `
      ${vueSuivi()}
      <div class="carte">
        <h2>Créer un enseignant</h2>
        <form class="grille" data-form="creerEnseignant">
          <label>Nom et prénom<input name="nom" required></label>
          <label>Identifiant<input name="identifiant" required autocomplete="off"></label>
          <label>Mot de passe (6 caractères minimum)<input name="mdp" type="password" required autocomplete="new-password"></label>
          <button class="bouton">Créer le compte</button>
        </form>
      </div>
      ${comptes || '<div class="carte vide">Aucun enseignant pour le moment.</div>'}
      <div class="carte">
        <h2>Compte administrateur</h2>
        <form class="ligne" data-form="mdpAdmin">
          <input type="password" name="mdp" placeholder="Nouveau mot de passe" autocomplete="new-password">
          <button class="bouton secondaire">Changer le mot de passe</button>
        </form>
      </div>`;
  },
});

/* ================= Cartes ================= */

function carteClasse(c) {
  return `
    <article class="carte">
      <div class="ligne-entre">
        <div>
          <h3>${esc(c.nom)}</h3>
          <p class="gris">${c.eleves.length} élève(s) · ${c.matieres.length} matière(s)</p>
        </div>
        <div class="ligne-actions">
          <button class="bouton petit" data-action="ouvrirClasse" data-id="${c.id}">Ouvrir</button>
          <button class="bouton danger petit" data-action="supprimerClasse" data-id="${c.id}">Supprimer</button>
        </div>
      </div>
    </article>`;
}

function carteEleve(c, { e, moy, rang }) {
  const lignes = c.matieres.map(m => {
    const d = detailNote(e, m.id);
    const champ = (type, libelle) => `
      <label>${libelle}
        <input type="number" min="0" max="20" step="0.25" value="${d[type] ?? ''}"
               data-note-eleve="${e.id}" data-note-matiere="${m.id}" data-note-type="${type}">
      </label>`;
    return `
      <div class="note-matiere">
        <div class="nm-titre"><b>${esc(m.nom)}</b> <small class="gris">coef ${nb(m.coef)}</small></div>
        ${champ('inter', 'Interro.')}
        ${champ('dev', 'Devoir')}
        ${champ('comp', 'Composition')}
        <div class="nm-def">Déf. <b data-def="${e.id}-${m.id}">${nb(noteDef(e, m.id))}</b></div>
      </div>`;
  }).join('');

  return `
    <article class="carte eleve">
      <div class="avatar">${esc(initiales(e.nom))}</div>
      <div class="eleve-info">
        <h3>${esc(e.nom)}</h3>
        <div class="badges">
          <span class="badge fort" data-moy="${e.id}">Moyenne : ${f2(moy)}</span>
          <span class="badge" data-rang="${e.id}">Rang : ${rang ? `${rang} / ${c.eleves.length}` : '—'}</span>
          <span class="badge" data-appr="${e.id}">${appreciation(moy)}</span>
        </div>
        <div class="fiche-eleve">
          <label>N° matricule <input value="${esc(e.matricule || '')}" data-champ-eleve="matricule" data-eleve="${e.id}"></label>
          <label>Sexe
            <select data-champ-eleve="sexe" data-eleve="${e.id}">
              <option value="">—</option>
              <option value="M" ${e.sexe === 'M' ? 'selected' : ''}>M</option>
              <option value="F" ${e.sexe === 'F' ? 'selected' : ''}>F</option>
            </select>
          </label>
          <label>Statut <input value="${esc(e.statut || '')}" data-champ-eleve="statut" data-eleve="${e.id}" placeholder="ex. N, redoublant"></label>
        </div>
        ${lignes}
      </div>
      <button class="bouton danger petit" data-action="supprimerEleve" data-id="${e.id}">Supprimer</button>
    </article>`;
}

// Met à jour moyennes, rangs, notes définitives et appréciations sans redessiner la page.
function majStats() {
  const c = cl();
  if (!c) return;
  const set = (sel, txt) => { const el = document.querySelector(sel); if (el) el.textContent = txt; };
  classement(c).forEach(({ e, moy, rang }) => {
    set(`[data-moy="${e.id}"]`, `Moyenne : ${f2(moy)}`);
    set(`[data-rang="${e.id}"]`, `Rang : ${rang ? `${rang} / ${c.eleves.length}` : '—'}`);
    set(`[data-appr="${e.id}"]`, appreciation(moy));
    c.matieres.forEach(m => set(`[data-def="${e.id}-${m.id}"]`, nb(noteDef(e, m.id))));
  });
}

/* ================= Bulletins ================= */

function pretPourBulletins(c) {
  return !!c && c.eleves.length > 0 && c.matieres.length > 0;
}

function styleMise() {
  const m = etat.mise;
  return `--police:${m.police};--taille:${m.taille}px;--taille-titre:${m.titre}px;--couleur:${m.couleur};--filigrane:${m.filigrane}`;
}

const UNITES = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
const DIZAINES = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];

// Nombre de 0 à 99 en toutes lettres (français)
function enLettres99(n) {
  if (n < 20) return UNITES[n];
  if (n < 70) {
    const u = n % 10;
    const base = DIZAINES[Math.floor(n / 10)];
    if (u === 0) return base;
    return u === 1 ? `${base} et un` : `${base}-${UNITES[u]}`;
  }
  if (n < 80) return n === 71 ? 'soixante-et-onze' : `soixante-${UNITES[n - 60]}`;
  return n === 80 ? 'quatre-vingts' : `quatre-vingt-${UNITES[n - 80]}`;
}

// Moyenne en lettres : 10,20 -> « dix virgule vingt »
function moyenneEnLettres(x) {
  if (x === null || x === undefined) return '—';
  const cent = Math.round(x * 100);
  return `${enLettres99(Math.floor(cent / 100))} virgule ${enLettres99(cent % 100)}`;
}

// Nombre à virgule française : 10.2 -> « 10,20 »
const virgule = x => (x === null || x === undefined ? '—' : x.toFixed(2).replace('.', ','));
const rangTexte = r => (r === null || r === undefined ? '—' : `${r}${r === 1 ? 'er' : 'e'}`);

// Rang de l'élève dans une matière, parmi les élèves de la classe
function rangMatiere(c, m, e) {
  const n = noteDef(e, m.id);
  if (n === undefined) return null;
  const notes = c.eleves.map(x => noteDef(x, m.id)).filter(x => x !== undefined);
  return 1 + notes.filter(x => x > n).length;
}

function statsClasse(c) {
  const v = classement(c).map(x => x.moy).filter(x => x !== null);
  if (!v.length) return { max: null, min: null, moy: null };
  return { max: Math.max(...v), min: Math.min(...v), moy: v.reduce((a, b) => a + b, 0) / v.length };
}

function bulletinHtml(c, e, moy, rang) {
  const stats = statsClasse(c);
  const logo = etat.logo ? `<img class="logo-etab" src="${etat.logo}" alt="">` : '<div class="logo-vide"></div>';
  const filigrane = etat.logo ? `<img class="filigrane" src="${etat.logo}" alt="">` : '';
  const vide = v => (v === undefined || v === null ? '' : nb(v));

  let totalCoef = 0, totalPts = 0;
  const lignes = c.matieres.map(m => {
    const d = detailNote(e, m.id);
    const def = noteDef(e, m.id);
    const ok = def !== undefined;
    if (ok) { totalCoef += m.coef; totalPts += def * m.coef; }
    return `<tr>
      <td class="gauche">${esc(m.nom)}</td>
      <td class="gauche">${esc(m.prof || '')}</td>
      <td>${vide(d.inter)}</td>
      <td>${vide(d.dev)}</td>
      <td>${vide(d.comp)}</td>
      <td class="def">${ok ? nb(def) : ''}</td>
      <td>${nb(m.coef)}</td>
      <td>${ok ? virgule(def * m.coef) : ''}</td>
      <td>${ok ? rangTexte(rangMatiere(c, m, e)) : ''}</td>
      <td class="gauche">${ok ? esc(appreciation(def)) : ''}</td>
      <td></td>
    </tr>`;
  }).join('');

  return `
    <div class="bulletin" style="${styleMise()}">
      ${filigrane}

      <div class="entete">
        <div>
          <div class="ministere">Ministère de l'Éducation nationale</div>
          <div class="devise">Travail - Liberté - Patrie</div>
        </div>
        <div class="centre-entete">${logo}</div>
        <div class="droite-entete">
          <div class="ecole">${esc(etat.ecole)}</div>
          ${etat.adresse ? `<div class="adresse">Quartier : ${esc(etat.adresse)}</div>` : ''}
        </div>
      </div>

      <div class="ligne-titre">
        <table class="info">
          <tr><td>Année scolaire :</td><td>${esc(etat.annee)}</td></tr>
          <tr><td>Classe :</td><td>${esc(c.nom)}</td></tr>
          <tr><td>Effectif :</td><td>${c.eleves.length}</td></tr>
        </table>
        <div class="cadre-titre">Bulletin de notes du ${esc(etat.trim)} trimestre</div>
        <table class="info">
          <tr><td>N° matricule :</td><td>${esc(e.matricule || '')}</td></tr>
          <tr><td>Sexe :</td><td>${esc(e.sexe || '')}</td></tr>
          <tr><td>Statut :</td><td>${esc(e.statut || '')}</td></tr>
        </table>
      </div>

      <div class="nom-eleve"><strong>Nom et prénoms de l'élève :</strong> ${esc(e.nom)}</div>

      <table class="tableau-notes">
        <colgroup>
          <col class="c-mat"><col class="c-prof"><col class="c-n"><col class="c-n"><col class="c-n">
          <col class="c-def"><col class="c-coef"><col class="c-moy"><col class="c-rang"><col class="c-app"><col class="c-sig">
        </colgroup>
        <thead>
          <tr>
            <th rowspan="2">Matières</th><th rowspan="2">Professeurs</th>
            <th colspan="3">Notes d'évaluation /20</th>
            <th rowspan="2">Note<br>définitive</th><th rowspan="2">Coef.</th>
            <th rowspan="2">Moy.<br>coef.</th><th rowspan="2">Rang</th>
            <th rowspan="2">Appréciation</th><th rowspan="2">Signature<br>professeur</th>
          </tr>
          <tr><th>Interro.</th><th>Devoir</th><th>Compo.</th></tr>
        </thead>
        <tbody>${lignes}</tbody>
        <tfoot>
          <tr>
            <td colspan="6">Total</td><td>${nb(totalCoef)}</td><td>${virgule(totalPts)}</td>
            <td colspan="3"></td>
          </tr>
        </tfoot>
      </table>

      <div class="rect">
        <div class="ligne-mention">Encouragement : <span class="blanc"></span> &nbsp; Félicitations : <span class="blanc"></span> &nbsp; Tableau d'honneur : <span class="blanc"></span> &nbsp; Avertissement : <span class="blanc"></span> &nbsp; Blâme : <span class="blanc"></span></div>
        <div class="ligne-mention">Nombre d'absences : <span class="blanc court"></span> &nbsp; Nombre de retards : <span class="blanc court"></span></div>
      </div>

      <div class="pied-moy">
        <div class="rect">
          <div>Moyenne du trimestre : <strong>${virgule(moy)}</strong> / 20</div>
          <div>En lettres : <em>${moyenneEnLettres(moy)}</em></div>
          <div>Rang : <strong>${rangTexte(rang)}</strong> sur ${c.eleves.length}</div>
        </div>
        <div class="rect">
          <div>Moyenne la plus forte : <strong>${virgule(stats.max)}</strong></div>
          <div>Moyenne la plus faible : <strong>${virgule(stats.min)}</strong></div>
          <div>Moyenne de la classe : <strong>${virgule(stats.moy)}</strong></div>
        </div>
      </div>

      <div class="rect">
        <div class="titre-rect">Observations et décisions du conseil des professeurs</div>
        <div>${esc(appreciation(moy))}</div>
        <div class="blanc large"></div>
      </div>

      <div class="signatures">
        <div>Le titulaire de la classe<div class="espace"></div></div>
        <div>Fait à ____________________, le ____________<br>Le chef d'établissement<div class="espace"></div></div>
      </div>
    </div>`;
}

const EXEMPLE_MATIERES = [
  { id: 'ex1', nom: 'Mathématiques', coef: 3, prof: 'M. Exemple' },
  { id: 'ex2', nom: 'Français', coef: 4, prof: 'Mme Exemple' },
  { id: 'ex3', nom: 'Sciences', coef: 2, prof: 'M. Exemple' },
];

// Bulletin d'exemple affiché dans Paramètres pour voir la mise en page
function apercuMiseHtml() {
  const e = {
    id: 'exemple',
    nom: 'Exemple Élève',
    notes: {
      ex1: { inter: 13, dev: 15, comp: 14 },
      ex2: { inter: 11, dev: 12, comp: 13 },
      ex3: { inter: 8, dev: 10, comp: 9 },
    },
  };
  const c = { nom: cl()?.nom || '6e A', matieres: EXEMPLE_MATIERES, eleves: [e] };
  return bulletinHtml(c, e, moyenne(c, e), 1);
}

function construireBulletins(c) {
  return classement(c).map(x => bulletinHtml(c, x.e, x.moy, x.rang)).join('');
}

const HTML2PDF_URL = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
let html2pdfPret = null;

function chargerHtml2Pdf() {
  if (window.html2pdf) return Promise.resolve(window.html2pdf);
  if (!html2pdfPret) {
    html2pdfPret = new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = HTML2PDF_URL;
      s.onload = () => ok(window.html2pdf);
      s.onerror = () => { html2pdfPret = null; ko(new Error('Générateur PDF indisponible (connexion internet requise)')); };
      document.head.appendChild(s);
    });
  }
  return html2pdfPret;
}

// Crée un seul PDF avec les bulletins de la classe active (une page par élève)
async function exporterPdf() {
  const c = cl();
  let genererPdf;
  try {
    genererPdf = await chargerHtml2Pdf();
  } catch (err) {
    return alert(`${err.message}. Utilisez « Imprimer » puis « Enregistrer au format PDF ».`);
  }
  const slug = c.nom.replace(/[^A-Za-z0-9]+/g, '_');
  await genererPdf().set({
    margin: [5, 5, 5, 5],
    filename: `bulletins_${slug}_${etat.trim}_trimestre.pdf`,
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
    jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
    pagebreak: { mode: ['css', 'legacy'] },
  }).from(document.getElementById('zone')).save();
}

async function lireCss() {
  const inline = document.getElementById('css-site');
  if (inline) return inline.textContent;
  try { return await (await fetch('style.css')).text(); } catch { return ''; }
}

async function telechargerHtml() {
  const c = cl();
  const css = await lireCss();
  const slug = c.nom.replace(/[^A-Za-z0-9]+/g, '_');
  const doc = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
    <title>Bulletins ${esc(c.nom)} ${esc(etat.trim)} trimestre</title>
    <style>${css}</style></head><body>${construireBulletins(c)}</body></html>`;
  const url = URL.createObjectURL(new Blob([doc], { type: 'text/html' }));
  const a = Object.assign(document.createElement('a'), {
    href: url,
    download: `bulletins_${slug}_${etat.trim}_trimestre.html`,
  });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ================= Import / export JSON ================= */

function exporterJson() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(etat, null, 2)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'g5school_sauvegarde.json' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function importerJson(fichier) {
  if (!fichier) return;
  lireTexte(fichier).then(texte => {
    try {
      const d = JSON.parse(texte);
      if (!Array.isArray(d.classes) && !Array.isArray(d.eleves)) throw new Error('format');
      etat = normaliser(d);
      sauver();
      rendre();
      flash('Données importées');
    } catch {
      alert('Fichier invalide.');
    }
  });
}

/* ================= Actions (boutons) ================= */

const actions = {
  ouvrirClasse({ id }) {
    etat.classeActive = id;
    sauver();
    location.hash = 'eleves';
    rendre();
  },

  supprimerClasse({ id }) {
    supprimerClasseFb(id).catch(err => flash('Suppression non synchronisée : ' + (err.code || err.message)));
    const c = etat.classes.find(x => x.id === id);
    if (!c) return;
    etat.classes = etat.classes.filter(x => x.id !== id);
    if (etat.classeActive === id) etat.classeActive = etat.classes[0]?.id ?? null;
    sauver(); rendre();
  },

  confirmerImport() { confirmerImport(); },

  annulerImport() { apercu = null; rendre(); },

  supprimerEleve({ id }) {
    const cc = cl();
    if (cc) supprimerEleveFb(cc.id, id).catch(err => flash('Suppression non synchronisée : ' + (err.code || err.message)));
    const c = cl();
    if (!c) return;
    c.eleves = c.eleves.filter(e => e.id !== id);
    sauver(); rendre();
  },

  supprimerMatiere({ id }) {
    const cc = cl();
    if (cc) supprimerMatiereFb(cc.id, id).catch(err => flash('Suppression non synchronisée : ' + (err.code || err.message)));
    const c = cl();
    if (!c) return;
    c.matieres = c.matieres.filter(m => m.id !== id);
    c.eleves.forEach(e => delete e.notes[id]);
    sauver(); rendre();
  },

  imprimer() {
    if (!pretPourBulletins(cl())) return alert('Ajoutez au moins une matière et un élève dans la classe active.');
    window.print();
  },

  ouvrirSaisie({ classe, matiere }) {
    accesSaisie = { classeId: classe, matiereId: matiere };
    etat.classeActive = classe;
    rendre();
  },

  retourSaisie() {
    accesSaisie = null;
    rendre();
  },

  supprimerCompte({ id }) {
    const cp = etat.comptes.find(x => x.id === id);
    if (cp) supprimerEnseignantFb(cp.identifiant).catch(err => flash('Suppression non synchronisée : ' + (err.code || err.message)));
    etat.comptes = etat.comptes.filter(x => x.id !== id);
    sauver(); rendre();
  },

  retirerAffectation({ id, classe, matiere }) {
    const mat = etat.classes.find(x => x.id === classe)?.matieres.find(x => x.id === matiere);
    if (mat && mat.profId === id) {
      mat.profId = '';
      mat.prof = '';
      retirerEnseignantMatiereFb(classe, matiere).catch(err => flash('Suppression non synchronisée : ' + (err.code || err.message)));
    }
    const compte = etat.comptes.find(x => x.id === id);
    if (!compte) return;
    compte.affectations = compte.affectations.filter(a => !(a.classeId === classe && a.matiereId === matiere));
    sauver(); rendre();
  },

  telechargerPdf() {
    if (!pretPourBulletins(cl())) return alert('Ajoutez au moins une matière et un élève dans la classe active.');
    exporterPdf();
  },

  telecharger() {
    if (!pretPourBulletins(cl())) return alert('Ajoutez au moins une matière et un élève dans la classe active.');
    telechargerHtml();
  },

  matiereToutes() {
    const m = matiereEnAttente;
    if (!m) return;
    let n = 0;
    etat.classes.forEach(x => { if (ajouterMatiereA(x, m.nom, m.coef, m.prof, m.profId)) n++; });
    matiereEnAttente = null;
    sauver(); rendre();
    flash(`Matière ajoutée dans ${n} classe(s)`);
  },

  matiereSeule() {
    const c = cl();
    const m = matiereEnAttente;
    if (!c || !m) return;
    ajouterMatiereA(c, m.nom, m.coef, m.prof, m.profId);
    matiereEnAttente = null;
    sauver(); rendre();
  },

  matiereAnnuler() {
    matiereEnAttente = null;
    rendre();
  },

  async synchroniser() {
    try {
      const n = await synchroniserVersFirebase();
      alert(`Synchronisation terminée : ${n} élément(s) envoyé(s) vers Firebase.`);
    } catch (err) {
      alert("Synchronisation impossible : " + (err.code || err.message));
    }
  },

  choisirTheme({ theme }) {
    appliquerTheme(theme);
    rendre();
  },

  supprimerLogo() {
    etat.logo = null;
    sauver(); rendre();
  },

  exporter() { exporterJson(); },

  async reinitialiser() {
    try {
      await viderFirebase();
    } catch (err) {
      return alert("Suppression dans la base impossible : " + (err.code || err.message));
    }
    try {
      Object.keys(localStorage).filter(k => k.startsWith('g5school')).forEach(k => localStorage.removeItem(k));
    } catch { /* ignoré */ }
    etat = normaliser(null);
    apercu = null;
    session = null;
    sauver(); rendre();
  },
};

/* ================= Formulaires ================= */

const formulaires = {
  async creerAdmin(fd) {
    const identifiant = (fd.get('identifiant') || '').trim().toLowerCase();
    const mdp = fd.get('mdp') || '';
    if (!identifiant) return;
    if (mdp.length < 6) { erreurConnexion = 'Le mot de passe doit contenir au moins 6 caractères.'; return rendre(); }
    if (mdp !== fd.get('mdp2')) { erreurConnexion = 'Les deux mots de passe ne correspondent pas.'; return rendre(); }
    const sel = uid('s');
    etat.admin = { identifiant, sel, hash: await hacher(sel, mdp) };
    session = { role: 'admin' };
    erreurConnexion = '';
    sauver(); rendre();
  },

  async connexion(fd) {
    const ok = await connecter(fd.get('identifiant'), fd.get('mdp'));
    if (!ok) {
      session = null;
      if (!erreurConnexion) erreurConnexion = 'Identifiant ou mot de passe incorrect.';
      return rendre();
    }
    erreurConnexion = '';
    accesSaisie = null;
    location.hash = '';
    rendre();
    try {
      const s = await chargerStructureFb();
      etat.comptes = s.comptes;
      etat.classes = s.classes;
      etat.classeActive = etat.classes[0]?.id ?? null;
      await chargerNotesFb();
      sauver();
    } catch (err) {
      flash('Chargement impossible : ' + (err.code || err.message));
    }
    rendre();
  },

  async creerEnseignant(fd) {
    const nom = (fd.get('nom') || '').trim();
    const identifiant = (fd.get('identifiant') || '').trim().toLowerCase();
    const mdp = fd.get('mdp') || '';
    if (!nom || !identifiant) return alert('Indiquez le nom et l\'identifiant.');
    if (mdp.length < 6) return alert('Le mot de passe doit contenir au moins 6 caractères.');
    if (identifiantPris(identifiant)) return alert('Cet identifiant est déjà utilisé.');
    try {
      await creerCompteFirebase(identifiant, mdp);
    } catch (err) {
      return alert("Compte Firebase non créé : " + (err.code || err.message));
    }
    const sel = uid('s');
    etat.comptes.push({ id: uid('u'), nom, identifiant, sel, hash: await hacher(sel, mdp), affectations: [] });
    sauver(); rendre();
  },

  ajouterAffectation(fd, f) {
    const compte = etat.comptes.find(x => x.id === f.dataset.id);
    const [classeId, matiereId] = (fd.get('affectation') || '').split('|');
    if (!compte || !classeId || !matiereId) return;
    if (!compte.affectations.some(a => a.classeId === classeId && a.matiereId === matiereId)) {
      compte.affectations.push({ classeId, matiereId });
    }
    sauver(); rendre();
  },

  async mdpEnseignant(fd, f) {
    const compte = etat.comptes.find(x => x.id === f.dataset.id);
    const mdp = fd.get('mdp') || '';
    if (!compte || mdp.length < 6) return alert('Le mot de passe doit contenir au moins 6 caractères.');
    try {
      await creerCompteFirebase(compte.identifiant, mdp);
    } catch (err) {
      if (err.code === "auth/email-already-in-use") {
        return alert("Le compte Firebase de cet enseignant existe déjà. Son mot de passe ne peut pas être changé depuis le site : supprimez-le dans la console Firebase (Authentication → Utilisateurs), puis recréez-le ici.");
      }
      return alert("Compte Firebase non créé : " + (err.code || err.message));
    }
    compte.sel = uid('s');
    compte.hash = await hacher(compte.sel, mdp);
    sauver(); flash('Mot de passe modifié');
    f.reset();
  },

  async mdpAdmin(fd, f) {
    const mdp = fd.get('mdp') || '';
    if (!etat.admin || mdp.length < 6) return alert('Le mot de passe doit contenir au moins 6 caractères.');
    etat.admin.sel = uid('s');
    etat.admin.hash = await hacher(etat.admin.sel, mdp);
    sauver(); flash('Mot de passe modifié');
    f.reset();
  },

  creerClasse(fd) {
    const nom = fd.get('nom').trim();
    if (!nom) return;
    if (etat.classes.length >= MAX_CLASSES) return alert(`Limite de ${MAX_CLASSES} classes atteinte.`);
    if (etat.classes.some(c => cle(c.nom) === cle(nom))) return alert('Une classe porte déjà ce nom.');
    const c = nouvelleClasse(nom);
    etat.classes.push(c);
    etat.classeActive = c.id;
    sauver(); rendre();
  },

  ajouterEleve(fd) {
    const c = cl();
    const nom = fd.get('nom').trim();
    if (!c || !nom) return;
    c.eleves.push({ id: uid('e'), nom, notes: {} });
    sauver(); rendre();
  },

  ajouterMatiere(fd) {
    const c = cl();
    const nom = fd.get('nom').trim();
    const coef = parseFloat(fd.get('coef'));
    const profId = fd.get('profId') || '';
    const enseignant = etat.comptes.find(x => x.id === profId);
    const prof = enseignant ? enseignant.nom : '';
    if (!c) return;
    if (!nom || !(coef > 0)) return alert('Indiquez le nom de la matière et un coefficient positif.');
    if (etat.classes.length > 1) {
      matiereEnAttente = { nom, coef, prof, profId };
      rendre();
      return;
    }
    ajouterMatiereA(c, nom, coef, prof, profId);
    sauver(); rendre();
  },

  parametres(fd) {
    etat.ecole = fd.get('ecole').trim() || etat.ecole;
    etat.annee = fd.get('annee').trim();
    etat.trim = fd.get('trim');
    sauver(); rendre();
  },
};

function sauverMiseDepuis(form) {
  const fd = new FormData(form);
  const borne = (v, min, max, defaut) => {
    const n = parseFloat(v);
    return isNaN(n) ? defaut : Math.min(max, Math.max(min, n));
  };
  etat.mise = {
    police: fd.get('police') || MISE_PAR_DEFAUT.police,
    taille: borne(fd.get('taille'), 10, 18, 13),
    titre: borne(fd.get('titre'), 14, 34, 20),
    couleur: fd.get('couleur') || MISE_PAR_DEFAUT.couleur,
    filigrane: borne(fd.get('filigrane'), 0, 0.3, 0.08),
  };
  sauver();
  const zone = $('#apercuMise');
  if (zone) zone.innerHTML = apercuMiseHtml();
}

// Redimensionne le logo (400 px maximum) pour qu'il tienne dans l'espace de sauvegarde
function chargerLogo(fichier) {
  if (!fichier) return;
  const url = URL.createObjectURL(fichier);
  const img = new Image();
  img.onload = () => {
    const ratio = Math.min(1, 400 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * ratio);
    canvas.height = Math.round(img.height * ratio);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    etat.logo = canvas.toDataURL('image/png');
    URL.revokeObjectURL(url);
    sauver(); rendre();
    flash('Logo enregistré');
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    alert('Image illisible. Essayez un fichier PNG ou JPEG.');
  };
  img.src = url;
}

function majChampEleve(t) {
  const eleve = cl()?.eleves.find(x => x.id === t.dataset.eleve);
  if (!eleve) return;
  eleve[t.dataset.champEleve] = t.value.trim();
  sauver();
}

/* ================= Événements ================= */

vue.addEventListener('click', e => {
  const bouton = e.target.closest('[data-action]');
  if (!bouton || !actions[bouton.dataset.action]) return;

  // Suppressions : premier clic = demande de confirmation sur le bouton lui-même.
  // (Les boîtes de dialogue du navigateur peuvent être bloquées, ce qui annulait la suppression.)
  if (bouton.classList.contains('danger') && !bouton.classList.contains('arme')) {
    bouton.classList.add('arme');
    bouton.dataset.libelle = bouton.textContent;
    bouton.textContent = 'Confirmer ?';
    setTimeout(() => {
      if (bouton.isConnected && bouton.classList.contains('arme')) {
        bouton.classList.remove('arme');
        bouton.textContent = bouton.dataset.libelle;
      }
    }, 4000);
    return;
  }
  actions[bouton.dataset.action](bouton.dataset);
});

vue.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target;
  if (formulaires[f.dataset.form]) formulaires[f.dataset.form](new FormData(f), f);
});

// Saisie d'une note : mise à jour immédiate des moyennes et rangs
function sauverParametresDepuis(form) {
  const fd = new FormData(form);
  etat.adresse = (fd.get('adresse') || '').trim();
  etat.ecole = fd.get('ecole').trim() || etat.ecole;
  etat.annee = fd.get('annee').trim();
  etat.trim = fd.get('trim');
  sauver();
}

vue.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.champEleve !== undefined) { majChampEleve(t); return; }
  const formParametres = t.closest('form[data-form="parametres"]');
  if (formParametres) { sauverParametresDepuis(formParametres); return; }
  const formMise = t.closest('form[data-form="mise"]');
  if (formMise) { sauverMiseDepuis(formMise); return; }
  if (t.dataset.prof !== undefined) {
    const m = cl()?.matieres.find(x => x.id === t.dataset.prof);
    if (m) { m.prof = t.value; sauver(); }
    return;
  }
  if (t.dataset.apercuClasse !== undefined && apercu) {
    apercu.groupes[+t.dataset.apercuClasse].classe = t.value.trim() || 'Classe';
    return;
  }
  if (!t.dataset.noteEleve) return;
  const c = cl();
  const eleve = c && c.eleves.find(x => x.id === t.dataset.noteEleve);
  if (!eleve) return;
  const type = t.dataset.noteType || 'comp';
  const valeur = parseFloat(t.value.replace(',', '.'));
  const d = { ...detailNote(eleve, t.dataset.noteMatiere) };
  if (t.value === '' || isNaN(valeur)) delete d[type];
  else d[type] = Math.min(20, Math.max(0, valeur));
  if (Object.keys(d).length) eleve.notes[t.dataset.noteMatiere] = d;
  else delete eleve.notes[t.dataset.noteMatiere];
  enregistrerNoteFb(c.id, eleve.id, t.dataset.noteMatiere, { ...d })
    .catch(err => flash('Note non envoyée : ' + (err.code || err.message)));
  majStats();
  sauver();
});

vue.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.profSelect !== undefined) {
    const m = cl()?.matieres.find(x => x.id === t.dataset.profSelect);
    const enseignant = etat.comptes.find(x => x.id === t.value);
    if (m) { m.profId = t.value; m.prof = enseignant ? enseignant.nom : ''; sauver(); }
    return;
  }
  if (t.dataset.champEleve !== undefined) { majChampEleve(t); return; }
  const formParametres = t.closest('form[data-form="parametres"]');
  if (formParametres) { sauverParametresDepuis(formParametres); return; }
  const formMise = t.closest('form[data-form="mise"]');
  if (formMise) { sauverMiseDepuis(formMise); return; }
  if (t.dataset.importFichiers !== undefined) {
    const liste = [...t.files];
    t.value = '';
    importerFichiers(liste);
  } else if (t.dataset.importJson !== undefined) {
    importerJson(t.files[0]);
    t.value = '';
  } else if (t.dataset.logo !== undefined) {
    const fichier = t.files[0];
    t.value = '';
    chargerLogo(fichier);
  }
});

$('#choixClasse').addEventListener('change', e => {
  etat.classeActive = e.target.value;
  sauver(); rendre();
});

$('#recherche').addEventListener('input', e => {
  filtre = e.target.value;
  if (!filtre) return;
  if (location.hash !== '#eleves') location.hash = 'eleves';
  else rendre();
});

/* ================= Routage ================= */

function majChoixClasse() {
  const sel = $('#choixClasse');
  sel.innerHTML = etat.classes.length
    ? etat.classes.map(c => `<option value="${c.id}" ${c.id === etat.classeActive ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')
    : '<option value="">Aucune classe</option>';
  sel.disabled = !etat.classes.length;
}

function rendre() {
  const connecte = !!session;
  const ens = session?.role === 'enseignant';
  const adm = session?.role === 'admin';

  document.getElementById('nav').style.display = connecte ? '' : 'none';
  const bouton = document.getElementById('deconnexion');
  bouton.hidden = !connecte;
  bouton.textContent = ens && compteCourant() ? `Déconnexion (${compteCourant().nom})` : 'Déconnexion';
  document.getElementById('choixClasse').style.display = adm ? '' : 'none';
  document.getElementById('recherche').style.display = adm ? '' : 'none';

  document.querySelectorAll('.sidebar a').forEach(a => {
    const r = a.dataset.route;
    const visible = ens ? r === 'saisie' : adm ? r !== 'saisie' : false;
    a.style.display = visible ? '' : 'none';
  });

  if (!connecte) { vue.innerHTML = vueConnexion(); return; }

  let route = location.hash.slice(1) || 'accueil';
  if (ens) route = 'saisie';
  else if (route === 'saisie') route = 'accueil';
  const nom = vues[route] ? route : 'accueil';
  document.querySelectorAll('.sidebar a').forEach(a => a.classList.toggle('actif', a.dataset.route === nom));
  if (adm) majChoixClasse();
  vue.innerHTML = vues[nom]();
}

window.addEventListener('hashchange', () => {
  rendre();
  window.scrollTo(0, 0);
});

rendre();

// Filet de sécurité : enregistre aussi à la fermeture, au changement d'onglet ou à la mise en veille
window.addEventListener('pagehide', () => sauver());
window.addEventListener('beforeunload', () => sauver());
document.addEventListener('visibilitychange', () => { if (document.hidden) sauver(); });
