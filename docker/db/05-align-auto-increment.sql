-- Alinear AUTO_INCREMENT de sedes y colaboradores para que los IDs generados por
-- import_empleados_activos.sql coincidan exactamente (282/282) con las referencias
-- de colaborador_id y sede_id en import_equipos_asignaciones.sql.
USE egreso_ing_db;

ALTER TABLE sedes AUTO_INCREMENT = 3;
ALTER TABLE colaboradores AUTO_INCREMENT = 10;
