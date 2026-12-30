'use client';

import { useCallback, useEffect, useState } from 'react';
import { isManagementRole } from '@/lib/calculations';
import {
  getCurrentUserSession,
  getDemoProfiles,
  signOutUser,
  subscribeAuthChanges,
} from '@/lib/rdo-store';
import { isSupabaseConfigured } from '@/lib/supabase';
import type { Profile } from '@/lib/types';
import { AdminWorkspace } from './admin/AdminWorkspace';
import { FieldWorkspace } from './field/FieldWorkspace';
import { LoginView } from './LoginView';
import { ToastContainer, type ToastMessage } from './Toast';

function isSameProfile(a: Profile | null, b: Profile | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (
    a.id !== b.id ||
    a.nome !== b.nome ||
    a.matricula !== b.matricula ||
    a.email !== b.email ||
    a.role !== b.role ||
    a.frente_padrao_id !== b.frente_padrao_id ||
    a.ativo !== b.ativo ||
    a.created_at !== b.created_at
  ) {
    return false;
  }
  const eqA = a.equipamentos_permitidos ?? null;
  const eqB = b.equipamentos_permitidos ?? null;
  if (eqA === eqB) return true;
  if (!eqA || !eqB || eqA.length !== eqB.length) return false;
  for (let i = 0; i < eqA.length; i++) {
    if (eqA[i] !== eqB[i]) return false;
  }
  return true;
}

export function RdoAppShell() {
  const [user, setUser] = useState<Profile | null>(null);
  const [checkingSession, setCheckingSession] = useState<boolean>(isSupabaseConfigured);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastMessage, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 4200);
    },
    [dismissToast]
  );

  // Restaura sessão ativa do Supabase Auth ou suporta ?autostart=1 em modo demo
  useEffect(() => {
    let active = true;

    if (isSupabaseConfigured) {
      void getCurrentUserSession()
        .then((profile) => {
          if (active) {
            setUser((prev) => (isSameProfile(prev, profile) ? prev : profile));
          }
        })
        .catch(() => {
          if (active) setUser(null);
        })
        .finally(() => {
          if (active) setCheckingSession(false);
        });

      const unsubAuth = subscribeAuthChanges((nextProfile) => {
        if (active) {
          setUser((prev) => (isSameProfile(prev, nextProfile) ? prev : nextProfile));
        }
      });

      return () => {
        active = false;
        unsubAuth();
      };
    }

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        const roleParam = params.get('role');
        const targetRole =
          roleParam === 'encarregado'
            ? 'encarregado'
            : roleParam === 'gestor'
              ? 'gestor'
              : 'admin';
        const profiles = getDemoProfiles();
        const match = profiles.find((p) => p.role === targetRole);
        if (match) {
          const timer = window.setTimeout(() => setUser(match), 0);
          return () => window.clearTimeout(timer);
        }
      }
    }

    return () => {
      active = false;
    };
  }, []);

  async function handleLogout() {
    await signOutUser();
    setUser(null);
    pushToast({
      type: 'info',
      title: 'Sessão encerrada',
      description: 'Você pode entrar com outro perfil a qualquer momento.',
    });
  }

  if (checkingSession) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#f4f6f5] text-[#0f1f17] gap-3">
        <div className="h-8 w-8 rounded-full border-2 border-[#08663a] border-t-transparent animate-spin" />
        <p className="text-sm font-medium text-[#4e6156]">Verificando sessão Casagrande...</p>
      </div>
    );
  }

  return (
    <>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      {!user ? (
        <LoginView
          onLoginSuccess={(profile) => {
            setUser(profile);
            pushToast({
              type: 'success',
              title: `Bem-vindo(a), ${profile.nome}`,
              description:
                profile.role === 'admin'
                  ? 'Acesso completo ao Painel ADM (Preço 1,50%).'
                  : profile.role === 'gestor'
                    ? 'Acesso ao Painel de Indicadores, Dashboard Analítico e Fila de Conferência.'
                    : 'Operação em Campo pronta para apontamento do RDO.',
            });
          }}
        />
      ) : isManagementRole(user.role) ? (
        <AdminWorkspace user={user} onLogout={() => void handleLogout()} onToast={pushToast} />
      ) : (
        <FieldWorkspace user={user} onLogout={() => void handleLogout()} onToast={pushToast} />
      )}
    </>
  );
}
