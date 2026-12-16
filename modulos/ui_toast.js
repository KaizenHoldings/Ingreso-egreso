// modulos/ui_toast.js - Componente moderno de notificaciones efímeras (Toast)

const ICONOS_TOAST = {
    success: 'fa-check',
    error: 'fa-triangle-exclamation',
    info: 'fa-circle-info'
};

export function mostrarToast(mensaje, tipo = 'info', duracionMs = 3600) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${tipo}`;
    toast.style.setProperty('--toast-duration', `${duracionMs}ms`);

    const iconWrap = document.createElement('span');
    iconWrap.className = 'toast-icon';
    iconWrap.setAttribute('aria-hidden', 'true');

    const icono = document.createElement('i');
    icono.className = `fa-solid ${ICONOS_TOAST[tipo] || ICONOS_TOAST.info}`;
    iconWrap.appendChild(icono);

    const texto = document.createElement('span');
    texto.className = 'toast-message';
    texto.textContent = String(mensaje ?? '');

    const btnCerrar = document.createElement('button');
    btnCerrar.type = 'button';
    btnCerrar.className = 'toast-close';
    btnCerrar.setAttribute('aria-label', 'Cerrar notificación');
    btnCerrar.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';

    const progreso = document.createElement('span');
    progreso.className = 'toast-progress';
    progreso.setAttribute('aria-hidden', 'true');

    let cerrado = false;
    const cerrar = () => {
        if (cerrado) return;
        cerrado = true;
        clearTimeout(timer);
        toast.classList.add('fade-out');
        setTimeout(() => toast.remove(), 260);
    };

    btnCerrar.addEventListener('click', cerrar);

    toast.append(iconWrap, texto, btnCerrar, progreso);
    container.appendChild(toast);

    const timer = setTimeout(cerrar, duracionMs);
}
