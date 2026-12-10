import { test, expect } from '../../fixtures/e2e-base';
import { esOrCa } from '../../../utils/locale-catalog';
import { openDashboardSidebar, openMoreOptionsInSidebar, clickSaveInSidebar } from '../../../utils/dashboard-ui-helpers';
import { addChartPanel, setupSingleBarPanelDashboard } from '../../../utils/panel-creation-helpers';

/**
 * Verifica que "Bloquear los paneles" (menu lateral del dashboard, dashboard-sidebar.
 * component.ts:panelLockButton()) bloquea de verdad TODOS los paneles del informe a
 * la vez, no solo el que se ve en pantalla. A diferencia de context-menu/panel-lock.
 * spec.ts (que bloquea UN panel desde su propio menu "..."), esto es un toggle a
 * nivel de dashboard que sobreescribe dragEnabled/resizeEnabled de cada panel por
 * igual -- con un unico panel no se distinguiria de "ese panel en concreto se
 * bloqueo" (lo que ya prueba el otro test), asi que aqui se crean DOS paneles.
 *
 * Mismas comprobaciones de comportamiento REAL que context-menu/panel-lock.spec.ts
 * (handles de resize en el DOM + intento de arrastre real), aplicadas a ambos
 * paneles, mas la propia etiqueta del boton del menu lateral (cambia de "Bloquear"
 * a "Desbloquear" tras el toggle).
 */
test('Menu lateral del dashboard: "Bloquear los paneles" bloquea TODOS los paneles a la vez, no solo uno', async ({ page, api, uniqueName, track }) => {
    test.setTimeout(90_000);
    const panelTitleA = 'Gráfico de Barras A (lock-all test)';
    const panelTitleB = 'Gráfico de Barras B (lock-all test)';
    const dashboardId = await setupSingleBarPanelDashboard(api, page, uniqueName, track, panelTitleA, 'sidebar-lock-all');
    await addChartPanel(page, { label: 'Gráfico de Barras', fields: ['categoria', 'importe'], title: panelTitleB });
    await openDashboardSidebar(page);
    await clickSaveInSidebar(page);
    await expect(page.locator('.swal2-popup, .p-toast-message-success, .p-toast-message-error'), 'no aparece ningun toast tras guardar los 2 paneles').toBeVisible({ timeout: 60_000 });

    function panelLocator(title: string) {
        const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return page.locator('gridster-item').filter({ has: page.locator('h2', { hasText: new RegExp(`^${escaped}$`) }) });
    }
    const panelA = panelLocator(panelTitleA);
    const panelB = panelLocator(panelTitleB);
    await expect(panelA, 'no se encuentra el panel A').toHaveCount(1);
    await expect(panelB, 'no se encuentra el panel B').toHaveCount(1);

    // El header ES el ".drag-handler" (eda-blank-panel.component.html, `flex
    // items-center`), con el titulo <h2> CENTRADO VERTICALMENTE (no solo arriba) y el
    // icono "..." (OPCIONS DEL PANELL) pegado a su borde derecho -- agarrar sobre el
    // TEXTO selecciona el texto en vez de arrastrar, y agarrar cerca del icono abre su
    // menu (ambos confirmados via captura). En vez de perseguir un punto exacto en
    // blanco, se desactiva la seleccion de texto a nivel de pagina (inofensivo, solo
    // en este test) para poder agarrar sin riesgo por el area del titulo, lejos del
    // icono de la derecha.
    await page.addStyleTag({ content: '* { user-select: none !important; }' });

    async function attemptDrag(panel: ReturnType<typeof panelLocator>): Promise<string> {
        const before = await panel.evaluate((el: HTMLElement) => el.style.transform);
        const handle = panel.locator('.drag-handler').first();
        await handle.scrollIntoViewIfNeeded();
        const handleBox = await handle.boundingBox();
        if (handleBox) {
            const startX = handleBox.x + 30;
            const startY = handleBox.y + handleBox.height / 2;
            await page.mouse.move(startX, startY);
            await page.mouse.down();
            // Solo vertical: A y B estan uno al lado del otro (misma fila) -- un
            // desplazamiento tambien horizontal puede invadir la columna del otro
            // panel y que gridster revierta el drag por colision, dando un falso
            // "sin cambios" aunque el arrastre en si funcione (igual que
            // compact-panels.spec.ts, que solo mueve en Y). Con ambos paneles ya
            // empaquetados en la misma fila, sin hueco debajo, un desplazamiento
            // pequeño puede no bastar para cruzar a una celda de grid distinta y
            // el drag vuelve a su sitio aunque SI estuviera desbloqueado -- se usa
            // la misma distancia (400px) que ya funciona en compact-panels.spec.ts.
            await page.mouse.move(startX, startY + 400, { steps: 15 });
            await page.mouse.up();
        }
        const after = await panel.evaluate((el: HTMLElement) => el.style.transform);
        return after === before ? 'sin cambios' : 'se movio';
    }

    // --- Bloquear desde el menu lateral del dashboard (no el menu "..." de un panel) ---
    await openMoreOptionsInSidebar(page);
    const lockButton = page.locator('.sidebarLabels', { hasText: esOrCa('Bloquear los paneles') });
    await expect(lockButton, 'no aparece la opcion "Bloquear los paneles" en el menu lateral').toBeVisible({ timeout: 10_000 });
    await lockButton.click();
    // HALLAZGO: el popover del menu lateral se queda ABIERTO tras el toggle (no
    // llama a hidePopover()) -- su ".overlay-backdrop" de pantalla completa
    // intercepta el mousedown/mouseup de attemptDrag() antes de que lleguen al
    // panel. Con los paneles BLOQUEADOS esto da igualmente "sin cambios" (resultado
    // esperado, por la razon equivocada), pero con los paneles DESBLOQUEADOS
    // enmascara que el arrastre real si funciona -- hay que cerrar el popover antes.
    await page.keyboard.press('Escape');

    // --- Ambos paneles quedan bloqueados: sin handles de resize, y arrastrar no mueve nada ---
    await expect(panelA.locator('.gridster-item-resizable-handler'), 'el panel A deberia perder los handles de resize').toHaveCount(0);
    await expect(panelB.locator('.gridster-item-resizable-handler'), 'el panel B deberia perder los handles de resize').toHaveCount(0);
    expect(await attemptDrag(panelA), 'el panel A no deberia poder arrastrarse bloqueado').toBe('sin cambios');
    expect(await attemptDrag(panelB), 'el panel B no deberia poder arrastrarse bloqueado').toBe('sin cambios');

    // --- La propia etiqueta del menu lateral cambia a "Desbloquear" ("Guardar" sigue
    // visible en la seccion superior, no hace falta cerrar "Más opciones" para verlo) ---
    await openMoreOptionsInSidebar(page);
    await expect(page.locator('.sidebarLabels', { hasText: esOrCa('Desbloquear los paneles') }), 'la etiqueta del menu deberia pasar a "Desbloquear"').toBeVisible({ timeout: 10_000 });
    await clickSaveInSidebar(page);
    await expect(page.locator('.swal2-popup, .p-toast-message-success, .p-toast-message-error'), 'no aparece ningun toast tras guardar bloqueado').toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.p-toast-message-error')).toHaveCount(0);

    // --- El flag persistido a nivel de dashboard sobreescribe tambien el dato de cada panel ---
    const afterLock = await (await api.get(`/dashboard/${dashboardId}`)).json();
    expect(afterLock.dashboard?.config?.panelLockEnabled, '"Bloquear los paneles" deberia poner panelLockEnabled a false').toBe(false);
    for (const title of [panelTitleA, panelTitleB]) {
        const p = afterLock.dashboard?.config?.panel?.find((x: any) => x.title === title);
        expect(p?.dragEnabled, `el panel "${title}" deberia tener dragEnabled a false`).toBe(false);
        expect(p?.resizeEnabled, `el panel "${title}" deberia tener resizeEnabled a false`).toBe(false);
    }

    // --- Desbloquear: cierra el ciclo en ambos paneles ---
    await openMoreOptionsInSidebar(page);
    await page.locator('.sidebarLabels', { hasText: esOrCa('Desbloquear los paneles') }).click();
    await page.keyboard.press('Escape'); // mismo hallazgo: cerrar el popover antes de arrastrar

    await expect(panelA.locator('.gridster-item-resizable-handler'), 'el panel A deberia recuperar los handles de resize').not.toHaveCount(0);
    await expect(panelB.locator('.gridster-item-resizable-handler'), 'el panel B deberia recuperar los handles de resize').not.toHaveCount(0);
    expect(await attemptDrag(panelA), 'el panel A SI deberia poder arrastrarse desbloqueado').toBe('se movio');
    expect(await attemptDrag(panelB), 'el panel B SI deberia poder arrastrarse desbloqueado').toBe('se movio');

    await openDashboardSidebar(page);
    await clickSaveInSidebar(page);
    await expect(page.locator('.swal2-popup, .p-toast-message-success, .p-toast-message-error')).toBeVisible({ timeout: 60_000 });

    const afterUnlock = await (await api.get(`/dashboard/${dashboardId}`)).json();
    expect(afterUnlock.dashboard?.config?.panelLockEnabled, '"Desbloquear los paneles" deberia poner panelLockEnabled a true').toBe(true);
    for (const title of [panelTitleA, panelTitleB]) {
        const p = afterUnlock.dashboard?.config?.panel?.find((x: any) => x.title === title);
        expect(p?.dragEnabled, `el panel "${title}" deberia tener dragEnabled a true`).toBe(true);
        expect(p?.resizeEnabled, `el panel "${title}" deberia tener resizeEnabled a true`).toBe(true);
    }
});
