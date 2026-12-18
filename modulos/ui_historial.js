// modulos/ui_historial.js - Historial inmutable de Actas con Anulación auditable (Poka-Yoke)
import { listarActas, obtenerActa, anularActaBd, construirUrlExportXlsx } from './api.js';
import { obtenerEmpresasConfiguradas } from './estado.js?v=20261218e';
import { escaparHtml, formatearFechaActa } from './formato.js?v=20261218c';
import { construirPaginasActaDetalladas } from './plantillas.js?v=20261218e';
import { exportarActaPdf } from './exportador.js?v=20261218e';
import { mostrarToast } from './ui_toast.js';
import { confirmarAccionPokaYoke } from './ui_confirm.js';
import { crearEstadoPaginacion, paginarLista, renderizarPaginacion } from './ui_paginacion.js';

let filtroTipo = 'todos';
let filtroEmpresa = '';
let filtroTexto = '';
let debounceTimer = null;
let cacheActasHist = [];
const pagHistorial = crearEstadoPaginacion(10);
let onHistorialCambioCb = () => {};

function poblarSelectEmpresaHistorial() {
    const sel = document.getElementById('hist-filtro-empresa');
    if (!sel) return;
    const valorPrevio = sel.value;
    sel.innerHTML = '<option value="">Todas las empresas</option>';
    obtenerEmpresasConfiguradas(false).forEach((emp) => {
        const opt = document.createElement('option');
        opt.value = String(emp.id);
        opt.textContent = emp.nombre;
        sel.appendChild(opt);
    });
    sel.value = valorPrevio;
}

export async function cargarHistorialActas({ resetPagina = false } = {}) {
    poblarSelectEmpresaHistorial();
    const tbody = document.getElementById('hist-tbody');
    const pagEl = document.getElementById('hist-pagination');
    if (!tbody) return;
    if (resetPagina) pagHistorial.pagina = 1;
    tbody.innerHTML = '<tr><td colspan="7" class="td-empty"><i class="fa-solid fa-spinner fa-spin"></i> Cargando historial...</td></tr>';
    if (pagEl) pagEl.hidden = true;

    try {
        cacheActasHist = await listarActas({
            q: filtroTexto,
            tipo: filtroTipo,
            empresaId: filtroEmpresa
        });
        renderizarPaginaHistorial();
    } catch (err) {
        cacheActasHist = [];
        tbody.innerHTML = `<tr><td colspan="7" class="td-empty">${escaparHtml(err.message)}</td></tr>`;
        if (pagEl) pagEl.hidden = true;
    }
}

function renderizarPaginaHistorial() {
    const tbody = document.getElementById('hist-tbody');
    const pagEl = document.getElementById('hist-pagination');
    if (!tbody) return;

    if (!cacheActasHist.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="td-empty">No se encontraron actas registradas con estos filtros.</td></tr>';
        if (pagEl) {
            pagEl.innerHTML = '';
            pagEl.hidden = true;
        }
        return;
    }

    const meta = paginarLista(cacheActasHist, pagHistorial);
    const rows = meta.itemsPagina;

    tbody.innerHTML = rows.map((row) => {
        const esEgreso = row.tipo_acta === 'egreso';
        const esCambio = row.tipo_acta === 'cambio';
        const esAnulada = row.estado === 'anulada';
        const badgeTipo = esCambio
            ? '<span class="status-badge badge-green">Cambio</span>'
            : (esEgreso
                ? '<span class="status-badge badge-rose">Egreso</span>'
                : '<span class="status-badge badge-blue">Ingreso</span>');
        const badgeEstado = esAnulada
            ? `<span class="status-badge badge-slate" title="${escaparHtml(row.motivo_anulacion || 'Acta anulada')}" style="margin-left:4px;"><i class="fa-solid fa-ban" style="margin-right:4px;"></i>Anulada</span>`
            : '';
        const cantEq = Number(row.cantidad_equipos || 0);
        const cantDev = Number(row.cantidad_devueltos || 0);
        const cantEnt = Number(row.cantidad_entregados || 0);
        let detalleEquiposHtml = `<span class="count-pill">${cantEq} ${cantEq === 1 ? 'equipo' : 'equipos'}</span>`;
        if (esCambio && (cantDev > 0 || cantEnt > 0)) {
            const piezas = [];
            if (cantDev > 0) piezas.push(`${cantDev} dev.`);
            if (cantEnt > 0) piezas.push(`${cantEnt} ent.`);
            detalleEquiposHtml = `<span class="count-pill">${piezas.join(' · ')}</span>`;
        }

        return `
            <tr class="${esAnulada ? 'row-muted-anulada' : ''}">
                <td>
                    <code class="code-pill">${escaparHtml(row.codigo_acta)}</code>
                    ${badgeEstado}
                    ${esAnulada && row.motivo_anulacion ? `<div class="cell-sub" style="margin-top:3px;">Motivo: ${escaparHtml(row.motivo_anulacion)}</div>` : ''}
                </td>
                <td>${badgeTipo}</td>
                <td style="white-space:nowrap;">${escaparHtml(formatearFechaActa(row.fecha_acta))}</td>
                <td>
                    <div class="cell-primary">${escaparHtml(row.colaborador_nombre || 'Sin nombre')}</div>
                    <div class="cell-sub">${escaparHtml(row.colaborador_cedula || row.colaborador_correo || '')}</div>
                </td>
                <td>
                    <div class="cell-primary">${escaparHtml(row.empresa_nombre || '—')}</div>
                    <div class="cell-sub">${escaparHtml(row.sede_nombre || '')}</div>
                </td>
                <td>${detalleEquiposHtml}</td>
                <td class="td-actions-cell">
                    <div class="td-actions">
                        <button type="button" class="btn btn-sm btn-outline btn-hist-ver" data-id="${row.id}" title="Ver documento">
                            <i class="fa-solid fa-eye"></i> Ver
                        </button>
                        <button type="button" class="btn btn-sm btn-pdf btn-hist-pdf" data-id="${row.id}" title="Descargar PDF">
                            <i class="fa-solid fa-file-pdf"></i>
                        </button>
                        ${!esAnulada
                            ? `<button type="button" class="btn btn-sm btn-soft-danger btn-hist-anular" data-id="${row.id}" data-codigo="${escaparHtml(row.codigo_acta)}" data-tipo="${escaparHtml(row.tipo_acta)}" title="Anular acta con motivo">
                                <i class="fa-solid fa-ban"></i> Anular
                               </button>`
                            : ''}
                    </div>
                </td>
            </tr>
        `;
    }).join('');

    tbody.querySelectorAll('.btn-hist-ver').forEach((btn) => {
        btn.addEventListener('click', () => abrirModalVerActa(Number(btn.dataset.id)));
    });
    tbody.querySelectorAll('.btn-hist-pdf').forEach((btn) => {
        btn.addEventListener('click', () => descargarActaHistorica(Number(btn.dataset.id), btn));
    });
    tbody.querySelectorAll('.btn-hist-anular').forEach((btn) => {
        btn.addEventListener('click', () => solicitarAnulacionActa(
            Number(btn.dataset.id),
            btn.dataset.codigo,
            btn.dataset.tipo
        ));
    });

    renderizarPaginacion(pagEl, meta, {
        etiqueta: 'actas',
        onCambioPagina: (nuevaPagina) => {
            pagHistorial.pagina = nuevaPagina;
            renderizarPaginaHistorial();
        },
        onCambioPorPagina: (nuevoTam) => {
            pagHistorial.porPagina = nuevoTam;
            pagHistorial.pagina = 1;
            renderizarPaginaHistorial();
        }
    });
}

async function solicitarAnulacionActa(id, codigoActa, tipoActa) {
    const detalles = [
        'El acta permanecerá visible en el historial marcada como ANULADA (nunca se elimina la auditoría).'
    ];
    if (tipoActa === 'ingreso') {
        detalles.push('Los equipos de esta acta que sigan asignados activamente volverán a su estado anterior (Disponible) y el colaborador regresará a su estado previo.');
    } else if (tipoActa === 'egreso') {
        detalles.push('El colaborador volverá a estado Activo (si fue egresado en este acta) y los equipos devueltos volverán a quedar asignados a su nombre.');
    } else if (tipoActa === 'cambio') {
        detalles.push('Los equipos que fueron devueltos volverán a quedar asignados al colaborador, y los equipos nuevos entregados volverán a estado Disponible en inventario.');
    }

    const res = await confirmarAccionPokaYoke({
        titulo: `Anular acta ${codigoActa}`,
        mensaje: 'Esta acción revertirá el estado del colaborador y los equipos afectados. Úsala solo si el acta se emitió por error.',
        detalles,
        textoConfirmar: 'Anular acta',
        tono: 'danger',
        requerirMotivo: true,
        minMotivo: 10,
        requerirTexto: codigoActa,
        etiquetaTexto: `Escribe exactamente "${codigoActa}" para confirmar`
    });

    if (!res.confirmado) return;

    try {
        const out = await anularActaBd({
            id,
            codigo_confirmacion: res.texto,
            motivo_anulacion: res.motivo
        });
        const partes = [];
        if (out.equipos_liberados > 0) {
            partes.push(`${out.equipos_liberados} equipo(s) liberado(s) a su estado anterior`);
        }
        if (out.equipos_restaurados > 0) {
            partes.push(`${out.equipos_restaurados} equipo(s) reasignado(s) al colaborador`);
        }
        if (out.colaborador_restaurado && out.colaborador_estado) {
            const estLabel = out.colaborador_estado === 'activo' ? 'Activo' : 'Egresado';
            partes.push(`colaborador restaurado a ${estLabel}`);
        }
        const extra = partes.length ? ` (${partes.join(' · ')})` : '';
        mostrarToast(`Acta ${codigoActa} anulada correctamente${extra}.`, 'success', 5200);
        await onHistorialCambioCb();
        await cargarHistorialActas();
    } catch (err) {
        mostrarToast(err.message, 'error', 5200);
    }
}

async function abrirModalVerActa(actaId) {
    const modal = document.getElementById('modal-app');
    const title = document.getElementById('modal-app-title');
    const body = document.getElementById('modal-app-body');
    if (!modal || !title || !body) return;

    try {
        const acta = await obtenerActa(actaId);
        const snap = acta.snapshot || {};
        const paginas = construirPaginasActaDetalladas(snap);
        const esAnulada = acta.estado === 'anulada';

        title.textContent = `Acta ${acta.codigo_acta}${esAnulada ? ' (ANULADA)' : ''} · ${acta.colaborador_nombre || ''}`;
        body.innerHTML = `
            ${esAnulada ? `<div class="trace-obs-box obs-incident" style="margin-bottom:14px;"><strong><i class="fa-solid fa-ban"></i> ACTA ANULADA:</strong> ${escaparHtml(acta.motivo_anulacion || 'Sin motivo registrado')}</div>` : ''}
            <div class="modal-preview-actions">
                <span class="preview-meta">Emitida el ${escaparHtml(formatearFechaActa(acta.fecha_acta))} · Responsable: ${escaparHtml(acta.responsable_ti_nombre)}</span>
                <button type="button" id="btn-modal-pdf" class="btn btn-sm btn-pdf">
                    <i class="fa-solid fa-download"></i> Descargar PDF
                </button>
            </div>
            <div class="preview-canvas modal-preview-canvas">
                ${paginas.map((p, i) => `
                    <div class="acta-hoja-bloque">
                        <div class="acta-hoja-etiqueta">Página ${i + 1} · ${escaparHtml(p.etiqueta)}</div>
                        <div class="acta-hoja-wrapper">${p.html}</div>
                    </div>
                `).join('')}
            </div>
        `;
        modal.classList.add('modal-wide');
        modal.hidden = false;

        body.querySelector('#btn-modal-pdf')?.addEventListener('click', async (e) => {
            const btn = e.currentTarget;
            btn.disabled = true;
            try {
                await exportarActaPdf(snap);
                mostrarToast(`PDF ${acta.codigo_acta} descargado.`, 'success');
            } catch (err) {
                mostrarToast(err.message, 'error');
            } finally {
                btn.disabled = false;
            }
        });
    } catch (err) {
        mostrarToast(err.message, 'error');
    }
}

async function descargarActaHistorica(actaId, btn) {
    const orig = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
    try {
        const acta = await obtenerActa(actaId);
        await exportarActaPdf(acta.snapshot || {});
        mostrarToast(`PDF ${acta.codigo_acta} descargado.`, 'success');
    } catch (err) {
        mostrarToast(err.message, 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = orig;
    }
}

export function inicializarEventosHistorial(onHistorialCambio = () => {}) {
    onHistorialCambioCb = onHistorialCambio;

    document.getElementById('hist-buscar')?.addEventListener('input', (e) => {
        filtroTexto = e.target.value.trim();
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => cargarHistorialActas({ resetPagina: true }), 260);
    });

    document.getElementById('hist-filtro-empresa')?.addEventListener('change', (e) => {
        filtroEmpresa = e.target.value;
        cargarHistorialActas({ resetPagina: true });
    });

    document.querySelectorAll('.hist-tipo-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
            filtroTipo = btn.dataset.tipo;
            document.querySelectorAll('.hist-tipo-pill').forEach((b) => b.classList.toggle('active', b === btn));
            cargarHistorialActas({ resetPagina: true });
        });
    });

    document.getElementById('btn-export-hist-xlsx')?.addEventListener('click', () => {
        const url = construirUrlExportXlsx({
            tipo: 'actas',
            q: filtroTexto,
            tipoActa: filtroTipo,
            empresaId: filtroEmpresa
        });
        window.location.href = url;
        mostrarToast('Descargando reporte Excel (.xlsx) del historial...', 'success');
    });
}
