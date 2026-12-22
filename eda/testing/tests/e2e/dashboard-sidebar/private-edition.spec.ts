import * as path from 'path';
import { test, expect } from '../../fixtures/e2e-base';
import { esOrCa } from '../../../utils/locale-catalog';
import { openDashboardSidebar, openMoreOptionsInSidebar, clickSaveInSidebar } from '../../../utils/dashboard-ui-helpers';
import { setupSingleBarPanelDashboard } from '../../../utils/panel-creation-helpers';

const AUTH_DIR = path.resolve(__dirname, '..', '..', '..', '.auth');

/**
 * Verifica que "Edición privada habilitada/deshabilitada" (menu lateral del
 * dashboard, dashboard-sidebar.component.ts:toggleEdit(), que persiste
 * `dashboard.config.onlyIcanEdit`) bloquea de verdad la edicion para OTRO usuario
 * real, no solo que el boton del propio admin cambia de etiqueta.
 *
 * isEditableCheck() es `!onlyIcanEdit || imProperty || isAdmin` -- el admin que crea
 * el dashboard (sesion usada en el resto de la suite) es SIEMPRE imProperty/isAdmin,
 * asi que el flag nunca cambiaria nada visible en su propia sesion: hace falta un
 * usuario que no sea ni admin ni dueño. El proyecto "setup" (global.setup.ts) ya deja
 * preparado exactamente eso -- un storageState de un usuario normal real, logueado
 * por UI (.auth/user-storage.json) -- asi que se abre un SEGUNDO contexto de
 * navegador con esa sesion para comprobar el menu lateral tal y como lo veria esa
 * persona de verdad.
 *
 * El dashboard se crea 'private' (helper compartido) pero hay que subirlo a
 * 'open' (Publico) para que el usuario limitado pueda siquiera ABRIRLO -- si no,
 * ninguna diferencia observada demostraria nada sobre onlyIcanEdit en concreto,
 * podria ser solo que no tiene permiso para verlo.
 *
 * Preparacion y verificacion van en el MISMO test: un unico escenario de principio
 * a fin.
 */
test('Menu lateral del dashboard: "Edición privada habilitada" oculta de verdad las opciones de edicion a otro usuario', async ({ page, api, uniqueName, track, browser }) => {
    test.setTimeout(180_000);
    const panelTitle = 'Gráfico de Barras (private-edition test)';
    const dashboardId = await setupSingleBarPanelDashboard(api, page, uniqueName, track, panelTitle, 'sidebar-private-edition');

    // --- Lo sube a "Común" para que el usuario limitado pueda abrirlo ---
    // HALLAZGO: visible:'open' ("Publico" en la UI) NO sirve para esto -- en el
    // backend (dashboard.controller.ts:getDashboard()) 'open' es el modo de enlace
    // PUBLICO ANONIMO: un usuario logueado normal (no admin, no anonimo) recibe 403
    // "Only an administrator can view public dashboards" y el informe se queda
    // cargando indefinidamente en el cliente (loadDashboard() no captura el error).
    // 'common' es el valor que de verdad significa "cualquier usuario logueado puede verlo".
    const current = await (await api.get(`/dashboard/${dashboardId}`)).json();
    const putRes = await api.put(`/dashboard/${dashboardId}`, {
        config: { ...current.dashboard.config, visible: 'common' },
    });
    expect(putRes.status(), await putRes.text()).toBe(200);
    // HALLAZGO: la pagina del admin (`page`) ya cargo el dashboard ANTES de este PUT,
    // asi que su copia en memoria de `dashboard.config.visible` sigue siendo 'private'.
    // saveDashboard() (clickSaveInSidebar mas abajo) reenvia el config COMPLETO via
    // PUT -- sin recargar, ese guardado posterior sobreescribiria 'common' otra vez a
    // 'private', y el usuario limitado empezaria a recibir 500 "You don't have
    // permission" en su siguiente carga (confirmado via console logs: el informe se
    // queda en "Cargando informe..." para siempre porque loadDashboard() no captura
    // el error). Recargar aqui refresca esa copia en memoria antes de que nada la
    // pueda sobreescribir.
    await page.reload();
    await expect(page.locator('#myDashboard')).toBeVisible({ timeout: 15_000 });

    // --- Segundo navegador: el usuario normal de pruebas (ni admin ni dueño) ---
    const limitedContext = await browser.newContext({ storageState: path.join(AUTH_DIR, 'user-storage.json') });
    const limitedPage = await limitedContext.newPage();

    async function limitedUserCanEdit(): Promise<boolean> {
        // HALLAZGO: navegar dos veces seguidas a la MISMA url hash (p.ej. volver a
        // llamar a esta funcion con el mismo dashboardId, como aqui: antes/despues de
        // cambiar la edicion privada) no dispara una recarga real -- el navegador no
        // hace nada si el href no cambia, asi que la segunda llamada seguia viendo el
        // estado cacheado de la PRIMERA carga (onlyIcanEdit con el valor de antes de
        // cambiarlo). Pasar por 'about:blank' fuerza una navegacion real cada vez.
        await limitedPage.goto('about:blank');
        await limitedPage.goto(`/#/dashboard/${dashboardId}`);
        await expect(limitedPage.locator('#myDashboard'), 'el usuario limitado no puede ni cargar el informe publico').toBeVisible({ timeout: 15_000 });
        // "#myDashboard" aparece en el DOM antes de que el informe termine de cargar
        // de verdad -- dashboard.page.ts arranca title="Cargando informe..." y lo
        // reemplaza al terminar; sin esperar esto, abrir el menu lateral demasiado
        // pronto (sidebarItems todavia sin inicializar) no encuentra ningun ".sidebarLabels".
        // Bajo carga, cargar el informe puede tardar bastante -- si se queda atascado,
        // se reintenta una vez con un reload antes de dar el fallo por bueno (visto
        // ocasionalmente incluso con poca carga: un bloqueo puntual de la carga, no
        // un rechazo permanente -- la API ya confirma el valor correcto server-side).
        try {
            await expect(limitedPage.locator('h1'), 'el informe se queda cargando indefinidamente').not.toHaveText(/cargando|carregant/i, { timeout: 20_000 });
        } catch {
            await limitedPage.reload();
            await expect(limitedPage.locator('h1'), 'el informe se queda cargando indefinidamente tras recargar').not.toHaveText(/cargando|carregant/i, { timeout: 20_000 });
        }
        await openDashboardSidebar(limitedPage);
        const canSee = await limitedPage.locator('.sidebarLabels', { hasText: esOrCa('Guardar') }).filter({ hasNotText: 'como' }).count();
        await limitedPage.keyboard.press('Escape');
        return canSee > 0;
    }

    // Toggles the private edition from the admin sidebar, saves and checks the stored value
    async function togglePrivateEdition(enable: boolean) {
        const enabledLabel = esOrCa('Edición privada habilitada');
        const disabledLabel = esOrCa('Edición privada deshabilitada');
        await openMoreOptionsInSidebar(page);
        const toggle = page.locator('.sidebarLabels', { hasText: enable ? disabledLabel : enabledLabel });
        await expect(toggle, 'no aparece la opcion de edicion privada con el estado esperado').toBeVisible({ timeout: 10_000 });
        await toggle.click();
        await openMoreOptionsInSidebar(page);
        await expect(page.locator('.sidebarLabels', { hasText: enable ? enabledLabel : disabledLabel }), 'la etiqueta de edicion privada deberia cambiar').toBeVisible({ timeout: 10_000 });
        // The toast of a previous save must be gone, or it would be taken for this one
        await expect(page.locator('.swal2-popup, .p-toast-message')).toHaveCount(0, { timeout: 15_000 });
        await clickSaveInSidebar(page);
        await expect(page.locator('.swal2-popup, .p-toast-message-success, .p-toast-message-error'), 'no aparece ningun toast tras guardar').toBeVisible({ timeout: 60_000 });
        await expect(page.locator('.p-toast-message-error')).toHaveCount(0);

        const saved = await (await api.get(`/dashboard/${dashboardId}`)).json();
        expect(saved.dashboard?.config?.onlyIcanEdit, `onlyIcanEdit deberia persistir a ${enable}`).toBe(enable);
    }

    // The API already confirms the stored value, so a first mismatch is only propagation margin.
    // The outer timeout leaves room for a real retry: each load may take up to 30s.
    async function expectLimitedUserCanEdit(expected: boolean, message: string) {
        await expect(async () => {
            expect(await limitedUserCanEdit(), message).toBe(expected);
        }).toPass({ timeout: 90_000 });
    }

    try {
        // Private edition is the default (PRIVATE_EDITION_ACTIVATED): nobody has touched it yet
        await expectLimitedUserCanEdit(false, 'por defecto la edicion es privada: el usuario normal NO deberia ver "Guardar"');

        await togglePrivateEdition(false);
        await expectLimitedUserCanEdit(true, 'con la edicion privada desactivada, el usuario normal deberia ver "Guardar"');

        await togglePrivateEdition(true);
        await expectLimitedUserCanEdit(false, 'con la edicion privada activada de nuevo, el usuario normal NO deberia ver "Guardar"');
    } finally {
        await limitedContext.close();
    }
});
