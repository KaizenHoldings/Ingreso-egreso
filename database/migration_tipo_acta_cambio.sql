-- database/migration_tipo_acta_cambio.sql
-- Migración idempotente: agrega el tercer tipo de acta ('cambio') al ENUM actas.tipo_acta
-- Compatible con MariaDB 10.4+ / MySQL 8.0+ (XAMPP y Docker Compose)

SET @col_type := (
    SELECT COLUMN_TYPE
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'actas'
      AND COLUMN_NAME = 'tipo_acta'
    LIMIT 1
);

SET @sql_alter := IF(
    @col_type IS NOT NULL AND LOCATE('''cambio''', @col_type) = 0,
    "ALTER TABLE actas MODIFY COLUMN tipo_acta ENUM('ingreso', 'egreso', 'cambio') NOT NULL",
    "SELECT 'actas.tipo_acta ya soporta cambio' AS resultado"
);

PREPARE stmt_tipo_acta_cambio FROM @sql_alter;
EXECUTE stmt_tipo_acta_cambio;
DEALLOCATE PREPARE stmt_tipo_acta_cambio;
