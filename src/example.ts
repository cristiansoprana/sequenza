import type { Diagram } from './model';

export const example: Diagram = {
  version: 1,
  title: 'Login utente',
  autonumber: true,
  activations: true,
  footer: true,
  participants: [
    { id: 'user', name: 'Utente', kind: 'actor' },
    { id: 'fe', name: 'Web App', kind: 'frontend' },
    { id: 'auth', name: 'Auth Service', kind: 'service' },
    { id: 'db', name: 'DB Utenti', kind: 'database' },
    { id: 'bus', name: 'Eventi', kind: 'queue' },
  ],
  items: [
    { id: 'm1', type: 'message', from: 'user', to: 'fe', style: 'sync', label: 'Inserisce le credenziali' },
    { id: 'm2', type: 'message', from: 'fe', to: 'auth', style: 'sync', label: 'POST /login' },
    { id: 'm3', type: 'message', from: 'auth', to: 'db', style: 'sync', label: 'Cerca utente' },
    { id: 'm4', type: 'message', from: 'db', to: 'auth', style: 'reply', label: 'Dati utente' },
    { id: 'b1', type: 'open', block: 'alt', label: 'password corretta' },
    { id: 'm5', type: 'message', from: 'auth', to: 'auth', style: 'sync', label: 'Verifica password' },
    { id: 'm6', type: 'message', from: 'auth', to: 'bus', style: 'async', label: 'UserLoggedIn' },
    { id: 'm7', type: 'message', from: 'auth', to: 'fe', style: 'reply', label: '200 OK + token' },
    { id: 'e1', type: 'else', label: 'password errata' },
    { id: 'm9', type: 'message', from: 'auth', to: 'fe', style: 'reply', label: '401 Unauthorized' },
    { id: 'c1', type: 'close', label: '' },
    { id: 'n1', type: 'note', over: 'fe', label: 'Il token viene salvato\nin un cookie HttpOnly' },
    { id: 'm8', type: 'message', from: 'fe', to: 'user', style: 'reply', label: 'Mostra la dashboard' },
  ],
};
