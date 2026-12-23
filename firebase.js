import { initializeApp } from "firebase/app";
import { getFirestore, getDatabase } from "firebase/firestore";

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyD_CDx82Ay4ZsQWzb8ON8a9uje6lxfa47I",
  authDomain: "resiscore-a0717.firebaseapp.com",
  projectId: "resiscore-a0717",
  storageBucket: "resiscore-a0717.firebasestorage.app",
  messagingSenderId: "1026433481593",
  appId: "1:1026433481593:web:7b0773418d305afda6cda8",
  measurementId: "G-GF07YZXF3V"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

export const db = getFirestore(app);
export const rtdb = getDatabase(app);

export default app;
