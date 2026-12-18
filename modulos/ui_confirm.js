// modulos/ui_confirm.js - Modal Poka-Yoke de confirmación explícita (sin window.confirm)
import { escaparHtml } from './formato.js';

/**
 * Muestra un modal de confirmación claro y a prueba de errores accidentales.
 * Opciones:
 * - titulo: string
 * - mensaje: string
 * - detalles: string[] (lista de impactos)
 * - textoConfirmar: string
 * - tono: 'danger' | 'warning' | 'primary'
 * - requerirTexto: string (opcional: el usuario debe escribir exactamente este texto para habilitar Confirmar)
 * - etiquetaTexto: string
 * - requerirMotivo: boolean (opcional: exige textarea con motivo >= minMotivo caracteres)
 * - minMotivo: number
 *
 * Retorna Promise<{ confirmado: boolean, motivo: string, texto: string }>
 */
export function confirmarAccionPokaYoke({
    titulo = 'Confirmar acción',
    mensaje = '',
    detalles = [],
    textoConfirmar = 'Confirmar',
    textoCancelar = 'Cancelar',
    tono = 'danger',
    requerirTexto = '',
    etiquetaTexto = '',
    requerirMotivo = false,
    minMotivo = 10
} = {}) {
    return new Promise((resolve) => {
        const modal = document.getElementById('modal-confirm');
        const box = document.getElementById('modal-confirm-box');
        if (!modal || !box) {
            resolve({ confirmado: false, motivo: '', texto: '' });
            return;
        }

        const iconMap = {
            danger: '<i class="fa-solid fa-shield-halved"></i>',
            warning: '<i class="fa-solid fa-triangle-exclamation"></i>',
            primary: '<i class="fa-solid fa-circle-question"></i>'
        };

        const btnClass = tono === 'danger'
            ? 'btn-danger-solid'
            : (tono === 'warning' ? 'btn-warning-solid' : 'btn-primary-sm');

        const listaDetalles = Array.isArray(detalles) && detalles.length
            ? `<ul class="confirm-impact-list">${detalles.map((d) => `<li>${escaparHtml(d)}</li>`).join('')}</ul>`
            : '';

        const bloqueMotivo = requerirMotivo
            ? `
                <div class="form-group">
                    <label for="confirm-motivo-input">Motivo obligatorio <span class="required-mark">*</span> <span class="label-optional">(mínimo ${minMotivo} caracteres)</span></label>
                    <textarea id="confirm-motivo-input" rows="2" maxlength="255" placeholder="Explica claramente el motivo de esta acción..."></textarea>
                    <small id="confirm-motivo-hint" class="field-hint-sm" style="margin-top:4px;display:block;"></small>
                </div>
              `
            : '';

        const bloqueTexto = requerirTexto
            ? `
                <div class="form-group">
                    <label for="confirm-typed-input">${escaparHtml(etiquetaTexto || `Escribe "${requerirTexto}" para confirmar`)} <span class="required-mark">*</span></label>
                    <input type="text" id="confirm-typed-input" autocomplete="off" placeholder="${escaparHtml(requerirTexto)}">
                </div>
              `
            : '';

        box.innerHTML = `
            <div class="confirm-head confirm-tone-${tono}">
                <span class="confirm-icon">${iconMap[tono] || iconMap.warning}</span>
                <div>
                    <h3>${escaparHtml(titulo)}</h3>
                    ${mensaje ? `<p>${escaparHtml(mensaje)}</p>` : ''}
                </div>
            </div>
            <div class="confirm-body">
                ${listaDetalles}
                ${bloqueMotivo}
                ${bloqueTexto}
            </div>
            <div class="modal-footer">
                <button type="button" id="confirm-btn-cancel" class="btn btn-outline btn-auto">${escaparHtml(textoCancelar)}</button>
                <button type="button" id="confirm-btn-ok" class="btn ${btnClass} btn-auto">${escaparHtml(textoConfirmar)}</button>
            </div>
        `;

        const btnOk = box.querySelector('#confirm-btn-ok');
        const btnCancel = box.querySelector('#confirm-btn-cancel');
        const inpMotivo = box.querySelector('#confirm-motivo-input');
        const hintMotivo = box.querySelector('#confirm-motivo-hint');
        const inpTexto = box.querySelector('#confirm-typed-input');

        const validarHabilitado = () => {
            let ok = true;
            if (requerirMotivo && inpMotivo) {
                const len = inpMotivo.value.trim().length;
                if (len < minMotivo) {
                    ok = false;
                    if (hintMotivo) {
                        const faltan = minMotivo - len;
                        hintMotivo.textContent = `Escribe al menos ${minMotivo} caracteres para habilitar el botón (faltan ${faltan}).`;
                        hintMotivo.style.color = '#b45309';
                    }
                } else if (hintMotivo) {
                    hintMotivo.textContent = `Motivo válido (${len} caracteres).`;
                    hintMotivo.style.color = '#047857';
                }
            }
            if (requerirTexto && inpTexto) {
                if (inpTexto.value.trim().toUpperCase() !== requerirTexto.trim().toUpperCase()) ok = false;
            }
            btnOk.disabled = !ok;
        };

        inpMotivo?.addEventListener('input', validarHabilitado);
        inpTexto?.addEventListener('input', validarHabilitado);
        validarHabilitado();

        const cerrar = (confirmado) => {
            modal.hidden = true;
            document.removeEventListener('keydown', onKey);
            resolve({
                confirmado,
                motivo: inpMotivo ? inpMotivo.value.trim() : '',
                texto: inpTexto ? inpTexto.value.trim() : ''
            });
        };

        const onKey = (e) => {
            if (e.key === 'Escape') cerrar(false);
        };
        document.addEventListener('keydown', onKey);

        btnCancel.addEventListener('click', () => cerrar(false));
        btnOk.addEventListener('click', () => {
            if (!btnOk.disabled) cerrar(true);
        });
        modal.onclick = (e) => {
            if (e.target === modal) cerrar(false);
        };

        modal.hidden = false;
        (inpMotivo || inpTexto || btnCancel)?.focus();
    });
}
