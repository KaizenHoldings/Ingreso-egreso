<?php
declare(strict_types=1);

// api/catalogos.php - Gestión Poka-Yoke de catálogos dinámicos con protección de valores del sistema
require_once __DIR__ . '/db.php';

$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];
$gruposPermitidos = ['tipo_equipo', 'motivo_egreso', 'condicion_devolucion'];
$valoresProtegidos = [
    'condicion_devolucion' => ['buen estado', 'dañado', 'no devuelto'],
    'motivo_egreso' => ['otro'],
    'tipo_equipo' => ['laptop', 'otro'],
];

if ($method === 'GET') {
    $rows = $pdo->query('SELECT id, grupo, valor, orden, activo FROM catalogos WHERE activo = 1 ORDER BY grupo ASC, orden ASC, valor ASC')->fetchAll();
    $agrupado = [
        'tipo_equipo' => [],
        'motivo_egreso' => [],
        'condicion_devolucion' => [],
    ];
    foreach ($rows as $r) {
        $agrupado[$r['grupo']][] = $r;
    }
    json_ok($agrupado);
}

if ($method === 'POST') {
    $input = get_json_body();
    $grupo = trim((string) ($input['grupo'] ?? ''));
    $valor = trim(preg_replace('/\s+/', ' ', (string) ($input['valor'] ?? '')) ?? '');

    if (!in_array($grupo, $gruposPermitidos, true)) {
        json_error('Grupo de catálogo inválido.', 400);
    }
    if ($valor === '' || mb_strlen($valor, 'UTF-8') > 120) {
        json_error('El valor del catálogo es obligatorio (máximo 120 caracteres).', 400);
    }

    $stmtDup = $pdo->prepare('SELECT id FROM catalogos WHERE grupo = ? AND LOWER(valor) = LOWER(?) AND activo = 1');
    $stmtDup->execute([$grupo, $valor]);
    if ($stmtDup->fetch()) {
        json_error("\"$valor\" ya existe en este catálogo.", 409);
    }

    $stmtMax = $pdo->prepare('SELECT COALESCE(MAX(orden), 0) + 1 FROM catalogos WHERE grupo = ?');
    $stmtMax->execute([$grupo]);
    $orden = (int) $stmtMax->fetchColumn();

    $stmt = $pdo->prepare(
        'INSERT INTO catalogos (grupo, valor, orden, activo) VALUES (?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE activo = 1'
    );
    $stmt->execute([$grupo, $valor, $orden]);

    $stmtGet = $pdo->prepare('SELECT id, grupo, valor, orden, activo FROM catalogos WHERE grupo = ? AND valor = ?');
    $stmtGet->execute([$grupo, $valor]);
    json_ok($stmtGet->fetch(), 201);
}

if ($method === 'DELETE') {
    $id = (int) ($_GET['id'] ?? 0);
    if ($id <= 0) {
        json_error('ID de catálogo inválido.', 400);
    }
    $stmtCur = $pdo->prepare('SELECT grupo, valor FROM catalogos WHERE id = ?');
    $stmtCur->execute([$id]);
    $cur = $stmtCur->fetch();
    if (!$cur) {
        json_error('Elemento no encontrado.', 404);
    }

    $grupo = (string) $cur['grupo'];
    $valNorm = mb_strtolower(trim((string) $cur['valor']), 'UTF-8');
    if (in_array($valNorm, $valoresProtegidos[$grupo] ?? [], true)) {
        json_error("\"{$cur['valor']}\" es un valor base requerido por las reglas del sistema y no puede eliminarse.", 409);
    }

    $stmtCount = $pdo->prepare('SELECT COUNT(*) FROM catalogos WHERE grupo = ? AND activo = 1');
    $stmtCount->execute([$grupo]);
    if ((int) $stmtCount->fetchColumn() <= 1) {
        json_error('Debe quedar al menos una opción activa en cada catálogo.', 409);
    }

    $pdo->prepare('DELETE FROM catalogos WHERE id = ?')->execute([$id]);
    json_ok(['deleted' => $id]);
}

json_error('Método no permitido.', 405);
