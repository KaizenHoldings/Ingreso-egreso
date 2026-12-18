<?php
declare(strict_types=1);

// api/actas.php - Emisión transaccional Poka-Yoke de Actas de Ingreso/Egreso y anulación auditable
require_once __DIR__ . '/db.php';

$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];

const MAX_EQUIPOS_POR_ACTA = 15;
const TIPOS_SERIALIZABLES = [
    'laptop',
    'desktop',
    'mini pc / nuc',
    'all in one',
    'monitor',
    'ipad / tablet',
    'teléfono corporativo',
    'telefono corporativo',
];

function generar_codigo_acta(PDO $pdo, string $tipoActa, string $fechaActa): string
{
    $prefijo = match ($tipoActa) {
        'egreso' => 'EGR',
        'cambio' => 'CAM',
        default => 'ING',
    };
    $anio = substr($fechaActa, 0, 4);
    if (!preg_match('/^\d{4}$/', $anio)) {
        $anio = date('Y');
    }
    $patron = sprintf('%s-%s-%%', $prefijo, $anio);
    // FOR UPDATE previene colisiones concurrentes dentro de la transacción
    $stmt = $pdo->prepare('SELECT codigo_acta FROM actas WHERE codigo_acta LIKE ? ORDER BY id DESC LIMIT 1 FOR UPDATE');
    $stmt->execute([$patron]);
    $ultimo = $stmt->fetchColumn();
    $siguiente = 1;
    if (is_string($ultimo) && preg_match('/-(\d+)$/', $ultimo, $m)) {
        $siguiente = ((int) $m[1]) + 1;
    }
    return sprintf('%s-%s-%04d', $prefijo, $anio, $siguiente);
}

function normalizar_texto_simple(string $valor): string
{
    return trim(preg_replace('/\s+/', ' ', $valor) ?? '');
}

function normalizar_serial_acta(string $serial): string
{
    return strtoupper(preg_replace('/\s+/', '', trim($serial)) ?? '');
}

function normalizar_cedula_acta(string $raw): string
{
    $limpio = strtoupper(trim($raw));
    if ($limpio === '') {
        return '';
    }
    if (preg_match('/^([VE])[\s-]*([0-9.\s]+)$/', $limpio, $m)) {
        $digitos = preg_replace('/\D/', '', $m[2]) ?? '';
        return $digitos !== '' ? ($m[1] . '-' . $digitos) : '';
    }
    return $limpio;
}

function estado_equipo_por_condicion(string $condicion): string
{
    $norm = mb_strtolower(trim($condicion), 'UTF-8');
    if (str_contains($norm, 'dañ') || str_contains($norm, 'dan')) {
        return 'en_reparacion';
    }
    if (str_contains($norm, 'no devuelto') || str_contains($norm, 'extravi') || str_contains($norm, 'perdid')) {
        return 'baja';
    }
    return 'disponible';
}

function validar_fecha_razonable(string $fecha): void
{
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $fecha)) {
        json_error('La fecha del acta no tiene un formato válido (AAAA-MM-DD).', 400);
    }
    $dt = DateTimeImmutable::createFromFormat('!Y-m-d', $fecha);
    if (!$dt || $dt->format('Y-m-d') !== $fecha || (int) $dt->format('Y') < 1000) {
        json_error('La fecha del acta no es una fecha calendario válida.', 400);
    }
}

if ($method === 'GET') {
    $id = isset($_GET['id']) ? (int) $_GET['id'] : 0;
    if ($id > 0) {
        $stmt = $pdo->prepare(
            "SELECT a.*,
                    CONCAT_WS(' ', c.nombre, NULLIF(c.apellido, '')) AS colaborador_nombre,
                    c.cedula AS colaborador_cedula,
                    c.correo_corporativo AS colaborador_correo,
                    e.nombre AS empresa_nombre,
                    s.nombre AS sede_nombre
             FROM actas a
             LEFT JOIN colaboradores c ON c.id = a.colaborador_id
             LEFT JOIN empresas e ON e.id = a.empresa_id
             LEFT JOIN sedes s ON s.id = a.sede_id
             WHERE a.id = ?"
        );
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        if (!$row) {
            json_error('Acta no encontrada.', 404);
        }
        $row['snapshot'] = json_decode((string) $row['snapshot_json'], true);
        unset($row['snapshot_json']);
        json_ok($row);
    }

    $q = trim((string) ($_GET['q'] ?? ''));
    $tipo = trim((string) ($_GET['tipo'] ?? 'todos'));
    $empresaId = !empty($_GET['empresa_id']) ? (int) $_GET['empresa_id'] : 0;

    $where = [];
    $params = [];

    if (in_array($tipo, ['ingreso', 'egreso', 'cambio'], true)) {
        $where[] = 'a.tipo_acta = ?';
        $params[] = $tipo;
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

    $sql = "SELECT a.id, a.codigo_acta, a.tipo_acta, a.fecha_acta, a.colaborador_id,
                   a.empresa_id, a.sede_id, a.responsable_ti_nombre, a.motivo_egreso,
                   a.incluyo_bienvenida, a.incluyo_cuenta, a.incluyo_equipos, a.accesos_revocados,
                   a.estado, a.motivo_anulacion, a.anulada_en, a.creado_en,
                   CONCAT_WS(' ', c.nombre, NULLIF(c.apellido, '')) AS colaborador_nombre,
                   c.cedula AS colaborador_cedula,
                   c.correo_corporativo AS colaborador_correo,
                   e.nombre AS empresa_nombre,
                   s.nombre AS sede_nombre,
                   CASE
                       WHEN a.tipo_acta = 'cambio' THEN
                           COALESCE(JSON_LENGTH(JSON_EXTRACT(a.snapshot_json, '$.equiposDevolver')), 0)
                           + COALESCE(JSON_LENGTH(JSON_EXTRACT(a.snapshot_json, '$.equiposEntregar')), 0)
                       ELSE COALESCE(JSON_LENGTH(JSON_EXTRACT(a.snapshot_json, '$.equipos')), 0)
                   END AS cantidad_equipos,
                   COALESCE(JSON_LENGTH(JSON_EXTRACT(a.snapshot_json, '$.equiposDevolver')), 0) AS cantidad_devueltos,
                   COALESCE(JSON_LENGTH(JSON_EXTRACT(a.snapshot_json, '$.equiposEntregar')), 0) AS cantidad_entregados
            FROM actas a
            LEFT JOIN colaboradores c ON c.id = a.colaborador_id
            LEFT JOIN empresas e ON e.id = a.empresa_id
            LEFT JOIN sedes s ON s.id = a.sede_id
            $whereSql
            ORDER BY a.id DESC
            LIMIT 1000";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    json_ok($stmt->fetchAll());
}

if ($method === 'POST') {
    $input = get_json_body();
    $accion = trim((string) ($input['accion'] ?? 'crear'));

    // ========================================================================
    // ACCIÓN POKA-YOKE: ANULAR ACTA (reemplaza eliminación destructiva)
    // ========================================================================
    if ($accion === 'anular') {
        $id = (int) ($input['id'] ?? 0);
        $codigoConfirm = strtoupper(trim((string) ($input['codigo_confirmacion'] ?? '')));
        $motivo = normalizar_texto_simple((string) ($input['motivo_anulacion'] ?? ''));

        if ($id <= 0) {
            json_error('ID de acta inválido.', 400);
        }
        if (mb_strlen($motivo, 'UTF-8') < 10) {
            json_error('Debes indicar un motivo de anulación claro (mínimo 10 caracteres).', 400);
        }

        $pdo->beginTransaction();
        try {
            $stmtActa = $pdo->prepare('SELECT * FROM actas WHERE id = ? FOR UPDATE');
            $stmtActa->execute([$id]);
            $acta = $stmtActa->fetch();
            if (!$acta) {
                $pdo->rollBack();
                json_error('Acta no encontrada.', 404);
            }
            if ($acta['estado'] === 'anulada') {
                $pdo->rollBack();
                json_error('Esta acta ya fue anulada previamente.', 409);
            }
            if ($codigoConfirm !== strtoupper((string) $acta['codigo_acta'])) {
                $pdo->rollBack();
                json_error("El código de confirmación no coincide. Escribe exactamente {$acta['codigo_acta']}.", 400);
            }

            $snapshot = json_decode((string) $acta['snapshot_json'], true);
            if (!is_array($snapshot)) {
                $snapshot = [];
            }
            $estadoPrevio = is_array($snapshot['_estado_previo'] ?? null) ? $snapshot['_estado_previo'] : [];
            $prevColab = is_array($estadoPrevio['colaborador'] ?? null) ? $estadoPrevio['colaborador'] : null;
            $prevEquipos = is_array($estadoPrevio['equipos'] ?? null) ? $estadoPrevio['equipos'] : [];
            $colabId = !empty($acta['colaborador_id']) ? (int) $acta['colaborador_id'] : 0;

            $equiposLiberados = 0;
            $equiposRestaurados = 0;
            $colaboradorRestaurado = false;
            $colaboradorEstadoRestaurado = null;

            if ($acta['tipo_acta'] === 'egreso') {
                // 1. Verificar que los equipos devueltos en este acta de egreso no hayan sido reasignados a otra persona
                $stmtDev = $pdo->prepare(
                    'SELECT a.id, a.equipo_id, a.colaborador_id, a.condicion_entrega,
                            eq.tipo, eq.marca, eq.modelo, eq.serial, eq.estado AS equipo_estado
                     FROM asignaciones_equipo a
                     INNER JOIN equipos eq ON eq.id = a.equipo_id
                     WHERE a.acta_egreso_id = ?
                     FOR UPDATE'
                );
                $stmtDev->execute([$id]);
                $devueltas = $stmtDev->fetchAll();

                foreach ($devueltas as $asig) {
                    $stmtConf = $pdo->prepare(
                        "SELECT a2.id, CONCAT_WS(' ', c2.nombre, NULLIF(c2.apellido, '')) AS custodio
                         FROM asignaciones_equipo a2
                         INNER JOIN colaboradores c2 ON c2.id = a2.colaborador_id
                         WHERE a2.equipo_id = ? AND a2.activa = 1 AND a2.id <> ?
                         LIMIT 1"
                    );
                    $stmtConf->execute([$asig['equipo_id'], $asig['id']]);
                    $conflicto = $stmtConf->fetch();
                    if ($conflicto) {
                        $descEq = trim("{$asig['tipo']} {$asig['marca']} {$asig['modelo']}") . ($asig['serial'] ? " ({$asig['serial']})" : '');
                        $custodio = (string) ($conflicto['custodio'] ?: 'otro colaborador');
                        $pdo->rollBack();
                        json_error(
                            "No se puede anular este acta de egreso porque el equipo \"{$descEq}\" ya está asignado actualmente a {$custodio}. Anula o devuelve primero esa asignación.",
                            409
                        );
                    }
                }

                // 2. Reactivar las asignaciones cerradas por este egreso y devolver los equipos a estado 'asignado'
                foreach ($devueltas as $asig) {
                    $pdo->prepare(
                        'UPDATE asignaciones_equipo
                         SET activa = 1, acta_egreso_id = NULL, fecha_devolucion = NULL, condicion_devolucion = NULL
                         WHERE id = ?'
                    )->execute([$asig['id']]);

                    $prevEq = $prevEquipos[(string) $asig['equipo_id']] ?? null;
                    $condRestaurada = (is_array($prevEq) && !empty($prevEq['condicion_actual']))
                        ? (string) $prevEq['condicion_actual']
                        : ((string) ($asig['condicion_entrega'] ?: 'Buen estado'));

                    $pdo->prepare("UPDATE equipos SET estado = 'asignado', condicion_actual = ? WHERE id = ?")
                        ->execute([$condRestaurada, $asig['equipo_id']]);
                    $equiposRestaurados++;
                }

                // 3. Restaurar el colaborador a su estado anterior (ej. vuelve a 'activo' si fue egresado por este acta)
                if ($colabId > 0) {
                    $stmtCol = $pdo->prepare('SELECT id, estado, fecha_ingreso, fecha_egreso FROM colaboradores WHERE id = ? FOR UPDATE');
                    $stmtCol->execute([$colabId]);
                    $colRow = $stmtCol->fetch();

                    if ($colRow) {
                        // Verificar si existe otro acta de egreso definitivo POSTERIOR que siga vigente
                        $stmtOtroEgr = $pdo->prepare(
                            "SELECT id, snapshot_json FROM actas
                             WHERE colaborador_id = ? AND tipo_acta = 'egreso' AND estado = 'emitida' AND id > ?
                             ORDER BY id DESC"
                        );
                        $stmtOtroEgr->execute([$colabId, $id]);
                        $hayOtroEgresoDefinitivo = false;
                        foreach ($stmtOtroEgr->fetchAll() as $otro) {
                            $oSnap = json_decode((string) $otro['snapshot_json'], true);
                            if (!is_array($oSnap) || empty($oSnap['devolucionParcial'])) {
                                $hayOtroEgresoDefinitivo = true;
                                break;
                            }
                        }

                        if (!$hayOtroEgresoDefinitivo) {
                            $targetEstado = 'activo';
                            $targetFechaEgreso = null;

                            if ($prevColab !== null && empty($prevColab['creado_en_acta']) && !empty($prevColab['estado'])) {
                                $targetEstado = (string) $prevColab['estado'];
                                $targetFechaEgreso = $targetEstado === 'egresado'
                                    ? ($prevColab['fecha_egreso'] ?? null)
                                    : null;
                            }

                            // Invariante de integridad: si se restauraron equipos activos al colaborador, debe quedar activo
                            if ($equiposRestaurados > 0) {
                                $targetEstado = 'activo';
                                $targetFechaEgreso = null;
                            }

                            if ($colRow['estado'] !== $targetEstado || $colRow['fecha_egreso'] !== $targetFechaEgreso) {
                                $pdo->prepare('UPDATE colaboradores SET estado = ?, fecha_egreso = ? WHERE id = ?')
                                    ->execute([$targetEstado, $targetFechaEgreso, $colabId]);
                                $colaboradorRestaurado = true;
                                $colaboradorEstadoRestaurado = $targetEstado;
                            }
                        }
                    }
                }
            } elseif ($acta['tipo_acta'] === 'ingreso') {
                // 1. Liberar equipos cuyas asignaciones de este acta de ingreso aún siguen activas
                $stmtAsig = $pdo->prepare('SELECT id, equipo_id FROM asignaciones_equipo WHERE acta_ingreso_id = ? AND activa = 1 FOR UPDATE');
                $stmtAsig->execute([$id]);
                $activas = $stmtAsig->fetchAll();

                foreach ($activas as $asig) {
                    $pdo->prepare("UPDATE asignaciones_equipo SET activa = 0, fecha_devolucion = CURDATE(), condicion_devolucion = 'Anulación de acta' WHERE id = ?")
                        ->execute([$asig['id']]);

                    $prevEq = $prevEquipos[(string) $asig['equipo_id']] ?? null;
                    if (is_array($prevEq)) {
                        $estadoEqPrev = in_array($prevEq['estado'] ?? '', ['disponible', 'en_reparacion', 'baja'], true)
                            ? (string) $prevEq['estado']
                            : 'disponible';
                        $condEqPrev = !empty($prevEq['condicion_actual']) ? (string) $prevEq['condicion_actual'] : 'Buen estado';
                        $empEqPrev = array_key_exists('empresa_id', $prevEq) ? $prevEq['empresa_id'] : null;
                        $sedeEqPrev = array_key_exists('sede_id', $prevEq) ? $prevEq['sede_id'] : null;
                        $pdo->prepare('UPDATE equipos SET estado = ?, condicion_actual = ?, empresa_id = ?, sede_id = ? WHERE id = ?')
                            ->execute([$estadoEqPrev, $condEqPrev, $empEqPrev, $sedeEqPrev, $asig['equipo_id']]);
                    } else {
                        $pdo->prepare("UPDATE equipos SET estado = 'disponible' WHERE id = ?")
                            ->execute([$asig['equipo_id']]);
                    }
                    $equiposLiberados++;
                }

                // 2. Restaurar al colaborador a su estado anterior si no conserva otros equipos activos
                if ($colabId > 0) {
                    $stmtCol = $pdo->prepare('SELECT id, estado, fecha_ingreso, fecha_egreso, creado_en FROM colaboradores WHERE id = ? FOR UPDATE');
                    $stmtCol->execute([$colabId]);
                    $colRow = $stmtCol->fetch();

                    if ($colRow) {
                        $stmtRestEq = $pdo->prepare('SELECT COUNT(*) FROM asignaciones_equipo WHERE colaborador_id = ? AND activa = 1');
                        $stmtRestEq->execute([$colabId]);
                        $equiposActivosRestantes = (int) $stmtRestEq->fetchColumn();

                        $stmtOtrasEmitidas = $pdo->prepare("SELECT COUNT(*) FROM actas WHERE colaborador_id = ? AND estado = 'emitida' AND id <> ?");
                        $stmtOtrasEmitidas->execute([$colabId, $id]);
                        $otrasActasEmitidas = (int) $stmtOtrasEmitidas->fetchColumn();

                        $stmtOtrosIng = $pdo->prepare("SELECT COUNT(*) FROM actas WHERE colaborador_id = ? AND tipo_acta = 'ingreso' AND estado = 'emitida' AND id > ?");
                        $stmtOtrosIng->execute([$colabId, $id]);
                        $ingresosPosterioresEmitidos = (int) $stmtOtrosIng->fetchColumn();

                        if ($equiposActivosRestantes === 0) {
                            $targetEstado = null;
                            $targetFechaEgreso = null;

                            if ($prevColab !== null) {
                                if (!empty($prevColab['creado_en_acta']) && $otrasActasEmitidas === 0) {
                                    // Colaborador creado únicamente por este acta anulada: sacarlo de activos conservando trazabilidad en Historial
                                    $targetEstado = 'egresado';
                                    $targetFechaEgreso = (string) $acta['fecha_acta'];
                                } elseif (($prevColab['estado'] ?? '') === 'egresado' && $ingresosPosterioresEmitidos === 0) {
                                    // Era un reingreso de un ex-colaborador: devolverlo a egresado con su fecha original
                                    $targetEstado = 'egresado';
                                    $targetFechaEgreso = $prevColab['fecha_egreso'] ?: (string) $acta['fecha_acta'];
                                }
                            } else {
                                // Compatibilidad con actas antiguas sin _estado_previo
                                $stmtPrevEgr = $pdo->prepare(
                                    "SELECT fecha_acta FROM actas
                                     WHERE colaborador_id = ? AND tipo_acta = 'egreso' AND estado = 'emitida' AND id < ?
                                     ORDER BY id DESC LIMIT 1"
                                );
                                $stmtPrevEgr->execute([$colabId, $id]);
                                $prevEgrFecha = $stmtPrevEgr->fetchColumn();

                                if (is_string($prevEgrFecha) && $ingresosPosterioresEmitidos === 0) {
                                    $targetEstado = 'egresado';
                                    $targetFechaEgreso = $prevEgrFecha;
                                } elseif ($otrasActasEmitidas === 0) {
                                    $stmtDiff = $pdo->prepare('SELECT ABS(TIMESTAMPDIFF(SECOND, ?, ?))');
                                    $stmtDiff->execute([$colRow['creado_en'], $acta['creado_en']]);
                                    if ((int) $stmtDiff->fetchColumn() <= 10) {
                                        $targetEstado = 'egresado';
                                        $targetFechaEgreso = (string) $acta['fecha_acta'];
                                    }
                                }
                            }

                            if ($targetEstado !== null && ($colRow['estado'] !== $targetEstado || $colRow['fecha_egreso'] !== $targetFechaEgreso)) {
                                $pdo->prepare('UPDATE colaboradores SET estado = ?, fecha_egreso = ? WHERE id = ?')
                                    ->execute([$targetEstado, $targetFechaEgreso, $colabId]);
                                $colaboradorRestaurado = true;
                                $colaboradorEstadoRestaurado = $targetEstado;
                            }
                        }
                    }
                }
            } elseif ($acta['tipo_acta'] === 'cambio') {
                // 1. Verificar conflictos en equipos devueltos en este cambio (que no hayan sido reasignados luego)
                $stmtDev = $pdo->prepare(
                    'SELECT a.id, a.equipo_id, a.colaborador_id, a.condicion_entrega,
                            eq.tipo, eq.marca, eq.modelo, eq.serial, eq.estado AS equipo_estado
                     FROM asignaciones_equipo a
                     INNER JOIN equipos eq ON eq.id = a.equipo_id
                     WHERE a.acta_egreso_id = ?
                     FOR UPDATE'
                );
                $stmtDev->execute([$id]);
                $devueltas = $stmtDev->fetchAll();

                foreach ($devueltas as $asig) {
                    $stmtConf = $pdo->prepare(
                        "SELECT a2.id, CONCAT_WS(' ', c2.nombre, NULLIF(c2.apellido, '')) AS custodio
                         FROM asignaciones_equipo a2
                         INNER JOIN colaboradores c2 ON c2.id = a2.colaborador_id
                         WHERE a2.equipo_id = ? AND a2.activa = 1 AND a2.id <> ?
                         LIMIT 1"
                    );
                    $stmtConf->execute([$asig['equipo_id'], $asig['id']]);
                    $conflicto = $stmtConf->fetch();
                    if ($conflicto) {
                        $descEq = trim("{$asig['tipo']} {$asig['marca']} {$asig['modelo']}") . ($asig['serial'] ? " ({$asig['serial']})" : '');
                        $custodio = (string) ($conflicto['custodio'] ?: 'otro colaborador');
                        $pdo->rollBack();
                        json_error(
                            "No se puede anular este acta de cambio porque el equipo devuelto \"{$descEq}\" ya está asignado actualmente a {$custodio}. Anula o devuelve primero esa asignación.",
                            409
                        );
                    }
                }

                // 2. Reactivar asignaciones de los equipos que se habían devuelto en este cambio
                foreach ($devueltas as $asig) {
                    $pdo->prepare(
                        'UPDATE asignaciones_equipo
                         SET activa = 1, acta_egreso_id = NULL, fecha_devolucion = NULL, condicion_devolucion = NULL
                         WHERE id = ?'
                    )->execute([$asig['id']]);

                    $prevEq = $prevEquipos[(string) $asig['equipo_id']] ?? null;
                    $condRestaurada = (is_array($prevEq) && !empty($prevEq['condicion_actual']))
                        ? (string) $prevEq['condicion_actual']
                        : ((string) ($asig['condicion_entrega'] ?: 'Buen estado'));

                    $pdo->prepare("UPDATE equipos SET estado = 'asignado', condicion_actual = ? WHERE id = ?")
                        ->execute([$condRestaurada, $asig['equipo_id']]);
                    $equiposRestaurados++;
                }

                // 3. Liberar los equipos que se habían entregado/asignado en este cambio
                $stmtEnt = $pdo->prepare('SELECT id, equipo_id FROM asignaciones_equipo WHERE acta_ingreso_id = ? AND activa = 1 FOR UPDATE');
                $stmtEnt->execute([$id]);
                $entregadas = $stmtEnt->fetchAll();

                foreach ($entregadas as $asig) {
                    $pdo->prepare("UPDATE asignaciones_equipo SET activa = 0, fecha_devolucion = CURDATE(), condicion_devolucion = 'Anulación de acta' WHERE id = ?")
                        ->execute([$asig['id']]);

                    $prevEq = $prevEquipos[(string) $asig['equipo_id']] ?? null;
                    if (is_array($prevEq)) {
                        $estadoEqPrev = in_array($prevEq['estado'] ?? '', ['disponible', 'en_reparacion', 'baja'], true)
                            ? (string) $prevEq['estado']
                            : 'disponible';
                        $condEqPrev = !empty($prevEq['condicion_actual']) ? (string) $prevEq['condicion_actual'] : 'Buen estado';
                        $empEqPrev = array_key_exists('empresa_id', $prevEq) ? $prevEq['empresa_id'] : null;
                        $sedeEqPrev = array_key_exists('sede_id', $prevEq) ? $prevEq['sede_id'] : null;
                        $pdo->prepare('UPDATE equipos SET estado = ?, condicion_actual = ?, empresa_id = ?, sede_id = ? WHERE id = ?')
                            ->execute([$estadoEqPrev, $condEqPrev, $empEqPrev, $sedeEqPrev, $asig['equipo_id']]);
                    } else {
                        $pdo->prepare("UPDATE equipos SET estado = 'disponible' WHERE id = ?")
                            ->execute([$asig['equipo_id']]);
                    }
                    $equiposLiberados++;
                }

                // 4. Invariante de integridad: si se restauraron equipos activos al colaborador y figuraba egresado, reactivarlo
                if ($equiposRestaurados > 0 && $colabId > 0) {
                    $stmtCol = $pdo->prepare('SELECT estado FROM colaboradores WHERE id = ? FOR UPDATE');
                    $stmtCol->execute([$colabId]);
                    $estActualCol = $stmtCol->fetchColumn();
                    if ($estActualCol === 'egresado') {
                        $pdo->prepare("UPDATE colaboradores SET estado = 'activo', fecha_egreso = NULL WHERE id = ?")
                            ->execute([$colabId]);
                        $colaboradorRestaurado = true;
                        $colaboradorEstadoRestaurado = 'activo';
                    }
                }
            }

            $pdo->prepare("UPDATE actas SET estado = 'anulada', motivo_anulacion = ?, anulada_en = NOW() WHERE id = ?")
                ->execute([$motivo, $id]);

            $pdo->commit();
            json_ok([
                'id' => $id,
                'codigo_acta' => $acta['codigo_acta'],
                'tipo_acta' => $acta['tipo_acta'],
                'estado' => 'anulada',
                'equipos_liberados' => $equiposLiberados,
                'equipos_restaurados' => $equiposRestaurados,
                'colaborador_restaurado' => $colaboradorRestaurado,
                'colaborador_estado' => $colaboradorEstadoRestaurado,
            ]);
        } catch (Throwable $e) {
            $pdo->rollBack();
            json_error('No se pudo anular el acta.', 500, $e->getMessage());
        }
    }

    // ========================================================================
    // ACCIÓN POKA-YOKE: REEMPLAZO / CAMBIO DE EQUIPO (DEVUELVE VIEJO + ENTREGA NUEVO)
    // Mantiene al colaborador ACTIVO y genera ambas actas oficiales en 1 transacción
    // ========================================================================
    if ($accion === 'reemplazo') {
        $colaboradorId = (int) ($input['colaboradorId'] ?? 0);
        $asignacionViejaId = (int) ($input['asignacionViejaId'] ?? 0);
        $fecha = trim((string) ($input['fecha'] ?? date('Y-m-d')));
        validar_fecha_razonable($fecha);

        $responsableId = !empty($input['responsableTiId']) ? (int) $input['responsableTiId'] : null;
        $responsableNombre = normalizar_texto_simple((string) ($input['responsableTi'] ?? 'Sistema IT'));
        $condicionDev = normalizar_texto_simple((string) ($input['condicionDevolucion'] ?? 'Buen estado'));
        $observaciones = trim((string) ($input['observaciones'] ?? ''));
        $eqNuevoIn = is_array($input['equipoNuevo'] ?? null) ? $input['equipoNuevo'] : [];

        if ($colaboradorId <= 0 || $asignacionViejaId <= 0) {
            json_error('Selecciona el colaborador y el equipo actual que será devuelto.', 400);
        }
        if (mb_strtolower($condicionDev, 'UTF-8') !== 'buen estado' && mb_strlen($observaciones, 'UTF-8') < 10) {
            json_error('Al devolver un equipo con detalles de uso, dañado o no devuelto, describe la novedad en Observaciones (mínimo 10 caracteres).', 400);
        }

        $eqNuevoDbId = !empty($eqNuevoIn['equipoDbId']) ? (int) $eqNuevoIn['equipoDbId'] : null;
        $eqNuevoTipo = normalizar_texto_simple((string) ($eqNuevoIn['tipo'] ?? 'Laptop'));
        $eqNuevoMarca = normalizar_texto_simple((string) ($eqNuevoIn['marca'] ?? ''));
        $eqNuevoModelo = normalizar_texto_simple((string) ($eqNuevoIn['modelo'] ?? ''));
        $eqNuevoSerial = normalizar_serial_acta((string) ($eqNuevoIn['serie'] ?? ''));

        if (!$eqNuevoDbId) {
            $esSer = in_array(mb_strtolower($eqNuevoTipo, 'UTF-8'), TIPOS_SERIALIZABLES, true);
            if ($esSer && ($eqNuevoMarca === '' || $eqNuevoModelo === '' || $eqNuevoSerial === '')) {
                json_error("Para el equipo de reemplazo ($eqNuevoTipo) debes indicar Marca, Modelo y Serial.", 400);
            }
            if (!$esSer && $eqNuevoMarca === '' && $eqNuevoModelo === '') {
                json_error('Indica al menos la Marca o Modelo del equipo de reemplazo.', 400);
            }
        }

        $pdo->beginTransaction();
        try {
            $stmtCol = $pdo->prepare(
                'SELECT c.*, e.nombre AS empresa_nombre, e.logo_horizontal_path, e.logo_vertical_path, e.logo_default, e.wifi_qr_path, s.nombre AS sede_nombre
                 FROM colaboradores c
                 LEFT JOIN empresas e ON e.id = c.empresa_id
                 LEFT JOIN sedes s ON s.id = c.sede_id
                 WHERE c.id = ? FOR UPDATE'
            );
            $stmtCol->execute([$colaboradorId]);
            $col = $stmtCol->fetch();
            if (!$col || $col['estado'] !== 'activo') {
                $pdo->rollBack();
                json_error('El colaborador debe estar activo para realizar un reemplazo de equipo.', 409);
            }

            $stmtAsig = $pdo->prepare(
                'SELECT a.*, eq.tipo, eq.marca, eq.modelo, eq.serial, eq.estado AS equipo_estado, eq.condicion_actual, eq.empresa_id AS equipo_empresa_id, eq.sede_id AS equipo_sede_id
                 FROM asignaciones_equipo a
                 INNER JOIN equipos eq ON eq.id = a.equipo_id
                 WHERE a.id = ? AND a.colaborador_id = ? AND a.activa = 1 FOR UPDATE'
            );
            $stmtAsig->execute([$asignacionViejaId, $colaboradorId]);
            $asigVieja = $stmtAsig->fetch();
            if (!$asigVieja) {
                $pdo->rollBack();
                json_error('La asignación del equipo a devolver ya no está activa.', 409);
            }
            if ($fecha < $asigVieja['fecha_asignacion']) {
                $pdo->rollBack();
                json_error("La fecha del reemplazo ($fecha) no puede ser anterior a la fecha de entrega del equipo actual ({$asigVieja['fecha_asignacion']}).", 400);
            }

            // Resolver y validar equipo de reemplazo (anti-robo)
            $rowNuevo = null;
            if ($eqNuevoDbId) {
                $stmtN = $pdo->prepare('SELECT * FROM equipos WHERE id = ? FOR UPDATE');
                $stmtN->execute([$eqNuevoDbId]);
                $rowNuevo = $stmtN->fetch();
            } elseif ($eqNuevoSerial !== '') {
                $stmtN = $pdo->prepare('SELECT * FROM equipos WHERE serial = ? LIMIT 1 FOR UPDATE');
                $stmtN->execute([$eqNuevoSerial]);
                $rowNuevo = $stmtN->fetch();
                if ($rowNuevo) {
                    $eqNuevoDbId = (int) $rowNuevo['id'];
                }
            }

            if ($rowNuevo) {
                if ((int) $rowNuevo['id'] === (int) $asigVieja['equipo_id']) {
                    $pdo->rollBack();
                    json_error('El equipo de reemplazo no puede ser el mismo equipo que se está devolviendo.', 400);
                }
                if ($rowNuevo['estado'] !== 'disponible') {
                    $pdo->rollBack();
                    json_error("El equipo de reemplazo serial \"{$rowNuevo['serial']}\" no está disponible (estado actual: {$rowNuevo['estado']}).", 409);
                }
                $eqNuevoTipo = $rowNuevo['tipo'];
                $eqNuevoMarca = $rowNuevo['marca'];
                $eqNuevoModelo = $rowNuevo['modelo'];
                $eqNuevoSerial = $rowNuevo['serial'];
            } else {
                $insEq = $pdo->prepare(
                    "INSERT INTO equipos (tipo, marca, modelo, serial, estado, condicion_actual, empresa_id, sede_id)
                     VALUES (?, ?, ?, ?, 'disponible', 'Buen estado', ?, ?)"
                );
                $insEq->execute([$eqNuevoTipo, $eqNuevoMarca, $eqNuevoModelo, $eqNuevoSerial, $col['empresa_id'], $col['sede_id']]);
                $eqNuevoDbId = (int) $pdo->lastInsertId();
            }

            $logoPath = ($col['logo_default'] === 'vertical' && !empty($col['logo_vertical_path']))
                ? $col['logo_vertical_path']
                : ($col['logo_horizontal_path'] ?? $col['logo_vertical_path'] ?? null);

            $baseSnap = [
                'fecha' => $fecha,
                'empresaDbId' => $col['empresa_id'] ? (int) $col['empresa_id'] : null,
                'empresaNombre' => $col['empresa_nombre'] ?? '',
                'empresaLogo' => $logoPath,
                'sedeId' => $col['sede_id'] ? (int) $col['sede_id'] : null,
                'sede' => $col['sede_nombre'] ?? '',
                'responsableTiId' => $responsableId,
                'responsableTi' => $responsableNombre,
                'colaboradorId' => $colaboradorId,
                'tipoColaborador' => $col['tipo'],
                'nombre' => $col['nombre'],
                'apellido' => $col['apellido'],
                'cedula' => $col['cedula'],
                'cargo' => $col['cargo'],
                'supervisor' => $col['supervisor'],
                'correo' => $col['correo_corporativo'] ?? '',
                'claveTemporal' => '',
                'observaciones' => $observaciones,
            ];

            // Acta unificada de Cambio (devuelve equipo viejo + entrega equipo nuevo en 1 solo acta CAM-AAAA-XXXX)
            $codigoCambio = generar_codigo_acta($pdo, 'cambio', $fecha);
            $motivoSwap = 'Renovación / Recambio de equipo';
            $snapCambio = array_merge($baseSnap, [
                'tipoActa' => 'cambio',
                'codigoActa' => $codigoCambio,
                'motivoCambio' => $motivoSwap,
                'motivoCambioOtro' => '',
                'incluirBienvenida' => false,
                'incluirCuenta' => false,
                'accesosRevocados' => false,
                'incluirEquipos' => true,
                'equipos' => [],
                'equiposDevolver' => [[
                    'equipoDbId' => (int) $asigVieja['equipo_id'],
                    'asignacionId' => $asignacionViejaId,
                    'tipo' => $asigVieja['tipo'],
                    'marca' => $asigVieja['marca'],
                    'modelo' => $asigVieja['modelo'],
                    'serie' => $asigVieja['serial'],
                    'condicion' => $condicionDev,
                ]],
                'equiposEntregar' => [[
                    'equipoDbId' => $eqNuevoDbId,
                    'tipo' => $eqNuevoTipo,
                    'marca' => $eqNuevoMarca,
                    'modelo' => $eqNuevoModelo,
                    'serie' => $eqNuevoSerial,
                    'condicion' => 'Buen estado',
                ]],
                '_estado_previo' => [
                    'colaborador' => [
                        'creado_en_acta' => false,
                        'estado' => (string) $col['estado'],
                        'fecha_ingreso' => $col['fecha_ingreso'],
                        'fecha_egreso' => $col['fecha_egreso'],
                    ],
                    'equipos' => [
                        (string) $asigVieja['equipo_id'] => [
                            'estado' => (string) ($asigVieja['equipo_estado'] ?? 'asignado'),
                            'condicion_actual' => (string) ($asigVieja['condicion_actual'] ?: 'Buen estado'),
                            'empresa_id' => $asigVieja['equipo_empresa_id'] !== null ? (int) $asigVieja['equipo_empresa_id'] : null,
                            'sede_id' => $asigVieja['equipo_sede_id'] !== null ? (int) $asigVieja['equipo_sede_id'] : null,
                        ],
                        (string) $eqNuevoDbId => [
                            'estado' => (string) ($rowNuevo['estado'] ?? 'disponible'),
                            'condicion_actual' => (string) (($rowNuevo['condicion_actual'] ?? '') ?: 'Buen estado'),
                            'empresa_id' => $rowNuevo ? ($rowNuevo['empresa_id'] !== null ? (int) $rowNuevo['empresa_id'] : null) : ($col['empresa_id'] !== null ? (int) $col['empresa_id'] : null),
                            'sede_id' => $rowNuevo ? ($rowNuevo['sede_id'] !== null ? (int) $rowNuevo['sede_id'] : null) : ($col['sede_id'] !== null ? (int) $col['sede_id'] : null),
                        ],
                    ],
                ],
            ]);

            $insCam = $pdo->prepare(
                "INSERT INTO actas (codigo_acta, tipo_acta, fecha_acta, colaborador_id, empresa_id, sede_id, responsable_ti_id, responsable_ti_nombre, motivo_egreso, incluyo_bienvenida, incluyo_cuenta, incluyo_equipos, accesos_revocados, observaciones, estado, snapshot_json)
                 VALUES (?, 'cambio', ?, ?, ?, ?, ?, ?, ?, 0, 0, 1, 0, ?, 'emitida', ?)"
            );
            $insCam->execute([
                $codigoCambio, $fecha, $colaboradorId, $col['empresa_id'], $col['sede_id'],
                $responsableId, $responsableNombre, $motivoSwap, $observaciones,
                json_encode($snapCambio, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
            ]);
            $actaCambioId = (int) $pdo->lastInsertId();

            $nuevoEstadoViejo = estado_equipo_por_condicion($condicionDev);
            $pdo->prepare(
                'UPDATE asignaciones_equipo SET activa = 0, acta_egreso_id = ?, fecha_devolucion = ?, condicion_devolucion = ? WHERE id = ?'
            )->execute([$actaCambioId, $fecha, $condicionDev, $asignacionViejaId]);
            $pdo->prepare('UPDATE equipos SET estado = ?, condicion_actual = ? WHERE id = ?')
                ->execute([$nuevoEstadoViejo, $condicionDev, $asigVieja['equipo_id']]);

            // Preservar empresa propietaria de stock si el equipo ya la tenía (ej. CONSULTORA TMS, C.A.)
            $pdo->prepare("UPDATE equipos SET estado = 'asignado', empresa_id = COALESCE(empresa_id, ?), sede_id = COALESCE(?, sede_id) WHERE id = ?")
                ->execute([$col['empresa_id'], $col['sede_id'], $eqNuevoDbId]);
            $pdo->prepare(
                'INSERT INTO asignaciones_equipo (equipo_id, colaborador_id, acta_ingreso_id, fecha_asignacion, condicion_entrega, activa) VALUES (?, ?, ?, ?, ?, 1)'
            )->execute([$eqNuevoDbId, $colaboradorId, $actaCambioId, $fecha, 'Buen estado']);

            $pdo->commit();
            json_ok([
                'id' => $actaCambioId,
                'acta_id' => $actaCambioId,
                'codigo_acta' => $codigoCambio,
                'codigo_cambio' => $codigoCambio,
                'tipo_acta' => 'cambio',
                'colaborador_id' => $colaboradorId,
            ], 201);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            json_error('No se pudo completar el reemplazo de equipo.', 500, $e->getMessage());
        }
    }

    // ========================================================================
    // CREACIÓN TRANSACCIONAL DE ACTA CON REGLAS POKA-YOKE
    // ========================================================================
    $tipoRaw = trim((string) ($input['tipoActa'] ?? 'ingreso'));
    $tipoActa = in_array($tipoRaw, ['ingreso', 'egreso', 'cambio'], true) ? $tipoRaw : 'ingreso';
    $fecha = trim((string) ($input['fecha'] ?? date('Y-m-d')));
    validar_fecha_razonable($fecha);

    $empresaId = !empty($input['empresaDbId']) ? (int) $input['empresaDbId'] : null;
    $sedeId = !empty($input['sedeId']) ? (int) $input['sedeId'] : null;
    $responsableId = !empty($input['responsableTiId']) ? (int) $input['responsableTiId'] : null;
    $responsableNombre = normalizar_texto_simple((string) ($input['responsableTi'] ?? 'Sistema IT'));

    if (!$empresaId) {
        json_error('Debes seleccionar una empresa emisora válida.', 400);
    }
    $stmtEmpVal = $pdo->prepare('SELECT id, nombre, activa FROM empresas WHERE id = ?');
    $stmtEmpVal->execute([$empresaId]);
    $empVal = $stmtEmpVal->fetch();
    if (!$empVal || (int) $empVal['activa'] !== 1) {
        json_error('La empresa emisora seleccionada no existe o está inactiva.', 400);
    }
    if ($sedeId !== null) {
        $stmtSedeVal = $pdo->prepare('SELECT id FROM sedes WHERE id = ?');
        $stmtSedeVal->execute([$sedeId]);
        if (!$stmtSedeVal->fetch()) {
            json_error('La sede seleccionada no existe en la base de datos.', 400);
        }
    }
    if ($responsableId !== null) {
        $stmtRespVal = $pdo->prepare('SELECT id FROM responsables_ti WHERE id = ?');
        $stmtRespVal->execute([$responsableId]);
        if (!$stmtRespVal->fetch()) {
            json_error('El responsable TI seleccionado no existe en la base de datos.', 400);
        }
    }

    $colaboradorId = !empty($input['colaboradorId']) ? (int) $input['colaboradorId'] : null;
    $egresoManualExcepcional = !empty($input['egresoManualExcepcional']);
    $tipoColab = ($input['tipoColaborador'] ?? 'Persona') === 'Area' ? 'Area' : 'Persona';
    $nombre = normalizar_texto_simple((string) ($input['nombre'] ?? ''));
    $apellido = $tipoColab === 'Persona' ? normalizar_texto_simple((string) ($input['apellido'] ?? '')) : '';
    $cedula = $tipoColab === 'Persona' ? normalizar_cedula_acta((string) ($input['cedula'] ?? '')) : '';
    $cargo = $tipoColab === 'Persona' ? normalizar_texto_simple((string) ($input['cargo'] ?? '')) : '';
    $supervisorId = ($tipoColab === 'Persona' && !empty($input['supervisorId'])) ? (int) $input['supervisorId'] : null;
    $supervisor = '';
    if ($supervisorId !== null) {
        if ($colaboradorId && $supervisorId === $colaboradorId) {
            json_error('Un colaborador no puede ser su propio supervisor directo.', 400);
        }
        $stmtSup = $pdo->prepare("SELECT id, tipo, CONCAT_WS(' ', nombre, NULLIF(apellido, '')) AS nombre_completo FROM colaboradores WHERE id = ?");
        $stmtSup->execute([$supervisorId]);
        $supRow = $stmtSup->fetch();
        if (!$supRow || $supRow['tipo'] !== 'Persona') {
            json_error('El supervisor directo seleccionado no existe como Persona en la base de datos.', 400);
        }
        $supervisor = trim((string) $supRow['nombre_completo']);
    } elseif ($tipoColab === 'Persona' && ($tipoActa === 'egreso' || $tipoActa === 'cambio')) {
        // En egreso o cambio de colaborador antiguo o legado que aún tenía texto plano
        $supervisor = normalizar_texto_simple((string) ($input['supervisor'] ?? ''));
    }
    $correo = normalizar_correo_opcional($input['correo'] ?? null);
    validar_correo_opcional($correo);
    $correoDb = valor_correo_para_bd($pdo, $correo);

    if ($nombre === '' || mb_strlen($nombre, 'UTF-8') > 120) {
        json_error('El nombre del colaborador o área es obligatorio (máximo 120 caracteres).', 400);
    }
    if ($tipoColab === 'Persona') {
        if ($apellido === '') {
            json_error('El apellido del colaborador es obligatorio.', 400);
        }
        if ($cedula === '' || !preg_match('/^[VE]-\d{6,10}$/', $cedula)) {
            json_error('La cédula es obligatoria con formato V- o E- seguido de 6 a 10 números.', 400);
        }
    }

    // ========================================================================
    // CREACIÓN TRANSACCIONAL DE ACTA DE CAMBIO (DEVOLVER Y/O ENTREGAR EQUIPOS)
    // ========================================================================
    if ($tipoActa === 'cambio') {
        if (!$colaboradorId) {
            json_error('En Acta de Cambio debes seleccionar primero un colaborador activo existente en la base de datos.', 400);
        }

        $motivoCambio = normalizar_texto_simple((string) ($input['motivoCambio'] ?? 'Cambio / Movimiento de activos'));
        $motivoCambioOtro = normalizar_texto_simple((string) ($input['motivoCambioOtro'] ?? ''));
        if ($motivoCambio === 'Otro' && $motivoCambioOtro === '') {
            json_error('Debes especificar el motivo del cambio.', 400);
        }
        $motivoCambioFinal = ($motivoCambio === 'Otro' && $motivoCambioOtro !== '')
            ? $motivoCambioOtro
            : ($motivoCambio !== '' ? $motivoCambio : 'Cambio / Movimiento de activos');
        $observacionesCambio = trim((string) ($input['observaciones'] ?? ''));

        // Aceptar tanto equiposDevolver como equiposCambioDevolver (filtrado por seleccionado)
        $rawDevolver = [];
        if (is_array($input['equiposDevolver'] ?? null)) {
            $rawDevolver = $input['equiposDevolver'];
        } elseif (is_array($input['equiposCambioDevolver'] ?? null)) {
            foreach ($input['equiposCambioDevolver'] as $item) {
                if (is_array($item) && !empty($item['seleccionado'])) {
                    $rawDevolver[] = $item;
                }
            }
        }

        $rawEntregar = [];
        if (is_array($input['equiposEntregar'] ?? null)) {
            $rawEntregar = $input['equiposEntregar'];
        } elseif (is_array($input['equiposCambioEntregar'] ?? null)) {
            $rawEntregar = $input['equiposCambioEntregar'];
        }

        $devolverIn = [];
        $asigIdsVistos = [];
        $hayIncidenciaCambio = false;
        foreach ($rawDevolver as $eq) {
            if (!is_array($eq)) {
                continue;
            }
            $asigId = !empty($eq['asignacionId']) ? (int) $eq['asignacionId'] : 0;
            if ($asigId <= 0 || isset($asigIdsVistos[$asigId])) {
                continue;
            }
            $asigIdsVistos[$asigId] = true;
            $cond = normalizar_texto_simple((string) ($eq['condicion'] ?? 'Buen estado'));
            if ($cond === '') {
                $cond = 'Buen estado';
            }
            if (mb_strtolower($cond, 'UTF-8') !== 'buen estado') {
                $hayIncidenciaCambio = true;
            }
            $devolverIn[] = [
                'asignacionId' => $asigId,
                'equipoDbId' => !empty($eq['equipoDbId']) ? (int) $eq['equipoDbId'] : null,
                'condicion' => $cond,
            ];
        }

        $entregarValidos = [];
        $serialesEntregar = [];
        foreach ($rawEntregar as $idx => $eq) {
            if (!is_array($eq)) {
                continue;
            }
            $tipoEq = normalizar_texto_simple((string) ($eq['tipo'] ?? ''));
            $marca = normalizar_texto_simple((string) ($eq['marca'] ?? ''));
            $modelo = normalizar_texto_simple((string) ($eq['modelo'] ?? ''));
            $serial = normalizar_serial_acta((string) ($eq['serie'] ?? ''));
            $eqDbId = !empty($eq['equipoDbId']) ? (int) $eq['equipoDbId'] : null;

            if (!$eqDbId && $tipoEq === '' && $marca === '' && $modelo === '' && $serial === '') {
                continue;
            }

            if (!$eqDbId) {
                $numFila = $idx + 1;
                $esSerializable = in_array(mb_strtolower($tipoEq, 'UTF-8'), TIPOS_SERIALIZABLES, true);
                if ($esSerializable && ($marca === '' || $modelo === '' || $serial === '')) {
                    json_error("Equipo a entregar #$numFila ($tipoEq): debes completar Marca, Modelo y Serial.", 400);
                }
                if (!$esSerializable && $marca === '' && $modelo === '') {
                    json_error("Equipo a entregar #$numFila ($tipoEq): indica al menos la Marca o el Modelo.", 400);
                }
            }

            if ($serial !== '') {
                if (isset($serialesEntregar[$serial])) {
                    json_error("El serial \"$serial\" está repetido en los equipos a entregar.", 400);
                }
                $serialesEntregar[$serial] = true;
            }

            $entregarValidos[] = [
                'equipoDbId' => $eqDbId,
                'tipo' => $tipoEq,
                'marca' => $marca,
                'modelo' => $modelo,
                'serie' => $serial,
                'condicion' => 'Buen estado',
            ];
        }

        $totalMovimientos = count($devolverIn) + count($entregarValidos);
        if ($totalMovimientos === 0) {
            json_error('En Acta de Cambio debes seleccionar al menos un equipo a devolver o agregar un equipo a entregar.', 400);
        }
        if ($totalMovimientos > MAX_EQUIPOS_POR_ACTA) {
            json_error('No se permiten más de ' . MAX_EQUIPOS_POR_ACTA . ' equipos en total en una misma acta de cambio.', 400);
        }
        if ($hayIncidenciaCambio && mb_strlen($observacionesCambio, 'UTF-8') < 10) {
            json_error('Al devolver un equipo con detalles de uso, dañado o no devuelto, describe la novedad en Observaciones (mínimo 10 caracteres).', 400);
        }

        $pdo->beginTransaction();
        try {
            $stmtCol = $pdo->prepare('SELECT * FROM colaboradores WHERE id = ? FOR UPDATE');
            $stmtCol->execute([$colaboradorId]);
            $colRow = $stmtCol->fetch();
            if (!$colRow) {
                $pdo->rollBack();
                json_error('El colaborador seleccionado no existe en la base de datos.', 404);
            }
            if ($colRow['estado'] !== 'activo') {
                $pdo->rollBack();
                json_error('El colaborador debe estar activo para emitir un Acta de Cambio. Si está regresando a la empresa, utiliza Acta de Ingreso.', 409);
            }
            if ($supervisorId !== null && $supervisorId === $colaboradorId) {
                $pdo->rollBack();
                json_error('Un colaborador no puede ser su propio supervisor directo.', 400);
            }

            $prevColabSnap = [
                'creado_en_acta' => false,
                'estado' => (string) $colRow['estado'],
                'fecha_ingreso' => $colRow['fecha_ingreso'],
                'fecha_egreso' => $colRow['fecha_egreso'],
            ];
            $prevEquiposSnap = [];
            $devolverValidos = [];
            $equipoIdsDevueltos = [];
            $serialesDevueltos = [];

            // 1. Validar y bloquear equipos a devolver
            foreach ($devolverIn as $dev) {
                $stmtAsig = $pdo->prepare(
                    'SELECT a.id, a.equipo_id, a.fecha_asignacion,
                            eq.tipo, eq.marca, eq.modelo, eq.serial, eq.estado AS equipo_estado,
                            eq.condicion_actual, eq.empresa_id AS equipo_empresa_id, eq.sede_id AS equipo_sede_id
                     FROM asignaciones_equipo a
                     INNER JOIN equipos eq ON eq.id = a.equipo_id
                     WHERE a.id = ? AND a.colaborador_id = ? AND a.activa = 1
                     FOR UPDATE'
                );
                $stmtAsig->execute([$dev['asignacionId'], $colaboradorId]);
                $asigRow = $stmtAsig->fetch();
                if (!$asigRow) {
                    $pdo->rollBack();
                    json_error('Uno de los equipos seleccionados para devolución ya no está asignado activamente a este colaborador.', 409);
                }
                if (is_string($asigRow['fecha_asignacion']) && $fecha < $asigRow['fecha_asignacion']) {
                    $pdo->rollBack();
                    json_error(
                        "La fecha del cambio ($fecha) no puede ser anterior a la fecha de entrega del equipo {$asigRow['serial']} ({$asigRow['fecha_asignacion']}).",
                        400
                    );
                }

                $eqId = (int) $asigRow['equipo_id'];
                $equipoIdsDevueltos[$eqId] = true;
                $serDev = normalizar_serial_acta((string) ($asigRow['serial'] ?? ''));
                if ($serDev !== '') {
                    $serialesDevueltos[$serDev] = true;
                }

                $prevEquiposSnap[(string) $eqId] = [
                    'estado' => (string) ($asigRow['equipo_estado'] ?? 'asignado'),
                    'condicion_actual' => (string) (($asigRow['condicion_actual'] ?? '') ?: 'Buen estado'),
                    'empresa_id' => $asigRow['equipo_empresa_id'] !== null ? (int) $asigRow['equipo_empresa_id'] : null,
                    'sede_id' => $asigRow['equipo_sede_id'] !== null ? (int) $asigRow['equipo_sede_id'] : null,
                ];

                $devolverValidos[] = [
                    'equipoDbId' => $eqId,
                    'asignacionId' => (int) $asigRow['id'],
                    'tipo' => $asigRow['tipo'],
                    'marca' => $asigRow['marca'],
                    'modelo' => $asigRow['modelo'],
                    'serie' => $asigRow['serial'],
                    'condicion' => $dev['condicion'],
                ];
            }

            // 2. Validar y bloquear equipos a entregar
            foreach ($entregarValidos as &$ent) {
                $eqDbId = $ent['equipoDbId'];
                $serial = $ent['serie'];

                if ($serial !== '' && isset($serialesDevueltos[$serial])) {
                    $pdo->rollBack();
                    json_error("No puedes devolver y entregar el mismo equipo (serial \"$serial\") dentro de la misma acta de cambio.", 400);
                }

                $rowExist = null;
                if ($eqDbId) {
                    $stmtEx = $pdo->prepare('SELECT * FROM equipos WHERE id = ? FOR UPDATE');
                    $stmtEx->execute([$eqDbId]);
                    $rowExist = $stmtEx->fetch();
                } elseif ($serial !== '') {
                    $stmtEx = $pdo->prepare('SELECT * FROM equipos WHERE serial = ? LIMIT 1 FOR UPDATE');
                    $stmtEx->execute([$serial]);
                    $rowExist = $stmtEx->fetch();
                    if ($rowExist) {
                        $eqDbId = (int) $rowExist['id'];
                        $ent['equipoDbId'] = $eqDbId;
                    }
                }

                if ($rowExist) {
                    $idExist = (int) $rowExist['id'];
                    if (isset($equipoIdsDevueltos[$idExist])) {
                        $pdo->rollBack();
                        json_error("No puedes devolver y entregar el mismo equipo (\"{$rowExist['serial']}\") dentro de la misma acta de cambio.", 400);
                    }
                    if ($rowExist['estado'] === 'asignado') {
                        $stmtCust = $pdo->prepare(
                            "SELECT CONCAT_WS(' ', c.nombre, NULLIF(c.apellido, '')) AS nombre
                             FROM asignaciones_equipo a
                             INNER JOIN colaboradores c ON c.id = a.colaborador_id
                             WHERE a.equipo_id = ? AND a.activa = 1 LIMIT 1"
                        );
                        $stmtCust->execute([$idExist]);
                        $custodio = (string) ($stmtCust->fetchColumn() ?: 'otro colaborador');
                        $pdo->rollBack();
                        json_error(
                            "Bloqueo de inventario: el equipo serial \"{$rowExist['serial']}\" ya está asignado actualmente a $custodio. Registra primero su devolución.",
                            409
                        );
                    }
                    if ($rowExist['estado'] !== 'disponible') {
                        $pdo->rollBack();
                        json_error(
                            "Bloqueo de inventario: el equipo serial \"{$rowExist['serial']}\" figura como \"{$rowExist['estado']}\". Cambia su estado a Disponible en Inventario antes de asignarlo.",
                            409
                        );
                    }

                    $prevEquiposSnap[(string) $idExist] = [
                        'estado' => (string) $rowExist['estado'],
                        'condicion_actual' => (string) (($rowExist['condicion_actual'] ?? '') ?: 'Buen estado'),
                        'empresa_id' => $rowExist['empresa_id'] !== null ? (int) $rowExist['empresa_id'] : null,
                        'sede_id' => $rowExist['sede_id'] !== null ? (int) $rowExist['sede_id'] : null,
                    ];

                    $ent['tipo'] = $rowExist['tipo'];
                    $ent['marca'] = $rowExist['marca'];
                    $ent['modelo'] = $rowExist['modelo'];
                    $ent['serie'] = $rowExist['serial'];
                }
            }
            unset($ent);

            // 3. Actualizar metadatos editables del colaborador sin cambiar su estado 'activo'
            $pdo->prepare(
                "UPDATE colaboradores
                 SET cargo = CASE WHEN ? <> '' THEN ? ELSE cargo END,
                     supervisor_id = COALESCE(?, supervisor_id),
                     supervisor = CASE WHEN ? <> '' THEN ? ELSE supervisor END,
                     correo_corporativo = COALESCE(NULLIF(?, ''), correo_corporativo)
                 WHERE id = ?"
            )->execute([$cargo, $cargo, $supervisorId, $supervisor, $supervisor, $correoDb, $colaboradorId]);

            // 4. Generar código CAM-AAAA-XXXX e insertar acta
            $codigoActa = generar_codigo_acta($pdo, 'cambio', $fecha);

            $snapshot = $input;
            $snapshot['tipoActa'] = 'cambio';
            $snapshot['codigoActa'] = $codigoActa;
            $snapshot['colaboradorId'] = $colaboradorId;
            $snapshot['cedula'] = $cedula !== '' ? $cedula : (string) ($colRow['cedula'] ?? '');
            $snapshot['supervisorId'] = $supervisorId;
            $snapshot['supervisor'] = $supervisor;
            $snapshot['correo'] = $correo ?? (string) ($colRow['correo_corporativo'] ?? '');
            $snapshot['claveTemporal'] = '';
            $snapshot['motivoCambio'] = $motivoCambio;
            $snapshot['motivoCambioOtro'] = $motivoCambioOtro;
            $snapshot['incluirBienvenida'] = false;
            $snapshot['incluirCuenta'] = false;
            $snapshot['accesosRevocados'] = false;
            $snapshot['incluirEquipos'] = true;
            $snapshot['equipos'] = [];
            $snapshot['equiposDevolver'] = $devolverValidos;
            $snapshot['equiposEntregar'] = $entregarValidos;
            unset($snapshot['equiposCambioDevolver'], $snapshot['equiposCambioEntregar']);
            $snapshot['_estado_previo'] = [
                'colaborador' => $prevColabSnap,
                'equipos' => $prevEquiposSnap,
            ];
            $snapshotJson = json_encode($snapshot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

            $insActa = $pdo->prepare(
                "INSERT INTO actas (codigo_acta, tipo_acta, fecha_acta, colaborador_id, empresa_id, sede_id, responsable_ti_id, responsable_ti_nombre, motivo_egreso, incluyo_bienvenida, incluyo_cuenta, incluyo_equipos, accesos_revocados, observaciones, estado, snapshot_json)
                 VALUES (?, 'cambio', ?, ?, ?, ?, ?, ?, ?, 0, 0, 1, 0, ?, 'emitida', ?)"
            );
            $insActa->execute([
                $codigoActa,
                $fecha,
                $colaboradorId,
                $empresaId,
                $sedeId,
                $responsableId,
                $responsableNombre,
                $motivoCambioFinal,
                $observacionesCambio,
                $snapshotJson,
            ]);
            $actaId = (int) $pdo->lastInsertId();

            // 5. Aplicar devoluciones (cerrar asignaciones previas y actualizar estado físico)
            foreach ($devolverValidos as $dev) {
                $nuevoEstadoDev = estado_equipo_por_condicion($dev['condicion']);
                $pdo->prepare(
                    'UPDATE asignaciones_equipo
                     SET activa = 0, acta_egreso_id = ?, fecha_devolucion = ?, condicion_devolucion = ?
                     WHERE id = ?'
                )->execute([$actaId, $fecha, $dev['condicion'], $dev['asignacionId']]);
                $pdo->prepare('UPDATE equipos SET estado = ?, condicion_actual = ? WHERE id = ?')
                    ->execute([$nuevoEstadoDev, $dev['condicion'], $dev['equipoDbId']]);
            }

            // 6. Aplicar entregas (asignar stock o registrar activo nuevo y abrir asignación activa)
            foreach ($entregarValidos as $ent) {
                $eqDbId = !empty($ent['equipoDbId']) ? (int) $ent['equipoDbId'] : null;
                if ($eqDbId) {
                    $pdo->prepare(
                        "UPDATE equipos
                         SET estado = 'asignado', empresa_id = COALESCE(empresa_id, ?), sede_id = COALESCE(?, sede_id)
                         WHERE id = ?"
                    )->execute([$empresaId, $sedeId, $eqDbId]);
                } else {
                    $insEq = $pdo->prepare(
                        "INSERT INTO equipos (tipo, marca, modelo, serial, estado, condicion_actual, empresa_id, sede_id)
                         VALUES (?, ?, ?, ?, 'asignado', 'Buen estado', ?, ?)"
                    );
                    $insEq->execute([$ent['tipo'], $ent['marca'], $ent['modelo'], $ent['serie'], $empresaId, $sedeId]);
                    $eqDbId = (int) $pdo->lastInsertId();
                }

                $pdo->prepare(
                    'INSERT INTO asignaciones_equipo (equipo_id, colaborador_id, acta_ingreso_id, fecha_asignacion, condicion_entrega, activa)
                     VALUES (?, ?, ?, ?, ?, 1)'
                )->execute([$eqDbId, $colaboradorId, $actaId, $fecha, 'Buen estado']);
            }

            $pdo->commit();
            json_ok([
                'id' => $actaId,
                'codigo_acta' => $codigoActa,
                'colaborador_id' => $colaboradorId,
                'tipo_acta' => 'cambio',
                'devueltos' => count($devolverValidos),
                'entregados' => count($entregarValidos),
            ], 201);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            json_error('No se pudo guardar el acta de cambio en la base de datos.', 500, $e->getMessage());
        }
    }

    $motivoFinal = '';
    if ($tipoActa === 'egreso') {
        $motivo = normalizar_texto_simple((string) ($input['motivoEgreso'] ?? ''));
        $motivoOtro = normalizar_texto_simple((string) ($input['motivoEgresoOtro'] ?? ''));
        if ($motivo === 'Otro' && $motivoOtro === '') {
            json_error('Debes especificar el motivo de egreso.', 400);
        }
        $motivoFinal = ($motivo === 'Otro' && $motivoOtro !== '') ? $motivoOtro : $motivo;
    }

    $devolucionParcial = ($tipoActa === 'egreso' && !empty($input['devolucionParcial']));
    $incluirBienvenida = !empty($input['incluirBienvenida']) ? 1 : 0;
    $incluirCuenta = $devolucionParcial ? 0 : (!empty($input['incluirCuenta']) ? 1 : 0);
    $incluirEquipos = !empty($input['incluirEquipos']) ? 1 : 0;
    $accesosRevocados = $devolucionParcial ? 0 : (!empty($input['accesosRevocados']) ? 1 : 0);
    $observaciones = trim((string) ($input['observaciones'] ?? ''));

    if (($tipoActa === 'ingreso' && !$incluirBienvenida && !$incluirEquipos)
        || ($tipoActa === 'egreso' && !$incluirCuenta && !$incluirEquipos)) {
        json_error('Debes activar al menos una sección del acta.', 400);
    }

    $equiposInput = is_array($input['equipos'] ?? null) ? $input['equipos'] : [];
    $equiposValidos = [];
    $serialesEnActa = [];
    $hayIncidenciaEgreso = false;

    if ($incluirEquipos) {
        foreach ($equiposInput as $idx => $eq) {
            if (!is_array($eq)) {
                continue;
            }
            $tipoEq = normalizar_texto_simple((string) ($eq['tipo'] ?? ''));
            $marca = normalizar_texto_simple((string) ($eq['marca'] ?? ''));
            $modelo = normalizar_texto_simple((string) ($eq['modelo'] ?? ''));
            $serial = normalizar_serial_acta((string) ($eq['serie'] ?? ''));
            $condicion = normalizar_texto_simple((string) ($eq['condicion'] ?? 'Buen estado'));

            if ($tipoEq === '' && $marca === '' && $modelo === '' && $serial === '') {
                continue;
            }

            $numFila = $idx + 1;
            $esSerializable = in_array(mb_strtolower($tipoEq, 'UTF-8'), TIPOS_SERIALIZABLES, true);
            if ($esSerializable && ($marca === '' || $modelo === '' || $serial === '')) {
                json_error("Equipo #$numFila ($tipoEq): debes completar Marca, Modelo y Serial.", 400);
            }
            if (!$esSerializable && $marca === '' && $modelo === '') {
                json_error("Equipo #$numFila ($tipoEq): indica al menos la Marca o el Modelo.", 400);
            }

            if ($serial !== '') {
                if (isset($serialesEnActa[$serial])) {
                    json_error("El serial \"$serial\" está repetido dentro de esta misma acta.", 400);
                }
                $serialesEnActa[$serial] = true;
            }

            if ($tipoActa === 'egreso' && mb_strtolower($condicion, 'UTF-8') !== 'buen estado') {
                $hayIncidenciaEgreso = true;
            }

            $eq['tipo'] = $tipoEq;
            $eq['marca'] = $marca;
            $eq['modelo'] = $modelo;
            $eq['serie'] = $serial;
            $eq['condicion'] = $condicion;
            $equiposValidos[] = $eq;
        }

        if (count($equiposValidos) === 0) {
            json_error('Tienes activa la sección de equipos, pero no registraste ningún equipo válido.', 400);
        }
        if (count($equiposValidos) > MAX_EQUIPOS_POR_ACTA) {
            json_error('No se permiten más de ' . MAX_EQUIPOS_POR_ACTA . ' equipos en una misma acta.', 400);
        }
        if ($tipoActa === 'egreso' && $hayIncidenciaEgreso && mb_strlen($observaciones, 'UTF-8') < 10) {
            json_error('Al reportar un equipo con detalles de uso, dañado o no devuelto, debes describir la novedad en Observaciones (mínimo 10 caracteres).', 400);
        }
    }

    $pdo->beginTransaction();
    try {
        // Poka-Yoke Egreso: evitar crear colaboradores fantasma por error de dedito
        if ($tipoActa === 'egreso' && !$colaboradorId && !$egresoManualExcepcional) {
            $activosEnBd = (int) $pdo->query("SELECT COUNT(*) FROM colaboradores WHERE estado = 'activo'")->fetchColumn();
            if ($activosEnBd > 0) {
                $pdo->rollBack();
                json_error('En modo Egreso selecciona primero al colaborador activo desde el buscador (o activa el modo manual excepcional si no existe en BD).', 400);
            }
        }

        // 1. Resolver o crear colaborador
        if (!$colaboradorId) {
            if ($cedula !== '') {
                $stmtFind = $pdo->prepare('SELECT id FROM colaboradores WHERE cedula = ? ORDER BY id DESC LIMIT 1');
                $stmtFind->execute([$cedula]);
                $found = $stmtFind->fetchColumn();
                if ($found) {
                    $colaboradorId = (int) $found;
                }
            }
            if (!$colaboradorId && $correo !== null) {
                $stmtFind = $pdo->prepare('SELECT id FROM colaboradores WHERE correo_corporativo = ? ORDER BY id DESC LIMIT 1');
                $stmtFind->execute([$correo]);
                $found = $stmtFind->fetchColumn();
                if ($found) {
                    $colaboradorId = (int) $found;
                }
            }
        }

        // 2. Pre-validación Poka-Yoke de equipos y captura de estado previo ANTES de mutar
        $prevEquiposSnap = [];
        if ($incluirEquipos && !empty($equiposValidos)) {
            if ($tipoActa === 'ingreso') {
                foreach ($equiposValidos as $idx => &$eq) {
                    $equipoDbId = !empty($eq['equipoDbId']) ? (int) $eq['equipoDbId'] : null;
                    $serial = $eq['serie'];

                    $rowExist = null;
                    if ($equipoDbId) {
                        $stmtEx = $pdo->prepare('SELECT * FROM equipos WHERE id = ? FOR UPDATE');
                        $stmtEx->execute([$equipoDbId]);
                        $rowExist = $stmtEx->fetch();
                    } elseif ($serial !== '') {
                        $stmtEx = $pdo->prepare('SELECT * FROM equipos WHERE serial = ? LIMIT 1 FOR UPDATE');
                        $stmtEx->execute([$serial]);
                        $rowExist = $stmtEx->fetch();
                        if ($rowExist) {
                            $equipoDbId = (int) $rowExist['id'];
                            $eq['equipoDbId'] = $equipoDbId;
                        }
                    }

                    if ($rowExist) {
                        if ($rowExist['estado'] === 'asignado') {
                            $stmtCust = $pdo->prepare(
                                "SELECT CONCAT_WS(' ', c.nombre, NULLIF(c.apellido, '')) AS nombre
                                 FROM asignaciones_equipo a
                                 INNER JOIN colaboradores c ON c.id = a.colaborador_id
                                 WHERE a.equipo_id = ? AND a.activa = 1 LIMIT 1"
                            );
                            $stmtCust->execute([$rowExist['id']]);
                            $custodio = (string) ($stmtCust->fetchColumn() ?: 'otro colaborador');
                            $pdo->rollBack();
                            json_error(
                                "Bloqueo de inventario: el equipo serial \"{$rowExist['serial']}\" ya está asignado actualmente a $custodio. Registra primero su devolución o egreso.",
                                409
                            );
                        }
                        if ($rowExist['estado'] !== 'disponible') {
                            $pdo->rollBack();
                            json_error(
                                "Bloqueo de inventario: el equipo serial \"{$rowExist['serial']}\" figura como \"{$rowExist['estado']}\". Cambia su estado a Disponible en Inventario antes de asignarlo.",
                                409
                            );
                        }
                        // Guardar estado previo del equipo para restauración exacta en caso de anulación
                        $prevEquiposSnap[(string) $rowExist['id']] = [
                            'estado' => (string) $rowExist['estado'],
                            'condicion_actual' => (string) ($rowExist['condicion_actual'] ?: 'Buen estado'),
                            'empresa_id' => $rowExist['empresa_id'] !== null ? (int) $rowExist['empresa_id'] : null,
                            'sede_id' => $rowExist['sede_id'] !== null ? (int) $rowExist['sede_id'] : null,
                        ];
                        // Respetar los atributos maestros del inventario (evita sobrescritura por dedito)
                        $eq['tipo'] = $rowExist['tipo'];
                        $eq['marca'] = $rowExist['marca'];
                        $eq['modelo'] = $rowExist['modelo'];
                        $eq['serie'] = $rowExist['serial'];
                    }
                }
                unset($eq);
            } else {
                // Egreso: validar coherencia de fecha contra fecha_asignacion y capturar estado previo del equipo
                foreach ($equiposValidos as $eq) {
                    $asigId = !empty($eq['asignacionId']) ? (int) $eq['asignacionId'] : null;
                    $eqIdPrev = !empty($eq['equipoDbId']) ? (int) $eq['equipoDbId'] : null;
                    if ($asigId) {
                        $stmtF = $pdo->prepare('SELECT equipo_id, fecha_asignacion FROM asignaciones_equipo WHERE id = ?');
                        $stmtF->execute([$asigId]);
                        $asigRowPrev = $stmtF->fetch();
                        if ($asigRowPrev) {
                            if (!$eqIdPrev) {
                                $eqIdPrev = (int) $asigRowPrev['equipo_id'];
                            }
                            $fAsig = $asigRowPrev['fecha_asignacion'] ?? null;
                            if (is_string($fAsig) && $fecha < $fAsig) {
                                $pdo->rollBack();
                                json_error(
                                    "La fecha del egreso ($fecha) no puede ser anterior a la fecha de entrega del equipo {$eq['serie']} ($fAsig).",
                                    400
                                );
                            }
                        }
                    }
                    if (!$eqIdPrev && !empty($eq['serie'])) {
                        $stmtSerPrev = $pdo->prepare('SELECT id FROM equipos WHERE serial = ? LIMIT 1');
                        $stmtSerPrev->execute([$eq['serie']]);
                        $foundIdPrev = $stmtSerPrev->fetchColumn();
                        if ($foundIdPrev) {
                            $eqIdPrev = (int) $foundIdPrev;
                        }
                    }
                    if ($eqIdPrev) {
                        $stmtEqPrev = $pdo->prepare('SELECT id, estado, condicion_actual, empresa_id, sede_id FROM equipos WHERE id = ? FOR UPDATE');
                        $stmtEqPrev->execute([$eqIdPrev]);
                        $rowEqPrev = $stmtEqPrev->fetch();
                        if ($rowEqPrev) {
                            $prevEquiposSnap[(string) $rowEqPrev['id']] = [
                                'estado' => (string) $rowEqPrev['estado'],
                                'condicion_actual' => (string) ($rowEqPrev['condicion_actual'] ?: 'Buen estado'),
                                'empresa_id' => $rowEqPrev['empresa_id'] !== null ? (int) $rowEqPrev['empresa_id'] : null,
                                'sede_id' => $rowEqPrev['sede_id'] !== null ? (int) $rowEqPrev['sede_id'] : null,
                            ];
                        }
                    }
                }
            }
        }

        // Capturar estado previo del colaborador antes de crearlo/actualizarlo
        $prevColabSnap = [
            'creado_en_acta' => true,
            'estado' => null,
            'fecha_ingreso' => null,
            'fecha_egreso' => null,
        ];
        if ($colaboradorId) {
            $stmtColPrev = $pdo->prepare('SELECT estado, fecha_ingreso, fecha_egreso FROM colaboradores WHERE id = ? FOR UPDATE');
            $stmtColPrev->execute([$colaboradorId]);
            $rowColPrev = $stmtColPrev->fetch();
            if ($rowColPrev) {
                $prevColabSnap = [
                    'creado_en_acta' => false,
                    'estado' => (string) $rowColPrev['estado'],
                    'fecha_ingreso' => $rowColPrev['fecha_ingreso'],
                    'fecha_egreso' => $rowColPrev['fecha_egreso'],
                ];
            }
        }

        // 3. Crear o actualizar colaborador
        if ($colaboradorId) {
            if ($supervisorId !== null && $supervisorId === $colaboradorId) {
                $pdo->rollBack();
                json_error('Un colaborador no puede ser su propio supervisor directo.', 400);
            }
            if ($tipoActa === 'ingreso') {
                $updCol = $pdo->prepare(
                    "UPDATE colaboradores
                     SET tipo = ?, nombre = ?, apellido = ?, cedula = ?, cargo = ?, supervisor_id = ?, supervisor = ?,
                         correo_corporativo = CASE WHEN ? = 1 THEN ? ELSE COALESCE(NULLIF(?, ''), correo_corporativo) END,
                         empresa_id = COALESCE(?, empresa_id), sede_id = COALESCE(?, sede_id),
                         estado = 'activo', fecha_ingreso = COALESCE(fecha_ingreso, ?), fecha_egreso = NULL
                     WHERE id = ?"
                );
                $updCol->execute([$tipoColab, $nombre, $apellido, $cedula, $cargo, $supervisorId, $supervisor, $incluirBienvenida, $correoDb, $correoDb, $empresaId, $sedeId, $fecha, $colaboradorId]);
            } else {
                $updCol = $pdo->prepare(
                    "UPDATE colaboradores
                     SET cargo = CASE WHEN ? <> '' THEN ? ELSE cargo END,
                         supervisor_id = COALESCE(?, supervisor_id),
                         supervisor = CASE WHEN ? <> '' THEN ? ELSE supervisor END,
                         correo_corporativo = COALESCE(NULLIF(?, ''), correo_corporativo)
                     WHERE id = ?"
                );
                $updCol->execute([$cargo, $cargo, $supervisorId, $supervisor, $supervisor, $correoDb, $colaboradorId]);
            }
        } else {
            $estadoInicial = $tipoActa === 'egreso' ? 'egresado' : 'activo';
            $fechaIngreso = $tipoActa === 'ingreso' ? $fecha : null;
            $fechaEgreso = $tipoActa === 'egreso' ? $fecha : null;
            $insCol = $pdo->prepare(
                'INSERT INTO colaboradores (tipo, nombre, apellido, cedula, cargo, supervisor_id, supervisor, correo_corporativo, empresa_id, sede_id, estado, fecha_ingreso, fecha_egreso)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $insCol->execute([$tipoColab, $nombre, $apellido, $cedula, $cargo, $supervisorId, $supervisor, $correoDb, $empresaId, $sedeId, $estadoInicial, $fechaIngreso, $fechaEgreso]);
            $colaboradorId = (int) $pdo->lastInsertId();
        }

        // 4. Generar código único con bloqueo FOR UPDATE y guardar snapshot limpio (SIN claveTemporal)
        $codigoActa = generar_codigo_acta($pdo, $tipoActa, $fecha);

        $snapshot = $input;
        $snapshot['codigoActa'] = $codigoActa;
        $snapshot['colaboradorId'] = $colaboradorId;
        $snapshot['cedula'] = $cedula;
        $snapshot['supervisorId'] = $supervisorId;
        $snapshot['supervisor'] = $supervisor;
        $snapshot['correo'] = $correo ?? '';
        $snapshot['claveTemporal'] = '';
        $snapshot['equipos'] = $equiposValidos;
        $snapshot['_estado_previo'] = [
            'colaborador' => $prevColabSnap,
            'equipos' => $prevEquiposSnap,
        ];
        $snapshotJson = json_encode($snapshot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        $insActa = $pdo->prepare(
            "INSERT INTO actas (codigo_acta, tipo_acta, fecha_acta, colaborador_id, empresa_id, sede_id, responsable_ti_id, responsable_ti_nombre, motivo_egreso, incluyo_bienvenida, incluyo_cuenta, incluyo_equipos, accesos_revocados, observaciones, estado, snapshot_json)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'emitida', ?)"
        );
        $insActa->execute([
            $codigoActa,
            $tipoActa,
            $fecha,
            $colaboradorId,
            $empresaId,
            $sedeId,
            $responsableId,
            $responsableNombre,
            $motivoFinal,
            $tipoActa === 'ingreso' ? $incluirBienvenida : 0,
            $tipoActa === 'egreso' ? $incluirCuenta : 0,
            $incluirEquipos,
            $tipoActa === 'egreso' ? $accesosRevocados : 0,
            $observaciones,
            $snapshotJson,
        ]);
        $actaId = (int) $pdo->lastInsertId();

        // 5. Aplicar asignaciones de inventario
        if ($incluirEquipos && !empty($equiposValidos)) {
            if ($tipoActa === 'ingreso') {
                foreach ($equiposValidos as $eq) {
                    $equipoDbId = !empty($eq['equipoDbId']) ? (int) $eq['equipoDbId'] : null;

                    if ($equipoDbId) {
                        // Respetar la empresa propietaria original del stock (ej. CONSULTORA TMS, C.A.); solo llenar si estaba NULL
                        $pdo->prepare(
                            "UPDATE equipos
                             SET estado = 'asignado', empresa_id = COALESCE(empresa_id, ?), sede_id = COALESCE(?, sede_id)
                             WHERE id = ?"
                        )->execute([$empresaId, $sedeId, $equipoDbId]);
                    } else {
                        $insEq = $pdo->prepare(
                            "INSERT INTO equipos (tipo, marca, modelo, serial, estado, condicion_actual, empresa_id, sede_id)
                             VALUES (?, ?, ?, ?, 'asignado', 'Buen estado', ?, ?)"
                        );
                        $insEq->execute([$eq['tipo'], $eq['marca'], $eq['modelo'], $eq['serie'], $empresaId, $sedeId]);
                        $equipoDbId = (int) $pdo->lastInsertId();
                    }

                    $insAsig = $pdo->prepare(
                        'INSERT INTO asignaciones_equipo (equipo_id, colaborador_id, acta_ingreso_id, fecha_asignacion, condicion_entrega, activa)
                         VALUES (?, ?, ?, ?, ?, 1)'
                    );
                    $insAsig->execute([$equipoDbId, $colaboradorId, $actaId, $fecha, 'Buen estado']);
                }
            } else {
                foreach ($equiposValidos as $eq) {
                    $asignacionId = !empty($eq['asignacionId']) ? (int) $eq['asignacionId'] : null;
                    $equipoDbId = !empty($eq['equipoDbId']) ? (int) $eq['equipoDbId'] : null;
                    $serial = $eq['serie'];
                    $condicion = $eq['condicion'];
                    $nuevoEstado = estado_equipo_por_condicion($condicion);

                    if (!$equipoDbId && $serial !== '') {
                        $stmtSer = $pdo->prepare('SELECT id FROM equipos WHERE serial = ? LIMIT 1');
                        $stmtSer->execute([$serial]);
                        $foundEq = $stmtSer->fetchColumn();
                        if ($foundEq) {
                            $equipoDbId = (int) $foundEq;
                        }
                    }

                    if ($asignacionId) {
                        $pdo->prepare(
                            'UPDATE asignaciones_equipo
                             SET activa = 0, acta_egreso_id = ?, fecha_devolucion = ?, condicion_devolucion = ?
                             WHERE id = ?'
                        )->execute([$actaId, $fecha, $condicion, $asignacionId]);
                    } elseif ($equipoDbId) {
                        $pdo->prepare(
                            'UPDATE asignaciones_equipo
                             SET activa = 0, acta_egreso_id = ?, fecha_devolucion = ?, condicion_devolucion = ?
                             WHERE equipo_id = ? AND colaborador_id = ? AND activa = 1'
                        )->execute([$actaId, $fecha, $condicion, $equipoDbId, $colaboradorId]);
                    }

                    if ($equipoDbId) {
                        $pdo->prepare('UPDATE equipos SET estado = ?, condicion_actual = ? WHERE id = ?')
                            ->execute([$nuevoEstado, $condicion, $equipoDbId]);
                    }
                }
            }
        }

        // 6. En Egreso definitivo (NO en devolución parcial), marcar siempre al colaborador como egresado
        // (aplica tanto si devolvió equipos como si nunca tuvo equipos asignados)
        if ($tipoActa === 'egreso' && !$devolucionParcial) {
            $pdo->prepare("UPDATE colaboradores SET estado = 'egresado', fecha_egreso = ? WHERE id = ?")
                ->execute([$fecha, $colaboradorId]);
        }

        $pdo->commit();

        json_ok([
            'id' => $actaId,
            'codigo_acta' => $codigoActa,
            'colaborador_id' => $colaboradorId,
            'tipo_acta' => $tipoActa,
        ], 201);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        json_error('No se pudo guardar el acta en la base de datos.', 500, $e->getMessage());
    }
}

if ($method === 'DELETE') {
    json_error('Por auditoría e integridad, las actas emitidas no se pueden eliminar. Utiliza la opción "Anular acta" indicando el motivo.', 405);
}

json_error('Método no permitido.', 405);
