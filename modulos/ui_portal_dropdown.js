// modulos/ui_portal_dropdown.js - Gestor global de Portales para desplegables/popovers
// Evita recortes por overflow:hidden/auto en modales, tarjetas o tablas, asegura z-index superior
// y calcula posición/altura máxima óptima (con auto-flip arriba/abajo) dentro del viewport.

const PORTAL_ROOT_ID = 'dropdown-portal-root';
const activos = new Map(); // dropdownEl -> meta
let listenersGlobalesActivos = false;
let rafReposicion = null;

function asegurarPortalRoot() {
    let root = document.getElementById(PORTAL_ROOT_ID);
    if (!root) {
        root = document.createElement('div');
        root.id = PORTAL_ROOT_ID;
        root.className = 'dropdown-portal-root no-print';
        document.body.appendChild(root);
    }
    return root;
}

/**
 * Función pura de cálculo geométrico (exportada para pruebas unitarias).
 */
export function calcularGeometriaPortal({
    anchorRect,
    viewportWidth,
    viewportHeight,
    minWidth = 0,
    maxWidth = 640,
    preferirAnchoAnchor = true,
    maxHeight = 460,
    gap = 6,
    margin = 12
}) {
    const availW = Math.max(220, viewportWidth - margin * 2);
    let width = preferirAnchoAnchor
        ? Math.max(anchorRect.width, minWidth)
        : Math.max(minWidth, anchorRect.width);
    width = Math.min(width, maxWidth, availW);

    let left = anchorRect.left;
    if (left + width > viewportWidth - margin) {
        left = Math.max(margin, viewportWidth - margin - width);
    }
    if (left < margin) {
        left = margin;
    }

    const spaceBelow = viewportHeight - anchorRect.bottom - gap - margin;
    const spaceAbove = anchorRect.top - gap - margin;
    const abrirArriba = spaceBelow < 220 && spaceAbove > spaceBelow;
    const espacioVertical = abrirArriba ? spaceAbove : spaceBelow;
    const computedMaxHeight = Math.max(160, Math.min(maxHeight, Math.floor(espacioVertical)));

    return {
        left: Math.round(left),
        width: Math.round(width),
        maxHeight: computedMaxHeight,
        abrirArriba,
        top: abrirArriba ? null : Math.round(anchorRect.bottom + gap),
        bottom: abrirArriba ? Math.round(viewportHeight - anchorRect.top + gap) : null
    };
}

function aplicarGeometria(dropdownEl, meta) {
    if (!meta || !meta.anchorEl) return;

    if (!meta.anchorEl.isConnected) {
        cerrarDePortal(dropdownEl);
        return;
    }

    const anchorRect = meta.anchorEl.getBoundingClientRect();
    // Si el elemento ancla quedó oculto (display:none) o fuera del contenedor scrollable del modal, cerrar
    if (anchorRect.width === 0 && anchorRect.height === 0) {
        cerrarDePortal(dropdownEl);
        return;
    }
    const modalBody = meta.anchorEl.closest('.modal-body');
    if (modalBody) {
        const mbRect = modalBody.getBoundingClientRect();
        if (anchorRect.bottom < mbRect.top || anchorRect.top > mbRect.bottom) {
            cerrarDePortal(dropdownEl);
            return;
        }
    }

    const geo = calcularGeometriaPortal({
        anchorRect,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        minWidth: meta.minWidth,
        maxWidth: meta.maxWidth,
        preferirAnchoAnchor: meta.preferirAnchoAnchor,
        maxHeight: meta.maxHeight,
        gap: meta.gap,
        margin: meta.margin
    });

    dropdownEl.style.left = `${geo.left}px`;
    dropdownEl.style.width = `${geo.width}px`;
    dropdownEl.style.right = 'auto';
    dropdownEl.style.maxHeight = `${geo.maxHeight}px`;

    if (geo.abrirArriba) {
        dropdownEl.style.top = 'auto';
        dropdownEl.style.bottom = `${geo.bottom}px`;
        dropdownEl.dataset.portalPlacement = 'top';
    } else {
        dropdownEl.style.bottom = 'auto';
        dropdownEl.style.top = `${geo.top}px`;
        dropdownEl.dataset.portalPlacement = 'bottom';
    }
}

function programarReposicionGlobal() {
    if (rafReposicion !== null) return;
    rafReposicion = window.requestAnimationFrame(() => {
        rafReposicion = null;
        activos.forEach((meta, dropdownEl) => {
            if (!dropdownEl.hidden) {
                aplicarGeometria(dropdownEl, meta);
            }
        });
    });
}

function manejarScrollGlobal(e) {
    if (activos.size === 0) return;
    // Ignorar el scroll interno del propio menú desplegable
    for (const dropdownEl of activos.keys()) {
        if (e.target === dropdownEl || (e.target instanceof Node && dropdownEl.contains(e.target))) {
            return;
        }
    }
    programarReposicionGlobal();
}

function activarListenersGlobales() {
    if (listenersGlobalesActivos) return;
    listenersGlobalesActivos = true;
    window.addEventListener('resize', programarReposicionGlobal, { passive: true });
    window.addEventListener('scroll', manejarScrollGlobal, { passive: true, capture: true });
}

function desactivarListenersGlobalesSiVacio() {
    if (!listenersGlobalesActivos || activos.size > 0) return;
    listenersGlobalesActivos = false;
    window.removeEventListener('resize', programarReposicionGlobal);
    window.removeEventListener('scroll', manejarScrollGlobal, { capture: true });
}

/**
 * Monta un menú desplegable en el portal raíz del body y lo posiciona con
 * coordenadas fixed sin quedar recortado por contenedores padres.
 */
export function abrirEnPortal({
    dropdownEl,
    anchorEl,
    minWidth = 0,
    maxWidth = 640,
    preferirAnchoAnchor = true,
    maxHeight = 460,
    gap = 6,
    margin = 12,
    onCerrar = null
}) {
    if (!dropdownEl || !anchorEl) return;

    const root = asegurarPortalRoot();
    let meta = activos.get(dropdownEl);

    if (!meta) {
        const placeholder = document.createComment('portal-placeholder');
        const parentOriginal = dropdownEl.parentNode;
        if (parentOriginal && parentOriginal !== root) {
            parentOriginal.insertBefore(placeholder, dropdownEl);
        }
        meta = {
            anchorEl,
            parentOriginal,
            placeholder,
            minWidth,
            maxWidth,
            preferirAnchoAnchor,
            maxHeight,
            gap,
            margin,
            onCerrar
        };
        activos.set(dropdownEl, meta);
    } else {
        meta.anchorEl = anchorEl;
        meta.minWidth = minWidth;
        meta.maxWidth = maxWidth;
        meta.preferirAnchoAnchor = preferirAnchoAnchor;
        meta.maxHeight = maxHeight;
        meta.gap = gap;
        meta.margin = margin;
        meta.onCerrar = onCerrar;
    }

    if (dropdownEl.parentNode !== root) {
        root.appendChild(dropdownEl);
    }

    dropdownEl.classList.add('is-portal-dropdown');
    dropdownEl.hidden = false;
    aplicarGeometria(dropdownEl, meta);
    activarListenersGlobales();
}

export function reposicionarPortal(dropdownEl) {
    const meta = activos.get(dropdownEl);
    if (!meta || dropdownEl.hidden) return;
    aplicarGeometria(dropdownEl, meta);
}

/**
 * Cierra el desplegable y lo devuelve a su posición original en el DOM
 * (o lo elimina si el modal/padre original ya no existe).
 */
export function cerrarDePortal(dropdownEl) {
    if (!dropdownEl) return;
    dropdownEl.hidden = true;
    dropdownEl.classList.remove('is-portal-dropdown');
    dropdownEl.removeAttribute('data-portal-placement');
    dropdownEl.style.left = '';
    dropdownEl.style.right = '';
    dropdownEl.style.top = '';
    dropdownEl.style.bottom = '';
    dropdownEl.style.width = '';
    dropdownEl.style.maxHeight = '';

    const meta = activos.get(dropdownEl);
    if (meta) {
        activos.delete(dropdownEl);
        if (meta.placeholder && meta.placeholder.parentNode) {
            meta.placeholder.parentNode.insertBefore(dropdownEl, meta.placeholder);
            meta.placeholder.remove();
        } else if (meta.parentOriginal && meta.parentOriginal.isConnected) {
            meta.parentOriginal.appendChild(dropdownEl);
        } else if (dropdownEl.parentNode && dropdownEl.parentNode.id === PORTAL_ROOT_ID) {
            dropdownEl.remove();
        }
    }

    desactivarListenersGlobalesSiVacio();
}

export function cerrarTodosLosPortales() {
    const lista = Array.from(activos.entries());
    lista.forEach(([dropdownEl, meta]) => {
        if (typeof meta.onCerrar === 'function') {
            meta.onCerrar();
        } else {
            cerrarDePortal(dropdownEl);
        }
    });
}

export function contieneObjetivoPortal(target, ...elementos) {
    if (!(target instanceof Node)) return false;
    return elementos.some((el) => el && el.contains(target));
}
