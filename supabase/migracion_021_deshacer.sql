-- Deshace la migración 021: vuelve a las reglas de lectura de antes (iguales en permisos, más lentas).
drop policy if exists leer_asignaciones on public.asignaciones;
create policy leer_asignaciones on public.asignaciones for select to authenticated using (public.veo_empleado(empleado_id));
drop policy if exists leer_cambios on public.cambios;
create policy leer_cambios on public.cambios for select to authenticated using (public.veo_empleado(empleado_id));
drop policy if exists formaciones_ver on public.formaciones;
create policy formaciones_ver on public.formaciones for select to authenticated using (public.veo_empleado(empleado_id));
drop function if exists public.empleados_que_veo();
