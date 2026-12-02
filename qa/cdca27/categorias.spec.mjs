import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
const tokens=JSON.parse(readFileSync(new URL('./sessions.json',import.meta.url)));
const catalog='/cooperativa?seccion=categorias';
async function session(page,i){await page.context().clearCookies();await page.context().addCookies([{name:'rutaec_sesion',value:tokens[i],url:'http://localhost:5173',httpOnly:true}]);}
async function open(page,i=0){await session(page,i);await page.goto(catalog);await expect(page.getByRole('heading',{name:'Categorías de asiento',exact:true})).toBeVisible();}
async function capture(page,info,name){await page.screenshot({path:info.outputPath(name+'.png'),fullPage:true});}
test('QA-01–08 catálogo real, validaciones, edición y persistencia',async({page},info)=>{
 await open(page);await expect(page.getByText(/^NORMAL ·/)).toBeVisible();await expect(page.getByText(/^VIP ·/)).toBeVisible();
 const name=page.getByLabel('Nombre',{exact:true});await expect(name).toHaveAttribute('required','');await expect(name).toHaveAttribute('maxlength','60');await expect(page.getByLabel(/Condiciones de la categoría/)).toHaveAttribute('maxlength','2000');
 await expect(page.getByLabel('Color',{exact:true})).toHaveAttribute('type','color');
 await page.getByRole('button',{name:'Crear categoría'}).click();expect(await name.evaluate(e=>e.validity.valueMissing)).toBe(true);
 await name.fill('Premium QA Browser');await page.getByLabel('Color',{exact:true}).fill('#9333ea');await page.getByLabel(/Condiciones de la categoría/).fill('Prueba aislada');await page.getByRole('button',{name:'Crear categoría'}).click();
 const card=page.locator('article').filter({has:page.getByRole('heading',{name:'Premium QA Browser',exact:true})});await expect(card).toBeVisible();const code=(await card.innerText()).match(/CAT_\d+/)[0];await capture(page,info,'catalogo');
 await card.getByRole('button').click();await name.fill('Premium Plus QA Browser');await page.getByRole('button',{name:'Guardar cambios'}).click();await expect(page.locator('article').filter({hasText:'Premium Plus QA Browser'})).toContainText(code);
 await page.reload();await expect(page.getByRole('heading',{name:'Premium Plus QA Browser',exact:true})).toBeVisible();await capture(page,info,'edicion');
});
test('QA-09–17 plano real y ciclo de categoría',async({page},info)=>{
 await open(page);await page.goto('/cooperativa?seccion=asientos');await page.getByRole('button',{name:'Elegir bus'}).click();await page.getByRole('button',{name:/Unidad 2727/}).click();
 const seat=page.locator('button[title^="Editar asiento 1 —"]');await seat.click();await page.locator('label').filter({hasText:/^Categoría/}).locator('select').selectOption({label:'Premium Plus QA Browser'});await page.getByLabel('Preferencial',{exact:true}).check();await page.getByLabel('Accesible',{exact:true}).check();await page.getByRole('button',{name:'Aplicar cambios'}).click();await expect(seat).toHaveAttribute('title',/Premium Plus QA Browser.*Accesible.*Preferencial/);await expect(seat).toHaveCSS('background-color','rgb(147, 51, 234)');await capture(page,info,'plano-color');
 await page.getByRole('button',{name:'Guardar distribución'}).click();await page.getByRole('button',{name:'Confirmar y guardar'}).click();await expect(page.getByRole('button',{name:'Guardar distribución'})).toBeDisabled();
 await page.goto(catalog);await page.getByRole('button',{name:'Editar Premium Plus QA Browser'}).click();await page.getByLabel('Activa',{exact:true}).uncheck();await page.getByRole('button',{name:'Guardar cambios'}).click();await expect(page.getByRole('alert')).toBeVisible();await capture(page,info,'rechazo-en-uso');
 await page.goto('/cooperativa?seccion=asientos');await page.getByRole('button',{name:'Elegir bus'}).click();await page.getByRole('button',{name:/Unidad 2727/}).click();await expect(seat).toHaveAttribute('title',/Premium Plus QA Browser/);await seat.click();await page.locator('label').filter({hasText:/^Categoría/}).locator('select').selectOption('NORMAL');await page.getByRole('button',{name:'Aplicar cambios'}).click();await page.getByRole('button',{name:'Guardar distribución'}).click();await page.getByRole('button',{name:'Confirmar y guardar'}).click();await expect(page.getByRole('button',{name:'Guardar distribución'})).toBeDisabled();
 await page.goto(catalog);await page.getByRole('button',{name:'Editar Premium Plus QA Browser'}).click();await page.getByLabel('Activa',{exact:true}).uncheck();await page.getByRole('button',{name:'Guardar cambios'}).click();await expect(page.locator('article').filter({hasText:'Premium Plus QA Browser'})).toContainText('Inactiva');
 await page.goto('/cooperativa?seccion=asientos');await page.getByRole('button',{name:'Elegir bus'}).click();await page.getByRole('button',{name:/Unidad 2727/}).click();await seat.click();await expect(page.locator('label').filter({hasText:/^Categoría/}).locator('select').locator('option').filter({hasText:'Premium Plus QA Browser'})).toHaveCount(0);
 await page.goto(catalog);await page.getByRole('button',{name:'Editar Premium Plus QA Browser'}).click();await page.getByLabel('Activa',{exact:true}).check();await page.getByRole('button',{name:'Guardar cambios'}).click();await expect(page.locator('article').filter({hasText:'Premium Plus QA Browser'})).toContainText('· Activa');
});
test('QA-18–21 aislamiento y roles con sesiones reales',async({page},info)=>{
 await open(page,0);await expect(page.getByRole('heading',{name:'Premium Plus QA Browser',exact:true})).toBeVisible();await open(page,1);await expect(page.getByText(/^NORMAL ·/)).toBeVisible();await expect(page.getByRole('heading',{name:'Premium Plus QA Browser',exact:true})).toHaveCount(0);await capture(page,info,'cooperativa-b');
 for(const i of [2,3]){await session(page,i);await page.goto(catalog);await expect(page).toHaveURL(/acceso-denegado/);await capture(page,info,'rol-'+i);}
});
test('QA-22–23 boleto emitido y PDF',async()=>{test.skip(true,'Pendiente fixture de boleto emitido y comparación PDF; reserva histórica cubierta por integración SQL, no equivale a boleto emitido.');});
test('QA-24–25 protección y regresión',async()=>{test.skip(true,'Protección de viajes y flujo de compra completo requieren prueba E2E adicional; CI general previo y suites API son evidencia complementaria.');});
