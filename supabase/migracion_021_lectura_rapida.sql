-- =====================================================================
-- Migración 021 · Lectura más rápida (mismos permisos que antes).
-- Antes, para cada fila de asignaciones, cambios y formaciones la base de datos volvía a comprobar
-- quién eres y de qué distrito (unas 4 consultas por fila): con un año entero (~1000 filas) tardaba ~0,5 s
-- por consulta. Ahora calcula una sola vez la lista de personas que puedes ver y la usa para todas las filas.
-- Quién ve qué NO cambia: el administrador, todo; los demás, solo las personas de su distrito.
-- No toca datos. Se puede ejecutar dos veces sin problema.
-- Para volver atrás: migracion_021_deshacer.sql
-- =====================================================================
create or replace function public.empleados_que_veo() returns setof integer
language sql stable security definer set search_path to 'public' as $$
  select id from public.empleados
  where public.mi_empleado_id() is not null
    and (public.soy_admin() or distrito_id = public.mi_distrito_id())
$$;
revoke execute on function public.empleados_que_veo() from public, anon;
grant execute on function public.empleados_que_veo() to authenticated;

drop policy if exists leer_asignaciones on public.asignaciones;
create policy leer_asignaciones on public.asignaciones for select to authenticated
  using (empleado_id in (select public.empleados_que_veo()));

drop policy if exists leer_cambios on public.cambios;
create policy leer_cambios on public.cambios for select to authenticated
  using (empleado_id in (select public.empleados_que_veo()));

drop policy if exists formaciones_ver on public.formaciones;
create policy formaciones_ver on public.formaciones for select to authenticated
  using (empleado_id in (select public.empleados_que_veo()));
