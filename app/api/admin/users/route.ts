import { NextResponse } from 'next/server';
import { normalizeUserRole } from '@/lib/calculations';
import { getSupabaseAdminClient } from '@/lib/supabase-admin';
import type { Profile, UserRole } from '@/lib/types';

async function authenticateAdmin(request: Request) {
  const adminClient = getSupabaseAdminClient();
  if (!adminClient) {
    return {
      error: NextResponse.json(
        {
          error:
            'SUPABASE_SERVICE_ROLE_KEY não configurada no servidor (.env.local). Configure-a para gerenciar usuários pelo painel ADM.',
        },
        { status: 503 }
      ),
    };
  }

  const authHeader = request.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return { error: NextResponse.json({ error: 'Token de autenticação ausente.' }, { status: 401 }) };
  }

  const { data: userData, error: userErr } = await adminClient.auth.getUser(token);
  if (userErr || !userData.user) {
    return { error: NextResponse.json({ error: 'Sessão inválida ou expirada.' }, { status: 401 }) };
  }

  const { data: callerProfile, error: profErr } = await adminClient
    .from('profiles')
    .select('id, nome, role, ativo')
    .eq('id', userData.user.id)
    .single();

  if (profErr || !callerProfile || callerProfile.role !== 'admin' || !callerProfile.ativo) {
    return {
      error: NextResponse.json(
        { error: 'Acesso negado: recurso exclusivo para perfil administrativo (ADM).' },
        { status: 403 }
      ),
    };
  }

  return { adminClient, callerProfile };
}

function normalizeMatricula(raw: unknown): string | null {
  const cleaned = String(raw ?? '').trim();
  if (!cleaned || /^[-–—]+$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

function normalizeEquipmentIds(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const cleaned = raw.map((id) => String(id ?? '').trim()).filter(Boolean);
  return cleaned.length > 0 ? Array.from(new Set(cleaned)) : null;
}

function mapProfile(row: Record<string, unknown>): Profile {
  return {
    id: String(row.id),
    nome: String(row.nome ?? ''),
    matricula: String(row.matricula ?? ''),
    email: String(row.email ?? ''),
    role: normalizeUserRole(row.role),
    frente_padrao_id: row.frente_padrao_id ? String(row.frente_padrao_id) : null,
    equipamentos_permitidos: normalizeEquipmentIds(row.equipamentos_permitidos),
    ativo: row.ativo !== false,
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

export async function POST(request: Request) {
  const auth = await authenticateAdmin(request);
  if ('error' in auth) return auth.error;
  const { adminClient, callerProfile } = auth;

  try {
    const body = (await request.json()) as {
      nome?: string;
      matricula?: string;
      email?: string;
      role?: UserRole;
      frente_padrao_id?: string | null;
      equipamentos_permitidos?: string[] | null;
      ativo?: boolean;
      password?: string;
    };

    const nome = String(body.nome ?? '').trim();
    const matricula = normalizeMatricula(body.matricula);
    const email = String(body.email ?? '').trim().toLowerCase();
    const role: UserRole = normalizeUserRole(body.role);
    const frentePadraoId = body.frente_padrao_id ? String(body.frente_padrao_id) : null;
    const equipamentosPermitidos =
      role === 'encarregado' ? normalizeEquipmentIds(body.equipamentos_permitidos) : null;
    const ativo = body.ativo !== false;
    const password = String(body.password ?? '').trim();

    if (!nome || !email) {
      return NextResponse.json({ error: 'Nome e e-mail são obrigatórios.' }, { status: 400 });
    }
    if (password.length < 6) {
      return NextResponse.json(
        { error: 'Informe uma senha inicial com pelo menos 6 caracteres.' },
        { status: 400 }
      );
    }

    if (matricula) {
      const { data: existingMat } = await adminClient
        .from('profiles')
        .select('id, nome')
        .ilike('matricula', matricula)
        .maybeSingle();
      if (existingMat) {
        return NextResponse.json(
          {
            error: `A matrícula "${matricula}" já está em uso por ${existingMat.nome}. Informe outra matrícula ou deixe o campo em branco.`,
          },
          { status: 409 }
        );
      }
    }

    const { data: createdAuth, error: authErr } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });

    if (authErr || !createdAuth.user) {
      return NextResponse.json(
        { error: authErr?.message || 'Erro ao criar usuário no Supabase Auth.' },
        { status: 400 }
      );
    }

    const { data: insertedProfile, error: profErr } = await adminClient
      .from('profiles')
      .insert({
        id: createdAuth.user.id,
        nome,
        matricula,
        email,
        role,
        frente_padrao_id: frentePadraoId,
        equipamentos_permitidos: equipamentosPermitidos,
        ativo,
      })
      .select('*')
      .single();

    if (profErr || !insertedProfile) {
      await adminClient.auth.admin.deleteUser(createdAuth.user.id);
      return NextResponse.json(
        { error: profErr?.message || 'Erro ao salvar perfil do usuário.' },
        { status: 400 }
      );
    }

    const user = mapProfile(insertedProfile as Record<string, unknown>);
    await adminClient.from('audit_logs').insert({
      tabela: 'profiles',
      registro_id: user.id,
      usuario_id: callerProfile.id,
      usuario_nome: callerProfile.nome,
      acao: `Usuário ${user.nome} criado (${user.role})`,
      dados_anteriores: null,
      dados_novos: user as unknown as Record<string, unknown>,
    });

    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erro interno ao criar usuário.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await authenticateAdmin(request);
  if ('error' in auth) return auth.error;
  const { adminClient, callerProfile } = auth;

  try {
    const body = (await request.json()) as {
      id?: string;
      nome?: string;
      matricula?: string;
      email?: string;
      role?: UserRole;
      frente_padrao_id?: string | null;
      equipamentos_permitidos?: string[] | null;
      ativo?: boolean;
      password?: string;
    };

    const id = String(body.id ?? '').trim();
    if (!id) {
      return NextResponse.json({ error: 'ID do usuário é obrigatório.' }, { status: 400 });
    }

    const { data: prev } = await adminClient.from('profiles').select('*').eq('id', id).single();
    if (!prev) {
      return NextResponse.json({ error: 'Usuário não encontrado.' }, { status: 404 });
    }

    const nome = String(body.nome ?? prev.nome).trim();
    const matricula =
      body.matricula !== undefined
        ? normalizeMatricula(body.matricula)
        : normalizeMatricula(prev.matricula);
    const email = String(body.email ?? prev.email ?? '').trim().toLowerCase();
    const role: UserRole =
      body.role !== undefined ? normalizeUserRole(body.role) : normalizeUserRole(prev.role);
    const frentePadraoId = body.frente_padrao_id ? String(body.frente_padrao_id) : null;
    const equipamentosPermitidos =
      role !== 'encarregado'
        ? null
        : body.equipamentos_permitidos !== undefined
          ? normalizeEquipmentIds(body.equipamentos_permitidos)
          : normalizeEquipmentIds(prev.equipamentos_permitidos);
    const ativo = body.ativo !== false;
    const password = String(body.password ?? '').trim();

    if (password && password.length < 6) {
      return NextResponse.json(
        { error: 'A nova senha deve ter pelo menos 6 caracteres.' },
        { status: 400 }
      );
    }

    if (matricula) {
      const { data: existingMat } = await adminClient
        .from('profiles')
        .select('id, nome')
        .ilike('matricula', matricula)
        .neq('id', id)
        .maybeSingle();
      if (existingMat) {
        return NextResponse.json(
          {
            error: `A matrícula "${matricula}" já está em uso por ${existingMat.nome}. Informe outra matrícula ou deixe o campo em branco.`,
          },
          { status: 409 }
        );
      }
    }

    const authPatch: { email?: string; password?: string } = {};
    if (email && email !== prev.email) authPatch.email = email;
    if (password) authPatch.password = password;

    if (Object.keys(authPatch).length > 0) {
      const { error: authUpdErr } = await adminClient.auth.admin.updateUserById(id, authPatch);
      if (authUpdErr) {
        return NextResponse.json({ error: authUpdErr.message }, { status: 400 });
      }
    }

    const { data: updated, error: updErr } = await adminClient
      .from('profiles')
      .update({
        nome,
        matricula,
        email,
        role,
        frente_padrao_id: frentePadraoId,
        equipamentos_permitidos: equipamentosPermitidos,
        ativo,
      })
      .eq('id', id)
      .select('*')
      .single();

    if (updErr || !updated) {
      return NextResponse.json(
        { error: updErr?.message || 'Erro ao atualizar perfil.' },
        { status: 400 }
      );
    }

    const user = mapProfile(updated as Record<string, unknown>);
    await adminClient.from('audit_logs').insert({
      tabela: 'profiles',
      registro_id: user.id,
      usuario_id: callerProfile.id,
      usuario_nome: callerProfile.nome,
      acao: `Usuário ${user.nome} atualizado`,
      dados_anteriores: prev as Record<string, unknown>,
      dados_novos: user as unknown as Record<string, unknown>,
    });

    return NextResponse.json({ user });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erro interno ao atualizar usuário.' },
      { status: 500 }
    );
  }
}
