-- Seed inicial generado automáticamente desde empresas_config.js
USE egreso_ing_db;

INSERT INTO configuracion_global (clave, valor) VALUES
  ('android_qr_path', 'uploads/qr/global_auth_android.jpg'),
  ('ios_qr_path', 'uploads/qr/global_auth_ios.png'),
  ('pie_pagina', 'Gestión de Activos IT - Corporativo')
ON DUPLICATE KEY UPDATE valor = COALESCE(NULLIF(valor, ''), VALUES(valor));

INSERT INTO empresas (codigo, nombre, dominio_correo, logo_horizontal_path, logo_vertical_path, logo_default, wifi_qr_path, activa) VALUES ('kh', 'KAIZEN HOLDINGS', '', 'uploads/logos/kh_horizontal.png', 'uploads/logos/kh_vertical.png', 'horizontal', 'uploads/qr/kh_wifi.png', 1) ON DUPLICATE KEY UPDATE nombre = VALUES(nombre), logo_horizontal_path = COALESCE(logo_horizontal_path, VALUES(logo_horizontal_path)), logo_vertical_path = COALESCE(logo_vertical_path, VALUES(logo_vertical_path)), wifi_qr_path = COALESCE(wifi_qr_path, VALUES(wifi_qr_path));
INSERT INTO empresas (codigo, nombre, dominio_correo, logo_horizontal_path, logo_vertical_path, logo_default, wifi_qr_path, activa) VALUES ('kfg', 'KAIZEN FINANCIAL GROUP', '', 'uploads/logos/kfg_horizontal.png', 'uploads/logos/kfg_vertical.png', 'horizontal', 'uploads/qr/kfg_wifi.png', 1) ON DUPLICATE KEY UPDATE nombre = VALUES(nombre), logo_horizontal_path = COALESCE(logo_horizontal_path, VALUES(logo_horizontal_path)), logo_vertical_path = COALESCE(logo_vertical_path, VALUES(logo_vertical_path)), wifi_qr_path = COALESCE(wifi_qr_path, VALUES(wifi_qr_path));
INSERT INTO empresas (codigo, nombre, dominio_correo, logo_horizontal_path, logo_vertical_path, logo_default, wifi_qr_path, activa) VALUES ('kcb', 'KAIZEN CASA DE BOLSA', '', 'uploads/logos/kcb_horizontal.png', 'uploads/logos/kcb_vertical.png', 'horizontal', NULL, 1) ON DUPLICATE KEY UPDATE nombre = VALUES(nombre), logo_horizontal_path = COALESCE(logo_horizontal_path, VALUES(logo_horizontal_path)), logo_vertical_path = COALESCE(logo_vertical_path, VALUES(logo_vertical_path)), wifi_qr_path = COALESCE(wifi_qr_path, VALUES(wifi_qr_path));
INSERT INTO empresas (codigo, nombre, dominio_correo, logo_horizontal_path, logo_vertical_path, logo_default, wifi_qr_path, activa) VALUES ('inveca', 'GLOBAL ISELA FOODS', '', 'uploads/logos/inveca_horizontal.png', NULL, 'horizontal', 'uploads/qr/inveca_wifi.png', 1) ON DUPLICATE KEY UPDATE nombre = VALUES(nombre), logo_horizontal_path = COALESCE(logo_horizontal_path, VALUES(logo_horizontal_path)), logo_vertical_path = COALESCE(logo_vertical_path, VALUES(logo_vertical_path)), wifi_qr_path = COALESCE(wifi_qr_path, VALUES(wifi_qr_path));
INSERT INTO empresas (codigo, nombre, dominio_correo, logo_horizontal_path, logo_vertical_path, logo_default, wifi_qr_path, activa) VALUES ('socado', 'SOCADO', '', 'uploads/logos/socado_horizontal.png', NULL, 'horizontal', 'uploads/qr/socado_wifi.png', 1) ON DUPLICATE KEY UPDATE nombre = VALUES(nombre), logo_horizontal_path = COALESCE(logo_horizontal_path, VALUES(logo_horizontal_path)), logo_vertical_path = COALESCE(logo_vertical_path, VALUES(logo_vertical_path)), wifi_qr_path = COALESCE(wifi_qr_path, VALUES(wifi_qr_path));

INSERT INTO sedes (nombre, direccion, empresa_id, es_default, activa)
SELECT 'Sede Principal', 'Caracas', NULL, 1, 1 FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM sedes);

INSERT INTO responsables_ti (nombre, cargo, es_default, activo)
SELECT 'Sistema IT', 'Coordinación de Tecnología', 1, 1 FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM responsables_ti);

INSERT IGNORE INTO catalogos (grupo, valor, orden, activo) VALUES ('tipo_equipo', 'Laptop', 1, 1);
INSERT IGNORE INTO catalogos (grupo, valor, orden, activo) VALUES ('tipo_equipo', 'Desktop', 2, 1);
INSERT IGNORE INTO catalogos (grupo, valor, orden, activo) VALUES ('tipo_equipo', 'Monitor', 3, 1);
INSERT IGNORE INTO catalogos (grupo, valor, orden, activo) VALUES ('tipo_equipo', 'Mouse', 4, 1);
INSERT IGNORE INTO catalogos (grupo, valor, orden, activo) VALUES ('tipo_equipo', 'Teclado', 5, 1);
INSERT IGNORE INTO catalogos (grupo, valor, orden, activo) VALUES ('tipo_equipo', 'Teléfono Corporativo', 6, 1);
INSERT IGNORE INTO catalogos (grupo, valor, orden, activo) VALUES ('tipo_equipo', 'Cargador / Adaptador', 7, 1);
INSERT IGNORE INTO catalogos (grupo, valor, orden, activo) VALUES ('tipo_equipo', 'Otro', 8, 1);
INSERT IGNORE INTO catalogos (grupo, valor, orden, activo) VALUES ('condicion_devolucion', 'Buen estado', 1, 1);
INSERT IGNORE INTO catalogos (grupo, valor, orden, activo) VALUES ('condicion_devolucion', 'Con detalles de uso', 2, 1);
INSERT IGNORE INTO catalogos (grupo, valor, orden, activo) VALUES ('condicion_devolucion', 'Dañado', 3, 1);
INSERT IGNORE INTO catalogos (grupo, valor, orden, activo) VALUES ('condicion_devolucion', 'No devuelto', 4, 1);
INSERT IGNORE INTO catalogos (grupo, valor, orden, activo) VALUES ('motivo_egreso', 'Retiro voluntario', 1, 1);
INSERT IGNORE INTO catalogos (grupo, valor, orden, activo) VALUES ('motivo_egreso', 'Finalización de contrato', 2, 1);
INSERT IGNORE INTO catalogos (grupo, valor, orden, activo) VALUES ('motivo_egreso', 'Cambio de cargo / área', 3, 1);
INSERT IGNORE INTO catalogos (grupo, valor, orden, activo) VALUES ('motivo_egreso', 'Desvinculación', 4, 1);
INSERT IGNORE INTO catalogos (grupo, valor, orden, activo) VALUES ('motivo_egreso', 'Préstamo finalizado', 5, 1);
INSERT IGNORE INTO catalogos (grupo, valor, orden, activo) VALUES ('motivo_egreso', 'Otro', 6, 1);