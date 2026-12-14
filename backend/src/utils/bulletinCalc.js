// 🟢 Calcul du bulletin — fonction PURE, partagée à l'identique avec l'app
// (frontend/src/utils/bulletinCalc.js : un test vérifie que les deux fichiers sont identiques).
//
// Règles :
//  - moyenne d'un ECU = poidsTD % × note TD + poidsDevoir % × note Devoir (40/60 par défaut) ;
//  - moyenne d'une UE = moyenne de ses ECU pondérée par leurs crédits ;
//  - une UE est validée si sa moyenne atteint le seuil de la faculté : elle donne alors TOUS
//    ses crédits, sinon aucun (compensation entre ECU d'une même UE) ;
//  - moyenne du semestre = moyenne des UE pondérée par leurs crédits ;
//  - mention : seuil → Passable, 12 → Assez bien, 14 → Bien, 16 → Très bien (si le semestre est complet).
// Tant qu'une note manque, la valeur concernée reste `null` (rien n'est deviné).

const round2 = (n) => Math.round(n * 100) / 100;
const isNum = (v) => typeof v === 'number' && !Number.isNaN(v);

function mention(moyenne, seuil) {
  if (!isNum(moyenne) || moyenne < seuil) return null;
  if (moyenne >= 16) return 'Très bien';
  if (moyenne >= 14) return 'Bien';
  if (moyenne >= 12) return 'Assez bien';
  return 'Passable';
}

// ues : [{ nom, credits?, items: [{ cle, nom, credits, poidsTD, poidsDevoir }] }]
// notes : { [cle]: { td, devoir, poidsTD?, poidsDevoir? } }
function computeBulletin(ues, notes, seuil) {
  const note = notes || {};
  let totalCredits = 0;
  let creditsValides = 0;
  let sommePond = 0;
  let toutComplet = ues.length > 0;

  const resUes = ues.map((ue) => {
    let ueCredits = 0;
    let ueSomme = 0;
    let ueComplet = ue.items.length > 0;

    const items = ue.items.map((it) => {
      const n = note[it.cle] || {};
      const pTD = isNum(n.poidsTD) && isNum(n.poidsDevoir) ? n.poidsTD : it.poidsTD;
      const pDev = isNum(n.poidsTD) && isNum(n.poidsDevoir) ? n.poidsDevoir : it.poidsDevoir;
      const td = isNum(n.td) ? n.td : null;
      const devoir = isNum(n.devoir) ? n.devoir : null;
      const moyenne = td !== null && devoir !== null ? round2((td * pTD + devoir * pDev) / 100) : null;
      ueCredits += it.credits;
      if (moyenne === null) ueComplet = false; else ueSomme += moyenne * it.credits;
      return { cle: it.cle, td, devoir, poidsTD: pTD, poidsDevoir: pDev, moyenne };
    });

    const moyenne = ueComplet && ueCredits > 0 ? round2(ueSomme / ueCredits) : null;
    const valide = moyenne === null ? null : moyenne >= seuil;
    const credValides = valide ? ueCredits : 0;
    totalCredits += ueCredits;
    creditsValides += credValides;
    if (moyenne === null) toutComplet = false; else sommePond += moyenne * ueCredits;
    return { nom: ue.nom, credits: ueCredits, moyenne, valide, creditsValides: credValides, items };
  });

  const moyenneSemestre = toutComplet && totalCredits > 0 ? round2(sommePond / totalCredits) : null;
  return {
    ues: resUes,
    totalCredits,
    creditsValides,
    moyenneSemestre,
    mention: mention(moyenneSemestre, seuil),
    complet: toutComplet,
    seuil,
  };
}

module.exports = { computeBulletin, mention, round2 };
