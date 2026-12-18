// modulos/ui_inventario.js - Inventario Poka-Yoke de equipos, colaboradores y trazabilidad completa
import {
    listarEquipos,
    obtenerTrazaEquipo,
    guardarEquipo,
    eliminarEquipoInventario,
    buscarColaboradores,
    obtenerColaborador,
    guardarColaborador,
    egresarColaboradorSinEquipos,
    eliminarColaborador,
    registrarReemplazoEquipo,
    construirUrlExportXlsx
} from './api.js?v=20261218b';
import {
    obtenerCatalogosApp,
    obtenerEmpresasConfiguradas,
    obtenerParaguasParaEmpresa,
    obtenerSedesParaEmpresa,
    obtenerResponsablesActivos,
    obtenerResponsablePorDefecto
} from './estado.js?v=20261218e';
import { escaparHtml, formatearFechaActa, obtenerFechaLocalIso } from './formato.js?v=20261218c';
import { dividirCedulaVE, combinarCedulaVE, esCorreoValido } from './validacion.js?v=20261218c';
import { mostrarToast } from './ui_toast.js';
import { confirmarAccionPokaYoke } from './ui_confirm.js?v=20261218g';
import { crearEstadoPaginacion, paginarLista, renderizarPaginacion } from './ui_paginacion.js';
import {
    crearComboboxSupervisor,
    invalidarCacheSupervisores,
    normalizarTextoBusqueda
} from './ui_supervisor.js?v=20261217d';

let comboboxSupervisorModal = null;

let subtabInv = 'equipos';
let filtroEstadoEq = 'todos';
let filtroEstadoCol = 'activo';
let textoBusqInv = '';
let timerInv = null;
let cacheEquiposInv = [];
let cacheColabsInv = [];
const pagEquipos = crearEstadoPaginacion(10);
const pagColabs = crearEstadoPaginacion(10);
let onIniciarEgresoCb = () => {};
let onIniciarEntregaAdicionalCb = () => {};
let onInventarioCambioCb = () => {};

const ETIQUETAS_ESTADO_EQ = {
    disponible: ['Disponible', 'badge-green'],
    asignado: ['Asignado', 'badge-blue'],
    en_reparacion: ['En reparación', 'badge-amber'],
    baja: ['Baja / No devuelto', 'badge-rose']
};

function esCondicionIncidencia(condicion) {
    const norm = String(condicion || '').trim().toLowerCase();
    return norm !== '' && norm !== 'buen estado' && norm !== 'anulación de acta' && norm !== 'anulacion de acta';
}

function renderBadgeCondicion(condicion) {
    const txt = String(condicion || '').trim();
    if (!txt) return '';
    const norm = txt.toLowerCase();
    if (norm === 'buen estado') {
        return `<span class="status-badge badge-green"><i class="fa-solid fa-circle-check" style="margin-right:4px;"></i>${escaparHtml(txt)}</span>`;
    }
    if (norm === 'anulación de acta' || norm === 'anulacion de acta') {
        return `<span class="status-badge badge-slate"><i class="fa-solid fa-ban" style="margin-right:4px;"></i>${escaparHtml(txt)}</span>`;
    }
    if (norm.includes('detalle')) {
        return `<span class="status-badge badge-amber"><i class="fa-solid fa-triangle-exclamation" style="margin-right:4px;"></i>${escaparHtml(txt)}</span>`;
    }
    return `<span class="status-badge badge-rose"><i class="fa-solid fa-circle-exclamation" style="margin-right:4px;"></i>${escaparHtml(txt)}</span>`;
}

export function actualizarKpisInventario() {
    const { resumen } = obtenerCatalogosApp();
    const set = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = String(val ?? 0);
    };
    set('kpi-colabs-activos', resumen.colaboradores_activos);
    set('kpi-eq-disponibles', resumen.equipos_disponibles);
    set('kpi-eq-asignados', resumen.equipos_asignados);
    set('kpi-total-actas', resumen.total_actas);
}

function actualizarBotonAccionPrincipalInventario() {
    const btnAccion = document.getElementById('btn-nuevo-equipo-inv');
    if (!btnAccion) return;
    const esColaboradores = subtabInv === 'colaboradores';
    btnAccion.dataset.invAction = esColaboradores ? 'colaboradores' : 'equipos';
    btnAccion.innerHTML = esColaboradores
        ? '<i class="fa-solid fa-user-plus" aria-hidden="true"></i> Registrar colaborador'
        : '<i class="fa-solid fa-plus" aria-hidden="true"></i> Registrar equipo';
    btnAccion.title = esColaboradores
        ? 'Registrar un nuevo colaborador en la base de datos'
        : 'Registrar un nuevo equipo en inventario';
    btnAccion.setAttribute('aria-label', esColaboradores ? 'Registrar colaborador' : 'Registrar equipo');
}

export async function cargarVistaInventario() {
    actualizarKpisInventario();
    document.querySelectorAll('.inv-subtab-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.invTab === subtabInv);
    });

    const secEq = document.getElementById('inv-panel-equipos');
    const secCol = document.getElementById('inv-panel-colaboradores');
    if (secEq) secEq.hidden = subtabInv !== 'equipos';
    if (secCol) secCol.hidden = subtabInv !== 'colaboradores';
    actualizarBotonAccionPrincipalInventario();

    if (subtabInv === 'equipos') {
        await cargarTablaEquipos();
    } else {
        await cargarTablaColaboradores();
    }
}

async function cargarTablaEquipos({ resetPagina = false } = {}) {
    const tbody = document.getElementById('inv-eq-tbody');
    const pagEl = document.getElementById('inv-eq-pagination');
    if (!tbody) return;
    if (resetPagina) pagEquipos.pagina = 1;
    tbody.innerHTML = '<tr><td colspan="7" class="td-empty"><i class="fa-solid fa-spinner fa-spin"></i> Cargando inventario...</td></tr>';
    if (pagEl) pagEl.hidden = true;

    try {
        cacheEquiposInv = await listarEquipos({ q: textoBusqInv, estado: filtroEstadoEq });
        renderizarPaginaEquipos();
    } catch (err) {
        cacheEquiposInv = [];
        tbody.innerHTML = `<tr><td colspan="7" class="td-empty">${escaparHtml(err.message)}</td></tr>`;
        if (pagEl) pagEl.hidden = true;
    }
}

function renderizarPaginaEquipos() {
    const tbody = document.getElementById('inv-eq-tbody');
    const pagEl = document.getElementById('inv-eq-pagination');
    if (!tbody) return;

    if (!cacheEquiposInv.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="td-empty">No hay equipos registrados con este filtro.</td></tr>';
        if (pagEl) {
            pagEl.innerHTML = '';
            pagEl.hidden = true;
        }
        return;
    }

    const meta = paginarLista(cacheEquiposInv, pagEquipos);
    const rows = meta.itemsPagina;

    tbody.innerHTML = rows.map((eq) => {
        const [lblEst, clsEst] = ETIQUETAS_ESTADO_EQ[eq.estado] || [eq.estado, 'badge-slate'];
        const asignado = eq.asignado_a_nombre
            ? `<div class="cell-primary">${escaparHtml(eq.asignado_a_nombre)}</div><div class="cell-sub">${escaparHtml(eq.asignado_a_cedula || '')}</div>`
            : '<span class="cell-sub">En stock / libre</span>';

        const manos = Number(eq.total_manos || 0);
        const incidencias = Number(eq.total_incidencias || 0);
        const tieneIncidenciaActual = esCondicionIncidencia(eq.condicion_actual);
        const estaAsignado = eq.estado === 'asignado' || Boolean(eq.asignado_a_nombre);
        const requiereMotivoEliminacion = estaAsignado || manos > 0;
        const tituloEliminar = estaAsignado
            ? 'Eliminar activo asignado indicando motivo (sin acta de egreso)'
            : (manos > 0
                ? 'Eliminar equipo con historial indicando motivo'
                : 'Eliminar equipo sin uso previo');

        const pillManos = manos === 0
            ? '<span class="trace-chip chip-neutral">Nuevo / 0 manos</span>'
            : `<span class="trace-chip chip-hands"><i class="fa-solid fa-hands-holding"></i> ${manos} ${manos === 1 ? 'mano' : 'manos'}</span>`;

        let pillIncidencia = '';
        if (incidencias > 0) {
            const detalleTip = eq.ultima_condicion_devolucion ? `Última devolución: ${eq.ultima_condicion_devolucion}` : 'Registró inconvenientes de uso';
            pillIncidencia = `<span class="trace-chip chip-incident" title="${escaparHtml(detalleTip)}"><i class="fa-solid fa-triangle-exclamation"></i> ${incidencias} ${incidencias === 1 ? 'incidencia' : 'incidencias'}</span>`;
        } else if (tieneIncidenciaActual) {
            pillIncidencia = `<span class="trace-chip chip-incident"><i class="fa-solid fa-triangle-exclamation"></i> ${escaparHtml(eq.condicion_actual)}</span>`;
        } else if (manos > 0) {
            pillIncidencia = '<span class="trace-chip chip-clean"><i class="fa-solid fa-check"></i> Sin incidencias</span>';
        }

        const requiereRevision = /\[REVISAR\]/i.test(String(eq.notas || ''));
        const pillRevisar = requiereRevision
            ? `<span class="trace-chip chip-incident" title="${escaparHtml(eq.notas)}"><i class="fa-solid fa-magnifying-glass"></i> Revisar</span>`
            : '';

        return `
            <tr>
                <td>
                    <div class="cell-primary">${escaparHtml(eq.tipo)}</div>
                    <div class="cell-sub">${escaparHtml(eq.empresa_nombre || 'Sin empresa')}</div>
                </td>
                <td>
                    <div class="cell-primary">${escaparHtml([eq.marca, eq.modelo].filter(Boolean).join(' ') || 'Sin detalle')}</div>
                    <div class="cell-sub">${escaparHtml(eq.condicion_actual || '')}</div>
                </td>
                <td><code class="code-pill">${escaparHtml(eq.serial || 'Sin serial')}</code></td>
                <td><span class="status-badge ${clsEst}">${lblEst}</span></td>
                <td>
                    <div class="trace-cell-stack">
                        ${pillManos}
                        ${pillIncidencia}
                        ${pillRevisar}
                    </div>
                </td>
                <td>${asignado}</td>
                <td class="td-actions-cell">
                    <div class="td-actions">
                        <button type="button" class="btn btn-sm btn-outline btn-eq-traza" data-id="${eq.id}" title="Ver historial de custodia e incidencias">
                            <i class="fa-solid fa-route"></i> Traza
                        </button>
                        <button type="button" class="btn btn-sm btn-outline btn-eq-editar" data-id="${eq.id}" title="Editar equipo">
                            <i class="fa-solid fa-pen"></i>
                        </button>
                        <button type="button" class="btn-remove-equipo btn-eq-del" data-id="${eq.id}" title="${escaparHtml(tituloEliminar)}">
                            <i class="fa-regular fa-trash-can"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');

    tbody.querySelectorAll('.btn-eq-traza').forEach((btn) => {
        btn.addEventListener('click', () => abrirModalTrazaEquipo(Number(btn.dataset.id)));
    });

    tbody.querySelectorAll('.btn-eq-editar').forEach((btn) => {
        btn.addEventListener('click', () => {
            const eq = cacheEquiposInv.find((item) => Number(item.id) === Number(btn.dataset.id));
            if (eq) abrirModalEquipo(eq);
        });
    });

    tbody.querySelectorAll('.btn-eq-del').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const eq = cacheEquiposInv.find((item) => Number(item.id) === Number(btn.dataset.id));
            if (!eq) return;
            const manos = Number(eq.total_manos || 0);
            const estaAsignado = eq.estado === 'asignado' || Boolean(eq.asignado_a_nombre);
            const requiereMotivo = estaAsignado || manos > 0;
            const descActivo = `${eq.tipo} ${[eq.marca, eq.modelo].filter(Boolean).join(' ')}${eq.serial ? ` (${eq.serial})` : ''}`.trim();

            const detalles = [`Activo: ${descActivo}`];
            let mensaje = 'Esta acción eliminará el equipo del inventario.';
            if (estaAsignado) {
                const custodio = eq.asignado_a_nombre || 'un colaborador';
                mensaje = `Este activo está actualmente asignado a ${custodio}. Puedes eliminarlo directamente sin generar Acta de Egreso indicando el motivo.`;
                detalles.push(`Custodio actual: ${custodio}${eq.asignado_a_cedula ? ` (${eq.asignado_a_cedula})` : ''} — se desvinculará automáticamente.`);
                detalles.push('El motivo quedará guardado en el registro de auditoría y el equipo se eliminará definitivamente del inventario.');
            } else if (manos > 0) {
                mensaje = `Este activo posee historial de custodia (${manos} ${manos === 1 ? 'mano' : 'manos'}). Indica el motivo para eliminarlo del inventario.`;
                detalles.push('El motivo quedará guardado en el registro de auditoría y el equipo se eliminará definitivamente del inventario.');
            } else {
                mensaje = 'Este equipo nunca ha tenido custodios asignados.';
                detalles.push('Esta acción quitará el registro definitivamente del inventario.');
            }

            const conf = await confirmarAccionPokaYoke({
                titulo: `Eliminar equipo ${eq.serial || eq.tipo}`,
                mensaje,
                detalles,
                textoConfirmar: requiereMotivo ? 'Eliminar con motivo' : 'Eliminar equipo',
                tono: 'danger',
                requerirMotivo: requiereMotivo,
                minMotivo: 10
            });
            if (!conf.confirmado) return;
            try {
                const res = await eliminarEquipoInventario(Number(eq.id), conf.motivo);
                mostrarToast(
                    res?.estaba_asignado && res?.custodio_previo
                        ? `Activo eliminado del inventario y desvinculado de ${res.custodio_previo}.`
                        : 'Equipo eliminado del inventario.',
                    'success',
                    4800
                );
                await onInventarioCambioCb();
                actualizarKpisInventario();
                await cargarTablaEquipos();
            } catch (err) {
                mostrarToast(err.message, 'error', 5200);
            }
        });
    });

    renderizarPaginacion(pagEl, meta, {
        etiqueta: 'equipos',
        onCambioPagina: (nuevaPagina) => {
            pagEquipos.pagina = nuevaPagina;
            renderizarPaginaEquipos();
        },
        onCambioPorPagina: (nuevoTam) => {
            pagEquipos.porPagina = nuevoTam;
            pagEquipos.pagina = 1;
            renderizarPaginaEquipos();
        }
    });
}

async function cargarTablaColaboradores({ resetPagina = false } = {}) {
    const tbody = document.getElementById('inv-col-tbody');
    const pagEl = document.getElementById('inv-col-pagination');
    if (!tbody) return;
    if (resetPagina) pagColabs.pagina = 1;
    tbody.innerHTML = '<tr><td colspan="5" class="td-empty"><i class="fa-solid fa-spinner fa-spin"></i> Cargando colaboradores...</td></tr>';
    if (pagEl) pagEl.hidden = true;

    try {
        cacheColabsInv = await buscarColaboradores({
            q: textoBusqInv,
            estado: filtroEstadoCol,
            includeEquipos: true,
            limit: 1000
        });
        renderizarPaginaColaboradores();
    } catch (err) {
        cacheColabsInv = [];
        tbody.innerHTML = `<tr><td colspan="5" class="td-empty">${escaparHtml(err.message)}</td></tr>`;
        if (pagEl) pagEl.hidden = true;
    }
}

function renderizarPaginaColaboradores() {
    const tbody = document.getElementById('inv-col-tbody');
    const pagEl = document.getElementById('inv-col-pagination');
    if (!tbody) return;

    if (!cacheColabsInv.length) {
        tbody.innerHTML = '<tr><td colspan="5" class="td-empty">No se encontraron colaboradores con este filtro.</td></tr>';
        if (pagEl) {
            pagEl.innerHTML = '';
            pagEl.hidden = true;
        }
        return;
    }

    const meta = paginarLista(cacheColabsInv, pagColabs);
    const rows = meta.itemsPagina;

    tbody.innerHTML = rows.map((col) => {
        const nombreFull = [col.nombre, col.apellido].filter(Boolean).join(' ');
        const esActivo = col.estado === 'activo';
        const equipos = Array.isArray(col.equipos_asignados) ? col.equipos_asignados : [];
        const totalHist = Number(col.total_equipos_historicos || 0);
        const totalActas = Number(col.total_actas || 0);
        const totalInc = Number(col.total_incidencias || 0);
        const puedeEliminar = equipos.length === 0 && totalHist === 0 && totalActas === 0;

        const listaEqHtml = equipos.length
            ? equipos.map((eq) => `<span class="asset-mini-tag">${escaparHtml(eq.tipo)} ${escaparHtml(eq.marca || '')} ${eq.serial ? `(${escaparHtml(eq.serial)})` : ''}</span>`).join('')
            : '<span class="cell-sub">Sin equipos</span>';

        const resumenTrazaCol = totalHist > 0
            ? `<div class="trace-cell-inline">
                    <span class="trace-chip chip-neutral"><i class="fa-solid fa-clock-rotate-left"></i> ${totalHist} ${totalHist === 1 ? 'histórico' : 'históricos'}</span>
                    ${totalInc > 0 ? `<span class="trace-chip chip-incident"><i class="fa-solid fa-triangle-exclamation"></i> ${totalInc} ${totalInc === 1 ? 'incidencia' : 'incidencias'}</span>` : ''}
               </div>`
            : '';

        const correoHtml = col.correo_corporativo
            ? `<div class="cell-email-line" title="${escaparHtml(col.correo_corporativo)}"><i class="fa-regular fa-envelope" aria-hidden="true"></i><span>${escaparHtml(col.correo_corporativo)}</span></div>`
            : '';

        return `
            <tr>
                <td class="col-colab-main">
                    <div class="cell-primary">${escaparHtml(nombreFull)}</div>
                    <div class="cell-sub">${escaparHtml(col.cedula || col.tipo)} · ${escaparHtml(col.cargo || 'Sin cargo')}</div>
                    ${correoHtml}
                </td>
                <td class="col-empresa-sede">
                    <div class="cell-primary">${escaparHtml(col.empresa_nombre || '—')}</div>
                    <div class="cell-sub">${escaparHtml(col.sede_nombre || '—')}</div>
                </td>
                <td class="col-equipos-col">
                    <div class="asset-tags-wrap">${listaEqHtml}</div>
                    ${resumenTrazaCol}
                </td>
                <td class="col-estado-col">
                    <span class="status-badge ${esActivo ? 'badge-green' : 'badge-slate'}">
                        ${esActivo ? 'Activo' : 'Egresado'}
                    </span>
                    <div class="cell-sub" style="margin-top:3px;white-space:nowrap;">
                        ${esActivo && col.fecha_ingreso ? `Ing: ${formatearFechaActa(col.fecha_ingreso)}` : ''}
                        ${!esActivo && col.fecha_egreso ? `Egr: ${formatearFechaActa(col.fecha_egreso)}` : ''}
                    </div>
                </td>
                <td class="td-actions-cell">
                    <div class="td-actions">
                        <button type="button" class="btn btn-sm btn-outline btn-col-traza" data-id="${col.id}" title="Ver historial de equipos e incidencias">
                            <i class="fa-solid fa-route"></i> Traza
                        </button>
                        <button type="button" class="btn btn-sm btn-outline btn-col-editar" data-id="${col.id}" title="Editar cargo, supervisor, sede o correo">
                            <i class="fa-solid fa-pen"></i>
                        </button>
                        ${esActivo
                            ? `<button type="button" class="btn btn-sm btn-soft-blue btn-col-agregar-eq" data-id="${col.id}" title="Entregar equipo adicional conservando los actuales">
                                <i class="fa-solid fa-plus"></i> Equipo
                               </button>`
                            : ''}
                        ${esActivo && equipos.length > 0
                            ? `<button type="button" class="btn btn-sm btn-soft-green btn-col-reemplazo" data-id="${col.id}" title="Cambiar equipo viejo por uno nuevo manteniendo activo al colaborador">
                                <i class="fa-solid fa-arrows-rotate"></i> Cambio
                               </button>`
                            : ''}
                        ${esActivo
                            ? `<button type="button" class="btn btn-sm btn-soft-rose btn-col-egreso" data-id="${col.id}" title="${equipos.length === 0 ? 'Egreso rápido (sin equipos en custodia) o emitir acta PDF' : 'Registrar devolución de equipos y egreso'}">
                                <i class="fa-solid fa-arrow-right-from-bracket"></i> Egreso
                               </button>`
                            : ''}
                        ${puedeEliminar
                            ? `<button type="button" class="btn-remove-equipo btn-col-del" data-id="${col.id}" title="Eliminar colaborador sin movimientos">
                                <i class="fa-regular fa-trash-can"></i>
                               </button>`
                            : `<span class="locked-action-ico" title="Protegido: posee historial de actas o equipos. Usa Egreso para darlo de baja."><i class="fa-solid fa-lock"></i></span>`}
                    </div>
                </td>
            </tr>
        `;
    }).join('');

    tbody.querySelectorAll('.btn-col-traza').forEach((btn) => {
        btn.addEventListener('click', () => abrirModalTrazaColaborador(Number(btn.dataset.id)));
    });

    tbody.querySelectorAll('.btn-col-editar').forEach((btn) => {
        btn.addEventListener('click', () => {
            const col = cacheColabsInv.find((item) => Number(item.id) === Number(btn.dataset.id));
            if (col) abrirModalEditarColaborador(col);
        });
    });

    tbody.querySelectorAll('.btn-col-agregar-eq').forEach((btn) => {
        btn.addEventListener('click', () => {
            const col = cacheColabsInv.find((item) => Number(item.id) === Number(btn.dataset.id));
            if (col) onIniciarEntregaAdicionalCb(col);
        });
    });

    tbody.querySelectorAll('.btn-col-reemplazo').forEach((btn) => {
        btn.addEventListener('click', () => {
            const col = cacheColabsInv.find((item) => Number(item.id) === Number(btn.dataset.id));
            if (col) abrirModalReemplazoEquipo(col);
        });
    });

    tbody.querySelectorAll('.btn-col-egreso').forEach((btn) => {
        btn.addEventListener('click', () => {
            const col = cacheColabsInv.find((item) => Number(item.id) === Number(btn.dataset.id));
            if (!col) return;
            const eqActivos = Array.isArray(col.equipos_asignados) ? col.equipos_asignados.length : 0;
            if (eqActivos === 0) {
                abrirModalEgresoRapido(col);
            } else {
                onIniciarEgresoCb(col);
            }
        });
    });

    tbody.querySelectorAll('.btn-col-del').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const col = cacheColabsInv.find((item) => Number(item.id) === Number(btn.dataset.id));
            if (!col) return;
            const nombre = [col.nombre, col.apellido].filter(Boolean).join(' ');
            const conf = await confirmarAccionPokaYoke({
                titulo: `Eliminar colaborador "${nombre}"`,
                mensaje: 'Este registro no posee actas ni equipos históricos asociados.',
                textoConfirmar: 'Eliminar registro',
                tono: 'danger'
            });
            if (!conf.confirmado) return;
            try {
                await eliminarColaborador(Number(col.id));
                mostrarToast('Colaborador eliminado.', 'info');
                await onInventarioCambioCb();
                actualizarKpisInventario();
                await cargarTablaColaboradores();
            } catch (err) {
                mostrarToast(err.message, 'error');
            }
        });
    });

    renderizarPaginacion(pagEl, meta, {
        etiqueta: 'colaboradores',
        onCambioPagina: (nuevaPagina) => {
            pagColabs.pagina = nuevaPagina;
            renderizarPaginaColaboradores();
        },
        onCambioPorPagina: (nuevoTam) => {
            pagColabs.porPagina = nuevoTam;
            pagColabs.pagina = 1;
            renderizarPaginaColaboradores();
        }
    });
}

// ============================================================================
// Modales de Trazabilidad Completa (Equipo y Colaborador)
// ============================================================================

export async function abrirModalTrazaEquipo(equipoId) {
    const modal = document.getElementById('modal-app');
    const title = document.getElementById('modal-app-title');
    const body = document.getElementById('modal-app-body');
    if (!modal || !title || !body) return;

    modal.classList.add('modal-wide');
    title.textContent = 'Traza del equipo';
    body.innerHTML = '<div class="td-empty"><i class="fa-solid fa-spinner fa-spin"></i> Consultando historial de custodia...</div>';
    modal.hidden = false;

    try {
        const eq = await obtenerTrazaEquipo(equipoId);
        const [lblEst, clsEst] = ETIQUETAS_ESTADO_EQ[eq.estado] || [eq.estado, 'badge-slate'];
        const historial = Array.isArray(eq.historial) ? eq.historial : [];
        const totalManos = Number(eq.total_manos || 0);
        const custodiosUnicos = Number(eq.total_custodios_unicos || 0);
        const incidencias = Number(eq.total_incidencias || 0);

        title.textContent = `Traza · ${eq.tipo} ${[eq.marca, eq.modelo].filter(Boolean).join(' ')} ${eq.serial ? `(${eq.serial})` : ''}`;

        const notasHtml = eq.notas
            ? `<div class="trace-notes-box"><strong><i class="fa-regular fa-note-sticky"></i> Notas del equipo:</strong> ${escaparHtml(eq.notas)}</div>`
            : '';

        const timelineHtml = historial.length
            ? historial.map((item, idx) => {
                const numeroMano = historial.length - idx;
                const esActual = Number(item.activa) === 1;
                const tuvoInc = esCondicionIncidencia(item.condicion_devolucion);
                const dotCls = esActual ? 'dot-active' : (tuvoInc ? 'dot-incident' : 'dot-ok');

                const obsBloques = [];
                if (item.observaciones_ingreso) {
                    obsBloques.push(`<div><strong>Obs. entrega:</strong> ${escaparHtml(item.observaciones_ingreso)}</div>`);
                }
                if (item.observaciones_egreso) {
                    obsBloques.push(`<div><strong>Obs. devolución / incidente:</strong> ${escaparHtml(item.observaciones_egreso)}</div>`);
                }

                return `
                    <div class="trace-item ${tuvoInc ? 'has-incident' : ''}">
                        <div class="trace-rail">
                            <span class="trace-dot ${dotCls}"></span>
                            ${idx < historial.length - 1 ? '<span class="trace-line"></span>' : ''}
                        </div>
                        <div class="trace-card">
                            <div class="trace-card-head">
                                <div>
                                    <div class="trace-step-label">
                                        Custodio #${numeroMano} ${esActual ? '<span class="status-badge badge-blue" style="margin-left:6px;">En custodia actual</span>' : ''}
                                    </div>
                                    <div class="trace-person-name">${escaparHtml(item.colaborador_nombre || 'Sin nombre')}</div>
                                    <div class="cell-sub">${escaparHtml([item.colaborador_cedula, item.colaborador_cargo, item.colaborador_empresa].filter(Boolean).join(' · '))}</div>
                                </div>
                                <button type="button" class="btn btn-sm btn-outline btn-jump-colab" data-id="${item.colaborador_id}">
                                    <i class="fa-solid fa-user"></i> Ver colaborador
                                </button>
                            </div>

                            <div class="trace-meta-grid">
                                <div>
                                    <span class="trace-meta-label">Entrega</span>
                                    <div class="trace-meta-val">
                                        ${escaparHtml(formatearFechaActa(item.fecha_asignacion))}
                                        ${item.acta_ingreso_codigo ? `<code class="code-pill">${escaparHtml(item.acta_ingreso_codigo)}</code>` : ''}
                                    </div>
                                </div>
                                <div>
                                    <span class="trace-meta-label">Devolución</span>
                                    <div class="trace-meta-val">
                                        ${esActual
                                            ? '<span class="cell-sub">Aún en posesión</span>'
                                            : `${escaparHtml(formatearFechaActa(item.fecha_devolucion))} ${item.acta_egreso_codigo ? `<code class="code-pill">${escaparHtml(item.acta_egreso_codigo)}</code>` : ''}`}
                                    </div>
                                </div>
                                <div>
                                    <span class="trace-meta-label">Condición al devolver</span>
                                    <div class="trace-meta-val">
                                        ${esActual
                                            ? '<span class="cell-sub">Pendiente</span>'
                                            : renderBadgeCondicion(item.condicion_devolucion || 'Buen estado')}
                                    </div>
                                </div>
                                ${item.motivo_egreso ? `
                                <div>
                                    <span class="trace-meta-label">Motivo de egreso</span>
                                    <div class="trace-meta-val">${escaparHtml(item.motivo_egreso)}</div>
                                </div>` : ''}
                            </div>

                            ${obsBloques.length ? `<div class="trace-obs-box ${tuvoInc ? 'obs-incident' : ''}">${obsBloques.join('')}</div>` : ''}
                        </div>
                    </div>
                `;
            }).join('')
            : '<div class="equipos-vacio">Este equipo aún no ha sido asignado a ningún colaborador (0 manos).</div>';

        body.innerHTML = `
            <div class="trace-summary-grid">
                <div class="trace-stat-card">
                    <span class="trace-stat-label">Ha pasado por</span>
                    <div class="trace-stat-val">${totalManos} ${totalManos === 1 ? 'mano' : 'manos'}</div>
                    <span class="cell-sub">${custodiosUnicos} ${custodiosUnicos === 1 ? 'colaborador distinto' : 'colaboradores distintos'}</span>
                </div>
                <div class="trace-stat-card ${incidencias > 0 ? 'stat-alert' : 'stat-ok'}">
                    <span class="trace-stat-label">Inconvenientes de uso</span>
                    <div class="trace-stat-val">${incidencias} ${incidencias === 1 ? 'incidencia' : 'incidencias'}</div>
                    <span class="cell-sub">${incidencias > 0 ? 'Revisa los detalles resaltados abajo' : 'Todas las devoluciones en buen estado'}</span>
                </div>
                <div class="trace-stat-card">
                    <span class="trace-stat-label">Estado actual</span>
                    <div class="trace-stat-val" style="margin-top:4px;"><span class="status-badge ${clsEst}">${lblEst}</span></div>
                    <span class="cell-sub">Condición: ${escaparHtml(eq.condicion_actual || 'Buen estado')}</span>
                </div>
            </div>
            ${notasHtml}
            <h4 class="trace-section-title"><i class="fa-solid fa-timeline"></i> Historial cronológico de custodia</h4>
            <div class="trace-timeline">${timelineHtml}</div>
        `;

        body.querySelectorAll('.btn-jump-colab').forEach((btn) => {
            btn.addEventListener('click', () => abrirModalTrazaColaborador(Number(btn.dataset.id)));
        });
    } catch (err) {
        body.innerHTML = `<div class="td-empty">${escaparHtml(err.message)}</div>`;
    }
}

export async function abrirModalTrazaColaborador(colabId) {
    const modal = document.getElementById('modal-app');
    const title = document.getElementById('modal-app-title');
    const body = document.getElementById('modal-app-body');
    if (!modal || !title || !body) return;

    modal.classList.add('modal-wide');
    title.textContent = 'Traza del colaborador';
    body.innerHTML = '<div class="td-empty"><i class="fa-solid fa-spinner fa-spin"></i> Consultando historial de activos...</div>';
    modal.hidden = false;

    try {
        const col = await obtenerColaborador(colabId, true);
        const nombreFull = [col.nombre, col.apellido].filter(Boolean).join(' ');
        const historial = Array.isArray(col.historial_equipos) ? col.historial_equipos : [];
        const activos = historial.filter((h) => Number(h.activa) === 1).length;
        const totalHist = historial.length;
        const incidencias = Number(col.total_incidencias || 0);

        title.textContent = `Traza de activos · ${nombreFull}`;

        const timelineHtml = historial.length
            ? historial.map((item, idx) => {
                const esActual = Number(item.activa) === 1;
                const tuvoInc = esCondicionIncidencia(item.condicion_devolucion);
                const dotCls = esActual ? 'dot-active' : (tuvoInc ? 'dot-incident' : 'dot-ok');
                const manosEquipo = Number(item.total_manos_equipo || 1);

                const obsBloques = [];
                if (item.observaciones_ingreso) {
                    obsBloques.push(`<div><strong>Obs. entrega:</strong> ${escaparHtml(item.observaciones_ingreso)}</div>`);
                }
                if (item.observaciones_egreso) {
                    obsBloques.push(`<div><strong>Obs. devolución / incidente:</strong> ${escaparHtml(item.observaciones_egreso)}</div>`);
                }

                return `
                    <div class="trace-item ${tuvoInc ? 'has-incident' : ''}">
                        <div class="trace-rail">
                            <span class="trace-dot ${dotCls}"></span>
                            ${idx < historial.length - 1 ? '<span class="trace-line"></span>' : ''}
                        </div>
                        <div class="trace-card">
                            <div class="trace-card-head">
                                <div>
                                    <div class="trace-step-label">
                                        ${escaparHtml(item.tipo)}
                                        ${esActual ? '<span class="status-badge badge-blue" style="margin-left:6px;">Asignado actualmente</span>' : '<span class="status-badge badge-slate" style="margin-left:6px;">Devuelto</span>'}
                                        <span class="trace-chip chip-hands" style="margin-left:6px;"><i class="fa-solid fa-hands-holding"></i> Equipo con ${manosEquipo} ${manosEquipo === 1 ? 'mano' : 'manos'} en total</span>
                                    </div>
                                    <div class="trace-person-name">
                                        ${escaparHtml([item.marca, item.modelo].filter(Boolean).join(' ') || item.tipo)}
                                        ${item.serial ? `<code class="code-pill" style="margin-left:6px;">${escaparHtml(item.serial)}</code>` : ''}
                                    </div>
                                </div>
                                <button type="button" class="btn btn-sm btn-outline btn-jump-eq" data-id="${item.equipo_id}">
                                    <i class="fa-solid fa-route"></i> Ver traza del equipo
                                </button>
                            </div>

                            <div class="trace-meta-grid">
                                <div>
                                    <span class="trace-meta-label">Fecha entrega</span>
                                    <div class="trace-meta-val">
                                        ${escaparHtml(formatearFechaActa(item.fecha_asignacion))}
                                        ${item.acta_ingreso_codigo ? `<code class="code-pill">${escaparHtml(item.acta_ingreso_codigo)}</code>` : ''}
                                    </div>
                                </div>
                                <div>
                                    <span class="trace-meta-label">Fecha devolución</span>
                                    <div class="trace-meta-val">
                                        ${esActual
                                            ? '<span class="cell-sub">En uso actual</span>'
                                            : `${escaparHtml(formatearFechaActa(item.fecha_devolucion))} ${item.acta_egreso_codigo ? `<code class="code-pill">${escaparHtml(item.acta_egreso_codigo)}</code>` : ''}`}
                                    </div>
                                </div>
                                <div>
                                    <span class="trace-meta-label">Condición al devolver</span>
                                    <div class="trace-meta-val">
                                        ${esActual
                                            ? '<span class="cell-sub">En posesión</span>'
                                            : renderBadgeCondicion(item.condicion_devolucion || 'Buen estado')}
                                    </div>
                                </div>
                                ${item.motivo_egreso ? `
                                <div>
                                    <span class="trace-meta-label">Motivo de egreso</span>
                                    <div class="trace-meta-val">${escaparHtml(item.motivo_egreso)}</div>
                                </div>` : ''}
                            </div>

                            ${obsBloques.length ? `<div class="trace-obs-box ${tuvoInc ? 'obs-incident' : ''}">${obsBloques.join('')}</div>` : ''}
                        </div>
                    </div>
                `;
            }).join('')
            : '<div class="equipos-vacio">Este colaborador no registra asignaciones de equipos en su historial.</div>';

        body.innerHTML = `
            <div class="trace-summary-grid">
                <div class="trace-stat-card">
                    <span class="trace-stat-label">Equipos en custodia</span>
                    <div class="trace-stat-val">${activos} ${activos === 1 ? 'equipo' : 'equipos'}</div>
                    <span class="cell-sub">${escaparHtml([col.empresa_nombre, col.sede_nombre].filter(Boolean).join(' · ') || '—')}</span>
                </div>
                <div class="trace-stat-card">
                    <span class="trace-stat-label">Total histórico</span>
                    <div class="trace-stat-val">${totalHist} ${totalHist === 1 ? 'asignación' : 'asignaciones'}</div>
                    <span class="cell-sub">Estado: ${col.estado === 'activo' ? 'Colaborador activo' : 'Egresado'}</span>
                </div>
                <div class="trace-stat-card ${incidencias > 0 ? 'stat-alert' : 'stat-ok'}">
                    <span class="trace-stat-label">Inconvenientes reportados</span>
                    <div class="trace-stat-val">${incidencias} ${incidencias === 1 ? 'incidencia' : 'incidencias'}</div>
                    <span class="cell-sub">${incidencias > 0 ? 'Devoluciones con detalles o daños' : 'Historial de cuidado impecable'}</span>
                </div>
            </div>
            <h4 class="trace-section-title"><i class="fa-solid fa-laptop"></i> Equipos asignados y devueltos por este colaborador</h4>
            <div class="trace-timeline">${timelineHtml}</div>
        `;

        body.querySelectorAll('.btn-jump-eq').forEach((btn) => {
            btn.addEventListener('click', () => abrirModalTrazaEquipo(Number(btn.dataset.id)));
        });
    } catch (err) {
        body.innerHTML = `<div class="td-empty">${escaparHtml(err.message)}</div>`;
    }
}

export function abrirModalEquipo(equipo = null) {
    const modal = document.getElementById('modal-app');
    const title = document.getElementById('modal-app-title');
    const body = document.getElementById('modal-app-body');
    if (!modal || !title || !body) return;

    const { tiposEquipo, sedes, condicionesDevolucion } = obtenerCatalogosApp();
    const todasEmpresas = obtenerEmpresasConfiguradas(false);
    const empEqId = equipo?.empresa_id ? Number(equipo.empresa_id) : null;
    const empresas = todasEmpresas.filter((e) => Number(e.activa) !== 0 || Number(e.id) === empEqId);
    const sedeEqId = equipo?.sede_id ? Number(equipo.sede_id) : null;
    const sedesDisponibles = sedes.filter((s) => Number(s.activa) !== 0 || Number(s.id) === sedeEqId);
    const tipoEqActual = equipo?.tipo || tiposEquipo[0] || 'Laptop';
    const opcionesTipo = tiposEquipo.includes(tipoEqActual) ? tiposEquipo : [tipoEqActual, ...tiposEquipo];
    const estaAsignado = equipo?.estado === 'asignado';
    const condActual = equipo?.condicion_actual || 'Buen estado';
    const opcionesCond = condicionesDevolucion.includes(condActual)
        ? condicionesDevolucion
        : [condActual, ...condicionesDevolucion];

    title.textContent = equipo ? `Editar equipo · ${equipo.serial || equipo.tipo}` : 'Registrar equipo en inventario';
    modal.classList.remove('modal-wide');

    const avisoAsignado = estaAsignado
        ? `<div class="inline-notice-warn" style="margin-bottom:4px;">
            <span><i class="fa-solid fa-lock"></i> En custodia de <strong>${escaparHtml(equipo.asignado_a_nombre || 'colaborador activo')}</strong>. Para liberarlo o cambiar su estado, emite un Acta de Egreso o Cambio.</span>
           </div>`
        : '';

    const opcionesEstado = estaAsignado
        ? '<option value="asignado" selected>Asignado (gestionado por actas)</option>'
        : `
            <option value="disponible" ${(!equipo || equipo.estado === 'disponible') ? 'selected' : ''}>Disponible en stock</option>
            <option value="en_reparacion" ${equipo?.estado === 'en_reparacion' ? 'selected' : ''}>En reparación</option>
            <option value="baja" ${equipo?.estado === 'baja' ? 'selected' : ''}>Baja / Desincorporado</option>
          `;

    body.innerHTML = `
        <form id="form-modal-equipo" class="modal-form">
            <input type="hidden" name="id" value="${equipo ? equipo.id : ''}">
            ${avisoAsignado}
            <div class="grid-3">
                <div class="form-group">
                    <label for="eq-m-tipo">Tipo de equipo</label>
                    <select id="eq-m-tipo" name="tipo">
                        ${opcionesTipo.map((t) => `<option value="${escaparHtml(t)}" ${tipoEqActual === t ? 'selected' : ''}>${escaparHtml(t)}</option>`).join('')}
                    </select>
                </div>
                <div class="form-group">
                    <label for="eq-m-estado">Estado ${estaAsignado ? '<span class="label-optional">(bloqueado)</span>' : ''}</label>
                    <select id="eq-m-estado" name="estado" ${estaAsignado ? 'disabled class="is-locked-field"' : ''}>
                        ${opcionesEstado}
                    </select>
                    ${estaAsignado ? '<input type="hidden" name="estado" value="asignado">' : ''}
                </div>
                <div class="form-group">
                    <label for="eq-m-condicion">Condición física</label>
                    <select id="eq-m-condicion" name="condicion_actual">
                        ${opcionesCond.map((c) => `<option value="${escaparHtml(c)}" ${condActual === c ? 'selected' : ''}>${escaparHtml(c)}</option>`).join('')}
                    </select>
                </div>
            </div>
            <div class="grid-3">
                <div class="form-group">
                    <label for="eq-m-marca">Marca <span class="required-mark">*</span></label>
                    <input type="text" id="eq-m-marca" name="marca" maxlength="100" value="${escaparHtml(equipo?.marca || '')}" placeholder="Ej: Lenovo">
                </div>
                <div class="form-group">
                    <label for="eq-m-modelo">Modelo <span class="required-mark">*</span></label>
                    <input type="text" id="eq-m-modelo" name="modelo" maxlength="120" value="${escaparHtml(equipo?.modelo || '')}" placeholder="Ej: ThinkPad T14">
                </div>
                <div class="form-group">
                    <label for="eq-m-serial">Serial <span class="required-mark">*</span></label>
                    <input type="text" id="eq-m-serial" name="serial" maxlength="120" value="${escaparHtml(equipo?.serial || '')}" placeholder="Ej: PF42K9X1">
                </div>
            </div>
            <div class="grid-2">
                <div class="form-group">
                    <label for="eq-m-emp">Empresa propietaria</label>
                    <select id="eq-m-emp" name="empresa_id">
                        <option value="">Sin especificar</option>
                        ${empresas.map((e) => `<option value="${e.id}" ${Number(equipo?.empresa_id) === Number(e.id) ? 'selected' : ''}>${escaparHtml(e.nombre)}${Number(e.activa) === 0 ? ' (Inactiva)' : ''}</option>`).join('')}
                    </select>
                </div>
                <div class="form-group">
                    <label for="eq-m-sede">Sede</label>
                    <select id="eq-m-sede" name="sede_id">
                        <option value="">Sin especificar</option>
                        ${sedesDisponibles.map((s) => `<option value="${s.id}" ${Number(equipo?.sede_id) === Number(s.id) ? 'selected' : ''}>${escaparHtml(s.nombre)}${Number(s.activa) === 0 ? ' (Inactiva)' : ''}</option>`).join('')}
                    </select>
                </div>
            </div>
            <div class="form-group">
                <label for="eq-m-notas" id="eq-m-notas-label">Notas / Incidencias técnicas <span class="label-optional">(obligatorio para Reparación o Baja)</span></label>
                <textarea id="eq-m-notas" name="notas" rows="2" maxlength="1000" placeholder="Observaciones técnicas, detalles físicos, motivo de reparación o desincorporación...">${escaparHtml(equipo?.notas || '')}</textarea>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-outline btn-auto" data-close-modal>Cancelar</button>
                <button type="submit" class="btn btn-primary-sm btn-auto">
                    <i class="fa-solid fa-floppy-disk"></i> Guardar equipo
                </button>
            </div>
        </form>
    `;

    modal.hidden = false;

    const inpSerial = body.querySelector('#eq-m-serial');
    inpSerial?.addEventListener('input', (e) => {
        if (e.target.readOnly) return;
        const v = e.target.value.replace(/\s+/g, '').toUpperCase();
        if (e.target.value !== v) e.target.value = v;
    });

    body.querySelector('#form-modal-equipo')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const btn = form.querySelector('button[type="submit"]');
        const fd = new FormData(form);
        const payload = Object.fromEntries(fd.entries());
        btn.disabled = true;
        try {
            await guardarEquipo(payload);
            modal.hidden = true;
            mostrarToast(equipo ? 'Equipo actualizado.' : 'Equipo registrado en inventario.', 'success');
            await onInventarioCambioCb();
            await cargarTablaEquipos();
        } catch (err) {
            mostrarToast(err.message, 'error');
        } finally {
            btn.disabled = false;
        }
    });
}

// ============================================================================
// Modal Egreso Rápido (Colaboradores con 0 equipos activos en custodia)
// ============================================================================

function abrirModalEgresoRapido(col) {
    const modal = document.getElementById('modal-app');
    const title = document.getElementById('modal-app-title');
    const body = document.getElementById('modal-app-body');
    if (!modal || !title || !body) return;

    const nombreFull = [col.nombre, col.apellido].filter(Boolean).join(' ');
    const totalHist = Number(col.total_equipos_historicos || 0);
    const historialMsg = totalHist > 0
        ? `Tuvo ${totalHist} ${totalHist === 1 ? 'equipo asignado' : 'equipos asignados'} anteriormente y ya fueron devueltos en su totalidad.`
        : 'Este colaborador no tiene ni ha tenido equipos asignados en custodia.';

    modal.classList.remove('modal-wide');
    title.textContent = `Egreso rápido · ${nombreFull}`;

    body.innerHTML = `
        <form id="form-modal-egreso-rapido" class="modal-form">
            <div class="inline-notice-info" style="margin-bottom:0;">
                <span><i class="fa-solid fa-circle-check"></i> <strong>0 equipos activos en custodia.</strong> ${escaparHtml(historialMsg)} Puedes marcarlo como <strong>Egresado</strong> al instante o emitir un Acta de Egreso en PDF si necesitas constancia de baja de accesos.</span>
            </div>

            <div class="swap-section-box">
                <div class="grid-2">
                    <div>
                        <span class="trace-meta-label">Colaborador</span>
                        <div class="trace-meta-val">${escaparHtml(nombreFull)}</div>
                        <div class="cell-sub">${escaparHtml(col.cedula || col.tipo)} · ${escaparHtml(col.cargo || 'Sin cargo')}</div>
                    </div>
                    <div>
                        <span class="trace-meta-label">Empresa / Sede</span>
                        <div class="trace-meta-val">${escaparHtml(col.empresa_nombre || '—')}</div>
                        <div class="cell-sub">${escaparHtml(col.sede_nombre || '—')}</div>
                    </div>
                </div>
            </div>

            <div class="form-group">
                <label for="egr-rap-fecha">Fecha de egreso <span class="required-mark">*</span></label>
                <input type="date" id="egr-rap-fecha" name="fecha_egreso" value="${obtenerFechaLocalIso()}" required>
            </div>

            <div class="modal-footer" style="justify-content:space-between;flex-wrap:wrap;gap:8px;">
                <button type="button" id="btn-egr-rap-ir-acta" class="btn btn-outline btn-auto" title="Abrir Acta de Egreso formal para descargar PDF">
                    <i class="fa-regular fa-file-pdf"></i> Emitir Acta PDF
                </button>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" class="btn btn-outline btn-auto" data-close-modal>Cancelar</button>
                    <button type="submit" class="btn btn-primary-sm btn-auto" style="background:#e11d48;border-color:#e11d48;">
                        <i class="fa-solid fa-user-xmark"></i> Confirmar Egreso
                    </button>
                </div>
            </div>
        </form>
    `;

    modal.hidden = false;

    body.querySelector('#btn-egr-rap-ir-acta')?.addEventListener('click', () => {
        modal.hidden = true;
        onIniciarEgresoCb(col);
    });

    body.querySelector('#form-modal-egreso-rapido')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = e.currentTarget.querySelector('button[type="submit"]');
        const fechaEgreso = body.querySelector('#egr-rap-fecha')?.value || obtenerFechaLocalIso();
        btn.disabled = true;
        try {
            await egresarColaboradorSinEquipos({ id: Number(col.id), fecha_egreso: fechaEgreso });
            modal.hidden = true;
            mostrarToast(`${nombreFull} fue marcado como Egresado (${formatearFechaActa(fechaEgreso)}).`, 'success', 4800);
            await onInventarioCambioCb();
            await cargarTablaColaboradores();
        } catch (err) {
            mostrarToast(err.message, 'error', 5200);
        } finally {
            btn.disabled = false;
        }
    });
}

// ============================================================================
// Modal Crear / Editar Colaborador (Sin requerir equipos ni correo corporativo)
// ============================================================================

export async function abrirModalColaborador(col = null) {
    const modal = document.getElementById('modal-app');
    const title = document.getElementById('modal-app-title');
    const body = document.getElementById('modal-app-body');
    if (!modal || !title || !body) return;

    const esNuevo = !col;
    const { sedes } = obtenerCatalogosApp();
    const empresaInicialId = col?.empresa_id ? Number(col.empresa_id) : null;
    const empresas = obtenerEmpresasConfiguradas(false).filter((e) => Number(e.activa) !== 0 || Number(e.id) === empresaInicialId);
    let tipoActual = col?.tipo === 'Area' ? 'Area' : 'Persona';
    const equiposActivos = !esNuevo && Array.isArray(col.equipos_asignados) ? col.equipos_asignados.length : 0;
    const tieneHistorial = !esNuevo && (Number(col.total_actas || 0) > 0 || Number(col.total_equipos_historicos || 0) > 0);
    const cedulaBloqueada = tieneHistorial && Boolean(String(col?.cedula || '').trim());
    const estadoBloqueado = equiposActivos > 0;
    const { prefijo, numero } = dividirCedulaVE(col?.cedula || '');

    if (comboboxSupervisorModal) {
        comboboxSupervisorModal.destruir();
        comboboxSupervisorModal = null;
    }

    let supSeleccionado = {
        id: col?.supervisor_id ? Number(col.supervisor_id) : null,
        nombre: String(col?.supervisor || '').trim()
    };

    const sedeInicialId = col?.sede_id ? Number(col.sede_id) : null;
    const sedesIniciales = empresaInicialId
        ? obtenerSedesParaEmpresa(empresaInicialId)
        : sedes.filter((s) => Number(s.activa) !== 0 || Number(s.id) === sedeInicialId);
    const listaSedesRender = sedeInicialId && !sedesIniciales.some((s) => Number(s.id) === sedeInicialId)
        ? [...sedesIniciales, ...sedes.filter((s) => Number(s.id) === sedeInicialId)]
        : sedesIniciales;

    const esPersonaInicial = tipoActual !== 'Area';
    modal.classList.remove('modal-wide');
    title.textContent = esNuevo
        ? 'Registrar nuevo colaborador'
        : `Editar colaborador · ${[col.nombre, col.apellido].filter(Boolean).join(' ')}`;

    const avisoSuperior = esNuevo
        ? `<div class="inline-notice-info" style="margin-bottom:0;">
            <span><i class="fa-solid fa-circle-info"></i> Puedes registrar el colaborador <strong>sin equipos asignados ni correo corporativo</strong>. Ambos datos son opcionales y podrás agregarlos después desde aquí o desde Generar Acta.</span>
           </div>`
        : (estadoBloqueado
            ? `<div class="inline-notice-warn" style="margin-bottom:0;">
                <span><i class="fa-solid fa-lock"></i> Posee <strong>${equiposActivos} ${equiposActivos === 1 ? 'equipo activo' : 'equipos activos'}</strong> en custodia: para egresarlo utiliza el botón <strong>Egreso</strong> y registra la devolución. Puedes actualizar libremente cargo, supervisor, empresa, sede y correo.</span>
               </div>`
            : (tieneHistorial
                ? `<div class="inline-notice-info" style="margin-bottom:0;">
                    <span><i class="fa-solid fa-circle-info"></i> La cédula está protegida por trazabilidad, pero al no tener equipos activos en custodia puedes cambiar su estado a <strong>Egresado</strong> o <strong>Activo</strong> directamente aquí.</span>
                   </div>`
                : ''));

    body.innerHTML = `
        <form id="form-modal-colab" class="modal-form" novalidate>
            <input type="hidden" name="id" value="${col ? col.id : ''}">
            ${!esNuevo ? `<input type="hidden" name="tipo" value="${escaparHtml(tipoActual)}">` : ''}
            ${estadoBloqueado ? `<input type="hidden" name="estado" value="${escaparHtml(col.estado || 'activo')}">` : ''}

            ${avisoSuperior}

            ${esNuevo ? `
            <div class="form-group">
                <label for="col-m-tipo">Tipo de registro</label>
                <select id="col-m-tipo" name="tipo">
                    <option value="Persona" selected>Persona</option>
                    <option value="Area">Área / Departamento</option>
                </select>
            </div>` : ''}

            <div class="grid-2">
                <div class="form-group">
                    <label for="col-m-nombre" id="col-m-lbl-nombre">${esPersonaInicial ? 'Nombre' : 'Nombre del área'} <span class="required-mark">*</span></label>
                    <input type="text" id="col-m-nombre" name="nombre" maxlength="120" required value="${escaparHtml(col?.nombre || '')}" placeholder="${esPersonaInicial ? 'Ej: María José' : 'Ej: Recepción / Operaciones'}">
                </div>
                <div class="form-group" id="col-m-wrap-apellido" ${esPersonaInicial ? '' : 'hidden'}>
                    <label for="col-m-apellido">Apellido <span class="required-mark">*</span></label>
                    <input type="text" id="col-m-apellido" name="apellido" maxlength="120" ${esPersonaInicial ? 'required' : ''} value="${escaparHtml(col?.apellido || '')}" placeholder="Ej: Pérez Gómez">
                </div>
            </div>

            <div id="col-m-wrap-persona-extra" ${esPersonaInicial ? '' : 'hidden'} style="display:flex;flex-direction:column;gap:14px;">
                <div class="grid-2">
                    <div class="form-group">
                        <label for="col-m-ced-num">Cédula ${cedulaBloqueada ? '<span class="label-optional">(bloqueada)</span>' : '<span class="label-optional">(opcional)</span>'}</label>
                        <div class="cedula-input-group">
                            <select id="col-m-ced-pref" class="cedula-prefix-select${cedulaBloqueada ? ' is-locked-field' : ''}" ${cedulaBloqueada ? 'disabled' : ''}>
                                <option value="V" ${prefijo !== 'E' ? 'selected' : ''}>V-</option>
                                <option value="E" ${prefijo === 'E' ? 'selected' : ''}>E-</option>
                            </select>
                            <input type="text" id="col-m-ced-num" inputmode="numeric" maxlength="10" value="${escaparHtml(numero)}" placeholder="12345678" ${cedulaBloqueada ? 'readonly class="is-locked-field"' : ''}>
                        </div>
                    </div>
                    <div class="form-group">
                        <label for="col-m-cargo">Cargo <span class="label-optional">(opcional)</span></label>
                        <input type="text" id="col-m-cargo" name="cargo" maxlength="120" value="${escaparHtml(col?.cargo || '')}" placeholder="Ej: Coordinador de Operaciones">
                    </div>
                </div>
                <div class="form-group">
                    <label for="col-m-sup-input">Supervisor directo <span class="label-optional">(de BD · opcional)</span></label>
                    <input type="hidden" id="col-m-sup-id" name="supervisor_id" value="${supSeleccionado.id || ''}">
                    <div class="supervisor-picker-wrap" id="col-m-sup-wrap">
                        <div id="col-m-sup-chip" class="supervisor-selected-chip" ${supSeleccionado.id ? '' : 'hidden'}>
                            <span class="sup-chip-label">
                                <i class="fa-solid fa-user-tie" aria-hidden="true"></i>
                                <span id="col-m-sup-chip-text">${escaparHtml(supSeleccionado.nombre)}</span>
                            </span>
                            <button type="button" id="col-m-sup-clear" class="sup-chip-clear" title="Quitar supervisor seleccionado" aria-label="Quitar supervisor seleccionado">
                                <i class="fa-solid fa-xmark" aria-hidden="true"></i>
                            </button>
                        </div>
                        <div class="search-input-box" id="col-m-sup-search-box" ${supSeleccionado.id ? 'hidden' : ''}>
                            <i class="fa-solid fa-magnifying-glass search-ico" aria-hidden="true"></i>
                            <input type="text" id="col-m-sup-input" maxlength="120" autocomplete="off" placeholder="Buscar por nombre, apellido, cargo o empresa...">
                        </div>
                        <div id="col-m-sup-dropdown" class="autocomplete-dropdown supervisor-dropdown" hidden></div>
                    </div>
                </div>
            </div>

            <div class="grid-2">
                <div class="form-group">
                    <label for="col-m-emp">Empresa</label>
                    <select id="col-m-emp" name="empresa_id">
                        <option value="">Sin especificar</option>
                        ${empresas.map((e) => `<option value="${e.id}" ${empresaInicialId === Number(e.id) ? 'selected' : ''}>${escaparHtml(e.nombre)}${Number(e.activa) === 0 ? ' (Inactiva)' : ''}</option>`).join('')}
                    </select>
                </div>
                <div class="form-group">
                    <label for="col-m-sede">Sede</label>
                    <select id="col-m-sede" name="sede_id">
                        <option value="">Sin especificar</option>
                        ${listaSedesRender.map((s) => `<option value="${s.id}" ${sedeInicialId === Number(s.id) ? 'selected' : ''}>${escaparHtml(s.nombre)}</option>`).join('')}
                    </select>
                </div>
            </div>

            <div class="grid-2">
                <div class="form-group">
                    <label for="col-m-correo">Correo corporativo <span class="label-optional">(opcional)</span></label>
                    <input type="text" id="col-m-correo" name="correo_corporativo" maxlength="160" value="${escaparHtml(col?.correo_corporativo || '')}" placeholder="Dejar vacío si no posee correo">
                </div>
                <div class="form-group">
                    <label for="col-m-estado">Estado ${estadoBloqueado ? '<span class="label-optional">(con equipos activos)</span>' : ''}</label>
                    <select id="col-m-estado" name="estado" ${estadoBloqueado ? 'disabled class="is-locked-field"' : ''}>
                        <option value="activo" ${col?.estado !== 'egresado' ? 'selected' : ''}>Activo</option>
                        <option value="egresado" ${col?.estado === 'egresado' ? 'selected' : ''}>Egresado</option>
                    </select>
                </div>
            </div>

            <div class="grid-2">
                <div class="form-group">
                    <label for="col-m-fecha-ingreso">Fecha de ingreso <span class="label-optional">(opcional)</span></label>
                    <input type="date" id="col-m-fecha-ingreso" name="fecha_ingreso" value="${escaparHtml(col?.fecha_ingreso || (esNuevo ? obtenerFechaLocalIso() : ''))}">
                </div>
                <div class="form-group" id="col-m-wrap-fecha-egreso" ${col?.estado === 'egresado' ? '' : 'hidden'}>
                    <label for="col-m-fecha-egreso">Fecha de egreso</label>
                    <input type="date" id="col-m-fecha-egreso" name="fecha_egreso" value="${escaparHtml(col?.fecha_egreso || obtenerFechaLocalIso())}">
                </div>
            </div>

            <div class="modal-footer">
                <button type="button" class="btn btn-outline btn-auto" data-close-modal>Cancelar</button>
                <button type="submit" class="btn btn-primary-sm btn-auto">
                    <i class="fa-solid fa-floppy-disk"></i> ${esNuevo ? 'Registrar colaborador' : 'Guardar cambios'}
                </button>
            </div>
        </form>
    `;

    modal.hidden = false;

    const selTipo = body.querySelector('#col-m-tipo');
    const lblNombre = body.querySelector('#col-m-lbl-nombre');
    const inpNombre = body.querySelector('#col-m-nombre');
    const wrapApellido = body.querySelector('#col-m-wrap-apellido');
    const inpApellido = body.querySelector('#col-m-apellido');
    const wrapPersonaExtra = body.querySelector('#col-m-wrap-persona-extra');

    selTipo?.addEventListener('change', (e) => {
        tipoActual = e.target.value === 'Area' ? 'Area' : 'Persona';
        const esPer = tipoActual === 'Persona';
        if (lblNombre) {
            lblNombre.innerHTML = `${esPer ? 'Nombre' : 'Nombre del área'} <span class="required-mark">*</span>`;
        }
        if (inpNombre) {
            inpNombre.placeholder = esPer ? 'Ej: María José' : 'Ej: Recepción / Operaciones';
        }
        if (wrapApellido) wrapApellido.hidden = !esPer;
        if (inpApellido) inpApellido.required = esPer;
        if (wrapPersonaExtra) wrapPersonaExtra.hidden = !esPer;
    });

    const selEmp = body.querySelector('#col-m-emp');
    const selSede = body.querySelector('#col-m-sede');
    selEmp?.addEventListener('change', (e) => {
        if (!selSede) return;
        const empId = e.target.value ? Number(e.target.value) : null;
        const prevSede = selSede.value;
        const filtradas = empId
            ? obtenerSedesParaEmpresa(empId)
            : sedes.filter((s) => Number(s.activa) !== 0);
        selSede.innerHTML = '<option value="">Sin especificar</option>' + filtradas.map(
            (s) => `<option value="${s.id}" ${String(s.id) === String(prevSede) ? 'selected' : ''}>${escaparHtml(s.nombre)}</option>`
        ).join('');
    });

    const inpNum = body.querySelector('#col-m-ced-num');
    inpNum?.addEventListener('input', (e) => {
        if (e.target.readOnly) return;
        const limpio = e.target.value.replace(/\D/g, '').slice(0, 10);
        if (e.target.value !== limpio) e.target.value = limpio;
    });

    const selEstado = body.querySelector('#col-m-estado');
    const wrapFechaEgr = body.querySelector('#col-m-wrap-fecha-egreso');
    selEstado?.addEventListener('change', (e) => {
        if (wrapFechaEgr) wrapFechaEgr.hidden = e.target.value !== 'egresado';
    });

    // Combobox inteligente de Supervisor Directo (orden independiente + sin acentos)
    const inpSupHiddenId = body.querySelector('#col-m-sup-id');
    comboboxSupervisorModal = crearComboboxSupervisor({
        wrapEl: body.querySelector('#col-m-sup-wrap'),
        inputEl: body.querySelector('#col-m-sup-input'),
        dropdownEl: body.querySelector('#col-m-sup-dropdown'),
        chipEl: body.querySelector('#col-m-sup-chip'),
        chipTextEl: body.querySelector('#col-m-sup-chip-text'),
        searchBoxEl: body.querySelector('#col-m-sup-search-box'),
        btnClearEl: body.querySelector('#col-m-sup-clear'),
        getExcluirId: () => col?.id || null,
        getSeleccionActual: () => supSeleccionado,
        onSelect: ({ id, nombre }) => {
            supSeleccionado = { id, nombre };
            if (inpSupHiddenId) inpSupHiddenId.value = String(id);
        },
        onClear: () => {
            supSeleccionado = { id: null, nombre: '' };
            if (inpSupHiddenId) inpSupHiddenId.value = '';
        }
    });

    body.querySelector('#form-modal-colab')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const btn = form.querySelector('button[type="submit"]');
        const fd = new FormData(form);
        const payload = Object.fromEntries(fd.entries());
        const esPersonaEnvio = (payload.tipo || tipoActual) !== 'Area';

        const nombreTrim = String(payload.nombre || '').trim();
        if (!nombreTrim) {
            mostrarToast(esPersonaEnvio ? 'Ingresa el nombre del colaborador.' : 'Ingresa el nombre del área.', 'error');
            body.querySelector('#col-m-nombre')?.focus();
            return;
        }
        payload.nombre = nombreTrim;

        if (esPersonaEnvio) {
            const apellidoTrim = String(payload.apellido || '').trim();
            if (!apellidoTrim) {
                mostrarToast('Ingresa el apellido del colaborador.', 'error');
                body.querySelector('#col-m-apellido')?.focus();
                return;
            }
            payload.apellido = apellidoTrim;

            const p = body.querySelector('#col-m-ced-pref')?.value || 'V';
            const n = String(body.querySelector('#col-m-ced-num')?.value || '').trim();
            if (!cedulaBloqueada && n !== '' && !/^\d{6,10}$/.test(n)) {
                mostrarToast('La cédula debe tener entre 6 y 10 dígitos numéricos (o déjala vacía).', 'error');
                body.querySelector('#col-m-ced-num')?.focus();
                return;
            }
            payload.cedula = cedulaBloqueada ? col.cedula : combinarCedulaVE(p, n);
        } else {
            payload.apellido = '';
            payload.cedula = '';
            payload.cargo = '';
            payload.supervisor_id = '';
        }

        const correoTrim = String(payload.correo_corporativo || '').trim().toLowerCase();
        if (correoTrim && !esCorreoValido(correoTrim)) {
            mostrarToast('El formato del correo corporativo no es válido (ej: usuario@empresa.com).', 'error');
            body.querySelector('#col-m-correo')?.focus();
            return;
        }
        payload.correo_corporativo = correoTrim || null;

        if (payload.estado !== 'egresado') {
            delete payload.fecha_egreso;
        }

        btn.disabled = true;
        try {
            await guardarColaborador(payload);
            invalidarCacheSupervisores();
            if (comboboxSupervisorModal) {
                comboboxSupervisorModal.destruir();
                comboboxSupervisorModal = null;
            }
            modal.hidden = true;
            mostrarToast(
                esNuevo
                    ? 'Colaborador registrado correctamente.'
                    : 'Datos del colaborador actualizados correctamente.',
                'success'
            );
            await onInventarioCambioCb();
            await cargarTablaColaboradores();
        } catch (err) {
            mostrarToast(err.message, 'error');
        } finally {
            btn.disabled = false;
        }
    });
}

function abrirModalEditarColaborador(col) {
    return abrirModalColaborador(col);
}

// ============================================================================
// Modal Cambio / Reemplazo de Equipo (Devuelve viejo + Entrega nuevo, sigue activo)
// ============================================================================

async function abrirModalReemplazoEquipo(col) {
    const modal = document.getElementById('modal-app');
    const title = document.getElementById('modal-app-title');
    const body = document.getElementById('modal-app-body');
    if (!modal || !title || !body) return;

    const equiposAsignados = Array.isArray(col.equipos_asignados) ? col.equipos_asignados : [];
    if (!equiposAsignados.length) {
        mostrarToast('Este colaborador no tiene equipos asignados para reemplazar.', 'info');
        return;
    }

    const { condicionesDevolucion, tiposEquipo } = obtenerCatalogosApp();
    const responsables = obtenerResponsablesActivos();
    const respDef = obtenerResponsablePorDefecto();
    const nombreFull = [col.nombre, col.apellido].filter(Boolean).join(' ');

    modal.classList.add('modal-wide');
    title.textContent = `Cambio / Reemplazo de equipo · ${nombreFull}`;
    body.innerHTML = '<div class="td-empty"><i class="fa-solid fa-spinner fa-spin"></i> Cargando stock disponible...</div>';
    modal.hidden = false;

    let stockDisponible = [];
    try {
        stockDisponible = await listarEquipos({ estado: 'disponible' });
    } catch {
        stockDisponible = [];
    }

    const empColId = Number(col.empresa_id || 0);
    const idsParaguasCol = new Set(obtenerParaguasParaEmpresa(empColId).map((p) => Number(p.id)));
    stockDisponible.sort((a, b) => {
        const prio = (eq) => {
            const eid = Number(eq.empresa_id || 0);
            if (empColId && eid === empColId) return 0;
            if (idsParaguasCol.has(eid)) return 1;
            return 2;
        };
        return prio(a) - prio(b);
    });

    const tieneStock = stockDisponible.length > 0;

    body.innerHTML = `
        <form id="form-modal-reemplazo" class="modal-form">
            <div class="inline-notice-info" style="margin-bottom:0;">
                <span><i class="fa-solid fa-arrows-rotate"></i> <strong>${escaparHtml(nombreFull)}</strong> seguirá en estado <strong>Activo</strong>. Se emitirá automáticamente un Acta de Cambio unificada (<code>CAM-...</code>) en una sola operación.</span>
            </div>

            <div class="swap-section-box">
                <h4><i class="fa-solid fa-arrow-rotate-left"></i> 1. Equipo que devuelve el colaborador</h4>
                <div class="grid-2">
                    <div class="form-group">
                        <label for="sw-viejo">Equipo actual a devolver <span class="required-mark">*</span></label>
                        <select id="sw-viejo" required>
                            ${equiposAsignados.map((eq) => `<option value="${eq.asignacion_id}">${escaparHtml(eq.tipo)} · ${escaparHtml([eq.marca, eq.modelo].filter(Boolean).join(' '))} (${escaparHtml(eq.serial || 'Sin serial')})</option>`).join('')}
                        </select>
                    </div>
                    <div class="form-group">
                        <label for="sw-cond">Condición en la que se recibe <span class="required-mark">*</span></label>
                        <select id="sw-cond" required>
                            ${condicionesDevolucion.map((c) => `<option value="${escaparHtml(c)}">${escaparHtml(c)}</option>`).join('')}
                        </select>
                    </div>
                </div>
            </div>

            <div class="swap-section-box">
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
                    <h4 style="margin:0;"><i class="fa-solid fa-laptop-medical"></i> 2. Nuevo equipo de reemplazo que recibe</h4>
                    <div class="mini-segmented">
                        <button type="button" class="mini-seg-btn ${tieneStock ? 'active' : ''}" data-sw-src="stock" ${!tieneStock ? 'disabled' : ''}>Del inventario (${stockDisponible.length})</button>
                        <button type="button" class="mini-seg-btn ${!tieneStock ? 'active' : ''}" data-sw-src="nuevo">Registrar nuevo</button>
                    </div>
                </div>

                <div id="sw-panel-stock" ${!tieneStock ? 'hidden' : ''}>
                    <div class="form-group">
                        <label for="sw-stock-select">Equipo disponible en stock <span class="required-mark">*</span></label>
                        <input type="text" id="sw-stock-filtro" autocomplete="off" placeholder="Filtrar stock por serial, marca, modelo o tipo..." style="margin-bottom:6px;min-height:36px;font-size:0.84rem;">
                        <select id="sw-stock-select">
                            ${stockDisponible.map((eq) => `<option value="${eq.id}">${escaparHtml(eq.tipo)} · ${escaparHtml([eq.marca, eq.modelo].filter(Boolean).join(' '))} — Serial: ${escaparHtml(eq.serial || 'N/A')}</option>`).join('')}
                        </select>
                    </div>
                </div>

                <div id="sw-panel-nuevo" ${tieneStock ? 'hidden' : ''}>
                    <div class="grid-4-clean">
                        <div class="form-group">
                            <label for="sw-n-tipo">Tipo</label>
                            <select id="sw-n-tipo">
                                ${tiposEquipo.map((t) => `<option value="${escaparHtml(t)}">${escaparHtml(t)}</option>`).join('')}
                            </select>
                        </div>
                        <div class="form-group">
                            <label for="sw-n-marca">Marca <span class="required-mark">*</span></label>
                            <input type="text" id="sw-n-marca" maxlength="100" placeholder="Ej: Lenovo">
                        </div>
                        <div class="form-group">
                            <label for="sw-n-modelo">Modelo <span class="required-mark">*</span></label>
                            <input type="text" id="sw-n-modelo" maxlength="120" placeholder="Ej: ThinkPad T14">
                        </div>
                        <div class="form-group">
                            <label for="sw-n-serial">Serial <span class="required-mark">*</span></label>
                            <input type="text" id="sw-n-serial" maxlength="120" placeholder="Ej: PF42K9X1">
                        </div>
                    </div>
                </div>
            </div>

            <div class="grid-2">
                <div class="form-group">
                    <label for="sw-fecha">Fecha del cambio</label>
                    <input type="date" id="sw-fecha" value="${obtenerFechaLocalIso()}" required>
                </div>
                <div class="form-group">
                    <label for="sw-resp">Responsable TI</label>
                    <select id="sw-resp">
                        ${responsables.map((r) => `<option value="${r.id}" ${respDef && Number(respDef.id) === Number(r.id) ? 'selected' : ''}>${escaparHtml(r.nombre)}</option>`).join('')}
                    </select>
                </div>
            </div>

            <div class="form-group" id="sw-wrap-obs">
                <label for="sw-obs" id="sw-lbl-obs">Observaciones <span class="label-optional">(obligatorio si el equipo devuelto tiene detalles o daño)</span></label>
                <textarea id="sw-obs" rows="2" maxlength="1000" placeholder="Motivo del cambio, fallas detectadas en el equipo anterior o accesorios incluidos..."></textarea>
            </div>

            <div class="modal-footer">
                <button type="button" class="btn btn-outline btn-auto" data-close-modal>Cancelar</button>
                <button type="submit" class="btn btn-primary-sm btn-auto">
                    <i class="fa-solid fa-arrows-rotate"></i> Confirmar cambio y emitir acta
                </button>
            </div>
        </form>
    `;

    let fuenteNuevo = tieneStock ? 'stock' : 'nuevo';
    body.querySelectorAll('[data-sw-src]').forEach((btn) => {
        btn.addEventListener('click', () => {
            fuenteNuevo = btn.dataset.swSrc;
            body.querySelectorAll('[data-sw-src]').forEach((b) => b.classList.toggle('active', b === btn));
            body.querySelector('#sw-panel-stock').hidden = fuenteNuevo !== 'stock';
            body.querySelector('#sw-panel-nuevo').hidden = fuenteNuevo !== 'nuevo';
        });
    });

    body.querySelector('#sw-stock-filtro')?.addEventListener('input', (e) => {
        const sel = body.querySelector('#sw-stock-select');
        if (!sel) return;
        const tokens = normalizarTextoBusqueda(e.target.value).split(' ').filter(Boolean);
        const filtrados = stockDisponible.filter((eq) => {
            if (!tokens.length) return true;
            const txt = normalizarTextoBusqueda(`${eq.tipo || ''} ${eq.marca || ''} ${eq.modelo || ''} ${eq.serial || ''} ${eq.empresa_nombre || ''} ${eq.sede_nombre || ''}`);
            return tokens.every((t) => txt.includes(t));
        });
        sel.innerHTML = filtrados.length
            ? filtrados.map((eq) => `<option value="${eq.id}">${escaparHtml(eq.tipo)} · ${escaparHtml([eq.marca, eq.modelo].filter(Boolean).join(' '))} — Serial: ${escaparHtml(eq.serial || 'N/A')}</option>`).join('')
            : '<option value="">Sin coincidencias en stock disponible</option>';
    });

    body.querySelector('#sw-n-serial')?.addEventListener('input', (e) => {
        const v = e.target.value.replace(/\s+/g, '').toUpperCase();
        if (e.target.value !== v) e.target.value = v;
    });

    body.querySelector('#sw-cond')?.addEventListener('change', (e) => {
        const esInc = esCondicionIncidencia(e.target.value);
        body.querySelector('#sw-wrap-obs')?.classList.toggle('obs-required-alert', esInc);
    });

    body.querySelector('#form-modal-reemplazo')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = e.currentTarget.querySelector('button[type="submit"]');
        const respSel = body.querySelector('#sw-resp');
        const respId = respSel?.value ? Number(respSel.value) : null;
        const respObj = responsables.find((r) => Number(r.id) === respId);

        const stockSelId = Number(body.querySelector('#sw-stock-select')?.value || 0);
        if (fuenteNuevo === 'stock' && stockSelId <= 0) {
            mostrarToast('Selecciona un equipo disponible del inventario (o cambia a "Registrar nuevo").', 'error');
            return;
        }
        const equipoNuevo = fuenteNuevo === 'stock'
            ? { equipoDbId: stockSelId }
            : {
                tipo: body.querySelector('#sw-n-tipo').value,
                marca: body.querySelector('#sw-n-marca').value.trim(),
                modelo: body.querySelector('#sw-n-modelo').value.trim(),
                serie: body.querySelector('#sw-n-serial').value.trim().toUpperCase()
            };

        btn.disabled = true;
        try {
            const res = await registrarReemplazoEquipo({
                colaboradorId: col.id,
                asignacionViejaId: Number(body.querySelector('#sw-viejo').value),
                condicionDevolucion: body.querySelector('#sw-cond').value,
                fecha: body.querySelector('#sw-fecha').value,
                responsableTiId: respId,
                responsableTi: respObj?.nombre || 'Sistema IT',
                observaciones: body.querySelector('#sw-obs').value.trim(),
                equipoNuevo
            });
            modal.hidden = true;
            const codigoGenerado = res.codigo_acta || res.codigo_cambio || '';
            mostrarToast(`Cambio completado: Acta ${codigoGenerado} registrada en el historial.`, 'success', 5500);
            await onInventarioCambioCb();
            await cargarTablaColaboradores();
        } catch (err) {
            mostrarToast(err.message, 'error', 5000);
        } finally {
            btn.disabled = false;
        }
    });
}

export function inicializarEventosInventario({ onIniciarEgreso, onIniciarEntregaAdicional, onInventarioCambio }) {
    onIniciarEgresoCb = onIniciarEgreso;
    onIniciarEntregaAdicionalCb = onIniciarEntregaAdicional || (() => {});
    onInventarioCambioCb = onInventarioCambio;

    actualizarBotonAccionPrincipalInventario();

    document.querySelectorAll('.inv-subtab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            subtabInv = btn.dataset.invTab;
            cargarVistaInventario();
        });
    });

    document.getElementById('inv-buscar')?.addEventListener('input', (e) => {
        textoBusqInv = e.target.value.trim();
        pagEquipos.pagina = 1;
        pagColabs.pagina = 1;
        clearTimeout(timerInv);
        timerInv = setTimeout(cargarVistaInventario, 250);
    });

    document.querySelectorAll('.inv-eq-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
            filtroEstadoEq = btn.dataset.estado;
            document.querySelectorAll('.inv-eq-pill').forEach((b) => b.classList.toggle('active', b === btn));
            actualizarBotonAccionPrincipalInventario();
            cargarTablaEquipos({ resetPagina: true });
        });
    });

    document.querySelectorAll('.inv-col-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
            filtroEstadoCol = btn.dataset.estado;
            document.querySelectorAll('.inv-col-pill').forEach((b) => b.classList.toggle('active', b === btn));
            actualizarBotonAccionPrincipalInventario();
            cargarTablaColaboradores({ resetPagina: true });
        });
    });

    document.getElementById('btn-nuevo-equipo-inv')?.addEventListener('click', () => {
        if (subtabInv === 'colaboradores') {
            abrirModalColaborador(null);
        } else {
            abrirModalEquipo(null);
        }
    });

    document.getElementById('btn-export-inv-xlsx')?.addEventListener('click', () => {
        const esEq = subtabInv === 'equipos';
        const url = construirUrlExportXlsx({
            tipo: esEq ? 'equipos' : 'colaboradores',
            q: textoBusqInv,
            estado: esEq ? filtroEstadoEq : filtroEstadoCol
        });
        window.location.href = url;
        mostrarToast(
            esEq
                ? 'Descargando Excel (.xlsx) de Inventario y Trazabilidad...'
                : 'Descargando Excel (.xlsx) de Colaboradores y Equipos Asignados...',
            'success'
        );
    });
}
