// modulos/constantes.js - Catálogos base de respaldo del generador de actas

export const TIPOS_EQUIPO_BASE = [
    'Laptop',
    'Desktop',
    'Monitor',
    'Mouse',
    'Teclado',
    'Teléfono Corporativo',
    'Cargador / Adaptador',
    'Otro'
];

export const CONDICIONES_DEVOLUCION = [
    'Buen estado',
    'Con detalles de uso',
    'Dañado',
    'No devuelto'
];

export const MOTIVOS_EGRESO = [
    'Retiro voluntario',
    'Finalización de contrato',
    'Cambio de cargo / área',
    'Desvinculación',
    'Préstamo finalizado',
    'Otro'
];

export const MOTIVOS_CAMBIO = [
    'Asignación adicional',
    'Renovación / Recambio de equipo',
    'Falla técnica / Reparación',
    'Devolución de equipo',
    'Préstamo / Reubicación',
    'Otro'
];

export const EQUIPO_POR_DEFECTO = Object.freeze({
    tipo: 'Laptop',
    marca: '',
    modelo: '',
    serie: '',
    condicion: 'Buen estado'
});

export const TAMANO_MAX_LOGO_BYTES = 5 * 1024 * 1024; // 5 MB
