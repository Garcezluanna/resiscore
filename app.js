import { db, rtdb } from "./firebase.js";
import {
  getDocs,
  collection,
  addDoc,
  serverTimestamp,
  onSnapshot,
} from "firebase/firestore";
import {
  ref,
  push,
  get,
  onValue,
} from "firebase/database";

const statusEl = document.getElementById("status");
const firestoreRef = collection(db, "users");
const rtdbRef = ref(rtdb, "resiscore");

function setStatus(msg) {
  statusEl.textContent = msg;
}

// --- Firestore: escrita/leitura de uma coleção de usuários ---
async function addUser(name, email) {
  try {
    const docRef = await addDoc(firestoreRef, {
      name,
      email,
      createdAt: serverTimestamp(),
    });
    console.log("Usuário salvo no Firestore:", docRef.id);
  } catch (err) {
    console.error("Erro ao salvar no Firestore:", err);
  }
}

async function loadUsers() {
  try {
    const snap = await getDocs(firestoreRef);
    console.log("Usuários do Firestore:", snap.size);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    console.error("Erro ao ler do Firestore:", err);
    return [];
  }
}

// --- Realtime Database: leitura em tempo real ---
function watchDatabase() {
  onValue(rtdbRef, (snap) => {
    const data = snap.val();
    console.log("Atualização do Realtime Database:", data);
    setStatus(
      data
        ? `Conectado! ${JSON.stringify(data)}`
        : "Conectado. Nenhum dado ainda."
    );
  });
}

// --- Uso de exemplo ao carregar ---
loadUsers();
watchDatabase();

export { addUser, loadUsers };
