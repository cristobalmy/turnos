-- =====================================================================
-- Migración 023 · Nuevo código de vacaciones «V» (desde el 1/1/2027; decisión del 06/12/2026).
-- Solo añade el código: no toca ninguna anotación. Las V1, V2 y V3 ya puestas se quedan como están.
-- La app solo ofrece V para días de 2027 en adelante, y V1/V2/V3 para días hasta el 31/12/2026.
-- Se puede ejecutar dos veces sin problema.
-- Para volver atrás (solo si nadie ha puesto aún ninguna V): delete from public.codigos where codigo = 'V';
-- =====================================================================
insert into public.codigos (codigo, descripcion, tipo, cuenta_como_trabajo, solo_responsables, orden, oculto)
values ('V', 'Vacaciones', 'Ausencia Justificada', false, false, 0, false)
on conflict (codigo) do nothing;
