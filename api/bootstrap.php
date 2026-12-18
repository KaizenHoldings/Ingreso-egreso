<?php
declare(strict_types=1);

// api/bootstrap.php - Carga inicial con conteos de uso para decisiones Poka-Yoke en UI
require_once __DIR__ . '/db.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    json_error('Método no permitido.', 405);
}

$pdo = db();

$empresas = $pdo->query(
    'SELECT e.id, e.codigo, e.nombre, e.dominio_correo, e.logo_horizontal_path, e.logo_vertical_path,
            e.logo_default, e.wifi_qr_path, e.activa, e.solo_inventario,
            ((SELECT COUNT(*) FROM actas a WHERE a.empresa_id = e.id)
             + (SELECT COUNT(*) FROM colaboradores c WHERE c.empresa_id = e.id)
             + (SELECT COUNT(*) FROM equipos eq WHERE eq.empresa_id = e.id)
             + (SELECT COUNT(*) FROM sedes s WHERE s.empresa_id = e.id)) AS total_usos
     FROM empresas e
     ORDER BY e.activa DESC, e.nombre ASC'
)->fetchAll();
$empresas = enriquecer_empresas_paraguas($pdo, $empresas);

$sedes = $pdo->query(
    'SELECT s.id, s.nombre, s.direccion, s.empresa_id, e.nombre AS empresa_nombre, s.es_default, s.activa,
            ((SELECT COUNT(*) FROM actas a WHERE a.sede_id = s.id)
             + (SELECT COUNT(*) FROM colaboradores c WHERE c.sede_id = s.id)
             + (SELECT COUNT(*) FROM equipos eq WHERE eq.sede_id = s.id)) AS total_usos
     FROM sedes s
     LEFT JOIN empresas e ON e.id = s.empresa_id
     ORDER BY s.activa DESC, s.es_default DESC, s.nombre ASC'
)->fetchAll();

$responsables = $pdo->query(
    'SELECT r.id, r.nombre, r.cargo, r.es_default, r.activo,
            (SELECT COUNT(*) FROM actas a WHERE a.responsable_ti_id = r.id) AS total_usos
     FROM responsables_ti r
     ORDER BY r.activo DESC, r.es_default DESC, r.nombre ASC'
)->fetchAll();

$catRows = $pdo->query(
    'SELECT id, grupo, valor, orden, activo
     FROM catalogos
     WHERE activo = 1
     ORDER BY grupo ASC, orden ASC, valor ASC'
)->fetchAll();

$catalogos = [
    'tipo_equipo' => [],
    'motivo_egreso' => [],
    'condicion_devolucion' => [],
];
foreach ($catRows as $row) {
    $catalogos[$row['grupo']][] = $row;
}

$cfgRows = $pdo->query("SELECT clave, valor FROM configuracion_global WHERE clave <> 'auditoria_equipos_eliminados'")->fetchAll();
$configGlobal = [
    'android_qr_path' => null,
    'ios_qr_path' => null,
    'pie_pagina' => 'Gestión de Activos IT - Corporativo',
];
foreach ($cfgRows as $r) {
    $configGlobal[$r['clave']] = $r['valor'];
}

$resumen = [
    'colaboradores_activos' => (int) $pdo->query("SELECT COUNT(*) FROM colaboradores WHERE estado = 'activo'")->fetchColumn(),
    'equipos_disponibles' => (int) $pdo->query("SELECT COUNT(*) FROM equipos WHERE estado = 'disponible'")->fetchColumn(),
    'equipos_asignados' => (int) $pdo->query("SELECT COUNT(*) FROM equipos WHERE estado = 'asignado'")->fetchColumn(),
    'total_actas' => (int) $pdo->query("SELECT COUNT(*) FROM actas WHERE estado = 'emitida'")->fetchColumn(),
];

json_ok([
    'empresas' => $empresas,
    'sedes' => $sedes,
    'responsables_ti' => $responsables,
    'catalogos' => $catalogos,
    'configuracion_global' => $configGlobal,
    'resumen' => $resumen,
]);
