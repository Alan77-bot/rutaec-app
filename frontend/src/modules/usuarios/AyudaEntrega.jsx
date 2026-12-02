// Aviso común mientras se espera un correo de RutaEC (CC-09). No depende del proveedor:
// cualquier bandeja puede tardar o filtrar el mensaje como no deseado.
export default function AyudaEntrega() {
  return (
    <p className="auth-nota" role="note">
      ¿No te llega? Puede tardar unos minutos. Revisa también la carpeta de correo no deseado o
      spam (en Outlook y Hotmail suele llegar ahí) y busca el remitente <b>RutaEC</b>. Si lo
      encuentras, márcalo como seguro para recibir los siguientes.
    </p>
  )
}
