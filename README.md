# PCHS conectado
Usa el SQL de las tres tablas y enviar_votacion de la conversación. Ejecuta además supabase/identity.sql. No uses el schema antiguo.
Copia tu .env a la raíz (VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY o VITE_SUPABASE_PUBLISHABLE_KEY; VITE_CENSO_EDICION opcional, 2024 por defecto). Nunca uses service_role.
En Authentication > Users crea o invita cada usuario. Vincula su UUID a integrantes.auth_user_id. Configura Authentication > URL Configuration con localhost:5173 y tu dominio de producción. El correo usa magic link, sin registro público.
Ejecuta npm install y npm run dev. npm run build para producción.
No se ha probado contra tu instancia. Las respuestas no se almacenan localmente y se pierden al recargar antes del envío.
