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

function registrar_auditoria_eliminacion_equipo(PDO $pdo, array $registro): void
{
    $clave = 'auditoria_equipos_eliminados';
    $stmt = $pdo->prepare('SELECT valor FROM configuracion_global WHERE clave = ? FOR UPDATE');
    $stmt->execute([$clave]);
    $raw = $stmt->fetchColumn();
    $lista = is_string($raw) && $raw !== '' ? json_decode($raw, true) : [];
    if (!is_array($lista)) {
        $lista = [];
    }
    array_unshift($lista, $registro);
    // Conservar los últimos 80 registros para mantenerse siempre holgado dentro de TEXT (64 KB)
    $lista = array_slice($lista, 0, 80);
    $json = json_encode($lista, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

    $pdo->prepare(
        'INSERT INTO configuracion_global (clave, valor)
         VALUES (?, ?)
         ON DUPLICATE KEY UPDATE valor = VALUES(valor)'
    )->execute([$clave, $json]);
}

function ejecutar_eliminacion_equipo(PDO $pdo, int $id, string $motivoRaw): never
{
    if ($id <= 0) {
        json_error('ID de equipo inválido.', 400);
    }

    $motivo = trim(preg_replace('/\s+/', ' ', $motivoRaw) ?? '');

    $pdo->beginTransaction();
    try {
        $stmtEq = $pdo->prepare('SELECT * FROM equipos WHERE id = ? FOR UPDATE');
        $stmtEq->execute([$id]);
        $equipo = $stmtEq->fetch();
        if (!$equipo) {
            $pdo->rollBack();
            json_error('Equipo no encontrado.', 404);
        }

        $stmtAsigAct = $pdo->prepare(
            "SELECT a.id, a.colaborador_id,
                    CONCAT_WS(' ', c.nombre, NULLIF(c.apellido, '')) AS custodio_nombre,
                    c.cedula AS custodio_cedula
             FROM asignaciones_equipo a
             INNER JOIN colaboradores c ON c.id = a.colaborador_id
             WHERE a.equipo_id = ? AND a.activa = 1
             LIMIT 1 FOR UPDATE"
        );
        $stmtAsigAct->execute([$id]);
        $asigActiva = $stmtAsigAct->fetch();

        $stmtHist = $pdo->prepare('SELECT COUNT(*) FROM asignaciones_equipo WHERE equipo_id = ?');
        $stmtHist->execute([$id]);
        $manos = (int) $stmtHist->fetchColumn();

        $requiereMotivo = ($asigActiva !== false) || $manos > 0 || ($equipo['estado'] === 'asignado');
        if ($requiereMotivo && mb_strlen($motivo, 'UTF-8') < 10) {
            $pdo->rollBack();
            json_error(
                'Para eliminar un equipo asignado o con historial debes indicar un motivo claro (mínimo 10 caracteres).',
                400
            );
        }

        if ($motivo !== '' || $requiereMotivo) {
            registrar_auditoria_eliminacion_equipo($pdo, [
                'eliminado_en' => date('Y-m-d H:i:s'),
                'equipo_id' => $id,
                'tipo' => (string) $equipo['tipo'],
                'marca' => (string) $equipo['marca'],
                'modelo' => (string) $equipo['modelo'],
                'serial' => (string) $equipo['serial'],
                'estado_previo' => (string) $equipo['estado'],
                'custodio_previo' => $asigActiva ? (string) $asigActiva['custodio_nombre'] : null,
                'custodio_cedula' => $asigActiva ? (string) ($asigActiva['custodio_cedula'] ?? '') : null,
                'manos' => $manos,
                'motivo' => mb_substr($motivo, 0, 255, 'UTF-8'),
            ]);
        }

        // ON DELETE CASCADE en asignaciones_equipo retira también las asignaciones ligadas a este activo
        $pdo->prepare('DELETE FROM equipos WHERE id = ?')->execute([$id]);
        $pdo->commit();

        json_ok([
            'deleted' => $id,
            'estaba_asignado' => $asigActiva !== false,
            'custodio_previo' => $asigActiva ? (string) $asigActiva['custodio_nombre'] : null,
            'motivo' => $motivo,
        ]);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        json_error('No se pudo eliminar el equipo del inventario.', 500, $e->getMessage());
    }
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
            if ($condDev !== '' && $condDev !== 'buen estado' && $condDev !== 'anulación de acta' && $condDev !== 'anulacion de acta') {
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
                      AND LOWER(ax.condicion_devolucion) NOT IN ('buen estado', 'anulación de acta', 'anulacion de acta')) AS total_incidencias,
                   (SELECT ax.condicion_devolucion
                    FROM asignaciones_equipo ax
                    WHERE ax.equipo_id = eq.id
                      AND ax.condicion_devolucion IS NOT NULL
                      AND ax.condicion_devolucion <> ''
                      AND LOWER(ax.condicion_devolucion) NOT IN ('anulación de acta', 'anulacion de acta')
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
    $accion = trim((string) ($input['accion'] ?? ''));
    if ($accion === 'eliminar') {
        $idDel = (int) ($input['id'] ?? 0);
        $motivoDel = (string) ($input['motivo'] ?? '');
        ejecutar_eliminacion_equipo($pdo, $idDel, $motivoDel);
    }

    $id = isset($input['id']) && $input['id'] !== '' ? (int) $input['id'] : null;
    $tipo = trim(preg_replace('/\s+/', ' ', (string) ($input['tipo'] ?? 'Laptop')) ?? '');
    $marca = trim(preg_replace('/\s+/', ' ', (string) ($input['marca'] ?? '')) ?? '');
    $modelo = trim(preg_replace('/\s+/', ' ', (string) ($input['modelo'] ?? '')) ?? '');
    $serial = normalizar_serial((string) ($input['serial'] ?? ''));
    $estadoRaw = (string) ($input['estado'] ?? 'disponible');
    $estado = in_array($estadoRaw, $estadosValidos, true) ? $estadoRaw : 'disponible';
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
    if ($empresaId !== null) {
        $stmtEmpVal = $pdo->prepare('SELECT id FROM empresas WHERE id = ?');
        $stmtEmpVal->execute([$empresaId]);
        if (!$stmtEmpVal->fetch()) {
            json_error('La empresa propietaria seleccionada no existe.', 400);
        }
    }
    if ($sedeId !== null) {
        $stmtSedVal = $pdo->prepare('SELECT id FROM sedes WHERE id = ?');
        $stmtSedVal->execute([$sedeId]);
        if (!$stmtSedVal->fetch()) {
            json_error('La sede seleccionada no existe.', 400);
        }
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

        // Poka-Yoke: no permitir cambiar estado manualmente si está asignado
        if ($custodioActivo !== false) {
            if ($estado !== 'asignado') {
                json_error("Este equipo está asignado a $custodioActivo. Para liberarlo debes emitir un Acta de Egreso o Cambio.", 409);
            }
            $estado = 'asignado';
        } else {
            // Poka-Yoke: no permitir poner estado 'asignado' manualmente sin acta
            if ($estado === 'asignado') {
                json_error('El estado "Asignado" solo puede establecerse mediante un Acta de Ingreso o Cambio.', 400);
            }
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
    $bodyDel = get_json_body();
    $motivo = (string) ($bodyDel['motivo'] ?? $_GET['motivo'] ?? '');
    ejecutar_eliminacion_equipo($pdo, $id, $motivo);
}

json_error('Método no permitido.', 405);
