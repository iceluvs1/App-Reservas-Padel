# XTREME PÁDEL

Agenda compartida para anotar las reservas recibidas por WhatsApp. Abre un día, toca el **+** de la cancha y el horario, escribe el nombre, elige el estado de pago y guarda. Para actualizar el pago o cancelar una reserva, toca el nombre.

La agenda muestra las reservas pendientes en naranjo, las abonadas en azul y las pagadas en verde. Las reservas nuevas y las anteriores a esta función empiezan como pendientes. Los respaldos guardan el estado de pago.

Cada una de las tres canchas tiene diez turnos de 90 minutos. Comienzan a las 08:00, 09:30, 11:00, 12:30, 15:00, 16:30, 18:00, 19:30, 21:00 y 22:30. El último termina a medianoche. Las reservas de una hora de la versión anterior siguen visibles en su fecha y ocupan los turnos con los que coinciden.

## Usar en el iPhone

1. Abre el sitio en Safari. En **Compartir**, elige **Agregar a Inicio**. Si aparece **Abrir como app web**, actívalo.
2. Abre el ícono **XTREME PÁDEL** y elige **Continuar con Google** con tu cuenta autorizada. La sesión se conserva en esa instalación. La agenda compartida requiere conexión.
3. Desliza sobre la agenda hacia la izquierda para avanzar un día y hacia la derecha para retroceder. También puedes tocar un día de la semana o el mes para elegir otra fecha. Los cambios del día abierto se actualizan al guardar desde cualquier dispositivo autorizado.
4. Con cualquier cuenta autorizada, usa **Respaldos** para exportar la agenda o recuperar reservas desde un archivo previo. Se agregan únicamente turnos libres. El administrador puede ver los 50 cambios más recientes en **Actividad**.

## Configurar Firebase

1. Crea la base de datos predeterminada de Firestore en modo de producción. En Authentication activa **Google** y agrega `iceluvs1.github.io` a los dominios autorizados. Para probar con otro dominio, autorízalo también.
2. En Firestore publica el contenido de `firestore.rules` desde la pestaña **Reglas**.
3. En **Datos**, crea la colección `accesos`. Agrega un documento por cuenta. Usa como ID el correo de Google completo y en minúsculas. Agrega el campo `rol` de tipo cadena con `admin` para el administrador o `usuario` para cada operador. Puedes quitarle acceso a una persona eliminando su documento desde la consola.
4. Las colecciones `dias` y `actividad` se crean al guardar la primera reserva. Las reglas autorizan cada operación según la cuenta de Google verificada y el rol.

## Pasar las reservas del iPhone a la nube

1. Antes de publicar la versión compartida, abre la versión local desde el ícono que usabas y guarda el archivo de **Respaldos → Exportar reservas** en Archivos o iCloud Drive.
2. Después de iniciar sesión en la versión compartida, entra en **Respaldos → Importar una copia**, selecciona ese archivo y confirma. Si la importación se interrumpe, puedes repetirla con el mismo archivo. Los turnos que ya estén ocupados se conservan.
3. Revisa varios días y estados de pago de la copia antes de compartir el enlace con los operadores.

## Publicar en GitHub Pages

Sube los archivos de esta carpeta a la raíz de la rama **main**. En la configuración del repositorio, abre **Settings → Pages**, elige **Deploy from a branch**, selecciona **main** y **/(root)** y guarda. Abre la dirección HTTPS que indique GitHub. Las rutas son relativas y admiten la publicación en un subdirectorio.

GitHub Pages sirve los archivos de la app y Firebase guarda las reservas. Guarda fuera del repositorio los respaldos que contienen nombres. Al publicar cambios de la app, actualiza la versión de la caché en `sw.js`.
