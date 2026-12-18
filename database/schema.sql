-- ============================================================================
-- Esquema MySQL / MariaDB - Generador de Actas IT (egreso_ing_db)
-- ============================================================================

CREATE DATABASE IF NOT EXISTS egreso_ing_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE egreso_ing_db;

-- 1. Configuración global (QRs Authenticator, pie de página, etc.)
CREATE TABLE IF NOT EXISTS configuracion_global (
    clave VARCHAR(64) NOT NULL PRIMARY KEY,
    valor TEXT NULL,
    actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Empresas emisoras y activos corporativos (logos + QR Wi-Fi)
CREATE TABLE IF NOT EXISTS empresas (
    id INT AUTO_INCREMENT PRIMARY KEY,
    codigo VARCHAR(40) NOT NULL UNIQUE,
    nombre VARCHAR(150) NOT NULL,
    dominio_correo VARCHAR(120) NOT NULL DEFAULT '',
    logo_horizontal_path VARCHAR(255) NULL,
    logo_vertical_path VARCHAR(255) NULL,
    logo_default ENUM('horizontal', 'vertical') NOT NULL DEFAULT 'horizontal',
    wifi_qr_path VARCHAR(255) NULL,
    activa TINYINT(1) NOT NULL DEFAULT 1,
    solo_inventario TINYINT(1) NOT NULL DEFAULT 0,
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1b. Relación de empresas paraguas de stock y empresas cubiertas
CREATE TABLE IF NOT EXISTS empresa_paraguas (
    paraguas_empresa_id INT NOT NULL,
    empresa_destino_id INT NOT NULL,
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (paraguas_empresa_id, empresa_destino_id),
    INDEX idx_paraguas_destino (empresa_destino_id),
    CONSTRAINT fk_ep_paraguas FOREIGN KEY (paraguas_empresa_id) REFERENCES empresas(id) ON DELETE CASCADE,
    CONSTRAINT fk_ep_destino FOREIGN KEY (empresa_destino_id) REFERENCES empresas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Sedes / Ubicaciones
CREATE TABLE IF NOT EXISTS sedes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    direccion VARCHAR(255) NOT NULL DEFAULT '',
    empresa_id INT NULL,
    es_default TINYINT(1) NOT NULL DEFAULT 0,
    activa TINYINT(1) NOT NULL DEFAULT 1,
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_sedes_empresa FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Responsables TI (Firmantes)
CREATE TABLE IF NOT EXISTS responsables_ti (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    cargo VARCHAR(120) NOT NULL DEFAULT 'Soporte IT',
    es_default TINYINT(1) NOT NULL DEFAULT 0,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Catálogos dinámicos (tipos de equipo, motivos de egreso, condiciones)
CREATE TABLE IF NOT EXISTS catalogos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    grupo ENUM('tipo_equipo', 'motivo_egreso', 'condicion_devolucion') NOT NULL,
    valor VARCHAR(120) NOT NULL,
    orden INT NOT NULL DEFAULT 0,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    UNIQUE KEY uq_catalogos_grupo_valor (grupo, valor)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Colaboradores (Personas y Áreas)
CREATE TABLE IF NOT EXISTS colaboradores (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tipo ENUM('Persona', 'Area') NOT NULL DEFAULT 'Persona',
    nombre VARCHAR(120) NOT NULL,
    apellido VARCHAR(120) NOT NULL DEFAULT '',
    cedula VARCHAR(40) NOT NULL DEFAULT '',
    cargo VARCHAR(120) NOT NULL DEFAULT '',
    supervisor_id INT NULL,
    supervisor VARCHAR(120) NOT NULL DEFAULT '',
    correo_corporativo VARCHAR(160) NULL DEFAULT NULL,
    empresa_id INT NULL,
    sede_id INT NULL,
    estado ENUM('activo', 'egresado') NOT NULL DEFAULT 'activo',
    fecha_ingreso DATE NULL,
    fecha_egreso DATE NULL,
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_colab_estado (estado),
    INDEX idx_colab_cedula (cedula),
    INDEX idx_colab_correo (correo_corporativo),
    INDEX idx_colab_nombre (nombre, apellido),
    INDEX idx_colab_supervisor (supervisor_id),
    CONSTRAINT fk_colab_empresa FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE SET NULL,
    CONSTRAINT fk_colab_sede FOREIGN KEY (sede_id) REFERENCES sedes(id) ON DELETE SET NULL,
    CONSTRAINT fk_colab_supervisor FOREIGN KEY (supervisor_id) REFERENCES colaboradores(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Inventario maestro de equipos (Hardware)
CREATE TABLE IF NOT EXISTS equipos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tipo VARCHAR(80) NOT NULL,
    marca VARCHAR(100) NOT NULL DEFAULT '',
    modelo VARCHAR(120) NOT NULL DEFAULT '',
    serial VARCHAR(120) NOT NULL DEFAULT '',
    estado ENUM('disponible', 'asignado', 'en_reparacion', 'baja') NOT NULL DEFAULT 'disponible',
    condicion_actual VARCHAR(80) NOT NULL DEFAULT 'Buen estado',
    empresa_id INT NULL,
    sede_id INT NULL,
    notas TEXT NULL,
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_equipo_estado (estado),
    INDEX idx_equipo_serial (serial),
    CONSTRAINT fk_equipo_empresa FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE SET NULL,
    CONSTRAINT fk_equipo_sede FOREIGN KEY (sede_id) REFERENCES sedes(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Historial de Actas emitidas (con snapshot inmutable sin contraseñas)
CREATE TABLE IF NOT EXISTS actas (
    id INT AUTO_INCREMENT PRIMARY KEY,
    codigo_acta VARCHAR(40) NOT NULL UNIQUE,
    tipo_acta ENUM('ingreso', 'egreso', 'cambio') NOT NULL,
    fecha_acta DATE NOT NULL,
    colaborador_id INT NULL,
    empresa_id INT NULL,
    sede_id INT NULL,
    responsable_ti_id INT NULL,
    responsable_ti_nombre VARCHAR(150) NOT NULL DEFAULT 'Sistema IT',
    motivo_egreso VARCHAR(160) NOT NULL DEFAULT '',
    incluyo_bienvenida TINYINT(1) NOT NULL DEFAULT 0,
    incluyo_cuenta TINYINT(1) NOT NULL DEFAULT 0,
    incluyo_equipos TINYINT(1) NOT NULL DEFAULT 1,
    accesos_revocados TINYINT(1) NOT NULL DEFAULT 0,
    observaciones TEXT NULL,
    estado ENUM('emitida', 'anulada') NOT NULL DEFAULT 'emitida',
    motivo_anulacion VARCHAR(255) NULL,
    anulada_en DATETIME NULL,
    snapshot_json LONGTEXT NOT NULL,
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_actas_tipo_fecha (tipo_acta, fecha_acta),
    INDEX idx_actas_colab (colaborador_id),
    CONSTRAINT fk_actas_colab FOREIGN KEY (colaborador_id) REFERENCES colaboradores(id) ON DELETE SET NULL,
    CONSTRAINT fk_actas_empresa FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE SET NULL,
    CONSTRAINT fk_actas_sede FOREIGN KEY (sede_id) REFERENCES sedes(id) ON DELETE SET NULL,
    CONSTRAINT fk_actas_resp FOREIGN KEY (responsable_ti_id) REFERENCES responsables_ti(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Asignaciones activas e históricas de equipos a colaboradores
CREATE TABLE IF NOT EXISTS asignaciones_equipo (
    id INT AUTO_INCREMENT PRIMARY KEY,
    equipo_id INT NOT NULL,
    colaborador_id INT NOT NULL,
    acta_ingreso_id INT NULL,
    acta_egreso_id INT NULL,
    fecha_asignacion DATE NOT NULL,
    fecha_devolucion DATE NULL,
    condicion_entrega VARCHAR(80) NOT NULL DEFAULT 'Buen estado',
    condicion_devolucion VARCHAR(80) NULL,
    activa TINYINT(1) NOT NULL DEFAULT 1,
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_asig_colab_activa (colaborador_id, activa),
    INDEX idx_asig_equipo_activa (equipo_id, activa),
    CONSTRAINT fk_asig_equipo FOREIGN KEY (equipo_id) REFERENCES equipos(id) ON DELETE CASCADE,
    CONSTRAINT fk_asig_colab FOREIGN KEY (colaborador_id) REFERENCES colaboradores(id) ON DELETE CASCADE,
    CONSTRAINT fk_asig_ingreso FOREIGN KEY (acta_ingreso_id) REFERENCES actas(id) ON DELETE SET NULL,
    CONSTRAINT fk_asig_egreso FOREIGN KEY (acta_egreso_id) REFERENCES actas(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
