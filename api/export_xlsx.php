<?php
declare(strict_types=1);

// api/export_xlsx.php - Exportación real a Excel (.xlsx) para Inventario, Colaboradores e Historial
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/xlsx_builder.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    json_error('Método no permitido.', 405);
}

$pdo = db();
$tipo = trim((string) ($_GET['tipo'] ?? 'equipos'));
$q = trim((string) ($_GET['q'] ?? ''));
$estado = trim((string) ($_GET['estado'] ?? 'todos'));
$fechaHoy = date('Y-m-d');

$xlsx = new XlsxBuilder();
$filename = "Reporte_Actas_IT_{$fechaHoy}.xlsx";

if ($tipo === 'equipos') {
    $filename = "Inventario_Equipos_{$fechaHoy}.xlsx";
    $where = [];
    $params = [];
    if (in_array($estado, ['disponible', 'asignado', 'en_reparacion', 'baja'], true)) {
        $where[] = 'eq.estado = ?';
        $params[] = $estado;
    }
    if ($q !== '') {
        $tokens = preg_split('/\s+/', $q) ?: [$q];
        $tokens = array_values(array_filter(array_slice($tokens, 0, 5), static fn($t) => $t !== ''));
        foreach ($tokens as $tok) {
            $like = '%' . $tok . '%';
            $where[] = "(eq.tipo LIKE ? OR eq.marca LIKE ? OR eq.modelo LIKE ? OR eq.serial LIKE ? OR eq.notas LIKE ? OR e.nombre LIKE ? OR CONCAT_WS(' ', c.nombre, c.apellido) LIKE ?)";
            array_push($params, $like, $like, $like, $like, $like, $like, $like);
        }
    }
    $whereSql = $where ? ('WHERE ' . implode(' AND ', $where)) : '';

    $stmt = $pdo->prepare(
        "SELECT eq.id, eq.tipo, eq.marca, eq.modelo, eq.serial, eq.estado, eq.condicion_actual,
                e.nombre AS empresa_nombre, s.nombre AS sede_nombre,
                CONCAT_WS(' ', c.nombre, NULLIF(c.apellido, '')) AS custodio,
                c.cedula AS custodio_cedula,
                (SELECT COUNT(*) FROM asignaciones_equipo ax WHERE ax.equipo_id = eq.id) AS total_manos,
                (SELECT COUNT(*) FROM asignaciones_equipo ax WHERE ax.equipo_id = eq.id AND ax.condicion_devolucion IS NOT NULL AND ax.condicion_devolucion <> '' AND LOWER(ax.condicion_devolucion) NOT IN ('buen estado', 'anulación de acta', 'anulacion de acta')) AS total_incidencias,
                eq.notas
         FROM equipos eq
         LEFT JOIN empresas e ON e.id = eq.empresa_id
         LEFT JOIN sedes s ON s.id = eq.sede_id
         LEFT JOIN asignaciones_equipo a ON a.equipo_id = eq.id AND a.activa = 1
         LEFT JOIN colaboradores c ON c.id = a.colaborador_id
         $whereSql
         ORDER BY FIELD(eq.estado, 'asignado', 'disponible', 'en_reparacion', 'baja'), eq.id DESC"
    );
    $stmt->execute($params);
    $equiposRows = $stmt->fetchAll();

    $mapaEstados = [
        'disponible' => 'Disponible',
        'asignado' => 'Asignado',
        'en_reparacion' => 'En reparación',
        'baja' => 'Baja / Desincorporado',
    ];

    $filasHoja1 = [];
    foreach ($equiposRows as $r) {
        $filasHoja1[] = [
            (int) $r['id'],
            $r['tipo'],
            $r['marca'],
            $r['modelo'],
            $r['serial'],
            $mapaEstados[$r['estado']] ?? $r['estado'],
            $r['condicion_actual'],
            $r['empresa_nombre'] ?? '',
            $r['sede_nombre'] ?? '',
            $r['custodio'] ?? 'En stock',
            $r['custodio_cedula'] ?? '',
            (int) $r['total_manos'],
            (int) $r['total_incidencias'],
            $r['notas'] ?? '',
        ];
    }

    $xlsx->addSheet('Inventario Equipos', [
        'ID', 'Tipo', 'Marca', 'Modelo', 'Serial', 'Estado', 'Condición Actual',
        'Empresa', 'Sede', 'Custodio Actual', 'Cédula Custodio', 'Manos Históricas', 'Incidencias', 'Notas'
    ], $filasHoja1);

    // Hoja 2: Trazabilidad completa de los equipos filtrados (si hay filtro, restringe a esos IDs)
    $trazaRows = [];
    if (!empty($equiposRows)) {
        $eqIdsFiltrados = array_map(static fn($r) => (int) $r['id'], $equiposRows);
        $phEq = implode(',', array_fill(0, count($eqIdsFiltrados), '?'));
        $stmtTraza = $pdo->prepare(
            "SELECT eq.serial, CONCAT_WS(' ', eq.tipo, eq.marca, eq.modelo) AS equipo,
                    CONCAT_WS(' ', c.nombre, NULLIF(c.apellido, '')) AS custodio,
                    c.cedula, ec.nombre AS empresa,
                    a.fecha_asignacion, ai.codigo_acta AS acta_ingreso,
                    a.fecha_devolucion, ae.codigo_acta AS acta_egreso,
                    a.condicion_devolucion, ae.motivo_egreso,
                    IF(a.activa = 1, 'En custodia actual', 'Devuelto') AS estado_custodia,
                    COALESCE(NULLIF(ae.observaciones, ''), ai.observaciones, '') AS observaciones
             FROM asignaciones_equipo a
             INNER JOIN equipos eq ON eq.id = a.equipo_id
             INNER JOIN colaboradores c ON c.id = a.colaborador_id
             LEFT JOIN empresas ec ON ec.id = c.empresa_id
             LEFT JOIN actas ai ON ai.id = a.acta_ingreso_id
             LEFT JOIN actas ae ON ae.id = a.acta_egreso_id
             WHERE a.equipo_id IN ($phEq)
             ORDER BY eq.serial ASC, a.fecha_asignacion DESC, a.id DESC"
        );
        $stmtTraza->execute($eqIdsFiltrados);
        $trazaRows = $stmtTraza->fetchAll();
    }

    $filasHoja2 = [];
    foreach ($trazaRows as $t) {
        $filasHoja2[] = [
            $t['serial'] ?? '',
            $t['equipo'] ?? '',
            $t['custodio'] ?? '',
            $t['cedula'] ?? '',
            $t['empresa'] ?? '',
            $t['fecha_asignacion'] ?? '',
            $t['acta_ingreso'] ?? '',
            $t['fecha_devolucion'] ?? '',
            $t['acta_egreso'] ?? '',
            $t['condicion_devolucion'] ?? '',
            $t['motivo_egreso'] ?? '',
            $t['estado_custodia'] ?? '',
            $t['observaciones'] ?? '',
        ];
    }

    $xlsx->addSheet('Trazabilidad Custodia', [
        'Serial', 'Equipo', 'Custodio', 'Cédula', 'Empresa',
        'Fecha Entrega', 'Acta Ingreso', 'Fecha Devolución', 'Acta Egreso',
        'Condición Devolución', 'Motivo Egreso', 'Estado Custodia', 'Observaciones'
    ], $filasHoja2);
} elseif ($tipo === 'colaboradores') {
    $sufijoEst = $estado === 'activo' ? 'Activos' : ($estado === 'egresado' ? 'Egresados' : 'Todos');
    $filename = "Colaboradores_{$sufijoEst}_IT_{$fechaHoy}.xlsx";
    $where = [];
    $params = [];
    if ($estado === 'activo' || $estado === 'egresado') {
        $where[] = 'c.estado = ?';
        $params[] = $estado;
    }
    if ($q !== '') {
        $tokens = preg_split('/\s+/', $q) ?: [$q];
        $tokens = array_values(array_filter(array_slice($tokens, 0, 5), static fn($t) => $t !== ''));
        foreach ($tokens as $tok) {
            $like = '%' . $tok . '%';
            $where[] = "(CONCAT_WS(' ', c.nombre, c.apellido) LIKE ? OR c.cedula LIKE ? OR c.correo_corporativo LIKE ? OR c.cargo LIKE ? OR e.nombre LIKE ?)";
            array_push($params, $like, $like, $like, $like, $like);
        }
    }
    $whereSql = $where ? ('WHERE ' . implode(' AND ', $where)) : '';

    $stmt = $pdo->prepare(
        "SELECT c.id, c.tipo, c.cedula, CONCAT_WS(' ', c.nombre, NULLIF(c.apellido, '')) AS nombre_completo,
                c.cargo, COALESCE(NULLIF(CONCAT_WS(' ', sup.nombre, NULLIF(sup.apellido, '')), ''), c.supervisor) AS supervisor,
                e.nombre AS empresa_nombre, s.nombre AS sede_nombre,
                c.correo_corporativo, c.estado, c.fecha_ingreso, c.fecha_egreso,
                (SELECT COUNT(*) FROM asignaciones_equipo a WHERE a.colaborador_id = c.id AND a.activa = 1) AS eq_actuales,
                (SELECT COUNT(*) FROM asignaciones_equipo a WHERE a.colaborador_id = c.id) AS eq_historicos,
                (SELECT COUNT(*) FROM asignaciones_equipo a WHERE a.colaborador_id = c.id AND a.condicion_devolucion IS NOT NULL AND a.condicion_devolucion <> '' AND LOWER(a.condicion_devolucion) NOT IN ('buen estado', 'anulación de acta', 'anulacion de acta')) AS incidencias
         FROM colaboradores c
         LEFT JOIN colaboradores sup ON sup.id = c.supervisor_id
         LEFT JOIN empresas e ON e.id = c.empresa_id
         LEFT JOIN sedes s ON s.id = c.sede_id
         $whereSql
         ORDER BY c.estado ASC, c.nombre ASC"
    );
    $stmt->execute($params);
    $colRows = $stmt->fetchAll();

    $filasCol = [];
    foreach ($colRows as $c) {
        $filasCol[] = [
            $c['tipo'],
            $c['cedula'],
            $c['nombre_completo'],
            $c['cargo'],
            $c['supervisor'],
            $c['empresa_nombre'] ?? '',
            $c['sede_nombre'] ?? '',
            $c['correo_corporativo'] ?? '',
            $c['estado'] === 'activo' ? 'Activo' : 'Egresado',
            $c['fecha_ingreso'] ?? '',
            $c['fecha_egreso'] ?? '',
            (int) $c['eq_actuales'],
            (int) $c['eq_historicos'],
            (int) $c['incidencias'],
        ];
    }

    $xlsx->addSheet('Colaboradores', [
        'Tipo', 'Cédula', 'Nombre Completo', 'Cargo', 'Supervisor', 'Empresa', 'Sede',
        'Correo Corporativo', 'Estado', 'Fecha Ingreso', 'Fecha Egreso',
        'Equipos Actuales', 'Equipos Históricos', 'Incidencias'
    ], $filasCol);

    // Hoja 2: Detalle de equipos actualmente asignados a los colaboradores filtrados
    $asigRows = [];
    if (!empty($colRows)) {
        $colIdsFiltrados = array_map(static fn($r) => (int) $r['id'], $colRows);
        $phCol = implode(',', array_fill(0, count($colIdsFiltrados), '?'));
        $stmtAsig = $pdo->prepare(
            "SELECT c.cedula, CONCAT_WS(' ', c.nombre, NULLIF(c.apellido, '')) AS colaborador,
                    eq.tipo, eq.marca, eq.modelo, eq.serial, a.fecha_asignacion
             FROM asignaciones_equipo a
             INNER JOIN colaboradores c ON c.id = a.colaborador_id
             INNER JOIN equipos eq ON eq.id = a.equipo_id
             WHERE a.activa = 1 AND a.colaborador_id IN ($phCol)
             ORDER BY c.nombre ASC, eq.tipo ASC"
        );
        $stmtAsig->execute($colIdsFiltrados);
        $asigRows = $stmtAsig->fetchAll();
    }

    $filasAsig = [];
    foreach ($asigRows as $a) {
        $filasAsig[] = [
            $a['cedula'] ?? '',
            $a['colaborador'] ?? '',
            $a['tipo'] ?? '',
            $a['marca'] ?? '',
            $a['modelo'] ?? '',
            $a['serial'] ?? '',
            $a['fecha_asignacion'] ?? '',
        ];
    }

    $xlsx->addSheet('Equipos Asignados', [
        'Cédula', 'Colaborador', 'Tipo', 'Marca', 'Modelo', 'Serial', 'Fecha Asignación'
    ], $filasAsig);
} elseif ($tipo === 'actas') {
    $filename = "Historial_Actas_IT_{$fechaHoy}.xlsx";
    $tipoActa = trim((string) ($_GET['tipo_acta'] ?? 'todos'));
    $empresaId = !empty($_GET['empresa_id']) ? (int) $_GET['empresa_id'] : 0;

    $where = [];
    $params = [];
    if (in_array($tipoActa, ['ingreso', 'egreso', 'cambio'], true)) {
        $where[] = 'a.tipo_acta = ?';
        $params[] = $tipoActa;
    }
    if ($empresaId > 0) {
        $where[] = 'a.empresa_id = ?';
        $params[] = $empresaId;
    }
    if ($q !== '') {
        $like = '%' . $q . '%';
        $where[] = "(a.codigo_acta LIKE ? OR CONCAT_WS(' ', c.nombre, c.apellido) LIKE ? OR c.cedula LIKE ? OR c.correo_corporativo LIKE ? OR e.nombre LIKE ?)";
        array_push($params, $like, $like, $like, $like, $like);
    }
    $whereSql = $where ? ('WHERE ' . implode(' AND ', $where)) : '';

    $stmt = $pdo->prepare(
        "SELECT a.codigo_acta, a.tipo_acta, a.estado, a.fecha_acta,
                CONCAT_WS(' ', c.nombre, NULLIF(c.apellido, '')) AS colaborador,
                c.cedula, c.correo_corporativo,
                e.nombre AS empresa_nombre, s.nombre AS sede_nombre,
                a.responsable_ti_nombre, a.motivo_egreso,
                CASE
                    WHEN a.tipo_acta = 'cambio' THEN
                        COALESCE(JSON_LENGTH(JSON_EXTRACT(a.snapshot_json, '$.equiposDevolver')), 0)
                        + COALESCE(JSON_LENGTH(JSON_EXTRACT(a.snapshot_json, '$.equiposEntregar')), 0)
                    ELSE COALESCE(JSON_LENGTH(JSON_EXTRACT(a.snapshot_json, '$.equipos')), 0)
                END AS cant_equipos,
                a.observaciones, a.motivo_anulacion
         FROM actas a
         LEFT JOIN colaboradores c ON c.id = a.colaborador_id
         LEFT JOIN empresas e ON e.id = a.empresa_id
         LEFT JOIN sedes s ON s.id = a.sede_id
         $whereSql
         ORDER BY a.id DESC"
    );
    $stmt->execute($params);
    $actasRows = $stmt->fetchAll();

    $filasActas = [];
    foreach ($actasRows as $r) {
        $tipoLabel = match ($r['tipo_acta']) {
            'egreso' => 'Egreso',
            'cambio' => 'Cambio',
            default => 'Ingreso',
        };
        $filasActas[] = [
            $r['codigo_acta'],
            $tipoLabel,
            $r['estado'] === 'anulada' ? 'Anulada' : 'Emitida',
            $r['fecha_acta'],
            $r['colaborador'] ?? '',
            $r['cedula'] ?? '',
            $r['correo_corporativo'] ?? '',
            $r['empresa_nombre'] ?? '',
            $r['sede_nombre'] ?? '',
            $r['responsable_ti_nombre'] ?? '',
            $r['motivo_egreso'] ?? '',
            (int) ($r['cant_equipos'] ?? 0),
            $r['observaciones'] ?? '',
            $r['motivo_anulacion'] ?? '',
        ];
    }

    $xlsx->addSheet('Historial Actas', [
        'Código', 'Tipo', 'Estado', 'Fecha', 'Colaborador', 'Cédula', 'Correo',
        'Empresa', 'Sede', 'Responsable TI', 'Motivo Egreso / Cambio', 'Equipos', 'Observaciones', 'Motivo Anulación'
    ], $filasActas);
} else {
    json_error('Tipo de reporte XLSX inválido.', 400);
}

$binario = $xlsx->buildBinary();

header_remove('Content-Type');
header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
header('Content-Disposition: attachment; filename="' . $filename . '"');
header('Content-Length: ' . strlen($binario));
header('Cache-Control: no-store, no-cache, must-revalidate');
echo $binario;
exit;
