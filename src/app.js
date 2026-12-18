// === 1. FIREBASE ЭХЛҮҮЛЭХ ===
let db = null;
let useCloud = false;

if (
  typeof firebase !== 'undefined' &&
  typeof FIREBASE_CONFIG !== 'undefined' &&
  FIREBASE_CONFIG.apiKey &&
  FIREBASE_CONFIG.apiKey !== 'YOUR_API_KEY'
) {
  try {
    if (!firebase.apps.length) {
      firebase.initializeApp(FIREBASE_CONFIG);
    }
    db = firebase.firestore();
    useCloud = true;
  } catch (err) {
    console.warn('Firebase эхлүүлэхэд алдаа гарлаа, local горимд шилжлээ:', err);
    useCloud = false;
  }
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
    console.warn('Firebase анхны өгөгдөл шалгахад алдаа гарлаа (Rules шалгана уу):', err);
  }
}

function subscribeCloudCollections() {
  db.collection('products').onSnapshot(
    snap => {
      if (!snap.empty) {
        products = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        saveLocalFallback();
      }
      renderProducts();
      renderAdminProducts();
    },
    err => console.warn('Products sync алдаа:', err)
  );

  db.collection('orders').orderBy('createdAt', 'desc').onSnapshot(
    snap => {
      orders = snap.docs.map(d => ({ docId: d.id, ...d.data() }));
      saveLocalFallback();
      renderUserOrders();
      renderAdminOrders();
    },
    err => console.warn('Orders sync алдаа:', err)
  );

  db.collection('settings').doc('payment').onSnapshot(
    doc => {
      if (doc.exists) {
        paymentSettings = { ...DEFAULT_PAYMENT, ...doc.data() };
        saveLocalFallback();
        loadPaymentSettingsToForm();
      }
    },
    err => console.warn('Settings sync алдаа:', err)
  );
}

// === 3. ДАВХАР ДЭЛГҮҮР (2 САЛБАР) СОЛИХ ===
function switchStore(storeKey) {
  currentStore = storeKey;
  const cfg = STORE_CONFIG[storeKey];
  if (!cfg) return;

  const btn1 = document.getElementById('btn-store-1');
  const btn2 = document.getElementById('btn-store-2');
  if (btn1) btn1.classList.toggle('active', storeKey === 'cars');
  if (btn2) btn2.classList.toggle('active', storeKey === 'plush');

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.innerText = val;
  };

  setText('brand-icon', cfg.icon);
  setText('brand-title', cfg.title);
  setText('brand-subtitle', cfg.subtitle);
  setText('hero-branch-badge', cfg.branchBadge);
  setText('hero-title', cfg.heroTitle);
  setText('hero-desc', cfg.heroDesc);
  setText('switch-other-btn', cfg.switchBtnText);
  setText('shop-section-title', `${cfg.title} — Дэлгүүр`);
  setText('full-shop-title', `${cfg.title} — Бүх бараа`);

  const bannerImg = document.getElementById('hero-banner-img');
  if (bannerImg) bannerImg.src = cfg.bannerImg;

  renderProducts();
}

function toggleOtherStore() {
  switchStore(currentStore === 'cars' ? 'plush' : 'cars');
}

// === 4. ЦЭС ХООРОНД ШИЛЖИХ ===
function showSection(sectionId) {
  if (sectionId === 'admin' && !isAdmin) {
    alert('Зөвхөн админ эрхээр нэвтэрч орно уу!');
    openAuthModal();
    switchAuthRole('admin');
    return;
  }

  document.querySelectorAll('.page-section').forEach(sec => sec.classList.add('hidden'));
  const targetSec = document.getElementById(`section-${sectionId}`);
  if (targetSec) targetSec.classList.remove('hidden');

  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.target === sectionId);
  });

  if (sectionId === 'orders') renderUserOrders();
  if (sectionId === 'profile') loadUserProfile();
  if (sectionId === 'admin') {
    renderAdminProducts();
    renderAdminOrders();
    loadPaymentSettingsToForm();
  }
}

// === 5. БАРАА ХАРУУЛАХ & ХАЙХ ===
function syncSearch(val) {
  const searchInput = document.getElementById('search-input');
  if (searchInput) searchInput.value = val;
  renderProducts();
}

function renderProducts() {
  const searchInput = document.getElementById('search-input');
  const query = (searchInput ? searchInput.value : '').toLowerCase();
  const filtered = products.filter(
    p => p.store === currentStore && (p.name || '').toLowerCase().includes(query)
  );

  const html = filtered.length
    ? filtered
        .map(
          p => `
    <div class="product-card">
      <img src="${p.img}" alt="${p.name}" class="product-img" onclick="openProductDetail('${p.id}')" />
      <div class="product-body">
        <div class="product-title" onclick="openProductDetail('${p.id}')">${p.name}</div>
        <div class="product-desc-short">${p.desc || ''}</div>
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
  `
        )
        .join('')
    : '<p class="muted-text">Энэ салбарт хайсан бараа олдсонгүй.</p>';

  const grid1 = document.getElementById('product-grid');
  const grid2 = document.getElementById('product-grid-full');
  if (grid1) grid1.innerHTML = html;
  if (grid2) grid2.innerHTML = html;
}

function openProductDetail(id) {
  const p = products.find(item => item.id === id);
  if (!p) return;
  document.getElementById('detail-img').src = p.img;
  document.getElementById('detail-store-badge').innerText = STORE_CONFIG[p.store]?.branchBadge || '';
  document.getElementById('detail-name').innerText = p.name;
  document.getElementById('detail-price').innerText = `${Number(p.price).toLocaleString()} ₮`;
  document.getElementById('detail-stock').innerText = `Үлдэгдэл: ${p.stock} ширхэг`;
  document.getElementById('detail-desc').innerText = p.desc || '';
  const btn = document.getElementById('detail-add-btn');
  btn.disabled = p.stock <= 0;
  btn.onclick = () => {
    addToCart(p.id);
    closeModal('product-detail-modal');
  };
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
  if (e) e.preventDefault();
  isRegisterMode = !isRegisterMode;
  document.getElementById('user-auth-title').innerText = isRegisterMode
    ? 'Шинэ хэрэглэгч бүртгүүлэх'
    : 'Хэрэглэгч нэвтрэх';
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

  if (!phone || !pass) {
    alert('Утасны дугаар болон нууц үгээ оруулна уу!');
    return;
  }

  const submitBtn = document.getElementById('user-auth-submit');
  if (submitBtn) submitBtn.disabled = true;

  try {
    if (isRegisterMode) {
      const name = document.getElementById('auth-name').value.trim();
      const address = document.getElementById('auth-address').value.trim();
      if (!name) {
        alert('Нэрээ оруулна уу!');
        return;
      }

      const newUser = { name, phone, pass, address, note: '' };

      if (useCloud) {
        try {
          const existingDoc = await db.collection('users').doc(phone).get();
          if (existingDoc.exists) {
            alert('Энэ утасны дугаар бүртгэлтэй байна!');
            return;
          }
          await db.collection('users').doc(phone).set(newUser);
        } catch (cloudErr) {
          console.warn('Cloud бүртгэл алдаа (local руу хадгаллаа):', cloudErr);
          if (users.find(u => u.phone === phone)) {
            alert('Энэ утасны дугаар бүртгэлтэй байна!');
            return;
          }
        }
      } else {
        if (users.find(u => u.phone === phone)) {
          alert('Энэ утасны дугаар бүртгэлтэй байна!');
          return;
        }
      }

      const idx = users.findIndex(u => u.phone === phone);
      if (idx === -1) users.push(newUser);
      else users[idx] = newUser;

      currentUser = newUser;
      saveLocalFallback();
      localStorage.setItem('ts_current_user', JSON.stringify(currentUser));
      alert('Амжилттай бүртгэгдлээ!');
    } else {
      let found = null;

      if (useCloud) {
        try {
          const doc = await db.collection('users').doc(phone).get();
          if (doc.exists) {
            const data = doc.data();
            if ((data.pass || data.password) === pass) {
              found = { ...data, phone: data.phone || phone };
            }
          }
        } catch (cloudErr) {
          console.warn('Cloud нэвтрэлт алдаа (local-аас шалгалаа):', cloudErr);
        }
      }

      if (!found) {
        found = users.find(u => u.phone === phone && (u.pass || u.password) === pass) || null;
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
  } catch (err) {
    console.error('Auth алдаа:', err);
    alert('Алдаа гарлаа: ' + (err.message || 'Дахин оролдоно уу.'));
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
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
    if (authBtn) authBtn.innerText = '🔐 Админ (Гарах)';
    if (adminNav) adminNav.classList.remove('hidden');
  } else if (currentUser) {
    if (authBtn) authBtn.innerText = `👤 ${currentUser.name} (Гарах)`;
    if (adminNav) adminNav.classList.add('hidden');
  } else {
    if (authBtn) authBtn.innerText = '👤 Нэвтрэх';
    if (adminNav) adminNav.classList.add('hidden');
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
  currentUser.name = document.getElementById('prof-name').value.trim();
  currentUser.phone = document.getElementById('prof-phone').value.trim();
  currentUser.address = document.getElementById('prof-address').value.trim();
  currentUser.note = document.getElementById('prof-note').value.trim();

  if (useCloud) {
    try {
      await db.collection('users').doc(currentUser.phone).set(currentUser, { merge: true });
    } catch (err) {
      console.warn('Cloud профайл хадгалах алдаа:', err);
    }
  }

  const idx = users.findIndex(u => u.phone === currentUser.phone);
  if (idx !== -1) users[idx] = currentUser;
  else users.push(currentUser);
  saveLocalFallback();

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
  const badge = document.getElementById('cart-count');
  if (badge) badge.innerText = totalQty;
}

function openCartModal() {
  renderCartItems();
  const qpayImg = document.getElementById('display-qpay-img');
  if (qpayImg) qpayImg.src = paymentSettings.qpayImg || '';
  document.getElementById('display-bank-name').innerText = paymentSettings.bankName || '';
  document.getElementById('display-bank-acc').innerText = paymentSettings.bankAcc || '';
  document.getElementById('display-bank-owner').innerText = paymentSettings.bankOwner || '';

  if (currentUser) {
    document.getElementById('chk-name').value = currentUser.name || '';
    document.getElementById('chk-phone').value = currentUser.phone || '';
    document.getElementById('chk-address').value = currentUser.address || '';
  }
  document.getElementById('cart-modal').classList.remove('hidden');
}

function renderCartItems() {
  const container = document.getElementById('cart-items-container');
  if (!container) return;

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

  container.innerHTML = cart
    .map((item, idx) => {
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
    })
    .join('');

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
  const checked = document.querySelector('input[name="payMethod"]:checked');
  const method = checked ? checked.value : 'QPay';
  document.getElementById('qpay-box').classList.toggle('hidden', method !== 'QPay');
  document.getElementById('bank-box').classList.toggle('hidden', method !== 'Дансаар');
}

async function submitOrder() {
  const name = document.getElementById('chk-name').value.trim();
  const phone = document.getElementById('chk-phone').value.trim();
  const address = document.getElementById('chk-address').value.trim();
  const checked = document.querySelector('input[name="payMethod"]:checked');
  const payMethod = checked ? checked.value : 'QPay';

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
  if (!container) return;

  const myOrders = currentUser ? orders.filter(o => o.customerPhone === currentUser.phone) : orders;

  if (myOrders.length === 0) {
    container.innerHTML = '<div class="card-box">Танд одоогоор захиалга байхгүй байна.</div>';
    return;
  }

  container.innerHTML = myOrders
    .map(
      o => `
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
  `
    )
    .join('');
}

function getStatusClass(st) {
  if (st === 'Төлбөр шалгаж байна') return 'st-pending';
  if (st === 'Төлбөр баталгаажсан') return 'st-paid';
  if (st === 'Хүргэлтэнд гарсан') return 'st-delivering';
  return 'st-done';
}

// === 10. АДМИН УДИРДЛАГЫН ФУНКЦУУД ===
function switchAdminTab(tab, btnEl) {
  document.querySelectorAll('.admin-tab').forEach(b => {
    b.classList.remove('active');
    if (
      b.dataset.tab === tab ||
      (b.getAttribute('onclick') && b.getAttribute('onclick').includes(`'${tab}'`))
    ) {
      b.classList.add('active');
    }
  });
  if (btnEl) btnEl.classList.add('active');

  ['products', 'orders', 'settings'].forEach(t => {
    const panel = document.getElementById(`admin-tab-${t}`);
    if (panel) panel.classList.toggle('hidden', t !== tab);
  });

  if (tab === 'settings') {
    loadPaymentSettingsToForm();
  }
}

function previewUploadedImage(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    document.getElementById('prod-img-url').value = reader.result;
  };
  reader.readAsDataURL(file);
}

async function saveProduct(e) {
  e.preventDefault();
  const id = document.getElementById('prod-id').value;
  const prodData = {
    id: id || 'p-' + Date.now(),
    store: document.getElementById('prod-store').value,
    name: document.getElementById('prod-name').value.trim(),
    price: Number(document.getElementById('prod-price').value),
    stock: Number(document.getElementById('prod-stock').value),
    img: document.getElementById('prod-img-url').value.trim() || 'https://via.placeholder.com/400',
    desc: document.getElementById('prod-desc').value.trim()
  };

  try {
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
  } catch (err) {
    alert('Бараа хадгалахад алдаа гарлаа: ' + (err.message || err));
  }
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
  document.getElementById('prod-desc').value = p.desc || '';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function deleteProduct(id) {
  if (!confirm('Энэ барааг устгах уу?')) return;
  try {
    if (useCloud) {
      await db.collection('products').doc(id).delete();
    } else {
      products = products.filter(p => p.id !== id);
      saveLocalFallback();
      renderAdminProducts();
      renderProducts();
    }
  } catch (err) {
    alert('Устгахад алдаа гарлаа: ' + (err.message || err));
  }
}

function resetProductForm() {
  document.getElementById('admin-form-title').innerText = '➕ Шинэ бараа нэмэх';
  document.getElementById('admin-product-form').reset();
  document.getElementById('prod-id').value = '';
}

function renderAdminProducts() {
  const tbody = document.getElementById('admin-products-tbody');
  if (!tbody) return;
  tbody.innerHTML = products
    .map(
      p => `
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
  `
    )
    .join('');
}

function renderAdminOrders() {
  const countEl = document.getElementById('admin-order-count');
  if (countEl) countEl.innerText = orders.length;
  const container = document.getElementById('admin-orders-list');
  if (!container) return;

  if (orders.length === 0) {
    container.innerHTML = '<p class="muted-text">Одоогоор захиалга ирээгүй байна.</p>';
    return;
  }

  container.innerHTML = orders
    .map(
      (o, idx) => `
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
  `
    )
    .join('');
}

async function updateOrderStatus(idx, newStatus) {
  const order = orders[idx];
  if (!order) return;
  try {
    if (useCloud) {
      const docId = order.docId || order.id;
      await db.collection('orders').doc(docId).update({ status: newStatus });
    } else {
      order.status = newStatus;
      saveLocalFallback();
    }
    alert(`Захиалгын төлөв "${newStatus}" болж шинэчлэгдлээ!`);
  } catch (err) {
    alert('Захиалгын төлөв шинэчлэхэд алдаа гарлаа: ' + (err.message || err));
  }
}

function loadPaymentSettingsToForm() {
  const bankName = document.getElementById('set-bank-name');
  const bankAcc = document.getElementById('set-bank-acc');
  const bankOwner = document.getElementById('set-bank-owner');
  const qpayUrl = document.getElementById('set-qpay-url');

  if (bankName) bankName.value = paymentSettings.bankName || '';
  if (bankAcc) bankAcc.value = paymentSettings.bankAcc || '';
  if (bankOwner) bankOwner.value = paymentSettings.bankOwner || '';
  if (qpayUrl) qpayUrl.value = paymentSettings.qpayImg || '';
}

function handleQpayUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    document.getElementById('set-qpay-url').value = reader.result;
  };
  reader.readAsDataURL(file);
}

async function savePaymentSettings(e) {
  e.preventDefault();
  paymentSettings = {
    bankName: document.getElementById('set-bank-name').value.trim(),
    bankAcc: document.getElementById('set-bank-acc').value.trim(),
    bankOwner: document.getElementById('set-bank-owner').value.trim(),
    qpayImg: document.getElementById('set-qpay-url').value.trim()
  };

  try {
    if (useCloud) {
      await db.collection('settings').doc('payment').set(paymentSettings, { merge: true });
    }
    saveLocalFallback();
    alert('QPay болон Дансны мэдээлэл амжилттай хадгалагдлаа!');
  } catch (err) {
    saveLocalFallback();
    alert('Cloud руу хадгалахад алдаа гарлаа (Firestore Rules шалгана уу), гэхдээ локал дээр хадгалагдлаа.');
  }
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.add('hidden');
}