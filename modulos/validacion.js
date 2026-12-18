// modulos/validacion.js - Reglas Poka-Yoke estrictas para Actas de Ingreso y Egreso
import { filtrarEquiposValidos } from './formato.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CEDULA_VE_REGEX = /^[VE]-\d{6,10}$/;
export const MAX_EQUIPOS_POR_ACTA = 15;
export const TIPOS_EQUIPO_SERIALIZABLES = [
    'laptop',
    'desktop',
    'mini pc / nuc',
    'all in one',
    'monitor',
    'ipad / tablet',
    'teléfono corporativo',
    'telefono corporativo'
];

export function esTipoSerializable(tipo = '') {
    return TIPOS_EQUIPO_SERIALIZABLES.includes(String(tipo || '').trim().toLowerCase());
}

export function esCorreoValido(correo = '') {
    const limpio = String(correo || '').trim();
    if (!limpio) return true;
    return EMAIL_REGEX.test(limpio);
}

export function dividirCedulaVE(cedula = '') {
    const limpio = String(cedula || '').trim().toUpperCase();
    const match = limpio.match(/^([VE])[\s-]*(.*)$/);
    if (match) {
        return {
            prefijo: match[1],
            numero: match[2].replace(/\D/g, '').slice(0, 10)
        };
    }
    return {
        prefijo: 'V',
        numero: limpio.replace(/\D/g, '').slice(0, 10)
    };
}

export function combinarCedulaVE(prefijo = 'V', numero = '') {
    const p = prefijo === 'E' ? 'E' : 'V';
    const soloDigitos = String(numero || '').replace(/\D/g, '').slice(0, 10);
    return soloDigitos ? `${p}-${soloDigitos}` : '';
}

export function tieneSeccionesActivas(datos) {
    if (datos.tipoActa === 'cambio') {
        return true;
    }
    if (datos.tipoActa === 'egreso') {
        return Boolean(datos.incluirCuenta || datos.incluirEquipos);
    }
    return Boolean(datos.incluirBienvenida || datos.incluirEquipos);
}

export function tieneIncidenciaDevolucion(datos) {
    if (datos.tipoActa === 'cambio') {
        const devolver = Array.isArray(datos.equiposDevolver)
            ? datos.equiposDevolver
            : (datos.equiposCambioDevolver || []).filter((eq) => eq.seleccionado);
        return devolver.some((eq) => {
            const cond = String(eq.condicion || '').trim().toLowerCase();
            return cond !== '' && cond !== 'buen estado';
        });
    }
    if (datos.tipoActa !== 'egreso' || !datos.incluirEquipos) return false;
    return filtrarEquiposValidos(datos.equipos).some((eq) => {
        const cond = String(eq.condicion || '').trim().toLowerCase();
        return cond !== '' && cond !== 'buen estado';
    });
}

/**
 * Valida los datos del colaborador para registro directo en BD (sin equipos ni acta PDF).
 */
export function validarSoloColaborador(datos) {
    const errores = [];
    const esPersona = datos.tipoColaborador === 'Persona';

    if (!String(datos.empresaNombre || '').trim() || !datos.empresaDbId) {
        errores.push({
            campo: 'empresa-nombre',
            mensaje: 'Selecciona una empresa emisora válida.'
        });
    }

    const fechaStr = String(datos.fecha || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaStr)) {
        errores.push({
            campo: 'acta-fecha',
            mensaje: 'Selecciona una fecha válida.'
        });
    } else {
        const [y, m, d] = fechaStr.split('-').map(Number);
        const dt = new Date(y, m - 1, d);
        if (y < 1000 || y > 9999 || dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
            errores.push({
                campo: 'acta-fecha',
                mensaje: 'La fecha no es una fecha calendario válida.'
            });
        }
    }

    if (!String(datos.nombre || '').trim()) {
        errores.push({
            campo: 'colab-nombre',
            mensaje: esPersona
                ? 'Ingresa el nombre del colaborador.'
                : 'Ingresa el nombre del área o departamento.'
        });
    }

    if (esPersona) {
        if (!String(datos.apellido || '').trim()) {
            errores.push({
                campo: 'colab-apellido',
                mensaje: 'Ingresa el apellido del colaborador.'
            });
        }

        const cedulaLimpia = String(datos.cedula || '').trim().toUpperCase();
        if (!cedulaLimpia) {
            errores.push({
                campo: 'colab-cedula',
                mensaje: 'Ingresa el número de cédula (solo números, entre 6 y 10 dígitos).'
            });
        } else if (!CEDULA_VE_REGEX.test(cedulaLimpia)) {
            errores.push({
                campo: 'colab-cedula',
                mensaje: 'La cédula debe tener entre 6 y 10 dígitos numéricos (ej: V-12345678).'
            });
        }
    }

    const correoLimpio = String(datos.correo || '').trim();
    if (correoLimpio && !EMAIL_REGEX.test(correoLimpio)) {
        errores.push({
            campo: 'colab-correo',
            mensaje: 'Ingresa un correo electrónico corporativo válido (ej: usuario@empresa.com).'
        });
    }

    return {
        valido: errores.length === 0,
        errores,
        primerError: errores[0] || null
    };
}

/**
 * Valida el estado completo del acta bajo reglas Poka-Yoke
 * y retorna errores mapeados por ID de campo para retroalimentación en línea.
 */
export function validarEstadoActa(datos, { hayColaboradoresActivos = false } = {}) {
    const errores = [];
    const esEgreso = datos.tipoActa === 'egreso';
    const esCambio = datos.tipoActa === 'cambio';
    const esPersona = datos.tipoColaborador === 'Persona';

    if (!tieneSeccionesActivas(datos)) {
        errores.push({
            campo: null,
            mensaje: 'Activa al menos una sección para generar el acta.'
        });
    }

    if (!String(datos.empresaNombre || '').trim() || !datos.empresaDbId) {
        errores.push({
            campo: 'empresa-nombre',
            mensaje: 'Selecciona una empresa emisora válida.'
        });
    }

    // Validación de fecha calendario válida (sin restricción de rango)
    const fechaStr = String(datos.fecha || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaStr)) {
        errores.push({
            campo: 'acta-fecha',
            mensaje: 'Selecciona una fecha válida para el acta.'
        });
    } else {
        const [y, m, d] = fechaStr.split('-').map(Number);
        const dt = new Date(y, m - 1, d);
        if (y < 1000 || y > 9999 || dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
            errores.push({
                campo: 'acta-fecha',
                mensaje: 'La fecha del acta no es una fecha calendario válida.'
            });
        }
    }

    // Poka-Yoke Egreso / Cambio: exigir búsqueda en BD
    if (esCambio && !datos.colaboradorId) {
        errores.push({
            campo: 'buscar-colab-egreso',
            mensaje: 'En Acta de Cambio selecciona primero un colaborador activo existente en el buscador.'
        });
    }
    if (esEgreso && hayColaboradoresActivos && !datos.colaboradorId && !datos.egresoManualExcepcional) {
        errores.push({
            campo: 'buscar-colab-egreso',
            mensaje: 'En Egreso selecciona primero al colaborador activo en el buscador (o activa el modo manual excepcional).'
        });
    }

    if (!String(datos.nombre || '').trim()) {
        errores.push({
            campo: 'colab-nombre',
            mensaje: esPersona
                ? 'Ingresa el nombre del colaborador.'
                : 'Ingresa el nombre del área o departamento.'
        });
    }

    if (esPersona) {
        if (!String(datos.apellido || '').trim()) {
            errores.push({
                campo: 'colab-apellido',
                mensaje: 'Ingresa el apellido del colaborador.'
            });
        }

        const cedulaLimpia = String(datos.cedula || '').trim().toUpperCase();
        if (!cedulaLimpia) {
            errores.push({
                campo: 'colab-cedula',
                mensaje: 'Ingresa el número de cédula (solo números, entre 6 y 10 dígitos).'
            });
        } else if (!CEDULA_VE_REGEX.test(cedulaLimpia)) {
            errores.push({
                campo: 'colab-cedula',
                mensaje: 'La cédula debe tener entre 6 y 10 dígitos numéricos (ej: V-12345678).'
            });
        }
    }

    if (esEgreso && datos.motivoEgreso === 'Otro' && !String(datos.motivoEgresoOtro || '').trim()) {
        errores.push({
            campo: 'motivo-egreso-otro',
            mensaje: 'Especifica el motivo de egreso.'
        });
    }

    if (esCambio && datos.motivoCambio === 'Otro' && !String(datos.motivoCambioOtro || '').trim()) {
        errores.push({
            campo: 'motivo-cambio-otro',
            mensaje: 'Especifica el motivo del cambio.'
        });
    }

    // Correo corporativo opcional: solo se valida el formato cuando se proporciona.
    // En Hoja de Bienvenida de Ingreso, la clave temporal solo se exige si hay correo corporativo.
    const correoLimpio = String(datos.correo || '').trim();
    if (correoLimpio && !EMAIL_REGEX.test(correoLimpio)) {
        errores.push({
            campo: 'colab-correo',
            mensaje: 'Ingresa un correo electrónico corporativo válido (ej: usuario@empresa.com).'
        });
    }

    const requiereClaveIngreso = !esEgreso && !esCambio && Boolean(datos.incluirBienvenida) && Boolean(correoLimpio);
    if (requiereClaveIngreso) {
        const clave = String(datos.claveTemporal || '');
        if (clave.trim().length < 4) {
            errores.push({
                campo: 'colab-clave',
                mensaje: 'Ingresa la clave temporal de primer ingreso (mínimo 4 caracteres).'
            });
        }
    }

    // Validación específica para Acta de Cambio (devolver y/o entregar equipos)
    if (esCambio) {
        const devolver = (datos.equiposCambioDevolver || []).filter((eq) => eq.seleccionado);
        const entregar = filtrarEquiposValidos(datos.equiposCambioEntregar || []);
        const totalMov = devolver.length + entregar.length;

        if (totalMov === 0) {
            errores.push({
                campo: null,
                mensaje: 'En Acta de Cambio selecciona al menos un equipo a devolver o agrega un equipo a entregar.'
            });
        } else if (totalMov > MAX_EQUIPOS_POR_ACTA) {
            errores.push({
                campo: null,
                mensaje: `No se permiten más de ${MAX_EQUIPOS_POR_ACTA} equipos en total en una misma acta de cambio.`
            });
        }

        const idsDevueltos = new Set(devolver.map((d) => Number(d.equipoDbId)).filter(Boolean));
        const serialesDevueltos = new Set(
            devolver.map((d) => String(d.serie || '').replace(/\s+/g, '').toUpperCase()).filter(Boolean)
        );
        const serialesVistos = new Set();

        entregar.forEach((eq, idx) => {
            const num = idx + 1;
            const tipo = String(eq.tipo || '').trim();
            const marca = String(eq.marca || '').trim();
            const modelo = String(eq.modelo || '').trim();
            const serie = String(eq.serie || '').replace(/\s+/g, '').toUpperCase();

            if (esTipoSerializable(tipo)) {
                if (!marca) {
                    errores.push({ campo: `eq-${eq.id}-marca`, mensaje: `Equipo a entregar #${num} (${tipo}): ingresa la marca.` });
                }
                if (!modelo) {
                    errores.push({ campo: `eq-${eq.id}-modelo`, mensaje: `Equipo a entregar #${num} (${tipo}): ingresa el modelo.` });
                }
                if (!serie) {
                    errores.push({ campo: `eq-${eq.id}-serie`, mensaje: `Equipo a entregar #${num} (${tipo}): el serial es obligatorio.` });
                }
            } else if (!marca && !modelo) {
                errores.push({ campo: `eq-${eq.id}-marca`, mensaje: `Equipo a entregar #${num} (${tipo}): indica al menos marca o modelo.` });
            }

            if (eq.equipoDbId && idsDevueltos.has(Number(eq.equipoDbId))) {
                errores.push({ campo: `eq-${eq.id}-serie`, mensaje: 'No puedes devolver y entregar el mismo equipo en la misma acta.' });
            }
            if (serie) {
                if (serialesDevueltos.has(serie)) {
                    errores.push({ campo: `eq-${eq.id}-serie`, mensaje: `El serial "${serie}" está marcado para devolución en esta misma acta.` });
                } else if (serialesVistos.has(serie)) {
                    errores.push({ campo: `eq-${eq.id}-serie`, mensaje: `El serial "${serie}" está repetido en los equipos a entregar.` });
                }
                serialesVistos.add(serie);
            }
        });

        if (tieneIncidenciaDevolucion(datos)) {
            const obs = String(datos.observaciones || '').trim();
            if (obs.length < 10) {
                errores.push({
                    campo: 'acta-observaciones',
                    mensaje: 'Detalla en Observaciones el daño, desgaste o motivo de no devolución (mínimo 10 caracteres).'
                });
            }
        }
    } else if (datos.incluirEquipos) {
        const equiposValidos = filtrarEquiposValidos(datos.equipos);
        if (equiposValidos.length === 0) {
            errores.push({
                campo: null,
                mensaje: 'Tienes activa la sección de equipos: agrega al menos un equipo válido o desactiva la sección.'
            });
        } else if (equiposValidos.length > MAX_EQUIPOS_POR_ACTA) {
            errores.push({
                campo: null,
                mensaje: `No se permiten más de ${MAX_EQUIPOS_POR_ACTA} equipos en una misma acta.`
            });
        }

        const serialesVistos = new Set();
        equiposValidos.forEach((eq, idx) => {
            const num = idx + 1;
            const tipo = String(eq.tipo || '').trim();
            const marca = String(eq.marca || '').trim();
            const modelo = String(eq.modelo || '').trim();
            const serie = String(eq.serie || '').replace(/\s+/g, '').toUpperCase();

            if (esTipoSerializable(tipo)) {
                if (!marca) {
                    errores.push({ campo: `eq-${eq.id}-marca`, mensaje: `Equipo #${num} (${tipo}): ingresa la marca.` });
                }
                if (!modelo) {
                    errores.push({ campo: `eq-${eq.id}-modelo`, mensaje: `Equipo #${num} (${tipo}): ingresa el modelo.` });
                }
                if (!serie) {
                    errores.push({ campo: `eq-${eq.id}-serie`, mensaje: `Equipo #${num} (${tipo}): el serial es obligatorio.` });
                }
            } else if (!marca && !modelo) {
                errores.push({ campo: `eq-${eq.id}-marca`, mensaje: `Equipo #${num} (${tipo}): indica al menos marca o modelo.` });
            }

            if (serie) {
                if (serialesVistos.has(serie)) {
                    errores.push({ campo: `eq-${eq.id}-serie`, mensaje: `El serial "${serie}" está repetido en esta misma acta.` });
                }
                serialesVistos.add(serie);
            }
        });

        // Poka-Yoke: si algún equipo devuelto presenta incidencia, Observaciones es obligatorio
        if (tieneIncidenciaDevolucion(datos)) {
            const obs = String(datos.observaciones || '').trim();
            if (obs.length < 10) {
                errores.push({
                    campo: 'acta-observaciones',
                    mensaje: 'Detalla en Observaciones el daño, desgaste o motivo de no devolución (mínimo 10 caracteres).'
                });
            }
        }
    }

    return {
        valido: errores.length === 0,
        errores,
        primerError: errores[0] || null
    };
}
