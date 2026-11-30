/* ------------------------------------------------------------------ */
/* Obtiene la conexión de correo configurada para un cliente          */
/* ------------------------------------------------------------------ */

export async function getClientMailConnection(clientId: string) {
  const supabase = await import('@/lib/supabase/admin').then(mod => mod.getSupabaseAdmin());
  const { data: connection, error } = await supabase
    .from('mail_connections')
    .select('*')
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
    .limit(1)
    .single();

  if (error || !connection) return null;

  const config = JSON.parse(connection.config);
  // Retornar con tipos explícitos para evitar errores de narrowing
  return { connection, config } as { connection: any; config: any };
}

/* ------------------------------------------------------------------ */
/* Determina el proveedor de envío a usar para un cliente dado        */
/* ------------------------------------------------------------------ */

export async function getMailProviderForClient(clientId: string) {
  const result = await getClientMailConnection(clientId);

  // Si no hay conexión configurada, retornar http (fallback)
  if (!result) {
    return {
      provider: 'http',
      config: {},
      reason: 'No hay conexion de correo configurada para este cliente'
    };
  }

  const { connection, config } = result;
  const provider = connection.proveedor;

  // 1. Amazon SES (tiene prioridad por cuota y tracking)
  if (provider === 'ses') {
    if (config.aws_access_key_id && config.aws_secret_access_key) {
      return {
        provider: 'ses',
        config,
        reason: 'Usando Amazon SES configurado para este cliente'
      };
    }
  }

  // 2. Brevo
  if (provider === 'brevo') {
    if (config.api_key) {
      return {
        provider: 'brevo',
        config,
        reason: 'Usando Brevo configurado para este cliente'
      };
    }
  }

  // 3. Otros proveedores API (SendGrid, Mailgun, etc.)
  if (config.api_key && connection.proveedor !== 'http') {
    return {
      provider: connection.proveedor,
      config,
      reason: `Usando ${connection.proveedor} configurado para este cliente`
    };
  }

  // 4. SMTP (muchos proveedores caen a SMTP si tienen host/user/pass)
  if (config.smtp_host && config.smtp_user && config.smtp_pass) {
    return {
      provider: 'smtp',
      config,
      reason: 'Usando SMTP configurado para este cliente'
    };
  }

  // 5. Fallback a HTTP genérico
  return {
    provider: 'http',
    config: {},
    reason: 'No hay proveedor de correo configurado; se usara envio genérico'
  };
}