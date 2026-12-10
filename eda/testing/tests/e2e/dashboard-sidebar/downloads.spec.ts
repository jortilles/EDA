import { test, expect } from '../../fixtures/e2e-base';
import { esOrCa } from '../../../utils/locale-catalog';
import { openMoreOptionsInSidebar } from '../../../utils/dashboard-ui-helpers';
import { setupSingleBarPanelDashboard } from '../../../utils/panel-creation-helpers';

/**
 * Verifica que las 4 opciones de "Descargar..." (menu lateral del dashboard,
 * dashboard-sidebar.component.ts: exportAsPDF/exportAsJPEG/exportDashboardAsExcel/
 * exportDashboardAsWord) generan de verdad un archivo REAL del formato correcto, no
 * solo un archivo con la extension correcta. Como el proyecto de pruebas no tiene
 * ninguna libreria para parsear .xlsx/.docx (ambos son contenedores ZIP) ni .pdf,
 * se comprueban los PRIMEROS BYTES ("magic numbers") de cada formato -- una
 * verificacion mas fuerte que solo la extension del nombre de archivo (lo que
 * comprobaba el test equivalente de dashboard-charts.spec.ts para la exportacion de
 * UN panel), aunque no tan fuerte como leer el contenido real (como si hace
 * context-menu/export-content.spec.ts con el CSV, que es texto plano).
 *
 * Preparacion y verificacion van en el MISMO test: un unico escenario de principio
 * a fin.
 */
test('Menu lateral del dashboard: "Descargar..." genera un archivo real y valido en cada formato (PDF/Imagen/Excel/Word)', async ({ page, api, uniqueName, track }) => {
    test.setTimeout(90_000);
    const panelTitle = 'Gráfico de Barras (download test)';
    await setupSingleBarPanelDashboard(api, page, uniqueName, track, panelTitle, 'sidebar-downloads');

    async function readMagicBytes(download: import('@playwright/test').Download, n: number): Promise<Buffer> {
        const stream = await download.createReadStream();
        const chunks: Buffer[] = [];
        let total = 0;
        for await (const chunk of stream) {
            chunks.push(chunk as Buffer);
            total += (chunk as Buffer).length;
            if (total >= n) break;
        }
        return Buffer.concat(chunks).subarray(0, n);
    }

    async function openDownloadsMenu() {
        await openMoreOptionsInSidebar(page);
        const downloadButton = page.locator('.sidebarLabels', { hasText: esOrCa('Descargar') });
        await expect(downloadButton, 'no aparece la opcion "Descargar..." en el menu lateral').toBeVisible({ timeout: 10_000 });
        await downloadButton.click();
    }

    // --- PDF: firma "%PDF" ---
    await openDownloadsMenu();
    let downloadPromise = page.waitForEvent('download', { timeout: 30_000 });
    await page.getByText(esOrCa('Descargar PDF'), { exact: true }).click();
    let download = await downloadPromise;
    let magic = await readMagicBytes(download, 4);
    expect(magic.toString('ascii'), 'el PDF descargado no empieza por la firma "%PDF"').toBe('%PDF');

    // --- Imagen (PNG): firma 89 50 4E 47 ---
    await openDownloadsMenu();
    downloadPromise = page.waitForEvent('download', { timeout: 30_000 });
    await page.getByText(esOrCa('Descargar Imagen'), { exact: true }).click();
    download = await downloadPromise;
    magic = await readMagicBytes(download, 4);
    expect([...magic], 'la imagen descargada no empieza por la firma PNG (89 50 4E 47)').toEqual([0x89, 0x50, 0x4e, 0x47]);

    // --- Excel (.xlsx, contenedor ZIP): firma "PK\x03\x04" ---
    await openDownloadsMenu();
    downloadPromise = page.waitForEvent('download', { timeout: 30_000 });
    await page.getByText(esOrCa('Descargar Excel'), { exact: true }).click();
    download = await downloadPromise;
    expect(download.suggestedFilename(), 'el export Excel deberia tener extension .xlsx').toMatch(/\.xlsx$/i);
    magic = await readMagicBytes(download, 4);
    expect([...magic], 'el Excel descargado no empieza por la firma ZIP (PK\\x03\\x04)').toEqual([0x50, 0x4b, 0x03, 0x04]);

    // --- Word (.docx, contenedor ZIP): misma firma ZIP ---
    await openDownloadsMenu();
    downloadPromise = page.waitForEvent('download', { timeout: 30_000 });
    await page.getByText(esOrCa('Descargar Word'), { exact: true }).click();
    download = await downloadPromise;
    expect(download.suggestedFilename(), 'el export Word deberia tener extension .docx').toMatch(/\.docx$/i);
    magic = await readMagicBytes(download, 4);
    expect([...magic], 'el Word descargado no empieza por la firma ZIP (PK\\x03\\x04)').toEqual([0x50, 0x4b, 0x03, 0x04]);
});
