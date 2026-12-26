/*
 * Configuración del modo ONLINE (Supabase Realtime).
 * Este archivo es opcional: index.html ya incluye las credenciales públicas
 * del proyecto, así que también funciona al descargar solo index.html o al
 * publicarlo en GitHub Pages.
 *
 * Si cambias de proyecto Supabase:
 *   Supabase -> Project Settings -> API -> Project URL y clave anon / publishable.
 * La URL debe ser la base del proyecto: https://tuproyecto.supabase.co
 * (si pegas .../rest/v1/ también se corrige automáticamente).
 * La clave "anon" es pública por diseño; NO uses aquí la clave service_role.
 * El modo de RED LOCAL (incluido server.mjs) NO necesita esto.
 */
window.APP_CONFIG = {
  SUPABASE_URL: 'https://jlkjrjnpyjwluafyyurx.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Impsa2pyam5weWp3bHVhZnl5dXJ4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgyMjk1OTksImV4cCI6MjExMzgwNTU5OX0.pDkiwcYd3s5WzrGmUn4ZJl73NQas-sdX5zUjBNl9wrA'
};
