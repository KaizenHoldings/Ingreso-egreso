// modulos/api.js - Cliente HTTP limpio para la API REST PHP + MySQL

async function solicitarJson(url, options = {}) {
    const resp = await fetch(url, options);
    let payload = null;
    try {
        payload = await resp.json();
    } catch {
        throw new Error(`Respuesta inesperada del servidor (HTTP ${resp.status}).`);
    }
    if (!resp.ok || !payload?.ok) {
        throw new Error(payload?.error || `Error del servidor (HTTP ${resp.status}).`);
    }
    return payload.data;
}

function opcionesJson(method, body) {
    return {
        method,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(body)
    };
}

// Bootstrap general
export function cargarBootstrap() {
    return solicitarJson('api/bootstrap.php', { cache: 'no-store' });
}

// Empresas y logos
export function listarEmpresas() {
    return solicitarJson('api/empresas.php', { cache: 'no-store' });
}

export function guardarEmpresaFormData(formData) {
    return solicitarJson('api/empresas.php', { method: 'POST', body: formData });
}

export function cambiarLogoDefaultEmpresa(id, logoDefault) {
    return solicitarJson('api/empresas.php', opcionesJson('POST', {
        accion: 'cambiar_logo_default',
        id,
        logo_default: logoDefault
    }));
}

export function toggleActivaEmpresa(id, activa) {
    return solicitarJson('api/empresas.php', opcionesJson('POST', {
        accion: 'toggle_activa',
        id,
        activa: activa ? 1 : 0
    }));
}

export function eliminarEmpresa(id) {
    return solicitarJson(`api/empresas.php?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// Sedes / Ubicaciones
export function guardarSede(datos) {
    return solicitarJson('api/sedes.php', opcionesJson('POST', datos));
}

export function toggleActivaSede(id, activa) {
    return solicitarJson('api/sedes.php', opcionesJson('POST', {
        accion: 'toggle_activa',
        id,
        activa: activa ? 1 : 0
    }));
}

export function eliminarSede(id) {
    return solicitarJson(`api/sedes.php?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// Responsables TI
export function guardarResponsable(datos) {
    return solicitarJson('api/responsables.php', opcionesJson('POST', datos));
}

export function toggleActivoResponsable(id, activo) {
    return solicitarJson('api/responsables.php', opcionesJson('POST', {
        accion: 'toggle_activo',
        id,
        activo: activo ? 1 : 0
    }));
}

export function eliminarResponsable(id) {
    return solicitarJson(`api/responsables.php?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// Configuración global (QRs Authenticator)
export function guardarConfigGlobalFormData(formData) {
    return solicitarJson('api/config_global.php', { method: 'POST', body: formData });
}

// Catálogos dinámicos
export function agregarItemCatalogo(grupo, valor) {
    return solicitarJson('api/catalogos.php', opcionesJson('POST', { grupo, valor }));
}

export function eliminarItemCatalogo(id) {
    return solicitarJson(`api/catalogos.php?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// Colaboradores (búsqueda + equipos asignados + trazabilidad)
export function buscarColaboradores({ q = '', estado = 'activo', includeEquipos = true, soloPersonas = false, sinEquipos = false, excluirId = null, limit = null } = {}) {
    const params = new URLSearchParams({
        q,
        estado,
        include_equipos: includeEquipos ? '1' : '0'
    });
    if (soloPersonas) params.set('solo_personas', '1');
    if (sinEquipos) params.set('sin_equipos', '1');
    if (excluirId) params.set('excluir_id', String(excluirId));
    if (limit) params.set('limit', String(limit));
    return solicitarJson(`api/colaboradores.php?${params.toString()}`, { cache: 'no-store' });
}

export function buscarSupervisores({ q = '', excluirId = null, limit = 1000 } = {}) {
    return buscarColaboradores({
        q,
        estado: 'activo',
        includeEquipos: false,
        soloPersonas: true,
        excluirId,
        limit
    });
}

export function obtenerColaborador(id, conHistorial = false) {
    const sufijo = conHistorial ? '&historial=1' : '';
    return solicitarJson(`api/colaboradores.php?id=${encodeURIComponent(id)}${sufijo}`, { cache: 'no-store' });
}

export function buscarColaboradorPorCedula(cedula) {
    return solicitarJson(`api/colaboradores.php?cedula=${encodeURIComponent(cedula)}`, { cache: 'no-store' });
}

export function guardarColaborador(datos) {
    return solicitarJson('api/colaboradores.php', opcionesJson('POST', datos));
}

export function egresarColaboradorSinEquipos({ id, fecha_egreso }) {
    return solicitarJson('api/colaboradores.php', opcionesJson('POST', {
        accion: 'egresar_sin_equipos',
        id,
        fecha_egreso
    }));
}

export function eliminarColaborador(id) {
    return solicitarJson(`api/colaboradores.php?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// Inventario de equipos
export function listarEquipos({ q = '', estado = 'todos' } = {}) {
    const params = new URLSearchParams({ q, estado });
    return solicitarJson(`api/equipos.php?${params.toString()}`, { cache: 'no-store' });
}

export function obtenerTrazaEquipo(id) {
    return solicitarJson(`api/equipos.php?id=${encodeURIComponent(id)}&historial=1`, { cache: 'no-store' });
}

export function guardarEquipo(datos) {
    return solicitarJson('api/equipos.php', opcionesJson('POST', datos));
}

export function eliminarEquipoInventario(id, motivo = '') {
    const payload = {
        accion: 'eliminar',
        id: Number(id)
    };
    const motivoLimpio = String(motivo || '').trim();
    if (motivoLimpio !== '') {
        payload.motivo = motivoLimpio;
    }
    return solicitarJson('api/equipos.php', opcionesJson('POST', payload));
}

// Actas (emisión, historial y anulación auditable)
export function listarActas({ q = '', tipo = 'todos', empresaId = '' } = {}) {
    const params = new URLSearchParams({ q, tipo });
    if (empresaId) params.set('empresa_id', String(empresaId));
    return solicitarJson(`api/actas.php?${params.toString()}`, { cache: 'no-store' });
}

export function obtenerActa(id) {
    return solicitarJson(`api/actas.php?id=${encodeURIComponent(id)}`, { cache: 'no-store' });
}

export function guardarActaEnBd(estadoActa) {
    return solicitarJson('api/actas.php', opcionesJson('POST', estadoActa));
}

export function anularActaBd({ id, codigo_confirmacion, motivo_anulacion }) {
    return solicitarJson('api/actas.php', opcionesJson('POST', {
        accion: 'anular',
        id,
        codigo_confirmacion,
        motivo_anulacion
    }));
}

export function registrarReemplazoEquipo(payload) {
    return solicitarJson('api/actas.php', opcionesJson('POST', {
        accion: 'reemplazo',
        ...payload
    }));
}

export function construirUrlExportXlsx({ tipo = 'equipos', q = '', estado = 'todos', tipoActa = 'todos', empresaId = '' } = {}) {
    const params = new URLSearchParams({ tipo });
    if (q) params.set('q', q);
    if (estado && estado !== 'todos') params.set('estado', estado);
    if (tipoActa && tipoActa !== 'todos') params.set('tipo_acta', tipoActa);
    if (empresaId) params.set('empresa_id', String(empresaId));
    return `api/export_xlsx.php?${params.toString()}`;
}
