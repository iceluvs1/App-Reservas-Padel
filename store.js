const scope = new URL('./', import.meta.url).pathname;
let opening;
function database() {
  if (!opening) opening = new Promise((resolve, reject) => {
    const req = indexedDB.open('agenda-padel:' + scope, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore('reservas', { keyPath: 'id' });
      store.createIndex('fecha', 'date');
    };
    req.onsuccess = () => {
      req.result.onversionchange = () => { req.result.close(); opening = undefined; };
      resolve(req.result);
    };
    req.onerror = () => { opening = undefined; reject(req.error); };
  });
  return opening;
}
export const dateKey = date => [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
export const parseDate = iso => new Date(iso + 'T12:00:00');
export const validDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && s >= '1900-01-01' && dateKey(parseDate(s)) === s;
export const slotId = (date,hour,court) => [date,hour,court].join('/');
export function clean(row) {
  if (!row || !validDate(row.date) || !Number.isInteger(row.hour) || row.hour < 8 || row.hour > 22 ||
      ![1,2,3].includes(row.court) || typeof row.name !== 'string' || !row.name.trim() || row.name.length > 80 ||
      typeof row.note !== 'string' || row.note.length > 500) throw new Error('La copia contiene una reserva con datos inválidos.');
  const {date,hour,court} = row;
  return {id:slotId(date,hour,court),date,hour,court,name:row.name.trim(),note:row.note.trim()};
}
export async function bookings(date) {
  const db = await database();
  return new Promise((resolve,reject) => {
    const store = db.transaction('reservas').objectStore('reservas');
    const req = date ? store.index('fecha').getAll(date) : store.getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
// Read the original version and write the change in the same transaction.
export async function change(id, expected, next) {
  const db = await database();
  return new Promise((resolve,reject) => {
    const tx = db.transaction('reservas','readwrite');
    const store = tx.objectStore('reservas');
    const req = store.get(id);
    let conflict = false;
    req.onsuccess = () => {
      if ((req.result?.revision ?? null) !== expected) { conflict = true; tx.abort(); return; }
      if (next) store.put({...next,revision:crypto.randomUUID()}); else store.delete(id);
    };
    tx.oncomplete = resolve;
    tx.onabort = () => reject(new Error(conflict ? 'Este turno cambió. Cierra la ficha y vuelve a abrirlo.' : 'No se pudo guardar. Comprueba el espacio disponible e inténtalo otra vez.'));
  });
}
export function backupRows(text) {
  let doc;
  try { doc = JSON.parse(text); } catch { throw new Error('Elige un archivo JSON exportado desde esta agenda.'); }
  if (!doc || doc.app !== 'agenda-padel' || doc.version !== 1 || !Array.isArray(doc.reservas)) throw new Error('El archivo no es una copia compatible de esta agenda.');
  const seen = new Set();
  return doc.reservas.map(raw => {
    const row = clean(raw);
    if (seen.has(row.id)) throw new Error('La copia repite un turno. Revisa el archivo.');
    seen.add(row.id);
    return row;
  });
}
export async function restore(rows) {
  const db = await database();
  return new Promise((resolve,reject) => {
    const tx = db.transaction('reservas','readwrite');
    const store = tx.objectStore('reservas');
    let added = 0;
    for (const row of rows) {
      const req = store.getKey(row.id);
      req.onsuccess = () => {
        if (req.result !== undefined) return;
        store.add({...row,revision:crypto.randomUUID()});
        added++;
      };
    }
    tx.oncomplete = () => resolve(added);
    tx.onabort = () => reject(new Error('La importación falló. Vuelve a intentarlo.'));
  });
}
