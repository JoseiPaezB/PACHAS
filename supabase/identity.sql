-- Ejecutar después del SQL de las tres tablas y enviar_votacion.
CREATE OR REPLACE FUNCTION public.mi_integrante()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE resultado jsonb;
BEGIN
 SELECT jsonb_build_object('id',id,'nombre',nombre,'foto_url',foto_url)
 INTO resultado FROM public.integrantes WHERE auth_user_id=auth.uid() AND activo;
 IF resultado IS NULL THEN RAISE EXCEPTION 'Integrante no autorizado'; END IF;
 RETURN resultado;
END; $$;
REVOKE ALL ON FUNCTION public.mi_integrante() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mi_integrante() TO authenticated;
