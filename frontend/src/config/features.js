// 🟢 Interrupteurs de fonctionnalités. Un seul endroit pour activer/désactiver
// une partie de l'app sans toucher aux écrans.
//
// SUBSCRIPTIONS_FOR_STUDENTS : false = l'onglet/les boutons "Abonnement" sont
// masqués pour les étudiants (carte de l'accueil, bouton "Voir les abonnements"
// de la bibliothèque et de la révision). L'écran Subscription et tout le
// backend (plans, paiement FedaPay, contrôle d'accès) restent en place :
// repasser à true suffit pour tout réafficher. Les admins ne sont pas concernés
// (ils gèrent les abonnements depuis le panneau Admin).
export const FEATURES = {
  SUBSCRIPTIONS_FOR_STUDENTS: false,
};

export default FEATURES;
