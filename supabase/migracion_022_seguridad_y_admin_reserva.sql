-- Migración 022 (02/12/2026): cierra los avisos de seguridad de Supabase y añade el correo de reserva del administrador.
--
-- Qué hace:
--  1) Correo de reserva: nueva columna empleados.email_reserva. Quien entra con ese correo es la misma persona
--     (Cristóbal, administrador), con sus mismos datos. Se apunta cristobal.fh@outlook.com.
--  2) Las funciones internas que usan las reglas de «quién ve qué» (mi_empleado_id, soy_admin…) pasan a un
--     apartado privado («privado») que la API no publica: ya no se pueden llamar desde fuera. Las reglas siguen
--     funcionando igual (apuntan a la misma función, no a su nombre).
--  3) Las funciones que solo usan los disparadores (triggers) dejan de poder llamarse desde fuera.
--  4) marcar_clave_cambiada (la usa la app al cambiar la contraseña) solo la pueden llamar usuarios con sesión.
-- No borra ni cambia ningún dato salvo apuntar el correo de reserva.
-- Para deshacerla: supabase/migracion_022_deshacer.sql

begin;

-- 1) Correo de reserva
alter table public.empleados add column if not exists email_reserva text;
update public.empleados set email_reserva = 'cristobal.fh@outlook.com' where id = 1 and admin;

-- 2) Apartado privado para las funciones internas
create schema if not exists privado;
grant usage on schema privado to authenticated;

alter function public.mi_empleado_id()               set schema privado;
alter function public.soy_admin()                    set schema privado;
alter function public.soy_responsable()              set schema privado;
alter function public.mi_distrito_id()               set schema privado;
alter function public.mando_en(integer)              set schema privado;
alter function public.veo_empleado(integer)          set schema privado;
alter function public.codigo_solo_responsables(text) set schema privado;
alter function public.empleados_que_veo()            set schema privado;

-- Mismas funciones, ahora llamándose entre ellas en «privado» y aceptando también el correo de reserva
create or replace function privado.mi_empleado_id() returns integer language sql stable security definer set search_path to 'public' as $$
  select id from public.empleados
  where activo and lower(coalesce(auth.jwt() ->> 'email', '')) in (lower(email), lower(coalesce(email_reserva, '')))
    and coalesce(auth.jwt() ->> 'email', '') <> ''
  limit 1
$$;
create or replace function privado.soy_admin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.empleados where id = privado.mi_empleado_id() and activo and admin)
$$;
create or replace function privado.soy_responsable() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.empleados where id = privado.mi_empleado_id() and activo and rol = 'responsable')
$$;
create or replace function privado.mi_distrito_id() returns integer language sql stable security definer set search_path to 'public' as $$
  select distrito_id from public.empleados where id = privado.mi_empleado_id()
$$;
create or replace function privado.mando_en(eid integer) returns boolean language sql stable security definer set search_path to 'public' as $$
  select privado.soy_admin() or (privado.soy_responsable() and exists (select 1 from public.empleados where id = eid and distrito_id = privado.mi_distrito_id()))
$$;
create or replace function privado.veo_empleado(eid integer) returns boolean language sql stable security definer set search_path to 'public' as $$
  select privado.mi_empleado_id() is not null and (privado.soy_admin() or exists (select 1 from public.empleados where id = eid and distrito_id = privado.mi_distrito_id()))
$$;
create or replace function privado.codigo_solo_responsables(c text) returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce((select solo_responsables from public.codigos where codigo = c), false)
$$;
create or replace function privado.empleados_que_veo() returns setof integer language sql stable security definer set search_path to 'public' as $$
  select id from public.empleados where privado.mi_empleado_id() is not null and (privado.soy_admin() or distrito_id = privado.mi_distrito_id())
$$;

revoke all on all functions in schema privado from public, anon;
grant execute on all functions in schema privado to authenticated;

-- Funciones de los disparadores: mismas, pero llamando a «privado»
create or replace function public.asignaciones_antes() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.codigo = 'PICO' and exists (select 1 from public.empleados where id = new.empleado_id and not hace_pico) then
    raise exception 'Esta persona no hace PICO';
  end if;
  new.actualizado_por := privado.mi_empleado_id();
  new.actualizado_en  := now();
  return new;
end $$;

create or replace function public.asignaciones_despues() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare quien integer := privado.mi_empleado_id();
begin
  if quien is null then return null; end if;        -- importaciones y cambios hechos desde el panel no se registran
  if tg_op = 'INSERT' then
    insert into public.cambios(empleado_id, fecha, codigo_antes, codigo_despues, hecho_por)
    values (new.empleado_id, new.fecha, null, new.codigo, quien);
  elsif tg_op = 'UPDATE' then
    if old.codigo is distinct from new.codigo then
      insert into public.cambios(empleado_id, fecha, codigo_antes, codigo_despues, hecho_por)
      values (new.empleado_id, new.fecha, old.codigo, new.codigo, quien);
    end if;
  else
    insert into public.cambios(empleado_id, fecha, codigo_antes, codigo_despues, hecho_por)
    values (old.empleado_id, old.fecha, old.codigo, null, quien);
  end if;
  return null;
end $$;

create or replace function public.asignaciones_no_pasado() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  if privado.mi_empleado_id() is null or privado.soy_admin() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op in ('UPDATE','DELETE') and old.fecha < hoy then
    raise exception 'No se pueden modificar días pasados. Contacta con el administrador.';
  end if;
  if tg_op in ('INSERT','UPDATE') and new.fecha < hoy then
    raise exception 'No se pueden modificar días pasados. Contacta con el administrador.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create or replace function public.empleados_guarda_admin() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if privado.mi_empleado_id() is null or privado.soy_admin() then return new; end if;
  if tg_op = 'INSERT' and new.admin then raise exception 'Solo el administrador puede nombrar administradores'; end if;
  if tg_op = 'UPDATE' and new.admin is distinct from old.admin then raise exception 'Solo el administrador puede cambiar quién es administrador'; end if;
  if tg_op = 'INSERT' and new.email_reserva is not null then raise exception 'Solo el administrador puede poner un correo de reserva'; end if;
  if tg_op = 'UPDATE' and new.email_reserva is distinct from old.email_reserva then raise exception 'Solo el administrador puede cambiar el correo de reserva'; end if;
  return new;
end $$;

create or replace function public.marcar_clave_cambiada() returns void language sql security definer set search_path to 'public' as $$
  update public.empleados set clave_cambiada = true where id = privado.mi_empleado_id();
$$;

-- 3) Las funciones de los disparadores no se llaman nunca desde fuera (los disparadores siguen funcionando igual)
revoke execute on function public.asignaciones_antes()     from public, anon, authenticated;
revoke execute on function public.asignaciones_despues()   from public, anon, authenticated;
revoke execute on function public.asignaciones_no_pasado() from public, anon, authenticated;
revoke execute on function public.avisar_cambio()          from public, anon, authenticated;
revoke execute on function public.empleados_guarda_admin() from public, anon, authenticated;

-- 4) marcar_clave_cambiada: solo con sesión iniciada
revoke execute on function public.marcar_clave_cambiada() from public, anon;
grant  execute on function public.marcar_clave_cambiada() to authenticated;

commit;
