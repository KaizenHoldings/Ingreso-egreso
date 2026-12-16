# Manual de Usuario — Generador de Actas IT (`egreso-ing`)

> **Sistema de Gestión de Ingresos, Egresos, Devoluciones, Inventario de Hardware y Trazabilidad Corporativa**  
> **URL de acceso local:** `http://localhost:8080/egreso-ing/`  
> **Base de datos:** MySQL / MariaDB (`egreso_ing_db`) · **Versión del manual:** 1.0 (Diciembre 2026)

---

## Tabla de Contenido

1. [Introducción y Alcance del Aplicativo](#1-introducción-y-alcance-del-aplicativo)
   - [1.1 Arquitectura funcional y módulos](#11-arquitectura-funcional-y-módulos)
   - [1.2 Barra superior de navegación y estados](#12-barra-superior-de-navegación-y-estados)
   - [1.3 Filosofía Poka-Yoke (a prueba de errores)](#13-filosofía-poka-yoke-a-prueba-de-errores)
   - [1.4 Mapa completo de Casos de Uso](#14-mapa-completo-de-casos-de-uso)
2. [Módulo 1: Generar Acta — Flujos de Ingreso](#2-módulo-1-generar-acta--flujos-de-ingreso)
   - [CU-01: Acta de Ingreso de un Nuevo Colaborador (Persona)](#cu-01-acta-de-ingreso-de-un-nuevo-colaborador-persona)
   - [CU-02: Acta de Entrega a un Área o Departamento](#cu-02-acta-de-entrega-a-un-área-o-departamento)
   - [CU-03: Entrega de Equipo Adicional a un Colaborador Activo Existente](#cu-03-entrega-de-equipo-adicional-a-un-colaborador-activo-existente)
   - [CU-04: Reingreso de un Ex-Colaborador (Estado Egresado)](#cu-04-reingreso-de-un-ex-colaborador-estado-egresado)
   - [CU-05: Emisión Parcial de Ingreso (Solo Bienvenida o Solo Entrega)](#cu-05-emisión-parcial-de-ingreso-solo-bienvenida-o-solo-entrega)
3. [Módulo 1: Generar Acta — Flujos de Egreso y Devolución](#3-módulo-1-generar-acta--flujos-de-egreso-y-devolución)
   - [CU-06: Acta de Egreso Definitivo (Baja de Accesos y Devolución de Equipos)](#cu-06-acta-de-egreso-definitivo-baja-de-accesos-y-devolución-de-equipos)
   - [CU-07: Devolución Parcial o Recambio de Equipo (Colaborador sigue Activo)](#cu-07-devolución-parcial-o-recambio-de-equipo-colaborador-sigue-activo)
   - [CU-08: Egreso de Colaborador sin Equipos (Egreso Rápido sin PDF o Baja de Accesos)](#cu-08-egreso-de-colaborador-sin-equipos-egreso-rápido-sin-pdf-o-baja-de-accesos)
   - [CU-09: Egreso en Modo Excepcional Manual (Colaborador no registrado en BD)](#cu-09-egreso-en-modo-excepcional-manual-colaborador-no-registrado-en-bd)
4. [Módulo 2: Historial de Actas Emitidas](#4-módulo-2-historial-de-actas-emitidas)
   - [CU-10: Búsqueda, Filtrado y Paginación del Historial](#cu-10-búsqueda-filtrado-y-paginación-del-historial)
   - [CU-11: Visualización Inmutable y Re-descarga de PDF](#cu-11-visualización-inmutable-y-re-descarga-de-pdf)
   - [CU-12: Anulación Auditable de Actas (Poka-Yoke)](#cu-12-anulación-auditable-de-actas-poka-yoke)
   - [CU-13: Exportación del Historial a Excel (.xlsx)](#cu-13-exportación-del-historial-a-excel-xlsx)
5. [Módulo 3: Inventario y Colaboradores](#5-módulo-3-inventario-y-colaboradores)
   - [5.1 Panel de indicadores (KPIs en tiempo real)](#51-panel-de-indicadores-kpis-en-tiempo-real)
   - [Submódulo A — Equipos (Hardware)](#submódulo-a--equipos-hardware)
     - [CU-14: Consulta, Filtrado por Estado y Búsqueda de Equipos](#cu-14-consulta-filtrado-por-estado-y-búsqueda-de-equipos)
     - [CU-15: Registro y Edición de Equipos en Inventario](#cu-15-registro-y-edición-de-equipos-en-inventario)
     - [CU-16: Eliminación Segura de Equipos sin Historial](#cu-16-eliminación-segura-de-equipos-sin-historial)
     - [CU-17: Consulta de Trazabilidad Completa de un Equipo (Traza)](#cu-17-consulta-de-trazabilidad-completa-de-un-equipo-traza)
     - [CU-18: Exportación de Inventario y Trazabilidad a Excel (.xlsx)](#cu-18-exportación-de-inventario-y-trazabilidad-a-excel-xlsx)
   - [Submódulo B — Colaboradores](#submódulo-b--colaboradores)
     - [CU-19: Consulta y Filtrado de Colaboradores](#cu-19-consulta-y-filtrado-de-colaboradores)
     - [CU-20: Trazabilidad de Activos por Colaborador (Traza)](#cu-20-trazabilidad-de-activos-por-colaborador-traza)
     - [CU-21: Edición de Datos del Colaborador](#cu-21-edición-de-datos-del-colaborador)
     - [CU-22: Entrega de Equipo Adicional desde Inventario (+ Equipo)](#cu-22-entrega-de-equipo-adicional-desde-inventario--equipo)
     - [CU-23: Cambio / Reemplazo Atómico de Equipo (Cambio)](#cu-23-cambio--reemplazo-atómico-de-equipo-cambio)
     - [CU-24: Egreso Directo y Egreso Rápido desde Colaboradores (Egreso)](#cu-24-egreso-directo-y-egreso-rápido-desde-colaboradores-egreso)
     - [CU-25: Eliminación Segura de Colaboradores sin Movimientos](#cu-25-eliminación-segura-de-colaboradores-sin-movimientos)
     - [CU-26: Exportación de Colaboradores y Equipos Asignados a Excel (.xlsx)](#cu-26-exportación-de-colaboradores-y-equipos-asignados-a-excel-xlsx)
6. [Módulo 4: Configuración del Sistema](#6-módulo-4-configuración-del-sistema)
   - [CU-27: Gestión de Empresas, Logos, Dominios y QR Wi-Fi](#cu-27-gestión-de-empresas-logos-dominios-y-qr-wi-fi)
   - [CU-28: Gestión de Sedes y Ubicaciones](#cu-28-gestión-de-sedes-y-ubicaciones)
   - [CU-29: Gestión de Responsables TI (Firmantes)](#cu-29-gestión-de-responsables-ti-firmantes)
   - [CU-30: QRs Globales de Microsoft Authenticator y Pie de Página](#cu-30-qrs-globales-de-microsoft-authenticator-y-pie-de-página)
   - [CU-31: Administración de Catálogos Dinámicos](#cu-31-administración-de-catálogos-dinámicos)
7. [Anexo Técnico: Reglas de Validación, Estados y Controles Poka-Yoke](#7-anexo-técnico-reglas-de-validación-estados-y-controles-poka-yoke)
   - [7.1 Reglas de validación del formulario](#71-reglas-de-validación-del-formulario)
   - [7.2 Transición automática de estado del hardware al devolver](#72-transición-automática-de-estado-del-hardware-al-devolver)
   - [7.3 Matriz de seguridad, auditoría y protección de datos](#73-matriz-de-seguridad-auditoría-y-protección-de-datos)
   - [7.4 Preguntas frecuentes y solución de problemas](#74-preguntas-frecuentes-y-solución-de-problemas)

---

## 1. Introducción y Alcance del Aplicativo

**Actas IT (`egreso-ing`)** es una aplicación web diseñada para el departamento de Tecnología de la Información (TI) que centraliza el ciclo de vida completo de los activos tecnológicos y los colaboradores de las distintas empresas del grupo corporativo:

- **Emisión estandarizada de documentos PDF e imprimibles**: Hojas de Bienvenida (credenciales temporales, instructivo de primer ingreso a Outlook, QR Wi-Fi por empresa y QR de Microsoft Authenticator Android/iOS), Actas de Entrega de Equipos, Actas de Egreso y Revocación de Accesos, y Actas de Devolución / Recambio.
- **Control transaccional de inventario en MySQL**: cada acta emitida actualiza automáticamente el estado de los equipos (`disponible`, `asignado`, `en_reparacion`, `baja`), registra la asignación histórica y actualiza el estado del colaborador (`activo` o `egresado`).
- **Trazabilidad bidireccional (Equipo ↔ Colaborador)**: permite conocer por cuántas "manos" ha pasado un activo, qué incidencias de daño o desgaste registró cada custodio y qué actas sustentaron cada movimiento.
- **Reportería real a Excel (`.xlsx`)**: generación nativa de libros Excel multi-hoja respetando los filtros activos en pantalla.

### 1.1 Arquitectura funcional y módulos

```mermaid
flowchart LR
    A["Generar Acta"] -->|Emite ING / EGR| B["Base de Datos MySQL"]
    A -->|Descarga / Imprime| P["PDF Carta (1-2 páginas)"]
    B --> C["Historial de Actas"]
    B --> D["Inventario (Equipos y Colaboradores)"]
    E["Configuración (Empresas, Logos, QRs, Sedes, TI, Catálogos)"] --> A
    E --> D
    D -->|"+ Equipo / Cambio / Egreso"| A
    C -->|Exportar| X1["Historial_Actas_IT.xlsx"]
    D -->|Exportar| X2["Inventario_Equipos.xlsx / Colaboradores.xlsx"]
```

### 1.2 Barra superior de navegación y estados

En la parte superior fija de todas las pantallas se encuentran:

| Elemento | Descripción |
|---|---|
| **Actas IT** + Indicador **`MySQL`** | Muestra el estado de conectividad con el servidor de base de datos. Si aparece en verde con punto pulsante (`MySQL`), el sistema opera conectado; si se muestra en rojo (`Sin conexión BD`), verifique que Apache y MySQL estén iniciados en XAMPP. |
| **Generar Acta** | Vista principal para crear Actas de Ingreso, Entregas adicionales, Devoluciones parciales y Actas de Egreso. |
| **Historial** + Contador | Acceso al archivo inmutable de todas las actas emitidas y anuladas. El número indica el total de actas registradas. |
| **Inventario** | Panel con indicadores KPI, maestro de Equipos (Hardware) y directorio de Colaboradores con trazabilidad y acciones rápidas. |
| **Configuración** | Administración de Empresas/Logos/QR Wi-Fi, Sedes, Responsables TI, QRs globales MFA y Catálogos. |
| **Reiniciar** *(solo en Generar Acta)* | Restablece el formulario actual a sus valores iniciales. Si existen datos escritos sin guardar, solicita confirmación Poka-Yoke antes de limpiar. |

### 1.3 Filosofía Poka-Yoke (a prueba de errores)

El aplicativo implementa controles preventivos tanto en pantalla (frontend) como en base de datos (transacciones PHP/MySQL con bloqueo `FOR UPDATE`):

- **Cero pérdida accidental de trabajo**: advierte antes de cerrar la pestaña del navegador (`beforeunload`), cambiar entre Ingreso y Egreso o pulsar **Reiniciar** cuando hay datos sin guardar.
- **Identidad protegida**: al cargar un colaborador desde BD, su nombre, apellido, tipo y cédula quedan bloqueados (`Identidad verificada desde BD`) para evitar errores de tipeo o duplicados.
- **Anti-duplicación y anti-robo de stock**: impide asignar un equipo que ya esté asignado a otro colaborador, en reparación o dado de baja; además bloquea los datos técnicos (tipo, marca, modelo, serial) de equipos seleccionados del stock.
- **Auditoría inmutable**: las actas emitidas **nunca se eliminan**; solo pueden **anularse** registrando un motivo obligatorio y confirmando el código exacto del acta.
- **Privacidad de contraseñas**: la **clave temporal de primer ingreso** aparece en la Hoja de Bienvenida impresa/PDF pero **jamás se almacena en MySQL** ni en el historial.

### 1.4 Mapa completo de Casos de Uso

| Código | Módulo | Caso de Uso |
|---|---|---|
| **CU-01** | Generar Acta (Ingreso) | Emitir Acta de Ingreso completa para un nuevo colaborador (Persona) |
| **CU-02** | Generar Acta (Ingreso) | Emitir Acta de Entrega para un Área o Departamento |
| **CU-03** | Generar Acta (Ingreso) | Entregar equipo adicional a un colaborador activo existente |
| **CU-04** | Generar Acta (Ingreso) | Registrar reingreso de un ex-colaborador (egresado) |
| **CU-05** | Generar Acta (Ingreso) | Emitir documento parcial (solo Hoja de Bienvenida o solo Acta de Entrega) |
| **CU-06** | Generar Acta (Egreso) | Emitir Acta de Egreso definitivo (baja de accesos + devolución de equipos) |
| **CU-07** | Generar Acta (Egreso) | Registrar devolución parcial o recambio de equipo (colaborador sigue activo) |
| **CU-08** | Generar Acta (Egreso) | Egresar colaborador sin equipos (Egreso rápido sin PDF o solo Baja de Accesos) |
| **CU-09** | Generar Acta (Egreso) | Emitir egreso en modo excepcional manual (colaborador no existente en BD) |
| **CU-10** | Historial | Buscar, filtrar por empresa/tipo y paginar actas emitidas |
| **CU-11** | Historial | Visualizar documento histórico (snapshot inmutable) y re-descargar PDF |
| **CU-12** | Historial | Anular un acta emitida con motivo obligatorio y liberación de stock |
| **CU-13** | Historial | Exportar historial filtrado a Excel (`.xlsx`) |
| **CU-14** | Inventario (Equipos) | Consultar, buscar y filtrar equipos por estado, manos e incidencias |
| **CU-15** | Inventario (Equipos) | Registrar un nuevo equipo en stock o editar un equipo existente |
| **CU-16** | Inventario (Equipos) | Eliminar de forma segura un equipo sin historial de custodia |
| **CU-17** | Inventario (Equipos) | Consultar la trazabilidad cronológica completa ("Traza") de un equipo |
| **CU-18** | Inventario (Equipos) | Exportar inventario y trazabilidad de custodia a Excel (2 hojas `.xlsx`) |
| **CU-19** | Inventario (Colaboradores) | Consultar, buscar y filtrar colaboradores activos y egresados |
| **CU-20** | Inventario (Colaboradores) | Consultar trazabilidad de activos asignados y devueltos por colaborador |
| **CU-21** | Inventario (Colaboradores) | Editar datos de un colaborador (cargo, supervisor, empresa, sede, correo, estado) |
| **CU-22** | Inventario (Colaboradores) | Iniciar entrega de equipo adicional en 1 clic (`+ Equipo`) |
| **CU-23** | Inventario (Colaboradores) | Ejecutar Cambio / Reemplazo atómico de equipo (`Cambio`, 2 actas en 1 paso) |
| **CU-24** | Inventario (Colaboradores) | Ejecutar Egreso directo o Egreso rápido desde la tabla (`Egreso`) |
| **CU-25** | Inventario (Colaboradores) | Eliminar colaborador sin historial ni movimientos |
| **CU-26** | Inventario (Colaboradores) | Exportar colaboradores y equipos asignados a Excel (2 hojas `.xlsx`) |
| **CU-27** | Configuración | Administrar Empresas, Logos (H/V), Dominios, QR Wi-Fi y Paraguas de Inventario |
| **CU-28** | Configuración | Administrar Sedes y Ubicaciones (globales o por empresa) |
| **CU-29** | Configuración | Administrar Responsables TI (firmantes autorizados) |
| **CU-30** | Configuración | Configurar QRs Globales de Microsoft Authenticator (Android/iOS) y pie de página |
| **CU-31** | Configuración | Personalizar Catálogos dinámicos (Tipos de equipo, Motivos, Condiciones) |

---

## 2. Módulo 1: Generar Acta — Flujos de Ingreso

Al abrir el aplicativo, el módulo **Generar Acta** inicia automáticamente en modo **Acta de Ingreso** (acento azul). En la parte superior encontrará el selector de modo (`Acta de Ingreso` / `Acta de Egreso`) y los enlaces rápidos de navegación del formulario (`01 Empresa`, `02 Colaborador`, `03 Accesos`, `04 Equipos`).

![Vista inicial de Generar Acta en modo Ingreso](./screenshots/01_ingreso_formulario.png)
*Figura 1: Pantalla inicial de **Generar Acta — Acta de Ingreso**, mostrando barra superior, buscador de colaborador, sección 01 (Datos Corporativos con indicadores de activos cargados) y sección 02 (Datos del Colaborador).*

---

### CU-01: Acta de Ingreso de un Nuevo Colaborador (Persona)

**Objetivo:** Registrar el ingreso de una persona nueva a la empresa, generar su Hoja de Bienvenida con credenciales y códigos QR, y emitir su Acta de Entrega de Equipos actualizando automáticamente el inventario en MySQL.

**Pasos detallados:**

1. **Verificar si el colaborador ya existe (opcional pero recomendado):**
   - Utilice el recuadro superior **Buscar colaborador en base de datos (o crear nuevo)**. Puede escribir nombre, cédula o correo, o pulsar **Ver todos** para desplegar la lista completa.
   - Si el colaborador **no aparece**, pulse el botón inferior del desplegable **`Crear colaborador nuevo desde cero en el formulario`** (o simplemente continúe llenando la sección 02). Si había escrito un nombre o una cédula en el buscador, el sistema los pre-completa automáticamente en los campos correspondientes.

![Buscador de colaboradores desplegado en modo Ingreso](./screenshots/02_ingreso_buscador_dropdown.png)
*Figura 2: Desplegable del buscador de colaboradores mostrando coincidencias con sus badges de estado (`Sin equipos`, `1 equipo`, `2 equipos`, etc.).*

![Opción para crear colaborador nuevo desde el buscador](./screenshots/02b_ingreso_buscador_footer.png)
*Figura 3: Pie fijo del buscador en modo Ingreso con acceso directo para crear un colaborador nuevo desde cero.*

2. **Completar Sección `01` — Datos Corporativos y Emisión:**
   - **Empresa emisora `*`**: seleccione la empresa correspondiente (ej. `GLOBAL ISELA FOODS`, `KAIZEN CASA DE BOLSA`, `KAIZEN FINANCIAL GROUP`, `KAIZEN HOLDINGS`, `SOCADO`). *Nota: las empresas marcadas como "Paraguas de inventario" no aparecen aquí.*
   - Verifique la píldora de **ACTIVOS** en la esquina superior derecha de la tarjeta: muestra en miniatura el logo activo y cuatro puntos indicadores (`Logo H/V`, `Wi-Fi`, `Android`, `iOS`). Un punto verde confirma que la imagen está lista; un punto gris/ámbar advierte que falta configurarla (puede acceder con el botón **Configurar**).
   - **Sede / Ubicación**: se filtra automáticamente según la empresa elegida (mostrando las sedes de esa empresa más las sedes globales) y selecciona la sede predeterminada.
   - **Fecha del acta `*`**: por defecto la fecha actual (se permite seleccionar cualquier fecha calendario válida de su preferencia, sin límite de rango).
   - **Responsable TI (Firma)**: selecciona automáticamente al firmante predeterminado de TI (puede cambiarse por otro miembro activo).

3. **Completar Sección `02` — Datos del Colaborador:**
   - **Tipo**: deje seleccionado `Persona`.
   - **Nombre `*`** y **Apellido `*`**: ingrese los nombres y apellidos del colaborador. Al escribirlos, el sistema sugiere automáticamente el correo corporativo en la sección `03` siguiendo el patrón `primera_letra_nombre + primer_apellido @ dominio_empresa` (por ejemplo, `Carlos Mendoza` → `cmendoza@corp-inveca.com`).
   - **Cédula / C.I. `*`**: seleccione el prefijo (`V-` o `E-`) e ingrese únicamente dígitos numéricos (entre 6 y 10 dígitos; el campo elimina letras o símbolos automáticamente).
     - *Detección Poka-Yoke*: si la cédula ingresada ya existe en MySQL, aparecerá un aviso informativo con el botón **Cargar sus datos** para evitar duplicar al colaborador.
   - **Cargo**: puesto de trabajo del colaborador.
   - **Supervisor directo (de BD)**: haga clic o escriba para buscar un empleado activo en la base de datos y selecciónelo de la lista. Aparecerá como una etiqueta (chip) que puede quitar con la `×`. *(Control Poka-Yoke: no permite texto libre sin elegir un empleado real, ni elegirse a sí mismo como supervisor).*

4. **Completar Sección `03` — Hoja de Bienvenida y Accesos Corporativos:**
   - Mantenga encendido el interruptor **Incluir Hoja de Bienvenida**.
   - **Correo corporativo**: verifique el correo auto-sugerido o edítelo manualmente (la etiqueta cambiará a `(personalizado)`). Si el dominio escrito no coincide con el dominio de la empresa seleccionada, al guardar el sistema mostrará un aviso de confirmación antes de emitir el acta.
   - **Clave temporal de primer ingreso**: ingrese la contraseña temporal (mínimo 4 caracteres). Puede ocultarla o mostrarla con el ícono de ojo. **Importante:** por seguridad, esta clave se imprime/descarga en el PDF del momento pero **nunca se guarda en MySQL**.

5. **Completar Sección `04` — Equipos a Entregar (Hardware) y Observaciones:**
   - Mantenga encendido el interruptor **Incluir Acta de Entrega**.
   - Tiene dos formas de agregar equipos (hasta un máximo de **15 equipos por acta**):
     - **Opción A — Desde inventario disponible (Recomendado):** pulse **Seleccionar del inventario** para abrir el selector de stock libre. Filtre por serial, marca o modelo y haga clic en el activo deseado. El equipo se añade con un ícono de candado (`#1 🔒`) y sus campos técnicos bloqueados para proteger el maestro de inventario.
     - **Opción B — Registrar un equipo nuevo:** complete directamente la fila de equipo o pulse **+ Nuevo equipo** para añadir otra fila. Seleccione **Tipo**, escriba **Marca**, **Modelo** y **Serial** (el serial se convierte automáticamente a mayúsculas sin espacios). Para equipos serializables (`Laptop`, `Desktop`, `Mini PC / NUC`, `All in One`, `Monitor`, `iPad / Tablet`, `Teléfono Corporativo`), Marca, Modelo y Serial son obligatorios; para periféricos simples basta indicar Marca o Modelo.
   - Puede retirar cualquier fila con el botón de papelera.
   - **Observaciones (opcional):** añada notas sobre cargadores, morrales, mouse o accesorios entregados.

![Secciones 03 Accesos, 04 Equipos y barra de acciones inferior](./screenshots/03_ingreso_accesos_equipos.png)
*Figura 4: Secciones **03. Hoja de Bienvenida y Accesos Corporativos**, **04. Equipos a Entregar (Hardware)** y la barra de acciones principal con resumen dinámico en tiempo real.*

![Selector de equipos disponibles en inventario](./screenshots/03b_ingreso_stock_picker.png)
*Figura 5: Desplegable **Seleccionar del inventario** con filtro instantáneo sobre los equipos en estado `Disponible` en MySQL.*

6. **Previsualizar, Guardar y Exportar:**
   - Pulse **Vista Previa** para generar las hojas del documento debajo del formulario **sin guardar todavía en BD**. Aparecerá la barra de vista previa con navegación rápida por páginas (`1 Hoja de Bienvenida`, `2 Acta de Entrega de Equipos`) y los botones **Editar**, **Imprimir** y **Descargar PDF**.
   - Pulse **Guardar Acta** para persistir la transacción en MySQL (crea/actualiza el colaborador, asigna los equipos y genera el código correlativo único `ING-AAAA-XXXX`, visible en una insignia verde `Guardada · ING-...`).
   - Pulse **Guardar y Descargar PDF** para ejecutar el guardado transaccional (si aún no estaba guardada) y descargar automáticamente el archivo PDF tamaño Carta (`Acta_Ingreso_Nombre_Fecha.pdf`).
   - Si realiza cualquier modificación posterior al guardado, la insignia `Guardada` se oculta automáticamente indicando que hay nuevos cambios pendientes.

![Vista Previa Página 1: Hoja de Bienvenida superior](./screenshots/04a_preview_ingreso_bienvenida_superior.png)
*Figura 6: Vista Previa activa — barra de herramientas, navegación por páginas y mitad superior de la **Página 1 · Hoja de Bienvenida** (encabezado, logo corporativo y tarjeta de credenciales).*

![Vista Previa Página 1: Hoja de Bienvenida con códigos QR](./screenshots/04b_preview_ingreso_bienvenida_qrs.png)
*Figura 7: Mitad inferior de la **Página 1 · Hoja de Bienvenida** con instrucciones de primer inicio de sesión en Outlook, tarjeta QR de Wi-Fi corporativo y tarjetas QR de Microsoft Authenticator (Android e iOS).*

![Vista Previa Página 2: Acta de Entrega de Equipos encabezado](./screenshots/05a_preview_ingreso_entrega_encabezado.png)
*Figura 8: **Página 2 · Acta de Entrega de Equipos** — encabezado corporativo, tabla de datos del colaborador y tabla de equipos asignados.*

![Vista Previa Página 2: Acta de Entrega observaciones y firmas](./screenshots/05b_preview_ingreso_entrega_firmas.png)
*Figura 9: **Página 2 · Acta de Entrega de Equipos** — bloque de observaciones, cláusula de responsabilidad, recuadros de firma (`Recibe` / `Entrega TI`) y pie de página corporativo.*

---

### CU-02: Acta de Entrega a un Área o Departamento

**Objetivo:** Asignar equipos de uso compartido a un área física o departamento (por ejemplo, *Sala de Juntas*, *Recepción*, *Almacén*) en lugar de a una persona individual.

**Pasos:**
1. En la sección `02. Datos del Colaborador`, cambie el selector **Tipo** de `Persona` a **`Área / Departamento`**.
2. El formulario ocultará automáticamente los campos **Apellido**, **Cédula / C.I.**, **Cargo** y **Supervisor directo**, y renombrará el campo principal a **Nombre del área `*`**.
3. Ingrese el nombre del departamento/área (por ejemplo, `Recepción Torre Principal`).
4. Si el área no requiere cuenta de correo ni hoja de bienvenida, apague el interruptor **Incluir Hoja de Bienvenida** en la sección `03`.
5. Seleccione o registre los equipos en la sección `04` y pulse **Guardar y Descargar PDF** o **Guardar Acta**.

---

### CU-03: Entrega de Equipo Adicional a un Colaborador Activo Existente

**Objetivo:** Asignar uno o más equipos adicionales a un empleado que ya está activo en la base de datos, conservando intactos los equipos que ya tiene en custodia.

**Formas de iniciar este flujo:**
- **Desde Generar Acta (Ingreso):** busque al colaborador en el buscador superior (o pulse el botón **`Sin equipos`** para filtrar rápidamente a los colaboradores activos que aún no tienen hardware asignado) y selecciónelo.
- **Por detección automática de cédula:** si escribe la cédula de un empleado ya registrado en la sección `02`, aparecerá el aviso *"Cédula ya registrada... ¿Cargar sus datos para entrega adicional?"*; pulse **Cargar sus datos**.
- **Desde Inventario → Colaboradores:** pulse el botón azul **`+ Equipo`** en la fila del colaborador (ver [CU-22](#cu-22-entrega-de-equipo-adicional-desde-inventario--equipo)).

**Comportamiento automático del sistema:**
- Se bloquea la identidad (`Identidad verificada desde BD`) para evitar duplicados.
- Si ya posee equipos en custodia, se muestra un banner azul listando los activos que conserva actualmente.
- El interruptor **Incluir Hoja de Bienvenida** se desactiva automáticamente (ya que el colaborador ya tiene credenciales), dejando activa solo la sección de entrega de equipos. Si necesita re-emitir la Hoja de Bienvenida, puede volver a encenderlo en 1 clic.
- La barra inferior indica **`Entrega adicional · Entrega · N equipo(s)`**.
- Para desvincular y crear una persona nueva, pulse **Cambiar / Crear nuevo** en el banner superior.

---

### CU-04: Reingreso de un Ex-Colaborador (Estado Egresado)

**Objetivo:** Reactivar a una persona que egresó anteriormente sin perder su historial de actas ni crear un registro duplicado.

**Pasos:**
1. En modo **Acta de Ingreso**, busque al ex-colaborador en el buscador superior (aparecerá con la etiqueta ámbar **`Egresado · Reingreso`**) o escriba su cédula en la sección `02` y acepte cargarlo.
2. El banner superior informará: *"Reingreso desde BD: ... · Se reactivará al guardar el acta"*.
3. A diferencia de una entrega adicional, el sistema mantiene **activada** la **Hoja de Bienvenida** para entregar nuevas credenciales temporales de acceso.
4. Agregue los equipos correspondientes (si aplica) y pulse **Guardar Acta** o **Guardar y Descargar PDF**.
5. Al guardarse, MySQL cambia automáticamente el estado del colaborador de `egresado` a `activo` y limpia su `fecha_egreso`.

---

### CU-05: Emisión Parcial de Ingreso (Solo Bienvenida o Solo Entrega)

**Objetivo:** Generar únicamente una de las dos páginas del Acta de Ingreso según la necesidad operativa.

- **Solo Hoja de Bienvenida (sin hardware):** mantenga encendido **Incluir Hoja de Bienvenida** (sección `03`) y apague **Incluir Acta de Entrega** (sección `04`). Se generará un PDF de 1 página con credenciales y QRs.
- **Solo Acta de Entrega de Equipos (sin credenciales):** apague **Incluir Hoja de Bienvenida** (sección `03`) y mantenga encendido **Incluir Acta de Entrega** (sección `04`). Se generará un PDF de 1 página con la tabla de activos y firmas.
- *Regla de validación:* si ambas secciones se apagan simultáneamente, la barra de resumen advertirá *"Activa al menos una sección"* y el sistema impedirá emitir un acta vacía.

---

## 3. Módulo 1: Generar Acta — Flujos de Egreso y Devolución

Para pasar al módulo de salidas, haga clic en la pestaña **`Acta de Egreso`** en la barra de modo superior (la interfaz cambia a acento rojo/vino para distinguir visualmente el modo de egreso y evitar errores de operación).

> **Protección Poka-Yoke al cambiar de modo:** si había escrito datos sin guardar en el formulario de Ingreso, el sistema intercepta el cambio con un modal de confirmación para evitar pérdidas accidentales.

![Modal Poka-Yoke al cambiar de modo con datos sin guardar](./screenshots/06_modal_poka_yoke_cambio_modo.png)
*Figura 10: Modal de confirmación Poka-Yoke que protege los datos sin guardar antes de cambiar entre Acta de Ingreso y Acta de Egreso.*

![Vista inicial de Acta de Egreso](./screenshots/07_egreso_inicial.png)
*Figura 11: Pantalla inicial de **Acta de Egreso**, con el selector `Egreso definitivo` vs. `Devolución / Cambio (sigue activo)` y el buscador de colaboradores activos.*

---

### CU-06: Acta de Egreso Definitivo (Baja de Accesos y Devolución de Equipos)

**Objetivo:** Registrar la desvinculación definitiva de un colaborador, documentar la revocación de sus accesos corporativos/Wi-Fi, recibir sus equipos verificando su estado físico y actualizar su estado a `Egresado` en MySQL.

**Pasos detallados:**

1. Asegúrese de que esté seleccionado **`Egreso definitivo`** en el selector superior derecho del buscador.
2. **Buscar y cargar al colaborador activo:**
   - Escriba el nombre, cédula o correo en el buscador, o haga clic en **`Ver activos`** y seleccione a la persona.
   - Al seleccionarlo, el sistema carga automáticamente: empresa, sede, identidad bloqueada (`Identidad verificada desde BD`), cargo, supervisor, correo corporativo y **todos los equipos que tiene actualmente en custodia**.

![Colaborador cargado en Acta de Egreso](./screenshots/08a_egreso_colab_cargado.png)
*Figura 12: Banner verde de confirmación al cargar un colaborador activo con sus 2 equipos en custodia y sus datos corporativos precargados.*

![Identidad verificada y motivo de egreso](./screenshots/08b_egreso_identidad_motivo.png)
*Figura 13: Tarjeta **02. Datos del Colaborador** con campos de identidad protegidos (`Identidad verificada desde BD`) y selector de **Motivo de egreso**.*

3. **Seleccionar el Motivo de egreso:**
   - Elija el motivo en la lista desplegable (`Retiro voluntario`, `Finalización de contrato`, `Cambio de cargo / área`, `Desvinculación`, `Préstamo finalizado` u `Otro`).
   - Si elige **`Otro`**, aparecerá el campo obligatorio **Especificar motivo de egreso `*`**.

4. **Verificar Sección `03` — Baja y Revocación de Accesos:**
   - Mantenga activo el interruptor **Incluir revocación de accesos**.
   - Confirme el correo corporativo a desactivar y el interruptor **Confirmar revocación de credenciales corporativas y acceso Wi-Fi** (si se deja apagado, el documento indicará *"Pendiente de ejecución por TI"*).

5. **Inspeccionar Sección `04` — Equipos Devueltos (Hardware):**
   - Cada activo asignado aparece con sus datos técnicos bloqueados (`#1 🔒`, `#2 🔒`) y un selector editable de **`Condición`**:
     - **`Buen estado`**: el equipo regresa automáticamente a estado **`Disponible`** en stock.
     - **`Con detalles de uso`**: el equipo regresa a **`Disponible`**, pero queda registrada una **incidencia** en su trazabilidad.
     - **`Dañado`**: el equipo pasa automáticamente a estado **`En reparación`** y suma una incidencia.
     - **`No devuelto`**: el equipo pasa automáticamente a estado **`Baja`** y suma una incidencia.

![Secciones 03 Baja de Accesos y 04 Equipos Devueltos en Egreso](./screenshots/08c_egreso_baja_accesos_equipos.png)
*Figura 14: Secciones **03. Baja y Revocación de Accesos** y **04. Equipos Devueltos (Hardware)** con el listado de activos vinculados al inventario y el selector de condición física.*

6. **Control Poka-Yoke de Incidencias (Observaciones obligatorias):**
   - Si al menos un equipo se marca con una condición distinta a `Buen estado` (por ejemplo, `Dañado`, `Con detalles de uso` o `No devuelto`), la fila se resalta en rojo y el recuadro de observaciones se transforma en **`Observaciones de incidencia *`** resaltado en ámbar, exigiendo un texto descriptivo de **mínimo 10 caracteres** antes de permitir previsualizar o guardar.

![Control Poka-Yoke al marcar un equipo como Dañado](./screenshots/09_egreso_incidencia_pokayoke.png)
*Figura 15: Al seleccionar condición `Dañado`, la fila del equipo se marca en rojo y el campo **Observaciones de incidencia** se vuelve obligatorio (mínimo 10 caracteres).*

7. **Control Poka-Yoke de Equipos Pendientes:**
   - Si utiliza el ícono de papelera para excluir uno de los equipos asignados pero permanece en modo **Egreso definitivo**, al intentar guardar el sistema mostrará una alerta advirtiendo cuántos equipos quedarían sin devolver a nombre del colaborador, permitiéndole cancelar o cambiar a *Devolución / Cambio*.
   - Además, el sistema valida en el servidor que la fecha de egreso **no sea anterior** a la fecha de asignación de ninguno de los equipos devueltos.

8. **Previsualizar, Guardar y Descargar PDF:**
   - Pulse **Vista Previa** para revisar el documento completo en 1 página (`Acta de Egreso y Devolución de Activos`).
   - Pulse **Guardar Acta** o **Guardar y Descargar PDF** para generar el código correlativo `EGR-AAAA-XXXX`, cerrar las asignaciones activas, actualizar el inventario y marcar al colaborador como **`Egresado`**.

![Vista Previa del Acta de Egreso](./screenshots/10_preview_egreso.png)
*Figura 16: Vista Previa del **Acta de Egreso y Devolución de Activos**, mostrando baja de accesos, tabla de equipos devueltos con condición (`Dañado` / `Buen estado`), observaciones de recepción, cláusula legal y firmas.*

---

### CU-07: Devolución Parcial o Recambio de Equipo (Colaborador sigue Activo)

**Objetivo:** Recibir la devolución de uno o varios equipos de un empleado que **continúa trabajando activamente** en la empresa (por ejemplo, devolución de préstamo o recambio de laptop), sin dar de baja sus accesos ni egresarlo.

**Pasos:**
1. En **Acta de Egreso**, cargue al colaborador activo desde el buscador.
2. En la esquina superior derecha del buscador, haga clic en **`Devolución / Cambio (sigue activo)`**.
3. **Cambios automáticos en la pantalla:**
   - Se oculta completamente la sección `03. Baja y Revocación de Accesos` (las credenciales permanecen vigentes).
   - El motivo de egreso se ajusta automáticamente a *Cambio de cargo / área* o *Préstamo finalizado* (editable).
   - El título del documento generado cambia a **`Acta de Devolución / Recambio de Activos`**, con cláusula legal específica que confirma que las credenciales siguen activas.
4. Si el colaborador tiene varios equipos y solo devuelve uno, excluya con la papelera los equipos que conservará en su poder.
5. Seleccione la condición física del equipo devuelto (y complete observaciones si hubo novedad) y pulse **Guardar Acta** o **Guardar y Descargar PDF**.
6. **Atajo en 1 clic para entregar el reemplazo:** una vez guardada la devolución parcial, aparecerá automáticamente en la barra inferior el botón verde **`Entregar reemplazo`**. Al pulsarlo, el sistema lo lleva directamente a **Acta de Ingreso** con el mismo colaborador ya cargado y posicionado en la sección de equipos para entregarle el nuevo activo.

> **Tip:** Si desea realizar devolución + entrega del reemplazo en **una sola operación atómica**, también puede usar el modal **`Cambio`** desde *Inventario → Colaboradores* (ver [CU-23](#cu-23-cambio--reemplazo-atómico-de-equipo-cambio)).

![Modo Devolución / Cambio manteniendo al colaborador activo](./screenshots/11_egreso_devolucion_parcial.png)
*Figura 17: Selector **`Devolución / Cambio (sigue activo)`** activado: el colaborador no será egresado y sus accesos corporativos se mantienen intactos.*

---

### CU-08: Egreso de Colaborador sin Equipos (Egreso Rápido sin PDF o Baja de Accesos)

**Objetivo:** Dar de baja de forma ágil a un colaborador activo que tiene **0 equipos en custodia** (ya sea porque nunca recibió equipos o porque ya los devolvió todos anteriormente).

**Comportamiento automático al cargar un colaborador con 0 equipos en Egreso:**
- El botón `Devolución / Cambio (sigue activo)` se deshabilita automáticamente.
- La sección `04. Equipos Devueltos` se apaga automáticamente y queda activa solo `03. Baja y Revocación de Accesos`.
- En el banner verde del colaborador cargado aparece el botón **`Egreso rápido (sin acta)`**.

**Dos opciones disponibles:**
- **Opción A — Egreso rápido (sin emitir PDF):** pulse **`Egreso rápido (sin acta)`**, confirme la fecha de egreso en el modal Poka-Yoke y el colaborador pasará inmediatamente a estado `Egresado`.
- **Opción B — Emitir constancia formal PDF de Baja de Accesos:** mantenga activa la sección `03`, verifique el motivo de egreso y la revocación de accesos, y pulse **Guardar y Descargar PDF**. Se emitirá el acta `EGR-AAAA-XXXX` y el colaborador quedará marcado como `Egresado`.

---

### CU-09: Egreso en Modo Excepcional Manual (Colaborador no registrado en BD)

**Objetivo:** Permitir emitir un Acta de Egreso excepcional para una persona o equipo legado que nunca fue cargado previamente en la base de datos.

**Pasos:**
1. En **Acta de Egreso**, sin seleccionar a nadie del buscador, active el interruptor inferior **`Modo excepcional: el colaborador no existe en BD (llenar manualmente)`**.
2. Complete manualmente los datos de Empresa, Sede, Colaborador, Baja de accesos y/o Equipos devueltos.
3. Guarde y descargue el PDF. El sistema registrará al colaborador en BD en estado `egresado` junto con su acta histórica.

---

## 4. Módulo 2: Historial de Actas Emitidas

El módulo **Historial** centraliza todas las actas generadas en el sistema (tanto `ING-AAAA-XXXX` como `EGR-AAAA-XXXX`, emitidas y anuladas) a partir de su *snapshot* inmutable almacenado en MySQL.

![Vista del módulo Historial de Actas Emitidas](./screenshots/12_historial_vista.png)
*Figura 18: Pantalla del **Historial de Actas Emitidas** con barra de búsqueda, filtro por empresa, píldoras de tipo (`Todas`, `Ingresos`, `Egresos`) y botón **Exportar Excel (.xlsx)**.*

---

### CU-10: Búsqueda, Filtrado y Paginación del Historial

**Cómo consultar actas registradas:**
- **Buscador de texto:** filtre en tiempo real por código de acta (ej. `ING-2026-0001`), nombre/apellido del colaborador, cédula, correo corporativo o empresa.
- **Filtro por empresa:** seleccione una empresa específica en el desplegable `Todas las empresas`.
- **Píldoras de tipo:** alterne entre **`Todas`**, **`Ingresos`** y **`Egresos`**.
- **Paginación:** cuando existen más de 10 registros, la barra inferior permite cambiar de página y ajustar la cantidad de registros por página.

---

### CU-11: Visualización Inmutable y Re-descarga de PDF

Cada fila del historial ofrece acciones directas en la columna **Acciones**:
- **`Ver` (ícono de ojo):** abre un modal amplio reconstruyendo exactamente el documento original tal como fue emitido (incluyendo logos, datos del colaborador, tabla de equipos, observaciones y firmas). Si el acta fue anulada, muestra un cintillo superior en rojo con el motivo de anulación. Desde el mismo modal puede pulsar **`Descargar PDF`**.
- **Botón rojo de PDF (ícono `fa-file-pdf`):** descarga directamente el PDF del acta histórica sin necesidad de abrir la vista previa.
- *Seguridad:* si el acta original incluyó Hoja de Bienvenida, el campo de clave temporal se muestra como `N/A` en el historial porque las contraseñas nunca se persisten en base de datos.

---

### CU-12: Anulación Auditable de Actas (Poka-Yoke)

**Regla de auditoría:** Por integridad histórica, el sistema bloquea la eliminación física de actas emitidas. Si un acta fue emitida por error, debe **anularse**.

**Pasos:**
1. En la fila del acta emitida, haga clic en el botón **`Anular`**.
2. Se abrirá un **modal de doble confirmación Poka-Yoke**:
   - **Motivo obligatorio `*`**: explique claramente la razón de la anulación (mínimo **10 caracteres**).
   - **Confirmación textual exacta `*`**: escriba exactamente el código del acta (por ejemplo, `ING-2026-0014`) para habilitar el botón **Anular acta**.
3. Al confirmar:
   - El acta permanece en el historial con la etiqueta **`Anulada`** y el motivo visible (la fila se atenúa visualmente y desaparece el botón *Anular*).
   - **Liberación automática de stock:** si el acta anulada era un **Acta de Ingreso** con asignaciones todavía activas, el sistema cierra esas asignaciones (marcando condición `'Anulación de acta'`) y devuelve automáticamente los equipos a estado **`Disponible`** en inventario, informando cuántos equipos fueron liberados.

---

### CU-13: Exportación del Historial a Excel (`.xlsx`)

1. Aplique opcionalmente los filtros deseados (texto, empresa y/o tipo de acta).
2. Haga clic en el botón verde **`Exportar Excel (.xlsx)`**.
3. El navegador descargará el archivo `Historial_Actas_IT_AAAA-MM-DD.xlsx` con la hoja **`Historial Actas`** que incluye: *Código, Tipo, Estado, Fecha, Colaborador, Cédula, Correo, Empresa, Sede, Responsable TI, Motivo Egreso, Equipos, Observaciones y Motivo Anulación*.

---

## 5. Módulo 3: Inventario y Colaboradores

El módulo **Inventario** brinda visibilidad completa en tiempo real del parque tecnológico y del personal registrado, con acceso directo a la trazabilidad y a flujos operativos diarios.

### 5.1 Panel de indicadores (KPIs en tiempo real)

En la cabecera de **Inventario** se muestran 4 tarjetas actualizadas desde MySQL:
1. **Colaboradores activos**: cantidad total de personas/áreas con estado `activo`.
2. **Equipos disponibles**: unidades libres en stock listas para asignar.
3. **Equipos asignados**: unidades actualmente en custodia de colaboradores activos.
4. **Actas registradas**: contador histórico de actas en base de datos.

---

### Submódulo A — Equipos (Hardware)

![Vista de Inventario — Submódulo Equipos](./screenshots/13_inventario_equipos.png)
*Figura 19: Vista **Inventario → Equipos (Hardware)** mostrando los 4 KPIs, barra de búsqueda, filtros por estado, badges de trazabilidad (`1 mano`, `Sin incidencias`) y botones de acción.*

---

#### CU-14: Consulta, Filtrado por Estado y Búsqueda de Equipos

- **Búsqueda multi-término:** escriba en la barra superior cualquier combinación de serial, marca, modelo, tipo, empresa, notas o nombre/cédula del custodio actual.
- **Filtros por estado:** seleccione entre **`Todos`**, **`Disponibles`**, **`Asignados`**, **`En reparación`** y **`Baja`**.
- **Columna `TRAZA / USO`:** resume de un vistazo la historia de cada equipo mediante etiquetas:
  - `Nuevo / 0 manos`: equipo nunca asignado.
  - `N mano(s)`: cantidad total de asignaciones históricas del equipo.
  - `Sin incidencias` (verde) vs. `N incidencia(s)` (rojo/ámbar): indica si el activo ha presentado daños, detalles de uso o no devolución.
  - `Revisar` (etiqueta de lupa): aparece automáticamente si las notas del equipo contienen la marca `[REVISAR]`.

---

#### CU-15: Registro y Edición de Equipos en Inventario

**Registrar un equipo nuevo en stock:**
1. Haga clic en el botón azul **`+ Registrar equipo`**.
2. Complete en el modal:
   - **Tipo de equipo**, **Estado** (`Disponible en stock`, `En reparación` o `Baja / Desincorporado`) y **Condición física**.
   - **Marca `*`**, **Modelo `*`** y **Serial `*`** (se normaliza automáticamente a mayúsculas sin espacios).
   - **Empresa propietaria**: en este catálogo **sí aparecen las empresas "Paraguas de inventario"** (por ejemplo, `CONSULTORA TMS, C.A.`), permitiendo registrar la propiedad real del stock aunque el equipo luego sea asignado a colaboradores de otra empresa del grupo.
   - **Sede de ubicación** y **Notas / Especificaciones** (opcional, ej. RAM, SSD, observaciones técnicas).
3. Pulse **`Guardar equipo`**.

![Modal Registrar equipo en inventario](./screenshots/15_modal_registrar_equipo.png)
*Figura 20: Modal **Registrar equipo en inventario** con selección de tipo, estado, condición física, datos técnicos, empresa propietaria (incluyendo paraguas de inventario) y sede.*

**Editar un equipo existente (y controles Poka-Yoke):**
1. Pulse el ícono de lápiz (`✎`) en la fila del equipo.
2. **Protección cuando el equipo está `Asignado`:**
   - Aparece un aviso amarillo indicando el nombre del custodio actual.
   - El campo **Estado** queda **bloqueado** (`Asignado (gestionado por actas)`), impidiendo liberar el equipo manualmente sin emitir un Acta de Egreso o un Cambio.
   - Si el equipo ya posee historial (`1+ manos`) y tiene serial, el campo **Serial** también queda bloqueado (`bloqueado por traza`) para preservar la integridad de auditoría.
3. Puede actualizar libremente marca, modelo, condición física, empresa propietaria, sede o notas y pulsar **`Guardar equipo`**.

![Modal Editar equipo asignado con bloqueo Poka-Yoke](./screenshots/16_modal_editar_equipo_asignado.png)
*Figura 21: Modal **Editar equipo** sobre un activo en estado `Asignado`, mostrando el aviso de custodia y el bloqueo Poka-Yoke en los campos **Estado** y **Serial**.*

---

#### CU-16: Eliminación Segura de Equipos sin Historial

- Solo los equipos que **nunca han sido asignados (`0 manos`)** y **no están asignados** muestran el ícono de papelera para eliminarlos definitivamente (previa confirmación Poka-Yoke).
- Los equipos con historial o asignados muestran un **candado (`🔒`)**. Si necesita retirarlos de operación, edite el equipo y cambie su estado a **`Baja / Desincorporado`** (una vez devuelto).

---

#### CU-17: Consulta de Trazabilidad Completa de un Equipo (`Traza`)

**Objetivo:** Auditar la historia completa de custodia, actas asociadas e incidencias de un activo específico.

**Pasos:**
1. En la fila de cualquier equipo, pulse el botón **`Traza`**.
2. El modal presenta tres tarjetas resumen:
   - **Ha pasado por**: total de manos y número de colaboradores distintos.
   - **Inconvenientes de uso**: contador de incidencias (en verde si es `0`, resaltado en alerta si hay daños o detalles).
   - **Estado actual** y condición física vigente.
3. Debajo se muestra el **Historial cronológico de custodia** (del custodio más reciente al más antiguo), indicando por cada custodia:
   - Nombre, cédula, cargo y empresa del custodio (con badge `En custodia actual` si está activa).
   - Fecha de entrega + código del Acta de Ingreso (`ING-...`).
   - Fecha de devolución + código del Acta de Egreso (`EGR-...`), condición al devolver y motivo de egreso.
   - Observaciones de entrega y de devolución/incidente (resaltadas si hubo incidencia).
4. **Navegación cruzada:** haga clic en **`Ver colaborador`** en cualquier tarjeta de la línea de tiempo para saltar directamente al modal de trazabilidad de ese colaborador.

![Modal Traza de Equipo](./screenshots/14_modal_traza_equipo.png)
*Figura 22: Modal **Traza del equipo** mostrando métricas de manos/incidencias, estado actual, línea de tiempo cronológica y botón de salto cruzado **Ver colaborador**.*

---

#### CU-18: Exportación de Inventario y Trazabilidad a Excel (`.xlsx`)

1. En la subpestaña **Equipos (Hardware)**, aplique opcionalmente búsqueda o filtro de estado.
2. Pulse **`Exportar Excel (.xlsx)`**.
3. Se descargará el archivo `Inventario_Equipos_AAAA-MM-DD.xlsx` con **dos hojas**:
   - **Hoja 1 — `Inventario Equipos`**: *ID, Tipo, Marca, Modelo, Serial, Estado, Condición Actual, Empresa, Sede, Custodio Actual, Cédula Custodio, Manos Históricas, Incidencias y Notas*.
   - **Hoja 2 — `Trazabilidad Custodia`**: historial completo de cada asignación de los equipos filtrados (*Serial, Equipo, Custodio, Cédula, Empresa, Fecha Entrega, Acta Ingreso, Fecha Devolución, Acta Egreso, Condición Devolución, Motivo Egreso, Estado Custodia y Observaciones*).

---

### Submódulo B — Colaboradores

Haga clic en la subpestaña **`Colaboradores`** dentro de **Inventario** para gestionar el directorio de personal y áreas.

![Vista de Inventario — Submódulo Colaboradores](./screenshots/17_inventario_colaboradores.png)
*Figura 23: Vista **Inventario → Colaboradores** mostrando filtros (`Activos`, `Egresados`, `Todos`), equipos asignados por persona, conteo histórico y barra completa de acciones rápidas (`Traza`, `Editar`, `+ Equipo`, `Cambio`, `Egreso`).*

---

#### CU-19: Consulta y Filtrado de Colaboradores

- **Filtros de estado:** alterne entre **`Activos`** (por defecto), **`Egresados`** y **`Todos`**.
- **Buscador superior:** filtre por nombre, apellido, cédula, correo corporativo, cargo o empresa.
- Cada fila muestra: nombre completo, cédula, cargo, correo corporativo, empresa/sede, etiquetas de equipos asignados actualmente, conteo de equipos históricos/incidencias, estado con fecha de ingreso o egreso, y botones de acción.

---

#### CU-20: Trazabilidad de Activos por Colaborador (`Traza`)

1. Haga clic en **`Traza`** en la fila del colaborador.
2. El modal muestra:
   - **Equipos en custodia** actuales, **Total histórico** de asignaciones y estado del colaborador, e **Inconvenientes reportados** (devoluciones con detalles o daños).
   - Línea de tiempo cronológica con cada equipo que el colaborador tiene o ha tenido, indicando cuántas manos totales tiene cada equipo, fechas y códigos de actas (`ING-...` / `EGR-...`), condición de devolución y observaciones.
3. **Navegación cruzada:** pulse **`Ver traza del equipo`** en cualquier tarjeta para saltar a la hoja de vida completa de ese hardware.

![Modal Traza de Colaborador](./screenshots/18_modal_traza_colaborador.png)
*Figura 24: Modal **Traza de activos del colaborador** mostrando equipos actuales e históricos, incidencias y enlace directo **Ver traza del equipo**.*

---

#### CU-21: Edición de Datos del Colaborador

1. Pulse el ícono de lápiz (`✎`) en la fila del colaborador.
2. Puede actualizar: **Nombre**, **Apellido**, **Cargo**, **Supervisor directo** (con caja de filtro rápido sobre empleados activos en BD), **Empresa**, **Sede** y **Correo corporativo**.
3. **Controles Poka-Yoke del modal:**
   - Si el colaborador **tiene historial** (actas o equipos históricos), su **Cédula** aparece bloqueada para preservar la trazabilidad.
   - Si posee **equipos activos en custodia**, el campo **Estado** queda bloqueado en `Activo` (mostrando aviso amarillo): para egresarlo debe utilizar el botón **`Egreso`** y registrar la devolución de activos.
   - Si **no posee equipos activos**, sí puede cambiar su estado directamente entre `Activo` y `Egresado` (con selector de fecha de egreso).
4. Pulse **`Guardar cambios`**.

![Modal Editar Colaborador](./screenshots/19_modal_editar_colaborador.png)
*Figura 25: Modal **Editar colaborador** mostrando el aviso Poka-Yoke por equipos en custodia, cédula protegida, filtro de supervisor directo y estado bloqueado.*

---

#### CU-22: Entrega de Equipo Adicional desde Inventario (`+ Equipo`)

1. En la fila de cualquier colaborador **Activo**, haga clic en **`+ Equipo`**.
2. El sistema cambia automáticamente a la vista **Generar Acta → Acta de Ingreso**, precarga la identidad bloqueada del colaborador, desactiva la Hoja de Bienvenida por defecto y desplaza la pantalla directamente a la sección **`04. Equipos a Entregar`** lista para seleccionar stock o registrar el nuevo activo.

---

#### CU-23: Cambio / Reemplazo Atómico de Equipo (`Cambio`)

**Objetivo:** Sustituir un equipo asignado a un colaborador activo por otro (por falla técnica, renovación o cambio de modelo), emitiendo **ambas actas oficiales (`EGR-...` de devolución e `ING-...` de entrega)** en una única transacción atómica, manteniendo al colaborador en estado **`Activo`**.

**Pasos:**
1. En la fila de un colaborador activo con al menos un equipo asignado, pulse el botón verde **`Cambio`**.
2. **Paso 1 — Equipo que devuelve el colaborador:**
   - Seleccione en **Equipo actual a devolver `*`** cuál de sus activos entregará.
   - Seleccione la **Condición en la que se recibe `*`** (`Buen estado`, `Con detalles de uso`, `Dañado`, `No devuelto`).
3. **Paso 2 — Nuevo equipo de reemplazo que recibe:**
   - Elija la pestaña **`Del inventario (N)`** para filtrar y seleccionar un activo disponible en stock, **o** elija **`Registrar nuevo`** para ingresar Tipo, Marca, Modelo y Serial de un equipo recién adquirido.
4. Verifique la **Fecha del cambio** y el **Responsable TI**.
5. **Observaciones:** opcional si el equipo devuelto está en `Buen estado`; **obligatorio (mín. 10 caracteres)** si se recibe con detalles de uso, dañado o no devuelto.
6. Pulse **`Confirmar cambio y emitir actas`**.
7. **Resultado automático en MySQL:**
   - Se emite el Acta de Devolución (`EGR-...`), cerrando la asignación anterior y actualizando el estado del equipo viejo según su condición (`Disponible`, `En reparación` o `Baja`).
   - Se emite el Acta de Entrega (`ING-...`) del equipo nuevo (conservando la empresa propietaria de stock si tenía una paraguas) y se crea la nueva asignación activa.
   - Ambas actas quedan disponibles inmediatamente en **Historial** para visualizar o descargar sus PDFs.

![Modal Cambio / Reemplazo atómico de equipo](./screenshots/20_modal_cambio_reemplazo.png)
*Figura 26: Modal **Cambio / Reemplazo de equipo**, estructurado en dos pasos (equipo devuelto + equipo de reemplazo desde stock o nuevo) para emitir ambas actas sin egresar al colaborador.*

---

#### CU-24: Egreso Directo y Egreso Rápido desde Colaboradores (`Egreso`)

El botón rojo **`Egreso`** en la fila de un colaborador activo adapta automáticamente su comportamiento según tenga o no equipos asignados:

- **Si el colaborador TIENE equipos en custodia:** lleva automáticamente a **Generar Acta → Acta de Egreso** con el colaborador y todos sus equipos precargados (flujo [CU-06](#cu-06-acta-de-egreso-definitivo-baja-de-accesos-y-devolución-de-equipos)).
- **Si el colaborador tiene `0` equipos en custodia:** abre el modal **Egreso rápido**:
  - Permite confirmar la **Fecha de egreso `*`** y pulsar **`Confirmar Egreso`** para marcarlo inmediatamente como `Egresado` sin emitir PDF.
  - O bien pulsar **`Emitir Acta PDF`** si desea generar el Acta formal de Baja de Accesos en el generador.

![Modal Egreso rápido para colaborador sin equipos](./screenshots/21_modal_egreso_rapido.png)
*Figura 27: Modal **Egreso rápido** para un colaborador con `0 equipos activos en custodia`, ofreciendo confirmación instantánea o salto directo a emitir Acta PDF.*

---

#### CU-25: Eliminación Segura de Colaboradores sin Movimientos

- Un colaborador solo muestra el botón de papelera (eliminar) si tiene **`0` equipos actuales, `0` equipos históricos y `0` actas emitidas** (requiere confirmación Poka-Yoke).
- Si posee cualquier historial de actas o equipos, aparece protegido con un **candado (`🔒`)**; para darlo de baja debe usar **`Egreso`**.

---

#### CU-26: Exportación de Colaboradores y Equipos Asignados a Excel (`.xlsx`)

1. En la subpestaña **Colaboradores**, aplique opcionalmente búsqueda y filtro (`Activos`, `Egresados` o `Todos`).
2. Haga clic en **`Exportar Excel (.xlsx)`**.
3. Se descargará el archivo `Colaboradores_[Estado]_IT_AAAA-MM-DD.xlsx` con **dos hojas**:
   - **Hoja 1 — `Colaboradores`**: *Tipo, Cédula, Nombre Completo, Cargo, Supervisor, Empresa, Sede, Correo Corporativo, Estado, Fecha Ingreso, Fecha Egreso, Equipos Actuales, Equipos Históricos e Incidencias*.
   - **Hoja 2 — `Equipos Asignados`**: listado detallado de cada equipo actualmente asignado a los colaboradores filtrados (*Cédula, Colaborador, Tipo, Marca, Modelo, Serial y Fecha Asignación*).

---

## 6. Módulo 4: Configuración del Sistema

El módulo **Configuración** está organizado en **5 subpestañas** que alimentan dinámicamente los selectores, logos, códigos QR y reglas del aplicativo.

---

### CU-27: Gestión de Empresas, Logos, Dominios y QR Wi-Fi

En la subpestaña **`Empresas y Logos`** se visualizan todas las empresas registradas en formato de tarjetas con vista previa de sus logos (`Horizontal`, `Vertical`) y su **`QR Wi-Fi`**.

![Configuración — Empresas, Logos y QR Wi-Fi](./screenshots/22_config_empresas.png)
*Figura 28: Panel **Configuración → Empresas y Logos**, mostrando tarjetas de empresas emisoras, dominios configurados, estado de QR Wi-Fi, vistas previas de logos y selector rápido de logo predeterminado.*

**Operaciones disponibles:**
1. **Crear nueva empresa (`+ Nueva empresa`) o editar existente (`Editar`):**
   - **Nombre en documento `*`**: razón o marca que aparecerá en los encabezados y actas.
   - **Dominio de correo**: dominio usado para auto-sugerir direcciones (ej. `corp-inveca.com`, `kaizenholdings.net`, `sococafe.com`).
   - **Interruptor `Paraguas solo de inventario`**: active esta opción cuando la empresa sea exclusivamente propietaria legal/contable de hardware (por ejemplo, `CONSULTORA TMS, C.A.`), de modo que **sí aparezca en Inventario de Equipos** como empresa propietaria, pero **no aparezca como empresa emisora** en actas ni colaboradores.
   - **Logo predeterminado para actas**: elija entre `Horizontal` o `Vertical`.
   - **Carga de imágenes (`PNG`, `JPG`, `WebP`, máx. 5 MB)**: suba el Logo Horizontal, Logo Vertical (opcional) y Código QR Wi-Fi de la empresa.
2. **Cambio rápido de logo predeterminado:** en el pie de cada tarjeta de empresa puede alternar en 1 clic entre **`Horizontal`** y **`Vertical`** (solo se habilitan las variantes que tengan imagen cargada).
3. **Desactivar / Activar empresa:** las empresas con historial o registros asociados están protegidas con **candado (`🔒`)** para no romper las actas históricas ni borrar sus logos; utilice **`Desactivar`** para ocultarlas de nuevas emisiones y **`Activar`** si desea rehabilitarlas. Solo empresas con `0` registros pueden eliminarse definitivamente.

![Modal Editar empresa](./screenshots/23_modal_editar_empresa.png)
*Figura 29: Modal **Editar empresa** con configuración de nombre, dominio de correo, modo **Paraguas solo de inventario**, variante de logo predeterminada y carga de archivos de imagen.*

---

### CU-28: Gestión de Sedes y Ubicaciones

En la subpestaña **`Sedes`**:
1. **Agregar nueva sede:** complete **Nombre de sede `*`**, **Dirección o referencia** (opcional), **Empresa asociada** (`Todas las empresas (global)` o una empresa específica), opcionalmente marque **Establecer como sede predeterminada** y pulse **`+ Agregar sede`**.
2. **Administrar sedes existentes:**
   - **`Predeterminar`** (estrella): marca la sede como selección inicial automática (`Por defecto`).
   - **`Desactivar` / `Activar`**: oculta o rehabilita sedes que ya no están en uso (la sede predeterminada está protegida).
   - **Eliminar** (papelera): disponible únicamente para sedes no predeterminadas y sin registros históricos asociados.

![Configuración — Sedes y Ubicaciones](./screenshots/24_config_sedes.png)
*Figura 30: Panel **Configuración → Sedes**, mostrando el formulario de alta rápida y la tabla paginada de ubicaciones con la sede `Caracas Campus` marcada como `Por defecto`.*

---

### CU-29: Gestión de Responsables TI (Firmantes)

En la subpestaña **`Responsables TI`** se gestiona el personal autorizado de Tecnología que figura como firmante (`Entrega TI` / `Recibe TI`) en las actas:
1. **Agregar firmante:** escriba **Nombre del firmante `*`**, **Cargo / Rol**, active si desea **Marcar como firmante predeterminado** y pulse **`+ Agregar firmante`**.
2. **Administrar firmantes:** puede marcar otro firmante como predeterminado (`Predeterminar`), desactivar/activar a quienes cambien de rol (preservando su nombre en actas pasadas) o eliminar únicamente a firmantes que aún no hayan emitido actas.

![Configuración — Responsables TI](./screenshots/25_config_responsables.png)
*Figura 31: Panel **Configuración → Responsables TI (Firmantes)** mostrando los miembros autorizados de TI y el firmante predeterminado.*

---

### CU-30: QRs Globales de Microsoft Authenticator y Pie de Página

En la subpestaña **`QRs Globales`** se configuran los elementos compartidos por todas las empresas en la Hoja de Bienvenida y en los pies de página de todas las actas:
1. **QR Authenticator — Android:** seleccione un archivo `PNG`, `JPG` o `WebP` para actualizar el código QR de descarga en Google Play.
2. **QR Authenticator — iOS:** seleccione un archivo de imagen para actualizar el código QR de descarga en App Store.
3. **Pie de página en actas impresas y PDF:** personalice el texto institucional inferior (por defecto: `Gestión de Actas IT - Corporativo`).
4. Pulse **`Guardar configuración global`**. Los cambios se reflejan inmediatamente en todas las nuevas vistas previas y PDFs.

![Configuración — QRs Globales y Pie de Documento](./screenshots/26_config_qrs_globales.png)
*Figura 32: Panel **Configuración → QRs Globales** con vistas previas de los códigos QR de Microsoft Authenticator (Android e iOS) y edición del pie de página corporativo.*

---

### CU-31: Administración de Catálogos Dinámicos

En la subpestaña **`Catálogos`** puede ampliar o ajustar las tres listas desplegables del sistema:
- **Tipos de Equipo** (ej. `Laptop`, `Desktop`, `Monitor`, `Mouse`, `Teclado`, `UPS`, `Docking Station`, etc.).
- **Motivos de Egreso** (ej. `Retiro voluntario`, `Finalización de contrato`, `Desvinculación`, `Otro`, etc.).
- **Condiciones de Devolución** (ej. `Buen estado`, `Con detalles de uso`, `Dañado`, `No devuelto`, etc.).

**Uso y protección Poka-Yoke:**
- Para agregar una opción, escríbala en el campo superior de la columna deseada y pulse **`+`**.
- Para quitar una opción personalizada, pulse la **`×`** junto al elemento y confirme en el modal.
- **Valores protegidos (`🔒`):** los valores base requeridos por la lógica del sistema (`Laptop`, `Otro` en Tipos y Motivos; `Buen estado`, `Dañado`, `No devuelto` en Condiciones) muestran un candado y no pueden eliminarse.

![Configuración — Catálogos del Formulario](./screenshots/27_config_catalogos.png)
*Figura 33: Panel **Configuración → Catálogos del Formulario** con las tres listas personalizables y los candados de protección sobre los valores base del sistema.*

---

## 7. Anexo Técnico: Reglas de Validación, Estados y Controles Poka-Yoke

### 7.1 Reglas de validación del formulario

| Campo / Regla | Validación aplicada | Mensaje / Efecto |
|---|---|---|
| **Secciones activas** | Al menos 1 sección (Bienvenida/Accesos o Equipos) debe estar encendida | Impide emitir documentos en blanco |
| **Empresa emisora** | Obligatoria, activa y `solo_inventario = 0` | Bloquea empresas inactivas o paraguas de stock |
| **Fecha del acta** | Formato `AAAA-MM-DD` (fecha calendario válida, sin límite de rango) | En Egreso/Cambio, no puede ser anterior a la `fecha_asignacion` del equipo |
| **Cédula / C.I.** *(Persona)* | Prefijo `V-` o `E-` + `6` a `10` dígitos numéricos | Normaliza dígitos automáticamente y detecta duplicados en BD |
| **Supervisor directo** | Debe ser un colaborador `Persona` existente en BD distinto del propio colaborador | Evita errores tipográficos y auto-supervisión |
| **Correo corporativo** | Formato válido `usuario@dominio.ext` (obligatorio con Hoja de Bienvenida) | Advierte con modal de confirmación si el dominio difiere del dominio de la empresa |
| **Clave temporal** | Obligatoria con Hoja de Bienvenida (mínimo 4 caracteres) | Se incluye en PDF/impresión y **se elimina (`""`) antes de guardar el snapshot en MySQL** |
| **Equipos por acta** | Mínimo 1 si la sección está activa; máximo **15 equipos por acta** | Impide seriales duplicados dentro de la misma acta |
| **Tipos serializables** | `Laptop`, `Desktop`, `Mini PC / NUC`, `All in One`, `Monitor`, `iPad / Tablet`, `Teléfono Corporativo` | Exigen **Marca, Modelo y Serial** obligatorios. Otros periféricos exigen al menos Marca o Modelo |
| **Observaciones en Egreso / Cambio** | Opcional si todo está en `Buen estado`; **obligatorio (mín. 10 caracteres)** si hay cualquier condición distinta | Garantiza documentación de daños, desgastes o activos no devueltos |
| **Imágenes (Logos y QRs)** | Formatos `PNG`, `JPG`, `WebP` (máx. `5 MB`) | Almacenadas localmente en `uploads/logos/` y `uploads/qr/` |

### 7.2 Transición automática de estado del hardware al devolver

Cuando se guarda un **Acta de Egreso**, una **Devolución parcial** o un **Cambio / Reemplazo**, el backend actualiza automáticamente el campo `estado` en la tabla `equipos` según la condición registrada:

| Condición de devolución seleccionada | Nuevo estado en Inventario | ¿Suma incidencia en Traza? |
|---|---|---|
| `Buen estado` | **`Disponible`** | No |
| `Con detalles de uso` *(u otra observación menor)* | **`Disponible`** | Sí (+1 incidencia) |
| `Dañado` *(o texto que contenga "dañ"/"dan")* | **`En reparación`** | Sí (+1 incidencia) |
| `No devuelto` *(o texto con "extravi"/"perdid")* | **`Baja / No devuelto`** | Sí (+1 incidencia) |
| *Anulación de Acta de Ingreso* | **`Disponible`** *(libera asignación activa)* | No (marca `'Anulación de acta'`) |

### 7.3 Matriz de seguridad, auditoría y protección de datos

| Entidad | ¿Se puede eliminar físicamente? | Mecanismo alternativo de protección |
|---|---|---|
| **Actas emitidas** | **Nunca** (API retorna HTTP `405`) | **Anulación auditable** con motivo ≥ 10 caracteres y código exacto |
| **Equipos** | Solo si `0 manos` y estado ≠ `asignado` | Cambiar estado a **`Baja / Desincorporado`** tras devolución |
| **Colaboradores** | Solo si `0` equipos actuales, `0` históricos y `0` actas | Ejecutar **`Egreso`** (formal o rápido) |
| **Empresas** | Solo si `0` registros asociados | **`Desactivar`** (conserva logos y actas históricas intactas) |
| **Sedes / Responsables TI** | Solo si no son predeterminados y tienen `0` usos | **`Desactivar`** |
| **Catálogos** | Solo valores agregados por el usuario | Valores críticos del sistema bloqueados con candado (`🔒`) |

### 7.4 Preguntas frecuentes y solución de problemas

- **El indicador superior dice `Sin conexión BD`:** verifique en el Panel de Control de XAMPP que el servicio **MySQL** esté iniciado y que las credenciales en `api/db.php` correspondan a la base `egreso_ing_db`.
- **No aparece una empresa en el selector de Generar Acta (pero sí en Inventario):** revise en *Configuración → Empresas y Logos* si la empresa tiene activado el interruptor **`Paraguas solo de inventario`** o si fue marcada como **`Inactiva`**.
- **Al intentar asignar un equipo dice `"Bloqueo de inventario: el equipo serial ... ya está asignado actualmente a ..."`:** ese activo aún figura en custodia de otra persona. Localícelo en *Inventario → Equipos*, consulte su **Traza** para ver al custodio actual y registre primero su devolución o egreso.
- **No se descarga el PDF desde el navegador:** el generador usa `html2pdf.js` (cargado por CDN). Si el equipo no cuenta con salida a Internet, utilice el botón **`Imprimir`** en la barra de Vista Previa y elija **"Guardar como PDF"** en el cuadro de impresión del navegador.
- **El correo sugerido no incluye dominio:** configure el campo **Dominio de correo** de la empresa desde *Configuración → Empresas y Logos → Editar*.
