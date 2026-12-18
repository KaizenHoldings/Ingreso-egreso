<?php
declare(strict_types=1);

// api/sedes.php - CRUD Poka-Yoke de Sedes / Ubicaciones
require_once __DIR__ . '/db.php';

$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];

function contar_usos_sede(PDO $pdo, int $id): int
{
    $stmt = $pdo->prepare(
        'SELECT ((SELECT COUNT(*) FROM actas WHERE sede_id = ?)
               + (SELECT COUNT(*) FROM colaboradores WHERE sede_id = ?)
               + (SELECT COUNT(*) FROM equipos WHERE sede_id = ?))'
    );
    $stmt->execute([$id, $id, $id]);
    return (int) $stmt->fetchColumn();
}

if ($method === 'GET') {
    $rows = $pdo->query(
        'SELECT s.id, s.nombre, s.direccion, s.empresa_id, e.nombre AS empresa_nombre, s.es_default, s.activa,
                ((SELECT COUNT(*) FROM actas a WHERE a.sede_id = s.id)
                 + (SELECT COUNT(*) FROM colaboradores c WHERE c.sede_id = s.id)
                 + (SELECT COUNT(*) FROM equipos eq WHERE eq.sede_id = s.id)) AS total_usos
         FROM sedes s
         LEFT JOIN empresas e ON e.id = s.empresa_id
         ORDER BY s.activa DESC, s.es_default DESC, s.nombre ASC'
    )->fetchAll();
    json_ok($rows);
}

if ($method === 'POST') {
    $input = get_json_body();
    $id = isset($input['id']) && $input['id'] !== '' ? (int) $input['id'] : null;
    $accion = trim((string) ($input['accion'] ?? ''));

    if ($accion === 'toggle_activa' && $id) {
        $nuevoEstado = !empty($input['activa']) ? 1 : 0;
        $stmtCur = $pdo->prepare('SELECT es_default, activa FROM sedes WHERE id = ?');
        $stmtCur->execute([$id]);
        $cur = $stmtCur->fetch();
        if (!$cur) {
            json_error('Sede no encontrada.', 404);
        }
        if ($nuevoEstado === 0) {
            if ((int) $cur['es_default'] === 1) {
                json_error('No puedes desactivar la sede predeterminada. Marca otra sede como predeterminada primero.', 409);
            }
            $otras = $pdo->prepare('SELECT COUNT(*) FROM sedes WHERE activa = 1 AND id <> ?');
            $otras->execute([$id]);
            if ((int) $otras->fetchColumn() === 0) {
                json_error('Debe permanecer al menos una sede activa en el sistema.', 409);
            }
        }
        $pdo->prepare('UPDATE sedes SET activa = ? WHERE id = ?')->execute([$nuevoEstado, $id]);
        json_ok(['id' => $id, 'activa' => $nuevoEstado]);
    }

    $nombre = trim(preg_replace('/\s+/', ' ', (string) ($input['nombre'] ?? '')) ?? '');
    $direccion = trim(preg_replace('/\s+/', ' ', (string) ($input['direccion'] ?? '')) ?? '');
    $empresaId = isset($input['empresa_id']) && $input['empresa_id'] !== '' && $input['empresa_id'] !== null
        ? (int) $input['empresa_id']
        : null;
    $esDefault = !empty($input['es_default']) ? 1 : 0;
    $tieneActivaEnInput = array_key_exists('activa', $input) && $input['activa'] !== '';
    $activa = $tieneActivaEnInput ? ((int) $input['activa'] ? 1 : 0) : 1;

    if ($nombre === '' || mb_strlen($nombre, 'UTF-8') > 150) {
        json_error('El nombre de la sede es obligatorio (máximo 150 caracteres).', 400);
    }
    if (mb_strlen($direccion, 'UTF-8') > 255) {
        json_error('La dirección o referencia no puede exceder 255 caracteres.', 400);
    }
    if ($empresaId !== null) {
        $stmtEmp = $pdo->prepare('SELECT id FROM empresas WHERE id = ?');
        $stmtEmp->execute([$empresaId]);
        if (!$stmtEmp->fetch()) {
            json_error('La empresa asociada seleccionada no existe.', 400);
        }
    }

    $actual = null;
    if ($id) {
        $stmtCur = $pdo->prepare('SELECT * FROM sedes WHERE id = ?');
        $stmtCur->execute([$id]);
        $actual = $stmtCur->fetch();
        if (!$actual) {
            json_error('Sede no encontrada.', 404);
        }
        $activa = $tieneActivaEnInput ? $activa : (int) $actual['activa'];
        if ($activa === 0) {
            if ((int) $actual['es_default'] === 1 || $esDefault === 1) {
                json_error('No puedes desactivar la sede predeterminada. Marca otra sede como predeterminada primero.', 409);
            }
            $otras = $pdo->prepare('SELECT COUNT(*) FROM sedes WHERE activa = 1 AND id <> ?');
            $otras->execute([$id]);
            if ((int) $otras->fetchColumn() === 0) {
                json_error('Debe permanecer al menos una sede activa en el sistema.', 409);
            }
        }
    }

    // Evitar sede duplicada con mismo nombre y alcance
    $stmtDup = $pdo->prepare(
        'SELECT id FROM sedes WHERE LOWER(nombre) = LOWER(?) AND ((empresa_id IS NULL AND ? IS NULL) OR empresa_id = ?) AND (? IS NULL OR id <> ?)'
    );
    $stmtDup->execute([$nombre, $empresaId, $empresaId, $id, $id]);
    if ($stmtDup->fetch()) {
        json_error("Ya existe una sede llamada \"$nombre\" para ese alcance.", 409);
    }

    $pdo->beginTransaction();
    try {
        if ($esDefault) {
            $activa = 1; // Una sede predeterminada siempre debe estar activa
            if ($empresaId !== null) {
                $stmtReset = $pdo->prepare('UPDATE sedes SET es_default = 0 WHERE empresa_id = ?');
                $stmtReset->execute([$empresaId]);
            } else {
                $pdo->exec('UPDATE sedes SET es_default = 0 WHERE empresa_id IS NULL');
            }
        }

        if ($id) {
            $upd = $pdo->prepare(
                'UPDATE sedes SET nombre = ?, direccion = ?, empresa_id = ?, es_default = ?, activa = ? WHERE id = ?'
            );
            $upd->execute([$nombre, $direccion, $empresaId, $esDefault, $activa, $id]);
            $targetId = $id;
        } else {
            $ins = $pdo->prepare(
                'INSERT INTO sedes (nombre, direccion, empresa_id, es_default, activa) VALUES (?, ?, ?, ?, ?)'
            );
            $ins->execute([$nombre, $direccion, $empresaId, $esDefault, $activa]);
            $targetId = (int) $pdo->lastInsertId();
        }

        $pdo->commit();
        $stmtOut = $pdo->prepare(
            'SELECT s.id, s.nombre, s.direccion, s.empresa_id, e.nombre AS empresa_nombre, s.es_default, s.activa
             FROM sedes s LEFT JOIN empresas e ON e.id = s.empresa_id WHERE s.id = ?'
        );
        $stmtOut->execute([$targetId]);
        json_ok($stmtOut->fetch(), $id ? 200 : 201);
    } catch (Throwable $e) {
        $pdo->rollBack();
        json_error('No se pudo guardar la sede.', 500, $e->getMessage());
    }
}

if ($method === 'DELETE') {
    $id = (int) ($_GET['id'] ?? 0);
    if ($id <= 0) {
        json_error('ID de sede inválido.', 400);
    }
    $stmtCur = $pdo->prepare('SELECT es_default, activa FROM sedes WHERE id = ?');
    $stmtCur->execute([$id]);
    $cur = $stmtCur->fetch();
    if (!$cur) {
        json_error('Sede no encontrada.', 404);
    }
    if ((int) $cur['es_default'] === 1) {
        json_error('No puedes eliminar la sede predeterminada. Marca otra sede como predeterminada primero.', 409);
    }
    if ((int) $cur['activa'] === 1) {
        $otras = $pdo->prepare('SELECT COUNT(*) FROM sedes WHERE activa = 1 AND id <> ?');
        $otras->execute([$id]);
        if ((int) $otras->fetchColumn() === 0) {
            json_error('No puedes eliminar la única sede activa del sistema.', 409);
        }
    }
    if (contar_usos_sede($pdo, $id) > 0) {
        json_error('Esta sede ya ha sido usada en actas, colaboradores o equipos. Desactívala en lugar de eliminarla.', 409);
    }

    $pdo->prepare('DELETE FROM sedes WHERE id = ?')->execute([$id]);
    json_ok(['deleted' => $id]);
}

json_error('Método no permitido.', 405);
