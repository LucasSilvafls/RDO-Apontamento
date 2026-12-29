'use client';

import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  Building2,
  Eye,
  EyeOff,
  HardHat,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { getDemoProfiles, signInWithCredentials } from '@/lib/rdo-store';
import { SEED_PROFILES } from '@/lib/seed-data';
import { isSupabaseConfigured } from '@/lib/supabase';
import type { Profile } from '@/lib/types';
import { CasagrandeLogo } from './CasagrandeLogo';
import { LoginHeroCarousel } from './LoginHeroCarousel';

interface LoginViewProps {
  onLoginSuccess: (profile: Profile) => void;
}

export function LoginView({ onLoginSuccess }: LoginViewProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [demoProfiles, setDemoProfiles] = useState<Profile[]>(() =>
    SEED_PROFILES.filter((p) => p.ativo)
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDemoProfiles(getDemoProfiles());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await signInWithCredentials(identifier, password);
      if (result.error || !result.user) {
        setError(result.error || 'Não foi possível entrar.');
      } else {
        onLoginSuccess(result.user);
      }
    } finally {
      setLoading(false);
    }
  }

  function handleQuickDemoLogin(profile: Profile) {
    setError(null);
    onLoginSuccess(profile);
  }

  return (
    <div className="min-h-screen bg-white lg:grid lg:grid-cols-12">
      {/* Painel Visual Institucional (Esquerda — Desktop) */}
      <aside
        aria-label="Operação florestal Casagrande"
        className="relative hidden lg:flex lg:col-span-7 flex-col justify-end overflow-hidden bg-[#04331d]"
      >
        <LoginHeroCarousel />

        {/* Fusão suave na borda direita para o branco do formulário */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-40 bg-gradient-to-l from-white via-white/75 to-transparent"
        />

        {/* Scrim de contraste medido na base para leitura impecável */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#032414]/95 via-[#042e1a]/45 to-[#042e1a]/10"
        />

        <div className="relative z-10 max-w-xl px-12 pb-14 pr-20 text-white">
          <div className="flex items-center gap-3">
            <span className="h-[2px] w-9 bg-[#a3c628]" aria-hidden="true" />
            <span className="font-display text-xs font-semibold tracking-[0.14em] text-[#d9ef8b]">
              GESTÃO DE RDO · ESTRADAS FLORESTAIS
            </span>
          </div>

          <h2 className="mt-4 font-display text-[2.35rem] leading-[1.12] font-bold tracking-[-0.02em] text-white">
            Medição diária do campo ao escritório.
          </h2>

          <div className="mt-7 pt-5 border-t border-white/15 flex items-center gap-6 text-xs text-[#bfd3c8]">
            <span>Proposta 11.136 · Rev 006</span>
            <span aria-hidden="true">·</span>
            <span>Operação online e offline</span>
          </div>
        </div>
      </aside>

      {/* Painel de Autenticação (Direita) */}
      <main className="lg:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-14 bg-white">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-[400px] mx-auto"
        >
          {/* Marca Oficial Casagrande */}
          <div className="mb-8">
            <CasagrandeLogo variant="login" />
          </div>

          <div>
            <h1 className="font-display text-[1.95rem] font-bold tracking-[-0.02em] text-[#0f1f17]">
              Bem-vindo
            </h1>
            <p className="mt-1.5 text-sm text-[#4e6156]">
              Entre com seu e-mail corporativo ou matrícula para acessar o RDO.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <div>
              <label
                htmlFor="login-identifier"
                className="block text-[13px] font-semibold text-[#1b2e24] mb-1.5"
              >
                E-mail ou Matrícula
              </label>
              <div className="relative">
                <Mail
                  aria-hidden="true"
                  className="pointer-events-none h-[18px] w-[18px] text-[#5e7368] absolute left-3.5 top-1/2 -translate-y-1/2"
                />
                <input
                  id="login-identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="ex.: 1042 ou adm@casagrande.com.br"
                  className="w-full min-h-[48px] rounded-xl border border-[#d6e0da] bg-[#f2f6f4] pl-11 pr-4 text-sm text-[#0f1f17] placeholder:text-[#7a8d82] focus:bg-white focus:border-[#08663a] focus:outline-none focus:ring-2 focus:ring-[#08663a]/15 transition-colors"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-[13px] font-semibold text-[#1b2e24] mb-1.5"
              >
                Senha
              </label>
              <div className="relative">
                <Lock
                  aria-hidden="true"
                  className="pointer-events-none h-[18px] w-[18px] text-[#5e7368] absolute left-3.5 top-1/2 -translate-y-1/2"
                />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Digite sua senha"
                  className="w-full min-h-[48px] rounded-xl border border-[#d6e0da] bg-[#f2f6f4] pl-11 pr-12 text-sm text-[#0f1f17] placeholder:text-[#7a8d82] focus:bg-white focus:border-[#08663a] focus:outline-none focus:ring-2 focus:ring-[#08663a]/15 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-[#5e7368] hover:text-[#0f1f17] transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-[#f5c2c2] bg-[#fef2f2] px-3.5 py-3 text-xs text-[#991b1b]"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-2 w-full min-h-[50px] flex items-center justify-center gap-2 rounded-xl bg-[#08663a] px-5 py-3 text-sm font-semibold text-white hover:bg-[#06522e] active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer"
            >
              <span>{loading ? 'Autenticando...' : 'Entrar no sistema'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* Acesso Rápido para Validação dos Perfis */}
          {!isSupabaseConfigured && (
            <div className="mt-8 pt-6 border-t border-[#e7ede9]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#1b2e24]">
                  Acesso rápido para validação
                </p>
                <span className="text-[11px] text-[#5e7368]">Ambiente prévio</span>
              </div>

              <div className="mt-3 divide-y divide-[#ebf0ed] rounded-xl border border-[#e2e8e4] bg-[#f8faf9] overflow-hidden">
                {demoProfiles.map((profile) => {
                  const isAdmin = profile.role === 'admin';
                  const isGestor = profile.role === 'gestor';
                  return (
                    <button
                      key={profile.id}
                      type="button"
                      onClick={() => handleQuickDemoLogin(profile)}
                      className="w-full min-h-[52px] flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-[#edf5f0] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`flex h-8 w-8 items-center justify-center rounded-lg shrink-0 ${
                            isAdmin
                              ? 'bg-[#04331d] text-[#a3c628]'
                              : isGestor
                                ? 'bg-[#0d7a45] text-white'
                                : 'bg-[#08663a]/12 text-[#08663a]'
                          }`}
                        >
                          {isAdmin ? (
                            <Building2 className="h-4 w-4" />
                          ) : isGestor ? (
                            <Briefcase className="h-4 w-4" />
                          ) : (
                            <HardHat className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-[#0f1f17] truncate">
                            {profile.nome}
                          </p>
                          <p className="text-[11px] text-[#55695e] truncate">
                            {isAdmin
                              ? 'Escritório ADM'
                              : isGestor
                                ? 'Gestor'
                                : 'Encarregado de Campo'}{' '}
                            · Mat.{' '}
                            <span className="font-mono tabular-nums">{profile.matricula}</span>
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-[#08663a] whitespace-nowrap shrink-0">
                        Entrar
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Rodapé discreto de segurança */}
          <div className="mt-7 pt-5 border-t border-[#eef2ef] text-center">
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#55695e]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#08663a]" />
              <span>Acesso exclusivo da Casagrande</span>
            </p>
            <p className="mt-1 text-[11px] text-[#7c8f84]">
              Ambiente corporativo · Dados protegidos por perfil de acesso.
            </p>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
