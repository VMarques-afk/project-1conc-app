import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

if (!url || !key) {
  throw new Error('Configure VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY.');
}

/** O Supabase devolve o aluno com o erro no endereço quando o link de entrada não vale mais. */
export const loginLinkFailed = new URLSearchParams(window.location.hash.slice(1)).has('error');

/** Usado só para login: renova o token sozinho e nunca acessa tabelas. */
export const supabase = createClient(url, key);

/** Sessão de quem entrou só com o e-mail. A do Supabase, quando existe, tem prioridade. */
interface EmailSession {
  token: string;
  userId: string;
}

const EMAIL_SESSION_KEY = '1conc-sessao-email';
let notify: () => void = () => undefined;

function emailSession(): EmailSession | null {
  try {
    return JSON.parse(localStorage.getItem(EMAIL_SESSION_KEY) ?? 'null') as EmailSession | null;
  } catch {
    return null;
  }
}

export function startEmailSession(session: EmailSession): void {
  localStorage.setItem(EMAIL_SESSION_KEY, JSON.stringify(session));
  notify();
}

/** Renova o token do Supabase quando ele está perto de expirar. */
export async function accessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? emailSession()?.token ?? '';
}

export async function signOut(): Promise<void> {
  localStorage.removeItem(EMAIL_SESSION_KEY);
  await supabase.auth.signOut({ scope: 'local' });
  notify();
}

/** Avisa quem está conectado agora e a cada mudança. Devolve a função que cancela o aviso. */
export function onUserChange(callback: (userId: string | null) => void): () => void {
  let supabaseUserId: string | null = null;
  notify = () => callback(supabaseUserId ?? emailSession()?.userId ?? null);
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    supabaseUserId = session?.user.id ?? null;
    notify();
  });
  return () => {
    notify = () => undefined;
    data.subscription.unsubscribe();
  };
}

const MESSAGES: Record<string, string> = {
  invalid_credentials: 'E-mail ou senha incorretos.',
  email_not_confirmed: 'Confirme seu e-mail pelo link que enviamos antes de entrar.',
  user_already_exists: 'Já existe uma conta com este e-mail. Entre ou redefina a senha.',
  weak_password: 'Senha fraca. Use pelo menos 8 caracteres, com letras e números.',
  same_password: 'A nova senha precisa ser diferente da atual.',
  email_address_invalid: 'Este e-mail não é válido. Confira e tente de novo.',
  email_address_not_authorized: 'Ainda não conseguimos enviar e-mails para este endereço.',
  over_request_rate_limit: 'Muitas tentativas. Aguarde alguns minutos.',
  over_email_send_rate_limit: 'Muitos e-mails enviados. Aguarde alguns minutos.',
};

function check(error: { code?: string } | null): void {
  if (error) {
    throw new Error(
      MESSAGES[error.code ?? ''] ?? 'Não foi possível concluir agora. Tente novamente.'
    );
  }
}

/** Envia o link de entrada. No primeiro acesso, a conta é criada quando o aluno abre o link. */
export async function sendLoginLink(email: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim(),
    options: { emailRedirectTo: `${window.location.origin}/login` },
  });
  check(error);
}

// Senhas desativadas por enquanto: nenhuma tela em uso chama as funções abaixo.

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  check(error);
}

/** Devolve `false` quando ainda falta confirmar o e-mail. */
export async function signUp(email: string, password: string): Promise<boolean> {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${window.location.origin}/login` },
  });
  check(error);
  return data.session !== null;
}

export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/redefinir-senha`,
  });
  check(error);
}

export async function updatePassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password });
  check(error);
}
