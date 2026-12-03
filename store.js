const scope = new URL('./', import.meta.url).pathname;
let opening;
function database() {
  if (!opening) opening = new Promise((resolve, reject) => {
    const req = indexedDB.open('agenda-padel:' + scope, 3);
    req.onupgradeneeded = event => {
      if (event.oldVersion > 0) return; // Existing one-hour reservations keep their original keys and times.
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
export const starts = [8,9.5,11,12.5,15,16.5,18,19.5,21,22.5];
export const turnMinutes = 90;
export const defaultPayment = 'Pendiente';
const paymentStates = [defaultPayment,'Abonada','Pagada'];
export const durationOf = row => row.duration ?? 60;
export function overlaps(a,b) {
  return a.date === b.date && a.court === b.court &&
    a.hour * 60 < b.hour * 60 + durationOf(b) && b.hour * 60 < a.hour * 60 + durationOf(a);
}
export function clean(row) {
  const validTime = row && (row.duration === turnMinutes ? starts.includes(row.hour) :
    row.duration === 60 && Number.isInteger(row.hour) && row.hour >= 8 && row.hour <= 22);
  if (!validTime || !validDate(row.date) ||
      ![1,2,3].includes(row.court) || typeof row.name !== 'string' || !row.name.trim() || row.name.length > 80 ||
      typeof row.note !== 'string' || row.note.length > 500) throw new Error('La copia contiene una reserva con datos inválidos.');
  const {date,hour,court,duration,payment=defaultPayment} = row;
  if (!paymentStates.includes(payment)) throw new Error('La reserva tiene un estado de pago inválido.');
  return {id:slotId(date,hour,court),date,hour,court,duration,payment,name:row.name.trim(),note:row.note.trim()};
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
    const req = store.index('fecha').getAll(id.split('/')[0]);
    let conflict = false;
    req.onsuccess = () => {
      const original = req.result.find(row => row.id === id);
      const occupied = next && req.result.some(row => row.id !== id && overlaps(row,next));
      if ((original?.revision ?? null) !== expected || occupied) { conflict = true; tx.abort(); return; }
      if (next) store.put({...next,revision:crypto.randomUUID()}); else store.delete(id);
    };
    tx.oncomplete = resolve;
    tx.onabort = () => reject(new Error(conflict ? 'Este turno cambió. Cierra la ficha y vuelve a abrirlo.' : 'No se pudo guardar. Comprueba el espacio disponible e inténtalo otra vez.'));
  });
}
export function backupRows(text) {
  let doc;
  try { doc = JSON.parse(text); } catch { throw new Error('Elige un archivo JSON exportado desde esta agenda.'); }
  if (!doc || doc.app !== 'agenda-padel' || ![1,2,3].includes(doc.version) || !Array.isArray(doc.reservas)) throw new Error('El archivo no es una copia compatible de esta agenda.');
  const seen = new Set();
  return doc.reservas.map(raw => {
    if (doc.version === 3 && !raw?.payment) throw new Error('Falta el estado de pago de una reserva.');
    const row = clean(doc.version === 1 ? {...raw,duration:60} : raw);
    if (seen.has(row.id)) throw new Error('La copia repite un turno. Revisa el archivo.');
    seen.add(row.id);
    return row;
  });
}
export function availableImports(rows,existing) {
  const groups = new Map();
  function group(row) {
    const key = row.date + '/' + row.court;
    if (!groups.has(key)) groups.set(key,[]);
    return groups.get(key);
  }
  for (const row of existing) group(row).push(row);
  return rows.filter(row => {
    const occupied = group(row);
    if (occupied.some(other => overlaps(row,other))) return false;
    occupied.push(row);
    return true;
  });
}
export async function restore(rows) {
  const db = await database();
  return new Promise((resolve,reject) => {
    const tx = db.transaction('reservas','readwrite');
    const store = tx.objectStore('reservas');
    let added = 0;
    const req = store.getAll();
    req.onsuccess = () => {
      for (const row of availableImports(rows,req.result)) {
        store.add({...row,revision:crypto.randomUUID()});
        added++;
      }
    };
    tx.oncomplete = () => resolve(added);
    tx.onabort = () => reject(new Error('La importación falló. Vuelve a intentarlo.'));
  });
}
