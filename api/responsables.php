<?php
declare(strict_types=1);

// api/responsables.php - CRUD Poka-Yoke de Responsables TI (Firmantes)
require_once __DIR__ . '/db.php';

$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];

function contar_usos_responsable(PDO $pdo, int $id): int
{
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM actas WHERE responsable_ti_id = ?');
    $stmt->execute([$id]);
    return (int) $stmt->fetchColumn();
}

if ($method === 'GET') {
    $rows = $pdo->query(
        'SELECT r.id, r.nombre, r.cargo, r.es_default, r.activo,
                (SELECT COUNT(*) FROM actas a WHERE a.responsable_ti_id = r.id) AS total_usos
         FROM responsables_ti r
         ORDER BY r.activo DESC, r.es_default DESC, r.nombre ASC'
    )->fetchAll();
    json_ok($rows);
}

if ($method === 'POST') {
    $input = get_json_body();
    $id = isset($input['id']) && $input['id'] !== '' ? (int) $input['id'] : null;
    $accion = trim((string) ($input['accion'] ?? ''));

    if ($accion === 'toggle_activo' && $id) {
        $nuevoEstado = !empty($input['activo']) ? 1 : 0;
        $stmtCur = $pdo->prepare('SELECT es_default, activo FROM responsables_ti WHERE id = ?');
        $stmtCur->execute([$id]);
        $cur = $stmtCur->fetch();
        if (!$cur) {
            json_error('Responsable TI no encontrado.', 404);
        }
        if ($nuevoEstado === 0) {
            if ((int) $cur['es_default'] === 1) {
                json_error('No puedes desactivar al firmante predeterminado. Marca otro como predeterminado primero.', 409);
            }
            $otros = $pdo->prepare('SELECT COUNT(*) FROM responsables_ti WHERE activo = 1 AND id <> ?');
            $otros->execute([$id]);
            if ((int) $otros->fetchColumn() === 0) {
                json_error('Debe permanecer al menos un responsable TI activo.', 409);
            }
        }
        $pdo->prepare('UPDATE responsables_ti SET activo = ? WHERE id = ?')->execute([$nuevoEstado, $id]);
        json_ok(['id' => $id, 'activo' => $nuevoEstado]);
    }

    $nombre = trim(preg_replace('/\s+/', ' ', (string) ($input['nombre'] ?? '')) ?? '');
    $cargo = trim(preg_replace('/\s+/', ' ', (string) ($input['cargo'] ?? 'Soporte IT')) ?? '');
    $esDefault = !empty($input['es_default']) ? 1 : 0;
    $tieneActivoEnInput = array_key_exists('activo', $input) && $input['activo'] !== '';
    $activo = $tieneActivoEnInput ? ((int) $input['activo'] ? 1 : 0) : 1;

    if ($nombre === '' || mb_strlen($nombre, 'UTF-8') > 150) {
        json_error('El nombre del responsable TI es obligatorio (máximo 150 caracteres).', 400);
    }
    if (mb_strlen($cargo, 'UTF-8') > 120) {
        json_error('El cargo del responsable TI no puede exceder 120 caracteres.', 400);
    }

    if ($id) {
        $stmtCur = $pdo->prepare('SELECT * FROM responsables_ti WHERE id = ?');
        $stmtCur->execute([$id]);
        $actual = $stmtCur->fetch();
        if (!$actual) {
            json_error('Responsable TI no encontrado.', 404);
        }
        $activo = $tieneActivoEnInput ? $activo : (int) $actual['activo'];
        if ($activo === 0) {
            if ((int) $actual['es_default'] === 1 || $esDefault === 1) {
                json_error('No puedes desactivar al firmante predeterminado. Marca otro como predeterminado primero.', 409);
            }
            $otros = $pdo->prepare('SELECT COUNT(*) FROM responsables_ti WHERE activo = 1 AND id <> ?');
            $otros->execute([$id]);
            if ((int) $otros->fetchColumn() === 0) {
                json_error('Debe permanecer al menos un responsable TI activo.', 409);
            }
        }
    }

    $stmtDup = $pdo->prepare('SELECT id FROM responsables_ti WHERE LOWER(nombre) = LOWER(?) AND (? IS NULL OR id <> ?)');
    $stmtDup->execute([$nombre, $id, $id]);
    if ($stmtDup->fetch()) {
        json_error("Ya existe un firmante TI llamado \"$nombre\".", 409);
    }

    $pdo->beginTransaction();
    try {
        if ($esDefault) {
            $activo = 1;
            $pdo->exec('UPDATE responsables_ti SET es_default = 0');
        }

        if ($id) {
            $upd = $pdo->prepare('UPDATE responsables_ti SET nombre = ?, cargo = ?, es_default = ?, activo = ? WHERE id = ?');
            $upd->execute([$nombre, $cargo, $esDefault, $activo, $id]);
            $targetId = $id;
        } else {
            $ins = $pdo->prepare('INSERT INTO responsables_ti (nombre, cargo, es_default, activo) VALUES (?, ?, ?, ?)');
            $ins->execute([$nombre, $cargo, $esDefault, $activo]);
            $targetId = (int) $pdo->lastInsertId();
        }

        $pdo->commit();
        $stmtOut = $pdo->prepare('SELECT id, nombre, cargo, es_default, activo FROM responsables_ti WHERE id = ?');
        $stmtOut->execute([$targetId]);
        json_ok($stmtOut->fetch(), $id ? 200 : 201);
    } catch (Throwable $e) {
        $pdo->rollBack();
        json_error('No se pudo guardar el responsable TI.', 500, $e->getMessage());
    }
}

if ($method === 'DELETE') {
    $id = (int) ($_GET['id'] ?? 0);
    if ($id <= 0) {
        json_error('ID de responsable inválido.', 400);
    }
    $stmtCur = $pdo->prepare('SELECT es_default, activo FROM responsables_ti WHERE id = ?');
    $stmtCur->execute([$id]);
    $cur = $stmtCur->fetch();
    if (!$cur) {
        json_error('Responsable TI no encontrado.', 404);
    }
    if ((int) $cur['es_default'] === 1) {
        json_error('No puedes eliminar al firmante predeterminado. Marca otro como predeterminado primero.', 409);
    }
    if ((int) $cur['activo'] === 1) {
        $otros = $pdo->prepare('SELECT COUNT(*) FROM responsables_ti WHERE activo = 1 AND id <> ?');
        $otros->execute([$id]);
        if ((int) $otros->fetchColumn() === 0) {
            json_error('No puedes eliminar al único firmante TI activo.', 409);
        }
    }
    if (contar_usos_responsable($pdo, $id) > 0) {
        json_error('Este firmante ya aparece en actas emitidas. Desactívalo en lugar de eliminarlo.', 409);
    }

    $pdo->prepare('DELETE FROM responsables_ti WHERE id = ?')->execute([$id]);
    json_ok(['deleted' => $id]);
}

json_error('Método no permitido.', 405);
