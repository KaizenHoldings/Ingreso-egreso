-- ============================================================================
-- Migración: Correo corporativo opcional (NULL permitido, sin unicidad en vacíos)
-- Permite registrar múltiples colaboradores sin correo corporativo (NULL/vacío)
-- ============================================================================
USE egreso_ing_db;

-- 1. Asegurar que la columna correo_corporativo permita NULL por defecto
ALTER TABLE colaboradores
    MODIFY COLUMN correo_corporativo VARCHAR(160) NULL DEFAULT NULL;

-- 2. Normalizar correos vacíos o solo espacios a NULL
UPDATE colaboradores
SET correo_corporativo = NULL
WHERE correo_corporativo IS NOT NULL AND TRIM(correo_corporativo) = '';

-- 3. Si algún entorno tenía un índice UNIQUE sobre correo_corporativo, eliminarlo
--    para evitar cualquier error de duplicidad y mantener únicamente un índice normal
SET @uq_correo := (
    SELECT INDEX_NAME
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'colaboradores'
      AND COLUMN_NAME = 'correo_corporativo'
      AND NON_UNIQUE = 0
      AND INDEX_NAME <> 'PRIMARY'
    LIMIT 1
);
SET @sql_drop_uq := IF(
    @uq_correo IS NOT NULL,
    CONCAT('ALTER TABLE colaboradores DROP INDEX `', @uq_correo, '`'),
    'SELECT 1'
);
PREPARE stmt_drop_uq FROM @sql_drop_uq;
EXECUTE stmt_drop_uq;
DEALLOCATE PREPARE stmt_drop_uq;

-- 4. Garantizar índice no único de búsqueda sobre correo_corporativo
SET @idx_correo := (
    SELECT COUNT(*)
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'colaboradores'
      AND INDEX_NAME = 'idx_colab_correo'
);
SET @sql_add_idx := IF(
    @idx_correo = 0,
    'ALTER TABLE colaboradores ADD INDEX idx_colab_correo (correo_corporativo)',
    'SELECT 1'
);
PREPARE stmt_add_idx FROM @sql_add_idx;
EXECUTE stmt_add_idx;
DEALLOCATE PREPARE stmt_add_idx;
