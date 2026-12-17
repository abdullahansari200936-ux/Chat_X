import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc, collection, query, where, orderBy, limit,
  onSnapshot, serverTimestamp, writeBatch } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const auth = getAuth(initializeApp(firebaseConfig));
const db = getFirestore();
const $ = s => document.querySelector(s);
const S = { uid: null, me: null, out: [], inc: [], chats: [], cur: null, unsubMsgs: null, unsubs: [] };
const ls = (k, v) => v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v);
const fakeEmail = u => u + "@vartalaap.app";
const THEMES = ["dark", "light", "ocean", "sunset", "forest"];
const BGS = {
  none: "", night: "linear-gradient(160deg,#0f2027,#2c5364)", sunset: "linear-gradient(160deg,#ff9966,#ff5e62)",
  forest: "linear-gradient(160deg,#134e5e,#71b280)", candy: "linear-gradient(160deg,#ee9ca7,#ffdde1)",
  grape: "linear-gradient(160deg,#41295a,#2f0743)"
};

function toast(t) { const e = $("#toast"); e.textContent = t; e.classList.remove("hidden"); setTimeout(() => e.classList.add("hidden"), 2500); }
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
function avatar(name) { return el("div", "avatar", (name || "?")[0].toUpperCase()); }

/* ---------- AUTH ---------- */
let mode = "login", signingUp = false;
$("#authToggle").onclick = e => {
  e.preventDefault();
  mode = mode === "login" ? "signup" : "login";
  const s = mode === "signup";
  $("#displayName").classList.toggle("hidden", !s);
  $("#authBtn").textContent = s ? "अकाउंट बनाएँ" : "लॉगिन";
  $("#authTitle").textContent = s ? "नया अकाउंट बनाएँ" : "अपने अकाउंट में लॉगिन करें";
  $("#authToggle").textContent = s ? "पहले से अकाउंट है? लॉगिन" : "नया अकाउंट बनाएँ";
  $("#authErr").textContent = "";
};
$("#authForm").onsubmit = async e => {
  e.preventDefault();
  const err = m => $("#authErr").textContent = m;
  const u = $("#username").value.trim().toLowerCase(), p = $("#password").value;
  if (!/^[a-z0-9_]{3,20}$/.test(u)) return err("Username 3-20 अक्षर का हो: a-z, 0-9, _");
  if (p.length < 6) return err("Password कम से कम 6 अक्षर का हो");
  try {
    if (mode === "signup") {
      if ((await getDoc(doc(db, "usernames", u))).exists()) return err("यह username पहले से लिया जा चुका है");
      signingUp = true;
      const c = await createUserWithEmailAndPassword(auth, fakeEmail(u), p);
      const b = writeBatch(db);
      b.set(doc(db, "users", c.user.uid), { username: u, displayName: $("#displayName").value.trim() || u, createdAt: serverTimestamp() });
      b.set(doc(db, "usernames", u), { uid: c.user.uid });
      await b.commit();
      signingUp = false;
      boot(c.user);
    } else {
      await signInWithEmailAndPassword(auth, fakeEmail(u), p);
    }
  } catch (x) {
    signingUp = false;
    err(x.code === "auth/invalid-credential" ? "Username या password गलत है" : x.message);
  }
};
onAuthStateChanged(auth, u => { if (!signingUp) boot(u); });
$("#logoutBtn").onclick = () => signOut(auth);

async function boot(user) {
  S.unsubs.forEach(f => f()); S.unsubs = [];
  if (S.unsubMsgs) S.unsubMsgs();
  if (!user) { S.uid = null; $("#app").classList.add("hidden"); $("#auth").classList.remove("hidden"); return; }
  S.uid = user.uid;
  S.me = (await getDoc(doc(db, "users", S.uid))).data();
  $("#auth").classList.add("hidden"); $("#app").classList.remove("hidden");
  $("#meName").textContent = S.me.displayName; $("#meUser").textContent = "@" + S.me.username;
  S.unsubs.push(
    onSnapshot(query(collection(db, "friendRequests"), where("from", "==", S.uid)), s => { S.out = s.docs.map(d => ({ id: d.id, ...d.data() })); renderFriends(); }),
    onSnapshot(query(collection(db, "friendRequests"), where("to", "==", S.uid)), s => { S.inc = s.docs.map(d => ({ id: d.id, ...d.data() })); renderFriends(); }),
    onSnapshot(query(collection(db, "chats"), where("members", "array-contains", S.uid)), s => { S.chats = s.docs.map(d => ({ id: d.id, ...d.data() })); renderChats(); })
  );
  applySettings(); buildSettings();
}

/* ---------- NAV ---------- */
document.querySelectorAll("nav button").forEach(b => b.onclick = () => {
  document.querySelectorAll("nav button").forEach(x => x.classList.toggle("active", x === b));
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("hidden", v.id !== "v-" + b.dataset.tab));
});
$("#backBtn").onclick = () => { document.body.classList.remove("chat-open"); closeChat(); };

/* ---------- FRIENDS ---------- */
const friends = () => [...S.out, ...S.inc].filter(r => r.status === "accepted").map(r => {
  const mine = r.from === S.uid;
  return { uid: mine ? r.to : r.from, name: mine ? r.toName : r.fromName, pair: r.id };
});

function renderFriends() {
  const reqs = S.inc.filter(r => r.status === "pending");
  const badge = $("#reqBadge"); badge.textContent = reqs.length; badge.classList.toggle("hidden", !reqs.length);
  const rl = $("#reqList"); rl.replaceChildren();
  if (!reqs.length) rl.append(el("p", "muted", "कोई नई request नहीं"));
  reqs.forEach(r => {
    const row = el("div", "item"); row.append(avatar(r.fromName));
    const t = el("div", "t"); t.append(el("b", "", r.fromName)); row.append(t);
    const ok = el("button", "primary small", "✔"); ok.onclick = () => acceptReq(r);
    const no = el("button", "small", "✖"); no.onclick = () => deleteDoc(doc(db, "friendRequests", r.id));
    row.append(ok, no); rl.append(row);
  });
  const fl = $("#friendList"); fl.replaceChildren();
  const fs = friends();
  if (!fs.length) fl.append(el("p", "muted", "अभी कोई दोस्त नहीं — ऊपर खोजकर जोड़ें"));
  fs.forEach(f => {
    const row = el("div", "item"); row.append(avatar(f.name));
    const t = el("div", "t"); t.append(el("b", "", f.name)); row.append(t);
    row.onclick = () => { document.querySelector('[data-tab=chats]').click(); openChat(f.pair); };
    fl.append(row);
  });
  renderGroupPick();
}

async function acceptReq(r) {
  await updateDoc(doc(db, "friendRequests", r.id), { status: "accepted" });
  await setDoc(doc(db, "chats", r.id), {
    members: [r.from, r.to], names: { [r.from]: r.fromName, [r.to]: r.toName },
    isGroup: false, lastMessage: "", updatedAt: serverTimestamp()
  }, { merge: true });
  toast("अब आप दोस्त हैं 🎉");
}

let searchT;
$("#searchBox").oninput = e => {
  clearTimeout(searchT);
  searchT = setTimeout(async () => {
    const q = e.target.value.trim().toLowerCase(), box = $("#searchRes"); box.replaceChildren();
    if (q.length < 2) return;
    const s = await getDocs2(q);
    if (!s.length) box.append(el("p", "muted", "कोई नहीं मिला"));
    s.forEach(u => {
      const row = el("div", "item"); row.append(avatar(u.displayName));
      const t = el("div", "t"); t.append(el("b", "", u.displayName), el("div", "muted", "@" + u.username)); row.append(t);
      const b = el("button", "primary small", "➕ Add"); b.onclick = () => addFriend(u); row.append(b); box.append(row);
    });
  }, 350);
};
async function getDocs2(q) {
  const { getDocs } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");
  const s = await getDocs(query(collection(db, "users"), where("username", ">=", q), where("username", "<", q + "\uf8ff"), limit(10)));
  return s.docs.map(d => ({ id: d.id, ...d.data() })).filter(u => u.id !== S.uid);
}
async function addFriend(u) {
  const id = [S.uid, u.id].sort().join("_");
  if ((await getDoc(doc(db, "friendRequests", id))).exists()) return toast("Request या दोस्ती पहले से है");
  await setDoc(doc(db, "friendRequests", id), {
    from: S.uid, to: u.id, fromName: S.me.displayName, toName: u.displayName, status: "pending", createdAt: serverTimestamp()
  });
  toast("Request भेज दी ✔");
}

/* ---------- CHAT LIST + GROUPS ---------- */
const chatName = c => c.isGroup ? c.name : (Object.entries(c.names || {}).find(([k]) => k !== S.uid) || [0, "चैट"])[1];
const ms = t => t?.toMillis ? t.toMillis() : Date.now();

function renderChats() {
  const l = $("#chatList"); l.replaceChildren();
  if (!S.chats.length) l.append(el("p", "muted", "अभी कोई चैट नहीं। 'दोस्त' टैब में दोस्त जोड़ें।"));
  [...S.chats].sort((a, b) => ms(b.updatedAt) - ms(a.updatedAt)).forEach(c => {
    const row = el("div", "item" + (c.id === S.cur ? " active" : "")); row.append(avatar(chatName(c)));
    const t = el("div", "t"); t.append(el("b", "", (c.isGroup ? "👥 " : "") + chatName(c)), el("div", "muted", c.lastMessage || "नई चैट"));
    row.append(t); row.onclick = () => openChat(c.id); l.append(row);
  });
  if (S.cur) { const c = S.chats.find(x => x.id === S.cur); if (c) $("#chatTitle").textContent = chatName(c); }
}
$("#newGroupBtn").onclick = () => $("#groupBox").classList.toggle("hidden");
function renderGroupPick() {
  const g = $("#groupPick"); g.replaceChildren();
  friends().forEach(f => {
    const l = el("label", "row"); const c = document.createElement("input"); c.type = "checkbox"; c.value = f.uid; c.dataset.name = f.name;
    l.append(c, document.createTextNode(f.name)); g.append(l);
  });
}
$("#groupCreate").onclick = async () => {
  const name = $("#groupName").value.trim(), picks = [...document.querySelectorAll("#groupPick input:checked")];
  if (!name || !picks.length) return toast("नाम लिखें और कम से कम 1 दोस्त चुनें");
  const names = { [S.uid]: S.me.displayName }; picks.forEach(p => names[p.value] = p.dataset.name);
  const ref = await addDoc(collection(db, "chats"), {
    members: [S.uid, ...picks.map(p => p.value)], names, isGroup: true, name,
    lastMessage: "ग्रुप बनाया गया", updatedAt: serverTimestamp()
  });
  $("#groupName").value = ""; $("#groupBox").classList.add("hidden"); openChat(ref.id);
};

/* ---------- CHAT VIEW ---------- */
function openChat(id) {
  S.cur = id; document.body.classList.add("chat-open");
  $("#emptyPane").classList.add("hidden"); $("#chatBox").classList.remove("hidden"); $("#bgSheet").classList.add("hidden");
  const c = S.chats.find(x => x.id === id); $("#chatTitle").textContent = c ? chatName(c) : "चैट";
  applyChatBg(); renderChats();
  if (S.unsubMsgs) S.unsubMsgs();
  S.unsubMsgs = onSnapshot(query(collection(db, "chats", id, "messages"), orderBy("createdAt")), s => {
    const box = $("#msgs"); box.replaceChildren();
    s.docs.forEach(d => {
      const m = d.data(), mine = m.from === S.uid, b = el("div", "m" + (mine ? " me" : ""));
      const isGroup = S.chats.find(x => x.id === id)?.isGroup;
      if (!mine && isGroup) b.append(el("div", "who", m.fromName));
      b.append(document.createTextNode(m.text));
      const t = m.createdAt?.toDate ? m.createdAt.toDate().toLocaleTimeString("hi-IN", { hour: "2-digit", minute: "2-digit" }) : "…";
      b.append(el("div", "time", t)); box.append(b);
    });
    box.scrollTop = box.scrollHeight;
  });
}
function closeChat() {
  if (S.unsubMsgs) S.unsubMsgs(); S.unsubMsgs = null; S.cur = null;
  $("#chatBox").classList.add("hidden"); $("#emptyPane").classList.remove("hidden"); renderChats();
}
async function send() {
  const inp = $("#msgInput"), text = inp.value.trim(); if (!text || !S.cur) return;
  inp.value = ""; inp.style.height = "auto";
  await addDoc(collection(db, "chats", S.cur, "messages"), { from: S.uid, fromName: S.me.displayName, text, createdAt: serverTimestamp() });
  await updateDoc(doc(db, "chats", S.cur), { lastMessage: text.slice(0, 60), updatedAt: serverTimestamp() });
}
$("#sendForm").onsubmit = e => { e.preventDefault(); send(); };
$("#msgInput").onkeydown = e => {
  if (e.key === "Enter" && !e.shiftKey && ls("enterSend") === "1" && window.innerWidth > 760) { e.preventDefault(); send(); }
};
$("#msgInput").oninput = e => { e.target.style.height = "auto"; e.target.style.height = e.target.scrollHeight + "px"; };

/* ---------- THEME / BACKGROUND / SETTINGS ---------- */
function bgValue(v) { return v && v.startsWith("#") ? v : (BGS[v] || ""); }
function applyChatBg() {
  const v = ls("bg_" + S.cur) || ls("bg_default") || "none";
  $("#msgs").style.background = bgValue(v);
}
function chips(box, items, current, onPick, render) {
  box.replaceChildren();
  items.forEach(k => {
    const c = el("div", "chip" + (k === current() ? " sel" : "")); render(c, k);
    c.onclick = () => { onPick(k); chips(box, items, current, onPick, render); }; box.append(c);
  });
}
const bgRender = (c, k) => { c.style.background = bgValue(k) || ""; if (k === "none") c.textContent = "कोई नहीं"; };
function buildSettings() {
  chips($("#themePick"), THEMES, () => ls("theme") || "dark", k => { ls("theme", k); applySettings(); }, (c, k) => c.textContent = k);
  chips($("#bgPickDefault"), Object.keys(BGS), () => ls("bg_default") || "none", k => { ls("bg_default", k); if (S.cur) applyChatBg(); }, bgRender);
  $("#fontSize").value = ls("fs") || 16; $("#enterSend").checked = ls("enterSend") === "1";
}
function applySettings() {
  document.body.dataset.theme = ls("theme") || "dark";
  document.documentElement.style.setProperty("--fs", (ls("fs") || 16) + "px");
}
$("#fontSize").oninput = e => { ls("fs", e.target.value); applySettings(); };
$("#enterSend").onchange = e => ls("enterSend", e.target.checked ? "1" : "0");
$("#chatBgBtn").onclick = () => {
  $("#bgSheet").classList.toggle("hidden");
  chips($("#bgPickChat"), Object.keys(BGS), () => ls("bg_" + S.cur) || "none", k => { ls("bg_" + S.cur, k); applyChatBg(); }, bgRender);
};
$("#bgColor").oninput = e => { ls("bg_" + S.cur, e.target.value); applyChatBg(); };
applySettings();
