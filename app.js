// app.js - Orquestador UI Poka-Yoke del Generador de Actas IT conectado a PHP + MySQL
import {
    cargarBootstrap,
    buscarColaboradores,
    buscarSupervisores,
    buscarColaboradorPorCedula,
    obtenerColaborador,
    egresarColaboradorSinEquipos,
    listarEquipos,
    guardarActaEnBd
} from './modulos/api.js';
import { sugerirCorreo, escaparHtml, filtrarEquiposValidos } from './modulos/formato.js';
import {
    hidratarCatalogosDesdeApi,
    obtenerCatalogosApp,
    obtenerEmpresasConfiguradas,
    obtenerSedesParaEmpresa,
    obtenerResponsablesActivos,
    obtenerEstado,
    reiniciarEstado,
    marcarActaComoModificada,
    marcarActaComoGuardada,
    aplicarEmpresaEnEstado,
    aplicarSedeEnEstado,
    aplicarResponsableEnEstado,
    cargarColaboradorEnEstado,
    desvincularColaboradorEnEstado,
    agregarEquipoEnEstado,
    eliminarEquipoEnEstado
} from './modulos/estado.js';
import {
    validarEstadoActa,
    dividirCedulaVE,
    combinarCedulaVE,
    tieneIncidenciaDevolucion,
    MAX_EQUIPOS_POR_ACTA
} from './modulos/validacion.js?v=20261216a';
import { construirPaginasActaDetalladas } from './modulos/plantillas.js?v=20261211c';
import { exportarActaPdf, imprimirActa } from './modulos/exportador.js';
import { mostrarToast } from './modulos/ui_toast.js';
import { confirmarAccionPokaYoke } from './modulos/ui_confirm.js';
import { renderizarEditorEquipos } from './modulos/ui_equipos.js';
import { renderizarVistaConfiguracion, inicializarEventosConfiguracion } from './modulos/ui_config.js';
import { cargarHistorialActas, inicializarEventosHistorial } from './modulos/ui_historial.js';
import { cargarVistaInventario, inicializarEventosInventario } from './modulos/ui_inventario.js';

let correoEditadoManualmente = false;
let vistaPreviaGenerada = false;
let vistaActiva = 'generar';
let stockDisponibleCache = [];
let timerBusquedaEgreso = null;
let timerLookupCedula = null;
let timerBusquedaSupervisor = null;
let colabDetectadoPorCedula = null;

const $ = (id) => document.getElementById(id);

function formularioTieneCambiosSinGuardar() {
    const estado = obtenerEstado();
    if (estado.actaGuardadaId) return false;
    const tieneTexto = Boolean(
        estado.nombre.trim() ||
        estado.apellido.trim() ||
        estado.cedula.trim() ||
        estado.correo.trim() ||
        estado.claveTemporal.trim() ||
        estado.observaciones.trim()
    );
    const tieneEquipoConDetalle = estado.equipos.some((eq) =>
        Boolean(eq.equipoDbId || eq.marca.trim() || eq.modelo.trim() || eq.serie.trim())
    );
    return tieneTexto || tieneEquipoConDetalle;
}

// ============================================================================
// Navegación entre vistas principales
// ============================================================================

function cambiarVista(nuevaVista) {
    vistaActiva = nuevaVista;
    document.querySelectorAll('.main-nav-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.view === nuevaVista);
    });
    document.querySelectorAll('.app-view').forEach((sec) => {
        sec.hidden = sec.id !== `view-${nuevaVista}`;
    });

    const btnLimpiar = $('btn-limpiar');
    if (btnLimpiar) btnLimpiar.style.display = nuevaVista === 'generar' ? 'inline-flex' : 'none';

    if (nuevaVista === 'historial') {
        cargarHistorialActas();
    } else if (nuevaVista === 'inventario') {
        cargarVistaInventario();
    } else if (nuevaVista === 'config') {
        renderizarVistaConfiguracion(recargarDatosDesdeServidor);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ============================================================================
// Sincronización Catálogos BD -> Selects y Estado -> DOM
// ============================================================================

function cargarSelectEmpresas() {
    const select = $('empresa-select');
    if (!select) return;
    select.innerHTML = '';

    const empresas = obtenerEmpresasConfiguradas(true);
    if (!empresas.length) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'Configura una empresa primero...';
        select.appendChild(opt);
        return;
    }

    empresas.forEach((company) => {
        const opt = document.createElement('option');
        opt.value = String(company.id);
        opt.textContent = company.nombre;
        select.appendChild(opt);
    });
}

function cargarSelectSedes(empresaDbId = null) {
    const select = $('sede-select');
    if (!select) return;
    select.innerHTML = '';

    const sedes = obtenerSedesParaEmpresa(empresaDbId);
    if (!sedes.length) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'Sede Principal';
        select.appendChild(opt);
        return;
    }

    sedes.forEach((s) => {
        const opt = document.createElement('option');
        opt.value = String(s.id);
        opt.textContent = s.direccion ? `${s.nombre} (${s.direccion})` : s.nombre;
        select.appendChild(opt);
    });
}

function cargarSelectResponsables() {
    const select = $('responsable-ti-select');
    if (!select) return;
    select.innerHTML = '';

    const responsables = obtenerResponsablesActivos();
    if (!responsables.length) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'Sistema IT';
        select.appendChild(opt);
        return;
    }

    responsables.forEach((r) => {
        const opt = document.createElement('option');
        opt.value = String(r.id);
        opt.textContent = r.cargo ? `${r.nombre} — ${r.cargo}` : r.nombre;
        select.appendChild(opt);
    });
}

function cargarSelectMotivos() {
    const select = $('motivo-egreso');
    if (!select) return;
    select.innerHTML = '';
    obtenerCatalogosApp().motivosEgreso.forEach((motivo) => {
        const opt = document.createElement('option');
        opt.value = motivo;
        opt.textContent = motivo;
        select.appendChild(opt);
    });
}

function sincronizarCedulaEnDom(cedula) {
    const { prefijo, numero } = dividirCedulaVE(cedula);
    const selPref = $('colab-cedula-prefijo');
    const inpNum = $('colab-cedula');
    if (selPref) selPref.value = prefijo;
    if (inpNum) inpNum.value = numero;
}

function sincronizarSupervisorEnDom() {
    const estado = obtenerEstado();
    const chip = $('colab-supervisor-chip');
    const chipText = $('colab-supervisor-chip-text');
    const searchBox = $('colab-supervisor-search-box');
    const inputSup = $('colab-supervisor');
    const tieneSupervisor = Boolean(estado.supervisorId || estado.supervisor);

    if (chip && chipText && searchBox) {
        if (tieneSupervisor) {
            chipText.textContent = estado.supervisor || `Empleado #${estado.supervisorId}`;
            chip.hidden = false;
            searchBox.hidden = true;
        } else {
            chip.hidden = true;
            searchBox.hidden = false;
            if (inputSup) inputSup.value = '';
        }
    }
}

function actualizarBloqueoIdentidad() {
    const estado = obtenerEstado();
    const bloqueada = estado.colaboradorDesdeBd && Boolean(estado.colaboradorId);

    const badge = $('badge-identidad-bloqueada');
    if (badge) badge.hidden = !bloqueada;

    const camposTexto = ['colab-nombre', 'colab-apellido', 'colab-cedula'];
    camposTexto.forEach((id) => {
        const el = $(id);
        if (el) {
            el.readOnly = bloqueada;
            el.classList.toggle('is-locked-field', bloqueada);
        }
    });

    const selects = ['colab-tipo', 'colab-cedula-prefijo'];
    selects.forEach((id) => {
        const el = $(id);
        if (el) {
            el.disabled = bloqueada;
            el.classList.toggle('is-locked-field', bloqueada);
        }
    });

    const wrapManual = $('wrap-egreso-manual-opt');
    if (wrapManual) {
        wrapManual.style.display = (estado.tipoActa === 'egreso' && !bloqueada) ? 'block' : 'none';
    }
    const chkManual = $('toggle-egreso-manual');
    if (chkManual) chkManual.checked = Boolean(estado.egresoManualExcepcional);

    // Banner de detalle de equipos actuales SOLO cuando el colaborador ya tiene equipos en custodia
    const bannerIng = $('banner-equipos-actuales-colab');
    const txtIng = $('texto-equipos-actuales-colab');
    if (bannerIng && txtIng) {
        const previos = estado.equiposPreviosAsignados || [];
        if (estado.tipoActa === 'ingreso' && bloqueada && previos.length > 0) {
            const nombreFull = [estado.nombre, estado.apellido].filter(Boolean).join(' ');
            const detallePrev = previos.map((e) => `${e.tipo} ${e.marca || ''} (${e.serial || 'S/N'})`).join(', ');
            txtIng.textContent = `${nombreFull} conserva actualmente: ${detallePrev}`;
            bannerIng.hidden = false;
            if ($('alerta-cedula-existente')) $('alerta-cedula-existente').hidden = true;
        } else {
            bannerIng.hidden = true;
            if (bloqueada && $('alerta-cedula-existente')) $('alerta-cedula-existente').hidden = true;
        }
    }
}

function actualizarEstadoObservaciones() {
    const estado = obtenerEstado();
    const esEgreso = estado.tipoActa === 'egreso';
    const obligatorio = tieneIncidenciaDevolucion(estado);
    const wrap = $('wrap-observaciones');
    const lbl = $('label-observaciones');
    const txt = $('acta-observaciones');

    if (wrap) wrap.classList.toggle('obs-required-alert', obligatorio);
    if (lbl) {
        if (obligatorio) {
            lbl.innerHTML = 'Observaciones de incidencia <span class="required-mark" aria-hidden="true">*</span> <span class="label-optional obs-alert-hint">(obligatorio — detalla el daño, desgaste o motivo de no devolución)</span>';
        } else if (esEgreso) {
            lbl.innerHTML = estado.devolucionParcial
                ? 'Observaciones <span class="label-optional" id="hint-observaciones">(opcional — visible en el Acta de Devolución)</span>'
                : 'Observaciones <span class="label-optional" id="hint-observaciones">(opcional — visible en el Acta de Egreso)</span>';
        } else {
            lbl.innerHTML = 'Observaciones <span class="label-optional" id="hint-observaciones">(opcional — visible en el Acta de Entrega)</span>';
        }
    }
    if (txt) {
        txt.placeholder = esEgreso
            ? 'Estado físico de recepción, cargador o accesorios devueltos, detalles de baja...'
            : 'Notas adicionales, cargador, mouse o accesorios incluidos en la entrega...';
    }
    if (!obligatorio) {
        limpiarErrorCampo('acta-observaciones');
    }
}

function actualizarResumenActivos() {
    const estado = obtenerEstado();
    const setIndicador = (dotId, labelId, prefijo, disponible) => {
        const dot = $(dotId);
        const label = $(labelId);
        if (dot) dot.classList.toggle('is-fallback', !disponible);
        if (label) label.textContent = prefijo;
    };

    setIndicador('dot-logo', 'label-logo', estado.logoVariante === 'vertical' ? 'Logo V' : 'Logo H', Boolean(estado.empresaLogo));
    setIndicador('dot-wifi', 'label-wifi', 'Wi-Fi', Boolean(estado.wifiQr));
    setIndicador('dot-android', 'label-android', 'Android', Boolean(estado.androidQr));
    setIndicador('dot-ios', 'label-ios', 'iOS', Boolean(estado.iosQr));

    const logoBox = $('logo-mini-box');
    const logoImg = $('logo-mini-img');
    if (logoBox && logoImg) {
        if (estado.empresaLogo) {
            logoImg.src = estado.empresaLogo;
            logoBox.hidden = false;
        } else {
            logoImg.removeAttribute('src');
            logoBox.hidden = true;
        }
    }

    const alertaDom = $('alerta-dominio-empresa');
    if (alertaDom) {
        const mostrarAvisoDom = estado.tipoActa === 'ingreso' && estado.incluirBienvenida && !estado.empresaDominio;
        alertaDom.hidden = !mostrarAvisoDom;
    }
}

function restablecerVisibilidadClave() {
    const input = $('colab-clave');
    const icon = $('icon-toggle-clave');
    const btn = $('btn-toggle-clave');
    if (input) input.type = 'text';
    if (icon) icon.className = 'fa-regular fa-eye-slash';
    if (btn) btn.setAttribute('aria-label', 'Ocultar clave temporal');
}

function actualizarHintCorreo() {
    const hintCorreo = $('hint-correo-auto');
    if (!hintCorreo) return;
    const estado = obtenerEstado();
    if (correoEditadoManualmente) {
        hintCorreo.textContent = '(personalizado)';
    } else if (estado.empresaDominio) {
        hintCorreo.textContent = `(sugerido @${estado.empresaDominio})`;
    } else {
        hintCorreo.textContent = '(editable · configura el dominio en Empresas)';
    }
}

function actualizarSugerenciaCorreo() {
    actualizarHintCorreo();
    if (correoEditadoManualmente) return;
    const estado = obtenerEstado();
    const sugerido = sugerirCorreo({
        tipo: estado.tipoColaborador,
        nombre: estado.nombre,
        apellido: estado.apellido,
        dominio: estado.empresaDominio
    });
    estado.correo = sugerido;
    const inputCorreo = $('colab-correo');
    if (inputCorreo) inputCorreo.value = sugerido;
    if (sugerido) limpiarErrorCampo('colab-correo');
}

function actualizarIndicadorGuardado() {
    const estado = obtenerEstado();
    const badge = $('badge-acta-guardada');
    if (badge) {
        if (estado.codigoActa) {
            badge.innerHTML = `<i class="fa-solid fa-check"></i> Guardada · ${escaparHtml(estado.codigoActa)}`;
            badge.hidden = false;
        } else {
            badge.hidden = true;
        }
    }

    const btnReemplazo = $('btn-continuar-reemplazo');
    if (btnReemplazo) {
        const mostrar = Boolean(
            estado.tipoActa === 'egreso' &&
            estado.devolucionParcial &&
            estado.actaGuardadaId &&
            estado.colaboradorId
        );
        btnReemplazo.hidden = !mostrar;
    }
}

function actualizarResumenFormulario() {
    const estado = obtenerEstado();
    const esEgreso = estado.tipoActa === 'egreso';
    const contadorEl = $('contador-equipos');
    const summaryEl = $('form-summary-text');

    const cantidadEquipos = estado.equipos.length;
    if (contadorEl) {
        contadorEl.textContent = cantidadEquipos === 0
            ? 'Sin equipos'
            : cantidadEquipos === 1
                ? '1 equipo'
                : `${cantidadEquipos} equipos`;
    }

    const btnAgregar = $('btn-agregar-equipo');
    if (btnAgregar) {
        btnAgregar.disabled = cantidadEquipos >= MAX_EQUIPOS_POR_ACTA;
    }

    if (summaryEl) {
        const seccionesActivas = [];
        if (esEgreso ? estado.incluirCuenta : estado.incluirBienvenida) {
            seccionesActivas.push(esEgreso ? 'Baja de accesos' : 'Hoja de Bienvenida');
        }
        if (estado.incluirEquipos) {
            seccionesActivas.push(esEgreso ? 'Devolución' : 'Entrega');
        }

        const prefijoModo = esEgreso
            ? (estado.devolucionParcial ? 'Devolución / Cambio (sigue activo)' : 'Acta de Egreso definitivo')
            : (estado.colaboradorDesdeBd && estado.estadoColaboradorOriginal === 'activo' ? 'Entrega adicional' : 'Acta de Ingreso');
        if (seccionesActivas.length === 0) {
            summaryEl.textContent = `${prefijoModo} · Activa al menos una sección`;
        } else {
            const detalleEquipos = estado.incluirEquipos
                ? ` · ${cantidadEquipos} ${cantidadEquipos === 1 ? 'equipo' : 'equipos'}`
                : '';
            summaryEl.textContent = `${prefijoModo} · ${seccionesActivas.join(' + ')}${detalleEquipos}`;
        }
    }

    actualizarEstadoObservaciones();
    actualizarIndicadorGuardado();
}

function actualizarBannerColaboradorCargado() {
    const estado = obtenerEstado();
    const banner = $('colab-cargado-banner');
    const texto = $('colab-cargado-texto');
    const btnRapido = $('btn-egreso-rapido-banner');
    const btnDesvTxt = $('btn-desvincular-colab-txt');
    if (!banner || !texto) return;

    if (estado.colaboradorDesdeBd && estado.colaboradorId) {
        const full = [estado.nombre, estado.apellido].filter(Boolean).join(' ');
        const ced = estado.cedula ? ` (${estado.cedula})` : '';
        if (estado.tipoActa === 'egreso') {
            const nEq = (estado.equiposPreviosAsignados || []).length;
            if (nEq === 0) {
                texto.textContent = `${full}${ced} · 0 equipos en custodia (listo para baja de accesos o egreso rápido)`;
            } else {
                texto.textContent = `${full}${ced} · ${nEq} ${nEq === 1 ? 'equipo asignado cargado' : 'equipos asignados cargados'}`;
            }
            if (btnRapido) {
                const ocultarRapido = nEq > 0;
                btnRapido.hidden = ocultarRapido;
                btnRapido.style.display = ocultarRapido ? 'none' : 'inline-flex';
            }
            if (btnDesvTxt) btnDesvTxt.textContent = 'Cambiar';
        } else {
            const nEq = (estado.equiposPreviosAsignados || []).length;
            const correoInfo = estado.correo ? ` · ${estado.correo}` : '';
            if (estado.estadoColaboradorOriginal === 'egresado') {
                texto.textContent = `Reingreso desde BD: ${full}${ced}${correoInfo} · Se reactivará al guardar el acta`;
            } else if (nEq === 0) {
                texto.textContent = `Colaborador existente: ${full}${ced}${correoInfo} · Sin equipos asignados actualmente`;
            } else {
                texto.textContent = `Colaborador existente: ${full}${ced}${correoInfo} · Conserva ${nEq} ${nEq === 1 ? 'equipo' : 'equipos'} en custodia`;
            }
            if (btnRapido) {
                btnRapido.hidden = true;
                btnRapido.style.display = 'none';
            }
            if (btnDesvTxt) btnDesvTxt.textContent = 'Cambiar / Crear nuevo';
        }
        banner.hidden = false;
    } else {
        banner.hidden = true;
        if (btnRapido) {
            btnRapido.hidden = true;
            btnRapido.style.display = 'none';
        }
    }
}

function actualizarVisibilidadSecciones() {
    const estado = obtenerEstado();
    const esEgreso = estado.tipoActa === 'egreso';
    const esPersona = estado.tipoColaborador === 'Persona';

    document.body.dataset.mode = estado.tipoActa;
    const modeBar = document.querySelector('.mode-bar');
    if (modeBar) modeBar.dataset.active = estado.tipoActa;

    document.querySelectorAll('.mode-btn').forEach((btn) => {
        const activa = btn.dataset.tipo === estado.tipoActa;
        btn.classList.toggle('active', activa);
        btn.setAttribute('aria-selected', String(activa));
    });

    // Buscador dual de colaboradores: visible tanto en Ingreso como en Egreso
    const cardSearch = $('egreso-search-card');
    if (cardSearch) {
        cardSearch.hidden = false;
        cardSearch.classList.toggle('is-ingreso-mode', !esEgreso);
    }
    const searchTit = $('colab-search-titulo');
    const searchSub = $('colab-search-subtitulo');
    const searchIco = $('colab-search-icon');
    const selTipoEgreso = $('selector-tipo-egreso');
    const btnSinEq = $('btn-ver-sin-equipos-ingreso');
    const btnVerTodos = $('btn-ver-activos-egreso');
    if (searchTit) {
        searchTit.textContent = esEgreso
            ? 'Buscar colaborador activo en base de datos'
            : 'Buscar colaborador en base de datos (o crear nuevo)';
    }
    if (searchSub) {
        searchSub.textContent = esEgreso
            ? 'Carga automáticamente su empresa, sede y equipos asignados (si no tiene equipos, puedes egresarlo al instante)'
            : 'Si ya existe en BD (con o sin equipos), selecciónalo para traer sus datos; si no existe, completa el formulario abajo para crearlo';
    }
    if (searchIco) {
        searchIco.innerHTML = esEgreso
            ? '<i class="fa-solid fa-magnifying-glass"></i>'
            : '<i class="fa-solid fa-user-check"></i>';
    }
    if (selTipoEgreso) {
        selTipoEgreso.hidden = !esEgreso;
        selTipoEgreso.style.display = esEgreso ? 'inline-flex' : 'none';
    }
    if (btnSinEq) {
        btnSinEq.hidden = esEgreso;
        btnSinEq.style.display = esEgreso ? 'none' : 'inline-flex';
    }
    if (btnVerTodos) btnVerTodos.textContent = esEgreso ? 'Ver activos' : 'Ver todos';

    const sinEquiposParaParcial = esEgreso && estado.colaboradorDesdeBd && (estado.equiposPreviosAsignados || []).length === 0;
    const btnParcial = $('btn-egreso-parcial');
    if (btnParcial) {
        btnParcial.disabled = sinEquiposParaParcial;
        btnParcial.title = sinEquiposParaParcial
            ? 'Este colaborador no tiene equipos en custodia para devolución parcial'
            : '';
    }

    document.querySelectorAll('.egreso-kind-btn').forEach((btn) => {
        const esParcialBtn = btn.dataset.parcial === '1';
        btn.classList.toggle('active', esParcialBtn === Boolean(estado.devolucionParcial));
    });
    actualizarBannerColaboradorCargado();
    actualizarBloqueoIdentidad();

    const wrapStock = $('wrap-stock-picker');
    if (wrapStock) wrapStock.style.display = esEgreso ? 'none' : 'block';

    const tituloActivos = $('activos-empresa-titulo');
    if (tituloActivos) tituloActivos.textContent = esEgreso ? 'Activo' : 'Activos';

    document.querySelectorAll('.asset-item-qr').forEach((el) => {
        el.style.display = esEgreso ? 'none' : 'inline-flex';
    });

    const labelNombre = $('label-colab-nombre');
    if (labelNombre) {
        labelNombre.innerHTML = `${esPersona ? 'Nombre' : 'Nombre del área'} <span class="required-mark" aria-hidden="true">*</span>`;
    }
    $('wrap-colab-apellido').style.display = esPersona ? 'flex' : 'none';
    $('wrap-colab-cedula').style.display = esPersona ? 'flex' : 'none';
    $('wrap-campos-persona').style.display = esPersona || esEgreso ? 'grid' : 'none';
    $('colab-cargo').closest('.form-group').style.display = esPersona ? 'flex' : 'none';
    $('colab-supervisor').closest('.form-group').style.display = esPersona ? 'flex' : 'none';

    $('wrap-motivo-egreso-inline').style.display = esEgreso ? 'flex' : 'none';
    $('wrap-motivo-otro').style.display = esEgreso && estado.motivoEgreso === 'Otro' ? 'flex' : 'none';

    $('titulo-seccion-cuenta').textContent = esEgreso
        ? 'Baja y Revocación de Accesos'
        : 'Hoja de Bienvenida y Accesos Corporativos';
    const subCuenta = $('subtitulo-seccion-cuenta');
    if (subCuenta) {
        subCuenta.textContent = esEgreso
            ? 'Cierre de correo corporativo y confirmación de revocación de accesos'
            : 'Credenciales iniciales, acceso Wi-Fi y configuración de Authenticator';
    }
    $('wrap-incluir-bienvenida').style.display = esEgreso ? 'none' : 'inline-flex';
    $('wrap-incluir-cuenta').style.display = esEgreso && !estado.devolucionParcial ? 'inline-flex' : 'none';

    const mostrarCamposCuenta = esEgreso ? (!estado.devolucionParcial && estado.incluirCuenta) : estado.incluirBienvenida;
    $('seccion-cuenta').style.display = mostrarCamposCuenta ? 'block' : 'none';
    $('card-cuenta')?.classList.toggle('is-section-muted', !mostrarCamposCuenta);
    if ($('card-cuenta')) {
        $('card-cuenta').style.display = (esEgreso && estado.devolucionParcial) ? 'none' : 'block';
    }
    $('wrap-clave-temporal').style.display = esEgreso ? 'none' : 'flex';
    $('wrap-accesos-egreso').style.display = esEgreso ? 'flex' : 'none';

    $('titulo-seccion-equipos').textContent = esEgreso
        ? 'Equipos Devueltos (Hardware)'
        : 'Equipos a Entregar (Hardware)';
    const subEquipos = $('subtitulo-seccion-equipos');
    if (subEquipos) {
        subEquipos.textContent = esEgreso
            ? 'Verifica los activos devueltos, selecciona su condición física y documenta cualquier novedad'
            : 'Asigna equipos disponibles del inventario o registra activos nuevos';
    }
    $('label-incluir-equipos').textContent = esEgreso
        ? 'Incluir devolución de equipos'
        : 'Incluir Acta de Entrega';
    $('seccion-equipos').style.display = estado.incluirEquipos ? 'block' : 'none';
    $('card-equipos')?.classList.toggle('is-section-muted', !estado.incluirEquipos);

    actualizarResumenActivos();
    actualizarResumenFormulario();
}

function refrescarEditorEquipos() {
    const estado = obtenerEstado();
    const cats = obtenerCatalogosApp();
    renderizarEditorEquipos({
        contenedor: $('lista-equipos-editor'),
        equipos: estado.equipos,
        esEgreso: estado.tipoActa === 'egreso',
        tiposEquipo: cats.tiposEquipo,
        condicionesDevolucion: cats.condicionesDevolucion,
        onCambio: () => {
            marcarActaComoModificada();
            actualizarEstadoObservaciones();
            actualizarIndicadorGuardado();
            actualizarVistaPreviaSiActiva();
        },
        onEliminar: (id) => {
            eliminarEquipoEnEstado(id);
            refrescarEditorEquipos();
            actualizarVistaPreviaSiActiva();
        }
    });
    actualizarResumenFormulario();
}

function renderizarNavegacionPaginas(paginas) {
    const nav = $('preview-nav');
    if (!nav) return;

    if (paginas.length <= 1) {
        nav.innerHTML = '';
        nav.hidden = true;
        return;
    }

    nav.innerHTML = '';
    paginas.forEach((pag, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `preview-nav-btn ${idx === 0 ? 'is-active' : ''}`.trim();
        btn.innerHTML = `<span class="page-num">${idx + 1}</span><span></span>`;
        btn.querySelector('span:last-child').textContent = pag.etiqueta;
        btn.addEventListener('click', () => {
            nav.querySelectorAll('.preview-nav-btn').forEach((b) => b.classList.remove('is-active'));
            btn.classList.add('is-active');
            const destino = $(`preview-hoja-${pag.id}`);
            destino?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        nav.appendChild(btn);
    });
    nav.hidden = false;
}

function actualizarVisibilidadPreview() {
    const placeholder = $('preview-placeholder');
    const contenido = $('preview-contenido');
    if (placeholder) placeholder.hidden = vistaPreviaGenerada;
    if (contenido) contenido.hidden = !vistaPreviaGenerada;
}

function renderizarVistaPrevia() {
    const estado = obtenerEstado();
    const preview = $('acta-preview');
    const meta = $('preview-meta');
    if (!preview) return;

    actualizarVisibilidadPreview();
    if (!vistaPreviaGenerada) {
        preview.innerHTML = '';
        return;
    }

    const paginas = construirPaginasActaDetalladas(estado);
    const etiquetaModo = estado.tipoActa === 'egreso'
        ? (estado.devolucionParcial ? 'Acta de Devolución' : 'Acta de Egreso')
        : 'Acta de Ingreso';

    if (meta) {
        const sufijoPag = paginas.length === 1 ? '1 página' : `${paginas.length} páginas`;
        const codigo = estado.codigoActa ? ` · ${estado.codigoActa}` : '';
        meta.textContent = `${etiquetaModo}${codigo} · ${sufijoPag}`;
    }

    renderizarNavegacionPaginas(paginas);

    if (paginas.length === 0) {
        preview.innerHTML = `
            <div class="preview-empty">
                <i class="fa-regular fa-file-lines" aria-hidden="true"></i>
                <p>Marca al menos una sección para generar la vista previa del documento.</p>
            </div>
        `;
        return;
    }

    preview.innerHTML = paginas
        .map((pag, idx) => `
            <div id="preview-hoja-${pag.id}" class="acta-hoja-bloque">
                <div class="acta-hoja-etiqueta no-print">Página ${idx + 1} · ${pag.etiqueta}</div>
                <div class="acta-hoja-wrapper">${pag.html}</div>
            </div>
        `)
        .join('');
}

function actualizarVistaPreviaSiActiva() {
    if (vistaPreviaGenerada) {
        renderizarVistaPrevia();
    }
}

function poblarFormularioDesdeEstado() {
    const estado = obtenerEstado();

    cargarSelectEmpresas();
    cargarSelectSedes(estado.empresaDbId);
    cargarSelectResponsables();
    cargarSelectMotivos();

    if ($('empresa-select') && estado.empresaDbId) {
        $('empresa-select').value = String(estado.empresaDbId);
    }
    if ($('sede-select') && estado.sedeId) {
        $('sede-select').value = String(estado.sedeId);
    }
    if ($('responsable-ti-select') && estado.responsableTiId) {
        $('responsable-ti-select').value = String(estado.responsableTiId);
    }

    $('acta-fecha').value = estado.fecha;
    $('colab-tipo').value = estado.tipoColaborador;
    $('colab-nombre').value = estado.nombre;
    $('colab-apellido').value = estado.apellido;
    sincronizarCedulaEnDom(estado.cedula);
    $('colab-cargo').value = estado.cargo;
    sincronizarSupervisorEnDom();
    $('incluir-bienvenida').checked = estado.incluirBienvenida;
    $('incluir-cuenta').checked = estado.incluirCuenta;
    $('colab-correo').value = estado.correo;
    $('colab-clave').value = estado.claveTemporal;
    $('accesos-revocados').checked = estado.accesosRevocados;
    $('motivo-egreso').value = estado.motivoEgreso;
    $('motivo-egreso-otro').value = estado.motivoEgresoOtro;
    $('incluir-equipos').checked = estado.incluirEquipos;
    $('acta-observaciones').value = estado.observaciones;

    actualizarHintCorreo();
    actualizarResumenActivos();
    actualizarVisibilidadSecciones();
    restablecerVisibilidadClave();
    refrescarEditorEquipos();
    renderizarVistaPrevia();
}

// ============================================================================
// Buscador inteligente de Colaborador Activo (Egreso) y Stock Disponible (Ingreso)
// ============================================================================

async function ejecutarBusquedaSupervisores(query = '') {
    const dropdown = $('resultados-supervisor');
    if (!dropdown) return;
    dropdown.hidden = false;
    dropdown.innerHTML = '<div class="ac-empty"><i class="fa-solid fa-spinner fa-spin"></i> Buscando empleados...</div>';

    try {
        const estado = obtenerEstado();
        const lista = await buscarSupervisores({ q: query, excluirId: estado.colaboradorId });
        if (!lista.length) {
            dropdown.innerHTML = query
                ? '<div class="ac-empty">No se encontró ningún empleado activo con ese nombre o cédula.</div>'
                : '<div class="ac-empty">Aún no hay empleados activos en BD. Puedes dejar este campo vacío.</div>';
            return;
        }

        dropdown.innerHTML = '';
        lista.forEach((emp) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'autocomplete-item';
            const nombreFull = [emp.nombre, emp.apellido].filter(Boolean).join(' ');
            btn.innerHTML = `
                <div>
                    <div class="ac-title">${escaparHtml(nombreFull)}</div>
                    <div class="ac-sub">${escaparHtml([emp.cargo, emp.cedula, emp.empresa_nombre].filter(Boolean).join(' · ') || 'Empleado activo')}</div>
                </div>
                <span class="status-badge badge-blue">Seleccionar</span>
            `;
            btn.addEventListener('click', () => {
                estado.supervisorId = Number(emp.id);
                estado.supervisor = nombreFull;
                dropdown.hidden = true;
                marcarActaComoModificada();
                sincronizarSupervisorEnDom();
                actualizarIndicadorGuardado();
                actualizarVistaPreviaSiActiva();
            });
            dropdown.appendChild(btn);
        });
    } catch (err) {
        dropdown.innerHTML = `<div class="ac-empty">${escaparHtml(err.message)}</div>`;
    }
}

async function ejecutarBusquedaColaboradoresActa(query = '', { soloSinEquipos = false } = {}) {
    const dropdown = $('resultados-colab-egreso');
    if (!dropdown) return;
    const estado = obtenerEstado();
    const esEgreso = estado.tipoActa === 'egreso';

    dropdown.hidden = false;
    dropdown.innerHTML = `<div class="ac-empty"><i class="fa-solid fa-spinner fa-spin"></i> ${esEgreso ? 'Buscando colaboradores activos...' : 'Buscando colaboradores en BD...'}</div>`;

    try {
        const lista = await buscarColaboradores({
            q: query,
            estado: esEgreso ? 'activo' : (soloSinEquipos ? 'activo' : 'todos'),
            includeEquipos: true,
            sinEquipos: !esEgreso && soloSinEquipos
        });

        dropdown.innerHTML = '';

        if (!lista.length) {
            const msg = document.createElement('div');
            msg.className = 'ac-empty';
            msg.textContent = esEgreso
                ? 'No se encontraron colaboradores activos con ese criterio.'
                : (soloSinEquipos
                    ? 'Todos los colaboradores activos ya tienen al menos un equipo asignado.'
                    : 'No se encontró este colaborador en la base de datos.');
            dropdown.appendChild(msg);
        } else {
            lista.forEach((col) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'autocomplete-item';
                const nombreFull = [col.nombre, col.apellido].filter(Boolean).join(' ');
                const nEq = (col.equipos_asignados || []).length;
                const esColActivo = col.estado === 'activo';

                let badgeHtml = '';
                if (!esColActivo) {
                    badgeHtml = '<span class="status-badge badge-amber">Egresado · Reingreso</span>';
                } else if (nEq > 0) {
                    badgeHtml = `<span class="status-badge badge-blue">${nEq} ${nEq === 1 ? 'equipo' : 'equipos'}</span>`;
                } else {
                    badgeHtml = '<span class="status-badge badge-green">Sin equipos</span>';
                }

                btn.innerHTML = `
                    <div>
                        <div class="ac-title">${escaparHtml(nombreFull)}</div>
                        <div class="ac-sub">${escaparHtml([col.cedula, col.cargo, col.empresa_nombre, col.correo_corporativo].filter(Boolean).join(' · '))}</div>
                    </div>
                    ${badgeHtml}
                `;

                btn.addEventListener('click', () => {
                    if (esEgreso) {
                        seleccionarColaboradorParaEgreso(col);
                    } else {
                        seleccionarColaboradorParaIngreso(col);
                        dropdown.hidden = true;
                        if ($('buscar-colab-egreso')) $('buscar-colab-egreso').value = '';
                    }
                });
                dropdown.appendChild(btn);
            });
        }

        // En modo Ingreso, ofrecer siempre atajo directo para crear colaborador nuevo si no existe en BD
        if (!esEgreso) {
            const footer = document.createElement('div');
            footer.className = 'ac-create-footer';
            const btnCrear = document.createElement('button');
            btnCrear.type = 'button';
            btnCrear.className = 'ac-create-btn';
            btnCrear.innerHTML = query
                ? `<i class="fa-solid fa-user-plus" aria-hidden="true"></i> <span>¿No está en la lista? Crear colaborador nuevo con "<strong>${escaparHtml(query)}</strong>"</span>`
                : '<i class="fa-solid fa-user-plus" aria-hidden="true"></i> <span>Crear colaborador nuevo desde cero en el formulario</span>';
            btnCrear.addEventListener('click', () => {
                iniciarCreacionNuevoColaboradorDesdeBusqueda(query);
            });
            footer.appendChild(btnCrear);
            dropdown.appendChild(footer);
        }
    } catch (err) {
        dropdown.innerHTML = `<div class="ac-empty">${escaparHtml(err.message)}</div>`;
    }
}

function iniciarCreacionNuevoColaboradorDesdeBusqueda(textoBusqueda = '') {
    const estado = obtenerEstado();
    if (estado.colaboradorDesdeBd) {
        desvincularColaboradorEnEstado();
    }
    const q = String(textoBusqueda || '').trim();
    const dropdown = $('resultados-colab-egreso');
    if (dropdown) dropdown.hidden = true;
    if ($('buscar-colab-egreso')) $('buscar-colab-egreso').value = '';

    estado.incluirBienvenida = true;
    estado.incluirEquipos = true;
    correoEditadoManualmente = false;

    if (q) {
        const soloDig = q.replace(/\D/g, '');
        if (/^[VEve]?[\s-]*\d{6,10}$/.test(q) && soloDig.length >= 6) {
            const pref = /^e/i.test(q) ? 'E' : 'V';
            estado.cedula = combinarCedulaVE(pref, soloDig);
        } else if (!q.includes('@')) {
            const partes = q.split(/\s+/).filter(Boolean);
            estado.nombre = partes[0] || '';
            estado.apellido = partes.slice(1).join(' ');
        }
    }

    poblarFormularioDesdeEstado();
    actualizarSugerenciaCorreo();
    $('card-colaborador')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (estado.nombre && !estado.apellido) {
        $('colab-apellido')?.focus();
    } else if (estado.nombre && estado.apellido && !estado.cedula) {
        $('colab-cedula')?.focus();
    } else {
        $('colab-nombre')?.focus();
    }
    mostrarToast('Modo nuevo colaborador listo. Completa los datos y se creará automáticamente al guardar el acta.', 'info');
}

function seleccionarColaboradorParaEgreso(colab) {
    const estado = obtenerEstado();
    estado.tipoActa = 'egreso';
    cargarColaboradorEnEstado(colab);
    correoEditadoManualmente = Boolean(colab.correo_corporativo);
    vistaPreviaGenerada = false;
    limpiarTodosLosErrores();

    const dropdown = $('resultados-colab-egreso');
    if (dropdown) dropdown.hidden = true;
    if ($('buscar-colab-egreso')) $('buscar-colab-egreso').value = '';

    poblarFormularioDesdeEstado();
    const nombreFull = [colab.nombre, colab.apellido].filter(Boolean).join(' ');
    const nEq = (colab.equipos_asignados || []).length;
    if (nEq === 0) {
        mostrarToast(`Cargado ${nombreFull} sin equipos en custodia. Puedes usar "Egreso rápido (sin acta)" o emitir el Acta de Baja de Accesos.`, 'info', 5200);
    } else {
        mostrarToast(`Cargado ${nombreFull} con ${nEq} ${nEq === 1 ? 'equipo asignado' : 'equipos asignados'}.`, 'success');
    }
}

async function abrirSelectorStockInventario() {
    const estado = obtenerEstado();
    if (estado.equipos.length >= MAX_EQUIPOS_POR_ACTA) {
        mostrarToast(`Máximo ${MAX_EQUIPOS_POR_ACTA} equipos por acta.`, 'info');
        return;
    }

    const drop = $('stock-picker-dropdown');
    const list = $('stock-picker-list');
    if (!drop || !list) return;

    const abriendo = drop.hidden;
    drop.hidden = !abriendo;
    if (!abriendo) return;

    list.innerHTML = '<div class="ac-empty"><i class="fa-solid fa-spinner fa-spin"></i> Cargando equipos disponibles...</div>';
    try {
        stockDisponibleCache = await listarEquipos({ estado: 'disponible' });
        renderListaStockPicker($('stock-picker-search')?.value || '');
        $('stock-picker-search')?.focus();
    } catch (err) {
        list.innerHTML = `<div class="ac-empty">${escaparHtml(err.message)}</div>`;
    }
}

function renderListaStockPicker(filtro = '') {
    const list = $('stock-picker-list');
    if (!list) return;
    const estado = obtenerEstado();
    const yaSeleccionados = new Set(estado.equipos.map((e) => Number(e.equipoDbId)).filter(Boolean));
    const q = filtro.trim().toLowerCase();

    const filtrados = stockDisponibleCache.filter((eq) => {
        if (yaSeleccionados.has(Number(eq.id))) return false;
        if (!q) return true;
        const txt = `${eq.tipo} ${eq.marca} ${eq.modelo} ${eq.serial} ${eq.empresa_nombre || ''}`.toLowerCase();
        return txt.includes(q);
    });

    if (!filtrados.length) {
        list.innerHTML = '<div class="ac-empty">No hay equipos disponibles en stock. Puedes registrar uno nuevo abajo o en la pestaña Inventario.</div>';
        return;
    }

    list.innerHTML = '';
    filtrados.forEach((eq) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'autocomplete-item';
        const subPartes = [
            `Serial: ${eq.serial || 'N/A'}`,
            eq.empresa_nombre || '',
            eq.sede_nombre || ''
        ].filter(Boolean);
        btn.innerHTML = `
            <div>
                <div class="ac-title">${escaparHtml(eq.tipo)} · ${escaparHtml([eq.marca, eq.modelo].filter(Boolean).join(' ') || 'Sin modelo')}</div>
                <div class="ac-sub">${escaparHtml(subPartes.join(' · '))}</div>
            </div>
            <span class="status-badge badge-green">Disponible</span>
        `;
        btn.addEventListener('click', () => {
            agregarEquipoEnEstado(eq);
            refrescarEditorEquipos();
            actualizarVistaPreviaSiActiva();
            $('stock-picker-dropdown').hidden = true;
            mostrarToast(`Equipo ${eq.serial || eq.tipo} agregado desde inventario.`, 'success');
        });
        list.appendChild(btn);
    });
}

// ============================================================================
// Validación, Guardado Transaccional y Exportación PDF
// ============================================================================

function limpiarErrorCampo(campoId) {
    const input = $(campoId);
    const errorEl = $(`error-${campoId}`);
    if (input) {
        input.classList.remove('is-invalid');
        input.removeAttribute('aria-invalid');
    }
    if (campoId === 'colab-cedula') {
        $('cedula-input-group')?.classList.remove('is-invalid');
    }
    if (errorEl) {
        errorEl.textContent = '';
        errorEl.hidden = true;
    }
}

function limpiarTodosLosErrores() {
    document.querySelectorAll('.is-invalid').forEach((el) => {
        el.classList.remove('is-invalid');
        el.removeAttribute('aria-invalid');
    });
    document.querySelectorAll('.field-error').forEach((el) => {
        el.textContent = '';
        el.hidden = true;
    });
}

function aplicarErroresFormulario(errores) {
    limpiarTodosLosErrores();
    errores.forEach(({ campo, mensaje }) => {
        if (!campo) return;
        const campoReal = campo === 'empresa-nombre' ? 'empresa-select' : campo;
        const input = $(campoReal);
        const errorEl = $(`error-${campo}`);
        if (input) {
            input.classList.add('is-invalid');
            input.setAttribute('aria-invalid', 'true');
        }
        if (campo === 'colab-cedula') {
            $('cedula-input-group')?.classList.add('is-invalid');
        }
        if (errorEl) {
            errorEl.textContent = mensaje;
            errorEl.hidden = false;
        }
    });
}

function validarFormulario() {
    const { resumen } = obtenerCatalogosApp();
    const resultado = validarEstadoActa(obtenerEstado(), {
        hayColaboradoresActivos: Number(resumen?.colaboradores_activos || 0) > 0
    });
    if (!resultado.valido && resultado.primerError) {
        aplicarErroresFormulario(resultado.errores);
        mostrarToast(resultado.primerError.mensaje, 'error', 4800);
        if (resultado.primerError.campo) {
            const campoReal = resultado.primerError.campo === 'empresa-nombre' ? 'empresa-select' : resultado.primerError.campo;
            const el = $(campoReal);
            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el?.focus();
        }
        return false;
    }
    limpiarTodosLosErrores();
    return true;
}

async function verificarAdvertenciaDominioCorreo() {
    const estado = obtenerEstado();
    if (estado.tipoActa !== 'ingreso' || !estado.incluirBienvenida || !estado.empresaDominio || !estado.correo) {
        return true;
    }
    const domEsperado = estado.empresaDominio.trim().toLowerCase();
    const partes = estado.correo.trim().toLowerCase().split('@');
    if (partes.length === 2 && partes[1] !== domEsperado) {
        const res = await confirmarAccionPokaYoke({
            titulo: 'El dominio del correo no coincide con la empresa',
            mensaje: `Seleccionaste "${estado.empresaNombre}" (@${domEsperado}), pero el correo ingresado termina en "@${partes[1]}".`,
            detalles: ['Verifica que no sea un error de escritura antes de emitir el acta.'],
            textoConfirmar: 'Sí, continuar así',
            textoCancelar: 'Corregir correo',
            tono: 'warning'
        });
        return res.confirmado;
    }
    return true;
}

function seleccionarColaboradorParaIngreso(colab) {
    cargarColaboradorEnEstado(colab, { modoForzado: 'ingreso' });
    correoEditadoManualmente = Boolean(colab.correo_corporativo);
    vistaPreviaGenerada = false;
    colabDetectadoPorCedula = null;
    if ($('alerta-cedula-existente')) $('alerta-cedula-existente').hidden = true;
    limpiarTodosLosErrores();
    poblarFormularioDesdeEstado();

    const nombreFull = [colab.nombre, colab.apellido].filter(Boolean).join(' ');
    const nEq = (colab.equipos_asignados || []).length;
    if (colab.estado === 'activo') {
        mostrarToast(
            nEq === 0
                ? `Cargado ${nombreFull} (sin equipos actuales). Asigna sus equipos o activa la Hoja de Bienvenida si aplica.`
                : `Cargado ${nombreFull} (${nEq} ${nEq === 1 ? 'equipo actual' : 'equipos actuales'}) para entrega adicional.`,
            'success',
            4800
        );
    } else {
        mostrarToast(`Cargado ex-colaborador ${nombreFull} para reingreso.`, 'info');
    }
}

async function verificarCedulaExistenteEnIngreso(cedulaCompleta) {
    const alerta = $('alerta-cedula-existente');
    const texto = $('texto-cedula-existente');
    const estado = obtenerEstado();
    if (!alerta || !texto || estado.tipoActa !== 'ingreso' || estado.colaboradorDesdeBd) {
        if (alerta) alerta.hidden = true;
        return;
    }
    if (!/^[VE]-\d{6,10}$/.test(cedulaCompleta)) {
        colabDetectadoPorCedula = null;
        alerta.hidden = true;
        return;
    }

    try {
        const found = await buscarColaboradorPorCedula(cedulaCompleta);
        if (!found) {
            colabDetectadoPorCedula = null;
            alerta.hidden = true;
            return;
        }
        colabDetectadoPorCedula = found;
        const nombreFull = [found.nombre, found.apellido].filter(Boolean).join(' ');
        const nEq = (found.equipos_asignados || []).length;
        if (found.estado === 'activo') {
            texto.innerHTML = `<i class="fa-solid fa-user-check"></i> Cédula ya registrada: <strong>${escaparHtml(nombreFull)}</strong> (Activo · ${nEq} ${nEq === 1 ? 'equipo actual' : 'equipos actuales'}). ¿Cargar sus datos para entrega adicional?`;
        } else {
            texto.innerHTML = `<i class="fa-solid fa-user-clock"></i> Ex-colaborador encontrado: <strong>${escaparHtml(nombreFull)}</strong> (Egresado). ¿Cargar sus datos para reingreso?`;
        }
        alerta.hidden = false;
    } catch {
        alerta.hidden = true;
    }
}

async function verificarDevolucionParcialAntesDeGuardar() {
    const estado = obtenerEstado();
    if (estado.tipoActa !== 'egreso' || estado.devolucionParcial || !estado.colaboradorDesdeBd) {
        return true;
    }
    const previos = estado.equiposPreviosAsignados || [];
    if (previos.length === 0) return true;

    const incluidos = new Set(estado.equipos.map((e) => Number(e.asignacionId)).filter(Boolean));
    const pendientes = previos.filter((p) => !incluidos.has(Number(p.asignacion_id)));
    if (pendientes.length === 0) return true;

    const conf = await confirmarAccionPokaYoke({
        titulo: `Aún quedan ${pendientes.length} equipo(s) asignado(s) sin devolver`,
        mensaje: 'Seleccionaste "Egreso definitivo", lo que marcará al colaborador como Egresado aunque todavía conserve activos a su nombre.',
        detalles: [
            `Sin devolver en esta acta: ${pendientes.map((p) => `${p.tipo} ${p.marca || ''} (${p.serial || 'S/N'})`).join(', ')}`,
            'Si la persona NO se está yendo y solo devuelve un equipo, cancela y selecciona "Devolución / Cambio (sigue activo)".'
        ],
        textoConfirmar: 'Continuar con Egreso definitivo',
        textoCancelar: 'Volver y revisar',
        tono: 'warning'
    });
    return conf.confirmado;
}

async function asegurarActaGuardadaEnBd() {
    const estado = obtenerEstado();
    if (estado.actaGuardadaId && estado.codigoActa) {
        return { yaGuardada: true, codigo_acta: estado.codigoActa };
    }
    const resp = await guardarActaEnBd(estado);
    marcarActaComoGuardada(resp.id, resp.codigo_acta, resp.colaborador_id);
    actualizarIndicadorGuardado();
    await refrescarResumenSilencioso();
    return { yaGuardada: false, ...resp };
}

function manejarGenerarVistaPrevia() {
    if (!validarFormulario()) return;
    vistaPreviaGenerada = true;
    renderizarVistaPrevia();
    $('seccion-preview')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    mostrarToast('Vista previa generada. Revisa los datos antes de guardar o descargar el PDF.', 'info');
}

async function manejarGuardarSolo() {
    if (!validarFormulario()) return;
    if (!(await verificarAdvertenciaDominioCorreo())) return;
    if (!(await verificarDevolucionParcialAntesDeGuardar())) return;

    const btn = $('btn-guardar-acta');
    const orig = btn?.innerHTML;
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
    }
    try {
        const res = await asegurarActaGuardadaEnBd();
        vistaPreviaGenerada = true;
        renderizarVistaPrevia();
        mostrarToast(
            res.yaGuardada
                ? `Esta acta ya estaba registrada (${res.codigo_acta}).`
                : `Acta ${res.codigo_acta} guardada en MySQL e inventario actualizado.`,
            'success'
        );
    } catch (err) {
        mostrarToast(err.message || 'No se pudo guardar el acta.', 'error', 5200);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = orig;
        }
    }
}

async function manejarDescargaPdf() {
    if (!validarFormulario()) return;
    if (!(await verificarAdvertenciaDominioCorreo())) return;
    if (!(await verificarDevolucionParcialAntesDeGuardar())) return;

    const botonesPdf = [$('btn-pdf-form'), $('btn-pdf-preview')].filter(Boolean);
    const htmlOriginal = botonesPdf.map((b) => b.innerHTML);
    botonesPdf.forEach((b) => {
        b.disabled = true;
        b.setAttribute('aria-busy', 'true');
        b.innerHTML = '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Guardando y generando PDF...';
    });

    try {
        const res = await asegurarActaGuardadaEnBd();
        vistaPreviaGenerada = true;
        renderizarVistaPrevia();
        await exportarActaPdf(obtenerEstado());
        mostrarToast(
            res.yaGuardada
                ? `PDF ${res.codigo_acta} descargado correctamente.`
                : `Acta ${res.codigo_acta} guardada en BD y PDF descargado.`,
            'success'
        );
    } catch (err) {
        mostrarToast(err.message || 'No se pudo guardar o generar el PDF.', 'error', 5200);
    } finally {
        botonesPdf.forEach((b, idx) => {
            b.disabled = false;
            b.removeAttribute('aria-busy');
            b.innerHTML = htmlOriginal[idx];
        });
    }
}

async function manejarImpresion() {
    if (!validarFormulario()) return;
    if (!(await verificarAdvertenciaDominioCorreo())) return;
    if (!(await verificarDevolucionParcialAntesDeGuardar())) return;
    try {
        await asegurarActaGuardadaEnBd();
        vistaPreviaGenerada = true;
        renderizarVistaPrevia();
        imprimirActa();
    } catch (err) {
        mostrarToast(err.message || 'No se pudo preparar la impresión.', 'error');
    }
}

// ============================================================================
// Bootstrap y sincronización con servidor PHP/MySQL
// ============================================================================

function actualizarBadgeContadoresNav() {
    const { resumen } = obtenerCatalogosApp();
    const badge = $('nav-badge-actas');
    if (badge) badge.textContent = String(resumen.total_actas || 0);
}

async function refrescarResumenSilencioso() {
    try {
        const data = await cargarBootstrap();
        hidratarCatalogosDesdeApi(data);
        actualizarBadgeContadoresNav();
    } catch {
        // Silencioso
    }
}

async function recargarDatosDesdeServidor() {
    const data = await cargarBootstrap();
    hidratarCatalogosDesdeApi(data);
    actualizarBadgeContadoresNav();

    const estado = obtenerEstado();
    if (estado.empresaDbId) {
        aplicarEmpresaEnEstado(estado.empresaDbId, true);
    } else {
        const primera = obtenerEmpresasConfiguradas(true)[0];
        if (primera) aplicarEmpresaEnEstado(primera.id, false);
    }
    if (estado.sedeId) {
        aplicarSedeEnEstado(estado.sedeId);
    }
    if (estado.responsableTiId) {
        aplicarResponsableEnEstado(estado.responsableTiId);
    }

    poblarFormularioDesdeEstado();
    if (vistaActiva === 'config') {
        renderizarVistaConfiguracion(recargarDatosDesdeServidor);
    } else if (vistaActiva === 'inventario') {
        cargarVistaInventario();
    }
}

// ============================================================================
// Eventos DOM
// ============================================================================

function inicializarEventosModal() {
    const modal = $('modal-app');
    if (!modal) return;
    modal.addEventListener('click', (e) => {
        if (e.target === modal || e.target.closest('[data-close-modal]')) {
            modal.hidden = true;
            modal.classList.remove('modal-wide');
        }
    });
    document.addEventListener('keydown', (e) => {
        const confirmModal = $('modal-confirm');
        if (e.key === 'Escape' && !modal.hidden && (!confirmModal || confirmModal.hidden)) {
            modal.hidden = true;
            modal.classList.remove('modal-wide');
        }
    });
}

function inicializarEventos() {
    inicializarEventosModal();

    // Protección contra cierre accidental del navegador con datos sin guardar
    window.addEventListener('beforeunload', (e) => {
        if (formularioTieneCambiosSinGuardar()) {
            e.preventDefault();
            e.returnValue = '';
        }
    });

    // Navegación superior
    document.querySelectorAll('.main-nav-btn').forEach((btn) => {
        btn.addEventListener('click', () => cambiarVista(btn.dataset.view));
    });

    $('btn-ir-config-empresas')?.addEventListener('click', () => cambiarVista('config'));
    $('btn-config-dominio-rapido')?.addEventListener('click', () => cambiarVista('config'));

    // Selector de modo Ingreso / Egreso con guardia Poka-Yoke si hay cambios sin guardar
    document.querySelectorAll('.mode-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const estado = obtenerEstado();
            const nuevoTipo = btn.dataset.tipo;
            if (nuevoTipo === estado.tipoActa) return;

            if (formularioTieneCambiosSinGuardar()) {
                const conf = await confirmarAccionPokaYoke({
                    titulo: `Cambiar a Acta de ${nuevoTipo === 'egreso' ? 'Egreso' : 'Ingreso'}`,
                    mensaje: 'Tienes datos escritos sin guardar en el formulario actual. ¿Deseas cambiar de modo y reiniciar los campos?',
                    textoConfirmar: 'Cambiar y limpiar',
                    tono: 'warning'
                });
                if (!conf.confirmado) return;
                reiniciarEstado(false);
                obtenerEstado().tipoActa = nuevoTipo;
                correoEditadoManualmente = false;
                vistaPreviaGenerada = false;
                limpiarTodosLosErrores();
                poblarFormularioDesdeEstado();
                return;
            }

            // Reiniciar limpiamente al cambiar de modo para no mezclar colaborador/equipos entre Ingreso y Egreso
            reiniciarEstado(false);
            const nuevoEstado = obtenerEstado();
            nuevoEstado.tipoActa = nuevoTipo;
            if (nuevoTipo === 'egreso') {
                nuevoEstado.equipos = [];
            }
            correoEditadoManualmente = false;
            colabDetectadoPorCedula = null;
            if ($('buscar-colab-egreso')) $('buscar-colab-egreso').value = '';
            if ($('resultados-colab-egreso')) $('resultados-colab-egreso').hidden = true;
            vistaPreviaGenerada = false;
            limpiarTodosLosErrores();
            poblarFormularioDesdeEstado();
        });
    });

    // Buscador dual de colaborador (Ingreso: buscar existente o crear nuevo · Egreso: buscar activo)
    $('buscar-colab-egreso')?.addEventListener('input', (e) => {
        const val = e.target.value.trim();
        limpiarErrorCampo('buscar-colab-egreso');
        clearTimeout(timerBusquedaEgreso);
        if (!val) {
            $('resultados-colab-egreso').hidden = true;
            return;
        }
        timerBusquedaEgreso = setTimeout(() => ejecutarBusquedaColaboradoresActa(val), 220);
    });

    $('btn-ver-sin-equipos-ingreso')?.addEventListener('click', () => {
        ejecutarBusquedaColaboradoresActa($('buscar-colab-egreso')?.value.trim() || '', { soloSinEquipos: true });
    });

    $('btn-ver-activos-egreso')?.addEventListener('click', () => {
        ejecutarBusquedaColaboradoresActa($('buscar-colab-egreso')?.value.trim() || '', { soloSinEquipos: false });
    });

    $('btn-egreso-rapido-banner')?.addEventListener('click', async () => {
        const estado = obtenerEstado();
        if (!estado.colaboradorId || (estado.equiposPreviosAsignados || []).length > 0) return;
        const nombreFull = [estado.nombre, estado.apellido].filter(Boolean).join(' ');
        const conf = await confirmarAccionPokaYoke({
            titulo: `Marcar como Egresado a ${nombreFull}`,
            mensaje: 'Este colaborador no tiene equipos activos en custodia. Se marcará directamente como Egresado sin necesidad de emitir un acta PDF.',
            detalles: [
                `Cédula: ${estado.cedula || 'N/A'}`,
                `Fecha de egreso: ${estado.fecha}`,
                'Si más adelante vuelve a ingresar, podrás reactivarlo desde Acta de Ingreso o Inventario.'
            ],
            textoConfirmar: 'Confirmar Egreso rápido',
            tono: 'warning'
        });
        if (!conf.confirmado) return;
        try {
            await egresarColaboradorSinEquipos({ id: estado.colaboradorId, fecha_egreso: estado.fecha });
            mostrarToast(`${nombreFull} fue marcado como Egresado correctamente.`, 'success', 4800);
            reiniciarEstado(true);
            correoEditadoManualmente = false;
            vistaPreviaGenerada = false;
            await refrescarResumenSilencioso();
            poblarFormularioDesdeEstado();
        } catch (err) {
            mostrarToast(err.message, 'error', 5200);
        }
    });

    $('btn-desvincular-colab')?.addEventListener('click', () => {
        desvincularColaboradorEnEstado();
        correoEditadoManualmente = false;
        colabDetectadoPorCedula = null;
        poblarFormularioDesdeEstado();
        if (obtenerEstado().tipoActa === 'ingreso') {
            $('colab-nombre')?.focus();
        } else {
            $('buscar-colab-egreso')?.focus();
        }
    });

    $('btn-desvincular-ingreso')?.addEventListener('click', () => {
        desvincularColaboradorEnEstado();
        correoEditadoManualmente = false;
        colabDetectadoPorCedula = null;
        poblarFormularioDesdeEstado();
        $('colab-nombre')?.focus();
    });

    $('btn-cargar-cedula-existente')?.addEventListener('click', () => {
        if (colabDetectadoPorCedula) {
            seleccionarColaboradorParaIngreso(colabDetectadoPorCedula);
        }
    });

    // Selector Egreso definitivo vs Devolución / Cambio (sigue activo)
    document.querySelectorAll('.egreso-kind-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            const estado = obtenerEstado();
            const esParcial = btn.dataset.parcial === '1';
            if (Boolean(estado.devolucionParcial) === esParcial) return;
            estado.devolucionParcial = esParcial;
            if (esParcial) {
                estado.incluirCuenta = false;
                estado.accesosRevocados = false;
                estado.incluirEquipos = true;
                const motivos = obtenerCatalogosApp().motivosEgreso || [];
                const motivoCambio = motivos.find((m) => m.toLowerCase().includes('cambio') || m.toLowerCase().includes('préstamo'));
                if (motivoCambio) estado.motivoEgreso = motivoCambio;
            } else {
                estado.incluirCuenta = true;
                estado.accesosRevocados = true;
            }
            marcarActaComoModificada();
            poblarFormularioDesdeEstado();
        });
    });

    // Atajo 1 clic tras guardar devolución parcial -> entregar equipo de reemplazo
    $('btn-continuar-reemplazo')?.addEventListener('click', async () => {
        const estado = obtenerEstado();
        if (!estado.colaboradorId) return;
        try {
            const colabActualizado = await obtenerColaborador(estado.colaboradorId, false);
            reiniciarEstado(false);
            seleccionarColaboradorParaIngreso(colabActualizado);
            $('card-equipos')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch (err) {
            mostrarToast(err.message, 'error');
        }
    });

    $('toggle-egreso-manual')?.addEventListener('change', (e) => {
        obtenerEstado().egresoManualExcepcional = e.target.checked;
        limpiarErrorCampo('buscar-colab-egreso');
        if (e.target.checked) {
            mostrarToast('Modo manual excepcional activado. Verifica bien los datos para evitar duplicados.', 'info');
        }
    });

    // Cerrar dropdowns al hacer clic fuera
    document.addEventListener('click', (e) => {
        const acWrap = document.querySelector('.search-autocomplete-wrap');
        if (acWrap && !acWrap.contains(e.target)) {
            const drop = $('resultados-colab-egreso');
            if (drop) drop.hidden = true;
        }
        const stockWrap = $('wrap-stock-picker');
        if (stockWrap && !stockWrap.contains(e.target)) {
            const drop = $('stock-picker-dropdown');
            if (drop) drop.hidden = true;
        }
        const supWrap = $('wrap-supervisor-picker');
        if (supWrap && !supWrap.contains(e.target)) {
            const drop = $('resultados-supervisor');
            if (drop) drop.hidden = true;
            // Poka-Yoke: si escribió texto sin seleccionar un empleado real de BD, limpiar borrador
            if (!obtenerEstado().supervisorId && $('colab-supervisor')) {
                $('colab-supervisor').value = '';
            }
        }
    });

    // Buscador de Supervisor Directo desde tabla colaboradores
    $('colab-supervisor')?.addEventListener('focus', () => {
        ejecutarBusquedaSupervisores($('colab-supervisor')?.value.trim() || '');
    });

    $('colab-supervisor')?.addEventListener('input', (e) => {
        const val = e.target.value.trim();
        clearTimeout(timerBusquedaSupervisor);
        timerBusquedaSupervisor = setTimeout(() => ejecutarBusquedaSupervisores(val), 200);
    });

    $('btn-quitar-supervisor')?.addEventListener('click', () => {
        const estado = obtenerEstado();
        estado.supervisorId = null;
        estado.supervisor = '';
        marcarActaComoModificada();
        sincronizarSupervisorEnDom();
        actualizarIndicadorGuardado();
        actualizarVistaPreviaSiActiva();
        $('colab-supervisor')?.focus();
    });

    // Selector de stock disponible (Ingreso)
    $('btn-abrir-stock')?.addEventListener('click', abrirSelectorStockInventario);
    $('stock-picker-search')?.addEventListener('input', (e) => renderListaStockPicker(e.target.value));

    // Empresa, Sede y Responsable desde BD
    $('empresa-select')?.addEventListener('change', (e) => {
        aplicarEmpresaEnEstado(e.target.value, false);
        const estado = obtenerEstado();
        cargarSelectSedes(estado.empresaDbId);
        if ($('sede-select') && estado.sedeId) $('sede-select').value = String(estado.sedeId);
        limpiarErrorCampo('empresa-select');
        limpiarErrorCampo('empresa-nombre');
        actualizarSugerenciaCorreo();
        actualizarResumenActivos();
        actualizarIndicadorGuardado();
        actualizarVistaPreviaSiActiva();
    });

    $('sede-select')?.addEventListener('change', (e) => {
        aplicarSedeEnEstado(e.target.value);
        actualizarIndicadorGuardado();
        actualizarVistaPreviaSiActiva();
    });

    $('responsable-ti-select')?.addEventListener('change', (e) => {
        aplicarResponsableEnEstado(e.target.value);
        actualizarIndicadorGuardado();
        actualizarVistaPreviaSiActiva();
    });

    // Cédula Poka-Yoke: desplegable V/E + solo números + detección automática en Ingreso
    const actualizarCedulaDesdeInputs = () => {
        const pref = $('colab-cedula-prefijo')?.value || 'V';
        const inp = $('colab-cedula');
        if (!inp) return;
        const soloNumeros = inp.value.replace(/\D/g, '').slice(0, 10);
        if (inp.value !== soloNumeros) inp.value = soloNumeros;
        const cedulaCompleta = combinarCedulaVE(pref, soloNumeros);
        obtenerEstado().cedula = cedulaCompleta;
        marcarActaComoModificada();
        limpiarErrorCampo('colab-cedula');
        actualizarIndicadorGuardado();
        actualizarVistaPreviaSiActiva();

        clearTimeout(timerLookupCedula);
        if (obtenerEstado().tipoActa === 'ingreso' && !obtenerEstado().colaboradorDesdeBd && soloNumeros.length >= 6) {
            timerLookupCedula = setTimeout(() => verificarCedulaExistenteEnIngreso(cedulaCompleta), 280);
        } else if ($('alerta-cedula-existente')) {
            $('alerta-cedula-existente').hidden = true;
            colabDetectadoPorCedula = null;
        }
    };

    $('colab-cedula-prefijo')?.addEventListener('change', actualizarCedulaDesdeInputs);
    $('colab-cedula')?.addEventListener('input', actualizarCedulaDesdeInputs);

    // Enlaces de inputs simples
    const bindings = [
        ['acta-fecha', 'fecha', 'input'],
        ['colab-cargo', 'cargo', 'input'],
        ['colab-clave', 'claveTemporal', 'input'],
        ['motivo-egreso-otro', 'motivoEgresoOtro', 'input'],
        ['acta-observaciones', 'observaciones', 'input']
    ];

    bindings.forEach(([id, prop, ev]) => {
        $(id)?.addEventListener(ev, (e) => {
            obtenerEstado()[prop] = e.target.value;
            marcarActaComoModificada();
            limpiarErrorCampo(id);
            actualizarIndicadorGuardado();
            actualizarVistaPreviaSiActiva();
        });
    });

    const mapaCorreo = {
        'colab-nombre': 'nombre',
        'colab-apellido': 'apellido'
    };
    Object.entries(mapaCorreo).forEach(([id, prop]) => {
        $(id)?.addEventListener('input', (e) => {
            obtenerEstado()[prop] = e.target.value;
            marcarActaComoModificada();
            limpiarErrorCampo(id);
            actualizarSugerenciaCorreo();
            actualizarIndicadorGuardado();
            actualizarVistaPreviaSiActiva();
        });
    });

    $('colab-correo')?.addEventListener('input', (e) => {
        obtenerEstado().correo = e.target.value;
        correoEditadoManualmente = e.target.value.trim() !== '';
        actualizarHintCorreo();
        marcarActaComoModificada();
        limpiarErrorCampo('colab-correo');
        actualizarIndicadorGuardado();
        actualizarVistaPreviaSiActiva();
    });

    $('colab-tipo')?.addEventListener('change', (e) => {
        const estado = obtenerEstado();
        estado.tipoColaborador = e.target.value;
        if (estado.tipoColaborador !== 'Persona') {
            estado.apellido = '';
            estado.cedula = '';
            estado.cargo = '';
            estado.supervisorId = null;
            estado.supervisor = '';
            ['colab-apellido', 'colab-cedula', 'colab-cargo', 'colab-supervisor'].forEach((id) => {
                const el = $(id);
                if (el) el.value = '';
            });
            sincronizarSupervisorEnDom();
            limpiarErrorCampo('colab-apellido');
            limpiarErrorCampo('colab-cedula');
        }
        marcarActaComoModificada();
        actualizarSugerenciaCorreo();
        actualizarVisibilidadSecciones();
        actualizarVistaPreviaSiActiva();
    });

    $('motivo-egreso')?.addEventListener('change', (e) => {
        obtenerEstado().motivoEgreso = e.target.value;
        marcarActaComoModificada();
        limpiarErrorCampo('motivo-egreso-otro');
        actualizarVisibilidadSecciones();
        actualizarVistaPreviaSiActiva();
    });

    $('btn-toggle-clave')?.addEventListener('click', () => {
        const input = $('colab-clave');
        const icon = $('icon-toggle-clave');
        const btn = $('btn-toggle-clave');
        if (!input || !icon || !btn) return;
        const visible = input.type === 'text';
        input.type = visible ? 'password' : 'text';
        icon.className = visible ? 'fa-regular fa-eye' : 'fa-regular fa-eye-slash';
        btn.setAttribute('aria-label', visible ? 'Mostrar clave temporal' : 'Ocultar clave temporal');
    });

    [
        ['incluir-bienvenida', 'incluirBienvenida', true],
        ['incluir-cuenta', 'incluirCuenta', true],
        ['accesos-revocados', 'accesosRevocados', false],
        ['incluir-equipos', 'incluirEquipos', true]
    ].forEach(([id, prop, afectaVisibilidad]) => {
        $(id)?.addEventListener('change', (e) => {
            obtenerEstado()[prop] = e.target.checked;
            marcarActaComoModificada();
            if (afectaVisibilidad) actualizarVisibilidadSecciones();
            actualizarIndicadorGuardado();
            actualizarVistaPreviaSiActiva();
        });
    });

    $('btn-agregar-equipo')?.addEventListener('click', () => {
        const estado = obtenerEstado();
        if (estado.equipos.length >= MAX_EQUIPOS_POR_ACTA) {
            mostrarToast(`Se permite un máximo de ${MAX_EQUIPOS_POR_ACTA} equipos por acta.`, 'info');
            return;
        }
        const nuevo = agregarEquipoEnEstado(null);
        refrescarEditorEquipos();
        actualizarVistaPreviaSiActiva();
        if (nuevo?.id) {
            $(`eq-${nuevo.id}-marca`)?.focus();
        }
    });

    $('form-acta')?.addEventListener('submit', (e) => {
        e.preventDefault();
        manejarGenerarVistaPrevia();
    });

    $('btn-guardar-acta')?.addEventListener('click', manejarGuardarSolo);
    $('btn-pdf-form')?.addEventListener('click', manejarDescargaPdf);
    $('btn-pdf-preview')?.addEventListener('click', manejarDescargaPdf);
    $('btn-imprimir-preview')?.addEventListener('click', manejarImpresion);

    $('btn-volver-form')?.addEventListener('click', () => {
        $('seccion-formulario')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    $('btn-limpiar')?.addEventListener('click', async () => {
        if (formularioTieneCambiosSinGuardar()) {
            const conf = await confirmarAccionPokaYoke({
                titulo: 'Reiniciar formulario',
                mensaje: 'Se borrarán todos los datos escritos que aún no han sido guardados.',
                textoConfirmar: 'Sí, reiniciar',
                tono: 'warning'
            });
            if (!conf.confirmado) return;
        }
        reiniciarEstado(true);
        correoEditadoManualmente = false;
        vistaPreviaGenerada = false;
        limpiarTodosLosErrores();
        poblarFormularioDesdeEstado();
        mostrarToast('Formulario restablecido a los valores iniciales.', 'info');
    });

    // Inicializar sub-módulos de vistas secundarias
    inicializarEventosConfiguracion(recargarDatosDesdeServidor);
    inicializarEventosHistorial(refrescarResumenSilencioso);
    inicializarEventosInventario({
        onIniciarEgreso: (colab) => {
            cambiarVista('generar');
            seleccionarColaboradorParaEgreso(colab);
        },
        onIniciarEntregaAdicional: (colab) => {
            cambiarVista('generar');
            reiniciarEstado(false);
            seleccionarColaboradorParaIngreso(colab);
            $('card-equipos')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        },
        onInventarioCambio: refrescarResumenSilencioso
    });
}

document.addEventListener('DOMContentLoaded', async () => {
    inicializarEventos();

    try {
        const data = await cargarBootstrap();
        hidratarCatalogosDesdeApi(data);
        reiniciarEstado(false);
        actualizarBadgeContadoresNav();
        poblarFormularioDesdeEstado();
    } catch (err) {
        const badgeDb = $('badge-db-status');
        if (badgeDb) {
            badgeDb.textContent = 'Sin conexión BD';
            badgeDb.style.background = '#fef2f2';
            badgeDb.style.color = '#dc2626';
        }
        mostrarToast(`Error conectando con MySQL: ${err.message}`, 'error', 6000);
        poblarFormularioDesdeEstado();
    }
});
