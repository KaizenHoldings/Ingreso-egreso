// modulos/ui_supervisor.js - Combobox / Autocomplete inteligente de Supervisor Directo
// Búsqueda en tiempo real, independiente del orden de palabras e insensible a mayúsculas y acentos.
import { buscarSupervisores } from './api.js?v=20261217c';
import { escaparHtml } from './formato.js';
import {
    abrirEnPortal,
    cerrarDePortal,
    reposicionarPortal,
    contieneObjetivoPortal
} from './ui_portal_dropdown.js?v=20261217d';

let cacheSupervisores = null;
let promesaCargaSupervisores = null;

/**
 * Normaliza un texto eliminando diacríticos/acentos, pasando a minúsculas
 * y colapsando espacios múltiples.
 */
export function normalizarTextoBusqueda(texto = '') {
    return String(texto ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Divide la consulta por espacios en tokens y retorna los supervisores
 * que contengan TODAS las palabras en cualquier orden, sin distinguir
 * mayúsculas, minúsculas ni acentos.
 */
export function filtrarSupervisoresInteligente(supervisores = [], consulta = '', excluirId = null) {
    const excluirNum = excluirId ? Number(excluirId) : null;
    const base = excluirNum
        ? supervisores.filter((emp) => Number(emp.id) !== excluirNum)
        : supervisores;

    const normQuery = normalizarTextoBusqueda(consulta);
    if (!normQuery) return base;

    const tokens = normQuery.split(' ').filter(Boolean);
    if (!tokens.length) return base;

    return base.filter((emp) => {
        const haystack = normalizarTextoBusqueda([
            emp.nombre,
            emp.apellido,
            emp.cargo,
            emp.empresa_nombre,
            emp.sede_nombre,
            emp.cedula,
            emp.correo_corporativo
        ].filter(Boolean).join(' '));
        return tokens.every((tok) => haystack.includes(tok));
    });
}

/**
 * Resalta de forma segura (XSS-safe) las coincidencias de cada token en el texto original,
 * preservando acentos y capitalización originales.
 */
export function resaltarCoincidenciasHtml(texto = '', consulta = '') {
    const original = String(texto ?? '');
    if (!original) return '';

    const tokens = Array.from(new Set(normalizarTextoBusqueda(consulta).split(' ').filter(Boolean)));
    if (!tokens.length) return escaparHtml(original);

    // Mapear cada carácter del texto original a su versión normalizada sin acentos
    const chars = Array.from(original);
    let normStr = '';
    const mapNormToOrig = [];

    chars.forEach((ch, origIdx) => {
        const folded = ch
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase();
        for (let k = 0; k < folded.length; k++) {
            normStr += folded[k];
            mapNormToOrig.push(origIdx);
        }
    });

    const marcado = new Array(chars.length).fill(false);
    tokens.forEach((tok) => {
        let pos = 0;
        while (pos <= normStr.length - tok.length) {
            const found = normStr.indexOf(tok, pos);
            if (found === -1) break;
            for (let i = found; i < found + tok.length; i++) {
                const origIdx = mapNormToOrig[i];
                if (origIdx !== undefined) marcado[origIdx] = true;
            }
            pos = found + Math.max(1, tok.length);
        }
    });

    let html = '';
    let enMarca = false;
    for (let i = 0; i < chars.length; i++) {
        if (marcado[i] && !enMarca) {
            html += '<mark class="sup-match">';
            enMarca = true;
        } else if (!marcado[i] && enMarca) {
            html += '</mark>';
            enMarca = false;
        }
        html += escaparHtml(chars[i]);
    }
    if (enMarca) html += '</mark>';
    return html;
}

export function invalidarCacheSupervisores() {
    cacheSupervisores = null;
    promesaCargaSupervisores = null;
}

export async function obtenerListaSupervisores({ forzarRecarga = false } = {}) {
    if (!forzarRecarga && Array.isArray(cacheSupervisores)) {
        return cacheSupervisores;
    }
    if (!forzarRecarga && promesaCargaSupervisores) {
        return promesaCargaSupervisores;
    }
    promesaCargaSupervisores = buscarSupervisores({ q: '' })
        .then((lista) => {
            cacheSupervisores = Array.isArray(lista) ? lista : [];
            return cacheSupervisores;
        })
        .catch((err) => {
            promesaCargaSupervisores = null;
            throw err;
        });
    return promesaCargaSupervisores;
}

/**
 * Inicializa un combobox/autocomplete accesible de Supervisor Directo.
 */
export function crearComboboxSupervisor({
    wrapEl,
    inputEl,
    dropdownEl,
    chipEl = null,
    chipTextEl = null,
    searchBoxEl = null,
    btnClearEl = null,
    getExcluirId = () => null,
    getSeleccionActual = () => ({ id: null, nombre: '' }),
    onSelect = () => {},
    onClear = () => {},
    maxRender = 1000
}) {
    if (!wrapEl || !inputEl || !dropdownEl) return null;

    let abierto = false;
    let cargando = false;
    let errorCarga = null;
    let resultadosActuales = [];
    let indiceActivo = -1;
    let destruido = false;

    const listboxId = dropdownEl.id || `sup-listbox-${Math.random().toString(36).slice(2, 8)}`;
    dropdownEl.id = listboxId;
    dropdownEl.setAttribute('role', 'listbox');
    inputEl.setAttribute('role', 'combobox');
    inputEl.setAttribute('aria-autocomplete', 'list');
    inputEl.setAttribute('aria-controls', listboxId);
    inputEl.setAttribute('aria-expanded', 'false');

    function sincronizarChip() {
        const sel = getSeleccionActual() || { id: null, nombre: '' };
        const tiene = Boolean(sel.id || sel.nombre);
        if (chipEl && chipTextEl && searchBoxEl) {
            if (tiene) {
                chipTextEl.textContent = sel.nombre || `Empleado #${sel.id}`;
                chipEl.hidden = false;
                searchBoxEl.hidden = true;
                cerrarDropdown();
            } else {
                chipEl.hidden = true;
                searchBoxEl.hidden = false;
            }
        }
    }

    function actualizarHighlightDom() {
        const items = dropdownEl.querySelectorAll('.sup-option-item');
        items.forEach((el, idx) => {
            const activo = idx === indiceActivo;
            el.classList.toggle('is-highlighted', activo);
            el.setAttribute('aria-selected', String(activo));
            if (activo) {
                inputEl.setAttribute('aria-activedescendant', el.id);
                el.scrollIntoView({ block: 'nearest' });
            }
        });
        if (indiceActivo < 0) {
            inputEl.removeAttribute('aria-activedescendant');
        }
    }

    function cerrarDropdown({ limpiarBorrador = false } = {}) {
        abierto = false;
        indiceActivo = -1;
        cerrarDePortal(dropdownEl);
        inputEl.setAttribute('aria-expanded', 'false');
        inputEl.removeAttribute('aria-activedescendant');
        if (limpiarBorrador) {
            const sel = getSeleccionActual() || { id: null, nombre: '' };
            if (!sel.id && !sel.nombre) {
                inputEl.value = '';
            }
        }
    }

    function seleccionarEmpleado(emp) {
        const nombreFull = [emp.nombre, emp.apellido].filter(Boolean).join(' ');
        inputEl.value = '';
        cerrarDropdown();
        onSelect({
            id: Number(emp.id),
            nombre: nombreFull,
            empleado: emp
        });
        sincronizarChip();
    }

    function renderizarOpciones() {
        if (destruido) return;
        const query = inputEl.value;
        const queryTrim = query.trim();

        if (cargando) {
            dropdownEl.innerHTML = '<div class="ac-empty"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Cargando supervisores...</div>';
            return;
        }

        if (errorCarga) {
            dropdownEl.innerHTML = `<div class="ac-empty sup-empty-state"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><span>${escaparHtml(errorCarga)}</span></div>`;
            return;
        }

        const totalBase = (cacheSupervisores || []).filter((e) => {
            const excl = getExcluirId();
            return !excl || Number(e.id) !== Number(excl);
        }).length;

        const filtrados = filtrarSupervisoresInteligente(cacheSupervisores || [], query, getExcluirId());
        resultadosActuales = filtrados.slice(0, maxRender);
        indiceActivo = resultadosActuales.length > 0 ? 0 : -1;

        if (!filtrados.length) {
            const msg = queryTrim
                ? `No se encontraron supervisores que coincidan con <strong>"${escaparHtml(queryTrim)}"</strong>.`
                : 'Aún no hay empleados activos disponibles para asignar como supervisor.';
            const sub = queryTrim
                ? '<span class="sup-empty-hint">Prueba buscando por nombre, apellido, cargo, empresa o cédula en cualquier orden.</span>'
                : '<span class="sup-empty-hint">Puedes dejar este campo vacío.</span>';
            dropdownEl.innerHTML = `<div class="ac-empty sup-empty-state"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><div>${msg}</div>${sub}</div>`;
            inputEl.removeAttribute('aria-activedescendant');
            return;
        }

        const frag = document.createDocumentFragment();

        const header = document.createElement('div');
        header.className = 'sup-dropdown-header';
        if (queryTrim) {
            const extra = filtrados.length > maxRender ? ` (mostrando primeros ${maxRender})` : '';
            header.textContent = `${filtrados.length} ${filtrados.length === 1 ? 'coincidencia' : 'coincidencias'}${extra}`;
        } else {
            const extra = filtrados.length > maxRender ? ` (mostrando ${maxRender} de ${totalBase})` : '';
            header.textContent = `${totalBase} ${totalBase === 1 ? 'supervisor disponible' : 'supervisores disponibles'}${extra}`;
        }
        frag.appendChild(header);

        const listEl = document.createElement('div');
        listEl.className = 'sup-options-list';

        resultadosActuales.forEach((emp, idx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = `${listboxId}-opt-${idx}`;
            btn.className = `autocomplete-item sup-option-item ${idx === indiceActivo ? 'is-highlighted' : ''}`.trim();
            btn.setAttribute('role', 'option');
            btn.setAttribute('aria-selected', String(idx === indiceActivo));

            const nombreFull = [emp.nombre, emp.apellido].filter(Boolean).join(' ');
            const cargo = String(emp.cargo || '').trim();
            const metaSecundaria = [emp.empresa_nombre, emp.sede_nombre, emp.cedula]
                .filter(Boolean)
                .map((m) => `<span class="sup-meta-pill">${resaltarCoincidenciasHtml(m, query)}</span>`)
                .join('');

            btn.innerHTML = `
                <div class="sup-option-body">
                    <div class="sup-option-name">${resaltarCoincidenciasHtml(nombreFull, query)}</div>
                    ${cargo ? `<div class="sup-option-role">${resaltarCoincidenciasHtml(cargo, query)}</div>` : ''}
                    ${metaSecundaria ? `<div class="sup-option-meta">${metaSecundaria}</div>` : ''}
                </div>
                <span class="sup-option-check" aria-hidden="true"><i class="fa-solid fa-arrow-turn-down fa-rotate-90"></i></span>
            `;

            // mousedown con preventDefault evita perder foco antes de seleccionar
            btn.addEventListener('mousedown', (ev) => {
                ev.preventDefault();
                seleccionarEmpleado(emp);
            });
            btn.addEventListener('mouseenter', () => {
                indiceActivo = idx;
                actualizarHighlightDom();
            });

            listEl.appendChild(btn);
        });

        frag.appendChild(listEl);
        dropdownEl.innerHTML = '';
        dropdownEl.appendChild(frag);
        actualizarHighlightDom();
        reposicionarPortal(dropdownEl);
    }

    async function abrirYFiltrar() {
        if (destruido) return;
        abierto = true;
        const anchorEl = searchBoxEl || inputEl;
        const enModal = Boolean(wrapEl.closest('.modal-body'));
        abrirEnPortal({
            dropdownEl,
            anchorEl,
            minWidth: enModal ? 0 : 520,
            maxWidth: enModal ? 760 : 640,
            preferirAnchoAnchor: true,
            maxHeight: enModal ? 400 : 460,
            gap: 6,
            onCerrar: () => cerrarDropdown({ limpiarBorrador: true })
        });
        inputEl.setAttribute('aria-expanded', 'true');

        if (!Array.isArray(cacheSupervisores)) {
            cargando = true;
            errorCarga = null;
            renderizarOpciones();
            try {
                await obtenerListaSupervisores();
            } catch (err) {
                errorCarga = err?.message || 'No se pudo cargar la lista de supervisores.';
            } finally {
                cargando = false;
            }
        }
        if (abierto && !destruido) {
            renderizarOpciones();
        }
    }

    const onFocus = () => {
        abrirYFiltrar();
    };

    const onInput = () => {
        if (!abierto) {
            abrirYFiltrar();
        } else {
            renderizarOpciones();
        }
    };

    const onKeyDown = (e) => {
        if (!abierto) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                abrirYFiltrar();
            }
            return;
        }

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (resultadosActuales.length > 0) {
                indiceActivo = (indiceActivo + 1) % resultadosActuales.length;
                actualizarHighlightDom();
            }
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (resultadosActuales.length > 0) {
                indiceActivo = indiceActivo <= 0 ? resultadosActuales.length - 1 : indiceActivo - 1;
                actualizarHighlightDom();
            }
        } else if (e.key === 'Enter') {
            if (resultadosActuales.length > 0 && indiceActivo >= 0) {
                e.preventDefault();
                seleccionarEmpleado(resultadosActuales[indiceActivo]);
            }
        } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            cerrarDropdown();
        } else if (e.key === 'Tab') {
            cerrarDropdown({ limpiarBorrador: true });
        }
    };

    const onDocumentClick = (e) => {
        if (destruido || !abierto) return;
        if (!contieneObjetivoPortal(e.target, wrapEl, dropdownEl)) {
            cerrarDropdown({ limpiarBorrador: true });
        }
    };

    const onClearClick = () => {
        onClear();
        inputEl.value = '';
        sincronizarChip();
        inputEl.focus();
    };

    inputEl.addEventListener('focus', onFocus);
    inputEl.addEventListener('input', onInput);
    inputEl.addEventListener('keydown', onKeyDown);
    document.addEventListener('click', onDocumentClick);
    btnClearEl?.addEventListener('click', onClearClick);

    sincronizarChip();

    return {
        sincronizar: sincronizarChip,
        cerrar: () => cerrarDropdown({ limpiarBorrador: false }),
        refrescarSiAbierto: () => {
            if (abierto) renderizarOpciones();
        },
        destruir: () => {
            destruido = true;
            cerrarDePortal(dropdownEl);
            inputEl.removeEventListener('focus', onFocus);
            inputEl.removeEventListener('input', onInput);
            inputEl.removeEventListener('keydown', onKeyDown);
            document.removeEventListener('click', onDocumentClick);
            btnClearEl?.removeEventListener('click', onClearClick);
        }
    };
}
