
import { createClient } from "@supabase/supabase-js";
import { edition } from "../api";

const url = import.meta.env.VITE_SUPABASE_URL;

const key =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const adminSupabase = createClient(url, key, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storageKey: "pchs-admin-session",
  },
});

// ==========================================
// TIPOS
// ==========================================

export type Participant = {
  id: number;
  nombre: string;
  foto_url: string | null;
  estado: "completada" | "en_progreso" | "sin_iniciar";
  respondidas: number;
  ultima_actividad: string | null;
};

export type CensusSummary = {
  edicion: number;
  total_integrantes: number;
  total_preguntas: number;
  votaciones_completadas: number;
  votaciones_en_progreso: number;
  total_votos: number;
  participantes: Participant[];
};

export type QuestionResult = {
  pregunta_id: number;
  orden: number;
  pregunta: string;
  categoria: string;
  candidato_id: number;
  candidato: string;
  foto_url: string | null;
  votos: number;
  total_votos: number;
  porcentaje: number;
  posicion: number | null;
  ganador: boolean;
};

export type QuestionConfig = {
  id: number;
  cantidad_selecciones: number;
};

// ==========================================
// AUTENTICACIÓN
// ==========================================

export async function checkAdmin(): Promise<boolean> {
  const { data: sessionData, error: sessionError } =
    await adminSupabase.auth.getSession();

  if (sessionError || !sessionData.session) {
    return false;
  }

  const { data, error } =
    await adminSupabase.rpc("es_administrador");

  if (error) throw error;

  return data === true;
}

export async function adminLogin(
  email: string,
  password: string
) {
  const { data, error } =
    await adminSupabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });

  if (error) throw error;

  try {
    const authorized = await checkAdmin();

    if (!authorized) {
      throw new Error(
        "Este usuario no tiene permisos de administrador."
      );
    }

    return data;
  } catch (error) {
    await adminSupabase.auth.signOut({
      scope: "local",
    });

    throw error;
  }
}

export async function adminLogout() {
  const { error } =
    await adminSupabase.auth.signOut({
      scope: "local",
    });

  if (error) throw error;
}

// ==========================================
// CONSULTAS
// ==========================================

export async function getCensusSummary():
  Promise<CensusSummary> {

  const { data, error } =
    await adminSupabase.rpc("admin_resumen_censo", {
      p_edicion: edition,
    });

  if (error) throw error;

  return data as CensusSummary;
}

export async function getQuestionResults():
  Promise<QuestionResult[]> {

  const { data, error } =
    await adminSupabase.rpc("admin_resultados_censo", {
      p_edicion: edition,
    });

  if (error) throw error;

  return (data || []) as QuestionResult[];
}

export async function getQuestionConfig():
  Promise<QuestionConfig[]> {

  const { data, error } = await adminSupabase
    .from("preguntas")
    .select("id,cantidad_selecciones")
    .eq("edicion", edition)
    .eq("activa", true);

  if (error) throw error;

  return (data || []) as QuestionConfig[];
}

export async function loadAdminDashboard() {
  const [summary, results, questionConfig] = await Promise.all([
    getCensusSummary(),
    getQuestionResults(),
    getQuestionConfig(),
  ]);

  return {
    summary,
    results,
    questionConfig,
    updatedAt: new Date().toISOString(),
  };
}
