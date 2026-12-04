const DUREE = 6000;          // durée du lancer en millisecondes
const TOURS_ROUE = 3;        // nombre de tours que fait la roue
const TOURS_BILLE = 6;       // nombre de tours que fait la bille

/* Couleurs de la roue (noir et blanc) */
const COULEURS_CASES = { blanc: "#cfcfcf", noir: "#0b0b0b", vert: "#6a6a6a" };
const COULEURS_TEXTE = { blanc: "#000000", noir: "#ffffff", vert: "#ffffff" };

/* Ordre réel des numéros sur une roulette européenne */
const ORDRE = [0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26];
const BLANC = [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36];

function couleurDe(n) {
  if (n === 0) return "vert";
  return BLANC.includes(n) ? "blanc" : "noir";
}

/* ===== ÉTAT DU JEU ===== */
let couleurChoisie = null;   // "blanc" ou "noir"
let numeroChoisi = null;     // 0 à 36
let angleRoue = 0;           // rotation actuelle de la roue (radians)
let angleBille = 0;          // position de la bille (radians)
let rayonBille = 205;        // distance de la bille au centre
let billeVisible = false;
let enCours = false;
let jeuActif = false;         // devient vrai quand on clique sur l'alien

/* ÉLÉMENTS DE LA PAGE */
const canvas = document.getElementById("roue");
const ctx = canvas.getContext("2d");
const CX = 250, CY = 250;
const PAS = (Math.PI * 2) / ORDRE.length;   // angle d'une case

/* SONS (générés par le navigateur, aucun fichier à ajouter) */
let audio = null;
let bruitBuf = null;
let muet = false;

function getAudio() {
  if (!audio) {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    // 1 seconde de bruit blanc, réutilisée pour les souffles et le roulement
    bruitBuf = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const d = bruitBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (audio.state === "suspended") audio.resume();
  return audio;
}

// Une note : bip(fréquence, durée, { type, vol, fin, delai })
function bip(freq, duree, { type = "square", vol = 0.08, fin = null, delai = 0 } = {}) {
  if (muet) return;
  const a = getAudio(), t0 = a.currentTime + delai;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (fin) o.frequency.exponentialRampToValueAtTime(fin, t0 + duree);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duree);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + duree + 0.02);
}

// Un souffle de bruit filtré (glitch, lancer…)
function souffle(duree, { vol = 0.1, freq = 1000, delai = 0 } = {}) {
  if (muet) return;
  const a = getAudio(), t0 = a.currentTime + delai;
  const s = a.createBufferSource();
  s.buffer = bruitBuf;
  const f = a.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  const g = a.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duree);
  s.connect(f).connect(g).connect(a.destination);
  s.start(t0);
  s.stop(t0 + duree + 0.02);
}

// Grondement continu de la bille sur la piste (plus fort quand elle va vite)
let roulement = null;
function demarrerRoulement() {
  if (muet) return;
  const a = getAudio();
  const s = a.createBufferSource();
  s.buffer = bruitBuf;
  s.loop = true;
  const f = a.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = 220;
  const g = a.createGain();
  g.gain.value = 0;
  s.connect(f).connect(g).connect(a.destination);
  s.start();
  roulement = { s, f, g };
}
function majRoulement(vitesse) {           // vitesse entre 0 et 1
  if (!roulement) return;
  roulement.g.gain.value = muet ? 0 : 0.03 * vitesse;
  roulement.f.frequency.value = 120 + 300 * vitesse;
}
function arreterRoulement() {
  if (roulement) { roulement.s.stop(); roulement = null; }
}

// Sons précis du jeu
const sons = {
  clic()     { bip(620, 0.05, { type: "triangle", vol: 0.1 }); },
  annule()   { bip(280, 0.06, { type: "triangle", vol: 0.1 }); },
  numero(n)  { bip(500 + n * 9, 0.05, { type: "triangle", vol: 0.1 }); },
  lancer()   { souffle(0.4, { vol: 0.05, freq: 450 }); bip(200, 0.3, { type: "sine", fin: 330, vol: 0.05 }); },
  tick()     { bip(650 + Math.random() * 150, 0.06, { type: "sine", vol: 0.07, fin: 420 }); },   // la bille saute sur les cases
  gagne()    { [523, 659, 784, 1047].forEach((f, i) => bip(f, 0.22, { type: "triangle", vol: 0.12, delai: i * 0.12 })); },
  perdu()    {
    bip(220, 0.8, { type: "sawtooth", fin: 45, vol: 0.14 });
    [0, 0.12, 0.3, 0.45].forEach(d => souffle(0.12, { vol: 0.14, freq: 2500 + Math.random() * 2500, delai: d }));
  },
};

/* ===== DESSIN DE LA ROUE ===== */
/* Petit helper : trace un cercle (rempli et/ou contour) */
function cercle(r, remplissage, contour, epaisseur = 1.5) {
  ctx.beginPath();
  ctx.arc(CX, CY, r, 0, Math.PI * 2);
  if (remplissage) { ctx.fillStyle = remplissage; ctx.fill(); }
  if (contour) { ctx.strokeStyle = contour; ctx.lineWidth = epaisseur; ctx.stroke(); }
}

function dessiner() {
  ctx.clearRect(0, 0, 500, 500);

  // Bord extérieur et piste de la bille (style trait fin)
  cercle(245, "#111", "#e8e8e8", 2);
  cercle(236, null, "#e8e8e8", 1);
  cercle(222, "#050505", "#e8e8e8", 2);

  // Cases (elles tournent avec la roue)
  ORDRE.forEach((n, i) => {
    const centre = angleRoue + i * PAS - Math.PI / 2;
    const debut = centre - PAS / 2;
    const fin = centre + PAS / 2;
    const couleur = couleurDe(n);

    // fond de la case
    ctx.fillStyle = COULEURS_CASES[couleur];
    ctx.beginPath();
    ctx.arc(CX, CY, 178, debut, fin);
    ctx.arc(CX, CY, 120, fin, debut, true);
    ctx.closePath();
    ctx.fill();

    // séparateur blanc fin
    ctx.strokeStyle = "#e8e8e8"; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(CX + Math.cos(debut) * 120, CY + Math.sin(debut) * 120);
    ctx.lineTo(CX + Math.cos(debut) * 178, CY + Math.sin(debut) * 178);
    ctx.stroke();

    // numéro
    ctx.save();
    ctx.translate(CX, CY);
    ctx.rotate(centre + Math.PI / 2);
    ctx.translate(0, -163);
    ctx.fillStyle = COULEURS_TEXTE[couleur];
    ctx.font = "bold 13px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(n, 0, 0);
    ctx.restore();
  });

  // Contours des cases
  cercle(178, null, "#e8e8e8", 2);
  cercle(120, null, "#e8e8e8", 2);

  // Centre : cercles concentriques façon dessin au trait
  cercle(116, "#0a0a0a", null);
  cercle(95, null, "#555", 1);
  cercle(70, null, "#555", 1);
  cercle(34, "#151515", "#e8e8e8", 2);
  cercle(14, "#e8e8e8", null);

  // Bille
  if (billeVisible) {
    const x = CX + Math.cos(angleBille) * rayonBille;
    const y = CY + Math.sin(angleBille) * rayonBille;
    ctx.save();
    ctx.shadowColor = "#fff";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = "#000"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke();
  }
}

/* ===== PANNEAU DE MISE ===== */
const zoneNumeros = document.getElementById("numeros");

// Le 0 d'abord (colonne de gauche, sur 3 lignes)
const bouton0 = document.createElement("button");
bouton0.textContent = 0;
bouton0.className = "vert";
bouton0.dataset.numero = 0;
zoneNumeros.appendChild(bouton0);

// Puis 3 lignes x 12 colonnes comme sur un vrai tapis : 3,6,9… / 2,5,8… / 1,4,7…
for (let ligne = 0; ligne < 3; ligne++) {
  for (let col = 0; col < 12; col++) {
    const n = col * 3 + (3 - ligne);
    const b = document.createElement("button");
    b.textContent = n;
    b.className = couleurDe(n);
    b.dataset.numero = n;
    b.style.gridColumn = col + 2;
    b.style.gridRow = ligne + 1;
    zoneNumeros.appendChild(b);
  }
}

function majSelection() {
  document.querySelectorAll("[data-couleur]").forEach(b =>
    b.classList.toggle("choisi", b.dataset.couleur === couleurChoisie));
  document.querySelectorAll("[data-numero]").forEach(b =>
    b.classList.toggle("choisi", Number(b.dataset.numero) === numeroChoisi));
}

// un second clic sur le même bouton annule le choix
document.querySelector(".couleurs").addEventListener("click", e => {
  const c = e.target.dataset.couleur;
  if (!c || enCours) return;
  couleurChoisie = (couleurChoisie === c) ? null : c;
  couleurChoisie ? sons.clic() : sons.annule();
  majSelection();
});

zoneNumeros.addEventListener("click", e => {
  const n = e.target.dataset.numero;
  if (n === undefined || enCours) return;
  numeroChoisi = (numeroChoisi === Number(n)) ? null : Number(n);
  numeroChoisi !== null ? sons.numero(numeroChoisi) : sons.annule();
  majSelection();
});

// Bouton son
const boutonSon = document.getElementById("son");
boutonSon.addEventListener("click", () => {
  muet = !muet;
  boutonSon.textContent = muet ? "Son : non" : "Son : oui";
  if (muet) arreterRoulement(); else sons.clic();
});

/* ===== LANCER LA BILLE ===== */
const boutonLancer = document.getElementById("lancer");
const message = document.getElementById("message");

boutonLancer.addEventListener("click", () => {
  if (enCours) return;
  if (couleurChoisie === null && numeroChoisi === null) {
    sons.annule();
    message.textContent = "Choisis une couleur ou un numéro d'abord.";
    message.className = "";
    return;
  }

  // 1. On tire le résultat au hasard
  const resultat = Math.floor(Math.random() * 37);
  const indice = ORDRE.indexOf(resultat);

  // 2. On calcule où la roue et la bille doivent s'arrêter
  const roueDepart = angleRoue;
  const roueArrivee = roueDepart + Math.PI * 2 * TOURS_ROUE;

  const billeDepart = Math.random() * Math.PI * 2;
  const billeCible = roueArrivee + indice * PAS - Math.PI / 2;   // angle de la case gagnante
  let delta = (billeCible - billeDepart) % (Math.PI * 2);
  if (delta > 0) delta -= Math.PI * 2;                           // la bille tourne à l'envers
  delta -= Math.PI * 2 * TOURS_BILLE;

  enCours = true;
  billeVisible = true;
  boutonLancer.disabled = true;
  message.textContent = "Les jeux sont faits…";
  message.className = "";
  sons.lancer();
  demarrerRoulement();

  const debut = performance.now();
  let caseAvant = null;       // pour détecter quand la bille passe d'une case à l'autre
  let dernierTick = 0;

  // 3. Animation : on ralentit progressivement (easing)
  function animer(maintenant) {
    const t = Math.min((maintenant - debut) / DUREE, 1);
    const ease = 1 - Math.pow(1 - t, 3);

    angleRoue = roueDepart + (roueArrivee - roueDepart) * ease;
    angleBille = billeDepart + delta * ease;

    // la bille tombe vers les cases à la fin
    const chute = Math.max(0, (t - 0.65) / 0.35);
    rayonBille = 205 - 60 * chute * chute;
    // petit rebond juste avant l'arrêt
    if (t > 0.85 && t < 1) rayonBille += Math.sin((t - 0.85) * 60) * 4 * (1 - t) * 6;

    // Sons : grondement qui diminue + "tic" quand la bille saute sur une case
    majRoulement(Math.pow(1 - t, 2));
    if (chute > 0) {
      const caseActuelle = Math.floor((angleBille - angleRoue) / PAS);
      if (caseActuelle !== caseAvant && maintenant - dernierTick > 45) {
        if (caseAvant !== null) sons.tick();
        dernierTick = maintenant;
      }
      caseAvant = caseActuelle;
    }

    dessiner();
    if (t < 1) requestAnimationFrame(animer);
    else { arreterRoulement(); finDuLancer(resultat); }
  }
  requestAnimationFrame(animer);
});

/* ===== RÉSULTAT ===== */
let sonGlitch = null;   // petits bruits de glitch pendant le GAME OVER

function finDuLancer(resultat) {
  enCours = false;
  boutonLancer.disabled = false;

  const couleurGagnante = couleurDe(resultat);
  const gagneCouleur = couleurChoisie === couleurGagnante;
  const gagneNumero = numeroChoisi === resultat;
  const gagne = gagneCouleur || gagneNumero;
  const titre = `${resultat} ${couleurGagnante}`;

  if (gagne) {
    // MESSAGE DE VICTOIRE (modifie les textes ici)
    if (gagneCouleur && gagneNumero) message.textContent = `${titre} — JACKPOT ! Couleur et numéro !`;
    else if (gagneNumero) message.textContent = `${titre} — Bravo, bon numéro !`;
    else message.textContent = `${titre} — Gagné, bonne couleur !`;
    message.className = "gagne";
    sons.gagne();
  } else {
    message.textContent = `${titre}`;
    message.className = "";
    document.getElementById("gameover").classList.add("visible");
    sons.perdu();
    sonGlitch = setInterval(() => souffle(0.08, { vol: 0.05, freq: 2000 + Math.random() * 3000 }), 700);
  }
}

document.getElementById("rejouer").addEventListener("click", () => {
  clearInterval(sonGlitch);
  sons.clic();
  document.getElementById("gameover").classList.remove("visible");
  message.textContent = "";
  billeVisible = false;
  dessiner();
});

/* ===================================================
   FOND ANIMÉ : ville au trait + dessins faits main + cendres
   =================================================== */
const fond = document.getElementById("fond");
const fctx = fond.getContext("2d");
const reduit = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const CENDRES = 70;                  // nombre de particules
const VITESSE_VILLE = [6, 14];       // pixels par seconde (couche lointaine, couche proche)
const TRAIT_DESSINS = "rgba(225,225,225,0.45)";   // couleur des dessins faits main
const REMPLI_DESSINS = "rgba(215,215,215,0.55)";  // gris clair de l'alien

let U = 1;   // unité de taille des dessins (dépend de l'écran)

/* --- Ville --- */
function creerVille(largeur, hMin, hMax) {
  const immeubles = [];
  let x = 0;
  while (x < largeur) {
    const w = 50 + Math.random() * 70;
    const h = hMin + Math.random() * (hMax - hMin);
    const fenetres = [];
    for (let fy = 20; fy < h - 15; fy += 26)
      for (let fx = 12; fx < w - 20; fx += 24)
        if (Math.random() < 0.55) fenetres.push([fx, fy]);
    immeubles.push({ x, w, h, fenetres, antenne: Math.random() < 0.25 });
    x += w + 8 + Math.random() * 14;
  }
  return { immeubles, largeur: x };
}

const villes = [
  { ...creerVille(1400, 120, 260), alpha: 0.14, vitesse: VITESSE_VILLE[0] },
  { ...creerVille(1500, 90, 200),  alpha: 0.30, vitesse: VITESSE_VILLE[1] },
];

function dessinerVille(ville, decalage, hauteurEcran) {
  fctx.lineWidth = 1.5;
  fctx.strokeStyle = `rgba(255,255,255,${ville.alpha})`;
  fctx.fillStyle = "#050505";
  for (const copie of [0, 1]) {
    const base = copie * ville.largeur - decalage;
    for (const b of ville.immeubles) {
      const x = base + b.x, y = hauteurEcran - b.h;
      fctx.fillRect(x, y, b.w, b.h);
      fctx.strokeRect(x, y, b.w, b.h);
      for (const [fx, fy] of b.fenetres) fctx.strokeRect(x + fx, y + fy, 9, 14);
      if (b.antenne) {
        fctx.beginPath();
        fctx.moveTo(x + b.w / 2, y); fctx.lineTo(x + b.w / 2, y - 35);
        fctx.stroke();
      }
    }
  }
}

/* --- Outils pour dessiner "à la main" (traits un peu tremblants) --- */
// trait([[x,y], [x,y], ...], graine) : relie les points avec un petit tremblement
function trait(points, graine, tremble = 1.3) {
  fctx.beginPath();
  for (let i = 0; i < points.length - 1; i++) {
    const [x1, y1] = points[i], [x2, y2] = points[i + 1];
    const n = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 7));
    for (let k = 0; k <= n; k++) {
      const f = k / n;
      const x = x1 + (x2 - x1) * f + Math.sin(graine * 7.1 + i * 3.3 + k * 2.1) * tremble;
      const y = y1 + (y2 - y1) * f + Math.cos(graine * 5.3 + i * 2.7 + k * 1.7) * tremble;
      if (i === 0 && k === 0) fctx.moveTo(x, y); else fctx.lineTo(x, y);
    }
  }
  fctx.stroke();
}

// cercleMain(x, y, rayon, graine) : un rond dessiné à la main
function cercleMain(x, y, r, graine) {
  const pts = [];
  for (let a = 0; a <= 12; a++) {
    const ang = (a / 12) * Math.PI * 2;
    pts.push([x + Math.cos(ang) * r, y + Math.sin(ang) * r]);
  }
  trait(pts, graine, 0.8);
}

/* --- Les dessins (coordonnées locales, ~100 unités de haut) --- */

// Touffe d'herbe qui se balance (comme sur ta capture)
function herbe(t, g) {
  const v = Math.sin(t * 1.3 + g) * 3;
  trait([[0, 0], [-4, -8], [-9 + v, -15]], g);
  trait([[0, 0], [0, -10], [1 + v, -19]], g + 1);
  trait([[0, 0], [4, -8], [10 + v, -14]], g + 2);
}

// Balançoire avec un petit personnage qui se balance
function balancoire(t, g) {
  trait([[-62, 0], [-58, -92], [-54, 0]], g);          // pied gauche
  trait([[62, 0], [58, -92], [54, 0]], g + 1);         // pied droit
  trait([[-60, -92], [60, -92]], g + 2);               // barre du haut

  // balançoire vide à droite
  trait([[22, -92], [22, -26]], g + 3);
  trait([[44, -92], [44, -26]], g + 4);
  trait([[18, -24], [48, -24]], g + 5);

  // balançoire avec le personnage à gauche
  fctx.save();
  fctx.translate(-30, -92);
  fctx.rotate(Math.sin(t * 1.4) * 0.35);
  trait([[-12, 0], [-12, 66]], g + 6);
  trait([[12, 0], [12, 66]], g + 7);
  trait([[-16, 68], [16, 68]], g + 8);
  cercleMain(0, 44, 7, g + 9);                         // tête
  trait([[-4, 36], [-6, 30]], g + 10);                 // petites couettes
  trait([[4, 36], [6, 30]], g + 11);
  trait([[0, 51], [0, 64]], g + 12);                   // corps
  trait([[-7, 56], [0, 54], [7, 56]], g + 13);         // bras
  fctx.restore();
}

// Alien flottant, tête grise et grands yeux noirs
function alien(t, g) {
  const flotte = Math.sin(t * 1.1 + g) * 6;
  fctx.save();
  fctx.translate(0, flotte);

  // antennes
  trait([[-18, -36], [-26, -52], [-34, -66]], g);
  trait([[18, -36], [26, -52], [34, -66]], g + 1);
  fctx.fillStyle = REMPLI_DESSINS;
  fctx.beginPath(); fctx.arc(-34, -69, 5, 0, Math.PI * 2); fctx.fill();
  fctx.beginPath(); fctx.arc(34, -69, 5, 0, Math.PI * 2); fctx.fill();

  // tête
  fctx.beginPath();
  fctx.moveTo(-38, -20);
  fctx.bezierCurveTo(-38, -48, 38, -48, 38, -20);
  fctx.bezierCurveTo(38, 14, 15, 42, 0, 48);
  fctx.bezierCurveTo(-15, 42, -38, 14, -38, -20);
  fctx.fill();

  // yeux (ils clignent de temps en temps)
  const clin = (Math.sin(t * 0.9 + g) > 0.97) ? 0.15 : 1;
  fctx.fillStyle = "#050505";
  fctx.beginPath(); fctx.ellipse(-17, -6, 7, 15 * clin, -0.55, 0, Math.PI * 2); fctx.fill();
  fctx.beginPath(); fctx.ellipse(17, -6, 7, 15 * clin, 0.55, 0, Math.PI * 2); fctx.fill();
  fctx.restore();
}

// Tentacules tordus qui ondulent
function tentacules(t, g) {
  for (let j = 0; j < 3; j++) {
    const pts = [];
    for (let k = 0; k <= 9; k++) {
      pts.push([j * 16 + Math.sin(t * 1.5 + k * 0.6 + j) * k * 1.4, -k * (12 + j * 3)]);
    }
    trait(pts, g + j);
    trait(pts.map(([x, y]) => [x + 5, y]), g + j + 5, 1);   // double trait
  }
}

// Petite maison
function maison(t, g) {
  trait([[-30, 0], [-30, -35], [30, -35], [30, 0], [-30, 0]], g);
  trait([[-37, -35], [0, -64], [37, -35]], g + 1);
  trait([[16, -52], [16, -66], [26, -66], [26, -45]], g + 2);       // cheminée
  trait([[-6, 0], [-6, -17], [6, -17], [6, 0]], g + 3);             // porte
  trait([[-23, -28], [-13, -28], [-13, -19], [-23, -19], [-23, -28]], g + 4);
  trait([[13, -28], [23, -28], [23, -19], [13, -19], [13, -28]], g + 5);
}

// Étincelle qui scintille
function etoile(t, g) {
  const a = 0.3 + 0.7 * Math.abs(Math.sin(t * 1.6 + g));
  fctx.globalAlpha = a;
  trait([[0, -9], [0, 9]], g, 0.4);
  trait([[-9, 0], [9, 0]], g + 1, 0.4);
  trait([[-4, -4], [4, 4]], g + 2, 0.3);
  trait([[-4, 4], [4, -4]], g + 3, 0.3);
  fctx.globalAlpha = 1;
}

/* --- Où placer les dessins (en fraction de l'écran) --- */
// [dessin, x, y, taille]
const DESSINS = [
  [balancoire, 0.07, 0.95, 1.15],
  [maison,     0.93, 0.96, 1.0],
  [maison,     0.24, 0.99, 0.6],
  [alien,      0.94, 0.13, 1.0],
  [tentacules, 0.02, 0.62, 1.0],
  [tentacules, 0.985, 0.55, 0.8],
];
// Herbes et étincelles posées au hasard (mais toujours au même endroit)
for (let i = 0; i < 34; i++) DESSINS.push([herbe, Math.random(), 0.1 + Math.random() * 0.9, 0.6 + Math.random() * 0.6]);
for (let i = 0; i < 16; i++) DESSINS.push([etoile, Math.random(), Math.random() * 0.9, 0.5 + Math.random() * 0.8]);

function dessinerDessins(t) {
  fctx.strokeStyle = TRAIT_DESSINS;
  fctx.lineCap = "round";
  fctx.lineJoin = "round";
  DESSINS.forEach(([fn, fx, fy, echelle], i) => {
    const s = U * echelle;
    fctx.save();
    fctx.translate(fond.width * fx, fond.height * fy);
    fctx.scale(s, s);
    fctx.lineWidth = 2 / s;
    fn(t, i * 1.7);
    fctx.restore();
  });
}

/* --- Cendres --- */
const cendres = Array.from({ length: CENDRES }, () => ({
  x: Math.random(), y: Math.random(),
  r: 0.6 + Math.random() * 1.6,
  vy: 6 + Math.random() * 14,          // monte lentement
  dx: Math.random() * Math.PI * 2,     // phase du balancement
  scintille: Math.random() * Math.PI * 2,
}));

/* --- Boucle d'animation du fond --- */
function dessinerFond(ms) {
  // tant que l'intro est affichée, on ne dessine pas le fond du jeu
  if (!jeuActif && !reduit) { requestAnimationFrame(dessinerFond); return; }
  const t = ms / 1000;
  fctx.clearRect(0, 0, fond.width, fond.height);

  // lueur de lune très discrète
  const lueur = fctx.createRadialGradient(fond.width * .8, fond.height * .18, 0, fond.width * .8, fond.height * .18, 260);
  lueur.addColorStop(0, "rgba(255,255,255,.07)");
  lueur.addColorStop(1, "rgba(255,255,255,0)");
  fctx.fillStyle = lueur;
  fctx.fillRect(0, 0, fond.width, fond.height);

  // villes (la plus lointaine d'abord)
  for (const v of villes) dessinerVille(v, (t * v.vitesse) % v.largeur, fond.height);

  // dessins faits main
  dessinerDessins(t);

  // cendres qui montent et scintillent
  for (const c of cendres) {
    const y = ((c.y * fond.height - t * c.vy) % fond.height + fond.height) % fond.height;
    const x = c.x * fond.width + Math.sin(t * 0.6 + c.dx) * 14;
    const a = 0.25 + 0.35 * Math.abs(Math.sin(t * 1.3 + c.scintille));
    fctx.fillStyle = `rgba(255,255,255,${a})`;
    fctx.beginPath(); fctx.arc(x, y, c.r, 0, Math.PI * 2); fctx.fill();
  }

  if (!reduit) requestAnimationFrame(dessinerFond);
}

function ajusterFond() {
  fond.width = window.innerWidth;
  fond.height = window.innerHeight;
  U = Math.min(fond.width, fond.height) / 800;
  if (reduit) dessinerFond(0);
}
window.addEventListener("resize", ajusterFond);
ajusterFond();
requestAnimationFrame(dessinerFond);

dessiner();

/* =====================================================
   INTRO : carrousel de 3 rectangles + ville dessinée à la main
   ===================================================== */
const intro = document.getElementById("intro");
const piste = document.getElementById("piste");
const diapos = [...document.querySelectorAll(".diapo")];
const btnPrec = document.getElementById("prec");
const btnSuiv = document.getElementById("suiv");
let diapoActive = 0;

// Va au rectangle numéro i (0, 1 ou 2)
function allerA(i) {
  diapoActive = Math.max(0, Math.min(diapos.length - 1, i));
  piste.style.transform = `translateX(${-diapoActive * 100}%)`;
  // les rectangles hors écran ne sont pas cliquables ni atteignables au clavier
  diapos.forEach((d, k) => { d.inert = (k !== diapoActive); });
  // on cache la flèche quand il n'y a plus rien dans ce sens
  btnPrec.classList.toggle("cache", diapoActive === 0);
  btnSuiv.classList.toggle("cache", diapoActive === diapos.length - 1);
}

btnPrec.addEventListener("click", () => { sons.clic(); allerA(diapoActive - 1); });
btnSuiv.addEventListener("click", () => { sons.clic(); allerA(diapoActive + 1); });

// Flèches du clavier
document.addEventListener("keydown", e => {
  if (jeuActif) return;
  if (e.key === "ArrowRight") allerA(diapoActive + 1);
  if (e.key === "ArrowLeft") allerA(diapoActive - 1);
});

// Swipe au doigt ou à la souris
const carrousel = document.getElementById("carrousel");
let departX = null;
carrousel.addEventListener("pointerdown", e => { departX = e.clientX; });
carrousel.addEventListener("pointerup", e => {
  if (departX === null) return;
  const dx = e.clientX - departX;
  departX = null;
  if (Math.abs(dx) > 60) allerA(diapoActive + (dx < 0 ? 1 : -1));
});

// Clic sur l'alien : l'intro disparaît, la roulette apparaît
document.getElementById("alien").addEventListener("click", () => {
  sons.clic();
  jeuActif = true;
  intro.classList.add("sortie");
  document.getElementById("ecran-jeu").classList.add("visible");
});

// Clic sur le logo (dans le jeu) : on revient au premier rectangle
document.getElementById("logo").addEventListener("click", () => {
  if (enCours) return;                       // pas de retour pendant que la bille tourne
  sons.clic();
  jeuActif = false;
  document.getElementById("ecran-jeu").classList.remove("visible");
  intro.classList.remove("sortie");
  // on se replace sur le rectangle 1 sans faire défiler les autres
  piste.style.transition = "none";
  allerA(0);
  piste.offsetWidth;                         // force le navigateur à appliquer le changement
  piste.style.transition = "";
});

allerA(0);

/* ----- Ville dessinée à la main (traits blancs un peu tremblants) ----- */
const villeCanvas = document.getElementById("ville");
const vctx = villeCanvas.getContext("2d");

// Petit générateur de hasard : le dessin est toujours le même à chaque affichage
function hasard(graine) {
  let a = graine;
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// Prépare un chemin qui relie les points avec un petit tremblement
function chemin(points, alea, tremble = 1.8, ferme = false) {
  const pts = ferme ? [...points, points[0]] : points;
  vctx.beginPath();
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const n = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 9));
    for (let k = (i === 0 ? 0 : 1); k <= n; k++) {
      const f = k / n;
      const x = x1 + (x2 - x1) * f + (alea() - 0.5) * 2 * tremble;
      const y = y1 + (y2 - y1) * f + (alea() - 0.5) * 2 * tremble;
      if (i === 0 && k === 0) vctx.moveTo(x, y); else vctx.lineTo(x, y);
    }
  }
}

function batiment(x, base, w, h, alea) {
  const haut = base - h;
  // forme du bâtiment (parfois un toit en pente), rempli de noir pour cacher ce qui est derrière
  const toit = alea() < 0.35 ? [[x + w * 0.5, haut - 10 - alea() * 14]] : [];
  chemin([[x, base + 12], [x, haut], ...toit, [x + w, haut], [x + w, base + 12]], alea, 1.8, true);
  vctx.fillStyle = "#050505";
  vctx.fill();
  vctx.stroke();

  // fenêtres
  for (let gy = haut + 20; gy < base - 40; gy += 36) {
    for (let gx = x + 12; gx < x + w - 24; gx += 28) {
      if (alea() < 0.55) {
        const fw = 12 + alea() * 6, fh = 18 + alea() * 8;
        chemin([[gx, gy], [gx + fw, gy], [gx + fw, gy + fh], [gx, gy + fh]], alea, 1, true);
        vctx.stroke();
      }
    }
  }
  // antenne
  if (alea() < 0.2) {
    chemin([[x + w * 0.6, haut], [x + w * 0.6, haut - 28]], alea, 1);
    vctx.stroke();
  }
}

function dessinerVilleMain() {
  const w = villeCanvas.width = window.innerWidth;
  const h = villeCanvas.height = window.innerHeight;
  vctx.clearRect(0, 0, w, h);
  vctx.strokeStyle = "rgba(255,255,255,.88)";
  vctx.lineWidth = 2;
  vctx.lineCap = "round";
  vctx.lineJoin = "round";

  const alea = hasard(11);
  let x = -30;
  while (x < w) {
    // plus on est près des bords, plus les immeubles sont hauts
    const bord = Math.abs((x / w) * 2 - 1);
    const bw = 55 + alea() * 55;
    const bh = h * (0.1 + (0.12 + 0.3 * bord) * (0.5 + alea()));
    batiment(x, h, bw, bh, alea);
    x += bw * (0.6 + alea() * 0.5);
  }
}
window.addEventListener("resize", dessinerVilleMain);
dessinerVilleMain();