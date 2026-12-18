// modulos/exportador.js - Servicio local de exportación a PDF e impresión nativa
import { generarNombreArchivoPdf } from './formato.js?v=20261218c';
import { construirPaginasActa } from './plantillas.js?v=20261218e';

/**
 * Pre-decodifica en memoria todas las imágenes presentes en el HTML
 * para que html2canvas las capture de inmediato sin cortes ni imágenes vacías.
 */
function precargarImagenesHtml(html, timeoutMs = 3000) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const fuentes = Array.from(doc.querySelectorAll('img'))
        .map((img) => img.getAttribute('src'))
        .filter(Boolean);

    if (fuentes.length === 0) return Promise.resolve();

    return Promise.all(
        fuentes.map(
            (src) =>
                new Promise((resolve) => {
                    const img = new Image();
                    const done = () => {
                        clearTimeout(timer);
                        resolve();
                    };
                    const timer = setTimeout(done, timeoutMs);
                    img.onload = () => {
                        if (typeof img.decode === 'function') {
                            img.decode().catch(() => {}).finally(done);
                        } else {
                            done();
                        }
                    };
                    img.onerror = done;
                    img.src = src;
                })
        )
    );
}

/**
 * Construye un nodo DOM desacoplado en flujo normal (sin position:fixed ni left negativo,
 * ya que html2pdf.js gestiona su propio overlay invisible en (0,0) al capturar con html2canvas).
 */
function construirContenedorExportacion(paginas) {
    const wrapper = document.createElement('div');
    wrapper.style.width = '750px';
    wrapper.style.background = '#ffffff';
    wrapper.style.color = '#1e293b';

    paginas.forEach((paginaHtml, idx) => {
        const seccion = document.createElement('div');
        seccion.style.background = '#ffffff';
        seccion.style.width = '100%';
        seccion.innerHTML = paginaHtml;
        wrapper.appendChild(seccion);

        if (idx < paginas.length - 1) {
            const salto = document.createElement('div');
            salto.className = 'html2pdf__page-break';
            wrapper.appendChild(salto);
        }
    });

    return wrapper;
}

export async function exportarActaPdf(datos) {
    const paginas = construirPaginasActa(datos);
    if (!paginas || paginas.length === 0) {
        throw new Error('Selecciona al menos una sección para generar el acta.');
    }

    if (typeof window.html2pdf === 'undefined') {
        throw new Error('La librería html2pdf no está disponible (verifica tu conexión o usa el botón Imprimir / Guardar como PDF).');
    }

    const htmlCombinado = paginas.join('');
    await precargarImagenesHtml(htmlCombinado);

    const contenedor = construirContenedorExportacion(paginas);

    // Guardar y restablecer posición de scroll para evitar desplazamientos de captura en html2canvas
    const scrollXPrevio = window.scrollX;
    const scrollYPrevio = window.scrollY;
    window.scrollTo(0, 0);

    try {
        await window.html2pdf()
            .set({
                margin: [0.3, 0.3, 0.3, 0.3],
                filename: generarNombreArchivoPdf(datos),
                image: { type: 'png', quality: 0.98 },
                html2canvas: {
                    scale: 2,
                    useCORS: true,
                    backgroundColor: '#ffffff',
                    scrollX: 0,
                    scrollY: 0
                },
                jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' },
                pagebreak: { mode: ['legacy', 'css'] }
            })
            .from(contenedor)
            .save();
    } finally {
        window.scrollTo(scrollXPrevio, scrollYPrevio);
    }
}

export function imprimirActa() {
    window.print();
}
