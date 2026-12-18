// modulos/plantillas.js - Plantillas HTML puras y bloques compartidos para Actas de Ingreso y Egreso
import { obtenerAuthGlobal } from './estado.js?v=20261218e';
import {
    escaparHtml,
    formatearFechaActa,
    obtenerNombreColaborador,
    filtrarEquiposValidos
} from './formato.js?v=20261218c';

// ============================================================================
// Bloques reutilizables de documento
// ============================================================================

function renderEncabezadoCorporativo({ empresaNombre, empresaLogo, titulo, fechaFormateada, codigoActa = '' }) {
    const marca = empresaLogo
        ? `<img src="${escaparHtml(empresaLogo)}" alt="Logo de ${escaparHtml(empresaNombre || 'Empresa')}" style="max-height: 68px; max-width: 235px; width: auto; height: auto; object-fit: contain; display: block;">`
        : `<h2 style="margin: 0; color: #0f314c; font-size: 1.35rem;">${escaparHtml(empresaNombre || 'Empresa')}</h2>`;

    const lineaCodigo = codigoActa
        ? `<br><small style="color: #1d4ed8; font-weight: 700;">N.º ${escaparHtml(codigoActa)}</small>`
        : '';

    return `
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 16px; border-bottom: 2px solid #3b82f6; padding-bottom: 10px; margin-bottom: 16px;">
            <div style="display: flex; align-items: center;">${marca}</div>
            <div style="text-align: right; flex-shrink: 0;">
                <strong style="color: #0f314c; font-size: 1rem;">${escaparHtml(titulo)}</strong><br>
                <small style="color: #475569;">Fecha: ${escaparHtml(fechaFormateada)}</small>${lineaCodigo}
            </div>
        </div>
    `;
}

function renderTablaDatosColaborador({
    nombreCompleto,
    supervisor,
    cedula,
    empresaNombre,
    sede,
    cargo,
    etiquetaExtra,
    valorExtra,
    marginBottom = '12px'
}) {
    const ubicacionEmpresa = `${escaparHtml(empresaNombre || 'N/A')}${sede ? ` — ${escaparHtml(sede)}` : ''}`;

    return `
        <table style="width: 100%; border-collapse: collapse; margin-bottom: ${marginBottom}; font-size: 0.85rem;">
            <tr>
                <td style="width: 50%; padding: 6px; border: 1px solid #e2e8f0;"><strong>Colaborador:</strong> ${escaparHtml(nombreCompleto)}</td>
                <td style="width: 50%; padding: 6px; border: 1px solid #e2e8f0;"><strong>Supervisor:</strong> ${escaparHtml(supervisor || 'N/A')}</td>
            </tr>
            <tr>
                <td style="padding: 6px; border: 1px solid #e2e8f0;"><strong>C.I.:</strong> ${escaparHtml(cedula || 'N/A')}</td>
                <td style="padding: 6px; border: 1px solid #e2e8f0;"><strong>Área / Empresa:</strong> ${ubicacionEmpresa}</td>
            </tr>
            <tr>
                <td style="padding: 6px; border: 1px solid #e2e8f0;"><strong>Cargo:</strong> ${escaparHtml(cargo || 'N/A')}</td>
                <td style="padding: 6px; border: 1px solid #e2e8f0;"><strong>${escaparHtml(etiquetaExtra)}:</strong> ${escaparHtml(valorExtra || 'N/A')}</td>
            </tr>
        </table>
    `;
}

function renderBloqueObservaciones(observaciones, etiqueta = 'Observaciones', extraStyle = 'margin-top: 12px;') {
    if (!observaciones) return '';
    return `
        <div style="${extraStyle} padding: 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 4px; font-size: 0.8rem;">
            <strong>${escaparHtml(etiqueta)}:</strong> ${escaparHtml(observaciones)}
        </div>
    `;
}

function renderBloqueFirmas({ tituloIzq, nombreIzq, tituloDer, nombreDer }) {
    const pie = obtenerAuthGlobal().piePagina || 'Gestión de Activos IT - Corporativo';
    return `
        <div style="display: flex; justify-content: space-between; margin-top: 32px; font-size: 0.82rem; gap: 20px;">
            <div style="width: 48%; border: 1px solid #e2e8f0; padding: 12px; border-radius: 4px;">
                <strong>${escaparHtml(tituloIzq)}:</strong><br><br><br>
                Firma: _______________________<br>
                <span>${escaparHtml(nombreIzq)}</span>
            </div>
            <div style="width: 48%; border: 1px solid #e2e8f0; padding: 12px; border-radius: 4px;">
                <strong>${escaparHtml(tituloDer)}:</strong><br><br><br>
                Firma: _______________________<br>
                <span>${escaparHtml(nombreDer)}</span>
            </div>
        </div>
        <div style="margin-top: 18px; text-align: center; font-size: 10px; color: #94a3b8;">${escaparHtml(pie)}</div>
    `;
}

function renderMarcadorImagen(titulo, subtitulo, anchoPx, altoPx) {
    return `
        <div style="width: ${anchoPx}px; height: ${altoPx}px; background: #f8fafc; border: 1.5px dashed #94a3b8; border-radius: 8px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 8px; box-sizing: border-box;">
            <div style="font-size: 10.5px; font-weight: 700; color: #475569; line-height: 1.25;">${escaparHtml(titulo)}</div>
            <div style="font-size: 9px; color: #64748b; margin-top: 3px; line-height: 1.25;">${escaparHtml(subtitulo)}</div>
        </div>
    `;
}

function renderTarjetaAuthenticator({ titulo, subtitulo, badgeBg, badgeColor, qrSrc, fallbackTitulo }) {
    const bloqueQr = qrSrc
        ? `<img src="${escaparHtml(qrSrc)}" alt="${escaparHtml(titulo)}" style="width: 142px; height: 142px; object-fit: contain; display: block; margin: 0 auto; background: #ffffff; border-radius: 4px;">`
        : renderMarcadorImagen(fallbackTitulo, 'Consulte mesa de ayuda', 142, 142);

    return `
        <div style="background: #ffffff; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 10px 12px; text-align: center;">
            <div style="background: ${badgeBg}; color: ${badgeColor}; font-size: 11px; font-weight: 700; padding: 6px 8px; border-radius: 6px; margin-bottom: 10px;">
                ${escaparHtml(titulo)}
            </div>
            <div style="display: flex; justify-content: center; align-items: center;">
                ${bloqueQr}
            </div>
            <p style="margin: 8px 0 0; font-size: 10px; color: #475569;">
                ${escaparHtml(subtitulo)}
            </p>
        </div>
    `;
}

// ============================================================================
// Plantillas de página individuales
// ============================================================================

/**
 * Página 1 de Ingreso: Hoja de Bienvenida (Accesos Outlook + QR Wi-Fi + QR Authenticator)
 */
export function construirPaginaBienvenida(datos) {
    const fechaFormateada = formatearFechaActa(datos.fecha);
    const nombreCompleto = obtenerNombreColaborador(datos);
    const empresaNombre = (datos.empresaNombre || '').trim() || 'Empresa';
    const globalAuth = obtenerAuthGlobal();

    const logoSrc = datos.empresaLogo || '';
    const wifiQrSrc = datos.wifiQr || '';
    const androidQrSrc = datos.androidQr ?? globalAuth.androidQr ?? '';
    const iosQrSrc = datos.iosQr ?? globalAuth.iosQr ?? '';
    const correoLimpio = String(datos.correo || '').trim();
    const claveLimpia = String(datos.claveTemporal || '').trim();
    const tieneCorreo = correoLimpio !== '';

    const bloqueClaveTemporal = tieneCorreo
        ? `
            <div style="font-size: 9.5px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.03em; margin-bottom: 4px;">
                CLAVE TEMPORAL DE PRIMER INGRESO
            </div>
            <div style="background: #ffffff; border: 1.5px solid #93c5fd; border-radius: 6px; padding: 5px 10px; font-family: 'Courier New', Courier, monospace; font-size: 13.5px; font-weight: 700; color: #1e40af; word-break: break-all;">
                ${escaparHtml(claveLimpia || 'N/A')}
            </div>
        `
        : `
            <div style="font-size: 9.5px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.03em; margin-bottom: 4px;">
                ESTADO DE CUENTA CORPORATIVA
            </div>
            <div style="background: #ffffff; border: 1.5px solid #e2e8f0; border-radius: 6px; padding: 5px 10px; font-size: 12px; color: #64748b;">
                Sin correo corporativo asignado
            </div>
        `;

    const bloqueAvisoOutlook = tieneCorreo
        ? `
                <!-- 3. Mensaje instructivo destacado (Outlook + cambio obligatorio de clave) -->
                <div style="background: #fffbeb; border: 1.5px solid #f59e0b; border-left: 9px solid #f59e0b; border-radius: 10px; padding: 12px 16px; margin-bottom: 16px;">
                    <div style="font-size: 11.5px; font-weight: 700; color: #92400e; margin-bottom: 4px;">
                        IMPORTANTE: PRIMER INICIO DE SESIÓN EN OUTLOOK
                    </div>
                    <p style="margin: 0; font-size: 11px; color: #78350f; line-height: 1.42;">
                        Para activar su cuenta corporativa, ingrese a Microsoft Outlook (web o aplicación de escritorio) utilizando su correo y la clave temporal indicada arriba. Por políticas de seguridad, deberá cambiar esta clave obligatoriamente al iniciar sesión por primera vez.
                    </p>
                </div>
        `
        : '';

    const bloqueLogo = logoSrc
        ? `<img src="${escaparHtml(logoSrc)}" alt="Logo de ${escaparHtml(empresaNombre)}" style="max-width: 210px; max-height: 70px; object-fit: contain; display: block;">`
        : renderMarcadorImagen('Logo no disponible', empresaNombre, 195, 68);

    const bloqueWifiQr = wifiQrSrc
        ? `<img src="${escaparHtml(wifiQrSrc)}" alt="QR Wi-Fi ${escaparHtml(empresaNombre)}" style="width: 142px; height: 142px; object-fit: contain; display: block; background: #ffffff; border-radius: 4px;">`
        : renderMarcadorImagen('QR Wi-Fi no disponible', 'Solicite soporte a TI', 142, 142);

    const tarjetaAndroid = renderTarjetaAuthenticator({
        titulo: 'QR Authenticator — Android',
        subtitulo: 'Descargue Microsoft Authenticator en Google Play',
        badgeBg: '#dcfce7',
        badgeColor: '#15803d',
        qrSrc: androidQrSrc,
        fallbackTitulo: 'QR Android no disponible'
    });

    const tarjetaIos = renderTarjetaAuthenticator({
        titulo: 'QR Authenticator — iOS',
        subtitulo: 'Descargue Microsoft Authenticator en App Store',
        badgeBg: '#f1f5f9',
        badgeColor: '#1e293b',
        qrSrc: iosQrSrc,
        fallbackTitulo: 'QR iOS no disponible'
    });

    return `
        <div class="acta-hoja acta-bienvenida" style="font-family: Arial, 'Helvetica Neue', sans-serif; max-width: 750px; margin: 0 auto; color: #0f172a; background: #ffffff; overflow: hidden;">
            <!-- Barra superior de acento -->
            <div style="height: 18px; background: #0f172a;"></div>
            <div style="height: 5px; background: #1d4ed8;"></div>

            <div style="padding: 18px 26px 16px;">
                <!-- 1. Encabezado: Bienvenido/a + Logo de la empresa -->
                <div style="display: flex; justify-content: space-between; align-items: center; gap: 16px; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 12px; margin-bottom: 14px;">
                    <div style="flex: 1; min-width: 0;">
                        <h2 style="margin: 0; font-size: 26px; font-weight: 700; color: #0f172a; line-height: 1.15;">¡Bienvenido/a!</h2>
                        <p style="margin: 5px 0 0; font-size: 12.5px; color: #475569; line-height: 1.3;">Guía de incorporación y accesos · ${escaparHtml(empresaNombre)}</p>
                    </div>
                    <div style="width: 215px; height: 72px; display: flex; align-items: center; justify-content: flex-end; flex-shrink: 0;">
                        ${bloqueLogo}
                    </div>
                </div>

                <!-- 2. Tarjeta de datos del colaborador -->
                <div style="background: #f8fafc; border: 1.5px solid #cbd5e1; border-left: 8px solid #1d4ed8; border-radius: 10px; padding: 14px 18px; margin-bottom: 14px;">
                    <div style="font-size: 12px; font-weight: 700; color: #0f172a; letter-spacing: 0.02em; margin-bottom: 10px;">
                        DATOS DE ACCESO CORPORATIVO
                    </div>

                    <table style="width: 100%; border-collapse: collapse; table-layout: fixed;">
                        <tr>
                            <td style="width: 56%; vertical-align: top; padding: 0 14px 10px 0;">
                                <div style="font-size: 9.5px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.03em; margin-bottom: 3px;">
                                    NOMBRE Y APELLIDO
                                </div>
                                <div style="font-size: 14px; font-weight: 700; color: #0f172a; word-break: break-word;">
                                    ${escaparHtml(nombreCompleto)}
                                </div>
                            </td>
                            <td style="width: 44%; vertical-align: top; padding: 0 0 10px 0;">
                                <div style="font-size: 9.5px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.03em; margin-bottom: 3px;">
                                    EMPRESA
                                </div>
                                <div style="font-size: 14px; font-weight: 700; color: #0f172a; word-break: break-word;">
                                    ${escaparHtml(empresaNombre)}
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td style="vertical-align: top; padding: 0 14px 0 0;">
                                <div style="font-size: 9.5px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.03em; margin-bottom: 3px;">
                                    CORREO ELECTRÓNICO CORPORATIVO
                                </div>
                                <div style="font-size: 12.5px; color: ${tieneCorreo ? '#0f172a' : '#64748b'}; ${tieneCorreo ? '' : 'font-style: italic;'} word-break: break-all;">
                                    ${escaparHtml(tieneCorreo ? correoLimpio : 'No asignado')}
                                </div>
                            </td>
                            <td style="vertical-align: top; padding: 0;">
                                ${bloqueClaveTemporal}
                            </td>
                        </tr>
                    </table>
                </div>

                ${bloqueAvisoOutlook}

                <!-- 4. Sección de códigos QR (Wi-Fi + Authenticator Android / iOS) -->
                <div style="margin-bottom: 10px;">
                    <div style="font-size: 13px; font-weight: 700; color: #0f172a; margin-bottom: 3px;">
                        CONECTIVIDAD Y VERIFICACIÓN EN DOS PASOS (MFA)
                    </div>
                    <p style="margin: 0; font-size: 10.5px; color: #64748b; line-height: 1.35;">
                        Escanee los siguientes códigos QR desde su teléfono móvil para conectarse al Wi-Fi corporativo y configurar Microsoft Authenticator.
                    </p>
                </div>

                <!-- 4A. Tarjeta Wi-Fi corporativo -->
                <div style="background: #ffffff; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 12px 16px; display: flex; align-items: center; gap: 18px; margin-bottom: 12px;">
                    <div style="flex-shrink: 0;">
                        ${bloqueWifiQr}
                    </div>
                    <div style="flex: 1; min-width: 0;">
                        <div style="display: inline-block; background: #eff6ff; color: #1d4ed8; font-size: 9.5px; font-weight: 700; padding: 4px 8px; border-radius: 5px; letter-spacing: 0.02em; margin-bottom: 6px;">
                            RED INALÁMBRICA CORPORATIVA
                        </div>
                        <div style="font-size: 15px; font-weight: 700; color: #0f172a; margin-bottom: 5px;">
                            Wi-Fi · ${escaparHtml(empresaNombre)}
                        </div>
                        <p style="margin: 0; font-size: 11px; color: #475569; line-height: 1.45;">
                            Apunte la cámara de su dispositivo móvil al código QR de la izquierda para conectarse automáticamente a la red Wi-Fi asignada a su empresa. Este acceso es exclusivo para colaboradores autorizados.
                        </p>
                    </div>
                </div>

                <!-- 4B. Dos tarjetas paralelas Authenticator (Android e iOS) -->
                <table style="width: 100%; border-collapse: separate; border-spacing: 0; table-layout: fixed;">
                    <tr>
                        <td style="width: 50%; vertical-align: top; padding-right: 7px;">
                            ${tarjetaAndroid}
                        </td>
                        <td style="width: 50%; vertical-align: top; padding-left: 7px;">
                            ${tarjetaIos}
                        </td>
                    </tr>
                </table>

                <!-- 5. Pie de página -->
                <div style="border-top: 1px solid #e2e8f0; margin-top: 14px; padding-top: 8px; display: flex; justify-content: space-between; align-items: center; gap: 12px; font-size: 9.5px; color: #64748b;">
                    <span>Documento confidencial de incorporación · ${escaparHtml(empresaNombre)}</span>
                    <span>Emitido: ${escaparHtml(fechaFormateada)}</span>
                </div>
            </div>
        </div>
    `;
}

/**
 * Página 2 de Ingreso: Acta de Entrega de Equipos
 */
export function construirPaginaEntregaEquipos(datos) {
    const fechaFormateada = formatearFechaActa(datos.fecha);
    const nombreCompleto = obtenerNombreColaborador(datos);
    const responsableTi = (datos.responsableTi || '').trim() || 'Sistema IT';
    const equiposValidos = filtrarEquiposValidos(datos.equipos);

    const filasEquipos = equiposValidos.length > 0
        ? equiposValidos.map((eq) => `
            <tr>
                <td style="border: 1px solid #cbd5e1; padding: 6px;">${escaparHtml(eq.tipo || '-')}</td>
                <td style="border: 1px solid #cbd5e1; padding: 6px;">${escaparHtml(eq.marca || '-')}</td>
                <td style="border: 1px solid #cbd5e1; padding: 6px;">${escaparHtml(eq.modelo || '-')}</td>
                <td style="border: 1px solid #cbd5e1; padding: 6px;">${escaparHtml(eq.serie || '-')}</td>
            </tr>
        `).join('')
        : `<tr><td colspan="4" style="border: 1px solid #cbd5e1; padding: 10px; text-align: center; color: #64748b; font-style: italic;">Sin equipos detallados aún</td></tr>`;

    return `
        <div class="acta-hoja" style="font-family: Arial, sans-serif; padding: 24px; max-width: 750px; margin: 0 auto; color: #1e293b; background: #ffffff;">
            ${renderEncabezadoCorporativo({
                empresaNombre: datos.empresaNombre,
                empresaLogo: datos.empresaLogo,
                titulo: 'Acta de Entrega de Equipos',
                fechaFormateada,
                codigoActa: datos.codigoActa || ''
            })}
            ${renderTablaDatosColaborador({
                nombreCompleto,
                supervisor: datos.supervisor,
                cedula: datos.cedula,
                empresaNombre: datos.empresaNombre,
                sede: datos.sede,
                cargo: datos.cargo,
                etiquetaExtra: 'Correo',
                valorExtra: datos.correo,
                marginBottom: '12px'
            })}

            <div style="background: #f1f5f9; padding: 6px 10px; font-weight: bold; font-size: 0.9rem; color: #0f314c;">Equipos Asignados</div>
            <table style="width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 0.82rem;">
                <thead>
                    <tr style="background: #e2e8f0;">
                        <th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">TIPO</th>
                        <th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">MARCA</th>
                        <th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">MODELO</th>
                        <th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">SERIE</th>
                    </tr>
                </thead>
                <tbody>
                    ${filasEquipos}
                </tbody>
            </table>

            ${renderBloqueObservaciones(datos.observaciones, 'Observaciones', 'margin-top: 12px;')}

            <div style="margin-top: 16px; text-align: justify; font-size: 0.78rem; color: #475569; line-height: 1.4;">
                <p style="margin-bottom: 6px;">Certifico que los elementos detallados me han sido entregados en perfectas condiciones para cumplir mis tareas. Asumo la responsabilidad del cuidado del activo y me comprometo al uso correcto de las herramientas corporativas.</p>
                <p style="margin: 0;">Asumo el compromiso de devolver los activos cuando me sean requeridos en las mismas condiciones recibidas, responsabilizándome por daños o pérdida.</p>
            </div>

            ${renderBloqueFirmas({
                tituloIzq: 'Recibe',
                nombreIzq: nombreCompleto,
                tituloDer: 'Entrega TI',
                nombreDer: responsableTi
            })}
        </div>
    `;
}

// ============================================================================
// Constructores compuestos (Ingreso / Egreso / Documento completo)
// ============================================================================

export function construirPaginasIngresoDetalladas(datos) {
    const paginas = [];
    if (datos.incluirBienvenida) {
        paginas.push({ id: 'bienvenida', etiqueta: 'Hoja de Bienvenida', html: construirPaginaBienvenida(datos) });
    }
    if (datos.incluirEquipos) {
        paginas.push({ id: 'equipos', etiqueta: 'Acta de Entrega de Equipos', html: construirPaginaEntregaEquipos(datos) });
    }
    return paginas;
}

export function construirPaginasIngreso(datos) {
    return construirPaginasIngresoDetalladas(datos).map((p) => p.html);
}

export function construirPaginasEgreso(datos) {
    if (!datos.incluirCuenta && !datos.incluirEquipos) {
        return [];
    }

    const fechaFormateada = formatearFechaActa(datos.fecha);
    const nombreCompleto = obtenerNombreColaborador(datos);
    const responsableTi = (datos.responsableTi || '').trim() || 'Sistema IT';
    const equiposValidos = filtrarEquiposValidos(datos.equipos);
    const motivoFinal = datos.motivoEgreso === 'Otro' && datos.motivoEgresoOtro?.trim()
        ? datos.motivoEgresoOtro.trim()
        : (datos.motivoEgreso || 'No especificado');

    const seccionAccesos = datos.incluirCuenta ? `
        <div style="margin-bottom: 14px;">
            <div style="background: #f1f5f9; padding: 6px 10px; font-weight: bold; font-size: 0.9rem; color: #0f314c;">Baja y Revocación de Accesos Corporativos</div>
            <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 4px; padding: 10px 12px; margin-top: 6px; font-size: 0.83rem;">
                <p style="margin: 4px 0;"><strong>Cuenta corporativa a desactivar / revocar:</strong> <code style="background:#fee2e2; padding:2px 6px; border-radius:4px;">${escaparHtml(datos.correo || 'N/A')}</code></p>
                <p style="margin: 4px 0;"><strong>Estado de revocación de credenciales y red WiFi:</strong> ${datos.accesosRevocados ? 'Confirmado / Revocado en sistemas corporativos' : 'Pendiente de ejecución por TI'}</p>
            </div>
        </div>
    ` : '';

    const filasEquipos = equiposValidos.length > 0
        ? equiposValidos.map((eq) => `
            <tr>
                <td style="border: 1px solid #cbd5e1; padding: 6px;">${escaparHtml(eq.tipo || '-')}</td>
                <td style="border: 1px solid #cbd5e1; padding: 6px;">${escaparHtml(eq.marca || '-')}</td>
                <td style="border: 1px solid #cbd5e1; padding: 6px;">${escaparHtml(eq.modelo || '-')}</td>
                <td style="border: 1px solid #cbd5e1; padding: 6px;">${escaparHtml(eq.serie || '-')}</td>
                <td style="border: 1px solid #cbd5e1; padding: 6px;">${escaparHtml(eq.condicion || 'Buen estado')}</td>
            </tr>
        `).join('')
        : `<tr><td colspan="5" style="border: 1px solid #cbd5e1; padding: 10px; text-align: center; color: #64748b; font-style: italic;">Sin equipos detallados para devolución</td></tr>`;

    const seccionEquipos = datos.incluirEquipos ? `
        <div style="margin-bottom: 14px;">
            <div style="background: #f1f5f9; padding: 6px 10px; font-weight: bold; font-size: 0.9rem; color: #0f314c;">Equipos Devueltos</div>
            <table style="width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 0.82rem;">
                <thead>
                    <tr style="background: #e2e8f0;">
                        <th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">TIPO</th>
                        <th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">MARCA</th>
                        <th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">MODELO</th>
                        <th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">SERIE</th>
                        <th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">CONDICIÓN</th>
                    </tr>
                </thead>
                <tbody>
                    ${filasEquipos}
                </tbody>
            </table>
        </div>
    ` : '';

    const esDevolucionParcial = Boolean(datos.devolucionParcial);
    const tituloDoc = esDevolucionParcial
        ? 'Acta de Devolución / Recambio de Activos'
        : 'Acta de Egreso y Devolución de Activos';
    const etiquetaMotivo = esDevolucionParcial ? 'Motivo de Devolución' : 'Motivo de Egreso';
    const etiquetaObs = esDevolucionParcial ? 'Observaciones de recepción / devolución' : 'Observaciones de recepción / egreso';
    const clausulaLegal = esDevolucionParcial
        ? `<p style="margin-bottom: 6px;">Por medio de la presente se deja constancia de la entrega y recepción de los activos tecnológicos detallados anteriormente, correspondientes a un proceso de devolución o recambio de equipo de un colaborador activo.</p>
           <p style="margin: 0;">Ambas partes verifican el estado físico descrito de los equipos recibidos y confirman el cierre de la custodia sobre los activos aquí indicados, manteniendo vigentes las credenciales corporativas del colaborador.</p>`
        : `<p style="margin-bottom: 6px;">Por medio de la presente se deja constancia de la entrega y recepción de los activos tecnológicos y/o cierre de accesos corporativos detallados anteriormente, correspondientes al proceso de egreso del colaborador.</p>
           <p style="margin: 0;">Ambas partes verifican el estado descrito de los equipos recibidos y confirman la finalización de la custodia asignada por el departamento de Tecnología de la Información.</p>`;

    const paginaEgreso = `
        <div class="acta-hoja" style="font-family: Arial, sans-serif; padding: 24px; max-width: 750px; margin: 0 auto; color: #1e293b; background: #ffffff;">
            ${renderEncabezadoCorporativo({
                empresaNombre: datos.empresaNombre,
                empresaLogo: datos.empresaLogo,
                titulo: tituloDoc,
                fechaFormateada,
                codigoActa: datos.codigoActa || ''
            })}
            ${renderTablaDatosColaborador({
                nombreCompleto,
                supervisor: datos.supervisor,
                cedula: datos.cedula,
                empresaNombre: datos.empresaNombre,
                sede: datos.sede,
                cargo: datos.cargo,
                etiquetaExtra: etiquetaMotivo,
                valorExtra: motivoFinal,
                marginBottom: '14px'
            })}

            ${seccionAccesos}
            ${seccionEquipos}

            ${renderBloqueObservaciones(datos.observaciones, etiquetaObs, 'margin-top: 10px; margin-bottom: 12px;')}

            <div style="margin-top: 14px; text-align: justify; font-size: 0.78rem; color: #475569; line-height: 1.4;">
                ${clausulaLegal}
            </div>

            ${renderBloqueFirmas({
                tituloIzq: 'Entrega (Colaborador)',
                nombreIzq: nombreCompleto,
                tituloDer: 'Recibe TI',
                nombreDer: responsableTi
            })}
        </div>
    `;

    return [paginaEgreso];
}

export function construirPaginasCambio(datos) {
    const devueltos = Array.isArray(datos.equiposDevolver)
        ? datos.equiposDevolver
        : (Array.isArray(datos.equiposCambioDevolver) ? datos.equiposCambioDevolver.filter((eq) => eq.seleccionado) : []);
    const entregados = filtrarEquiposValidos(
        Array.isArray(datos.equiposEntregar)
            ? datos.equiposEntregar
            : (Array.isArray(datos.equiposCambioEntregar) ? datos.equiposCambioEntregar : [])
    );

    if (devueltos.length === 0 && entregados.length === 0) {
        return [];
    }

    const fechaFormateada = formatearFechaActa(datos.fecha);
    const nombreCompleto = obtenerNombreColaborador(datos);
    const responsableTi = (datos.responsableTi || '').trim() || 'Sistema IT';
    const motivoFinal = datos.motivoCambio === 'Otro' && datos.motivoCambioOtro?.trim()
        ? datos.motivoCambioOtro.trim()
        : (datos.motivoCambio || datos.motivoEgreso || 'Cambio / Movimiento de activos');

    const seccionDevueltos = devueltos.length > 0 ? `
        <div style="margin-bottom: 14px;">
            <div style="background: #fef2f2; border-left: 4px solid #e11d48; padding: 6px 10px; font-weight: bold; font-size: 0.9rem; color: #881337;">Equipos Devueltos</div>
            <table style="width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 0.82rem;">
                <thead>
                    <tr style="background: #e2e8f0;">
                        <th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">TIPO</th>
                        <th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">MARCA</th>
                        <th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">MODELO</th>
                        <th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">SERIE</th>
                        <th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">CONDICIÓN</th>
                    </tr>
                </thead>
                <tbody>
                    ${devueltos.map((eq) => `
                        <tr>
                            <td style="border: 1px solid #cbd5e1; padding: 6px;">${escaparHtml(eq.tipo || '-')}</td>
                            <td style="border: 1px solid #cbd5e1; padding: 6px;">${escaparHtml(eq.marca || '-')}</td>
                            <td style="border: 1px solid #cbd5e1; padding: 6px;">${escaparHtml(eq.modelo || '-')}</td>
                            <td style="border: 1px solid #cbd5e1; padding: 6px;">${escaparHtml(eq.serie || '-')}</td>
                            <td style="border: 1px solid #cbd5e1; padding: 6px;">${escaparHtml(eq.condicion || 'Buen estado')}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
    ` : '';

    const seccionEntregados = entregados.length > 0 ? `
        <div style="margin-bottom: 14px;">
            <div style="background: #ecfdf5; border-left: 4px solid #059669; padding: 6px 10px; font-weight: bold; font-size: 0.9rem; color: #065f46;">Equipos Entregados / Asignados</div>
            <table style="width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 0.82rem;">
                <thead>
                    <tr style="background: #e2e8f0;">
                        <th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">TIPO</th>
                        <th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">MARCA</th>
                        <th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">MODELO</th>
                        <th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">SERIE</th>
                    </tr>
                </thead>
                <tbody>
                    ${entregados.map((eq) => `
                        <tr>
                            <td style="border: 1px solid #cbd5e1; padding: 6px;">${escaparHtml(eq.tipo || '-')}</td>
                            <td style="border: 1px solid #cbd5e1; padding: 6px;">${escaparHtml(eq.marca || '-')}</td>
                            <td style="border: 1px solid #cbd5e1; padding: 6px;">${escaparHtml(eq.modelo || '-')}</td>
                            <td style="border: 1px solid #cbd5e1; padding: 6px;">${escaparHtml(eq.serie || '-')}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
    ` : '';

    let clausulaLegal = '';
    if (devueltos.length > 0 && entregados.length > 0) {
        clausulaLegal = `
            <p style="margin-bottom: 6px;">Por medio de la presente se deja constancia de la devolución de los activos retirados y la entrega en custodia de los nuevos equipos detallados anteriormente, manteniendo al colaborador activo y vigentes sus accesos corporativos.</p>
            <p style="margin: 0;">Ambas partes verifican el estado físico descrito de los equipos devueltos y recibidos, asumiendo el colaborador la responsabilidad del cuidado, uso correcto y devolución futura de los activos asignados.</p>
        `;
    } else if (devueltos.length > 0) {
        clausulaLegal = `
            <p style="margin-bottom: 6px;">Por medio de la presente se deja constancia de la devolución y recepción de los activos tecnológicos detallados anteriormente, correspondientes a un movimiento de equipo de un colaborador activo.</p>
            <p style="margin: 0;">Ambas partes verifican el estado físico descrito de los equipos recibidos y confirman el cierre de la custodia sobre los activos aquí indicados, manteniendo vigentes las credenciales corporativas del colaborador.</p>
        `;
    } else {
        clausulaLegal = `
            <p style="margin-bottom: 6px;">Certifico que los activos tecnológicos adicionales detallados anteriormente me han sido entregados en perfectas condiciones para cumplir mis funciones, manteniendo vigentes mis asignaciones previas y accesos corporativos.</p>
            <p style="margin: 0;">Asumo la responsabilidad del cuidado, uso adecuado y devolución de los equipos recibidos cuando me sean requeridos por el departamento de Tecnología de la Información.</p>
        `;
    }

    const paginaCambio = `
        <div class="acta-hoja" style="font-family: Arial, sans-serif; padding: 24px; max-width: 750px; margin: 0 auto; color: #1e293b; background: #ffffff;">
            ${renderEncabezadoCorporativo({
                empresaNombre: datos.empresaNombre,
                empresaLogo: datos.empresaLogo,
                titulo: 'Acta de Cambio / Movimiento de Activos',
                fechaFormateada,
                codigoActa: datos.codigoActa || ''
            })}
            ${renderTablaDatosColaborador({
                nombreCompleto,
                supervisor: datos.supervisor,
                cedula: datos.cedula,
                empresaNombre: datos.empresaNombre,
                sede: datos.sede,
                cargo: datos.cargo,
                etiquetaExtra: 'Motivo del Cambio',
                valorExtra: motivoFinal,
                marginBottom: '14px'
            })}

            ${seccionDevueltos}
            ${seccionEntregados}

            ${renderBloqueObservaciones(datos.observaciones, 'Observaciones del cambio', 'margin-top: 10px; margin-bottom: 12px;')}

            <div style="margin-top: 14px; text-align: justify; font-size: 0.78rem; color: #475569; line-height: 1.4;">
                ${clausulaLegal}
            </div>

            ${renderBloqueFirmas({
                tituloIzq: 'Colaborador',
                nombreIzq: nombreCompleto,
                tituloDer: 'Responsable TI',
                nombreDer: responsableTi
            })}
        </div>
    `;

    return [paginaCambio];
}

export function construirPaginasActaDetalladas(datos) {
    if (datos.tipoActa === 'cambio') {
        return construirPaginasCambio(datos).map((html) => ({
            id: 'cambio',
            etiqueta: 'Acta de Cambio',
            html
        }));
    }
    if (datos.tipoActa === 'egreso') {
        const etq = datos.devolucionParcial ? 'Acta de Devolución' : 'Acta de Egreso';
        return construirPaginasEgreso(datos).map((html) => ({
            id: 'egreso',
            etiqueta: etq,
            html
        }));
    }
    return construirPaginasIngresoDetalladas(datos);
}

export function construirPaginasActa(datos) {
    return construirPaginasActaDetalladas(datos).map((p) => p.html);
}

export function construirHtmlActaParaExportacion(datos) {
    const paginas = construirPaginasActa(datos);
    return paginas.join('<div class="acta-page-break" style="page-break-before: always; break-before: page;"></div>');
}
