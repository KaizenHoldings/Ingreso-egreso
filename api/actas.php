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
    $prefijo = $tipoActa === 'egreso' ? 'EGR' : 'ING';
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
    $dt = DateTimeImmutable::createFromFormat('Y-m-d', $fecha);
    if (!$dt || $dt->format('Y-m-d') !== $fecha) {
        json_error('La fecha del acta no es una fecha calendario válida.', 400);
    }
    $min = new DateTimeImmutable('2020-01-01');
    $max = (new DateTimeImmutable('today'))->modify('+7 days');
    if ($dt < $min || $dt > $max) {
        json_error('La fecha del acta está fuera del rango permitido (entre 2020 y máximo 7 días a futuro).', 400);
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

    if ($tipo === 'ingreso' || $tipo === 'egreso') {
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
                   JSON_LENGTH(JSON_EXTRACT(a.snapshot_json, '$.equipos')) AS cantidad_equipos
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

            $pdo->prepare("UPDATE actas SET estado = 'anulada', motivo_anulacion = ?, anulada_en = NOW() WHERE id = ?")
                ->execute([$motivo, $id]);

            // Si era un acta de ingreso cuyas asignaciones aún siguen activas, liberar esos equipos a disponible
            $equiposLiberados = 0;
            if ($acta['tipo_acta'] === 'ingreso') {
                $stmtAsig = $pdo->prepare('SELECT id, equipo_id FROM asignaciones_equipo WHERE acta_ingreso_id = ? AND activa = 1');
                $stmtAsig->execute([$id]);
                $activas = $stmtAsig->fetchAll();
                foreach ($activas as $asig) {
                    $pdo->prepare("UPDATE asignaciones_equipo SET activa = 0, fecha_devolucion = CURDATE(), condicion_devolucion = 'Anulación de acta' WHERE id = ?")
                        ->execute([$asig['id']]);
                    $pdo->prepare("UPDATE equipos SET estado = 'disponible' WHERE id = ?")
                        ->execute([$asig['equipo_id']]);
                    $equiposLiberados++;
                }
            }

            $pdo->commit();
            json_ok([
                'id' => $id,
                'codigo_acta' => $acta['codigo_acta'],
                'estado' => 'anulada',
                'equipos_liberados' => $equiposLiberados,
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
                'SELECT a.*, eq.tipo, eq.marca, eq.modelo, eq.serial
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
                'correo' => $col['correo_corporativo'],
                'claveTemporal' => '',
                'observaciones' => $observaciones,
            ];

            // 1) Acta de Devolución del equipo viejo (sin baja de accesos; colaborador sigue ACTIVO)
            $codigoEgreso = generar_codigo_acta($pdo, 'egreso', $fecha);
            $motivoSwap = 'Cambio / Renovación de equipo';
            $snapEgreso = array_merge($baseSnap, [
                'tipoActa' => 'egreso',
                'devolucionParcial' => true,
                'codigoActa' => $codigoEgreso,
                'motivoEgreso' => $motivoSwap,
                'incluirCuenta' => false,
                'accesosRevocados' => false,
                'incluirEquipos' => true,
                'equipos' => [[
                    'equipoDbId' => (int) $asigVieja['equipo_id'],
                    'asignacionId' => $asignacionViejaId,
                    'tipo' => $asigVieja['tipo'],
                    'marca' => $asigVieja['marca'],
                    'modelo' => $asigVieja['modelo'],
                    'serie' => $asigVieja['serial'],
                    'condicion' => $condicionDev,
                ]],
            ]);

            $insEgr = $pdo->prepare(
                "INSERT INTO actas (codigo_acta, tipo_acta, fecha_acta, colaborador_id, empresa_id, sede_id, responsable_ti_id, responsable_ti_nombre, motivo_egreso, incluyo_bienvenida, incluyo_cuenta, incluyo_equipos, accesos_revocados, observaciones, estado, snapshot_json)
                 VALUES (?, 'egreso', ?, ?, ?, ?, ?, ?, ?, 0, 0, 1, 0, ?, 'emitida', ?)"
            );
            $insEgr->execute([
                $codigoEgreso, $fecha, $colaboradorId, $col['empresa_id'], $col['sede_id'],
                $responsableId, $responsableNombre, $motivoSwap, $observaciones,
                json_encode($snapEgreso, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
            ]);
            $actaEgresoId = (int) $pdo->lastInsertId();

            $nuevoEstadoViejo = estado_equipo_por_condicion($condicionDev);
            $pdo->prepare(
                'UPDATE asignaciones_equipo SET activa = 0, acta_egreso_id = ?, fecha_devolucion = ?, condicion_devolucion = ? WHERE id = ?'
            )->execute([$actaEgresoId, $fecha, $condicionDev, $asignacionViejaId]);
            $pdo->prepare('UPDATE equipos SET estado = ?, condicion_actual = ? WHERE id = ?')
                ->execute([$nuevoEstadoViejo, $condicionDev, $asigVieja['equipo_id']]);

            // 2) Acta de Entrega del equipo nuevo (sin Hoja de Bienvenida; colaborador sigue ACTIVO)
            $codigoIngreso = generar_codigo_acta($pdo, 'ingreso', $fecha);
            $obsEntrega = $observaciones !== ''
                ? "Reemplazo de {$asigVieja['tipo']} ({$asigVieja['serial']}) · {$observaciones}"
                : "Equipo entregado en reemplazo de {$asigVieja['tipo']} ({$asigVieja['serial']}).";

            $snapIngreso = array_merge($baseSnap, [
                'tipoActa' => 'ingreso',
                'codigoActa' => $codigoIngreso,
                'incluirBienvenida' => false,
                'incluirEquipos' => true,
                'observaciones' => $obsEntrega,
                'equipos' => [[
                    'equipoDbId' => $eqNuevoDbId,
                    'tipo' => $eqNuevoTipo,
                    'marca' => $eqNuevoMarca,
                    'modelo' => $eqNuevoModelo,
                    'serie' => $eqNuevoSerial,
                    'condicion' => 'Buen estado',
                ]],
            ]);

            $insIng = $pdo->prepare(
                "INSERT INTO actas (codigo_acta, tipo_acta, fecha_acta, colaborador_id, empresa_id, sede_id, responsable_ti_id, responsable_ti_nombre, motivo_egreso, incluyo_bienvenida, incluyo_cuenta, incluyo_equipos, accesos_revocados, observaciones, estado, snapshot_json)
                 VALUES (?, 'ingreso', ?, ?, ?, ?, ?, ?, '', 0, 0, 1, 0, ?, 'emitida', ?)"
            );
            $insIng->execute([
                $codigoIngreso, $fecha, $colaboradorId, $col['empresa_id'], $col['sede_id'],
                $responsableId, $responsableNombre, $obsEntrega,
                json_encode($snapIngreso, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
            ]);
            $actaIngresoId = (int) $pdo->lastInsertId();

            // Preservar empresa propietaria de stock si el equipo ya la tenía (ej. CONSULTORA TMS, C.A.)
            $pdo->prepare("UPDATE equipos SET estado = 'asignado', empresa_id = COALESCE(empresa_id, ?), sede_id = COALESCE(?, sede_id) WHERE id = ?")
                ->execute([$col['empresa_id'], $col['sede_id'], $eqNuevoDbId]);
            $pdo->prepare(
                'INSERT INTO asignaciones_equipo (equipo_id, colaborador_id, acta_ingreso_id, fecha_asignacion, condicion_entrega, activa) VALUES (?, ?, ?, ?, ?, 1)'
            )->execute([$eqNuevoDbId, $colaboradorId, $actaIngresoId, $fecha, 'Buen estado']);

            $pdo->commit();
            json_ok([
                'acta_egreso_id' => $actaEgresoId,
                'codigo_egreso' => $codigoEgreso,
                'acta_ingreso_id' => $actaIngresoId,
                'codigo_ingreso' => $codigoIngreso,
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
    $tipoActa = ($input['tipoActa'] ?? 'ingreso') === 'egreso' ? 'egreso' : 'ingreso';
    $fecha = trim((string) ($input['fecha'] ?? date('Y-m-d')));
    validar_fecha_razonable($fecha);

    $empresaId = !empty($input['empresaDbId']) ? (int) $input['empresaDbId'] : null;
    $sedeId = !empty($input['sedeId']) ? (int) $input['sedeId'] : null;
    $responsableId = !empty($input['responsableTiId']) ? (int) $input['responsableTiId'] : null;
    $responsableNombre = normalizar_texto_simple((string) ($input['responsableTi'] ?? 'Sistema IT'));

    if (!$empresaId) {
        json_error('Debes seleccionar una empresa emisora válida.', 400);
    }
    $stmtEmpVal = $pdo->prepare('SELECT id, nombre, activa, solo_inventario FROM empresas WHERE id = ?');
    $stmtEmpVal->execute([$empresaId]);
    $empVal = $stmtEmpVal->fetch();
    if (!$empVal || (int) $empVal['activa'] !== 1) {
        json_error('La empresa emisora seleccionada no existe o está inactiva.', 400);
    }
    if ((int) ($empVal['solo_inventario'] ?? 0) === 1) {
        json_error("\"{$empVal['nombre']}\" es un paraguas exclusivo de inventario y no puede emitirse como empresa de un colaborador. Selecciona la empresa correspondiente (ej. Kaizen Casa de Bolsa o Kaizen Financial Group).", 400);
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
    } elseif ($tipoColab === 'Persona' && $tipoActa === 'egreso') {
        // En egreso de colaborador antiguo o legado que aún tenía texto plano
        $supervisor = normalizar_texto_simple((string) ($input['supervisor'] ?? ''));
    }
    $correo = strtolower(trim((string) ($input['correo'] ?? '')));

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
            if (!$colaboradorId && $correo !== '') {
                $stmtFind = $pdo->prepare('SELECT id FROM colaboradores WHERE correo_corporativo = ? ORDER BY id DESC LIMIT 1');
                $stmtFind->execute([$correo]);
                $found = $stmtFind->fetchColumn();
                if ($found) {
                    $colaboradorId = (int) $found;
                }
            }
        }

        // 2. Pre-validación Poka-Yoke de equipos ANTES de insertar el acta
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
                        // Respetar los atributos maestros del inventario (evita sobrescritura por dedito)
                        $eq['tipo'] = $rowExist['tipo'];
                        $eq['marca'] = $rowExist['marca'];
                        $eq['modelo'] = $rowExist['modelo'];
                        $eq['serie'] = $rowExist['serial'];
                    }
                }
                unset($eq);
            } else {
                // Egreso: validar coherencia de fecha contra fecha_asignacion
                foreach ($equiposValidos as $eq) {
                    $asigId = !empty($eq['asignacionId']) ? (int) $eq['asignacionId'] : null;
                    if ($asigId) {
                        $stmtF = $pdo->prepare('SELECT fecha_asignacion FROM asignaciones_equipo WHERE id = ?');
                        $stmtF->execute([$asigId]);
                        $fAsig = $stmtF->fetchColumn();
                        if (is_string($fAsig) && $fecha < $fAsig) {
                            $pdo->rollBack();
                            json_error(
                                "La fecha del egreso ($fecha) no puede ser anterior a la fecha de entrega del equipo {$eq['serie']} ($fAsig).",
                                400
                            );
                        }
                    }
                }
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
                     SET tipo = ?, nombre = ?, apellido = ?, cedula = ?, cargo = ?, supervisor_id = ?, supervisor = ?, correo_corporativo = ?,
                         empresa_id = COALESCE(?, empresa_id), sede_id = COALESCE(?, sede_id),
                         estado = 'activo', fecha_ingreso = COALESCE(fecha_ingreso, ?), fecha_egreso = NULL
                     WHERE id = ?"
                );
                $updCol->execute([$tipoColab, $nombre, $apellido, $cedula, $cargo, $supervisorId, $supervisor, $correo, $empresaId, $sedeId, $fecha, $colaboradorId]);
            } else {
                $updCol = $pdo->prepare(
                    "UPDATE colaboradores
                     SET cargo = CASE WHEN ? <> '' THEN ? ELSE cargo END,
                         supervisor_id = COALESCE(?, supervisor_id),
                         supervisor = CASE WHEN ? <> '' THEN ? ELSE supervisor END,
                         correo_corporativo = CASE WHEN ? <> '' THEN ? ELSE correo_corporativo END
                     WHERE id = ?"
                );
                $updCol->execute([$cargo, $cargo, $supervisorId, $supervisor, $supervisor, $correo, $correo, $colaboradorId]);
            }
        } else {
            $estadoInicial = $tipoActa === 'egreso' ? 'egresado' : 'activo';
            $fechaIngreso = $tipoActa === 'ingreso' ? $fecha : null;
            $fechaEgreso = $tipoActa === 'egreso' ? $fecha : null;
            $insCol = $pdo->prepare(
                'INSERT INTO colaboradores (tipo, nombre, apellido, cedula, cargo, supervisor_id, supervisor, correo_corporativo, empresa_id, sede_id, estado, fecha_ingreso, fecha_egreso)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $insCol->execute([$tipoColab, $nombre, $apellido, $cedula, $cargo, $supervisorId, $supervisor, $correo, $empresaId, $sedeId, $estadoInicial, $fechaIngreso, $fechaEgreso]);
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
        $snapshot['correo'] = $correo;
        $snapshot['claveTemporal'] = '';
        $snapshot['equipos'] = $equiposValidos;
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
