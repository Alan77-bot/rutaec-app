import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
const tokens=JSON.parse(readFileSync(new URL('./sessions.json',import.meta.url)));
test('Editor real: dos pisos, espacios, numeración y persistencia',async({page},info)=>{
 await page.context().addCookies([{name:'rutaec_sesion',value:tokens[0],url:'http://localhost:5173',httpOnly:true}]);
 await page.goto('/cooperativa?seccion=asientos');
 await expect(page.getByRole('heading',{name:'Distribución de asientos',exact:true})).toBeVisible();
 await page.locator('.flota-flex select').filter({has:page.locator('option[value=""]')}).selectOption({label:'2828 · QAQ-2828'});
 await expect(page.getByRole('group',{name:'Plano del piso 1'})).toBeVisible();
 page.on('dialog',d=>d.accept());
 for(const piso of ['1','2']){
 await page.locator('.flota-flex .ff-form select').selectOption(piso);
 await page.getByLabel('Filas',{exact:true}).fill('2');
 await page.getByLabel('Columnas',{exact:true}).fill('5');
 await page.getByLabel(/Columna de pasillo/).fill('3');
 await page.getByRole('button',{name:piso==='1'?'Escalera':'Baño',exact:true}).click();
 await page.getByRole('button',{name:/Fila 2, columna 4:/}).click();
 await expect(page.getByRole('button',{name:new RegExp('Fila 2, columna 4: '+(piso==='1'?'Escalera':'Baño'))})).toBeVisible();
 await expect(page.getByRole('button',{name:/Fila 1, columna 3: pasillo/})).toBeDisabled();
 }
 await page.getByRole('button',{name:'Renumerar por posición'}).click();
 await page.getByRole('button',{name:'Guardar distribución'}).click();
 await expect(page.getByRole('status').filter({hasText:'Plano guardado'})).toBeVisible();
 await page.screenshot({path:info.outputPath('plano-guardado.png'),fullPage:true});
 await page.reload();await page.locator('.flota-flex select').filter({has:page.locator('option[value=""]')}).selectOption({label:'2828 · QAQ-2828'});
 await expect(page.getByRole('button',{name:/Fila 2, columna 4: Escalera/})).toBeVisible();
 await expect(page.getByRole('button',{name:/Fila 1, columna 1: asiento 1,/})).toBeVisible();
 await page.locator('.flota-flex .ff-form select').selectOption('2');
 await expect(page.getByRole('button',{name:/Fila 2, columna 4: Baño/})).toBeVisible();
 await expect(page.getByRole('button',{name:/Fila 1, columna 1: asiento 3,/})).toBeVisible();
 await page.screenshot({path:info.outputPath('plano-recuperado.png'),fullPage:true});
});
