import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  GoogleAuthProvider, browserLocalPersistence, getAuth, onIdTokenChanged,
  setPersistence, signInWithPopup, signOut
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  collection, doc, getDocsFromServer, getFirestore, limit, onSnapshot,
  orderBy, query, runTransaction, serverTimestamp, documentId, where
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import {availableImports, overlaps} from './store.js';

const firebase = initializeApp({
  apiKey: 'AIzaSyCR4V027omUaatl0dDmxtQgDpUm5_wkucU',
  authDomain: 'xtreme-padel.firebaseapp.com',
  projectId: 'xtreme-padel',
  appId: '1:895341706527:web:0b2ec09594857d084f042a'
});

const auth = getAuth(firebase);
const db = getFirestore(firebase);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({prompt:'select_account'});

export async function connect(onAccess, onError) {
  await setPersistence(auth, browserLocalPersistence);
  let stopRole;
  return onIdTokenChanged(auth, user => {
    stopRole?.();
    if (!user) {
      onAccess(null);
      return;
    }
    if (!user.emailVerified || !user.email) {
      onAccess({user, role:null});
      return;
    }
    onAccess({user});
    const reference = doc(db, 'accesos', user.email.toLowerCase());
    stopRole = onSnapshot(reference, {includeMetadataChanges:true}, snapshot => {
      if (snapshot.metadata.fromCache) return;
      const role = snapshot.data()?.rol;
      onAccess({user, role:role === 'admin' || role === 'usuario' ? role : null});
    }, error => {
      if (error.code === 'permission-denied') onAccess({user, role:null});
      else onError(error);
    });
  }, onError);
}

export const login = () => signInWithPopup(auth, provider);
export const logout = () => signOut(auth);

const day = date => doc(db, 'dias', date);
const rowsOf = snapshot => snapshot.data()?.reservas ?? {};
const rowKey = id => id.split('/').slice(1).join('-');

export function observeDates(dates, onDays, onError) {
  const single = dates.length === 1;
  const source = single ? day(dates[0]) : query(collection(db, 'dias'), where(documentId(), 'in', dates));
  return onSnapshot(source, {includeMetadataChanges:true}, snapshot => {
    // Only a complete server result confirms which dates have no bookings.
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    const docs = single ? [snapshot] : snapshot.docs;
    const days = new Map(dates.map(date => [date, []]));
    for (const item of docs) days.set(item.id, Object.values(rowsOf(item)));
    onDays(days);
  }, onError);
}

export async function bookings() {
  const days = await getDocsFromServer(collection(db, 'dias'));
  return days.docs.flatMap(snapshot => Object.values(rowsOf(snapshot)));
}

function saveDay(transaction, reference, rows, action, details) {
  const event = doc(collection(db, 'actividad'));
  transaction.set(reference, {reservas:rows, ultimoCambio:event.id});
  transaction.set(event, {
    fecha:reference.id, accion:action, correo:auth.currentUser.email.toLowerCase(),
    instante:serverTimestamp(), ...details
  });
}

export async function change(id, expected, next) {
  const reference = day(id.split('/')[0]);
  const key = rowKey(id);
  await runTransaction(db, async transaction => {
    const rows = {...rowsOf(await transaction.get(reference))};
    const original = rows[key];
    const occupied = next && Object.values(rows).some(row => row.id !== id && overlaps(row, next));
    if ((original?.revision ?? null) !== expected || occupied || (!original && !next)) {
      throw new Error('Este turno cambió. Cierra la ficha y vuelve a abrirlo.');
    }
    if (next) rows[key] = {...next, revision:crypto.randomUUID()};
    else delete rows[key];
    const action = next ? (original ? 'edicion' : 'reserva') : 'cancelacion';
    saveDay(transaction, reference, rows, action, {turno:key});
  });
}

export async function restore(rows) {
  const byDay = new Map();
  for (const row of rows) {
    if (!byDay.has(row.date)) byDay.set(row.date, []);
    byDay.get(row.date).push(row);
  }
  let added = 0;
  try {
    for (const [date, candidates] of byDay) {
      const reference = day(date);
      added += await runTransaction(db, async transaction => {
        const rows = {...rowsOf(await transaction.get(reference))};
        const accepted = availableImports(candidates, Object.values(rows));
        if (accepted.length === 0) return 0;
        for (const row of accepted) rows[rowKey(row.id)] = {...row, revision:crypto.randomUUID()};
        saveDay(transaction, reference, rows, 'importacion', {cantidad:accepted.length});
        return accepted.length;
      });
    }
  } catch (error) {
    if (!added) throw error;
    throw new Error('Se añadieron '+added+' reservas. Vuelve a importar la misma copia para completar las que falten.');
  }
  return added;
}

export async function activity() {
  const recent = query(collection(db, 'actividad'), orderBy('instante', 'desc'), limit(50));
  return (await getDocsFromServer(recent)).docs.map(snapshot => snapshot.data());
}
