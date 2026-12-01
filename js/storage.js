/* ==========================================================================
   Vitanora Beslenme Danışmanlığı - Bulut (Supabase) & Yerel Veri Katmanı
   Tüm bilgisayarlar arası senkronizasyon, kimlik doğrulama ve veri göçü
   ========================================================================== */

(function (global) {
  'use strict';

  const STORAGE_KEY = 'vitanora_clients_v1';
  const LEGACY_STORAGE_KEY = 'vitanora_clients';
  const MIGRATED_FLAG_KEY = 'vitanora_cloud_migrated_v1';

  const DIET_TYPE_LABELS = {
    'yetiskin-kilo-verme': 'Yetişkin — Kilo Verme',
    'yetiskin-saglikli-beslenme': 'Yetişkin — Sağlıklı ve Dengeli Beslenme',
    'yetiskin-kilo-alma': 'Yetişkin — Kilo Alma / Kas Kütlesi',
    'cocuk-buyume-gelisim': 'Çocuk — Büyüme ve Gelişim',
    'cocuk-saglikli-beslenme': 'Çocuk — Sağlıklı Beslenme Alışkanlığı',
    'ozel-beslenme': 'Özel Beslenme Programı',
  };

  let supabaseClient = null;

  function getSupabaseClient() {
    if (supabaseClient) return supabaseClient;
    const cfg = global.VITANORA_SUPABASE_CONFIG;
    if (
      cfg &&
      cfg.url &&
      cfg.anonKey &&
      global.supabase &&
      typeof global.supabase.createClient === 'function'
    ) {
      supabaseClient = global.supabase.createClient(cfg.url.trim(), cfg.anonKey.trim());
    }
    return supabaseClient;
  }

  function isCloudConfigured() {
    return Boolean(getSupabaseClient());
  }

  function generateId(prefix) {
    return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function normalizeText(value) {
    return String(value || '')
      .trim()
      .toLocaleLowerCase('tr-TR');
  }

  function formatDietType(code) {
    return DIET_TYPE_LABELS[code] || code || 'Belirtilmedi';
  }

  function formatDateTR(isoString) {
    if (!isoString) return '—';
    try {
      return new Intl.DateTimeFormat('tr-TR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(new Date(isoString));
    } catch (_) {
      return isoString;
    }
  }

  /* ---------- Yerel Depolama Yardımcıları (Fallback & Migration Kaynağı) ---------- */
  function migrateLegacyLocalIfNeeded() {
    try {
      const currentRaw = localStorage.getItem(STORAGE_KEY);
      if (currentRaw) return;
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!legacyRaw) return;
      const legacyList = JSON.parse(legacyRaw);
      if (!Array.isArray(legacyList) || legacyList.length === 0) return;

      const migrated = legacyList.map(function (item) {
        const createdAt = item.createdAt || new Date().toISOString();
        return {
          id: item.id || generateId('cl'),
          firstName: item.firstName || '',
          lastName: item.lastName || '',
          age: Number(item.age) || 0,
          heightCm: Number(item.heightCm) || 0,
          weightKg: Number(item.weightKg) || 0,
          dietType: item.dietType || 'ozel-beslenme',
          status: 'active',
          deletedAt: null,
          createdAt: createdAt,
          updatedAt: createdAt,
          dietHistory: [
            {
              id: generateId('dh'),
              createdAt: createdAt,
              dietType: item.dietType || 'ozel-beslenme',
              weightKg: Number(item.weightKg) || 0,
              content: item.dietContent || '',
              notes: 'İlk kayıt diyet planı',
            },
          ],
        };
      });

      localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
    } catch (_) {
      // Sessizce devam et
    }
  }

  function readLocalRaw() {
    migrateLegacyLocalIfNeeded();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function writeLocalRaw(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (_) {
      // Sessizce devam et
    }
  }

  function getPendingLocalClients() {
    return readLocalRaw().filter(function (c) {
      return !c.deletedAt;
    });
  }

  /* ---------- Kimlik Doğrulama (Supabase Auth) ---------- */
  async function getCurrentUser() {
    const sb = getSupabaseClient();
    if (!sb) return null;
    const { data, error } = await sb.auth.getUser();
    if (error) return null;
    return data && data.user ? data.user : null;
  }

  async function getMode() {
    if (!isCloudConfigured()) return 'local-fallback';
    const user = await getCurrentUser();
    return user ? 'cloud-authenticated' : 'cloud-unauthenticated';
  }

  async function signIn(email, password) {
    const sb = getSupabaseClient();
    if (!sb) {
      return { ok: false, error: 'Supabase bağlantı ayarları (js/supabase-config.js) henüz tanımlanmamış.' };
    }
    const { data, error } = await sb.auth.signInWithPassword({
      email: String(email).trim(),
      password: String(password),
    });
    if (error) {
      return { ok: false, error: error.message || 'Giriş yapılamadı.' };
    }
    return { ok: true, user: data.user };
  }

  async function signOut() {
    const sb = getSupabaseClient();
    if (!sb) return;
    await sb.auth.signOut();
  }

  function onAuthChange(callback) {
    const sb = getSupabaseClient();
    if (!sb) return;
    sb.auth.onAuthStateChange(function () {
      callback();
    });
  }

  /* ---------- Bulut Veri Dönüştürücüler ---------- */
  function mapCloudClient(row, histories) {
    return {
      id: row.id,
      firstName: row.first_name,
      lastName: row.last_name,
      age: Number(row.age),
      heightCm: Number(row.height_cm),
      weightKg: Number(row.weight_kg),
      dietType: row.diet_type,
      status: row.status || 'active',
      deletedAt: row.deleted_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      dietHistory: (histories || []).map(function (h) {
        return {
          id: h.id,
          createdAt: h.created_at,
          dietType: h.diet_type,
          weightKg: Number(h.weight_kg),
          content: h.content,
          notes: h.notes || '',
        };
      }),
    };
  }

  /* ---------- Ortak CRUD İşlemleri (Bulut Öncelikli) ---------- */
  async function getClients() {
    const mode = await getMode();
    if (mode === 'cloud-unauthenticated') return [];

    if (mode === 'cloud-authenticated') {
      const sb = getSupabaseClient();
      const { data: clientsData, error: clientsErr } = await sb
        .from('clients')
        .select('*')
        .is('deleted_at', null)
        .order('created_at', { ascending: false });

      if (clientsErr || !clientsData) return [];

      const { data: historyData } = await sb
        .from('diet_histories')
        .select('*')
        .order('created_at', { ascending: false });

      const historyByClient = {};
      (historyData || []).forEach(function (h) {
        if (!historyByClient[h.client_id]) historyByClient[h.client_id] = [];
        historyByClient[h.client_id].push(h);
      });

      return clientsData.map(function (row) {
        return mapCloudClient(row, historyByClient[row.id] || []);
      });
    }

    return getPendingLocalClients();
  }

  async function getClientById(id) {
    const clients = await getClients();
    return (
      clients.find(function (c) {
        return c.id === id;
      }) || null
    );
  }

  async function findDuplicateClient(firstName, lastName, age) {
    const clients = await getClients();
    const f = normalizeText(firstName);
    const l = normalizeText(lastName);
    return (
      clients.find(function (c) {
        return (
          normalizeText(c.firstName) === f &&
          normalizeText(c.lastName) === l &&
          Number(c.age) === Number(age)
        );
      }) || null
    );
  }

  async function createClient(payload) {
    const mode = await getMode();
    if (mode === 'cloud-unauthenticated') {
      return { ok: false, reason: 'auth-required' };
    }

    const duplicate = await findDuplicateClient(payload.firstName, payload.lastName, payload.age);
    if (duplicate) {
      return { ok: false, reason: 'duplicate', existing: duplicate };
    }

    if (mode === 'cloud-authenticated') {
      const sb = getSupabaseClient();
      const user = await getCurrentUser();
      const now = new Date().toISOString();

      const { data: insertedClient, error: clientErr } = await sb
        .from('clients')
        .insert({
          user_id: user.id,
          first_name: String(payload.firstName).trim(),
          last_name: String(payload.lastName).trim(),
          age: Number(payload.age),
          height_cm: Number(payload.heightCm),
          weight_kg: Number(payload.weightKg),
          diet_type: payload.dietType,
          status: 'active',
          created_at: payload.createdAt || now,
          updated_at: now,
        })
        .select()
        .single();

      if (clientErr || !insertedClient) {
        return { ok: false, reason: 'db-error', error: clientErr ? clientErr.message : 'Kayıt hatası' };
      }

      const historyPayload = Array.isArray(payload.dietHistory) && payload.dietHistory.length > 0
        ? payload.dietHistory.map(function (h) {
            return {
              client_id: insertedClient.id,
              user_id: user.id,
              diet_type: h.dietType || payload.dietType,
              weight_kg: Number(h.weightKg || payload.weightKg),
              content: String(h.content || '').trim(),
              notes: String(h.notes || '').trim(),
              created_at: h.createdAt || now,
            };
          })
        : [
            {
              client_id: insertedClient.id,
              user_id: user.id,
              diet_type: payload.dietType,
              weight_kg: Number(payload.weightKg),
              content: String(payload.dietContent || '').trim(),
              notes: String(payload.notes || 'İlk danışan kaydı ve diyet planı').trim(),
              created_at: now,
            },
          ];

      const { data: insertedHistories } = await sb
        .from('diet_histories')
        .insert(historyPayload)
        .select();

      return {
        ok: true,
        client: mapCloudClient(insertedClient, insertedHistories || []),
      };
    }

    // Yerel Fallback Modu
    const now = new Date().toISOString();
    const client = {
      id: generateId('cl'),
      firstName: String(payload.firstName).trim(),
      lastName: String(payload.lastName).trim(),
      age: Number(payload.age),
      heightCm: Number(payload.heightCm),
      weightKg: Number(payload.weightKg),
      dietType: payload.dietType,
      status: 'active',
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      dietHistory: [
        {
          id: generateId('dh'),
          createdAt: now,
          dietType: payload.dietType,
          weightKg: Number(payload.weightKg),
          content: String(payload.dietContent || '').trim(),
          notes: String(payload.notes || 'İlk danışan kaydı ve diyet planı').trim(),
        },
      ],
    };

    const all = readLocalRaw();
    all.unshift(client);
    writeLocalRaw(all);
    return { ok: true, client: client };
  }

  async function updateClient(id, updates) {
    const mode = await getMode();
    if (mode === 'cloud-unauthenticated') return null;

    if (mode === 'cloud-authenticated') {
      const sb = getSupabaseClient();
      const dbUpdates = { updated_at: new Date().toISOString() };
      if (updates.firstName !== undefined) dbUpdates.first_name = String(updates.firstName).trim();
      if (updates.lastName !== undefined) dbUpdates.last_name = String(updates.lastName).trim();
      if (updates.age !== undefined) dbUpdates.age = Number(updates.age);
      if (updates.heightCm !== undefined) dbUpdates.height_cm = Number(updates.heightCm);
      if (updates.weightKg !== undefined) dbUpdates.weight_kg = Number(updates.weightKg);
      if (updates.dietType !== undefined) dbUpdates.diet_type = updates.dietType;
      if (updates.status !== undefined) dbUpdates.status = updates.status;

      const { error } = await sb.from('clients').update(dbUpdates).eq('id', id);
      if (error) return null;
      return getClientById(id);
    }

    const all = readLocalRaw();
    const index = all.findIndex(function (c) {
      return c.id === id && !c.deletedAt;
    });
    if (index === -1) return null;

    const current = all[index];
    const updated = Object.assign({}, current, {
      firstName: updates.firstName !== undefined ? String(updates.firstName).trim() : current.firstName,
      lastName: updates.lastName !== undefined ? String(updates.lastName).trim() : current.lastName,
      age: updates.age !== undefined ? Number(updates.age) : current.age,
      heightCm: updates.heightCm !== undefined ? Number(updates.heightCm) : current.heightCm,
      weightKg: updates.weightKg !== undefined ? Number(updates.weightKg) : current.weightKg,
      dietType: updates.dietType !== undefined ? updates.dietType : current.dietType,
      status: updates.status !== undefined ? updates.status : current.status,
      updatedAt: new Date().toISOString(),
    });

    all[index] = updated;
    writeLocalRaw(all);
    return updated;
  }

  async function addDietEntry(clientId, entryPayload) {
    const mode = await getMode();
    if (mode === 'cloud-unauthenticated') return null;

    if (mode === 'cloud-authenticated') {
      const sb = getSupabaseClient();
      const user = await getCurrentUser();
      const client = await getClientById(clientId);
      if (!client || !user) return null;

      const now = new Date().toISOString();
      const dietType = entryPayload.dietType || client.dietType;
      const weightKg = Number(entryPayload.weightKg || client.weightKg);

      const { error: insertErr } = await sb.from('diet_histories').insert({
        client_id: clientId,
        user_id: user.id,
        diet_type: dietType,
        weight_kg: weightKg,
        content: String(entryPayload.content || '').trim(),
        notes: String(entryPayload.notes || '').trim(),
        created_at: now,
      });

      if (insertErr) return null;

      await sb
        .from('clients')
        .update({ weight_kg: weightKg, diet_type: dietType, updated_at: now })
        .eq('id', clientId);

      return getClientById(clientId);
    }

    const all = readLocalRaw();
    const index = all.findIndex(function (c) {
      return c.id === clientId && !c.deletedAt;
    });
    if (index === -1) return null;

    const now = new Date().toISOString();
    const entry = {
      id: generateId('dh'),
      createdAt: now,
      dietType: entryPayload.dietType || all[index].dietType,
      weightKg: Number(entryPayload.weightKg || all[index].weightKg),
      content: String(entryPayload.content || '').trim(),
      notes: String(entryPayload.notes || '').trim(),
    };

    const history = Array.isArray(all[index].dietHistory) ? all[index].dietHistory.slice() : [];
    history.unshift(entry);

    all[index] = Object.assign({}, all[index], {
      weightKg: entry.weightKg,
      dietType: entry.dietType,
      updatedAt: now,
      dietHistory: history,
    });

    writeLocalRaw(all);
    return all[index];
  }

  async function toggleArchiveStatus(clientId) {
    const client = await getClientById(clientId);
    if (!client) return null;
    const nextStatus = client.status === 'archived' ? 'active' : 'archived';
    return updateClient(clientId, { status: nextStatus });
  }

  async function softDeleteClient(clientId) {
    const mode = await getMode();
    if (mode === 'cloud-unauthenticated') return false;

    if (mode === 'cloud-authenticated') {
      const sb = getSupabaseClient();
      const now = new Date().toISOString();
      const { error } = await sb
        .from('clients')
        .update({ deleted_at: now, updated_at: now })
        .eq('id', clientId);
      return !error;
    }

    const all = readLocalRaw();
    const index = all.findIndex(function (c) {
      return c.id === clientId && !c.deletedAt;
    });
    if (index === -1) return false;

    all[index] = Object.assign({}, all[index], {
      deletedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    writeLocalRaw(all);
    return true;
  }

  async function getStats() {
    const clients = await getClients();
    const active = clients.filter(function (c) {
      return c.status !== 'archived';
    }).length;
    const archived = clients.filter(function (c) {
      return c.status === 'archived';
    }).length;
    return {
      total: clients.length,
      active: active,
      archived: archived,
    };
  }

  async function exportBackupJson() {
    const clients = await getClients();
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        brand: 'Vitanora — Saadet Erkuş Kişisel Danışan Arşivi',
        clients: clients,
      },
      null,
      2
    );
  }

  /**
   * Mevcut bilgisayardaki localStorage danışan kayıtlarını mükerrer kayıt
   * oluşturmadan Supabase bulut veritabanına aktarır.
   */
  async function migrateLocalToCloud() {
    const mode = await getMode();
    if (mode !== 'cloud-authenticated') {
      return { ok: false, migratedCount: 0, skippedCount: 0 };
    }

    const localClients = getPendingLocalClients();
    let migratedCount = 0;
    let skippedCount = 0;

    for (let i = 0; i < localClients.length; i++) {
      const item = localClients[i];
      const res = await createClient({
        firstName: item.firstName,
        lastName: item.lastName,
        age: item.age,
        heightCm: item.heightCm,
        weightKg: item.weightKg,
        dietType: item.dietType,
        createdAt: item.createdAt,
        dietHistory: item.dietHistory,
      });

      if (res.ok) {
        if (item.status === 'archived' && res.client) {
          await updateClient(res.client.id, { status: 'archived' });
        }
        migratedCount++;
      } else {
        skippedCount++;
      }
    }

    try {
      localStorage.setItem(MIGRATED_FLAG_KEY, new Date().toISOString());
    } catch (_) {}

    return { ok: true, migratedCount: migratedCount, skippedCount: skippedCount };
  }

  function hasPendingLocalMigration() {
    if (!isCloudConfigured()) return false;
    try {
      if (localStorage.getItem(MIGRATED_FLAG_KEY)) return false;
    } catch (_) {}
    return getPendingLocalClients().length > 0;
  }

  global.VitanoraStore = {
    DIET_TYPE_LABELS: DIET_TYPE_LABELS,
    formatDietType: formatDietType,
    formatDateTR: formatDateTR,
    isCloudConfigured: isCloudConfigured,
    getMode: getMode,
    getCurrentUser: getCurrentUser,
    signIn: signIn,
    signOut: signOut,
    onAuthChange: onAuthChange,
    getClients: getClients,
    getClientById: getClientById,
    createClient: createClient,
    updateClient: updateClient,
    addDietEntry: addDietEntry,
    toggleArchiveStatus: toggleArchiveStatus,
    softDeleteClient: softDeleteClient,
    getStats: getStats,
    exportBackupJson: exportBackupJson,
    migrateLocalToCloud: migrateLocalToCloud,
    hasPendingLocalMigration: hasPendingLocalMigration,
  };
})(window);
