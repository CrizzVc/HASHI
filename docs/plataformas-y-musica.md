# Plataformas y música en HASHI

## Importar juegos en Windows

Abre **Configuración → Plataformas** y pulsa el botón de búsqueda de Epic o Microsoft Store y Xbox. Revisa la selección y pulsa **Importar**. Encontrarás los juegos en la biblioteca local. Para actualizar la lista después de instalar más juegos, vuelve a buscar.

- Epic usa los manifiestos locales del launcher y comprueba que exista el ejecutable.
- Microsoft usa los paquetes registrados para el usuario actual, sus manifiestos y los accesos del menú Inicio. Puede omitir juegos sin indicadores de Xbox o incluir aplicaciones con funciones de Xbox.
- HASHI delega la apertura en Epic Games Launcher o Windows. No mide el tiempo de juego de estos dos tipos de accesos. Si falta una portada, puedes editarla desde la biblioteca.

## Vincular el perfil de Epic

HASHI verifica el perfil y cifra la sesión con safeStorage en el proceso principal. **Desvincular** borra la sesión local e intenta revocarla en Epic. La vinculación no concede acceso a la lista completa de compras. Consulta [la guía de integración](epic.md) para sincronizar instalaciones e importar un catálogo JSON.

Para desarrollo local, configura una aplicación propia de [Epic Account Services](https://dev.epicgames.com/docs/epic-online-services/accounts-and-social/eos-epic-account-services/getting-started) con permiso de perfil básico y la URL de retorno exacta `http://127.0.0.1:47836/epic`. La integración necesita que el cliente admita ese retorno local.

En Windows, cierra HASHI y ejecuta `npm.cmd run dev:epic` desde `frontend`. Introduce Client ID, Deployment ID y Client Secret del cliente de HASHI. El comando oculta el secreto al escribirlo y solo lo utiliza durante esa ejecución. No introduzcas la contraseña de tu cuenta de Epic.

También puedes definir en el entorno del proceso principal las variables `HASHI_EPIC_CLIENT_ID`, `HASHI_EPIC_CLIENT_SECRET` y `HASHI_EPIC_DEPLOYMENT_ID`. Reinicia HASHI y elige **Vincular cuenta**. Completa la autorización en el navegador en tres minutos. No incluyas secretos en Git, en el renderer ni en el instalador. Para distribuir un cliente confidencial, lleva el intercambio del código a un servidor propio.

## Música y apertura

En **Configuración → Música**, importa archivos locales, elige Inicio o un juego y pulsa **Asignar** junto a una pista. El reproductor espera 350 ms de selección estable y repite el audio hasta que cambies de pista o salgas. Al perder el foco de la ventana, la reproducción se pausa. La eliminación afecta solo a la copia de HASHI y a las asignaciones de esa pista.

Al iniciar un juego, HASHI muestra su imagen o nombre y se funde a negro antes de enviar la orden de apertura. La transición dura unos 1,55 segundos. El tiempo que tarde después la ventana del juego depende de Windows y del cliente. Los programas y las instalaciones de Steam omiten la transición.

## Pruebas

Desde `frontend` con Node compatible con TypeScript nativo y dependencias instaladas, ejecuta en PowerShell

```powershell
npm.cmd run typecheck
node --test tests/storeGames.test.mjs tests/epic.test.mjs
.\node_modules\.bin\electron.cmd tests/epicSmoke.cjs
.\node_modules\.bin\electron.cmd tests/launcherSmoke.cjs
```

La prueba de Electron usa una ventana fuera de pantalla y simula el audio, la lista de juegos y la apertura. No utiliza cuentas reales.
