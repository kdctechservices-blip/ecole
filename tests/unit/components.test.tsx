// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PageHeader } from '../../src/components/ui/PageHeader';
import { Modal } from '../../src/components/ui/Modal';
import { LoginPage } from '../../src/modules/auth/LoginPage';
import { CommunicationPage } from '../../src/modules/communication/CommunicationPage';

const mockUseAuth = vi.fn();
const mockApiFetch = vi.fn();

vi.mock('../../src/modules/auth/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../../src/lib/api', () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
  setAuthToken: vi.fn(),
}));

vi.mock('../../src/modules/pwa/PWAInstallButton', () => ({
  PWAInstallButton: () => <button type="button">Installer PWA</button>,
}));

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('EDUGEST — Tests des composants React UI', () => {
  it('affiche PageHeader avec titre, description et actions', () => {
    render(
      <PageHeader
        title="Gestion des élèves"
        description="Inscriptions et dossiers scolaires"
        actions={<button type="button">Nouvel élève</button>}
      />
    );
    expect(screen.getByText('Gestion des élèves')).toBeInTheDocument();
    expect(screen.getByText('Inscriptions et dossiers scolaires')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nouvel élève' })).toBeInTheDocument();
  });

  it('ouvre et ferme Modal via le bouton ou la touche Escape', () => {
    const onClose = vi.fn();
    render(
      <Modal open={true} onClose={onClose} title="Modifier le dossier">
        <p>Contenu modal</p>
      </Modal>
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Modifier le dossier')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('affiche le formulaire d’initialisation au premier démarrage et soumet bootstrap', async () => {
    const bootstrap = vi.fn().mockResolvedValue(undefined);
    mockUseAuth.mockReturnValue({
      needsBootstrap: true,
      login: vi.fn(),
      bootstrap,
    });

    render(<LoginPage />);
    expect(screen.getByText('Initialiser le compte Administrateur Principal')).toBeInTheDocument();

    const passwordInput = screen.getByPlaceholderText('Choisissez un mot de passe');
    fireEvent.change(passwordInput, { target: { value: 'Admin2026!' } });
    fireEvent.click(screen.getByRole('button', { name: /Activer l’établissement/i }));

    await waitFor(() => {
      expect(bootstrap).toHaveBeenCalledWith({
        email: 'admin@edugest.edu',
        fullName: 'Administrateur Principal',
        password: 'Admin2026!',
        provisionSamplePasswords: true,
      });
    });
  });

  it('affiche la connexion standard et le mode mot de passe oublié', async () => {
    const login = vi.fn().mockResolvedValue(undefined);
    mockUseAuth.mockReturnValue({
      needsBootstrap: false,
      login,
      bootstrap: vi.fn(),
    });

    render(<LoginPage />);
    expect(screen.getByText('Connexion à EDUGEST')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('nom@edugest.edu'), {
      target: { value: 'secretariat@edugest.edu' },
    });
    const inputs = document.querySelectorAll('input[type="password"]');
    fireEvent.change(inputs[0], { target: { value: 'Secret2026!' } });
    fireEvent.click(screen.getByRole('button', { name: /Se connecter/i }));

    await waitFor(() => {
      expect(login).toHaveBeenCalledWith('secretariat@edugest.edu', 'Secret2026!');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Mot de passe oublié ?' }));
    expect(screen.getByText('Réinitialiser le mot de passe')).toBeInTheDocument();
  });

  it('affiche les annonces et bascule vers la messagerie directe avec compteur non lu', async () => {
    mockUseAuth.mockReturnValue({
      user: {
        id: 'u-admin',
        email: 'admin@edugest.edu',
        fullName: 'Admin',
        roles: ['admin'],
      },
    });

    mockApiFetch.mockImplementation(async (url: string) => {
      if (url === '/api/announcements') {
        return [
          {
            id: 'a1',
            title: 'Conseils du trimestre',
            body: 'Réunion vendredi 15h',
            audience: 'all',
            category: 'Pédagogie',
            event_date: '2026-03-23',
            created_at: '2026-03-01T10:00:00Z',
          },
        ];
      }
      if (url === '/api/messages') {
        return [
          {
            id: 'm1',
            sender_id: 'u-prof',
            recipient_id: 'u-admin',
            sender_name: 'Moussa Ndiaye',
            recipient_name: 'Admin',
            subject: 'Relevé notes 3ème A',
            body: 'Notes prêtes pour validation.',
            is_read: false,
            created_at: '2026-03-05T09:00:00Z',
          },
        ];
      }
      return [];
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <CommunicationPage />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Conseils du trimestre')).toBeInTheDocument();
    });

    const messagesTab = screen.getByRole('button', { name: /Messagerie directe \(1 non lu\)/i });
    fireEvent.click(messagesTab);

    await waitFor(() => {
      expect(screen.getByText(/Relevé notes 3ème A/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Marquer lu/i })).toBeInTheDocument();
    });
  });
});
