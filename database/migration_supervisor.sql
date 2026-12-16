-- Migración: relación relacional supervisor_id -> colaboradores(id)
USE egreso_ing_db;

ALTER TABLE colaboradores
    ADD COLUMN IF NOT EXISTS supervisor_id INT NULL AFTER cargo;

ALTER TABLE colaboradores
    ADD INDEX IF NOT EXISTS idx_colab_supervisor (supervisor_id);

-- Agregar llave foránea si aún no existe
SET @fk_exists := (
    SELECT COUNT(*)
    FROM information_schema.TABLE_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = 'egreso_ing_db'
      AND TABLE_NAME = 'colaboradores'
      AND CONSTRAINT_NAME = 'fk_colab_supervisor'
);
SET @sql_fk := IF(
    @fk_exists = 0,
    'ALTER TABLE colaboradores ADD CONSTRAINT fk_colab_supervisor FOREIGN KEY (supervisor_id) REFERENCES colaboradores(id) ON DELETE SET NULL',
    'SELECT 1'
);
PREPARE stmt FROM @sql_fk;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
