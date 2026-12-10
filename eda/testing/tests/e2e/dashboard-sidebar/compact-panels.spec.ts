import { test, expect } from '../../fixtures/e2e-base';
import { esOrCa } from '../../../utils/locale-catalog';
import { openDashboardSidebar, clickSaveInSidebar } from '../../../utils/dashboard-ui-helpers';
import { addChartPanel, setupSingleBarPanelDashboard } from '../../../utils/panel-creation-helpers';

/**
 * Verifica que "Compactar paneles" (menu lateral del dashboard, dashboard.page.ts:
 * compactPanels()) de verdad recoloca los paneles para cerrar huecos verticales, no
 * solo que la opcion aparece/desaparece. isCompactionNeeded() (lo que decide si el
 * boton se muestra) compara la posicion actual contra computeCompactedLayout() --
 * asi que primero hay que CREAR un hueco de verdad (arrastrando el segundo panel
 * hacia abajo), confirmar que el boton aparece solo entonces (no antes, recien
 * creados y ya compactos por defecto), y comprobar que tras compactar la posicion Y
 * del panel arrastrado baja de verdad (no solo que el toast/guardado no da error).
 *
 * Preparacion y verificacion van en el MISMO test: un unico escenario de principio
 * a fin.
 */
test('Menu lateral del dashboard: "Compactar paneles" cierra de verdad un hueco vertical entre paneles', async ({ page, api, uniqueName, track }) => {
    test.setTimeout(90_000);
    const panelTitleA = 'Gráfico de Barras A (compact test)';
    const panelTitleB = 'Gráfico de Barras B (compact test)';
    const dashboardId = await setupSingleBarPanelDashboard(api, page, uniqueName, track, panelTitleA, 'sidebar-compact');
    await addChartPanel(page, { label: 'Gráfico de Barras', fields: ['categoria', 'importe'], title: panelTitleB });

    function panelLocator(title: string) {
        const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return page.locator('gridster-item').filter({ has: page.locator('h2', { hasText: new RegExp(`^${escaped}$`) }) });
    }
    const panelA = panelLocator(panelTitleA);
    const panelB = panelLocator(panelTitleB);
    await expect(panelA).toHaveCount(1);
    await expect(panelB).toHaveCount(1);

    function readTranslateY(transform: string): number {
        const match = transform.match(/translate3d\(\s*[-\d.]+px\s*,\s*([-\d.]+)px/);
        return match ? parseFloat(match[1]) : NaN;
    }

    // --- Recien creados, gridster ya los coloca compactos: la opcion no deberia aparecer todavia ---
    await openDashboardSidebar(page);
    await expect(page.locator('.sidebarLabels', { hasText: esOrCa('Compactar paneles') }), 'no deberia aparecer "Compactar paneles" sin ningun hueco').toHaveCount(0);
    await page.keyboard.press('Escape');

    // --- Se crea un hueco de verdad: se arrastra el panel B bastante mas abajo ---
    const handle = panelB.locator('.drag-handler').first();
    await handle.scrollIntoViewIfNeeded();
    const handleBox = await handle.boundingBox();
    expect(handleBox, 'no se encuentra el handle de arrastre del panel B').not.toBeNull();
    // El header ES el ".drag-handler" (eda-blank-panel.component.html, `flex items-center`),
    // con el icono "..." (OPCIONS DEL PANELL) pegado a su borde derecho y el titulo <h2>
    // CENTRADO VERTICALMENTE (no solo arriba) -- agarrar cerca del icono dispara su menu, y
    // agarrar sobre el texto selecciona el texto en vez de arrastrar (ambos confirmados via
    // captura en lock-all-panels.spec.ts). En vez de perseguir un punto exacto en blanco, se
    // desactiva la seleccion de texto a nivel de pagina (inofensivo, solo en este test) para
    // poder agarrar sin riesgo por el area del titulo, lejos del icono de la derecha.
    await page.addStyleTag({ content: '* { user-select: none !important; }' });
    const startX = handleBox!.x + 30;
    const startY = handleBox!.y + handleBox!.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX, startY + 400, { steps: 20 });
    await page.mouse.up();
    await page.waitForTimeout(300);

    const yBeforeCompact = readTranslateY(await panelB.evaluate((el: HTMLElement) => el.style.transform));
    expect(yBeforeCompact, 'no se pudo leer la posicion Y del panel B tras arrastrarlo').not.toBeNaN();

    // --- Con el hueco creado, la opcion SI deberia aparecer ---
    await openDashboardSidebar(page);
    const compactButton = page.locator('.sidebarLabels', { hasText: esOrCa('Compactar paneles') });
    await expect(compactButton, 'deberia aparecer "Compactar paneles" tras crear un hueco').toBeVisible({ timeout: 10_000 });
    await compactButton.click();

    // --- Tras compactar, el panel B sube de verdad (Y menor que antes) ---
    await expect(async () => {
        const yAfterCompact = readTranslateY(await panelB.evaluate((el: HTMLElement) => el.style.transform));
        expect(yAfterCompact, 'la posicion Y del panel B no deberia bajar de "no es un numero"').not.toBeNaN();
        expect(yAfterCompact, 'compactar deberia subir el panel B (Y menor que tras arrastrarlo)').toBeLessThan(yBeforeCompact);
    }).toPass({ timeout: 10_000 });

    // --- Tras compactar, la opcion deberia desaparecer otra vez (ya no hay hueco) ---
    await openDashboardSidebar(page);
    await expect(page.locator('.sidebarLabels', { hasText: esOrCa('Compactar paneles') }), 'tras compactar no deberia quedar ningun hueco').toHaveCount(0);
    await clickSaveInSidebar(page);
    await expect(page.locator('.swal2-popup, .p-toast-message-success, .p-toast-message-error'), 'no aparece ningun toast tras guardar').toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.p-toast-message-error')).toHaveCount(0);

    // --- La posicion compactada se persiste de verdad: recargando desde cero (datos
    // frescos de la API, no el estado en memoria de la pagina), el hueco sigue sin
    // existir -- si compactPanels() solo hubiera tocado el estado en memoria sin
    // que clickSaveInSidebar lo guardase, "Compactar paneles" volveria a aparecer aqui. ---
    await page.reload();
    await expect(page.locator('#myDashboard')).toBeVisible({ timeout: 15_000 });
    await openDashboardSidebar(page);
    await expect(page.locator('.sidebarLabels', { hasText: esOrCa('Compactar paneles') }), 'tras recargar desde la API, el hueco compactado deberia seguir sin existir').toHaveCount(0);

    const full = await (await api.get(`/dashboard/${dashboardId}`)).json();
    const savedB = full.dashboard?.config?.panel?.find((p: any) => p.title === panelTitleB);
    expect(savedB?.y, 'la posicion Y guardada del panel B deberia haber bajado respecto al hueco arrastrado').toBeLessThan(40);
});
