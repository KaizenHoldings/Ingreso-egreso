<?php
declare(strict_types=1);

// api/config_global.php - Configuración global (QR Authenticator Android/iOS y pie de página)
require_once __DIR__ . '/db.php';

$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];

function leer_config_global(PDO $pdo): array
{
    $rows = $pdo->query("SELECT clave, valor FROM configuracion_global WHERE clave <> 'auditoria_equipos_eliminados'")->fetchAll();
    $cfg = [
        'android_qr_path' => null,
        'ios_qr_path' => null,
        'pie_pagina' => 'Gestión de Activos IT - Corporativo',
    ];
    foreach ($rows as $r) {
        $cfg[$r['clave']] = $r['valor'];
    }
    return $cfg;
}

function guardar_clave_global(PDO $pdo, string $clave, ?string $valor): void
{
    $stmt = $pdo->prepare(
        'INSERT INTO configuracion_global (clave, valor) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE valor = VALUES(valor)'
    );
    $stmt->execute([$clave, $valor]);
}

if ($method === 'GET') {
    json_ok(leer_config_global($pdo));
}

if ($method === 'POST') {
    $isMultipart = str_contains((string) ($_SERVER['CONTENT_TYPE'] ?? ''), 'multipart/form-data');
    $input = $isMultipart ? $_POST : get_json_body();
    $actual = leer_config_global($pdo);

    if (array_key_exists('pie_pagina', $input)) {
        $pie = trim((string) $input['pie_pagina']);
        guardar_clave_global($pdo, 'pie_pagina', $pie !== '' ? $pie : 'Gestión de Activos IT - Corporativo');
    }

    if (!empty($input['quitar_android_qr'])) {
        eliminar_archivo_upload($actual['android_qr_path']);
        guardar_clave_global($pdo, 'android_qr_path', null);
    }
    if (!empty($input['quitar_ios_qr'])) {
        eliminar_archivo_upload($actual['ios_qr_path']);
        guardar_clave_global($pdo, 'ios_qr_path', null);
    }

    $nuevoAndroid = guardar_imagen_subida('android_qr', 'qr', 'global_auth_android');
    if ($nuevoAndroid) {
        eliminar_archivo_upload($actual['android_qr_path']);
        guardar_clave_global($pdo, 'android_qr_path', $nuevoAndroid);
    }

    $nuevoIos = guardar_imagen_subida('ios_qr', 'qr', 'global_auth_ios');
    if ($nuevoIos) {
        eliminar_archivo_upload($actual['ios_qr_path']);
        guardar_clave_global($pdo, 'ios_qr_path', $nuevoIos);
    }

    json_ok(leer_config_global($pdo));
}

json_error('Método no permitido.', 405);
