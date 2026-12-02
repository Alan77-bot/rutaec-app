import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fueraDelAlcanceDelChofer } from "./alcance-chofer.js";

describe("alcance del rol chofer", () => {
  it("deja pasar su cuenta, sus avisos y su módulo", () => {
    for (const url of ["/api/usuarios/yo", "/api/usuarios/perfil", "/api/usuarios/perfil/clave", "/api/notificaciones?x=1", "/api/chofer", "/api/chofer/viajes"]) {
      assert.equal(fueraDelAlcanceDelChofer("chofer", url), false, url);
    }
  });

  it("bloquea todo lo demás, incluso rutas parecidas", () => {
    for (const url of ["/api/pagos", "/api/boletos/mios", "/api/choferes", "/api/oficinistas", "/api/administracion/usuarios", "/api/choferesx", "/api/CHOFERES", "/api/usuariosx"]) {
      assert.equal(fueraDelAlcanceDelChofer("chofer", url), true, url);
    }
  });

  it("no cambia nada para los demás roles", () => {
    for (const rol of ["admin", "cooperativa", "oficinista", "usuario"]) {
      assert.equal(fueraDelAlcanceDelChofer(rol, "/api/pagos"), false, rol);
    }
  });
});
