
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;

const key =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const edition = 2026;

export const supabase =
  url && key
    ? createClient(url, key, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      })
    : null;

// TIPOS

export type Member = {
  id: number;
  nombre: string;
  foto_url: string | null;
  audio_url: string | null;
};

export type Question = {
  id: number;
  orden: number;
  texto: string;
  categoria: string;
  permite_autovoto: boolean;
  candidatos_permitidos: number[] | null;
  cantidad_selecciones: number;
};

export type Answers = Record<number, number[]>;

export type Draft = {
  success: boolean;
  respuestas: Answers;
  ultima_pregunta: number;
  updated_at: string;
};

function client() {
  if (!supabase) {
    throw new Error(
      'Configura las variables de Supabase en .env.local'
    );
  }

  return supabase;
}

// CARGAR INTEGRANTES Y PREGUNTAS

export async function loadCatalog() {
  const s = client();

  const [m, q] = await Promise.all([
    s
      .from('integrantes')
      .select('id,nombre,foto_url,audio_url')
      .eq('activo', true)
      .order('id'),

    s
      .from('preguntas')
      .select(
        'id,orden,texto,categoria,permite_autovoto,candidatos_permitidos,cantidad_selecciones'
      )
      .eq('edicion', edition)
      .eq('activa', true)
      .order('orden'),
  ]);

  if (m.error) throw m.error;
  if (q.error) throw q.error;

  return {
    members: m.data as Member[],
    questions: q.data as Question[],
  };
}

// INICIAR O RECUPERAR VOTACIÓN

export async function startBallot(
  memberId: number,
  email: string
): Promise<Draft> {
  const { data, error } = await client().rpc(
    'iniciar_votacion',
    {
      p_integrante_id: memberId,
      p_email: email.trim().toLowerCase(),
      p_edicion: edition,
    }
  );

  if (error) throw error;

  if (!data?.success) {
    throw new Error('No se pudo recuperar la votación');
  }

  return data as Draft;
}

// GUARDAR O ACTUALIZAR UNA RESPUESTA

export async function saveAnswer(
  memberId: number,
  email: string,
  questionId: number,
  candidateIds: number[]
): Promise<Draft> {
  const { data, error } = await client().rpc(
    'guardar_respuesta',
    {
      p_integrante_id: memberId,
      p_email: email.trim().toLowerCase(),
      p_edicion: edition,
      p_pregunta_id: questionId,
      p_candidatos: candidateIds,
    }
  );

  if (error) throw error;

  if (!data?.success) {
    throw new Error('No se pudo guardar la respuesta');
  }

  return data as Draft;
}

// FINALIZAR VOTACIÓN DEFINITIVAMENTE

export async function finalizeBallot(
  memberId: number,
  email: string
) {
  const { data, error } = await client().rpc(
    'finalizar_votacion',
    {
      p_integrante_id: memberId,
      p_email: email.trim().toLowerCase(),
      p_edicion: edition,
    }
  );

  if (error) throw error;

  if (!data?.success) {
    throw new Error('No se pudo finalizar la votación');
  }

  return data;
}
