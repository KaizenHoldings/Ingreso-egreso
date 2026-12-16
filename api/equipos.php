<?php
declare(strict_types=1);

// api/equipos.php - Inventario maestro de hardware con reglas Poka-Yoke y trazabilidad
require_once __DIR__ . '/db.php';

$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];
$estadosValidos = ['disponible', 'asignado', 'en_reparacion', 'baja'];

function normalizar_serial(string $serial): string
{
    return strtoupper(preg_replace('/\s+/', '', trim($serial)) ?? '');
}

if ($method === 'GET') {
    $id = isset($_GET['id']) ? (int) $_GET['id'] : 0;
    if ($id > 0) {
        $stmtEq = $pdo->prepare(
            "SELECT eq.*,
                    e.nombre AS empresa_nombre,
                    s.nombre AS sede_nombre
             FROM equipos eq
             LEFT JOIN empresas e ON e.id = eq.empresa_id
             LEFT JOIN sedes s ON s.id = eq.sede_id
             WHERE eq.id = ?"
        );
        $stmtEq->execute([$id]);
        $equipo = $stmtEq->fetch();
        if (!$equipo) {
            json_error('Equipo no encontrado.', 404);
        }

        $stmtHist = $pdo->prepare(
            "SELECT a.id AS asignacion_id,
                    a.colaborador_id,
                    a.fecha_asignacion,
                    a.fecha_devolucion,
                    a.condicion_entrega,
                    a.condicion_devolucion,
                    a.activa,
                    CONCAT_WS(' ', c.nombre, NULLIF(c.apellido, '')) AS colaborador_nombre,
                    c.cedula AS colaborador_cedula,
                    c.cargo AS colaborador_cargo,
                    c.estado AS colaborador_estado,
                    ec.nombre AS colaborador_empresa,
                    ai.id AS acta_ingreso_id,
                    ai.codigo_acta AS acta_ingreso_codigo,
                    ai.observaciones AS observaciones_ingreso,
                    ai.responsable_ti_nombre AS responsable_entrega,
                    ae.id AS acta_egreso_id,
                    ae.codigo_acta AS acta_egreso_codigo,
                    ae.motivo_egreso,
                    ae.observaciones AS observaciones_egreso,
                    ae.responsable_ti_nombre AS responsable_recepcion
             FROM asignaciones_equipo a
             INNER JOIN colaboradores c ON c.id = a.colaborador_id
             LEFT JOIN empresas ec ON ec.id = c.empresa_id
             LEFT JOIN actas ai ON ai.id = a.acta_ingreso_id
             LEFT JOIN actas ae ON ae.id = a.acta_egreso_id
             WHERE a.equipo_id = ?
             ORDER BY a.activa DESC, a.fecha_asignacion DESC, a.id DESC"
        );
        $stmtHist->execute([$id]);
        $historial = $stmtHist->fetchAll();

        $custodiosUnicos = [];
        $incidencias = 0;
        foreach ($historial as $h) {
            $custodiosUnicos[(int) $h['colaborador_id']] = true;
            $condDev = mb_strtolower(trim((string) ($h['condicion_devolucion'] ?? '')), 'UTF-8');
            if ($condDev !== '' && $condDev !== 'buen estado') {
                $incidencias++;
            }
        }

        $equipo['historial'] = $historial;
        $equipo['total_manos'] = count($historial);
        $equipo['total_custodios_unicos'] = count($custodiosUnicos);
        $equipo['total_incidencias'] = $incidencias;
        json_ok($equipo);
    }

    $q = trim((string) ($_GET['q'] ?? ''));
    $estado = trim((string) ($_GET['estado'] ?? 'todos'));

    $where = [];
    $params = [];

    if (in_array($estado, $estadosValidos, true)) {
        $where[] = 'eq.estado = ?';
        $params[] = $estado;
    }

    if ($q !== '') {
        // Búsqueda multipalabra: "Lenovo Adenis" o "ThinkPad REVISAR" o "CONSULTORA TMS"
        $tokens = preg_split('/\s+/', $q) ?: [$q];
        $tokens = array_values(array_filter(array_slice($tokens, 0, 5), static fn($t) => $t !== ''));
        foreach ($tokens as $tok) {
            $like = '%' . $tok . '%';
            $where[] = "(eq.tipo LIKE ? OR eq.marca LIKE ? OR eq.modelo LIKE ? OR eq.serial LIKE ? OR eq.notas LIKE ? OR e.nombre LIKE ? OR CONCAT_WS(' ', c.nombre, c.apellido) LIKE ?)";
            array_push($params, $like, $like, $like, $like, $like, $like, $like);
        }
    }

    $whereSql = $where ? ('WHERE ' . implode(' AND ', $where)) : '';

    $sql = "SELECT eq.*,
                   e.nombre AS empresa_nombre,
                   s.nombre AS sede_nombre,
                   a.colaborador_id AS asignado_a_id,
                   CONCAT_WS(' ', c.nombre, NULLIF(c.apellido, '')) AS asignado_a_nombre,
                   c.cedula AS asignado_a_cedula,
                   a.fecha_asignacion,
                   (SELECT COUNT(*) FROM asignaciones_equipo ax WHERE ax.equipo_id = eq.id) AS total_manos,
                   (SELECT COUNT(*)
                    FROM asignaciones_equipo ax
                    WHERE ax.equipo_id = eq.id
                      AND ax.condicion_devolucion IS NOT NULL
                      AND ax.condicion_devolucion <> ''
                      AND LOWER(ax.condicion_devolucion) <> 'buen estado') AS total_incidencias,
                   (SELECT ax.condicion_devolucion
                    FROM asignaciones_equipo ax
                    WHERE ax.equipo_id = eq.id
                      AND ax.condicion_devolucion IS NOT NULL
                      AND ax.condicion_devolucion <> ''
                    ORDER BY ax.id DESC
                    LIMIT 1) AS ultima_condicion_devolucion
            FROM equipos eq
            LEFT JOIN empresas e ON e.id = eq.empresa_id
            LEFT JOIN sedes s ON s.id = eq.sede_id
            LEFT JOIN asignaciones_equipo a ON a.equipo_id = eq.id AND a.activa = 1
            LEFT JOIN colaboradores c ON c.id = a.colaborador_id
            $whereSql
            ORDER BY FIELD(eq.estado, 'disponible', 'asignado', 'en_reparacion', 'baja'), eq.actualizado_en DESC, eq.id DESC
            LIMIT 1000";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    json_ok($stmt->fetchAll());
}

if ($method === 'POST') {
    $input = get_json_body();
    $id = isset($input['id']) && $input['id'] !== '' ? (int) $input['id'] : null;
    $tipo = trim(preg_replace('/\s+/', ' ', (string) ($input['tipo'] ?? 'Laptop')) ?? '');
    $marca = trim(preg_replace('/\s+/', ' ', (string) ($input['marca'] ?? '')) ?? '');
    $modelo = trim(preg_replace('/\s+/', ' ', (string) ($input['modelo'] ?? '')) ?? '');
    $serial = normalizar_serial((string) ($input['serial'] ?? ''));
    $estado = in_array((string) ($input['estado'] ?? 'disponible'), $estadosValidos, true)
        ? (string) $input['estado']
        : 'disponible';
    $tieneCondicionInput = array_key_exists('condicion_actual', $input) && trim((string) $input['condicion_actual']) !== '';
    $condicion = $tieneCondicionInput ? trim((string) $input['condicion_actual']) : 'Buen estado';
    $empresaId = !empty($input['empresa_id']) ? (int) $input['empresa_id'] : null;
    $sedeId = !empty($input['sede_id']) ? (int) $input['sede_id'] : null;
    $notas = trim((string) ($input['notas'] ?? ''));

    if ($tipo === '' || mb_strlen($tipo, 'UTF-8') > 80) {
        json_error('El tipo de equipo es obligatorio (máximo 80 caracteres).', 400);
    }
    if (mb_strlen($marca, 'UTF-8') > 100 || mb_strlen($modelo, 'UTF-8') > 120 || mb_strlen($serial, 'UTF-8') > 120) {
        json_error('Marca, modelo o serial exceden la longitud máxima permitida.', 400);
    }

    // Poka-Yoke: equipos serializables requieren marca, modelo y serial al registrar en stock
    // (Al editar un equipo legado sin serial previo, se permite corregir notas/empresa o completar el serial)
    $tiposSerializables = [
        'laptop',
        'desktop',
        'mini pc / nuc',
        'all in one',
        'monitor',
        'ipad / tablet',
        'teléfono corporativo',
        'telefono corporativo',
    ];
    $actualEdit = null;
    if ($id) {
        $stmtCurPre = $pdo->prepare('SELECT * FROM equipos WHERE id = ?');
        $stmtCurPre->execute([$id]);
        $actualEdit = $stmtCurPre->fetch();
        if (!$actualEdit) {
            json_error('Equipo no encontrado.', 404);
        }
    }
    $esLegadoSinSerial = $actualEdit && normalizar_serial((string) $actualEdit['serial']) === '';

    if (in_array(mb_strtolower($tipo, 'UTF-8'), $tiposSerializables, true)) {
        if ($marca === '' || $modelo === '' || ($serial === '' && !$esLegadoSinSerial)) {
            json_error("Para un equipo tipo \"$tipo\" debes indicar Marca, Modelo y Serial.", 400);
        }
    } elseif ($marca === '' && $modelo === '') {
        json_error('Indica al menos la marca o el modelo del equipo.', 400);
    }

    // Evitar serial duplicado
    if ($serial !== '') {
        $stmtDup = $pdo->prepare('SELECT id FROM equipos WHERE serial = ? AND (? IS NULL OR id <> ?)');
        $stmtDup->execute([$serial, $id, $id]);
        if ($stmtDup->fetch()) {
            json_error("Ya existe un equipo registrado con el serial \"$serial\".", 409);
        }
    }

    if ($id) {
        $actual = $actualEdit;
        // Preservar condición física previa si el modal no envió condicion_actual explícitamente
        $condicionFinal = $tieneCondicionInput ? $condicion : (string) ($actual['condicion_actual'] ?: 'Buen estado');

        $stmtAsigAct = $pdo->prepare(
            "SELECT CONCAT_WS(' ', c.nombre, NULLIF(c.apellido, '')) AS custodio
             FROM asignaciones_equipo a
             INNER JOIN colaboradores c ON c.id = a.colaborador_id
             WHERE a.equipo_id = ? AND a.activa = 1
             LIMIT 1"
        );
        $stmtAsigAct->execute([$id]);
        $custodioActivo = $stmtAsigAct->fetchColumn();

        $stmtManos = $pdo->prepare('SELECT COUNT(*) FROM asignaciones_equipo WHERE equipo_id = ?');
        $stmtManos->execute([$id]);
        $totalManos = (int) $stmtManos->fetchColumn();

        // Poka-Yoke: no permitir cambiar estado manualmente si está asignado
        if ($custodioActivo !== false) {
            if ($estado !== 'asignado') {
                json_error("Este equipo está asignado a $custodioActivo. Para liberarlo debes emitir un Acta de Egreso.", 409);
            }
            $estado = 'asignado';
        } else {
            // Poka-Yoke: no permitir poner estado 'asignado' manualmente sin acta
            if ($estado === 'asignado') {
                json_error('El estado "Asignado" solo puede establecerse mediante un Acta de Ingreso.', 400);
            }
        }

        // Poka-Yoke: si el equipo ya tiene historial y YA poseía serial, no permitir alterarlo
        // (si nació sin serial [REVISAR], se permite completarlo por primera vez)
        $serialPrevio = normalizar_serial((string) $actual['serial']);
        if ($totalManos > 0 && $serialPrevio !== '' && $serial !== $serialPrevio) {
            json_error('No puedes cambiar el serial de un equipo que ya tiene historial de custodia en actas.', 409);
        }

        // Poka-Yoke: exigir nota técnica al pasar a reparación o baja
        if (($estado === 'en_reparacion' || $estado === 'baja') && mb_strlen($notas, 'UTF-8') < 8) {
            json_error('Para marcar un equipo en reparación o baja, describe el motivo o falla en Notas (mínimo 8 caracteres).', 400);
        }

        $upd = $pdo->prepare(
            'UPDATE equipos
             SET tipo = ?, marca = ?, modelo = ?, serial = ?, estado = ?, condicion_actual = ?, empresa_id = ?, sede_id = ?, notas = ?
             WHERE id = ?'
        );
        $upd->execute([$tipo, $marca, $modelo, $serial, $estado, $condicionFinal, $empresaId, $sedeId, $notas, $id]);
        $targetId = $id;
    } else {
        // Al crear manualmente en inventario, nunca nace asignado
        if ($estado === 'asignado') {
            json_error('Un equipo nuevo en inventario no puede crearse como "Asignado". Créalo como Disponible y asígnalo desde un Acta de Ingreso.', 400);
        }
        if (($estado === 'en_reparacion' || $estado === 'baja') && mb_strlen($notas, 'UTF-8') < 8) {
            json_error('Para registrar un equipo en reparación o baja, describe el motivo en Notas (mínimo 8 caracteres).', 400);
        }

        $ins = $pdo->prepare(
            'INSERT INTO equipos (tipo, marca, modelo, serial, estado, condicion_actual, empresa_id, sede_id, notas)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $ins->execute([$tipo, $marca, $modelo, $serial, $estado, $condicion, $empresaId, $sedeId, $notas]);
        $targetId = (int) $pdo->lastInsertId();
    }

    $stmtOut = $pdo->prepare('SELECT * FROM equipos WHERE id = ?');
    $stmtOut->execute([$targetId]);
    json_ok($stmtOut->fetch(), $id ? 200 : 201);
}

if ($method === 'DELETE') {
    $id = (int) ($_GET['id'] ?? 0);
    if ($id <= 0) {
        json_error('ID de equipo inválido.', 400);
    }

    $stmtAct = $pdo->prepare('SELECT COUNT(*) FROM asignaciones_equipo WHERE equipo_id = ? AND activa = 1');
    $stmtAct->execute([$id]);
    if ((int) $stmtAct->fetchColumn() > 0) {
        json_error('No puedes eliminar un equipo que está actualmente asignado a un colaborador. Emite primero su Acta de Egreso.', 409);
    }

    $stmtHist = $pdo->prepare('SELECT COUNT(*) FROM asignaciones_equipo WHERE equipo_id = ?');
    $stmtHist->execute([$id]);
    $manos = (int) $stmtHist->fetchColumn();
    if ($manos > 0) {
        json_error("Este equipo ya cuenta con historial de custodia ($manos mano/s). Para preservar la trazabilidad, cámbialo a estado \"Baja\" en lugar de eliminarlo.", 409);
    }

    $pdo->prepare('DELETE FROM equipos WHERE id = ?')->execute([$id]);
    json_ok(['deleted' => $id]);
}

json_error('Método no permitido.', 405);
