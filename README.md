# XTREME PÁDEL

Agenda personal para anotar en el iPhone las reservas recibidas por WhatsApp. Abre un día, toca el **+** de la cancha y el horario, escribe el nombre, elige el estado de pago y guarda. Para actualizar el pago o cancelar una reserva, toca el nombre.

La agenda muestra las reservas pendientes en naranjo, las abonadas en azul y las pagadas en verde. Las reservas nuevas y las anteriores a esta función empiezan como pendientes. Los respaldos guardan el estado de pago.

Cada una de las tres canchas tiene diez turnos de 90 minutos. Comienzan a las 08:00, 09:30, 11:00, 12:30, 15:00, 16:30, 18:00, 19:30, 21:00 y 22:30. El último termina a medianoche. Las reservas de una hora de la versión anterior siguen visibles en su fecha y ocupan los turnos con los que coinciden.

## Usar en el iPhone

1. Abre el sitio en Safari. En **Compartir**, elige **Agregar a Inicio**. Si aparece **Abrir como app web**, actívalo.
2. Abre el ícono **XTREME PÁDEL** desde la pantalla de inicio con conexión antes de cargar reservas. Usa siempre ese ícono. La app instalada y la pestaña de Safari pueden tener almacenamientos separados.
3. Toca un día de la semana o el mes para elegir otra fecha. Las reservas se conservan al cambiar de semana, mes y año. Tras la primera carga completa puedes abrir la app sin conexión.
4. En **Respaldos**, elige **Exportar reservas** y guarda el archivo JSON en Archivos o iCloud Drive. Para recuperar los datos en esta instalación o en otro teléfono, elige **Importar una copia**, revisa el resumen y confirma. Se agregan únicamente turnos libres.

## Publicar en GitHub Pages

Sube los archivos de esta carpeta a la raíz de la rama **main**. En la configuración del repositorio, abre **Settings → Pages**, elige **Deploy from a branch**, selecciona **main** y **/(root)** y guarda. Abre la dirección HTTPS que indique GitHub. Las rutas son relativas y admiten la publicación en un subdirectorio.

GitHub Pages sirve el código estático. Cada instalación conserva sus propias reservas en IndexedDB. Quien abra el enlace en otro dispositivo verá su propia agenda. Guarda las copias que contienen nombres fuera del repositorio. Para publicar cambios de la app, actualiza la versión de la caché en `sw.js`.
