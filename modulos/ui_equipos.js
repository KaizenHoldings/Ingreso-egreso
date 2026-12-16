// modulos/ui_equipos.js - Editor Poka-Yoke de hardware con bloqueo de equipos vinculados a BD
import { TIPOS_EQUIPO_BASE, CONDICIONES_DEVOLUCION } from './constantes.js';

function crearCampoSelect({ id, etiqueta, opciones, valorActual, disabled = false, extraClass = '', onChange }) {
    const wrap = document.createElement('div');
    wrap.className = `equipo-field ${extraClass}`.trim();

    const lbl = document.createElement('label');
    lbl.htmlFor = id;
    lbl.textContent = etiqueta;

    const sel = document.createElement('select');
    sel.id = id;
    if (disabled) {
        sel.disabled = true;
        sel.classList.add('is-locked-field');
    }

    opciones.forEach((op) => {
        const opt = document.createElement('option');
        opt.value = op;
        opt.textContent = op;
        if (op === valorActual) opt.selected = true;
        sel.appendChild(opt);
    });

    sel.addEventListener('change', (e) => onChange(e.target.value));
    wrap.append(lbl, sel);
    return wrap;
}

function crearCampoTexto({ id, etiqueta, placeholder, valorActual, maxlength = 100, uppercaseNoSpaces = false, readonly = false, onInput }) {
    const wrap = document.createElement('div');
    wrap.className = 'equipo-field';

    const lbl = document.createElement('label');
    lbl.htmlFor = id;
    lbl.textContent = etiqueta;

    const inp = document.createElement('input');
    inp.id = id;
    inp.type = 'text';
    inp.maxLength = maxlength;
    inp.value = valorActual || '';
    inp.placeholder = placeholder;
    if (readonly) {
        inp.readOnly = true;
        inp.classList.add('is-locked-field');
        inp.title = 'Dato maestro bloqueado desde inventario BD';
    }
    inp.addEventListener('input', (e) => {
        let val = e.target.value;
        if (uppercaseNoSpaces) {
            val = val.replace(/\s+/g, '').toUpperCase();
            if (e.target.value !== val) e.target.value = val;
        }
        onInput(val);
    });

    wrap.append(lbl, inp);
    return wrap;
}

export function renderizarEditorEquipos({
    contenedor,
    equipos,
    esEgreso,
    tiposEquipo = TIPOS_EQUIPO_BASE,
    condicionesDevolucion = CONDICIONES_DEVOLUCION,
    onCambio,
    onEliminar
}) {
    if (!contenedor) return;
    contenedor.innerHTML = '';

    if (equipos.length === 0) {
        const msg = esEgreso
            ? 'Este colaborador no tiene equipos activos asignados en inventario. Si no devuelve equipos, puedes desactivar esta sección.'
            : 'No hay equipos agregados. Selecciona uno del inventario disponible o pulsa <strong>Nuevo equipo</strong>.';
        contenedor.innerHTML = `<div class="equipos-vacio">${msg}</div>`;
        return;
    }

    const frag = document.createDocumentFragment();

    equipos.forEach((eq, index) => {
        const bloqueadoDesdeBd = Boolean(eq.equipoDbId);
        const esCondicionInc = esEgreso && String(eq.condicion || '').trim().toLowerCase() !== 'buen estado';

        const fila = document.createElement('div');
        fila.className = `equipo-item-row ${esEgreso ? 'is-egreso' : ''} ${bloqueadoDesdeBd ? 'is-linked-db' : ''} ${esCondicionInc ? 'is-incident-row' : ''}`.trim();
        fila.dataset.equipoId = String(eq.id);

        const badge = document.createElement('div');
        badge.className = 'equipo-index-badge';
        badge.title = bloqueadoDesdeBd
            ? 'Equipo vinculado al inventario maestro (datos técnicos protegidos)'
            : 'Equipo nuevo (se registrará en inventario al guardar)';
        badge.innerHTML = bloqueadoDesdeBd
            ? `<span>#${index + 1}</span><i class="fa-solid fa-lock badge-db-ico" aria-hidden="true"></i>`
            : `#${index + 1}`;
        fila.appendChild(badge);

        // Campo Tipo
        const listaTipos = tiposEquipo.length ? tiposEquipo : TIPOS_EQUIPO_BASE;
        const opcionesTipo = listaTipos.includes(eq.tipo) ? listaTipos : [eq.tipo, ...listaTipos];

        fila.appendChild(crearCampoSelect({
            id: `eq-${eq.id}-tipo`,
            etiqueta: 'Tipo',
            opciones: opcionesTipo,
            valorActual: eq.tipo,
            disabled: bloqueadoDesdeBd,
            onChange: (val) => {
                eq.tipo = val;
                onCambio();
            }
        }));

        // Campos Marca, Modelo, Serial (bloqueados si provienen del inventario BD)
        const camposTexto = [
            { clave: 'marca', etiqueta: 'Marca', placeholder: 'Ej: Lenovo', maxlength: 100, upper: false },
            { clave: 'modelo', etiqueta: 'Modelo', placeholder: 'Ej: ThinkPad T14', maxlength: 120, upper: false },
            { clave: 'serie', etiqueta: 'Serial', placeholder: 'Ej: PF42K9X1', maxlength: 120, upper: true }
        ];

        camposTexto.forEach(({ clave, etiqueta, placeholder, maxlength, upper }) => {
            fila.appendChild(crearCampoTexto({
                id: `eq-${eq.id}-${clave}`,
                etiqueta,
                placeholder,
                valorActual: eq[clave],
                maxlength,
                uppercaseNoSpaces: upper,
                readonly: bloqueadoDesdeBd,
                onInput: (val) => {
                    eq[clave] = val;
                    onCambio();
                }
            }));
        });

        // Condición de devolución (solo en modo Egreso — siempre editable)
        if (esEgreso) {
            const listaCond = condicionesDevolucion.length ? condicionesDevolucion : CONDICIONES_DEVOLUCION;
            const opcionesCond = listaCond.includes(eq.condicion) ? listaCond : [eq.condicion, ...listaCond];
            fila.appendChild(crearCampoSelect({
                id: `eq-${eq.id}-condicion`,
                etiqueta: 'Condición',
                opciones: opcionesCond,
                valorActual: eq.condicion,
                onChange: (val) => {
                    eq.condicion = val;
                    const inc = String(val || '').trim().toLowerCase() !== 'buen estado';
                    fila.classList.toggle('is-incident-row', inc);
                    onCambio();
                }
            }));
        }

        // Acción quitar
        const wrapAccion = document.createElement('div');
        wrapAccion.className = 'equipo-action-cell';
        const btnQuitar = document.createElement('button');
        btnQuitar.type = 'button';
        btnQuitar.className = 'btn-remove-equipo';
        btnQuitar.title = esEgreso && eq.asignacionId
            ? `Excluir equipo #${index + 1} de esta devolución (seguirá asignado)`
            : `Quitar equipo #${index + 1}`;
        btnQuitar.setAttribute('aria-label', btnQuitar.title);
        btnQuitar.innerHTML = '<i class="fa-regular fa-trash-can" aria-hidden="true"></i>';
        btnQuitar.addEventListener('click', () => {
            fila.classList.add('is-removing');
            setTimeout(() => onEliminar(eq.id), 180);
        });
        wrapAccion.appendChild(btnQuitar);
        fila.appendChild(wrapAccion);

        frag.appendChild(fila);
    });

    contenedor.appendChild(frag);
}
