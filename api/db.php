<?php
declare(strict_types=1);

// api/db.php - Conexión PDO (MariaDB/MySQL) y utilidades HTTP JSON

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

define('DB_HOST', getenv('DB_HOST') ?: '127.0.0.1');
define('DB_PORT', getenv('DB_PORT') ?: '3306');
define('DB_NAME', getenv('DB_NAME') ?: 'egreso_ing_db');
define('DB_USER', getenv('DB_USER') ?: 'root');
define('DB_PASS', getenv('DB_PASS') !== false ? getenv('DB_PASS') : '');

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', DB_HOST, DB_PORT, DB_NAME);
    try {
        $pdo = new PDO($dsn, DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    } catch (Throwable $e) {
        json_error('No se pudo conectar a la base de datos MySQL/MariaDB. Verifica que el servicio de base de datos esté activo.', 500, $e->getMessage());
    }

    return $pdo;
}

function json_ok(mixed $data = null, int $status = 200): never
{
    http_response_code($status);
    echo json_encode([
        'ok' => true,
        'data' => $data,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function json_error(string $message, int $status = 400, ?string $detail = null): never
{
    http_response_code($status);
    $payload = [
        'ok' => false,
        'error' => $message,
    ];
    if ($detail !== null && $detail !== '') {
        $payload['detail'] = $detail;
    }
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function get_json_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        json_error('Cuerpo JSON inválido.', 400);
    }
    return $decoded;
}

function normalizar_correo_opcional(mixed $raw): ?string
{
    if ($raw === null) {
        return null;
    }
    $limpio = strtolower(trim((string) $raw));
    return $limpio !== '' ? $limpio : null;
}

function validar_correo_opcional(?string $correo): void
{
    if ($correo === null) {
        return;
    }
    if (mb_strlen($correo, 'UTF-8') > 160 || filter_var($correo, FILTER_VALIDATE_EMAIL) === false) {
        json_error('El formato del correo corporativo no es válido (ej: usuario@empresa.com).', 400);
    }
}

function columna_correo_admite_null(PDO $pdo): bool
{
    static $admiteNull = null;
    if ($admiteNull !== null) {
        return $admiteNull;
    }
    try {
        $stmt = $pdo->query(
            "SELECT IS_NULLABLE
             FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE()
               AND TABLE_NAME = 'colaboradores'
               AND COLUMN_NAME = 'correo_corporativo'
             LIMIT 1"
        );
        $admiteNull = strtoupper((string) $stmt->fetchColumn()) === 'YES';
    } catch (Throwable) {
        $admiteNull = false;
    }
    return $admiteNull;
}

function valor_correo_para_bd(PDO $pdo, ?string $correo): ?string
{
    if ($correo !== null && $correo !== '') {
        return $correo;
    }
    return columna_correo_admite_null($pdo) ? null : '';
}

function slug_codigo(string $texto): string
{
    $norm = iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $texto);
    if ($norm === false) {
        $norm = $texto;
    }
    $slug = strtolower(preg_replace('/[^a-zA-Z0-9]+/', '_', $norm) ?? '');
    $slug = trim($slug, '_');
    return $slug !== '' ? substr($slug, 0, 32) : ('emp_' . bin2hex(random_bytes(3)));
}

function guardar_imagen_subida(string $campo, string $subcarpeta, string $prefijo): ?string
{
    if (!isset($_FILES[$campo]) || !is_array($_FILES[$campo])) {
        return null;
    }
    $archivo = $_FILES[$campo];
    $err = (int) ($archivo['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($err === UPLOAD_ERR_NO_FILE) {
        return null;
    }
    if ($err !== UPLOAD_ERR_OK) {
        json_error('Error al recibir el archivo de imagen.', 400);
    }

    $maxBytes = 5 * 1024 * 1024;
    if ((int) ($archivo['size'] ?? 0) > $maxBytes) {
        json_error('La imagen supera el tamaño máximo permitido de 5 MB.', 400);
    }

    $tmp = (string) $archivo['tmp_name'];
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = (string) $finfo->file($tmp);

    $mapaExt = [
        'image/png' => 'png',
        'image/jpeg' => 'jpg',
        'image/webp' => 'webp',
    ];

    if (!isset($mapaExt[$mime])) {
        json_error('Formato de imagen no permitido. Usa PNG, JPG o WebP.', 400);
    }

    $ext = $mapaExt[$mime];
    $rootDir = dirname(__DIR__);
    $dirDestino = $rootDir . DIRECTORY_SEPARATOR . 'uploads' . DIRECTORY_SEPARATOR . $subcarpeta;
    if (!is_dir($dirDestino) && !mkdir($dirDestino, 0775, true) && !is_dir($dirDestino)) {
        json_error('No se pudo crear el directorio de imágenes.', 500);
    }

    $prefijoSeguro = preg_replace('/[^a-zA-Z0-9_-]/', '', $prefijo) ?: 'asset';
    $nombreArchivo = sprintf('%s_%s.%s', $prefijoSeguro, date('YmdHis') . '_' . bin2hex(random_bytes(3)), $ext);
    $rutaAbs = $dirDestino . DIRECTORY_SEPARATOR . $nombreArchivo;

    if (!move_uploaded_file($tmp, $rutaAbs)) {
        json_error('No se pudo guardar el archivo de imagen en el servidor.', 500);
    }

    return 'uploads/' . $subcarpeta . '/' . $nombreArchivo;
}

function eliminar_archivo_upload(?string $relPath): void
{
    if (!$relPath || !str_starts_with($relPath, 'uploads/')) {
        return;
    }
    $abs = dirname(__DIR__) . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $relPath);
    if (is_file($abs)) {
        @unlink($abs);
    }
}

function asegurar_tabla_empresa_paraguas(PDO $pdo): void
{
    static $verificada = false;
    if ($verificada) {
        return;
    }
    $verificada = true;
    try {
        $pdo->exec(
            'CREATE TABLE IF NOT EXISTS empresa_paraguas (
                paraguas_empresa_id INT NOT NULL,
                empresa_destino_id INT NOT NULL,
                creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (paraguas_empresa_id, empresa_destino_id),
                INDEX idx_paraguas_destino (empresa_destino_id),
                CONSTRAINT fk_ep_paraguas FOREIGN KEY (paraguas_empresa_id) REFERENCES empresas(id) ON DELETE CASCADE,
                CONSTRAINT fk_ep_destino FOREIGN KEY (empresa_destino_id) REFERENCES empresas(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
    } catch (Throwable $e) {
        // Silencioso si el usuario de BD no tiene permisos DDL (la migración SQL la crea)
    }
}

function enriquecer_empresas_paraguas(PDO $pdo, array $empresas): array
{
    if (empty($empresas)) {
        return $empresas;
    }
    asegurar_tabla_empresa_paraguas($pdo);

    $mapaIds = [];
    $mapaNombres = [];
    try {
        $rows = $pdo->query(
            'SELECT ep.paraguas_empresa_id, ep.empresa_destino_id, d.nombre AS destino_nombre
             FROM empresa_paraguas ep
             INNER JOIN empresas d ON d.id = ep.empresa_destino_id
             ORDER BY d.nombre ASC'
        )->fetchAll();
        foreach ($rows as $r) {
            $pid = (int) $r['paraguas_empresa_id'];
            $mapaIds[$pid][] = (int) $r['empresa_destino_id'];
            $mapaNombres[$pid][] = (string) $r['destino_nombre'];
        }
    } catch (Throwable $e) {
        // Fallback seguro si la tabla aún no existe
    }

    foreach ($empresas as &$emp) {
        $eid = (int) ($emp['id'] ?? 0);
        $emp['paraguas_empresas_ids'] = $mapaIds[$eid] ?? [];
        $emp['paraguas_empresas_nombres'] = $mapaNombres[$eid] ?? [];
    }
    unset($emp);

    return $empresas;
}
