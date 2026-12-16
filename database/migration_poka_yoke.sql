-- Migración Poka-Yoke: anulación auditable de actas (reemplaza eliminación destructiva)
USE egreso_ing_db;

ALTER TABLE actas
    ADD COLUMN IF NOT EXISTS estado ENUM('emitida', 'anulada') NOT NULL DEFAULT 'emitida' AFTER observaciones,
    ADD COLUMN IF NOT EXISTS motivo_anulacion VARCHAR(255) NULL AFTER estado,
    ADD COLUMN IF NOT EXISTS anulada_en DATETIME NULL AFTER motivo_anulacion;
