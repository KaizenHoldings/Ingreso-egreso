// modulos/formato.js - Utilidades puras de formato, saneamiento y nomenclatura

export function normalizarTextoCorreo(texto = '') {
    return String(texto)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]/g, '')
        .toLowerCase();
}

export function sugerirCorreo({ tipo = 'Persona', nombre = '', apellido = '', dominio = '' }) {
    const domLimpio = String(dominio).trim().replace(/^@+/, '').toLowerCase();
    if (!domLimpio) return '';

    let base = '';
    if (tipo === 'Persona') {
        const nom = normalizarTextoCorreo(nombre);
        const ape = normalizarTextoCorreo(apellido);
        if (!nom && !ape) return '';
        base = (nom ? nom.charAt(0) : '') + ape;
    } else {
        base = normalizarTextoCorreo(nombre);
    }

    return base ? `${base}@${domLimpio}` : '';
}

export function escaparHtml(valor = '') {
    return String(valor ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function obtenerFechaLocalIso(fecha = new Date()) {
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${anio}-${mes}-${dia}`;
}

export function formatearFechaActa(fechaIso) {
    const base = fechaIso || obtenerFechaLocalIso();
    const partes = String(base).split('-');
    if (partes.length === 3) {
        const [anio, mes, dia] = partes;
        return `${dia}/${mes}/${anio}`;
    }
    return base;
}

export function obtenerNombreColaborador(datos) {
    const nombre = (datos.nombre || '').trim();
    const apellido = datos.tipoColaborador === 'Persona' ? (datos.apellido || '').trim() : '';
    return [nombre, apellido].filter(Boolean).join(' ') || 'Sin especificar';
}

export function filtrarEquiposValidos(equipos = []) {
    return equipos.filter((eq) =>
        (eq.tipo && eq.tipo.trim()) ||
        (eq.marca && eq.marca.trim()) ||
        (eq.modelo && eq.modelo.trim()) ||
        (eq.serie && eq.serie.trim())
    );
}

export function sanitizarSegmentoArchivo(valor = '') {
    return String(valor)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9@._-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 48);
}

export function generarNombreArchivoPdf(datos) {
    const prefijo = datos.tipoActa === 'egreso'
        ? 'Acta_Egreso'
        : (datos.tipoActa === 'cambio' ? 'Acta_Cambio' : 'Acta_Ingreso');
    const identificadorBase = sanitizarSegmentoArchivo(datos.correo || obtenerNombreColaborador(datos));
    const fecha = (datos.fecha || obtenerFechaLocalIso()).replace(/[^0-9-]/g, '');
    return `${prefijo}_${identificadorBase || 'documento'}_${fecha}.pdf`;
}
