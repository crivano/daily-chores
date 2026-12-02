/** Helpers de ambiente — sempre lidos em runtime (nunca inlinados no build). */

/**
 * Lê uma env var aparando espaços: valores colados no console do Cloud Run já
 * chegaram como " https://…" — URL inválida para o Cloud Tasks e audience OIDC
 * que nunca bate, o que silenciava todos os alarmes.
 */
function env(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v ? v : undefined;
}

export function appUrl(): string {
  const url = env("NEXT_PUBLIC_APP_URL") ?? env("AUTH_URL") ?? "http://localhost:3000";
  return url.replace(/\/+$/, "");
}

/** Audience OIDC dos tasks (mesmo valor ao emitir e ao verificar). */
export function tasksAudience(): string {
  return env("CLOUD_TASKS_AUDIENCE")?.replace(/\/+$/, "") ?? appUrl();
}

/** E-mail da SA que assina os tokens OIDC dos tasks (alarm-runner). */
export function alarmSaEmail(): string | undefined {
  return env("ALARM_SA_EMAIL");
}

/** Cloud Tasks configurado (produção). Sem isso usamos a fila local de dev. */
export function cloudTasksConfigured(): boolean {
  return Boolean(env("GCP_PROJECT_ID") && env("GCP_LOCATION"));
}
