import React from 'react';
import AdminDashboardScreen from './AdminDashboardScreen';

// Panneau Super-Admin : gestion globale (structure académique, administrateurs et zones,
// utilisateurs et rôles, abonnements). Les tâches de contenu (modération des documents,
// questions de révision) restent dans le Panneau Administrateur, ouvert séparément depuis le profil.
export default function SuperAdminDashboardScreen(props) {
  return <AdminDashboardScreen {...props} mode="super" />;
}
