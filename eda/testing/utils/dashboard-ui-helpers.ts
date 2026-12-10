import { expect, type Page } from '@playwright/test';
import { esOrCa } from './locale-catalog';

/** Abre el menu lateral del dashboard (icono "..."), reintentando el click si el
 * overlay de PrimeNG no llega a abrirse a la primera (se ha observado que a veces
 * el primer click no dispara showSidebar() de forma fiable justo tras cargar la
 * pagina). Idempotente: si el menu ya esta abierto (p.ej. una llamada anterior en
 * el mismo test lo dejo abierto para rellenar un campo), no vuelve a clicar el
 * icono "..." -- PrimeNG's OverlayPanel.toggle() CIERRA el popover si ya esta
 * abierto, y su propio ".overlay-backdrop"/".p-dialog-mask" puede quedar
 * intercepting el click sobre el icono mientras tanto (confirmado: produce un
 * timeout "intercepts pointer events" en vez de simplemente reabrir).
 *
 * HALLAZGO: la deteccion de "ya esta abierto" NO puede mirar ".sidebarLabels"
 * -- OverlayPanel.hide() anima el cierre, asi que ese contenido sigue con un
 * bounding box visible (isVisible()===true) durante la transicion aunque
 * `hidePopover()` YA se haya ejecutado (p.ej. justo tras guardar: saveDashboard()
 * llama a hidePopover() en cuanto el guardado resuelve). Si el check cae en ese
 * instante, da un falso "ya abierto", openDashboardSidebar no vuelve a clicar el
 * icono "...", y unos ms despues la animacion termina de cerrar el popover de
 * verdad -- dejando cualquier busqueda posterior (p.ej. "Más opciones") sin
 * encontrar nada. ".overlay-backdrop" en cambio esta atado 1:1 (via @if) al
 * booleano `isPopoverVisible` del propio componente, sin animacion, asi que
 * refleja el estado real sin ese margen de carrera. */
export async function openDashboardSidebar(page: Page) {
    const alreadyOpen = await page.locator('.overlay-backdrop').first().isVisible().catch(() => false);
    if (alreadyOpen) return;

    // Cualquier dialogo/mascara de PrimeNG todavia animandose de entrada/salida
    // (p.ej. justo tras cerrar el editor de consulta, o una interaccion de arrastre
    // que dispara algo asincrono) puede interceptar el click sobre el icono "..."
    // aunque este sea visible -- se espera a que no quede ninguna antes de intentar.
    await page.locator('.p-dialog-mask, .p-component-overlay').first().waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => {});

    const ellipsis = page.locator('button:has(i.pi-ellipsis-v)');
    for (let attempt = 0; attempt < 4; attempt++) {
        await ellipsis.click();
        try {
            await page.locator('.sidebarLabels').first().waitFor({ state: 'visible', timeout: 4_000 });
            return;
        } catch {
            // no abrio: reintentamos
        }
    }
    await expect(page.locator('.sidebarLabels').first()).toBeVisible({ timeout: 5_000 });
}

/** "Guardar" y "Guardar como" ambos contienen el texto "Guardar", asi que hace
 * falta match exacto (ignorando el espacio inicial del label localizado). */
export async function clickSaveInSidebar(page: Page) {
    await page.locator('.sidebarLabels', { hasText: 'Guardar' }).filter({ hasNotText: 'como' }).first().click();
}

/**
 * Abre el menu lateral del dashboard Y despliega su seccion colapsable "Más
 * opciones" (dashboard-sidebar.component.ts: itemsDesplegables(), todo lo que
 * cuelga del marcador "moreOptions" en sidebarItems -- editStyles, dashboardPrivacity,
 * addTag, enableFilters, enablePanelLock, enablePanelAnimations, enableEdition,
 * download, sendEmail, customAction). hidePopover() resetea `mostrarOpciones` a
 * false cada vez que el menu se cierra, asi que hay que volver a desplegarlo cada
 * vez que se reabre el menu, no solo la primera.
 */
export async function openMoreOptionsInSidebar(page: Page) {
    await openDashboardSidebar(page);
    const moreOptionsButton = page.locator('.sidebarLabels', { hasText: esOrCa('Más opciones') });
    await expect(moreOptionsButton, 'no aparece la seccion "Más opciones" en el menu lateral').toBeVisible({ timeout: 10_000 });
    // Idempotente tambien: si ya estaba desplegada (misma llamada repetida en el
    // mismo test tras cerrar y reabrir el popover), NO volver a clicar -- el
    // propio boton actua como toggle (mostrarOpciones = !mostrarOpciones) y
    // clicarlo de nuevo la volveria a COLAPSAR.
    const alreadyExpanded = await page.locator('.sidebarLabels', { hasText: esOrCa('Descargar') }).first().isVisible().catch(() => false)
        || await page.locator('.sidebarLabels', { hasText: esOrCa('Editar estilos') }).first().isVisible().catch(() => false);
    if (!alreadyExpanded) {
        await moreOptionsButton.click();
    }
}

/**
 * Abre el menu "..." ("OPCIONS DEL PANELL") de un panel concreto, localizado por
 * el texto EXACTO de su <h2>, y no vuelve hasta confirmar que el dialogo del menu
 * esta realmente abierto (".p-dialog" visible) -- asi ningun punto de llamada
 * tiene que acordarse de esperarlo por su cuenta antes de clicar una opcion.
 * Usa `.evaluate(el => el.click())` en vez de un click normal de Playwright: el
 * dialogo de este menu puede renderizarse parcial o totalmente fuera del viewport
 * para paneles cerca del borde izquierdo del dashboard (boundingBox().x negativo,
 * confirmado), lo que hace fallar un click normal con "Element is outside of the
 * viewport" incluso con `force: true`.
 */
export async function openPanelMenu(page: Page, panelTitle: string) {
    const escaped = panelTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const panel = page.locator('gridster-item').filter({
        has: page.locator('h2', { hasText: new RegExp(`^${escaped}$`) }),
    });
    // Asentar: el panel (su grafico/consulta) puede seguir terminando de montarse
    // justo tras crearse/duplicarse/navegar -- abrir el menu demasiado pronto puede
    // generar opciones basadas en un estado del panel todavia no actualizado.
    await page.waitForTimeout(1_000);

    const dialogsBefore = await page.locator('.p-dialog').count();
    for (let attempt = 0; attempt < 4; attempt++) {
        await panel.locator('i.pi-ellipsis-v').first().evaluate((el: HTMLElement) => el.click());
        try {
            await expect(page.locator('.p-dialog')).toHaveCount(dialogsBefore + 1, { timeout: 4_000 });
            return;
        } catch {
            // no abrio: reintentamos
        }
    }
    await expect(page.locator('.p-dialog'), 'no se abre el menu del panel').toHaveCount(dialogsBefore + 1, { timeout: 5_000 });
}
