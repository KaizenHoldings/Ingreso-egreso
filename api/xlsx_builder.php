<?php
declare(strict_types=1);

// api/xlsx_builder.php - Generador nativo de archivos Excel (.xlsx / Office Open XML) sin dependencias ni extensión php_zip

final class XlsxBuilder
{
    /** @var array<int, array{name: string, headers: string[], rows: array<int, array<int, mixed>>}> */
    private array $sheets = [];

    public function addSheet(string $name, array $headers, array $rows): void
    {
        $cleanName = preg_replace('/[\\\\\/\?\*\[\]:]/', ' ', trim($name)) ?? 'Hoja';
        $cleanName = mb_substr($cleanName !== '' ? $cleanName : 'Hoja', 0, 31, 'UTF-8');
        $this->sheets[] = [
            'name' => $cleanName,
            'headers' => array_values($headers),
            'rows' => array_values($rows),
        ];
    }

    public function buildBinary(): string
    {
        if (empty($this->sheets)) {
            $this->addSheet('Datos', ['Sin datos'], []);
        }

        $files = [];
        $files['[Content_Types].xml'] = $this->buildContentTypes();
        $files['_rels/.rels'] = $this->buildRootRels();
        $files['xl/workbook.xml'] = $this->buildWorkbook();
        $files['xl/_rels/workbook.xml.rels'] = $this->buildWorkbookRels();
        $files['xl/styles.xml'] = $this->buildStyles();

        foreach ($this->sheets as $idx => $sheet) {
            $num = $idx + 1;
            $files["xl/worksheets/sheet{$num}.xml"] = $this->buildWorksheet($sheet['headers'], $sheet['rows']);
        }

        return $this->packZipStore($files);
    }

    private function esc(string $text): string
    {
        // Eliminar caracteres de control XML inválidos
        $clean = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', $text) ?? '';
        return htmlspecialchars($clean, ENT_XML1 | ENT_QUOTES, 'UTF-8');
    }

    private function colLetter(int $indexZeroBased): string
    {
        $n = $indexZeroBased + 1;
        $col = '';
        while ($n > 0) {
            $rem = ($n - 1) % 26;
            $col = chr(65 + $rem) . $col;
            $n = intdiv($n - 1, 26);
        }
        return $col;
    }

    private function buildContentTypes(): string
    {
        $overrides = '';
        foreach ($this->sheets as $idx => $_) {
            $num = $idx + 1;
            $overrides .= '<Override PartName="/xl/worksheets/sheet' . $num . '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
        }
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            . '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            . '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            . '<Default Extension="xml" ContentType="application/xml"/>'
            . '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            . '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
            . $overrides
            . '</Types>';
    }

    private function buildRootRels(): string
    {
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            . '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            . '</Relationships>';
    }

    private function buildWorkbook(): string
    {
        $sheetsXml = '';
        foreach ($this->sheets as $idx => $sheet) {
            $num = $idx + 1;
            $sheetsXml .= '<sheet name="' . $this->esc($sheet['name']) . '" sheetId="' . $num . '" r:id="rId' . $num . '"/>';
        }
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            . '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            . '<sheets>' . $sheetsXml . '</sheets>'
            . '</workbook>';
    }

    private function buildWorkbookRels(): string
    {
        $rels = '';
        foreach ($this->sheets as $idx => $_) {
            $num = $idx + 1;
            $rels .= '<Relationship Id="rId' . $num . '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' . $num . '.xml"/>';
        }
        $styleRelId = count($this->sheets) + 1;
        $rels .= '<Relationship Id="rId' . $styleRelId . '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>';

        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            . $rels
            . '</Relationships>';
    }

    private function buildStyles(): string
    {
        // Estilo 0: normal | Estilo 1: encabezado corporativo azul oscuro texto blanco negrita | Estilo 2: fila zebra suave
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            . '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            . '<fonts count="2">'
            . '<font><sz val="10"/><name val="Calibri"/><color rgb="FF0F172A"/></font>'
            . '<font><b/><sz val="10"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>'
            . '</fonts>'
            . '<fills count="4">'
            . '<fill><patternFill patternType="none"/></fill>'
            . '<fill><patternFill patternType="gray125"/></fill>'
            . '<fill><patternFill patternType="solid"><fgColor rgb="FF0F314C"/><bgColor indexed="64"/></patternFill></fill>'
            . '<fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/><bgColor indexed="64"/></patternFill></fill>'
            . '</fills>'
            . '<borders count="2">'
            . '<border><left/><right/><top/><bottom/><diagonal/></border>'
            . '<border>'
            . '<left style="thin"><color rgb="FFE2E8F0"/></left>'
            . '<right style="thin"><color rgb="FFE2E8F0"/></right>'
            . '<top style="thin"><color rgb="FFE2E8F0"/></top>'
            . '<bottom style="thin"><color rgb="FFE2E8F0"/></bottom>'
            . '</border>'
            . '</borders>'
            . '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
            . '<cellXfs count="3">'
            . '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
            . '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>'
            . '<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
            . '</cellXfs>'
            . '</styleSheet>';
    }

    private function buildWorksheet(array $headers, array $rows): string
    {
        $colCount = max(1, count($headers));
        $widths = array_fill(0, $colCount, 12);

        foreach ($headers as $cIdx => $h) {
            $widths[$cIdx] = max($widths[$cIdx], min(42, mb_strlen((string) $h, 'UTF-8') + 5));
        }
        foreach ($rows as $r) {
            for ($cIdx = 0; $cIdx < $colCount; $cIdx++) {
                $valStr = (string) ($r[$cIdx] ?? '');
                $widths[$cIdx] = max($widths[$cIdx], min(48, mb_strlen($valStr, 'UTF-8') + 3));
            }
        }

        $colsXml = '<cols>';
        foreach ($widths as $cIdx => $w) {
            $colNum = $cIdx + 1;
            $colsXml .= '<col min="' . $colNum . '" max="' . $colNum . '" width="' . $w . '" customWidth="1"/>';
        }
        $colsXml .= '</cols>';

        $sheetData = '<sheetData>';

        // Fila 1: Encabezados
        $sheetData .= '<row r="1" ht="24" customHeight="1">';
        foreach ($headers as $cIdx => $h) {
            $ref = $this->colLetter($cIdx) . '1';
            $sheetData .= '<c r="' . $ref . '" t="inlineStr" s="1"><is><t>' . $this->esc((string) $h) . '</t></is></c>';
        }
        $sheetData .= '</row>';

        // Filas de datos
        $rowNum = 2;
        foreach ($rows as $idx => $r) {
            $styleId = ($idx % 2 === 1) ? 2 : 0;
            $sheetData .= '<row r="' . $rowNum . '">';
            for ($cIdx = 0; $cIdx < $colCount; $cIdx++) {
                $ref = $this->colLetter($cIdx) . $rowNum;
                $val = $r[$cIdx] ?? '';
                if (is_int($val) || is_float($val)) {
                    $sheetData .= '<c r="' . $ref . '" s="' . $styleId . '"><v>' . $val . '</v></c>';
                } else {
                    $sheetData .= '<c r="' . $ref . '" t="inlineStr" s="' . $styleId . '"><is><t>' . $this->esc((string) $val) . '</t></is></c>';
                }
            }
            $sheetData .= '</row>';
            $rowNum++;
        }
        $sheetData .= '</sheetData>';

        $lastCol = $this->colLetter($colCount - 1);
        $lastRow = max(1, count($rows) + 1);
        $autoFilter = '<autoFilter ref="A1:' . $lastCol . $lastRow . '"/>';

        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            . '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            . '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
            . $colsXml
            . $sheetData
            . $autoFilter
            . '</worksheet>';
    }

    /**
     * Empaquetador ZIP estándar (método Store = 0, CRC32) 100% compatible con Excel sin php_zip.
     * @param array<string, string> $entries
     */
    private function packZipStore(array $entries): string
    {
        $data = '';
        $centralDir = '';
        $offset = 0;
        $count = 0;

        foreach ($entries as $name => $content) {
            $nameBytes = str_replace('\\', '/', $name);
            $len = strlen($content);
            $crc = crc32($content);
            $nameLen = strlen($nameBytes);

            // Local file header
            $localHeader = pack(
                'VvvvvvVVVvv',
                0x04034b50,
                20,        // version needed
                0x0800,    // UTF-8 flag
                0,         // compression method: store
                0,         // mod time
                0,         // mod date
                $crc,
                $len,
                $len,
                $nameLen,
                0
            );
            $data .= $localHeader . $nameBytes . $content;

            // Central directory header
            $centralDir .= pack(
                'VvvvvvvVVVvvvvvVV',
                0x02014b50,
                20,        // version made by
                20,        // version needed
                0x0800,    // UTF-8 flag
                0,         // method: store
                0,         // mod time
                0,         // mod date
                $crc,
                $len,
                $len,
                $nameLen,
                0,
                0,
                0,
                0,
                0,
                $offset
            ) . $nameBytes;

            $offset += strlen($localHeader) + $nameLen + $len;
            $count++;
        }

        $endRecord = pack(
            'VvvvvVVv',
            0x06054b50,
            0,
            0,
            $count,
            $count,
            strlen($centralDir),
            $offset,
            0
        );

        return $data . $centralDir . $endRecord;
    }
}
