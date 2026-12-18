<?php
declare(strict_types=1);

// api/colaboradores.php - Búsqueda, trazabilidad y gestión Poka-Yoke de colaboradores
require_once __DIR__ . '/db.php';

$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];

function validar_fecha_razonable_colab(string $fecha, string $etiqueta = 'fecha'): void
{
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $fecha)) {
        json_error("La $etiqueta no tiene formato válido (AAAA-MM-DD).", 400);
    }
    $dt = DateTimeImmutable::createFromFormat('!Y-m-d', $fecha);
    if (!$dt || $dt->format('Y-m-d') !== $fecha || (int) $dt->format('Y') < 1000) {
        json_error("La $etiqueta no es una fecha calendario válida.", 400);
    }
}

function normalizar_cedula_ve(string $raw): string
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

function cargar_equipos_asignados(PDO $pdo, array $colaboradorIds): array
{
    if (empty($colaboradorIds)) {
        return [];
    }
    $placeholders = implode(',', array_fill(0, count($colaboradorIds), '?'));
    $sql = "SELECT a.id AS asignacion_id, a.colaborador_id, a.equipo_id, a.fecha_asignacion, a.condicion_entrega,
                   eq.tipo, eq.marca, eq.modelo, eq.serial, eq.condicion_actual, eq.estado
            FROM asignaciones_equipo a
            INNER JOIN equipos eq ON eq.id = a.equipo_id
            WHERE a.activa = 1 AND a.colaborador_id IN ($placeholders)
            ORDER BY a.id ASC";
    $stmt = $pdo->prepare($sql);
    $stmt->execute($colaboradorIds);
    $mapa = [];
    foreach ($stmt->fetchAll() as $row) {
        $cid = (int) $row['colaborador_id'];
        $mapa[$cid][] = $row;
    }
    return $mapa;
}

function resolver_supervisor_desde_bd(PDO $pdo, ?int $supervisorId, ?int $propioId = null): array
{
    if ($supervisorId === null || $supervisorId <= 0) {
        return ['id' => null, 'nombre' => ''];
    }
    if ($propioId !== null && $propioId > 0 && $supervisorId === $propioId) {
        json_error('Un colaborador no puede ser su propio supervisor directo.', 400);
    }
    $stmt = $pdo->prepare(
        "SELECT id, tipo, estado, CONCAT_WS(' ', nombre, NULLIF(apellido, '')) AS nombre_completo
         FROM colaboradores
         WHERE id = ?"
    );
    $stmt->execute([$supervisorId]);
    $sup = $stmt->fetch();
    if (!$sup) {
        json_error('El supervisor directo seleccionado no existe en la base de datos de colaboradores.', 400);
    }
    if ($sup['tipo'] !== 'Persona') {
        json_error('El supervisor directo debe ser una Persona (no un Área/Departamento).', 400);
    }
    return [
        'id' => (int) $sup['id'],
        'nombre' => trim((string) $sup['nombre_completo']),
    ];
}

if ($method === 'GET') {
    $id = isset($_GET['id']) ? (int) $_GET['id'] : 0;
    $cedulaExacta = normalizar_cedula_ve((string) ($_GET['cedula'] ?? ''));
    $q = trim((string) ($_GET['q'] ?? ''));
    $estado = trim((string) ($_GET['estado'] ?? 'todos'));
    $soloPersonas = !empty($_GET['solo_personas']);
    $sinEquipos = !empty($_GET['sin_equipos']);
    $excluirId = isset($_GET['excluir_id']) ? (int) $_GET['excluir_id'] : 0;
    $includeEquipos = !isset($_GET['include_equipos']) || $_GET['include_equipos'] !== '0';

    if ($cedulaExacta !== '') {
        $stmtCed = $pdo->prepare(
            "SELECT c.*,
                    COALESCE(NULLIF(CONCAT_WS(' ', sup.nombre, NULLIF(sup.apellido, '')), ''), c.supervisor) AS supervisor,
                    e.nombre AS empresa_nombre, e.codigo AS empresa_codigo, e.dominio_correo AS empresa_dominio,
                    s.nombre AS sede_nombre
             FROM colaboradores c
             LEFT JOIN colaboradores sup ON sup.id = c.supervisor_id
             LEFT JOIN empresas e ON e.id = c.empresa_id
             LEFT JOIN sedes s ON s.id = c.sede_id
             WHERE c.cedula = ?
             ORDER BY c.id DESC LIMIT 1"
        );
        $stmtCed->execute([$cedulaExacta]);
        $found = $stmtCed->fetch();
        if (!$found) {
            json_ok(null);
        }
        $mapaEq = cargar_equipos_asignados($pdo, [(int) $found['id']]);
        $found['equipos_asignados'] = $mapaEq[(int) $found['id']] ?? [];
        json_ok($found);
    }

    if ($id > 0) {
        $stmt = $pdo->prepare(
            "SELECT c.*,
                    COALESCE(NULLIF(CONCAT_WS(' ', sup.nombre, NULLIF(sup.apellido, '')), ''), c.supervisor) AS supervisor,
                    e.nombre AS empresa_nombre, e.codigo AS empresa_codigo, e.dominio_correo AS empresa_dominio,
                    s.nombre AS sede_nombre
             FROM colaboradores c
             LEFT JOIN colaboradores sup ON sup.id = c.supervisor_id
             LEFT JOIN empresas e ON e.id = c.empresa_id
             LEFT JOIN sedes s ON s.id = c.sede_id
             WHERE c.id = ?"
        );
        $stmt->execute([$id]);
        $colab = $stmt->fetch();
        if (!$colab) {
            json_error('Colaborador no encontrado.', 404);
        }
        $mapaEq = cargar_equipos_asignados($pdo, [$id]);
        $colab['equipos_asignados'] = $mapaEq[$id] ?? [];

        if (!empty($_GET['historial'])) {
            $stmtHist = $pdo->prepare(
                "SELECT a.id AS asignacion_id,
                        a.equipo_id,
                        a.fecha_asignacion,
                        a.fecha_devolucion,
                        a.condicion_entrega,
                        a.condicion_devolucion,
                        a.activa,
                        eq.tipo,
                        eq.marca,
                        eq.modelo,
                        eq.serial,
                        eq.estado AS equipo_estado,
                        eq.condicion_actual,
                        ai.codigo_acta AS acta_ingreso_codigo,
                        ai.observaciones AS observaciones_ingreso,
                        ae.codigo_acta AS acta_egreso_codigo,
                        ae.motivo_egreso,
                        ae.observaciones AS observaciones_egreso,
                        (SELECT COUNT(*) FROM asignaciones_equipo ax WHERE ax.equipo_id = a.equipo_id) AS total_manos_equipo
                 FROM asignaciones_equipo a
                 INNER JOIN equipos eq ON eq.id = a.equipo_id
                 LEFT JOIN actas ai ON ai.id = a.acta_ingreso_id
                 LEFT JOIN actas ae ON ae.id = a.acta_egreso_id
                 WHERE a.colaborador_id = ?
                 ORDER BY a.activa DESC, a.fecha_asignacion DESC, a.id DESC"
            );
            $stmtHist->execute([$id]);
            $historial = $stmtHist->fetchAll();

            $incidencias = 0;
            foreach ($historial as $h) {
                $condDev = mb_strtolower(trim((string) ($h['condicion_devolucion'] ?? '')), 'UTF-8');
                if ($condDev !== '' && $condDev !== 'buen estado' && $condDev !== 'anulación de acta' && $condDev !== 'anulacion de acta') {
                    $incidencias++;
                }
            }
            $colab['historial_equipos'] = $historial;
            $colab['total_equipos_historicos'] = count($historial);
            $colab['total_incidencias'] = $incidencias;
        }

        json_ok($colab);
    }

    $where = [];
    $params = [];

    if ($estado === 'activo' || $estado === 'egresado') {
        $where[] = 'c.estado = ?';
        $params[] = $estado;
    }

    if ($soloPersonas) {
        $where[] = "c.tipo = 'Persona'";
    }

    if ($sinEquipos) {
        $where[] = 'NOT EXISTS (SELECT 1 FROM asignaciones_equipo ax WHERE ax.colaborador_id = c.id AND ax.activa = 1)';
    }

    if ($excluirId > 0) {
        $where[] = 'c.id <> ?';
        $params[] = $excluirId;
    }

    if ($q !== '') {
        // Búsqueda multi-palabra independiente del orden (insensible a mayúsculas/acentos con utf8mb4_unicode_ci)
        $tokens = preg_split('/\s+/', $q) ?: [$q];
        $tokens = array_values(array_filter(array_slice($tokens, 0, 8), static fn($t) => $t !== ''));
        foreach ($tokens as $tok) {
            $like = '%' . $tok . '%';
            $where[] = "(CONCAT_WS(' ', c.nombre, c.apellido) LIKE ? OR c.cedula LIKE ? OR c.correo_corporativo LIKE ? OR c.cargo LIKE ? OR e.nombre LIKE ? OR s.nombre LIKE ?)";
            array_push($params, $like, $like, $like, $like, $like, $like);
        }
    }

    $whereSql = $where ? ('WHERE ' . implode(' AND ', $where)) : '';
    $limitSolicitado = isset($_GET['limit']) ? (int) $_GET['limit'] : 0;
    if ($limitSolicitado > 0) {
        $limit = max(10, min(2000, $limitSolicitado));
    } else {
        $limit = $q !== '' ? 250 : 1000;
    }

    $sql = "SELECT c.*,
                   COALESCE(NULLIF(CONCAT_WS(' ', sup.nombre, NULLIF(sup.apellido, '')), ''), c.supervisor) AS supervisor,
                   e.nombre AS empresa_nombre, e.codigo AS empresa_codigo, e.dominio_correo AS empresa_dominio,
                   s.nombre AS sede_nombre,
                   (SELECT COUNT(*) FROM asignaciones_equipo a WHERE a.colaborador_id = c.id AND a.activa = 1) AS total_equipos_asignados,
                   (SELECT COUNT(*) FROM asignaciones_equipo a WHERE a.colaborador_id = c.id) AS total_equipos_historicos,
                   (SELECT COUNT(*) FROM actas ac WHERE ac.colaborador_id = c.id) AS total_actas,
                   (SELECT COUNT(*)
                    FROM asignaciones_equipo a
                    WHERE a.colaborador_id = c.id
                      AND a.condicion_devolucion IS NOT NULL
                      AND a.condicion_devolucion <> ''
                      AND LOWER(a.condicion_devolucion) NOT IN ('buen estado', 'anulación de acta', 'anulacion de acta')) AS total_incidencias
            FROM colaboradores c
            LEFT JOIN colaboradores sup ON sup.id = c.supervisor_id
            LEFT JOIN empresas e ON e.id = c.empresa_id
            LEFT JOIN sedes s ON s.id = c.sede_id
            $whereSql
            ORDER BY c.estado ASC, c.nombre ASC, c.apellido ASC, c.id DESC
            LIMIT $limit";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();

    if ($includeEquipos && !empty($rows)) {
        $ids = array_map(static fn($r) => (int) $r['id'], $rows);
        $mapaEq = cargar_equipos_asignados($pdo, $ids);
        foreach ($rows as &$row) {
            $row['equipos_asignados'] = $mapaEq[(int) $row['id']] ?? [];
        }
        unset($row);
    }

    json_ok($rows);
}

if ($method === 'POST') {
    $input = get_json_body();
    $accion = trim((string) ($input['accion'] ?? ''));

    // ========================================================================
    // ACCIÓN POKA-YOKE: EGRESO RÁPIDO SIN EQUIPOS ACTIVOS EN CUSTODIA
    // Aplica tanto a colaboradores que nunca tuvieron equipo como a los que
    // ya devolvieron todos sus equipos anteriormente.
    // ========================================================================
    if ($accion === 'egresar_sin_equipos') {
        $id = (int) ($input['id'] ?? 0);
        $fechaEgreso = trim((string) ($input['fecha_egreso'] ?? date('Y-m-d')));
        if ($id <= 0) {
            json_error('ID de colaborador inválido.', 400);
        }
        validar_fecha_razonable_colab($fechaEgreso, 'fecha de egreso');

        $pdo->beginTransaction();
        try {
            $stmtCur = $pdo->prepare('SELECT * FROM colaboradores WHERE id = ? FOR UPDATE');
            $stmtCur->execute([$id]);
            $actual = $stmtCur->fetch();
            if (!$actual) {
                $pdo->rollBack();
                json_error('Colaborador no encontrado.', 404);
            }
            if ($actual['estado'] === 'egresado') {
                $pdo->rollBack();
                json_error('Este colaborador ya se encuentra en estado Egresado.', 409);
            }

            $stmtActEq = $pdo->prepare('SELECT COUNT(*) FROM asignaciones_equipo WHERE colaborador_id = ? AND activa = 1');
            $stmtActEq->execute([$id]);
            $equiposActivos = (int) $stmtActEq->fetchColumn();
            if ($equiposActivos > 0) {
                $pdo->rollBack();
                json_error(
                    "Bloqueo Poka-Yoke: este colaborador aún tiene {$equiposActivos} equipo(s) asignado(s). Registra primero la devolución mediante un Acta de Egreso.",
                    409
                );
            }

            $pdo->prepare("UPDATE colaboradores SET estado = 'egresado', fecha_egreso = ? WHERE id = ?")
                ->execute([$fechaEgreso, $id]);

            $stmtOut = $pdo->prepare('SELECT * FROM colaboradores WHERE id = ?');
            $stmtOut->execute([$id]);
            $rowOut = $stmtOut->fetch();
            $pdo->commit();
            json_ok($rowOut, 200);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            json_error('No se pudo registrar el egreso del colaborador.', 500, $e->getMessage());
        }
    }

    $id = isset($input['id']) && $input['id'] !== '' ? (int) $input['id'] : null;
    $tipo = ($input['tipo'] ?? 'Persona') === 'Area' ? 'Area' : 'Persona';
    $nombre = trim(preg_replace('/\s+/', ' ', (string) ($input['nombre'] ?? '')) ?? '');
    $apellido = $tipo === 'Persona' ? trim(preg_replace('/\s+/', ' ', (string) ($input['apellido'] ?? '')) ?? '') : '';
    $cedula = $tipo === 'Persona' ? normalizar_cedula_ve((string) ($input['cedula'] ?? '')) : '';
    $cargo = $tipo === 'Persona' ? trim(preg_replace('/\s+/', ' ', (string) ($input['cargo'] ?? '')) ?? '') : '';
    $supervisorIdRaw = ($tipo === 'Persona' && !empty($input['supervisor_id'])) ? (int) $input['supervisor_id'] : null;
    $supResuelto = resolver_supervisor_desde_bd($pdo, $supervisorIdRaw, $id);
    $supervisorId = $supResuelto['id'];
    $supervisor = $supResuelto['nombre'];
    $correo = normalizar_correo_opcional($input['correo_corporativo'] ?? null);
    validar_correo_opcional($correo);
    $correoDb = valor_correo_para_bd($pdo, $correo);
    $empresaId = !empty($input['empresa_id']) ? (int) $input['empresa_id'] : null;
    $sedeId = !empty($input['sede_id']) ? (int) $input['sede_id'] : null;
    $estado = ($input['estado'] ?? 'activo') === 'egresado' ? 'egresado' : 'activo';
    $fechaIngresoIn = trim((string) ($input['fecha_ingreso'] ?? ''));
    if ($fechaIngresoIn !== '') {
        validar_fecha_razonable_colab($fechaIngresoIn, 'fecha de ingreso');
    }

    if ($nombre === '' || mb_strlen($nombre, 'UTF-8') > 120) {
        json_error('El nombre del colaborador es obligatorio (máximo 120 caracteres).', 400);
    }
    if ($tipo === 'Persona') {
        if ($apellido === '' || mb_strlen($apellido, 'UTF-8') > 120) {
            json_error('El apellido del colaborador es obligatorio (máximo 120 caracteres).', 400);
        }
        if (mb_strlen($cargo, 'UTF-8') > 120) {
            json_error('El cargo del colaborador no puede exceder 120 caracteres.', 400);
        }
    }
    if ($empresaId !== null) {
        $stmtEmp = $pdo->prepare('SELECT id, activa FROM empresas WHERE id = ?');
        $stmtEmp->execute([$empresaId]);
        if (!$stmtEmp->fetch()) {
            json_error('La empresa seleccionada no existe en la base de datos.', 400);
        }
    }
    if ($sedeId !== null) {
        $stmtSed = $pdo->prepare('SELECT id FROM sedes WHERE id = ?');
        $stmtSed->execute([$sedeId]);
        if (!$stmtSed->fetch()) {
            json_error('La sede seleccionada no existe en la base de datos.', 400);
        }
    }
    if ($tipo === 'Persona' && $cedula !== '' && !preg_match('/^[VE]-\d{6,10}$/', $cedula)) {
        json_error('La cédula debe tener formato V-12345678 o E-12345678 (solo números de 6 a 10 dígitos).', 400);
    }
    if ($cedula !== '') {
        $stmtDup = $pdo->prepare('SELECT id FROM colaboradores WHERE cedula = ? AND (? IS NULL OR id <> ?)');
        $stmtDup->execute([$cedula, $id, $id]);
        if ($stmtDup->fetch()) {
            json_error("Ya existe un colaborador registrado con la cédula $cedula.", 409);
        }
    }
    if ($correo !== null) {
        $stmtDupCor = $pdo->prepare('SELECT id FROM colaboradores WHERE LOWER(correo_corporativo) = LOWER(?) AND (? IS NULL OR id <> ?)');
        $stmtDupCor->execute([$correo, $id, $id]);
        if ($stmtDupCor->fetch()) {
            json_error("Ya existe un colaborador registrado con el correo corporativo $correo.", 409);
        }
    }

    if ($id) {
        $stmtCur = $pdo->prepare('SELECT * FROM colaboradores WHERE id = ?');
        $stmtCur->execute([$id]);
        $actual = $stmtCur->fetch();
        if (!$actual) {
            json_error('Colaborador no encontrado.', 404);
        }

        $stmtHist = $pdo->prepare(
            'SELECT ((SELECT COUNT(*) FROM actas WHERE colaborador_id = ?)
                   + (SELECT COUNT(*) FROM asignaciones_equipo WHERE colaborador_id = ?))'
        );
        $stmtHist->execute([$id, $id]);
        $tieneHistorial = ((int) $stmtHist->fetchColumn()) > 0;

        $cedulaPrevia = normalizar_cedula_ve((string) $actual['cedula']);
        if ($tieneHistorial && $cedulaPrevia !== '' && $cedula !== $cedulaPrevia) {
            json_error('No puedes cambiar la cédula de un colaborador que ya tiene historial de actas o equipos.', 409);
        }

        $stmtActEq = $pdo->prepare('SELECT COUNT(*) FROM asignaciones_equipo WHERE colaborador_id = ? AND activa = 1');
        $stmtActEq->execute([$id]);
        $equiposActivos = (int) $stmtActEq->fetchColumn();

        if ($equiposActivos > 0 && $estado === 'egresado' && $actual['estado'] !== 'egresado') {
            json_error(
                "No puedes marcar como egresado a este colaborador porque aún tiene {$equiposActivos} equipo(s) asignado(s). Registra primero la devolución en un Acta de Egreso.",
                409
            );
        }

        // Si no tiene equipos activos en custodia, se permite cambiar entre activo y egresado
        // (incluso si tuvo equipos o actas en el pasado y ya devolvió todo)
        $estadoFinal = $equiposActivos > 0 ? (string) $actual['estado'] : $estado;
        $fechaEgresoIn = trim((string) ($input['fecha_egreso'] ?? ''));
        if ($estadoFinal === 'egresado') {
            if ($fechaEgresoIn !== '') {
                validar_fecha_razonable_colab($fechaEgresoIn, 'fecha de egreso');
                $fechaEgresoFinal = $fechaEgresoIn;
            } elseif (!empty($actual['fecha_egreso'])) {
                $fechaEgresoFinal = (string) $actual['fecha_egreso'];
            } else {
                $fechaEgresoFinal = date('Y-m-d');
            }
        } else {
            $fechaEgresoFinal = null;
        }

        $fechaIngresoFinal = $fechaIngresoIn !== ''
            ? $fechaIngresoIn
            : (!empty($actual['fecha_ingreso']) ? (string) $actual['fecha_ingreso'] : null);

        $upd = $pdo->prepare(
            'UPDATE colaboradores
             SET tipo = ?, nombre = ?, apellido = ?, cedula = ?, cargo = ?, supervisor_id = ?, supervisor = ?, correo_corporativo = ?, empresa_id = ?, sede_id = ?, estado = ?, fecha_ingreso = ?, fecha_egreso = ?
             WHERE id = ?'
        );
        $upd->execute([$tipo, $nombre, $apellido, $cedula, $cargo, $supervisorId, $supervisor, $correoDb, $empresaId, $sedeId, $estadoFinal, $fechaIngresoFinal, $fechaEgresoFinal, $id]);
        $nombreCompletoActualizado = trim($nombre . ($apellido !== '' ? ' ' . $apellido : ''));
        $pdo->prepare('UPDATE colaboradores SET supervisor = ? WHERE supervisor_id = ?')
            ->execute([$nombreCompletoActualizado, $id]);
        $targetId = $id;
    } else {
        $fechaIngresoFinal = $fechaIngresoIn !== '' ? $fechaIngresoIn : date('Y-m-d');
        $fechaEgresoIn = trim((string) ($input['fecha_egreso'] ?? ''));
        $fechaEgresoFinal = null;
        if ($estado === 'egresado') {
            if ($fechaEgresoIn !== '') {
                validar_fecha_razonable_colab($fechaEgresoIn, 'fecha de egreso');
                $fechaEgresoFinal = $fechaEgresoIn;
            } else {
                $fechaEgresoFinal = date('Y-m-d');
            }
        }

        $ins = $pdo->prepare(
            'INSERT INTO colaboradores (tipo, nombre, apellido, cedula, cargo, supervisor_id, supervisor, correo_corporativo, empresa_id, sede_id, estado, fecha_ingreso, fecha_egreso)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $ins->execute([$tipo, $nombre, $apellido, $cedula, $cargo, $supervisorId, $supervisor, $correoDb, $empresaId, $sedeId, $estado, $fechaIngresoFinal, $fechaEgresoFinal]);
        $targetId = (int) $pdo->lastInsertId();
    }

    $stmtOut = $pdo->prepare('SELECT * FROM colaboradores WHERE id = ?');
    $stmtOut->execute([$targetId]);
    json_ok($stmtOut->fetch(), $id ? 200 : 201);
}

if ($method === 'DELETE') {
    $id = (int) ($_GET['id'] ?? 0);
    if ($id <= 0) {
        json_error('ID de colaborador inválido.', 400);
    }

    $stmtEx = $pdo->prepare('SELECT id FROM colaboradores WHERE id = ?');
    $stmtEx->execute([$id]);
    if (!$stmtEx->fetch()) {
        json_error('Colaborador no encontrado.', 404);
    }

    // Poka-Yoke: jamás borrar colaboradores con equipos asignados, historial de equipos o actas emitidas
    $stmtAsig = $pdo->prepare('SELECT COUNT(*) FROM asignaciones_equipo WHERE colaborador_id = ?');
    $stmtAsig->execute([$id]);
    $totalAsig = (int) $stmtAsig->fetchColumn();

    $stmtActas = $pdo->prepare('SELECT COUNT(*) FROM actas WHERE colaborador_id = ?');
    $stmtActas->execute([$id]);
    $totalActas = (int) $stmtActas->fetchColumn();

    if ($totalAsig > 0 || $totalActas > 0) {
        json_error(
            'No puedes eliminar este colaborador porque posee historial de actas o equipos asignados. Para preservar la trazabilidad, gestiona su salida mediante un Acta de Egreso.',
            409
        );
    }

    $pdo->prepare("UPDATE colaboradores SET supervisor = '' WHERE supervisor_id = ?")->execute([$id]);
    $pdo->prepare('DELETE FROM colaboradores WHERE id = ?')->execute([$id]);
    json_ok(['deleted' => $id]);
}

json_error('Método no permitido.', 405);
