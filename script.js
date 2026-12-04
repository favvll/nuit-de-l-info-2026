/* =====================================================
   INTRO : carrousel de 3 rectangles + ville dessinée à la main
   ===================================================== */
// Le jeu de la roulette n'est pas encore intégré : valeurs par défaut pour que le carrousel fonctionne
const sons = window.sons || { clic() {} };
let jeuActif = false;
let enCours = false;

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
  const r = intro.getBoundingClientRect();           // flèches actives seulement quand l'intro est à l'écran
  if (r.bottom < 0 || r.top > window.innerHeight) return;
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
  if (!document.getElementById("ecran-jeu")) return;   // jeu pas encore branché : on ne fait rien
  jeuActif = true;
  intro.classList.add("sortie");
  document.getElementById("ecran-jeu")?.classList.add("visible");
});

// Clic sur le logo (dans le jeu) : on revient au premier rectangle
document.getElementById("logo")?.addEventListener("click", () => {
  if (enCours) return;                       // pas de retour pendant que la bille tourne
  sons.clic();
  jeuActif = false;
  document.getElementById("ecran-jeu")?.classList.remove("visible");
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
  const w = villeCanvas.width = intro.clientWidth;
  const h = villeCanvas.height = intro.clientHeight;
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