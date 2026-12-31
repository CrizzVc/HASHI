# Epic Games en HASHI para Windows

## Qué funciona y qué falta

HASHI sincroniza instalaciones de Epic en la misma biblioteca que los juegos locales. Puede importar títulos sin instalar desde un archivo JSON proporcionado por el usuario. La vinculación acredita una identidad de Epic Account Services (EAS). No está implementada la enumeración de compras de toda la cuenta. No confundas un catálogo importado con una verificación de propiedad.

La [API de comercio de Epic](https://dev.epicgames.com/docs/web-api-ref/ecom-web-apis) documenta derechos de un producto y su entorno. No se ha verificado un permiso de EAS que enumere toda la biblioteca de la tienda para un cliente de terceros. Para completar esa parte hace falta acceso autorizado al servicio de biblioteca y catálogo, documentación de su alcance y una cuenta de pruebas con juegos. El permiso de perfil básico por sí solo no resuelve este requisito.

## Cómo probar en Windows

1. En la carpeta `frontend`, con las dependencias instaladas, ejecuta `npm.cmd run dev`. Abre **Ajustes → Plataformas**. La detección local funciona sin cuenta.
2. Activa **Detectar instalaciones locales** e **Importar juegos instalados**. Pulsa **Sincronizar biblioteca**. Revisa los recuentos y la biblioteca local. Para elegir títulos individuales usa **Elegir instalados de Epic** en lugar de sincronizar todos.
3. Edita el nombre o la portada de un juego, vuelve a sincronizar y comprueba que conserve el cambio. Activa **Sincronizar al iniciar** y reinicia HASHI. El ajuste solo controla la sincronización local y la caché.
4. Para probar un título sin instalar, activa **Importar juegos no instalados desde JSON**, pulsa **Elegir catálogo JSON** y selecciona un archivo en el formato de abajo. Debe aparecer como **No instalado** y con el botón de juego deshabilitado.
5. Una instalación con el mismo identificador debe actualizar ese registro. Después de una desinstalación confirmada, la siguiente sincronización conserva el título y sus horas. Si no se puede demostrar que se ha desinstalado, HASHI conserva el estado previo.
6. Para vincular una cuenta real, configura el cliente propio siguiendo [la guía de plataformas](plataformas-y-musica.md). Pulsa **Vincular cuenta**, completa la autorización en el navegador y vuelve a Ajustes. Reinicia y abre el panel para verificar la sesión restaurada. Prueba **Desvincular**. No hace falta proporcionar contraseñas en HASHI.

## Formato del catálogo local

Este es un formato de HASHI, no un archivo que Epic prometa exportar. Usa datos de los que dispongas legítimamente. Sustituye los identificadores ficticios por los originales. Un archivo válido reemplaza la caché de metadatos para futuras sincronizaciones. Ningún título desaparece por omisión en un archivo nuevo.

```json
[
  {
    "asset": {
      "appName": "Demo",
      "namespace": "ejemplo",
      "catalogItemId": "123",
      "sandboxType": "PUBLIC"
    },
    "catalog": {
      "title": "Juego de ejemplo",
      "categories": [{ "path": "applications" }],
      "description": "Prueba local",
      "releaseDate": "2025-01-01"
    }
  }
]
```

Se admiten imágenes HTTPS opcionales en `cover`, `background` o `keyImages` del catálogo. El límite del archivo es 32 MiB. No se aceptan rutas de ejecución desde este formato. La caché `epic-metadata.json` se reutiliza si está habilitada la opción de no instalados. Desactívala antes de retirar de forma permanente un título de la biblioteca que siga en la caché.

## Auditoría y arquitectura

El repositorio usa Electron, TypeScript y React. No contiene la base de datos ni el gestor de sesiones de WConsole. En HASHI, `App.tsx` administra la selección, edición, eliminación y lanzamiento. El proceso principal lee y guarda `userData/games.json` mediante `get-games` y `save-games`. El backend de HASHI no aporta un servicio de biblioteca de Epic. Los ajustes se aplican al perfil local de HASHI. La desvinculación conserva los juegos locales y el catálogo aportado por el usuario.

| Archivo bajo frontend/src | Función |
| --- | --- |
| main/epicLink.ts | Consentimiento externo con estado aleatorio y retorno solo en loopback durante tres minutos |
| main/epicAccount.ts | Intercambio, verificación de identidad, renovación y revocación |
| main/storeGames.ts | Manifiestos y registro de instalaciones de Windows |
| main/epicCatalog.ts | Filtros, normalización y combinación de registros |
| main/epicSync.ts | IPC, opciones, caché, estado y persistencia |
| main/index.ts | Registro de servicios y protección de la ruta de lanzamiento existente |
| preload/index.ts, preload/index.d.ts, preload/epic.d.ts | Métodos y contratos tipados sin credenciales |
| renderer/src/App.tsx | Inicio automático, estado en biblioteca y detalle, bloqueo antes del splash |
| renderer/src/components/StoreSettings.tsx, renderer/src/components/EpicSettings.tsx | Controles, perfil, resultados y errores |
| renderer/src/translations.ts | Español e inglés |

La sesión usa las [API de autenticación de Epic](https://dev.epicgames.com/docs/web-api-ref/authentication). Al abrir el panel, se comprueba la identidad con el servicio de cuentas. Si el token ha caducado se solicita su renovación cuando se dispone de un token de renovación. Ante un error de red se conserva el perfil cifrado sin afirmar que esté conectado. Al desvincular se borra el archivo local y se solicita la revocación, que puede fallar si el equipo está sin conexión.

El proceso principal protege el archivo `session.bin` mediante [safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) bajo `appData/.eas-profiles/<identificador del perfil>`, fuera de la raíz de medios de HASHI. No hay alternativa de almacenamiento en claro. En Windows el cifrado protege frente a otras cuentas del equipo, sin aislar de otros procesos del mismo usuario. El secreto del cliente de desarrollo no debe distribuirse con la aplicación.

Los canales `epic:login`, `epic:logout`, `epic:get-account-status`, `epic:sync-library`, `epic:get-sync-status`, `epic:get-library-settings` y `epic:update-library-settings` comprueban la ventana, el marco y el origen. El estado queda en `epic-report.json` y las opciones en `epic-options.json`. La sincronización relee la biblioteca antes de guardar y sustituye el archivo mediante un temporal. Una biblioteca ilegible aborta la operación.

## Qué se adaptó de Playnite

- [EpicLibrary.cs](https://github.com/JosefNemec/PlayniteExtensions/blob/master/source/Libraries/EpicLibrary/EpicLibrary.cs) combina aplicaciones y catálogo, filtra activos de Unreal, entornos privados, complementos no ejecutables y extras. HASHI también descarta herramientas y productos gestionados por otros clientes en la importación JSON.
- [EpicAccountClient.cs](https://github.com/JosefNemec/PlayniteExtensions/blob/master/source/Libraries/EpicLibrary/Services/EpicAccountClient.cs) pagina activos por cursor y consulta el catálogo por espacio de nombres e identificador. Playnite conserva caché por versión. HASHI utiliza solo el catálogo local normalizado. No llama a servicios privados ni reutiliza la identidad del cliente de Playnite.
- [EpicLauncher.cs](https://github.com/JosefNemec/PlayniteExtensions/blob/master/source/Libraries/EpicLibrary/EpicLauncher.cs) contrasta los manifiestos con el registro global. HASHI consulta las carpetas de Epic bajo ProgramData y usa la ubicación de cada instalación, incluso en otra unidad. Si faltan el registro, el manifiesto o la unidad, una lectura parcial no basta para declarar una desinstalación. La detección necesita un manifiesto con ejecutable para agregar un juego.
- [EpicLibrarySettingsViewModel.cs](https://github.com/JosefNemec/PlayniteExtensions/blob/master/source/Libraries/EpicLibrary/EpicLibrarySettingsViewModel.cs) sirve de referencia funcional para las opciones. HASHI conserva la interfaz React y la navegación del panel existente. No se añadió una dependencia de Playnite.

Se identifica por `appName`, por el par `namespace/catalogItemId` o por coincidencia del ejecutable manual normalizado. No se compara solo el título. Se conservan el ID anterior, el ejecutable manual, los campos personales y los metadatos editados. La ruta de Epic usa el protocolo existente y no inicia una segunda sesión de seguimiento. Una aplicación adquirida mediante otra tienda sigue siendo un registro de esa tienda.

## Validación

Desde `frontend` con Node 26 y Electron instalado

```powershell
npm.cmd run typecheck
node --test tests/storeGames.test.mjs tests/epic.test.mjs
.\node_modules\.bin\electron.cmd tests/epicSmoke.cjs
.\node_modules\.bin\electron.cmd tests/launcherSmoke.cjs
.\node_modules\.bin\electron-vite.cmd build
```

Las pruebas usan registros sintéticos. La prueba de Epic ejecuta el cifrado de Windows y el IPC de Electron con un perfil temporal. Genera a propósito errores EPIC_SETTINGS y EPIC_SAVE para confirmar que rechaza entradas incorrectas. La prueba de interfaz simula los servicios y el lanzamiento. Ninguna sustituye una prueba de extremo a extremo con una cuenta real, un juego instalado, un mando físico o una versión firmada.
