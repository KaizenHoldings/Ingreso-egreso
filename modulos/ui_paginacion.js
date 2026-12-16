// modulos/ui_paginacion.js - Componente reutilizable de paginación (10 / 20 / 30 por página)

export const OPCIONES_POR_PAGINA = [10, 20, 30];

export function crearEstadoPaginacion(porPaginaInicial = 10) {
    const tam = OPCIONES_POR_PAGINA.includes(Number(porPaginaInicial)) ? Number(porPaginaInicial) : 10;
    return { pagina: 1, porPagina: tam };
}

export function paginarLista(items, estadoPag) {
    const lista = Array.isArray(items) ? items : [];
    const totalItems = lista.length;
    const porPagina = OPCIONES_POR_PAGINA.includes(Number(estadoPag?.porPagina))
        ? Number(estadoPag.porPagina)
        : 10;
    const totalPaginas = Math.max(1, Math.ceil(totalItems / porPagina));
    const paginaActual = Math.min(Math.max(1, Number(estadoPag?.pagina) || 1), totalPaginas);

    if (estadoPag) {
        estadoPag.pagina = paginaActual;
        estadoPag.porPagina = porPagina;
    }

    const idxInicio = (paginaActual - 1) * porPagina;
    const itemsPagina = lista.slice(idxInicio, idxInicio + porPagina);
    const inicio = totalItems === 0 ? 0 : idxInicio + 1;
    const fin = Math.min(idxInicio + itemsPagina.length, totalItems);

    return {
        itemsPagina,
        paginaActual,
        porPagina,
        totalItems,
        totalPaginas,
        inicio,
        fin
    };
}

function construirRangoPaginas(actual, total) {
    if (total <= 7) {
        return Array.from({ length: total }, (_, i) => i + 1);
    }
    const paginas = [1];
    const izq = Math.max(2, actual - 1);
    const der = Math.min(total - 1, actual + 1);

    if (izq > 2) paginas.push('...');
    for (let p = izq; p <= der; p++) paginas.push(p);
    if (der < total - 1) paginas.push('...');

    paginas.push(total);
    return paginas;
}

export function renderizarPaginacion(contenedor, meta, { onCambioPagina, onCambioPorPagina, etiqueta = 'registros' }) {
    if (!contenedor) return;

    if (!meta || meta.totalItems === 0) {
        contenedor.innerHTML = '';
        contenedor.hidden = true;
        return;
    }

    contenedor.hidden = false;
    const rango = construirRangoPaginas(meta.paginaActual, meta.totalPaginas);

    const opcionesHtml = OPCIONES_POR_PAGINA.map((n) => `
        <option value="${n}" ${meta.porPagina === n ? 'selected' : ''}>${n}</option>
    `).join('');

    const botonesPaginasHtml = rango.map((item) => {
        if (item === '...') {
            return '<span class="pag-ellipsis" aria-hidden="true">…</span>';
        }
        const activa = item === meta.paginaActual;
        return `
            <button type="button"
                    class="pag-btn ${activa ? 'active' : ''}"
                    data-page="${item}"
                    aria-label="Página ${item}"
                    ${activa ? 'aria-current="page"' : ''}>
                ${item}
            </button>
        `;
    }).join('');

    contenedor.innerHTML = `
        <div class="pagination-bar">
            <div class="pagination-left">
                <label class="pag-size-label">
                    <span>Mostrar</span>
                    <select class="pag-size-select" aria-label="Cantidad de ${etiqueta} por página">
                        ${opcionesHtml}
                    </select>
                    <span>por página</span>
                </label>
                <span class="pag-summary">
                    Mostrando <strong>${meta.inicio}–${meta.fin}</strong> de <strong>${meta.totalItems}</strong> ${etiqueta}
                </span>
            </div>

            <div class="pagination-controls" role="navigation" aria-label="Paginación de ${etiqueta}">
                <button type="button" class="pag-btn pag-nav" data-page="1" title="Primera página" aria-label="Primera página" ${meta.paginaActual <= 1 ? 'disabled' : ''}>
                    <i class="fa-solid fa-angles-left" aria-hidden="true"></i>
                </button>
                <button type="button" class="pag-btn pag-nav" data-page="${meta.paginaActual - 1}" title="Página anterior" aria-label="Página anterior" ${meta.paginaActual <= 1 ? 'disabled' : ''}>
                    <i class="fa-solid fa-chevron-left" aria-hidden="true"></i>
                </button>
                <div class="pag-pages-group">
                    ${botonesPaginasHtml}
                </div>
                <button type="button" class="pag-btn pag-nav" data-page="${meta.paginaActual + 1}" title="Página siguiente" aria-label="Página siguiente" ${meta.paginaActual >= meta.totalPaginas ? 'disabled' : ''}>
                    <i class="fa-solid fa-chevron-right" aria-hidden="true"></i>
                </button>
                <button type="button" class="pag-btn pag-nav" data-page="${meta.totalPaginas}" title="Última página" aria-label="Última página" ${meta.paginaActual >= meta.totalPaginas ? 'disabled' : ''}>
                    <i class="fa-solid fa-angles-right" aria-hidden="true"></i>
                </button>
            </div>
        </div>
    `;

    contenedor.querySelector('.pag-size-select')?.addEventListener('change', (e) => {
        const nuevoTam = Number(e.target.value);
        if (onCambioPorPagina) onCambioPorPagina(nuevoTam);
    });

    contenedor.querySelectorAll('.pag-btn[data-page]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const p = Number(btn.dataset.page);
            if (!Number.isNaN(p) && p !== meta.paginaActual && p >= 1 && p <= meta.totalPaginas) {
                if (onCambioPagina) onCambioPagina(p);
            }
        });
    });
}
