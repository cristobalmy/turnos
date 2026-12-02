-- Deshace la migración 022: devuelve las funciones internas a «public» con su contenido de antes,
-- quita el correo de reserva y vuelve a dejar los permisos como estaban. No toca anotaciones ni personas.
begin;

alter function privado.mi_empleado_id()               set schema public;
alter function privado.soy_admin()                    set schema public;
alter function privado.soy_responsable()              set schema public;
alter function privado.mi_distrito_id()               set schema public;
alter function privado.mando_en(integer)              set schema public;
alter function privado.veo_empleado(integer)          set schema public;
alter function privado.codigo_solo_responsables(text) set schema public;
alter function privado.empleados_que_veo()            set schema public;

create or replace function public.mi_empleado_id() returns integer language sql stable security definer set search_path to 'public' as $$
  select id from public.empleados where activo and lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')) limit 1
$$;
create or replace function public.soy_admin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.empleados where activo and admin and lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')))
$$;
create or replace function public.soy_responsable() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.empleados where activo and rol = 'responsable' and lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')))
$$;
create or replace function public.mi_distrito_id() returns integer language sql stable security definer set search_path to 'public' as $$
  select distrito_id from public.empleados where id = public.mi_empleado_id()
$$;
create or replace function public.mando_en(eid integer) returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.soy_admin() or (public.soy_responsable() and exists (select 1 from public.empleados where id = eid and distrito_id = public.mi_distrito_id()))
$$;
create or replace function public.veo_empleado(eid integer) returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.mi_empleado_id() is not null and (public.soy_admin() or exists (select 1 from public.empleados where id = eid and distrito_id = public.mi_distrito_id()))
$$;
create or replace function public.empleados_que_veo() returns setof integer language sql stable security definer set search_path to 'public' as $$
  select id from public.empleados where public.mi_empleado_id() is not null and (public.soy_admin() or distrito_id = public.mi_distrito_id())
$$;

create or replace function public.asignaciones_antes() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.codigo = 'PICO' and exists (select 1 from public.empleados where id = new.empleado_id and not hace_pico) then
    raise exception 'Esta persona no hace PICO';
  end if;
  new.actualizado_por := public.mi_empleado_id();
  new.actualizado_en  := now();
  return new;
end $$;
create or replace function public.asignaciones_despues() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare quien integer := public.mi_empleado_id();
begin
  if quien is null then return null; end if;
  if tg_op = 'INSERT' then
    insert into public.cambios(empleado_id, fecha, codigo_antes, codigo_despues, hecho_por) values (new.empleado_id, new.fecha, null, new.codigo, quien);
  elsif tg_op = 'UPDATE' then
    if old.codigo is distinct from new.codigo then
      insert into public.cambios(empleado_id, fecha, codigo_antes, codigo_despues, hecho_por) values (new.empleado_id, new.fecha, old.codigo, new.codigo, quien);
    end if;
  else
    insert into public.cambios(empleado_id, fecha, codigo_antes, codigo_despues, hecho_por) values (old.empleado_id, old.fecha, old.codigo, null, quien);
  end if;
  return null;
end $$;
create or replace function public.asignaciones_no_pasado() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  if public.mi_empleado_id() is null or public.soy_admin() then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_op in ('UPDATE','DELETE') and old.fecha < hoy then raise exception 'No se pueden modificar días pasados. Contacta con el administrador.'; end if;
  if tg_op in ('INSERT','UPDATE') and new.fecha < hoy then raise exception 'No se pueden modificar días pasados. Contacta con el administrador.'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create or replace function public.empleados_guarda_admin() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if public.mi_empleado_id() is null or public.soy_admin() then return new; end if;
  if tg_op = 'INSERT' and new.admin then raise exception 'Solo el administrador puede nombrar administradores'; end if;
  if tg_op = 'UPDATE' and new.admin is distinct from old.admin then raise exception 'Solo el administrador puede cambiar quién es administrador'; end if;
  return new;
end $$;
create or replace function public.marcar_clave_cambiada() returns void language sql security definer set search_path to 'public' as $$
  update public.empleados set clave_cambiada = true where id = public.mi_empleado_id();
$$;

grant execute on function public.mi_empleado_id(), public.soy_admin(), public.soy_responsable(), public.codigo_solo_responsables(text),
  public.asignaciones_antes(), public.asignaciones_despues(), public.asignaciones_no_pasado(), public.avisar_cambio(), public.empleados_guarda_admin()
  to public, anon, authenticated;
grant execute on function public.mi_distrito_id(), public.mando_en(integer), public.veo_empleado(integer), public.empleados_que_veo(), public.marcar_clave_cambiada()
  to authenticated;

drop schema if exists privado;
alter table public.empleados drop column if exists email_reserva;

commit;
