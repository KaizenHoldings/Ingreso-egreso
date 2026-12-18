<?php
declare(strict_types=1);

// api/empresas.php - CRUD Poka-Yoke de empresas, logos y QR Wi-Fi (desactivación segura + preservación histórica)
require_once __DIR__ . '/db.php';

$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];

function contar_usos_empresa(PDO $pdo, int $id): int
{
    $stmt = $pdo->prepare(
        'SELECT ((SELECT COUNT(*) FROM actas WHERE empresa_id = ?)
               + (SELECT COUNT(*) FROM colaboradores WHERE empresa_id = ?)
               + (SELECT COUNT(*) FROM equipos WHERE empresa_id = ?)
               + (SELECT COUNT(*) FROM sedes WHERE empresa_id = ?))'
    );
    $stmt->execute([$id, $id, $id, $id]);
    return (int) $stmt->fetchColumn();
}

function contar_actas_empresa(PDO $pdo, int $id): int
{
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM actas WHERE empresa_id = ?');
    $stmt->execute([$id]);
    return (int) $stmt->fetchColumn();
}

function parsear_ids_paraguas(mixed $raw, ?int $excluirEmpresaId = null): array
{
    if (is_string($raw)) {
        $trim = trim($raw);
        if ($trim === '') {
            return [];
        }
        $decoded = json_decode($trim, true);
        if (is_array($decoded)) {
            $raw = $decoded;
        } else {
            $raw = explode(',', $trim);
        }
    }
    if (!is_array($raw)) {
        return [];
    }
    $ids = [];
    foreach ($raw as $v) {
        $idInt = (int) $v;
        if ($idInt > 0 && ($excluirEmpresaId === null || $idInt !== $excluirEmpresaId)) {
            $ids[$idInt] = $idInt;
        }
    }
    return array_values($ids);
}

function sincronizar_empresa_paraguas(PDO $pdo, int $paraguasId, int $esParaguas, array $destinoIds): void
{
    asegurar_tabla_empresa_paraguas($pdo);
    $pdo->prepare('DELETE FROM empresa_paraguas WHERE paraguas_empresa_id = ?')->execute([$paraguasId]);
    if ($esParaguas !== 1 || empty($destinoIds)) {
        return;
    }
    $placeholders = implode(',', array_fill(0, count($destinoIds), '?'));
    $stmtVal = $pdo->prepare("SELECT id FROM empresas WHERE id IN ($placeholders) AND id <> ?");
    $stmtVal->execute([...$destinoIds, $paraguasId]);
    $validos = $stmtVal->fetchAll(PDO::FETCH_COLUMN);

    $ins = $pdo->prepare('INSERT IGNORE INTO empresa_paraguas (paraguas_empresa_id, empresa_destino_id) VALUES (?, ?)');
    foreach ($validos as $destId) {
        $ins->execute([$paraguasId, (int) $destId]);
    }
}

if ($method === 'GET') {
    $rows = $pdo->query(
        'SELECT e.id, e.codigo, e.nombre, e.dominio_correo, e.logo_horizontal_path, e.logo_vertical_path,
                e.logo_default, e.wifi_qr_path, e.activa, e.solo_inventario,
                ((SELECT COUNT(*) FROM actas a WHERE a.empresa_id = e.id)
                 + (SELECT COUNT(*) FROM colaboradores c WHERE c.empresa_id = e.id)
                 + (SELECT COUNT(*) FROM equipos eq WHERE eq.empresa_id = e.id)
                 + (SELECT COUNT(*) FROM sedes s WHERE s.empresa_id = e.id)) AS total_usos
         FROM empresas e
         ORDER BY e.activa DESC, e.nombre ASC'
    )->fetchAll();
    json_ok(enriquecer_empresas_paraguas($pdo, $rows));
}

if ($method === 'POST') {
    $isMultipart = str_contains((string) ($_SERVER['CONTENT_TYPE'] ?? ''), 'multipart/form-data');
    $input = $isMultipart ? $_POST : get_json_body();

    $id = isset($input['id']) && $input['id'] !== '' ? (int) $input['id'] : null;
    $accion = trim((string) ($input['accion'] ?? ''));

    // Acción rápida: cambiar solo logo_default
    if ($accion === 'cambiar_logo_default' && $id) {
        $logoDefault = ($input['logo_default'] ?? 'horizontal') === 'vertical' ? 'vertical' : 'horizontal';
        $stmt = $pdo->prepare('SELECT logo_horizontal_path, logo_vertical_path FROM empresas WHERE id = ?');
        $stmt->execute([$id]);
        $emp = $stmt->fetch();
        if (!$emp) {
            json_error('Empresa no encontrada.', 404);
        }
        if ($logoDefault === 'vertical' && empty($emp['logo_vertical_path'])) {
            json_error('Esta empresa no tiene un logo vertical cargado.', 400);
        }
        if ($logoDefault === 'horizontal' && empty($emp['logo_horizontal_path'])) {
            json_error('Esta empresa no tiene un logo horizontal cargado.', 400);
        }
        $pdo->prepare('UPDATE empresas SET logo_default = ? WHERE id = ?')->execute([$logoDefault, $id]);
        json_ok(['id' => $id, 'logo_default' => $logoDefault]);
    }

    // Acción rápida: activar / desactivar empresa sin perder historial ni archivos
    if ($accion === 'toggle_activa' && $id) {
        $nuevoEstado = !empty($input['activa']) ? 1 : 0;
        if ($nuevoEstado === 0) {
            $activasOtras = $pdo->prepare('SELECT COUNT(*) FROM empresas WHERE activa = 1 AND id <> ?');
            $activasOtras->execute([$id]);
            if ((int) $activasOtras->fetchColumn() === 0) {
                json_error('Debe permanecer al menos una empresa emisora activa para poder emitir actas.', 409);
            }
        }
        $pdo->prepare('UPDATE empresas SET activa = ? WHERE id = ?')->execute([$nuevoEstado, $id]);
        json_ok(['id' => $id, 'activa' => $nuevoEstado]);
    }

    $nombre = trim(preg_replace('/\s+/', ' ', (string) ($input['nombre'] ?? '')) ?? '');
    if ($nombre === '' || mb_strlen($nombre, 'UTF-8') > 150) {
        json_error('El nombre de la empresa es obligatorio (máximo 150 caracteres).', 400);
    }

    $dominio = strtolower(ltrim(trim((string) ($input['dominio_correo'] ?? '')), '@'));
    if ($dominio !== '' && !preg_match('/^[a-z0-9.-]+\.[a-z]{2,}$/', $dominio)) {
        json_error('El dominio de correo no tiene un formato válido (ej: empresa.com).', 400);
    }

    $logoDefault = ($input['logo_default'] ?? 'horizontal') === 'vertical' ? 'vertical' : 'horizontal';
    $tieneActivaEnInput = array_key_exists('activa', $input) && $input['activa'] !== '';
    $activa = $tieneActivaEnInput ? ((int) $input['activa'] ? 1 : 0) : 1;
    $tieneSoloInvEnInput = array_key_exists('solo_inventario', $input);
    $soloInventario = !empty($input['solo_inventario']) ? 1 : 0;
    $tieneParaguasIdsEnInput = array_key_exists('paraguas_empresas_ids', $input);
    $paraguasIds = $tieneParaguasIdsEnInput ? parsear_ids_paraguas($input['paraguas_empresas_ids'], $id) : [];

    // Evitar nombres duplicados
    $stmtDup = $pdo->prepare('SELECT id FROM empresas WHERE LOWER(nombre) = LOWER(?) AND (? IS NULL OR id <> ?)');
    $stmtDup->execute([$nombre, $id, $id]);
    if ($stmtDup->fetch()) {
        json_error("Ya existe una empresa registrada con el nombre \"$nombre\".", 409);
    }

    if ($id) {
        $stmtExist = $pdo->prepare('SELECT * FROM empresas WHERE id = ?');
        $stmtExist->execute([$id]);
        $actual = $stmtExist->fetch();
        if (!$actual) {
            json_error('Empresa no encontrada.', 404);
        }

        // Preservar estado activa si el formulario de edición no lo envió explícitamente
        $activaFinal = $tieneActivaEnInput ? $activa : (int) $actual['activa'];
        $soloInvFinal = $tieneSoloInvEnInput ? $soloInventario : (int) ($actual['solo_inventario'] ?? 0);

        if ($activaFinal === 0) {
            $activasOtras = $pdo->prepare('SELECT COUNT(*) FROM empresas WHERE activa = 1 AND id <> ?');
            $activasOtras->execute([$id]);
            if ((int) $activasOtras->fetchColumn() === 0) {
                json_error('Debe permanecer al menos una empresa emisora activa en el sistema.', 409);
            }
        }

        $codigo = $actual['codigo'];
        $logoH = $actual['logo_horizontal_path'];
        $logoV = $actual['logo_vertical_path'];
        $wifiQr = $actual['wifi_qr_path'];
        // Si ya tiene actas históricas, conservar archivos anteriores en disco para no romper snapshots
        $tieneActas = contar_actas_empresa($pdo, $id) > 0;

        $nuevoH = guardar_imagen_subida('logo_horizontal', 'logos', $codigo . '_h');
        if ($nuevoH) {
            if (!$tieneActas) {
                eliminar_archivo_upload($logoH);
            }
            $logoH = $nuevoH;
        }
        $nuevoV = guardar_imagen_subida('logo_vertical', 'logos', $codigo . '_v');
        if ($nuevoV) {
            if (!$tieneActas) {
                eliminar_archivo_upload($logoV);
            }
            $logoV = $nuevoV;
        }
        $nuevoWifi = guardar_imagen_subida('wifi_qr', 'qr', $codigo . '_wifi');
        if ($nuevoWifi) {
            if (!$tieneActas) {
                eliminar_archivo_upload($wifiQr);
            }
            $wifiQr = $nuevoWifi;
        }

        if ($logoDefault === 'vertical' && !$logoV && $logoH) {
            $logoDefault = 'horizontal';
        } elseif ($logoDefault === 'horizontal' && !$logoH && $logoV) {
            $logoDefault = 'vertical';
        }

        $upd = $pdo->prepare(
            'UPDATE empresas
             SET nombre = ?, dominio_correo = ?, logo_horizontal_path = ?, logo_vertical_path = ?, logo_default = ?, wifi_qr_path = ?, activa = ?, solo_inventario = ?
             WHERE id = ?'
        );
        $upd->execute([$nombre, $dominio, $logoH, $logoV, $logoDefault, $wifiQr, $activaFinal, $soloInvFinal, $id]);

        if ($soloInvFinal === 0 || $tieneParaguasIdsEnInput) {
            sincronizar_empresa_paraguas($pdo, $id, $soloInvFinal, $paraguasIds);
        }

        $stmtOut = $pdo->prepare('SELECT * FROM empresas WHERE id = ?');
        $stmtOut->execute([$id]);
        $out = enriquecer_empresas_paraguas($pdo, [$stmtOut->fetch()]);
        json_ok($out[0]);
    }

    // Crear nueva empresa
    $codigoBase = slug_codigo((string) ($input['codigo'] ?? $nombre));
    $codigo = $codigoBase;
    $check = $pdo->prepare('SELECT COUNT(*) FROM empresas WHERE codigo = ?');
    $sufijo = 1;
    while (true) {
        $check->execute([$codigo]);
        if ((int) $check->fetchColumn() === 0) {
            break;
        }
        $codigo = $codigoBase . '_' . (++$sufijo);
    }

    $logoH = guardar_imagen_subida('logo_horizontal', 'logos', $codigo . '_h');
    $logoV = guardar_imagen_subida('logo_vertical', 'logos', $codigo . '_v');
    $wifiQr = guardar_imagen_subida('wifi_qr', 'qr', $codigo . '_wifi');

    if ($logoDefault === 'vertical' && !$logoV && $logoH) {
        $logoDefault = 'horizontal';
    }

    $ins = $pdo->prepare(
        'INSERT INTO empresas (codigo, nombre, dominio_correo, logo_horizontal_path, logo_vertical_path, logo_default, wifi_qr_path, activa, solo_inventario)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    $ins->execute([$codigo, $nombre, $dominio, $logoH, $logoV, $logoDefault, $wifiQr, $activa, $soloInventario]);
    $nuevoId = (int) $pdo->lastInsertId();

    if ($soloInventario === 1 && !empty($paraguasIds)) {
        sincronizar_empresa_paraguas($pdo, $nuevoId, 1, $paraguasIds);
    }

    $stmtOut = $pdo->prepare('SELECT * FROM empresas WHERE id = ?');
    $stmtOut->execute([$nuevoId]);
    $out = enriquecer_empresas_paraguas($pdo, [$stmtOut->fetch()]);
    json_ok($out[0], 201);
}

if ($method === 'DELETE') {
    $id = (int) ($_GET['id'] ?? 0);
    if ($id <= 0) {
        json_error('ID de empresa inválido.', 400);
    }
    $stmt = $pdo->prepare('SELECT id, nombre, activa, solo_inventario, logo_horizontal_path, logo_vertical_path, wifi_qr_path FROM empresas WHERE id = ?');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) {
        json_error('Empresa no encontrada.', 404);
    }

    if ((int) $row['activa'] === 1) {
        $activasOtras = $pdo->prepare('SELECT COUNT(*) FROM empresas WHERE activa = 1 AND id <> ?');
        $activasOtras->execute([$id]);
        if ((int) $activasOtras->fetchColumn() === 0) {
            json_error('No puedes eliminar la única empresa emisora activa del sistema.', 409);
        }
    }

    $usos = contar_usos_empresa($pdo, $id);
    if ($usos > 0) {
        json_error(
            'Esta empresa ya tiene actas, colaboradores, equipos o sedes asociados. Desactívala en lugar de eliminarla para conservar intactos los logos de las actas históricas.',
            409
        );
    }

    $pdo->prepare('DELETE FROM empresas WHERE id = ?')->execute([$id]);
    eliminar_archivo_upload($row['logo_horizontal_path']);
    eliminar_archivo_upload($row['logo_vertical_path']);
    eliminar_archivo_upload($row['wifi_qr_path']);

    json_ok(['deleted' => $id]);
}

json_error('Método no permitido.', 405);
