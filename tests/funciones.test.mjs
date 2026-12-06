// Prueba la lógica pura de las Edge Functions (tercio y calendario). Uso: node tests/funciones.test.mjs
import { readFileSync } from "node:fs";
const trozo = (ruta, ini, fin) => readFileSync(new URL(ruta, import.meta.url), "utf8").split(ini)[1].split(fin)[0];
const av = trozo("../supabase/functions/avisar/index.ts", "// ===== INICIO LÓGICA TERCIO (se prueba por separado) =====", "// ===== FIN LÓGICA TERCIO =====");
const { tercioDelDia, lineaTercio, recomendarQuitar, turnoCiclo, diasCiclo, bloqueDe } = new Function('function fechaCorta(f){const p=f.split("-");return Number(p[2])+"/"+Number(p[1]);}' + av + "; return { tercioDelDia, lineaTercio, recomendarQuitar, turnoCiclo, diasCiclo, bloqueDe };")();
const ics = trozo("../supabase/functions/calendario/index.ts", "// ===== INICIO LÓGICA ICS (se prueba por separado) =====", "// ===== FIN LÓGICA ICS =====");
const { construirIcs } = new Function(ics + "; return { construirIcs };")();
let fallos = 0;
const eq = (a, b, t) => { if (JSON.stringify(a) === JSON.stringify(b)) console.log("OK   " + t); else { fallos++; console.log("FALLO " + t + "\n  esperado: " + JSON.stringify(b) + "\n  obtenido: " + JSON.stringify(a)); } };

const nombres = ["Cristobal", "Cristina", "Nacho", "Gustavo", "Alfonso", "Ruben"];
const emps = nombres.map((n, i) => ({ id: i + 1, nombre: n, orden: i + 1 }));
const cods = { V1: { tipo: "Ausencia Justificada" }, V2: { tipo: "Ausencia Justificada" }, AP: { tipo: "Ausencia Justificada" }, CJ: { tipo: "Ausencia Justificada" }, PICO: { tipo: "Tipo trabajo" } };
const dias = {}; for (let d = 14; d <= 24; d++) dias["2026-10-" + d] = d <= 21 ? "MMTTNN"[(d - 14) % 6] : "S";
// 5 ausentes el 20/10: 1 AP (1 día), 2 V1 (14..21 seguidos), 3 CJ (20 y 21), 4 AP (20), 5 V2 (20)
const asig = { "1|2026-10-20": "AP", "2|2026-10-20": "V1", "3|2026-10-20": "CJ", "3|2026-10-21": "CJ", "4|2026-10-20": "AP", "5|2026-10-20": "V2", "6|2026-10-20": "PICO" };
for (let d = 16; d <= 21; d++) asig["2|2026-10-" + d] = "V1";
const totales = { 1: { p: 3, v: 0 }, 4: { p: 0, v: 20 } };
const r = recomendarQuitar(emps, cods, asig, dias, totales, "2026-10-20");
eq(r.map(x => x.e.nombre), ["Cristobal", "Nacho", "Gustavo", "Alfonso", "Cristina"], "orden: permisos (por días de permisos; las vacaciones de Gustavo no cuentan), después V2 y por último V1");
const codsV = { ...cods, V3: { tipo: "Ausencia Justificada" }, CH: { tipo: "Ausencia Justificada" }, JS: { tipo: "Ausencia Justificada" } };
const asigV = { "1|2026-10-20": "V1", "2|2026-10-20": "V3", "3|2026-10-20": "V2", "4|2026-10-20": "V2", "5|2026-10-20": "V1" };
eq(recomendarQuitar(emps, codsV, asigV, dias, { 4: { p: 0, v: 12 }, 3: { p: 30, v: 2 }, 5: { p: 0, v: 6 } }, "2026-10-20").map(x => x.e.nombre + " " + x.c),
  ["Cristina V3", "Gustavo V2", "Nacho V2", "Alfonso V1", "Cristobal V1"], "vacaciones: V3, luego V2 y luego V1; dentro de cada una, quien más días de vacaciones (los permisos no cuentan)");
const asigP = { "1|2026-10-20": "AP", "2|2026-10-20": "CH", "3|2026-10-20": "CJ" };
eq(recomendarQuitar(emps, codsV, asigP, dias, { 1: { p: 2, v: 40 }, 2: { p: 1, v: 0 }, 3: { p: 5, v: 0 } }, "2026-10-20").map(x => x.e.nombre),
  ["Nacho", "Cristobal", "Cristina"], "AP, CJ y CH: se quita antes quien más días de AP + CJ + CH + JS lleva; las vacaciones no suman");
const asigJ = { "1|2026-10-20": "JS", "2|2026-10-20": "AP", "3|2026-10-20": "CH" };
eq(recomendarQuitar(emps, codsV, asigJ, dias, { 1: { p: 31 }, 2: { p: 4 }, 3: { p: 21 } }, "2026-10-20").map(x => x.e.nombre + " " + x.c),
  ["Cristobal JS", "Nacho CH", "Cristina AP"], "el JS cuenta como uno más: solo manda quién tiene más días de AP+CJ+CH+JS (caso Sobrino 31, Rafa 21, Cristina 4)");
eq(r.find(x => x.e.nombre === "Nacho").racha, 2, "racha del permiso de 2 días");
eq(lineaTercio(emps, cods, asig, dias, totales, "2026-10-20", 4, false), "⚠️ Tercio superado el 20/10: 5 de 4", "aviso al equipo: día y cuántos");
eq(lineaTercio(emps, cods, asig, dias, totales, "2026-10-20", 4, true), "⚠️ Tercio superado el 20/10: 5 de 4. Debe quitarse: Cristobal (AP)", "aviso a responsables: además quién debe quitarse");
eq(lineaTercio(emps, cods, asig, dias, totales, "2026-10-20", 3, true), "⚠️ Tercio superado el 20/10: 5 de 3. Deben quitarse 2: 1º Cristobal (AP), 2º Nacho (CJ)", "si sobran 2, nombra a 2");
eq(lineaTercio(emps, cods, asig, dias, totales, "2026-10-20", 5, true), null, "con tercio 5 y 5 personas no se supera");
eq(lineaTercio(emps, cods, asig, dias, totales, "2026-10-21", 4, true), null, "un día con pocas ausencias no avisa");
const codsJS = { ...cods, JS: { tipo: "Ausencia Justificada" } };
// Desde 2027, un solo código V: primero se quitan los permisos; después las V, antes quien más turnos de vacaciones lleva y, con los mismos turnos, quien más días.
const codsN = { V: { tipo: "Ausencia Justificada" }, AP: { tipo: "Ausencia Justificada" } };
const asigN = { "1|2027-03-10": "V", "2|2027-03-10": "V", "3|2027-03-10": "V", "4|2027-03-10": "V", "5|2027-03-10": "AP" };
const totN = { 1: { v: 9, t: 2 }, 2: { v: 12, t: 2 }, 3: { v: 3, t: 3 }, 4: { v: 6, t: 1 }, 5: { p: 1 } };
eq(recomendarQuitar(emps, codsN, asigN, {}, totN, "2027-03-10").map(x => x.e.nombre), ["Alfonso", "Nacho", "Cristina", "Cristobal", "Gustavo"],
  "V (2027): primero el permiso; después quien más turnos de V (3), con 2 turnos quien más días (12 antes que 9) y por último 1 turno");
eq([bloqueDe("2026-12-28", "D") === bloqueDe("2027-01-01", "D"), bloqueDe("2027-01-01", "D") === bloqueDe("2027-01-08", "D")], [true, false],
  "turno de vacaciones: los días del mismo turno de trabajo del ciclo cuentan como 1 turno; el siguiente turno es otro");
const asigJS = { "1|2026-10-20": "JS", "2|2026-10-20": "V1", "3|2026-10-20": "CJ", "4|2026-10-20": "AP" };
eq(recomendarQuitar(emps, codsJS, asigJS, dias, {}, "2026-10-20").map(x => x.c), ["JS", "CJ", "AP", "V1"], "JS: va con AP/CJ/CH (a igualdad de días, orden de la lista) y antes que las vacaciones");
// rachas que saltan los días libres del ciclo: S/L no cortan
const dias2 = { "2026-10-19": "N", "2026-10-20": "S", "2026-10-21": "L", "2026-10-22": "M" };
const asig2 = { "1|2026-10-19": "V1", "1|2026-10-22": "V1" };
const rr = recomendarQuitar([emps[0]], cods, { ...asig2, "1|2026-10-22": "V1" }, dias2, {}, "2026-10-22");
eq(rr[0].racha, 2, "los días libres del ciclo no cortan la racha");

const calendario = construirIcs("Gustavo", [{ fecha: "2026-10-20", turno: "M" }, { fecha: "2026-10-21", turno: "S" }, { fecha: "2026-10-22", turno: "T" }, { fecha: "2026-10-23", turno: "N" }, { fecha: "2026-10-26", turno: "L" }],
  { "2026-10-22": "V1", "2026-10-23": "PICO", "2026-10-26": "AP" },
  { V1: { descripcion: "Vacaciones 1", cuenta_como_trabajo: false }, PICO: { descripcion: "PICO", cuenta_como_trabajo: true }, AP: { descripcion: "Asuntos particulares", cuenta_como_trabajo: false } }, new Date("2026-10-10T12:00:00Z"));
eq(calendario.match(/SUMMARY:.*/g), ["SUMMARY:Mañana", "SUMMARY:V1 · Vacaciones 1", "SUMMARY:Noche · PICO", "SUMMARY:AP · Asuntos particulares"], "títulos de los eventos (un día libre sin nada no genera evento)");
eq(calendario.includes("DTSTART;VALUE=DATE:20261020\r\nDTEND;VALUE=DATE:20261021"), true, "evento de día completo");
eq(calendario.startsWith("BEGIN:VCALENDAR\r\n") && calendario.endsWith("END:VCALENDAR\r\n"), true, "estructura del calendario");
eq(new Set(calendario.match(/UID:.*/g)).size, 4, "cada evento tiene un identificador distinto");
eq(["C", "D", "E"].map(l => turnoCiclo("2026-10-18", l)), ["N", "T", "M"], "ciclo: cuando D hace tarde, C hace noche y E mañana");
eq(["E", "F"].map(l => turnoCiclo("2026-10-20", l)), ["T", "M"], "ciclo: cuando E hace tarde, F hace mañana");
eq(["F", "A"].map(l => turnoCiclo("2026-10-22", l)), ["T", "M"], "ciclo: cuando F hace tarde, A hace mañana");
eq(Object.values(diasCiclo("2026-01-01", "2026-01-12", "D")).join(""), "MMTTNNLLLLLL", "ciclo D desde el 1/1/2026 con 6 libres");
const ics2 = trozo("../supabase/functions/calendario/index.ts", "// ===== INICIO LÓGICA ICS (se prueba por separado) =====", "// ===== FIN LÓGICA ICS =====");
const cal2 = new Function(ics2 + "; return { diasCiclo };")();
eq(cal2.diasCiclo("2026-10-18", "2026-10-19", "E"), [{ fecha: "2026-10-18", turno: "M" }, { fecha: "2026-10-19", turno: "M" }], "el calendario del móvil sigue el turno del distrito");
const al = trozo("../supabase/functions/alta/index.ts", "// ===== INICIO LÓGICA ALTA (se prueba por separado) =====", "// ===== FIN LÓGICA ALTA =====");
const { validarAlta } = new Function(al + "; return { validarAlta };")();
eq(validarAlta({ nombre: " Laura ", email: " Laura@Gmail.com ", clave: "abcdefgh", distrito_id: 2 }).datos,
  { nombre: "Laura", email: "laura@gmail.com", clave: "abcdefgh", rol: "agente", distrito_id: 2, hace_pico: true }, "alta: limpia nombre y correo; agente y con PICO por defecto");
eq(validarAlta({ nombre: "Laura", email: "laura@gmail.com", clave: "corta", distrito_id: 2 }).error, "La contraseña provisional debe tener al menos 8 caracteres.", "alta: contraseña demasiado corta");
eq(validarAlta({ nombre: "Laura", email: "lauragmail.com", clave: "abcdefgh", distrito_id: 2 }).error, "El correo no es válido.", "alta: correo mal escrito");
eq(validarAlta({ nombre: "", email: "l@g.es", clave: "abcdefgh", distrito_id: 2 }).error, "Escribe el nombre (máximo 40 letras).", "alta: sin nombre");
eq(validarAlta({ nombre: "L", email: "l@g.es", clave: "abcdefgh" }).error, "Falta el distrito.", "alta: sin distrito");
eq(validarAlta({ nombre: "L", email: "l@g.es", clave: "abcdefgh", distrito_id: 1, rol: "admin" }).datos.rol, "agente", "alta: nadie puede colarse como administrador");
const pc = trozo("../supabase/functions/pico/index.ts", "// ===== INICIO LÓGICA PICO (se prueba por separado) =====", "// ===== FIN LÓGICA PICO =====");
const { avisoPico } = new Function(pc + "; return { avisoPico };")();
const dD = { nombre: "Usera-Villaverde", letra: "D", turno: "D2" };
const cP = { V1: { cuenta_como_trabajo: false }, AP: { cuenta_como_trabajo: false }, PICO: { cuenta_como_trabajo: true }, DESP: { cuenta_como_trabajo: true } };
const ep = [1, 2, 3, 4, 5, 6, 7].map(i => ({ id: i, nombre: "P" + i, orden: i, hace_pico: i !== 1, pareja_id: i % 2 ? i + 1 : i - 1 }));
ep[6].pareja_id = null;
// 20/10/2026: D hace noche. 7 personas trabajan → impar
eq(avisoPico(dD, "2026-10-20", ep, {}, cP, {}), { title: "PICO mañana · Usera-Villaverde D2", body: "Mañana martes 20/10 (noche) trabajan 7: hace falta PICO. Recomendado: P7" }, "pico: quien no tiene binomio es candidato siempre que esté libre");
const ep2 = ep.map(e => ({ ...e })); ep2[6].hace_pico = false;   // P7 sin binomio pero no hace PICO
eq(avisoPico(dD, "2026-10-20", ep2, {}, cP, {}), { title: "PICO mañana · Usera-Villaverde D2", body: "Mañana martes 20/10 (noche) trabajan 7: hace falta PICO. No hay ningún candidato libre con su binomio ausente." }, "pico: impar sin candidatos lo dice");
eq(avisoPico(dD, "2026-10-20", ep2.filter(e => e.id !== 5), { 1: "V1" }, cP, { 2: "2026-10-01" }).body.endsWith("Recomendado: P6 (luego P2)"), true, "pico: si su binomio está de baja (P5), es candidato");
eq(avisoPico(dD, "2026-10-20", ep2, { 2: "V1" }, cP, {}), null, "pico: con número par no avisa");
eq(avisoPico(dD, "2026-10-20", ep2, { 3: "V1", 5: "AP" }, cP, { 4: "2026-09-01", 6: "2025-12-20" }).body, "Mañana martes 20/10 (noche) trabajan 5: hace falta PICO. Recomendado: P6 (luego P4)", "pico: recomienda a quien lleva más tiempo sin PICO, aunque fuera el año anterior");
eq(avisoPico(dD, "2026-10-20", ep2, { 3: "V1", 5: "AP" }, cP, { 6: "2026-09-01" }).body.endsWith("Recomendado: P4 (luego P6)"), true, "pico: quien nunca lo ha hecho va primero");
eq(avisoPico(dD, "2026-10-20", ep2, { 3: "V1", 5: "AP", 2: "V1", 4: "PICO" }, cP, {}), null, "pico: si ya está puesto no avisa");
eq(avisoPico(dD, "2026-10-20", ep2, { 2: "V1", 3: "V1", 7: "DESP" }, cP, {}).body.endsWith("trabajan 5: hace falta PICO. Recomendado: P4"), true, "pico: DESP cuenta como que trabaja, no como PICO; y quien no hace PICO no sale");
eq(avisoPico(dD, "2026-10-22", ep2, {}, cP, {}), null, "pico: día libre del ciclo no avisa");
const codsS = { ...codsV, SS: { tipo: "Ausencia Justificada" }, NAV: { tipo: "Ausencia Justificada" } };
const asigS = { "1|2026-10-20": "SS", "2|2026-10-20": "NAV", "3|2026-10-20": "V1", "4|2026-10-20": "AP" };
eq(recomendarQuitar(emps, codsS, asigS, dias, {}, "2026-10-20").map(x => x.e.nombre + " " + x.c), ["Gustavo AP", "Nacho V1"], "SS y NAV nunca salen para quitarse");
eq(lineaTercio(emps, codsS, asigS, dias, {}, "2026-10-20", 2, true), "⚠️ Tercio superado el 20/10: 4 de 2. Deben quitarse 2: 1º Gustavo (AP), 2º Nacho (V1)", "SS y NAV sí cuentan en el tercio (4 de 2), pero no se recomienda quitarlos");

// Tercio del día (02/12/2026): un tercio de los disponibles; quien tiene un código de «Otros» (Especial) no cuenta
const once = Array.from({ length: 11 }, (_, i) => ({ id: i + 1, nombre: "P" + (i + 1), orden: i + 1 }));
const codsE = { ...codsV, B: { tipo: "Especial" }, PUE: { tipo: "Especial" }, JUICIO: { tipo: "Tipo trabajo" } };
eq(tercioDelDia(once, codsE, {}, "2026-12-03"), 3, "11 personas sin «Otros» → máximo 3");
const asigE = { "2|2026-12-03": "PUE", "4|2026-12-03": "B", "6|2026-12-03": "PUE", "8|2026-12-03": "V2", "11|2026-12-03": "V2", "3|2026-12-03": "JUICIO" };
eq(tercioDelDia(once, codsE, asigE, "2026-12-03"), 2, "11 personas con 3 de «Otros» (B, PUE) → 8 disponibles → máximo 2 (vacaciones y JUICIO sí cuentan como disponibles)");

process.exit(fallos ? 1 : 0);
