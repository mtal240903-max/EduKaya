// Table de spéciation — Licence 1 Tronc commun (source : carnet de notes fourni).
// Chaque UE liste ses ECU avec leurs crédits. Le crédit d'une UE = somme de ses ECU.
module.exports = {
  option: 'Tronc commun',
  niveau: 'Licence 1',
  semestres: [
    {
      numero: 1,
      nom: 'Semestre 1',
      ues: [
        { nom: 'MATHS', ecus: [['Algèbre', 2], ['Analyse', 2]] },
        { nom: 'CHIMIE', ecus: [['Chimie Générale', 1], ['Chimie Minérale', 1], ['Chimie Organique', 1], ['Biochimie Structurale', 1]] },
        { nom: 'SCIENCES DE LA VIE ET DE LA TERRE 1', ecus: [['Zoologie générale', 1], ['Biologie cellulaire', 1], ['Botanique et Systématique végétale', 2]] },
        { nom: 'ECOLOGIE ET ENTOMOLOGIE GENERALE', ecus: [['Ecologie Générale', 2], ['Entomologie Générale', 2]] },
        { nom: 'PEDOLOGIE ET AGRICULTURE GENERALE', ecus: [['Pédologie/Physique et chimie du sol', 2], ['Agriculture Générale', 2]] },
        { nom: 'ECONOMIE ET SOCIOLOGIE GENERALE', ecus: [['Micro-économie', 1], ['Structure agraires et droit foncier', 1], ['Macro-économie', 1]] },
        { nom: 'STATISTIQUES DESCRIPTIVES ET INFORMATIQUE', ecus: [['Statistiques descriptives', 1], ['Informatique', 1]] },
        { nom: 'STAGE INTERNE', ecus: [['Preparation du stage interne', 1], ['Stage interne proprement dit', 2]] },
        { nom: 'ANGLAIS ET TEEO', ecus: [["Techniques d'expression écrite et orale", 1], ['Anglais', 1]] },
      ],
    },
    {
      numero: 2,
      nom: 'Semestre 2',
      ues: [
        { nom: 'SCIENCES PHYSIQUES', ecus: [['Thermodynamique', 1], ['Optique', 1], ['Mécanique', 1], ['Energies renouvelables', 2]] },
        { nom: 'GENETIQUE ET PHYSIOLOGIE', ecus: [['Génétique formelle', 2], ['Physiologie végétale', 1], ['Physiologie animale et anatomie', 1], ['Ecophysiologie', 1]] },
        { nom: 'GESTION ET ENTREPRENEURIAT', ecus: [['Comptabilité agricole', 2], ['Entrepreneuriat', 1], ['Economie rurale', 2]] },
        { nom: 'MICROBIOLOGIE ET BIOCHIMIE ALIMENTAIRE', ecus: [['Microbiologie générale', 1], ['Microbiologie des sols', 1], ['Biochimie alimentaire', 1]] },
        { nom: 'AQUACULTURE HYGIENE ET SANTE ANIMALE', ecus: [['Pêche et aquaculture générale', 1], ['Hygiène et santé animale', 1]] },
        { nom: 'METEO CLIMATO ET CHANGEMENT CLIMATIQUE', ecus: [['Météorologie Climatique et changement climatique', 3]] },
        { nom: 'SOCIOLOGIE RURALE ET VULGARISATION AGRICOLE', ecus: [['Sociologie rurale', 1], ['Vulgarisation agricole', 1]] },
        { nom: 'STAGE DESA', ecus: [["Phase d'exploitation", 3]] },
        { nom: 'INFORMATIQUE APPLIQUEE TEEO EN ANGLAIS', ecus: [["Techniques d'expression écrite et orale en Anglais", 1], ['Informatique Appliquée', 1]] },
      ],
    },
  ],
  // Crédits attendus par UE (lus dans la colonne « Nombre de crédits ») : contrôle de saisie.
  creditsUE: {
    1: [4, 4, 4, 4, 4, 3, 2, 3, 2],
    2: [5, 5, 5, 3, 2, 3, 2, 3, 2],
  },
  totalSemestre: 30,
};
