-- Migración: bandera solo_inventario para empresas paraguas de stock (ej. CONSULTORA TMS, C.A.)
SET NAMES utf8mb4;
USE egreso_ing_db;

ALTER TABLE empresas
    ADD COLUMN IF NOT EXISTS solo_inventario TINYINT(1) NOT NULL DEFAULT 0 AFTER activa;

UPDATE empresas
SET solo_inventario = 1
WHERE codigo = 'tms' OR UPPER(nombre) LIKE 'CONSULTORA TMS%';
