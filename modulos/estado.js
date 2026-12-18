// modulos/estado.js - Estado central hidratado desde MySQL/PHP
import {
    TIPOS_EQUIPO_BASE,
    CONDICIONES_DEVOLUCION,
    MOTIVOS_EGRESO,
    MOTIVOS_CAMBIO,
    EQUIPO_POR_DEFECTO
} from './constantes.js?v=20261218c';
import { obtenerFechaLocalIso } from './formato.js';

const catalogosApp = {
    empresas: [],
    sedes: [],
    responsablesTi: [],
    tiposEquipo: [...TIPOS_EQUIPO_BASE],
    motivosEgreso: [...MOTIVOS_EGRESO],
    motivosCambio: [...MOTIVOS_CAMBIO],
    condicionesDevolucion: [...CONDICIONES_DEVOLUCION],
    configGlobal: {
        android_qr_path: null,
        ios_qr_path: null,
        pie_pagina: 'Gestión de Activos IT - Corporativo'
    },
    resumen: {
        colaboradores_activos: 0,
        equipos_disponibles: 0,
        equipos_asignados: 0,
        total_actas: 0
    }
};

let proximoEquipoId = 2;

export function hidratarCatalogosDesdeApi(data) {
    if (!data) return;
    catalogosApp.empresas = Array.isArray(data.empresas) ? data.empresas : [];
    catalogosApp.sedes = Array.isArray(data.sedes) ? data.sedes : [];
    catalogosApp.responsablesTi = Array.isArray(data.responsables_ti) ? data.responsables_ti : [];

    const cats = data.catalogos || {};
    catalogosApp.tiposEquipo = Array.isArray(cats.tipo_equipo) && cats.tipo_equipo.length
        ? cats.tipo_equipo.map((c) => c.valor)
        : [...TIPOS_EQUIPO_BASE];
    catalogosApp.motivosEgreso = Array.isArray(cats.motivo_egreso) && cats.motivo_egreso.length
        ? cats.motivo_egreso.map((c) => c.valor)
        : [...MOTIVOS_EGRESO];
    catalogosApp.condicionesDevolucion = Array.isArray(cats.condicion_devolucion) && cats.condicion_devolucion.length
        ? cats.condicion_devolucion.map((c) => c.valor)
        : [...CONDICIONES_DEVOLUCION];
    catalogosApp.catalogosRaw = cats;

    if (data.configuracion_global) {
        catalogosApp.configGlobal = {
            ...catalogosApp.configGlobal,
            ...data.configuracion_global
        };
    }
    if (data.resumen) {
        catalogosApp.resumen = { ...catalogosApp.resumen, ...data.resumen };
    }
}

export function obtenerCatalogosApp() {
    return catalogosApp;
}

export function obtenerEmpresasConfiguradas(soloActivas = true) {
    return catalogosApp.empresas.filter((e) => {
        if (soloActivas && Number(e.activa) === 0) return false;
        return true;
    });
}

export function obtenerParaguasParaEmpresa(empresaDbId) {
    const targetId = Number(empresaDbId || 0);
    return catalogosApp.empresas.filter((e) => {
        if (Number(e.activa) === 0 || Number(e.solo_inventario) !== 1) return false;
        if (!targetId) return true;
        if (Number(e.id) === targetId) return true;
        const destinos = Array.isArray(e.paraguas_empresas_ids) ? e.paraguas_empresas_ids.map(Number) : [];
        return destinos.length === 0 || destinos.includes(targetId);
    });
}

export function obtenerEmpresaPorId(empresaDbId) {
    return catalogosApp.empresas.find((e) => Number(e.id) === Number(empresaDbId)) || null;
}

export function obtenerSedesParaEmpresa(empresaDbId = null) {
    const activas = catalogosApp.sedes.filter((s) => Number(s.activa) !== 0);
    if (!empresaDbId) return activas;
    const filtradas = activas.filter(
        (s) => s.empresa_id === null || s.empresa_id === '' || Number(s.empresa_id) === Number(empresaDbId)
    );
    return filtradas.length ? filtradas : activas;
}

export function obtenerSedePorDefecto(empresaDbId = null) {
    const sedes = obtenerSedesParaEmpresa(empresaDbId);
    return (
        sedes.find((s) => Number(s.empresa_id) === Number(empresaDbId) && Number(s.es_default) === 1) ||
        sedes.find((s) => Number(s.es_default) === 1) ||
        sedes[0] ||
        null
    );
}

export function obtenerResponsablesActivos() {
    return catalogosApp.responsablesTi.filter((r) => Number(r.activo) !== 0);
}

export function obtenerResponsablePorDefecto() {
    const activos = obtenerResponsablesActivos();
    return activos.find((r) => Number(r.es_default) === 1) || activos[0] || null;
}

export function obtenerAuthGlobal() {
    return {
        androidQr: catalogosApp.configGlobal.android_qr_path || null,
        iosQr: catalogosApp.configGlobal.ios_qr_path || null,
        piePagina: catalogosApp.configGlobal.pie_pagina || 'Gestión de Activos IT - Corporativo'
    };
}

export function resolverLogoEmpresa(company) {
    if (!company) return null;
    const variante = company.logo_default === 'vertical' ? 'vertical' : 'horizontal';
    if (variante === 'vertical' && company.logo_vertical_path) {
        return company.logo_vertical_path;
    }
    return company.logo_horizontal_path || company.logo_vertical_path || null;
}

export function crearEstadoInicial() {
    const primeraEmpresa = obtenerEmpresasConfiguradas(true)[0] || null;
    const sedeDef = obtenerSedePorDefecto(primeraEmpresa?.id || null);
    const respDef = obtenerResponsablePorDefecto();
    const globalAuth = obtenerAuthGlobal();

    return {
        tipoActa: 'ingreso', // 'ingreso' | 'egreso' | 'cambio'
        actaGuardadaId: null,
        codigoActa: '',
        fecha: obtenerFechaLocalIso(),
        responsableTiId: respDef ? Number(respDef.id) : null,
        responsableTi: respDef ? respDef.nombre : 'Sistema IT',
        empresaDbId: primeraEmpresa ? Number(primeraEmpresa.id) : null,
        empresaId: primeraEmpresa ? primeraEmpresa.codigo : '',
        empresaNombre: primeraEmpresa ? primeraEmpresa.nombre : '',
        empresaDominio: primeraEmpresa ? (primeraEmpresa.dominio_correo || '') : '',
        logoVariante: primeraEmpresa?.logo_default || 'horizontal',
        empresaLogo: resolverLogoEmpresa(primeraEmpresa),
        wifiQr: primeraEmpresa?.wifi_qr_path || null,
        androidQr: globalAuth.androidQr || null,
        iosQr: globalAuth.iosQr || null,
        sedeId: sedeDef ? Number(sedeDef.id) : null,
        sede: sedeDef ? sedeDef.nombre : 'Sede Principal',
        colaboradorId: null,
        colaboradorDesdeBd: false,
        estadoColaboradorOriginal: null,
        equiposPreviosAsignados: [],
        egresoManualExcepcional: false,
        devolucionParcial: false,
        tipoColaborador: 'Persona',
        nombre: '',
        apellido: '',
        cedula: '',
        cargo: '',
        supervisorId: null,
        supervisor: '',
        incluirBienvenida: true,
        incluirCuenta: true,
        correo: '',
        claveTemporal: '',
        accesosRevocados: true,
        motivoEgreso: catalogosApp.motivosEgreso[0] || 'Retiro voluntario',
        motivoEgresoOtro: '',
        motivoCambio: catalogosApp.motivosCambio[0] || 'Asignación adicional',
        motivoCambioOtro: '',
        incluirEquipos: true,
        equipos: [
            {
                id: 1,
                equipoDbId: null,
                asignacionId: null,
                ...EQUIPO_POR_DEFECTO
            }
        ],
        equiposCambioDevolver: [],
        equiposCambioEntregar: [],
        observaciones: ''
    };
}

let estadoActual = crearEstadoInicial();

export function obtenerEstado() {
    return estadoActual;
}

export function reiniciarEstado(conservarTipoActa = true) {
    const tipoAnterior = estadoActual.tipoActa;
    estadoActual = crearEstadoInicial();
    if (conservarTipoActa) {
        estadoActual.tipoActa = tipoAnterior;
        if (tipoAnterior === 'egreso' || tipoAnterior === 'cambio') {
            estadoActual.equipos = [];
        }
        if (tipoAnterior === 'cambio') {
            estadoActual.incluirBienvenida = false;
            estadoActual.incluirCuenta = false;
            estadoActual.accesosRevocados = false;
            estadoActual.incluirEquipos = true;
        }
    }
    proximoEquipoId = 2;
    return estadoActual;
}

export function marcarActaComoModificada() {
    estadoActual.actaGuardadaId = null;
    estadoActual.codigoActa = '';
}

export function marcarActaComoGuardada(id, codigoActa, colaboradorId) {
    estadoActual.actaGuardadaId = id;
    estadoActual.codigoActa = codigoActa;
    if (colaboradorId) {
        estadoActual.colaboradorId = Number(colaboradorId);
    }
}

export function aplicarEmpresaEnEstado(empresaDbId, preservarSede = false) {
    const company = obtenerEmpresaPorId(empresaDbId);
    const globalAuth = obtenerAuthGlobal();

    if (company) {
        estadoActual.empresaDbId = Number(company.id);
        estadoActual.empresaId = company.codigo;
        estadoActual.empresaNombre = company.nombre;
        estadoActual.empresaDominio = company.dominio_correo || '';
        estadoActual.logoVariante = company.logo_default || 'horizontal';
        estadoActual.empresaLogo = resolverLogoEmpresa(company);
        estadoActual.wifiQr = company.wifi_qr_path || null;
        estadoActual.androidQr = globalAuth.androidQr;
        estadoActual.iosQr = globalAuth.iosQr;

        if (!preservarSede) {
            const sedeDef = obtenerSedePorDefecto(company.id);
            estadoActual.sedeId = sedeDef ? Number(sedeDef.id) : null;
            estadoActual.sede = sedeDef ? sedeDef.nombre : '';
        }
    }
    marcarActaComoModificada();
    return company;
}

export function aplicarSedeEnEstado(sedeId) {
    const sede = catalogosApp.sedes.find((s) => Number(s.id) === Number(sedeId)) || null;
    estadoActual.sedeId = sede ? Number(sede.id) : null;
    estadoActual.sede = sede ? sede.nombre : '';
    marcarActaComoModificada();
    return sede;
}

export function aplicarResponsableEnEstado(respId) {
    const resp = catalogosApp.responsablesTi.find((r) => Number(r.id) === Number(respId)) || null;
    estadoActual.responsableTiId = resp ? Number(resp.id) : null;
    estadoActual.responsableTi = resp ? resp.nombre : 'Sistema IT';
    marcarActaComoModificada();
    return resp;
}

export function cargarColaboradorEnEstado(colab, { modoForzado = null } = {}) {
    if (!colab) return;
    if (modoForzado) {
        estadoActual.tipoActa = modoForzado;
    }

    estadoActual.colaboradorId = Number(colab.id);
    estadoActual.colaboradorDesdeBd = true;
    estadoActual.estadoColaboradorOriginal = colab.estado || 'activo';
    estadoActual.egresoManualExcepcional = false;
    estadoActual.tipoColaborador = colab.tipo === 'Area' ? 'Area' : 'Persona';
    estadoActual.nombre = colab.nombre || '';
    estadoActual.apellido = colab.apellido || '';
    estadoActual.cedula = colab.cedula || '';
    estadoActual.cargo = colab.cargo || '';
    estadoActual.supervisorId = colab.supervisor_id ? Number(colab.supervisor_id) : null;
    estadoActual.supervisor = colab.supervisor || '';
    estadoActual.correo = colab.correo_corporativo || '';

    if (colab.empresa_id) {
        aplicarEmpresaEnEstado(colab.empresa_id, true);
    }
    if (colab.sede_id) {
        aplicarSedeEnEstado(colab.sede_id);
    } else if (colab.sede_nombre) {
        estadoActual.sede = colab.sede_nombre;
    }

    const asignados = Array.isArray(colab.equipos_asignados) ? colab.equipos_asignados : [];
    estadoActual.equiposPreviosAsignados = asignados;

    if (estadoActual.tipoActa === 'egreso') {
        estadoActual.devolucionParcial = false;
        if (asignados.length > 0) {
            estadoActual.incluirEquipos = true;
            estadoActual.equipos = asignados.map((eq) => ({
                id: proximoEquipoId++,
                equipoDbId: Number(eq.equipo_id),
                asignacionId: Number(eq.asignacion_id),
                tipo: eq.tipo || 'Laptop',
                marca: eq.marca || '',
                modelo: eq.modelo || '',
                serie: eq.serial || '',
                condicion: catalogosApp.condicionesDevolucion[0] || 'Buen estado'
            }));
        } else {
            // Colaborador sin equipos activos en custodia: desactivar devolución de equipos automáticamente
            // para permitir emitir Acta de Egreso (baja de accesos) o usar Egreso rápido sin trabas.
            estadoActual.incluirEquipos = false;
            estadoActual.incluirCuenta = true;
            estadoActual.accesosRevocados = true;
            estadoActual.equipos = [];
        }
    } else if (estadoActual.tipoActa === 'cambio') {
        estadoActual.devolucionParcial = false;
        estadoActual.incluirBienvenida = false;
        estadoActual.incluirCuenta = false;
        estadoActual.accesosRevocados = false;
        estadoActual.incluirEquipos = true;
        estadoActual.equipos = [];
        estadoActual.equiposCambioDevolver = asignados.map((eq) => ({
            id: proximoEquipoId++,
            equipoDbId: Number(eq.equipo_id),
            asignacionId: Number(eq.asignacion_id),
            tipo: eq.tipo || 'Laptop',
            marca: eq.marca || '',
            modelo: eq.modelo || '',
            serie: eq.serial || '',
            condicion: catalogosApp.condicionesDevolucion[0] || 'Buen estado',
            seleccionado: false
        }));
        estadoActual.equiposCambioEntregar = [];
    } else {
        // En modo Ingreso: si el colaborador YA está activo en BD, desactivar Hoja de Bienvenida
        // por defecto (evita pedir clave temporal al asignar equipos a personal ya existente; puede activarse en 1 clic).
        if (colab.estado === 'activo') {
            estadoActual.incluirBienvenida = false;
            estadoActual.incluirEquipos = true;
        } else {
            // Reingreso de ex-colaborador: mantener Hoja de Bienvenida activa
            estadoActual.incluirBienvenida = true;
            estadoActual.incluirEquipos = true;
        }
        if (estadoActual.equipos.length === 0) {
            estadoActual.equipos = [{
                id: proximoEquipoId++,
                equipoDbId: null,
                asignacionId: null,
                ...EQUIPO_POR_DEFECTO
            }];
        }
    }

    marcarActaComoModificada();
}

export function desvincularColaboradorEnEstado() {
    estadoActual.colaboradorId = null;
    estadoActual.colaboradorDesdeBd = false;
    estadoActual.estadoColaboradorOriginal = null;
    estadoActual.equiposPreviosAsignados = [];
    estadoActual.egresoManualExcepcional = false;
    estadoActual.nombre = '';
    estadoActual.apellido = '';
    estadoActual.cedula = '';
    estadoActual.cargo = '';
    estadoActual.supervisorId = null;
    estadoActual.supervisor = '';
    estadoActual.correo = '';
    if (estadoActual.tipoActa === 'egreso') {
        estadoActual.equipos = [];
    } else if (estadoActual.tipoActa === 'cambio') {
        estadoActual.equipos = [];
        estadoActual.equiposCambioDevolver = [];
        estadoActual.equiposCambioEntregar = [];
    } else {
        estadoActual.incluirBienvenida = true;
    }
    marcarActaComoModificada();
}

export function agregarEquipoEnEstado(desdeInventario = null) {
    const nuevoEquipo = {
        id: proximoEquipoId++,
        equipoDbId: desdeInventario ? Number(desdeInventario.id) : null,
        asignacionId: null,
        tipo: desdeInventario?.tipo || catalogosApp.tiposEquipo[0] || 'Laptop',
        marca: desdeInventario?.marca || '',
        modelo: desdeInventario?.modelo || '',
        serie: desdeInventario?.serial || '',
        condicion: catalogosApp.condicionesDevolucion[0] || 'Buen estado'
    };

    // Si había una única fila vacía por defecto y agregamos desde inventario, la reemplazamos
    if (
        desdeInventario &&
        estadoActual.equipos.length === 1 &&
        !estadoActual.equipos[0].equipoDbId &&
        !estadoActual.equipos[0].marca &&
        !estadoActual.equipos[0].modelo &&
        !estadoActual.equipos[0].serie
    ) {
        estadoActual.equipos = [nuevoEquipo];
    } else {
        estadoActual.equipos.push(nuevoEquipo);
    }

    marcarActaComoModificada();
    return nuevoEquipo;
}

export function eliminarEquipoEnEstado(equipoId) {
    estadoActual.equipos = estadoActual.equipos.filter((item) => item.id !== equipoId);
    marcarActaComoModificada();
}

export function agregarEquipoCambioEntregarEnEstado(desdeInventario = null) {
    const nuevoEquipo = {
        id: proximoEquipoId++,
        equipoDbId: desdeInventario ? Number(desdeInventario.id) : null,
        asignacionId: null,
        tipo: desdeInventario?.tipo || catalogosApp.tiposEquipo[0] || 'Laptop',
        marca: desdeInventario?.marca || '',
        modelo: desdeInventario?.modelo || '',
        serie: desdeInventario?.serial || '',
        condicion: catalogosApp.condicionesDevolucion[0] || 'Buen estado'
    };

    if (
        desdeInventario &&
        estadoActual.equiposCambioEntregar.length === 1 &&
        !estadoActual.equiposCambioEntregar[0].equipoDbId &&
        !estadoActual.equiposCambioEntregar[0].marca &&
        !estadoActual.equiposCambioEntregar[0].modelo &&
        !estadoActual.equiposCambioEntregar[0].serie
    ) {
        estadoActual.equiposCambioEntregar = [nuevoEquipo];
    } else {
        estadoActual.equiposCambioEntregar.push(nuevoEquipo);
    }

    marcarActaComoModificada();
    return nuevoEquipo;
}

export function eliminarEquipoCambioEntregarEnEstado(equipoId) {
    estadoActual.equiposCambioEntregar = estadoActual.equiposCambioEntregar.filter((item) => item.id !== equipoId);
    marcarActaComoModificada();
}
