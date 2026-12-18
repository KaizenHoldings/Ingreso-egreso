// modulos/ui_config.js - Configuración Poka-Yoke (Desactivar en lugar de borrar si hay usos, protección de valores base)
import {
    guardarEmpresaFormData,
    cambiarLogoDefaultEmpresa,
    toggleActivaEmpresa,
    eliminarEmpresa,
    guardarSede,
    toggleActivaSede,
    eliminarSede,
    guardarResponsable,
    toggleActivoResponsable,
    eliminarResponsable,
    guardarConfigGlobalFormData,
    agregarItemCatalogo,
    eliminarItemCatalogo
} from './api.js';
import { obtenerCatalogosApp } from './estado.js?v=20261218e';
import { escaparHtml } from './formato.js';
import { mostrarToast } from './ui_toast.js';
import { confirmarAccionPokaYoke } from './ui_confirm.js';
import { crearEstadoPaginacion, paginarLista, renderizarPaginacion } from './ui_paginacion.js';

let subtabActiva = 'empresas';
let onDatosActualizadosCb = () => {};
const pagSedes = crearEstadoPaginacion(10);
const pagResp = crearEstadoPaginacion(10);

const VALORES_CATALOGO_PROTEGIDOS = {
    condicion_devolucion: ['buen estado', 'dañado', 'no devuelto'],
    motivo_egreso: ['otro'],
    tipo_equipo: ['laptop', 'otro']
};

function renderEmpresas(contenedor) {
    const { empresas } = obtenerCatalogosApp();

    const paraguasActivos = empresas.filter((e) => Number(e.solo_inventario) === 1);
    const resumenParaguasHtml = `
        <div class="cfg-paraguas-banner">
            <div class="cfg-paraguas-head">
                <div class="cfg-paraguas-title">
                    <span class="cfg-paraguas-ico"><i class="fa-solid fa-boxes-stacked" aria-hidden="true"></i></span>
                    <div>
                        <h4>Empresas Paraguas de Stock</h4>
                        <p>Las empresas paraguas son propietarias de inventario compartido para una o más empresas y también pueden emitir actas y emplear colaboradores con normalidad.</p>
                    </div>
                </div>
            </div>
            <div class="cfg-paraguas-list">
                ${paraguasActivos.length
                    ? paraguasActivos.map((p) => {
                        const nombres = Array.isArray(p.paraguas_empresas_nombres) ? p.paraguas_empresas_nombres : [];
                        const cobertura = nombres.length ? nombres.join(', ') : 'Todas las empresas';
                        const inactivaTag = Number(p.activa) === 0 ? ' (Inactiva)' : '';
                        return `
                            <div class="cfg-paraguas-item">
                                <div>
                                    <strong>${escaparHtml(p.nombre)}${inactivaTag}</strong>
                                    <span class="cfg-paraguas-arrow"><i class="fa-solid fa-arrow-right" aria-hidden="true"></i></span>
                                    <span>${escaparHtml(cobertura)}</span>
                                </div>
                                <button type="button" class="btn btn-sm btn-outline btn-editar-empresa" data-id="${p.id}" title="Configurar cobertura de este paraguas">
                                    <i class="fa-solid fa-sliders"></i> Configurar
                                </button>
                            </div>
                        `;
                    }).join('')
                    : '<span class="cell-sub">No hay empresas configuradas como paraguas de stock. Edita o crea una empresa abajo y activa la opción <strong>Empresa paraguas de stock</strong>.</span>'}
            </div>
        </div>
    `;

    const tarjetas = empresas.map((emp) => {
        const tieneH = Boolean(emp.logo_horizontal_path);
        const tieneV = Boolean(emp.logo_vertical_path);
        const tieneQr = Boolean(emp.wifi_qr_path);
        const esVertical = emp.logo_default === 'vertical';
        const activa = Number(emp.activa) !== 0;
        const soloInv = Number(emp.solo_inventario) === 1;
        const usos = Number(emp.total_usos || 0);
        const nombresCubiertas = Array.isArray(emp.paraguas_empresas_nombres) ? emp.paraguas_empresas_nombres : [];
        const textoCobertura = nombresCubiertas.length
            ? `Stock para: ${nombresCubiertas.join(', ')}`
            : 'Stock compartido (todas las empresas)';

        return `
            <div class="cfg-company-card ${!activa ? 'is-inactive-card' : ''}" data-empresa-id="${emp.id}">
                <div class="cfg-company-top">
                    <div>
                        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                            <h4>${escaparHtml(emp.nombre)}</h4>
                            ${soloInv ? '<span class="status-badge badge-blue"><i class="fa-solid fa-boxes-stacked" style="margin-right:4px;"></i>Paraguas de stock</span>' : ''}
                            ${!activa ? '<span class="status-badge badge-slate">Inactiva</span>' : ''}
                        </div>
                        <div class="cfg-company-meta">
                            ${soloInv ? `<span class="meta-chip chip-paraguas"><i class="fa-solid fa-warehouse"></i> ${escaparHtml(textoCobertura)}</span>` : ''}
                            <span class="meta-chip ${emp.dominio_correo ? '' : 'chip-warn'}"><i class="fa-solid fa-at"></i> ${escaparHtml(emp.dominio_correo || 'Configurar dominio')}</span>
                            <span class="meta-chip ${tieneQr ? 'chip-ok' : 'chip-warn'}">
                                <i class="fa-solid fa-wifi"></i> ${tieneQr ? 'QR Wi-Fi listo' : 'Sin QR Wi-Fi'}
                            </span>
                            ${usos > 0 ? `<span class="meta-chip"><i class="fa-solid fa-link"></i> ${usos} registros</span>` : ''}
                        </div>
                    </div>
                    <div class="cfg-card-actions">
                        <button type="button" class="btn btn-sm btn-outline btn-editar-empresa" data-id="${emp.id}">
                            <i class="fa-solid fa-pen"></i> Editar
                        </button>
                        <button type="button" class="btn btn-sm ${activa ? 'btn-outline' : 'btn-primary-sm'} btn-toggle-empresa" data-id="${emp.id}" data-activa="${activa ? 1 : 0}" title="${activa ? 'Desactivar sin borrar logos históricos' : 'Reactivar empresa'}">
                            <i class="fa-solid ${activa ? 'fa-eye-slash' : 'fa-eye'}"></i> ${activa ? 'Desactivar' : 'Activar'}
                        </button>
                        ${usos === 0
                            ? `<button type="button" class="btn-remove-equipo btn-eliminar-empresa" data-id="${emp.id}" title="Eliminar empresa sin uso">
                                <i class="fa-regular fa-trash-can"></i>
                               </button>`
                            : `<span class="locked-action-ico" title="Protegida: tiene actas o registros asociados. Usa Desactivar para conservar los logos históricos."><i class="fa-solid fa-lock"></i></span>`}
                    </div>
                </div>

                <div class="cfg-logos-grid">
                    <div class="cfg-logo-slot ${!esVertical ? 'is-default-slot' : ''}">
                        <div class="cfg-slot-head">
                            <span>Horizontal</span>
                            ${!esVertical ? '<span class="default-tag">Por defecto</span>' : ''}
                        </div>
                        <div class="cfg-logo-stage">
                            ${tieneH
                                ? `<img src="${escaparHtml(emp.logo_horizontal_path)}" alt="Logo horizontal ${escaparHtml(emp.nombre)}">`
                                : '<span class="slot-empty">Sin imagen</span>'}
                        </div>
                    </div>

                    <div class="cfg-logo-slot ${esVertical ? 'is-default-slot' : ''}">
                        <div class="cfg-slot-head">
                            <span>Vertical</span>
                            ${esVertical ? '<span class="default-tag">Por defecto</span>' : ''}
                        </div>
                        <div class="cfg-logo-stage">
                            ${tieneV
                                ? `<img src="${escaparHtml(emp.logo_vertical_path)}" alt="Logo vertical ${escaparHtml(emp.nombre)}">`
                                : '<span class="slot-empty">Sin imagen</span>'}
                        </div>
                    </div>

                    <div class="cfg-logo-slot cfg-qr-slot">
                        <div class="cfg-slot-head"><span>QR Wi-Fi</span></div>
                        <div class="cfg-logo-stage">
                            ${tieneQr
                                ? `<img src="${escaparHtml(emp.wifi_qr_path)}" alt="QR Wi-Fi ${escaparHtml(emp.nombre)}">`
                                : '<span class="slot-empty">Sin QR</span>'}
                        </div>
                    </div>
                </div>

                <div class="cfg-default-bar">
                    <span class="cfg-default-label">Logo predeterminado en actas:</span>
                    <div class="mini-segmented">
                        <button type="button" class="mini-seg-btn ${!esVertical ? 'active' : ''}" data-action="set-default-logo" data-id="${emp.id}" data-variante="horizontal" ${!tieneH ? 'disabled' : ''}>
                            Horizontal
                        </button>
                        <button type="button" class="mini-seg-btn ${esVertical ? 'active' : ''}" data-action="set-default-logo" data-id="${emp.id}" data-variante="vertical" ${!tieneV ? 'disabled' : ''}>
                            Vertical
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    contenedor.innerHTML = `
        <div class="section-toolbar">
            <div>
                <h3>Empresas, Logos y QR Wi-Fi</h3>
                <p class="card-subtitle">Define logos, dominios de correo, empresas paraguas de stock y formato predeterminado al emitir actas. Las empresas con historial se desactivan para no romper actas anteriores.</p>
            </div>
            <button type="button" id="btn-nueva-empresa" class="btn btn-primary-sm btn-auto">
                <i class="fa-solid fa-plus"></i> Nueva empresa
            </button>
        </div>

        ${resumenParaguasHtml}

        <div class="cfg-companies-grid">
            ${tarjetas || '<div class="empty-state-box">No hay empresas registradas aún.</div>'}
        </div>
    `;

    contenedor.querySelector('#btn-nueva-empresa')?.addEventListener('click', () => abrirModalEmpresa(null));

    contenedor.querySelectorAll('.btn-editar-empresa').forEach((btn) => {
        btn.addEventListener('click', () => {
            const emp = empresas.find((e) => Number(e.id) === Number(btn.dataset.id));
            if (emp) abrirModalEmpresa(emp);
        });
    });

    contenedor.querySelectorAll('.btn-toggle-empresa').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const emp = empresas.find((e) => Number(e.id) === Number(btn.dataset.id));
            if (!emp) return;
            const estaActiva = Number(btn.dataset.activa) === 1;
            if (estaActiva) {
                const conf = await confirmarAccionPokaYoke({
                    titulo: `Desactivar "${emp.nombre}"`,
                    mensaje: 'Dejará de aparecer para emitir nuevas actas, pero sus logos y actas históricas permanecerán intactos.',
                    textoConfirmar: 'Desactivar empresa',
                    tono: 'warning'
                });
                if (!conf.confirmado) return;
            }
            try {
                await toggleActivaEmpresa(emp.id, !estaActiva);
                mostrarToast(estaActiva ? 'Empresa desactivada.' : 'Empresa reactivada.', 'info');
                await onDatosActualizadosCb();
            } catch (err) {
                mostrarToast(err.message, 'error');
            }
        });
    });

    contenedor.querySelectorAll('[data-action="set-default-logo"]').forEach((btn) => {
        btn.addEventListener('click', async () => {
            try {
                await cambiarLogoDefaultEmpresa(Number(btn.dataset.id), btn.dataset.variante);
                mostrarToast(`Logo predeterminado cambiado a ${btn.dataset.variante}.`, 'success');
                await onDatosActualizadosCb();
            } catch (err) {
                mostrarToast(err.message, 'error');
            }
        });
    });

    contenedor.querySelectorAll('.btn-eliminar-empresa').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const emp = empresas.find((e) => Number(e.id) === Number(btn.dataset.id));
            if (!emp) return;
            const conf = await confirmarAccionPokaYoke({
                titulo: `Eliminar empresa "${emp.nombre}"`,
                mensaje: 'Esta empresa no tiene registros ni actas asociadas.',
                textoConfirmar: 'Eliminar definitivamente',
                tono: 'danger'
            });
            if (!conf.confirmado) return;
            try {
                await eliminarEmpresa(emp.id);
                mostrarToast('Empresa eliminada correctamente.', 'info');
                await onDatosActualizadosCb();
            } catch (err) {
                mostrarToast(err.message, 'error');
            }
        });
    });
}

function abrirModalEmpresa(empresa = null) {
    const modal = document.getElementById('modal-app');
    const title = document.getElementById('modal-app-title');
    const body = document.getElementById('modal-app-body');
    if (!modal || !title || !body) return;

    modal.classList.remove('modal-wide');
    title.textContent = empresa ? `Editar empresa · ${empresa.nombre}` : 'Nueva empresa emisora';
    const { empresas } = obtenerCatalogosApp();
    const soloInvChecked = Number(empresa?.solo_inventario) === 1;
    const destinosActuales = new Set((empresa?.paraguas_empresas_ids || []).map(Number));
    const otrasEmpresas = empresas.filter((e) => !empresa || Number(e.id) !== Number(empresa.id));

    body.innerHTML = `
        <form id="form-modal-empresa" class="modal-form">
            <input type="hidden" name="id" value="${empresa ? empresa.id : ''}">
            <input type="hidden" name="activa" value="${empresa ? (Number(empresa.activa) !== 0 ? 1 : 0) : 1}">
            <div class="grid-2">
                <div class="form-group">
                    <label for="cfg-emp-nombre">Nombre en documento <span class="required-mark">*</span></label>
                    <input type="text" id="cfg-emp-nombre" name="nombre" maxlength="150" required value="${escaparHtml(empresa?.nombre || '')}" placeholder="Ej: KAIZEN HOLDINGS">
                </div>
                <div class="form-group">
                    <label for="cfg-emp-dominio">Dominio de correo <span class="label-optional">(para sugerencia automática)</span></label>
                    <input type="text" id="cfg-emp-dominio" name="dominio_correo" maxlength="120" value="${escaparHtml(empresa?.dominio_correo || '')}" placeholder="Ej: kaizen.com">
                </div>
            </div>

            <div class="form-group">
                <label class="toggle-switch">
                    <input type="checkbox" id="cfg-emp-solo-inv" ${soloInvChecked ? 'checked' : ''}>
                    <span class="toggle-track"><span class="toggle-thumb"></span></span>
                    <span class="toggle-text">Empresa paraguas de stock (propietaria de inventario compartido · también puede emitir actas y emplear colaboradores)</span>
                </label>

                <div id="wrap-paraguas-destinos" class="paraguas-destinos-box" ${soloInvChecked ? '' : 'hidden'}>
                    <div class="paraguas-destinos-head">
                        <strong>Empresas cubiertas por este paraguas de stock</strong>
                        <small>Selecciona las empresas que utilizan equipos del stock de esta empresa. Si no marcas ninguna, cubrirá a todas las empresas.</small>
                    </div>
                    <div class="paraguas-destinos-grid">
                        ${otrasEmpresas.length
                            ? otrasEmpresas.map((oe) => `
                                <label class="paraguas-destino-chk">
                                    <input type="checkbox" class="chk-paraguas-destino" value="${oe.id}" ${destinosActuales.has(Number(oe.id)) ? 'checked' : ''}>
                                    <span>${escaparHtml(oe.nombre)}${Number(oe.activa) === 0 ? ' (Inactiva)' : ''}</span>
                                </label>
                            `).join('')
                            : '<span class="cell-sub">Aún no hay otras empresas registradas para vincular.</span>'}
                    </div>
                </div>
            </div>

            <div class="form-group">
                <label for="cfg-emp-default">Logo predeterminado para actas</label>
                <select id="cfg-emp-default" name="logo_default">
                    <option value="horizontal" ${(!empresa || empresa.logo_default !== 'vertical') ? 'selected' : ''}>Horizontal (encabezados)</option>
                    <option value="vertical" ${(empresa?.logo_default === 'vertical') ? 'selected' : ''}>Vertical (isotipo + texto)</option>
                </select>
            </div>

            <div class="grid-3">
                <div class="form-group">
                    <label for="cfg-emp-logo-h">Logo Horizontal (PNG/JPG/WebP)</label>
                    <input type="file" id="cfg-emp-logo-h" name="logo_horizontal" accept="image/png,image/jpeg,image/webp" class="input-file-clean">
                    ${empresa?.logo_horizontal_path ? `<small class="field-hint-sm">Actual: cargado</small>` : ''}
                </div>
                <div class="form-group">
                    <label for="cfg-emp-logo-v">Logo Vertical (opcional)</label>
                    <input type="file" id="cfg-emp-logo-v" name="logo_vertical" accept="image/png,image/jpeg,image/webp" class="input-file-clean">
                    ${empresa?.logo_vertical_path ? `<small class="field-hint-sm">Actual: cargado</small>` : ''}
                </div>
                <div class="form-group">
                    <label for="cfg-emp-wifi">Código QR Wi-Fi</label>
                    <input type="file" id="cfg-emp-wifi" name="wifi_qr" accept="image/png,image/jpeg,image/webp" class="input-file-clean">
                    ${empresa?.wifi_qr_path ? `<small class="field-hint-sm">Actual: cargado</small>` : ''}
                </div>
            </div>

            <div class="modal-footer">
                <button type="button" class="btn btn-outline btn-auto" data-close-modal>Cancelar</button>
                <button type="submit" class="btn btn-primary-sm btn-auto">
                    <i class="fa-solid fa-floppy-disk"></i> Guardar empresa
                </button>
            </div>
        </form>
    `;

    modal.hidden = false;
    document.getElementById('cfg-emp-nombre')?.focus();

    body.querySelector('#cfg-emp-solo-inv')?.addEventListener('change', (e) => {
        const box = body.querySelector('#wrap-paraguas-destinos');
        if (box) box.hidden = !e.target.checked;
    });

    body.querySelector('#form-modal-empresa')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const btn = form.querySelector('button[type="submit"]');
        const fd = new FormData(form);
        const esParaguas = Boolean(body.querySelector('#cfg-emp-solo-inv')?.checked);
        fd.set('solo_inventario', esParaguas ? '1' : '0');
        const destinosIds = esParaguas
            ? Array.from(body.querySelectorAll('.chk-paraguas-destino:checked')).map((c) => Number(c.value)).filter(Boolean)
            : [];
        fd.set('paraguas_empresas_ids', JSON.stringify(destinosIds));
        btn.disabled = true;
        try {
            await guardarEmpresaFormData(fd);
            modal.hidden = true;
            mostrarToast(empresa ? 'Empresa actualizada correctamente.' : 'Nueva empresa creada correctamente.', 'success');
            await onDatosActualizadosCb();
        } catch (err) {
            mostrarToast(err.message, 'error');
        } finally {
            btn.disabled = false;
        }
    });
}

function renderSedes(contenedor) {
    const { sedes, empresas } = obtenerCatalogosApp();

    const opcionesEmp = [
        '<option value="">Todas las empresas (global)</option>',
        ...empresas.filter((e) => Number(e.activa) !== 0).map((e) => `<option value="${e.id}">${escaparHtml(e.nombre)}</option>`)
    ].join('');

    const meta = paginarLista(sedes, pagSedes);
    const filas = meta.itemsPagina.map((s) => {
        const activa = Number(s.activa) !== 0;
        const esDef = Number(s.es_default) === 1;
        const usos = Number(s.total_usos || 0);
        const puedeEliminar = !esDef && usos === 0;

        return `
            <tr class="${!activa ? 'row-muted-anulada' : ''}">
                <td>
                    <strong>${escaparHtml(s.nombre)}</strong>
                    ${esDef ? '<span class="default-tag" style="margin-left:8px;">Por defecto</span>' : ''}
                    ${!activa ? '<span class="status-badge badge-slate" style="margin-left:6px;">Inactiva</span>' : ''}
                </td>
                <td>${escaparHtml(s.direccion || '—')}</td>
                <td>${escaparHtml(s.empresa_nombre || 'Todas las empresas')}</td>
                <td class="td-actions-cell">
                    <div class="td-actions">
                        <button type="button" class="btn btn-sm btn-outline btn-sede-editar" data-id="${s.id}" title="Editar nombre, dirección o empresa">
                            <i class="fa-solid fa-pen"></i>
                        </button>
                        ${!esDef && activa
                            ? `<button type="button" class="btn btn-sm btn-outline btn-sede-default" data-id="${s.id}" title="Marcar como predeterminada"><i class="fa-regular fa-star"></i> Predeterminar</button>`
                            : ''}
                        ${!esDef
                            ? `<button type="button" class="btn btn-sm btn-outline btn-sede-toggle" data-id="${s.id}" data-activa="${activa ? 1 : 0}">
                                ${activa ? 'Desactivar' : 'Activar'}
                               </button>`
                            : ''}
                        ${puedeEliminar
                            ? `<button type="button" class="btn-remove-equipo btn-sede-del" data-id="${s.id}" title="Eliminar sede sin uso">
                                <i class="fa-regular fa-trash-can"></i>
                               </button>`
                            : `<span class="locked-action-ico" title="${esDef ? 'Sede predeterminada protegida' : 'Usada en registros históricos; usa Desactivar'}"><i class="fa-solid fa-lock"></i></span>`}
                    </div>
                </td>
            </tr>
        `;
    }).join('');

    contenedor.innerHTML = `
        <div class="section-toolbar">
            <div>
                <h3>Sedes y Ubicaciones</h3>
                <p class="card-subtitle">Precarga tus sedes físicas para seleccionarlas en un clic sin escribirlas cada vez</p>
            </div>
        </div>

        <form id="form-nueva-sede" class="inline-create-card">
            <div class="grid-3">
                <div class="form-group">
                    <label for="sede-new-nombre">Nombre de sede <span class="required-mark">*</span></label>
                    <input type="text" id="sede-new-nombre" maxlength="150" required placeholder="Ej: Sede Principal Caracas">
                </div>
                <div class="form-group">
                    <label for="sede-new-dir">Dirección o referencia</label>
                    <input type="text" id="sede-new-dir" maxlength="255" placeholder="Ej: Torre Financiera, Piso 4">
                </div>
                <div class="form-group">
                    <label for="sede-new-emp">Empresa asociada</label>
                    <select id="sede-new-emp">${opcionesEmp}</select>
                </div>
            </div>
            <div class="inline-create-footer">
                <label class="toggle-switch">
                    <input type="checkbox" id="sede-new-default">
                    <span class="toggle-track"><span class="toggle-thumb"></span></span>
                    <span class="toggle-text">Establecer como sede predeterminada</span>
                </label>
                <button type="submit" class="btn btn-primary-sm btn-auto">
                    <i class="fa-solid fa-plus"></i> Agregar sede
                </button>
            </div>
        </form>

        <div class="table-wrap">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>Sede</th>
                        <th>Dirección / Referencia</th>
                        <th>Alcance</th>
                        <th class="th-right th-actions-sticky">Acciones</th>
                    </tr>
                </thead>
                <tbody>
                    ${filas || '<tr><td colspan="4" class="td-empty">No hay sedes registradas.</td></tr>'}
                </tbody>
            </table>
        </div>
        <div id="cfg-sedes-pagination" class="pagination-host" hidden></div>
    `;

    renderizarPaginacion(contenedor.querySelector('#cfg-sedes-pagination'), meta, {
        etiqueta: 'sedes',
        onCambioPagina: (nuevaPagina) => {
            pagSedes.pagina = nuevaPagina;
            renderSedes(contenedor);
        },
        onCambioPorPagina: (nuevoTam) => {
            pagSedes.porPagina = nuevoTam;
            pagSedes.pagina = 1;
            renderSedes(contenedor);
        }
    });

    contenedor.querySelector('#form-nueva-sede')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = e.currentTarget.querySelector('button[type="submit"]');
        const nombre = contenedor.querySelector('#sede-new-nombre').value.trim();
        const direccion = contenedor.querySelector('#sede-new-dir').value.trim();
        const empresa_id = contenedor.querySelector('#sede-new-emp').value || null;
        const es_default = contenedor.querySelector('#sede-new-default').checked ? 1 : 0;
        if (!nombre) return;
        btn.disabled = true;
        try {
            await guardarSede({ nombre, direccion, empresa_id, es_default });
            mostrarToast(`Sede "${nombre}" agregada.`, 'success');
            await onDatosActualizadosCb();
        } catch (err) {
            mostrarToast(err.message, 'error');
        } finally {
            btn.disabled = false;
        }
    });

    contenedor.querySelectorAll('.btn-sede-editar').forEach((btn) => {
        btn.addEventListener('click', () => {
            const s = sedes.find((item) => Number(item.id) === Number(btn.dataset.id));
            if (s) abrirModalSede(s);
        });
    });

    contenedor.querySelectorAll('.btn-sede-default').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const s = sedes.find((item) => Number(item.id) === Number(btn.dataset.id));
            if (!s) return;
            try {
                await guardarSede({ ...s, es_default: 1 });
                mostrarToast(`"${s.nombre}" ahora es la sede predeterminada.`, 'success');
                await onDatosActualizadosCb();
            } catch (err) {
                mostrarToast(err.message, 'error');
            }
        });
    });

    contenedor.querySelectorAll('.btn-sede-toggle').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const activa = Number(btn.dataset.activa) === 1;
            try {
                await toggleActivaSede(Number(btn.dataset.id), !activa);
                mostrarToast(activa ? 'Sede desactivada.' : 'Sede reactivada.', 'info');
                await onDatosActualizadosCb();
            } catch (err) {
                mostrarToast(err.message, 'error');
            }
        });
    });

    contenedor.querySelectorAll('.btn-sede-del').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const s = sedes.find((item) => Number(item.id) === Number(btn.dataset.id));
            if (!s) return;
            const conf = await confirmarAccionPokaYoke({
                titulo: `Eliminar sede "${s.nombre}"`,
                mensaje: 'Esta sede no tiene actas ni colaboradores asociados.',
                textoConfirmar: 'Eliminar sede',
                tono: 'danger'
            });
            if (!conf.confirmado) return;
            try {
                await eliminarSede(Number(s.id));
                mostrarToast('Sede eliminada.', 'info');
                await onDatosActualizadosCb();
            } catch (err) {
                mostrarToast(err.message, 'error');
            }
        });
    });
}

function abrirModalSede(sede) {
    const modal = document.getElementById('modal-app');
    const title = document.getElementById('modal-app-title');
    const body = document.getElementById('modal-app-body');
    if (!modal || !title || !body || !sede) return;

    const { empresas } = obtenerCatalogosApp();
    const empActualId = sede.empresa_id ? Number(sede.empresa_id) : null;
    const empresasDisponibles = empresas.filter((e) => Number(e.activa) !== 0 || Number(e.id) === empActualId);
    const esDef = Number(sede.es_default) === 1;

    modal.classList.remove('modal-wide');
    title.textContent = `Editar sede · ${sede.nombre}`;
    body.innerHTML = `
        <form id="form-modal-sede" class="modal-form">
            <div class="form-group">
                <label for="sede-edit-nombre">Nombre de sede <span class="required-mark">*</span></label>
                <input type="text" id="sede-edit-nombre" maxlength="150" required value="${escaparHtml(sede.nombre || '')}">
            </div>
            <div class="form-group">
                <label for="sede-edit-dir">Dirección o referencia</label>
                <input type="text" id="sede-edit-dir" maxlength="255" value="${escaparHtml(sede.direccion || '')}" placeholder="Ej: Torre Financiera, Piso 4">
            </div>
            <div class="form-group">
                <label for="sede-edit-emp">Empresa asociada</label>
                <select id="sede-edit-emp">
                    <option value="">Todas las empresas (global)</option>
                    ${empresasDisponibles.map((e) => `<option value="${e.id}" ${empActualId === Number(e.id) ? 'selected' : ''}>${escaparHtml(e.nombre)}${Number(e.activa) === 0 ? ' (Inactiva)' : ''}</option>`).join('')}
                </select>
            </div>
            <div class="form-group">
                <label class="toggle-switch">
                    <input type="checkbox" id="sede-edit-default" ${esDef ? 'checked' : ''}>
                    <span class="toggle-track"><span class="toggle-thumb"></span></span>
                    <span class="toggle-text">Establecer como sede predeterminada</span>
                </label>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-outline btn-auto" data-close-modal>Cancelar</button>
                <button type="submit" class="btn btn-primary-sm btn-auto">
                    <i class="fa-solid fa-floppy-disk"></i> Guardar sede
                </button>
            </div>
        </form>
    `;
    modal.hidden = false;
    body.querySelector('#sede-edit-nombre')?.focus();

    body.querySelector('#form-modal-sede')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = e.currentTarget.querySelector('button[type="submit"]');
        const nombre = body.querySelector('#sede-edit-nombre').value.trim();
        const direccion = body.querySelector('#sede-edit-dir').value.trim();
        const empresa_id = body.querySelector('#sede-edit-emp').value || null;
        const es_default = body.querySelector('#sede-edit-default').checked ? 1 : 0;
        if (!nombre) return;
        btn.disabled = true;
        try {
            await guardarSede({
                id: Number(sede.id),
                nombre,
                direccion,
                empresa_id,
                es_default,
                activa: Number(sede.activa) !== 0 ? 1 : 0
            });
            modal.hidden = true;
            mostrarToast(`Sede "${nombre}" actualizada.`, 'success');
            await onDatosActualizadosCb();
        } catch (err) {
            mostrarToast(err.message, 'error');
        } finally {
            btn.disabled = false;
        }
    });
}

function renderResponsables(contenedor) {
    const { responsablesTi } = obtenerCatalogosApp();

    const meta = paginarLista(responsablesTi, pagResp);
    const filas = meta.itemsPagina.map((r) => {
        const activo = Number(r.activo) !== 0;
        const esDef = Number(r.es_default) === 1;
        const usos = Number(r.total_usos || 0);
        const puedeEliminar = !esDef && usos === 0;

        return `
            <tr class="${!activo ? 'row-muted-anulada' : ''}">
                <td>
                    <strong>${escaparHtml(r.nombre)}</strong>
                    ${esDef ? '<span class="default-tag" style="margin-left:8px;">Por defecto</span>' : ''}
                    ${!activo ? '<span class="status-badge badge-slate" style="margin-left:6px;">Inactivo</span>' : ''}
                </td>
                <td>${escaparHtml(r.cargo || 'Soporte IT')}</td>
                <td class="td-actions-cell">
                    <div class="td-actions">
                        <button type="button" class="btn btn-sm btn-outline btn-resp-editar" data-id="${r.id}" title="Editar nombre o cargo">
                            <i class="fa-solid fa-pen"></i>
                        </button>
                        ${!esDef && activo
                            ? `<button type="button" class="btn btn-sm btn-outline btn-resp-default" data-id="${r.id}"><i class="fa-regular fa-star"></i> Predeterminar</button>`
                            : ''}
                        ${!esDef
                            ? `<button type="button" class="btn btn-sm btn-outline btn-resp-toggle" data-id="${r.id}" data-activo="${activo ? 1 : 0}">
                                ${activo ? 'Desactivar' : 'Activar'}
                               </button>`
                            : ''}
                        ${puedeEliminar
                            ? `<button type="button" class="btn-remove-equipo btn-resp-del" data-id="${r.id}" title="Eliminar firmante sin actas">
                                <i class="fa-regular fa-trash-can"></i>
                               </button>`
                            : `<span class="locked-action-ico" title="${esDef ? 'Firmante predeterminado protegido' : 'Aparece en actas emitidas; usa Desactivar'}"><i class="fa-solid fa-lock"></i></span>`}
                    </div>
                </td>
            </tr>
        `;
    }).join('');

    contenedor.innerHTML = `
        <div class="section-toolbar">
            <div>
                <h3>Responsables TI (Firmantes)</h3>
                <p class="card-subtitle">Personal autorizado de TI que entrega o recibe activos en las actas</p>
            </div>
        </div>

        <form id="form-nuevo-resp" class="inline-create-card">
            <div class="grid-2">
                <div class="form-group">
                    <label for="resp-new-nombre">Nombre del firmante <span class="required-mark">*</span></label>
                    <input type="text" id="resp-new-nombre" maxlength="150" required placeholder="Ej: Juan Pérez">
                </div>
                <div class="form-group">
                    <label for="resp-new-cargo">Cargo / Rol</label>
                    <input type="text" id="resp-new-cargo" maxlength="120" placeholder="Ej: Analista de Infraestructura">
                </div>
            </div>
            <div class="inline-create-footer">
                <label class="toggle-switch">
                    <input type="checkbox" id="resp-new-default">
                    <span class="toggle-track"><span class="toggle-thumb"></span></span>
                    <span class="toggle-text">Marcar como firmante predeterminado</span>
                </label>
                <button type="submit" class="btn btn-primary-sm btn-auto">
                    <i class="fa-solid fa-plus"></i> Agregar firmante
                </button>
            </div>
        </form>

        <div class="table-wrap">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>Nombre</th>
                        <th>Cargo / Rol</th>
                        <th class="th-right th-actions-sticky">Acciones</th>
                    </tr>
                </thead>
                <tbody>
                    ${filas || '<tr><td colspan="3" class="td-empty">No hay responsables registrados.</td></tr>'}
                </tbody>
            </table>
        </div>
        <div id="cfg-resp-pagination" class="pagination-host" hidden></div>
    `;

    renderizarPaginacion(contenedor.querySelector('#cfg-resp-pagination'), meta, {
        etiqueta: 'responsables',
        onCambioPagina: (nuevaPagina) => {
            pagResp.pagina = nuevaPagina;
            renderResponsables(contenedor);
        },
        onCambioPorPagina: (nuevoTam) => {
            pagResp.porPagina = nuevoTam;
            pagResp.pagina = 1;
            renderResponsables(contenedor);
        }
    });

    contenedor.querySelector('#form-nuevo-resp')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = e.currentTarget.querySelector('button[type="submit"]');
        const nombre = contenedor.querySelector('#resp-new-nombre').value.trim();
        const cargo = contenedor.querySelector('#resp-new-cargo').value.trim();
        const es_default = contenedor.querySelector('#resp-new-default').checked ? 1 : 0;
        if (!nombre) return;
        btn.disabled = true;
        try {
            await guardarResponsable({ nombre, cargo, es_default });
            mostrarToast(`Responsable "${nombre}" agregado.`, 'success');
            await onDatosActualizadosCb();
        } catch (err) {
            mostrarToast(err.message, 'error');
        } finally {
            btn.disabled = false;
        }
    });

    contenedor.querySelectorAll('.btn-resp-editar').forEach((btn) => {
        btn.addEventListener('click', () => {
            const r = responsablesTi.find((item) => Number(item.id) === Number(btn.dataset.id));
            if (r) abrirModalResponsable(r);
        });
    });

    contenedor.querySelectorAll('.btn-resp-default').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const r = responsablesTi.find((item) => Number(item.id) === Number(btn.dataset.id));
            if (!r) return;
            try {
                await guardarResponsable({ ...r, es_default: 1 });
                mostrarToast(`"${r.nombre}" ahora es el firmante predeterminado.`, 'success');
                await onDatosActualizadosCb();
            } catch (err) {
                mostrarToast(err.message, 'error');
            }
        });
    });

    contenedor.querySelectorAll('.btn-resp-toggle').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const activo = Number(btn.dataset.activo) === 1;
            try {
                await toggleActivoResponsable(Number(btn.dataset.id), !activo);
                mostrarToast(activo ? 'Firmante desactivado.' : 'Firmante reactivado.', 'info');
                await onDatosActualizadosCb();
            } catch (err) {
                mostrarToast(err.message, 'error');
            }
        });
    });

    contenedor.querySelectorAll('.btn-resp-del').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const r = responsablesTi.find((item) => Number(item.id) === Number(btn.dataset.id));
            if (!r) return;
            const conf = await confirmarAccionPokaYoke({
                titulo: `Eliminar firmante "${r.nombre}"`,
                mensaje: 'Este responsable TI no tiene actas emitidas.',
                textoConfirmar: 'Eliminar firmante',
                tono: 'danger'
            });
            if (!conf.confirmado) return;
            try {
                await eliminarResponsable(Number(r.id));
                mostrarToast('Responsable eliminado.', 'info');
                await onDatosActualizadosCb();
            } catch (err) {
                mostrarToast(err.message, 'error');
            }
        });
    });
}

function abrirModalResponsable(resp) {
    const modal = document.getElementById('modal-app');
    const title = document.getElementById('modal-app-title');
    const body = document.getElementById('modal-app-body');
    if (!modal || !title || !body || !resp) return;

    const esDef = Number(resp.es_default) === 1;
    modal.classList.remove('modal-wide');
    title.textContent = `Editar firmante TI · ${resp.nombre}`;
    body.innerHTML = `
        <form id="form-modal-resp" class="modal-form">
            <div class="form-group">
                <label for="resp-edit-nombre">Nombre del firmante <span class="required-mark">*</span></label>
                <input type="text" id="resp-edit-nombre" maxlength="150" required value="${escaparHtml(resp.nombre || '')}">
            </div>
            <div class="form-group">
                <label for="resp-edit-cargo">Cargo / Rol</label>
                <input type="text" id="resp-edit-cargo" maxlength="120" value="${escaparHtml(resp.cargo || '')}" placeholder="Ej: Analista de Infraestructura">
            </div>
            <div class="form-group">
                <label class="toggle-switch">
                    <input type="checkbox" id="resp-edit-default" ${esDef ? 'checked' : ''}>
                    <span class="toggle-track"><span class="toggle-thumb"></span></span>
                    <span class="toggle-text">Marcar como firmante predeterminado</span>
                </label>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-outline btn-auto" data-close-modal>Cancelar</button>
                <button type="submit" class="btn btn-primary-sm btn-auto">
                    <i class="fa-solid fa-floppy-disk"></i> Guardar firmante
                </button>
            </div>
        </form>
    `;
    modal.hidden = false;
    body.querySelector('#resp-edit-nombre')?.focus();

    body.querySelector('#form-modal-resp')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = e.currentTarget.querySelector('button[type="submit"]');
        const nombre = body.querySelector('#resp-edit-nombre').value.trim();
        const cargo = body.querySelector('#resp-edit-cargo').value.trim();
        const es_default = body.querySelector('#resp-edit-default').checked ? 1 : 0;
        if (!nombre) return;
        btn.disabled = true;
        try {
            await guardarResponsable({
                id: Number(resp.id),
                nombre,
                cargo,
                es_default,
                activo: Number(resp.activo) !== 0 ? 1 : 0
            });
            modal.hidden = true;
            mostrarToast(`Responsable "${nombre}" actualizado.`, 'success');
            await onDatosActualizadosCb();
        } catch (err) {
            mostrarToast(err.message, 'error');
        } finally {
            btn.disabled = false;
        }
    });
}

function renderGlobal(contenedor) {
    const { configGlobal } = obtenerCatalogosApp();

    contenedor.innerHTML = `
        <div class="section-toolbar">
            <div>
                <h3>QRs Globales y Pie de Documento</h3>
                <p class="card-subtitle">Imágenes de Microsoft Authenticator compartidas por todas las empresas en la Hoja de Bienvenida</p>
            </div>
        </div>

        <form id="form-config-global" class="card-inner-form">
            <div class="grid-2">
                <div class="cfg-logo-slot">
                    <div class="cfg-slot-head">
                        <span>QR Authenticator — Android</span>
                        ${configGlobal.android_qr_path ? '<button type="button" class="btn btn-sm btn-soft-danger btn-quitar-qr" data-qr="android" title="Quitar QR Android"><i class="fa-regular fa-trash-can"></i> Quitar</button>' : ''}
                    </div>
                    <div class="cfg-logo-stage cfg-qr-stage-lg">
                        ${configGlobal.android_qr_path
                            ? `<img src="${escaparHtml(configGlobal.android_qr_path)}" alt="QR Android">`
                            : '<span class="slot-empty">Sin imagen cargada</span>'}
                    </div>
                    <input type="file" name="android_qr" accept="image/png,image/jpeg,image/webp" class="input-file-clean" style="margin-top:12px;">
                </div>

                <div class="cfg-logo-slot">
                    <div class="cfg-slot-head">
                        <span>QR Authenticator — iOS</span>
                        ${configGlobal.ios_qr_path ? '<button type="button" class="btn btn-sm btn-soft-danger btn-quitar-qr" data-qr="ios" title="Quitar QR iOS"><i class="fa-regular fa-trash-can"></i> Quitar</button>' : ''}
                    </div>
                    <div class="cfg-logo-stage cfg-qr-stage-lg">
                        ${configGlobal.ios_qr_path
                            ? `<img src="${escaparHtml(configGlobal.ios_qr_path)}" alt="QR iOS">`
                            : '<span class="slot-empty">Sin imagen cargada</span>'}
                    </div>
                    <input type="file" name="ios_qr" accept="image/png,image/jpeg,image/webp" class="input-file-clean" style="margin-top:12px;">
                </div>
            </div>

            <div class="form-group" style="margin-top:18px;">
                <label for="cfg-pie-pagina">Pie de página en actas impresas y PDF</label>
                <input type="text" id="cfg-pie-pagina" name="pie_pagina" maxlength="160" value="${escaparHtml(configGlobal.pie_pagina || '')}" placeholder="Gestión de Activos IT - Corporativo">
            </div>

            <div class="inline-create-footer" style="justify-content:flex-end;">
                <button type="submit" class="btn btn-primary-sm btn-auto">
                    <i class="fa-solid fa-floppy-disk"></i> Guardar configuración global
                </button>
            </div>
        </form>
    `;

    contenedor.querySelectorAll('.btn-quitar-qr').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const target = btn.dataset.qr;
            const etiqueta = target === 'ios' ? 'iOS' : 'Android';
            const conf = await confirmarAccionPokaYoke({
                titulo: `Quitar QR Authenticator (${etiqueta})`,
                mensaje: 'Se eliminará la imagen actual del QR global.',
                textoConfirmar: 'Quitar imagen',
                tono: 'warning'
            });
            if (!conf.confirmado) return;
            const fd = new FormData();
            fd.set(target === 'ios' ? 'quitar_ios_qr' : 'quitar_android_qr', '1');
            try {
                await guardarConfigGlobalFormData(fd);
                mostrarToast(`QR ${etiqueta} eliminado.`, 'info');
                await onDatosActualizadosCb();
            } catch (err) {
                mostrarToast(err.message, 'error');
            }
        });
    });

    contenedor.querySelector('#form-config-global')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = e.currentTarget.querySelector('button[type="submit"]');
        const fd = new FormData(e.currentTarget);
        btn.disabled = true;
        try {
            await guardarConfigGlobalFormData(fd);
            mostrarToast('Configuración global actualizada.', 'success');
            await onDatosActualizadosCb();
        } catch (err) {
            mostrarToast(err.message, 'error');
        } finally {
            btn.disabled = false;
        }
    });
}

function renderCatalogos(contenedor) {
    const raw = obtenerCatalogosApp().catalogosRaw || {};
    const bloques = [
        { grupo: 'tipo_equipo', titulo: 'Tipos de Equipo', placeholder: 'Ej: Docking Station' },
        { grupo: 'motivo_egreso', titulo: 'Motivos de Egreso', placeholder: 'Ej: Traslado internacional' },
        { grupo: 'condicion_devolucion', titulo: 'Condiciones de Devolución', placeholder: 'Ej: Pantalla rota' }
    ];

    contenedor.innerHTML = `
        <div class="section-toolbar">
            <div>
                <h3>Catálogos del Formulario</h3>
                <p class="card-subtitle">Personaliza las listas desplegables. Los valores con candado son requeridos por las reglas del sistema.</p>
            </div>
        </div>

        <div class="grid-3">
            ${bloques.map((b) => {
                const items = raw[b.grupo] || [];
                const protegidos = VALORES_CATALOGO_PROTEGIDOS[b.grupo] || [];
                return `
                    <div class="catalog-box">
                        <h4>${b.titulo}</h4>
                        <form class="catalog-add-form" data-grupo="${b.grupo}">
                            <input type="text" maxlength="120" required placeholder="${b.placeholder}">
                            <button type="submit" class="btn btn-sm btn-primary-sm" title="Agregar"><i class="fa-solid fa-plus"></i></button>
                        </form>
                        <ul class="catalog-list">
                            ${items.map((it) => {
                                const esProt = protegidos.includes(String(it.valor || '').trim().toLowerCase());
                                return `
                                    <li>
                                        <span>${escaparHtml(it.valor)}</span>
                                        ${esProt
                                            ? '<span class="locked-action-ico" title="Valor base del sistema protegido"><i class="fa-solid fa-lock"></i></span>'
                                            : `<button type="button" class="catalog-del-btn" data-id="${it.id}" data-valor="${escaparHtml(it.valor)}" title="Quitar">&times;</button>`}
                                    </li>
                                `;
                            }).join('')}
                        </ul>
                    </div>
                `;
            }).join('')}
        </div>
    `;

    contenedor.querySelectorAll('.catalog-add-form').forEach((form) => {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const inp = form.querySelector('input');
            const btn = form.querySelector('button[type="submit"]');
            const val = inp.value.trim();
            if (!val) return;
            btn.disabled = true;
            try {
                await agregarItemCatalogo(form.dataset.grupo, val);
                inp.value = '';
                mostrarToast(`"${val}" agregado al catálogo.`, 'success');
                await onDatosActualizadosCb();
            } catch (err) {
                mostrarToast(err.message, 'error');
            } finally {
                btn.disabled = false;
            }
        });
    });

    contenedor.querySelectorAll('.catalog-del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const conf = await confirmarAccionPokaYoke({
                titulo: `Quitar "${btn.dataset.valor}"`,
                mensaje: 'Dejará de aparecer como opción en los desplegables del formulario.',
                textoConfirmar: 'Quitar opción',
                tono: 'warning'
            });
            if (!conf.confirmado) return;
            try {
                await eliminarItemCatalogo(Number(btn.dataset.id));
                mostrarToast('Elemento eliminado del catálogo.', 'info');
                await onDatosActualizadosCb();
            } catch (err) {
                mostrarToast(err.message, 'error');
            }
        });
    });
}

export function renderizarVistaConfiguracion(onDatosActualizados) {
    onDatosActualizadosCb = onDatosActualizados;
    const panel = document.getElementById('config-panel-body');
    if (!panel) return;

    document.querySelectorAll('.cfg-subtab-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.cfgTab === subtabActiva);
    });

    if (subtabActiva === 'empresas') renderEmpresas(panel);
    else if (subtabActiva === 'sedes') renderSedes(panel);
    else if (subtabActiva === 'responsables') renderResponsables(panel);
    else if (subtabActiva === 'global') renderGlobal(panel);
    else if (subtabActiva === 'catalogos') renderCatalogos(panel);
}

export function inicializarEventosConfiguracion(onDatosActualizados) {
    onDatosActualizadosCb = onDatosActualizados;
    document.querySelectorAll('.cfg-subtab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            subtabActiva = btn.dataset.cfgTab;
            renderizarVistaConfiguracion(onDatosActualizadosCb);
        });
    });
}
