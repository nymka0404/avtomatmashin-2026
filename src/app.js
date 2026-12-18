// === 1. FIREBASE ЭХЛҮҮЛЭХ ===
let db = null;
let useCloud = false;

if (
  typeof firebase !== 'undefined' &&
  typeof FIREBASE_CONFIG !== 'undefined' &&
  FIREBASE_CONFIG.apiKey &&
  FIREBASE_CONFIG.apiKey !== 'YOUR_API_KEY'
) {
  firebase.initializeApp(FIREBASE_CONFIG);
  db = firebase.firestore();
  useCloud = true;
}

// === 2. ТӨЛӨВ БА ӨГӨГДӨЛ ===
let currentStore = 'cars'; // 'cars' эсвэл 'plush'
let products = JSON.parse(localStorage.getItem('ts_products')) || DEFAULT_PRODUCTS;
let orders = JSON.parse(localStorage.getItem('ts_orders')) || [];
let users = JSON.parse(localStorage.getItem('ts_users')) || [];
let paymentSettings = JSON.parse(localStorage.getItem('ts_payment')) || DEFAULT_PAYMENT;
let currentUser = JSON.parse(localStorage.getItem('ts_current_user')) || null;
let isAdmin = localStorage.getItem('ts_is_admin') === 'true';
let cart = JSON.parse(localStorage.getItem('ts_cart')) || [];
let isRegisterMode = false;

function saveLocalFallback() {
  localStorage.setItem('ts_products', JSON.stringify(products));
  localStorage.setItem('ts_orders', JSON.stringify(orders));
  localStorage.setItem('ts_users', JSON.stringify(users));
  localStorage.setItem('ts_payment', JSON.stringify(paymentSettings));
  localStorage.setItem('ts_cart', JSON.stringify(cart));
}

function saveCartOnly() {
  localStorage.setItem('ts_cart', JSON.stringify(cart));
}

// Хуудас ачаалахад ажиллах
window.onload = async () => {
  updateAuthUI();
  switchStore('cars');
  updateCartBadge();
  loadPaymentSettingsToForm();

  if (useCloud) {
    await seedDefaultCloudDataIfEmpty();
    subscribeCloudCollections();
  } else {
    saveLocalFallback();
    renderAdminProducts();
    renderAdminOrders();
  }
};

async function seedDefaultCloudDataIfEmpty() {
  try {
    const prodSnap = await db.collection('products').limit(1).get();
    if (prodSnap.empty) {
      const batch = db.batch();
      DEFAULT_PRODUCTS.forEach(p => {
        batch.set(db.collection('products').doc(p.id), p);
      });
      await batch.commit();
    }

    const payDoc = await db.collection('settings').doc('payment').get();
    if (!payDoc.exists) {
      await db.collection('settings').doc('payment').set(DEFAULT_PAYMENT);
    }
  } catch (err) {
    console.error('Firebase анхны өгөгдөл оруулахад алдаа гарлаа:', err);
  }
}

function subscribeCloudCollections() {
  db.collection('products').onSnapshot(snap => {
    products = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderProducts();
    renderAdminProducts();
  });

  db.collection('orders').orderBy('createdAt', 'desc').onSnapshot(snap => {
    orders = snap.docs.map(d => ({ docId: d.id, ...d.data() }));
    renderUserOrders();
    renderAdminOrders();
  });

  db.collection('settings').doc('payment').onSnapshot(doc => {
    if (doc.exists) {
      paymentSettings = { ...DEFAULT_PAYMENT, ...doc.data() };
      loadPaymentSettingsToForm();
    }
  });
}

// === 3. ДАВХАР ДЭЛГҮҮР (2 САЛБАР) СОЛИХ ===
function switchStore(storeKey) {
  currentStore = storeKey;
  const cfg = STORE_CONFIG[storeKey];

  document.getElementById('btn-store-1').classList.toggle('active', storeKey === 'cars');
  document.getElementById('btn-store-2').classList.toggle('active', storeKey === 'plush');

  document.getElementById('brand-icon').innerText = cfg.icon;
  document.getElementById('brand-title').innerText = cfg.title;
  document.getElementById('brand-subtitle').innerText = cfg.subtitle;
  document.getElementById('hero-branch-badge').innerText = cfg.branchBadge;
  document.getElementById('hero-title').innerText = cfg.heroTitle;
  document.getElementById('hero-desc').innerText = cfg.heroDesc;
  document.getElementById('hero-banner-img').src = cfg.bannerImg;
  document.getElementById('switch-other-btn').innerText = cfg.switchBtnText;
  document.getElementById('shop-section-title').innerText = `${cfg.title} — Дэлгүүр`;
  document.getElementById('full-shop-title').innerText = `${cfg.title} — Бүх бараа`;

  renderProducts();
}

function toggleOtherStore() {
  switchStore(currentStore === 'cars' ? 'plush' : 'cars');
}

// === 4. ЦЭС ХООРОНД ШИЛЖИХ ===
function showSection(sectionId) {
  document.querySelectorAll('.page-section').forEach(sec => sec.classList.add('hidden'));
  document.getElementById(`section-${sectionId}`).classList.remove('hidden');

  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.target === sectionId);
  });

  if (sectionId === 'orders') renderUserOrders();
  if (sectionId === 'profile') loadUserProfile();
  if (sectionId === 'admin') {
    renderAdminProducts();
    renderAdminOrders();
  }
}

// === 5. БАРАА ХАРУУЛАХ & ХАЙХ ===
function syncSearch(val) {
  document.getElementById('search-input').value = val;
  renderProducts();
}

function renderProducts() {
  const query = (document.getElementById('search-input').value || '').toLowerCase();
  const filtered = products.filter(p => p.store === currentStore && p.name.toLowerCase().includes(query));

  const html = filtered.length ? filtered.map(p => `
    <div class="product-card">
      <img src="${p.img}" alt="${p.name}" class="product-img" onclick="openProductDetail('${p.id}')" />
      <div class="product-body">
        <div class="product-title" onclick="openProductDetail('${p.id}')">${p.name}</div>
        <div class="product-desc-short">${p.desc}</div>
        <div class="product-meta">
          <span class="product-price">${Number(p.price).toLocaleString()} ₮</span>
          <span class="stock-badge ${p.stock <= 0 ? 'stock-out' : ''}">
            ${p.stock > 0 ? `Үлдэгдэл: ${p.stock} ш` : 'Дууссан'}
          </span>
        </div>
        <button class="btn-primary w-full" ${p.stock <= 0 ? 'disabled' : ''} onclick="addToCart('${p.id}')">
          ${p.stock > 0 ? '🛒 Сагсанд нэмэх' : 'Бэлэн бус'}
        </button>
      </div>
    </div>
  `).join('') : '<p class="muted-text">Энэ салбарт хайсан бараа олдсонгүй.</p>';

  document.getElementById('product-grid').innerHTML = html;
  document.getElementById('product-grid-full').innerHTML = html;
}

function openProductDetail(id) {
  const p = products.find(item => item.id === id);
  if (!p) return;
  document.getElementById('detail-img').src = p.img;
  document.getElementById('detail-store-badge').innerText = STORE_CONFIG[p.store].branchBadge;
  document.getElementById('detail-name').innerText = p.name;
  document.getElementById('detail-price').innerText = `${Number(p.price).toLocaleString()} ₮`;
  document.getElementById('detail-stock').innerText = `Үлдэгдэл: ${p.stock} ширхэг`;
  document.getElementById('detail-desc').innerText = p.desc;
  const btn = document.getElementById('detail-add-btn');
  btn.disabled = p.stock <= 0;
  btn.onclick = () => { addToCart(p.id); closeModal('product-detail-modal'); };
  document.getElementById('product-detail-modal').classList.remove('hidden');
}

// === 6. НЭВТРЭХ & БҮРТГҮҮЛЭХ (ХЭРЭГЛЭГЧ / АДМИН ТУСДАА) ===
function openAuthModal() {
  if (currentUser || isAdmin) {
    if (confirm('Системээс гарах уу?')) logout();
    return;
  }
  document.getElementById('auth-modal').classList.remove('hidden');
}

function switchAuthRole(role) {
  document.getElementById('tab-user-auth').classList.toggle('active', role === 'user');
  document.getElementById('tab-admin-auth').classList.toggle('active', role === 'admin');
  document.getElementById('user-auth-box').classList.toggle('hidden', role !== 'user');
  document.getElementById('admin-auth-box').classList.toggle('hidden', role !== 'admin');
}

function toggleRegisterMode(e) {
  e.preventDefault();
  isRegisterMode = !isRegisterMode;
  document.getElementById('user-auth-title').innerText = isRegisterMode ? 'Шинэ хэрэглэгч бүртгүүлэх' : 'Хэрэглэгч нэвтрэх';
  document.getElementById('user-auth-submit').innerText = isRegisterMode ? 'Бүртгүүлэх' : 'Нэвтрэх';
  document.getElementById('reg-name-group').style.display = isRegisterMode ? 'block' : 'none';
  document.getElementById('reg-addr-group').style.display = isRegisterMode ? 'block' : 'none';
  document.getElementById('auth-switch-msg').innerText = isRegisterMode ? 'Бүртгэлтэй юу?' : 'Бүртгэлгүй юу?';
  document.getElementById('auth-switch-link').innerText = isRegisterMode ? 'Нэвтрэх' : 'Шинээр бүртгүүлэх';
}

async function handleUserAuth(e) {
  e.preventDefault();
  const phone = document.getElementById('auth-phone').value.trim();
  const pass = document.getElementById('auth-pass').value.trim();

  if (isRegisterMode) {
    const name = document.getElementById('auth-name').value.trim();
    const address = document.getElementById('auth-address').value.trim();
    const newUser = { name, phone, pass, address, note: '' };

    if (useCloud) {
      const existingDoc = await db.collection('users').doc(phone).get();
      if (existingDoc.exists) {
        alert('Энэ утасны дугаар бүртгэлтэй байна!');
        return;
      }
      await db.collection('users').doc(phone).set(newUser);
    } else {
      if (users.find(u => u.phone === phone)) {
        alert('Энэ утасны дугаар бүртгэлтэй байна!');
        return;
      }
      users.push(newUser);
      saveLocalFallback();
    }

    currentUser = newUser;
    localStorage.setItem('ts_current_user', JSON.stringify(currentUser));
    alert('Амжилттай бүртгэгдлээ!');
  } else {
    let found = null;
    if (useCloud) {
      const doc = await db.collection('users').doc(phone).get();
      if (doc.exists && doc.data().pass === pass) {
        found = doc.data();
      }
    } else {
      found = users.find(u => u.phone === phone && u.pass === pass);
    }

    if (!found) {
      alert('Утасны дугаар эсвэл нууц үг буруу байна!');
      return;
    }
    currentUser = found;
    localStorage.setItem('ts_current_user', JSON.stringify(currentUser));
  }

  closeModal('auth-modal');
  updateAuthUI();
}

function handleAdminLogin(e) {
  e.preventDefault();
  const u = document.getElementById('admin-user').value.trim();
  const p = document.getElementById('admin-pass').value.trim();
  if (u === 'admin' && p === 'Clowna_87') {
    isAdmin = true;
    localStorage.setItem('ts_is_admin', 'true');
    closeModal('auth-modal');
    updateAuthUI();
    showSection('admin');
  } else {
    alert('Админ нэр эсвэл нууц үг буруу байна!');
  }
}

function logout() {
  currentUser = null;
  isAdmin = false;
  localStorage.removeItem('ts_current_user');
  localStorage.removeItem('ts_is_admin');
  updateAuthUI();
  showSection('home');
}

function updateAuthUI() {
  const authBtn = document.getElementById('auth-btn');
  const adminNav = document.querySelector('.admin-only');

  if (isAdmin) {
    authBtn.innerText = '🔐 Админ (Гарах)';
    adminNav.classList.remove('hidden');
  } else if (currentUser) {
    authBtn.innerText = `👤 ${currentUser.name} (Гарах)`;
    adminNav.classList.add('hidden');
  } else {
    authBtn.innerText = '👤 Нэвтрэх';
    adminNav.classList.add('hidden');
  }
}

// === 7. ХЭРЭГЛЭГЧИЙН ХАЯГ УТАС ХАДГАЛАХ ===
function loadUserProfile() {
  if (!currentUser) {
    alert('Та эхлээд нэвтэрнэ үү!');
    openAuthModal();
    return;
  }
  document.getElementById('prof-name').value = currentUser.name || '';
  document.getElementById('prof-phone').value = currentUser.phone || '';
  document.getElementById('prof-address').value = currentUser.address || '';
  document.getElementById('prof-note').value = currentUser.note || '';
}

async function saveUserProfile(e) {
  e.preventDefault();
  if (!currentUser) return alert('Нэвтэрсний дараа хадгална уу!');
  currentUser.name = document.getElementById('prof-name').value;
  currentUser.phone = document.getElementById('prof-phone').value;
  currentUser.address = document.getElementById('prof-address').value;
  currentUser.note = document.getElementById('prof-note').value;

  if (useCloud) {
    await db.collection('users').doc(currentUser.phone).set(currentUser, { merge: true });
  } else {
    const idx = users.findIndex(u => u.phone === currentUser.phone);
    if (idx !== -1) users[idx] = currentUser;
    saveLocalFallback();
  }

  localStorage.setItem('ts_current_user', JSON.stringify(currentUser));
  updateAuthUI();
  alert('Таны хаяг, утасны мэдээлэл хадгалагдлаа!');
}

// === 8. САГС & ТӨЛБӨР (QPAY / ДАНС) & ЗАХИАЛГА ӨГӨХ ===
function addToCart(productId) {
  const prod = products.find(p => p.id === productId);
  if (!prod || prod.stock <= 0) return;

  const existing = cart.find(c => c.id === productId);
  if (existing) {
    if (existing.qty < prod.stock) existing.qty++;
    else return alert('Үлдэгдэл хүрэлцэхгүй байна!');
  } else {
    cart.push({ id: prod.id, name: prod.name, price: prod.price, qty: 1, store: prod.store });
  }
  saveCartOnly();
  updateCartBadge();
}

function updateCartBadge() {
  const totalQty = cart.reduce((sum, item) => sum + item.qty, 0);
  document.getElementById('cart-count').innerText = totalQty;
}

function openCartModal() {
  renderCartItems();
  document.getElementById('display-qpay-img').src = paymentSettings.qpayImg;
  document.getElementById('display-bank-name').innerText = paymentSettings.bankName;
  document.getElementById('display-bank-acc').innerText = paymentSettings.bankAcc;
  document.getElementById('display-bank-owner').innerText = paymentSettings.bankOwner;

  if (currentUser) {
    document.getElementById('chk-name').value = currentUser.name || '';
    document.getElementById('chk-phone').value = currentUser.phone || '';
    document.getElementById('chk-address').value = currentUser.address || '';
  }
  document.getElementById('cart-modal').classList.remove('hidden');
}

function renderCartItems() {
  const container = document.getElementById('cart-items-container');
  if (cart.length === 0) {
    container.innerHTML = '<p class="muted-text">Таны сагс хоосон байна.</p>';
    document.getElementById('checkout-form-box').classList.add('hidden');
    document.getElementById('cart-subtotal').innerText = '0 ₮';
    document.getElementById('cart-delivery').innerText = '0 ₮';
    document.getElementById('cart-total').innerText = '0 ₮';
    return;
  }

  document.getElementById('checkout-form-box').classList.remove('hidden');
  let subtotal = 0;

  container.innerHTML = cart.map((item, idx) => {
    subtotal += item.price * item.qty;
    return `
      <div class="cart-item">
        <div>
          <strong>${item.name}</strong><br/>
          <small>${Number(item.price).toLocaleString()} ₮ x ${item.qty} ш</small>
        </div>
        <div>
          <button onclick="changeCartQty(${idx}, -1)" style="padding:2px 8px;">-</button>
          <span style="margin:0 6px;">${item.qty}</span>
          <button onclick="changeCartQty(${idx}, 1)" style="padding:2px 8px;">+</button>
        </div>
      </div>
    `;
  }).join('');

  const delivery = subtotal >= 50000 ? 0 : 5000;
  document.getElementById('cart-subtotal').innerText = `${subtotal.toLocaleString()} ₮`;
  document.getElementById('cart-delivery').innerText = delivery === 0 ? 'ҮНЭГҮЙ' : `${delivery.toLocaleString()} ₮`;
  document.getElementById('cart-total').innerText = `${(subtotal + delivery).toLocaleString()} ₮`;
}

function changeCartQty(idx, delta) {
  cart[idx].qty += delta;
  if (cart[idx].qty <= 0) cart.splice(idx, 1);
  saveCartOnly();
  updateCartBadge();
  renderCartItems();
}

function togglePaymentInfo() {
  const method = document.querySelector('input[name="payMethod"]:checked').value;
  document.getElementById('qpay-box').classList.toggle('hidden', method !== 'QPay');
  document.getElementById('bank-box').classList.toggle('hidden', method !== 'Дансаар');
}

async function submitOrder() {
  const name = document.getElementById('chk-name').value.trim();
  const phone = document.getElementById('chk-phone').value.trim();
  const address = document.getElementById('chk-address').value.trim();
  const payMethod = document.querySelector('input[name="payMethod"]:checked').value;

  if (!name || !phone || !address) {
    alert('Хүлээн авагчийн нэр, утас, гэрийн хаягийг бүрэн оруулна уу!');
    return;
  }

  const orderedCart = [...cart];
  const subtotal = orderedCart.reduce((s, i) => s + i.price * i.qty, 0);
  const delivery = subtotal >= 50000 ? 0 : 5000;

  const newOrder = {
    id: 'ORD-' + Math.floor(100000 + Math.random() * 900000),
    date: new Date().toLocaleString('mn-MN'),
    createdAt: Date.now(),
    customerName: name,
    customerPhone: phone,
    address: address,
    items: orderedCart,
    total: subtotal + delivery,
    payMethod: payMethod,
    status: 'Төлбөр шалгаж байна'
  };

  try {
    if (useCloud) {
      await db.runTransaction(async tx => {
        for (const item of orderedCart) {
          const ref = db.collection('products').doc(item.id);
          const snap = await tx.get(ref);
          if (!snap.exists) continue;
          const currentStock = Number(snap.data().stock || 0);
          if (currentStock < item.qty) {
            throw new Error(`"${item.name}" барааны үлдэгдэл хүрэлцэхгүй байна (үлдсэн: ${currentStock}).`);
          }
          tx.update(ref, { stock: currentStock - item.qty });
        }
        tx.set(db.collection('orders').doc(newOrder.id), newOrder);
      });
    } else {
      orderedCart.forEach(item => {
        const p = products.find(prod => prod.id === item.id);
        if (p) p.stock = Math.max(0, p.stock - item.qty);
      });
      orders.unshift(newOrder);
      saveLocalFallback();
      renderProducts();
    }

    cart = [];
    saveCartOnly();
    updateCartBadge();
    closeModal('cart-modal');
    alert(`Захиалга амжилттай илгээгдлээ! Захиалгын дугаар: ${newOrder.id}`);
    showSection('orders');
  } catch (err) {
    alert(err.message || 'Захиалга илгээхэд алдаа гарлаа.');
  }
}

// === 9. ЗАХИАЛГА & ХҮРГЭЛТ ХЯНАХ (ХЭРЭГЛЭГЧ) ===
function renderUserOrders() {
  const container = document.getElementById('user-orders-list');
  const myOrders = currentUser ? orders.filter(o => o.customerPhone === currentUser.phone) : orders;

  if (myOrders.length === 0) {
    container.innerHTML = '<div class="card-box">Танд одоогоор захиалга байхгүй байна.</div>';
    return;
  }

  container.innerHTML = myOrders.map(o => `
    <div class="order-card">
      <div class="order-top">
        <div>
          <strong>Захиалга #${o.id}</strong> • <span class="muted-text">${o.date}</span>
        </div>
        <span class="status-pill ${getStatusClass(o.status)}">${o.status}</span>
      </div>
      <p><b>Хүлээн авагч:</b> ${o.customerName} (${o.customerPhone})</p>
      <p><b>Хүргэх хаяг:</b> ${o.address}</p>
      <p><b>Төлбөрийн хэлбэр:</b> ${o.payMethod} | <b>Нийт дүн:</b> <span class="text-blue">${Number(o.total).toLocaleString()} ₮</span></p>
      <div style="margin-top:8px; font-size:13px; background:#f8fafc; padding:8px; border-radius:8px;">
        ${o.items.map(i => `• ${i.name} (${i.qty} ш)`).join('<br/>')}
      </div>
    </div>
  `).join('');
}

function getStatusClass(st) {
  if (st === 'Төлбөр шалгаж байна') return 'st-pending';
  if (st === 'Төлбөр баталгаажсан') return 'st-paid';
  if (st === 'Хүргэлтэнд гарсан') return 'st-delivering';
  return 'st-done';
}

// === 10. АДМИН УДИРДЛАГЫН ФУНКЦУУД ===
function switchAdminTab(tab) {
  document.querySelectorAll('.admin-tab').forEach(b => b.classList.remove('active'));
  if (event && event.target) event.target.classList.add('active');
  document.getElementById('admin-tab-products').classList.add('hidden');
  document.getElementById('admin-tab-orders').classList.add('hidden');
  document.getElementById('admin-tab-settings').classList.add('hidden');
  document.getElementById(`admin-tab-${tab}`).classList.remove('hidden');
}

function previewUploadedImage(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => { document.getElementById('prod-img-url').value = reader.result; };
  reader.readAsDataURL(file);
}

async function saveProduct(e) {
  e.preventDefault();
  const id = document.getElementById('prod-id').value;
  const prodData = {
    id: id || 'p-' + Date.now(),
    store: document.getElementById('prod-store').value,
    name: document.getElementById('prod-name').value,
    price: Number(document.getElementById('prod-price').value),
    stock: Number(document.getElementById('prod-stock').value),
    img: document.getElementById('prod-img-url').value || 'https://via.placeholder.com/400',
    desc: document.getElementById('prod-desc').value
  };

  if (useCloud) {
    await db.collection('products').doc(prodData.id).set(prodData, { merge: true });
  } else {
    if (id) {
      const idx = products.findIndex(p => p.id === id);
      if (idx !== -1) products[idx] = prodData;
    } else {
      products.unshift(prodData);
    }
    saveLocalFallback();
    renderAdminProducts();
    renderProducts();
  }

  resetProductForm();
  alert('Барааны мэдээлэл амжилттай хадгалагдлаа!');
}

function editProduct(id) {
  const p = products.find(item => item.id === id);
  if (!p) return;
  document.getElementById('admin-form-title').innerText = '✏️ Бараа засах';
  document.getElementById('prod-id').value = p.id;
  document.getElementById('prod-store').value = p.store;
  document.getElementById('prod-name').value = p.name;
  document.getElementById('prod-price').value = p.price;
  document.getElementById('prod-stock').value = p.stock;
  document.getElementById('prod-img-url').value = p.img;
  document.getElementById('prod-desc').value = p.desc;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function deleteProduct(id) {
  if (!confirm('Энэ барааг устгах уу?')) return;
  if (useCloud) {
    await db.collection('products').doc(id).delete();
  } else {
    products = products.filter(p => p.id !== id);
    saveLocalFallback();
    renderAdminProducts();
    renderProducts();
  }
}

function resetProductForm() {
  document.getElementById('admin-form-title').innerText = '➕ Шинэ бараа нэмэх';
  document.getElementById('admin-product-form').reset();
  document.getElementById('prod-id').value = '';
}

function renderAdminProducts() {
  const tbody = document.getElementById('admin-products-tbody');
  tbody.innerHTML = products.map(p => `
    <tr>
      <td><img src="${p.img}" class="admin-thumb" /></td>
      <td>${p.store === 'cars' ? '🚗 Машин' : '🧸 Бамбарууш'}</td>
      <td><strong>${p.name}</strong></td>
      <td>${Number(p.price).toLocaleString()} ₮</td>
      <td>${p.stock} ш</td>
      <td>
        <button onclick="editProduct('${p.id}')" style="padding:4px 8px; cursor:pointer;">Засах</button>
        <button onclick="deleteProduct('${p.id}')" style="padding:4px 8px; color:red; cursor:pointer;">Устгах</button>
      </td>
    </tr>
  `).join('');
}

function renderAdminOrders() {
  document.getElementById('admin-order-count').innerText = orders.length;
  const container = document.getElementById('admin-orders-list');
  if (orders.length === 0) {
    container.innerHTML = '<p class="muted-text">Одоогоор захиалга ирээгүй байна.</p>';
    return;
  }

  container.innerHTML = orders.map((o, idx) => `
    <div class="order-card">
      <div class="order-top">
        <div><strong>#${o.id}</strong> — ${o.customerName} (${o.customerPhone})</div>
        <select onchange="updateOrderStatus(${idx}, this.value)" style="width:auto; font-weight:600;">
          <option value="Төлбөр шалгаж байна" ${o.status === 'Төлбөр шалгаж байна' ? 'selected' : ''}>⏳ Төлбөр шалгаж байна</option>
          <option value="Төлбөр баталгаажсан" ${o.status === 'Төлбөр баталгаажсан' ? 'selected' : ''}>✅ Төлбөр баталгаажсан</option>
          <option value="Хүргэлтэнд гарсан" ${o.status === 'Хүргэлтэнд гарсан' ? 'selected' : ''}>🚚 Хүргэлтэнд гарсан</option>
          <option value="Хүргэгдсэн" ${o.status === 'Хүргэгдсэн' ? 'selected' : ''}>🎉 Хүргэгдсэн</option>
        </select>
      </div>
      <p><b>Хаяг:</b> ${o.address}</p>
      <p><b>Төлбөр:</b> ${o.payMethod} — <strong>${Number(o.total).toLocaleString()} ₮</strong></p>
      <p style="font-size:13px; color:#475569;">Бараа: ${o.items.map(i => `${i.name} (${i.qty}ш)`).join(', ')}</p>
    </div>
  `).join('');
}

async function updateOrderStatus(idx, newStatus) {
  const order = orders[idx];
  if (!order) return;
  if (useCloud) {
    const docId = order.docId || order.id;
    await db.collection('orders').doc(docId).update({ status: newStatus });
  } else {
    order.status = newStatus;
    saveLocalFallback();
  }
  alert(`Захиалгын төлөв "${newStatus}" болж шинэчлэгдлээ!`);
}

function loadPaymentSettingsToForm() {
  document.getElementById('set-bank-name').value = paymentSettings.bankName;
  document.getElementById('set-bank-acc').value = paymentSettings.bankAcc;
  document.getElementById('set-bank-owner').value = paymentSettings.bankOwner;
  document.getElementById('set-qpay-url').value = paymentSettings.qpayImg;
}

function handleQpayUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => { document.getElementById('set-qpay-url').value = reader.result; };
  reader.readAsDataURL(file);
}

async function savePaymentSettings(e) {
  e.preventDefault();
  paymentSettings = {
    bankName: document.getElementById('set-bank-name').value,
    bankAcc: document.getElementById('set-bank-acc').value,
    bankOwner: document.getElementById('set-bank-owner').value,
    qpayImg: document.getElementById('set-qpay-url').value
  };

  if (useCloud) {
    await db.collection('settings').doc('payment').set(paymentSettings, { merge: true });
  } else {
    saveLocalFallback();
  }
  alert('QPay болон Дансны мэдээлэл амжилттай хадгалагдлаа!');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}