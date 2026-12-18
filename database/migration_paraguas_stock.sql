-- database/migration_paraguas_stock.sql
-- Migración idempotente: permite configurar múltiples empresas paraguas de stock
-- y vincular qué empresas cubre cada paraguas (sin restringir emisión de actas ni colaboradores).

ALTER TABLE empresas
    ADD COLUMN IF NOT EXISTS solo_inventario TINYINT(1) NOT NULL DEFAULT 0 AFTER activa;

CREATE TABLE IF NOT EXISTS empresa_paraguas (
    paraguas_empresa_id INT NOT NULL,
    empresa_destino_id INT NOT NULL,
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (paraguas_empresa_id, empresa_destino_id),
    INDEX idx_paraguas_destino (empresa_destino_id),
    CONSTRAINT fk_ep_paraguas FOREIGN KEY (paraguas_empresa_id) REFERENCES empresas(id) ON DELETE CASCADE,
    CONSTRAINT fk_ep_destino FOREIGN KEY (empresa_destino_id) REFERENCES empresas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Mantener CONSULTORA TMS como paraguas de stock y pre-vincular Kaizen Casa de Bolsa y Kaizen Financial Group
UPDATE empresas
SET solo_inventario = 1
WHERE codigo = 'tms' OR UPPER(nombre) LIKE 'CONSULTORA TMS%';

INSERT IGNORE INTO empresa_paraguas (paraguas_empresa_id, empresa_destino_id)
SELECT p.id, d.id
FROM empresas p
INNER JOIN empresas d ON d.id <> p.id
WHERE (p.codigo = 'tms' OR UPPER(p.nombre) LIKE 'CONSULTORA TMS%')
  AND (
      d.codigo IN ('kcb', 'kfg')
      OR UPPER(d.nombre) LIKE '%CASA DE BOLSA%'
      OR UPPER(d.nombre) LIKE '%FINANCIAL GROUP%'
  );
