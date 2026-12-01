/* ==========================================================================
   Vitanora - Danışan Arşivi & Detay Yönetimi Etkileşimleri (Async Bulut Uyumlu)
   ========================================================================== */

(function () {
  'use strict';

  if (!window.VitanoraStore) return;
  const Store = window.VitanoraStore;

  const state = {
    statusFilter: 'all',
    searchQuery: '',
    dietFilter: 'all',
    sortBy: 'newest',
    activeClientId: null,
  };

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showArchiveToast(message) {
    const toast = document.querySelector('[data-toast]');
    const toastMsg = document.querySelector('[data-toast-message]');
    if (!toast || !toastMsg) return;
    toastMsg.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(toast._hideTimer);
    toast._hideTimer = window.setTimeout(function () {
      toast.classList.remove('is-visible');
    }, 3500);
  }

  async function renderStats() {
    const stats = await Store.getStats();
    const totalEl = document.querySelector('[data-stat-total]');
    const activeEl = document.querySelector('[data-stat-active]');
    const archivedEl = document.querySelector('[data-stat-archived]');

    if (totalEl) totalEl.textContent = String(stats.total);
    if (activeEl) activeEl.textContent = String(stats.active);
    if (archivedEl) archivedEl.textContent = String(stats.archived);
  }

  async function getFilteredClients() {
    let list = await Store.getClients();

    if (state.statusFilter !== 'all') {
      list = list.filter(function (c) {
        return c.status === state.statusFilter;
      });
    }

    if (state.dietFilter !== 'all') {
      list = list.filter(function (c) {
        return c.dietType === state.dietFilter;
      });
    }

    if (state.searchQuery) {
      const q = state.searchQuery.toLocaleLowerCase('tr-TR');
      list = list.filter(function (c) {
        const fullName = (c.firstName + ' ' + c.lastName).toLocaleLowerCase('tr-TR');
        return fullName.indexOf(q) !== -1;
      });
    }

    list.sort(function (a, b) {
      if (state.sortBy === 'oldest') {
        return new Date(a.createdAt) - new Date(b.createdAt);
      }
      if (state.sortBy === 'name-asc') {
        return (a.firstName + ' ' + a.lastName).localeCompare(b.firstName + ' ' + b.lastName, 'tr-TR');
      }
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    return list;
  }

  async function renderTable() {
    const tbody = document.querySelector('[data-archive-tbody]');
    const emptyEl = document.querySelector('[data-archive-empty]');
    const authGateEl = document.querySelector('[data-archive-auth-required]');
    const tableCard = document.querySelector('[data-archive-table-card]');
    if (!tbody || !emptyEl) return;

    const mode = await Store.getMode();
    if (mode === 'cloud-unauthenticated') {
      if (authGateEl) authGateEl.hidden = false;
      if (tableCard) tableCard.hidden = true;
      return;
    }

    if (authGateEl) authGateEl.hidden = true;
    if (tableCard) tableCard.hidden = false;

    await renderStats();
    const clients = await getFilteredClients();

    if (clients.length === 0) {
      tbody.innerHTML = '';
      emptyEl.hidden = false;
      return;
    }

    emptyEl.hidden = true;
    tbody.innerHTML = clients
      .map(function (c) {
        const isArchived = c.status === 'archived';
        const statusBadge = isArchived
          ? '<span class="status-badge status-badge--archived">Arşivlenmiş</span>'
          : '<span class="status-badge status-badge--active">Aktif</span>';
        const archiveBtnText = isArchived ? 'Aktifleştir' : 'Arşivle';

        return (
          '<tr>' +
          '<td class="client-name-cell">' +
          escapeHtml(c.firstName + ' ' + c.lastName) +
          '<span class="client-id-sub">ID: ' + escapeHtml(c.id) + '</span>' +
          '</td>' +
          '<td>' + escapeHtml(c.age) + '</td>' +
          '<td>' + escapeHtml(c.heightCm) + ' cm / ' + escapeHtml(c.weightKg) + ' kg</td>' +
          '<td>' + escapeHtml(Store.formatDietType(c.dietType)) + '</td>' +
          '<td>' + escapeHtml(Store.formatDateTR(c.createdAt)) + '</td>' +
          '<td>' + statusBadge + '</td>' +
          '<td>' +
          '<div class="table-actions">' +
          '<button type="button" class="btn btn-primary btn-sm" data-open-detail="' + escapeHtml(c.id) + '">Detay</button>' +
          '<button type="button" class="btn btn-outline btn-sm" data-quick-archive="' + escapeHtml(c.id) + '">' + archiveBtnText + '</button>' +
          '</div>' +
          '</td>' +
          '</tr>'
        );
      })
      .join('');
  }

  function renderDietHistory(client) {
    const listEl = document.querySelector('[data-diet-history-list]');
    const countEl = document.querySelector('[data-history-count]');
    const history = Array.isArray(client.dietHistory) ? client.dietHistory : [];

    if (countEl) countEl.textContent = String(history.length);
    if (!listEl) return;

    if (history.length === 0) {
      listEl.innerHTML = '<p class="archive-subtitle">Henüz kayıtlı diyet listesi bulunmuyor.</p>';
      return;
    }

    listEl.innerHTML = history
      .map(function (entry, idx) {
        return (
          '<article class="diet-history-item">' +
          '<div class="diet-history-head">' +
          '<span class="diet-history-date">' +
          (idx === 0 ? 'Güncel Plan • ' : 'Geçmiş Plan • ') +
          escapeHtml(Store.formatDateTR(entry.createdAt)) +
          '</span>' +
          '<span class="diet-history-meta">' +
          escapeHtml(Store.formatDietType(entry.dietType)) +
          ' • Dönem Kilosu: <strong>' + escapeHtml(entry.weightKg) + ' kg</strong>' +
          '</span>' +
          '</div>' +
          '<p class="diet-history-content">' + escapeHtml(entry.content) + '</p>' +
          (entry.notes ? '<p class="diet-history-notes">Not: ' + escapeHtml(entry.notes) + '</p>' : '') +
          '</article>'
        );
      })
      .join('');
  }

  async function openDetailModal(clientId) {
    const client = await Store.getClientById(clientId);
    const modal = document.querySelector('[data-detail-modal]');
    const editForm = document.querySelector('[data-detail-edit-form]');
    const newDietForm = document.querySelector('[data-new-diet-form]');
    if (!client || !modal || !editForm || !newDietForm) return;

    state.activeClientId = client.id;

    document.querySelector('[data-detail-name]').textContent = client.firstName + ' ' + client.lastName;
    document.querySelector('[data-detail-meta]').innerHTML =
      '<span><strong>Danışan ID:</strong> ' + escapeHtml(client.id) + '</span>' +
      '<span><strong>Kayıt Tarihi:</strong> ' + escapeHtml(Store.formatDateTR(client.createdAt)) + '</span>' +
      '<span><strong>Durum:</strong> ' + (client.status === 'archived' ? 'Arşivlenmiş' : 'Aktif') + '</span>';

    editForm.elements.firstName.value = client.firstName;
    editForm.elements.lastName.value = client.lastName;
    editForm.elements.age.value = client.age;
    editForm.elements.height.value = client.heightCm;
    editForm.elements.weight.value = client.weightKg;
    editForm.elements.dietType.value = client.dietType;
    editForm.elements.status.value = client.status || 'active';

    const toggleBtn = document.querySelector('[data-detail-toggle-archive]');
    if (toggleBtn) {
      toggleBtn.textContent = client.status === 'archived' ? 'Tekrar Aktifleştir' : 'Danışanı Arşivle';
    }

    newDietForm.elements.dietType.value = client.dietType;
    newDietForm.elements.weightKg.value = client.weightKg;
    newDietForm.elements.content.value = '';
    newDietForm.elements.notes.value = '';

    renderDietHistory(client);

    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeDetailModal() {
    const modal = document.querySelector('[data-detail-modal]');
    if (!modal) return;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    state.activeClientId = null;
  }

  function initArchiveEvents() {
    document.querySelectorAll('[data-status-filter]').forEach(function (tab) {
      tab.addEventListener('click', function () {
        document.querySelectorAll('[data-status-filter]').forEach(function (t) {
          t.classList.remove('is-active');
          t.setAttribute('aria-selected', 'false');
        });
        tab.classList.add('is-active');
        tab.setAttribute('aria-selected', 'true');
        state.statusFilter = tab.getAttribute('data-status-filter');
        renderTable();
      });
    });

    const searchInput = document.querySelector('[data-archive-search]');
    const dietSelect = document.querySelector('[data-archive-diet-filter]');
    const sortSelect = document.querySelector('[data-archive-sort]');

    if (searchInput) {
      searchInput.addEventListener('input', function () {
        state.searchQuery = searchInput.value.trim();
        renderTable();
      });
    }
    if (dietSelect) {
      dietSelect.addEventListener('change', function () {
        state.dietFilter = dietSelect.value;
        renderTable();
      });
    }
    if (sortSelect) {
      sortSelect.addEventListener('change', function () {
        state.sortBy = sortSelect.value;
        renderTable();
      });
    }

    const tbody = document.querySelector('[data-archive-tbody]');
    if (tbody) {
      tbody.addEventListener('click', async function (event) {
        const detailBtn = event.target.closest('[data-open-detail]');
        if (detailBtn) {
          await openDetailModal(detailBtn.getAttribute('data-open-detail'));
          return;
        }
        const archiveBtn = event.target.closest('[data-quick-archive]');
        if (archiveBtn) {
          const updated = await Store.toggleArchiveStatus(archiveBtn.getAttribute('data-quick-archive'));
          if (updated) {
            await renderTable();
            showArchiveToast(
              updated.firstName + ' ' + updated.lastName + (updated.status === 'archived' ? ' arşivlendi.' : ' tekrar aktifleştirildi.')
            );
          }
        }
      });
    }

    document.querySelectorAll('[data-close-detail-modal]').forEach(function (btn) {
      btn.addEventListener('click', closeDetailModal);
    });

    const detailModal = document.querySelector('[data-detail-modal]');
    if (detailModal) {
      detailModal.addEventListener('click', function (event) {
        if (event.target === detailModal) closeDetailModal();
      });
    }

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && detailModal && detailModal.classList.contains('is-open')) {
        closeDetailModal();
      }
    });

    document.querySelectorAll('[data-detail-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const target = btn.getAttribute('data-detail-tab');
        document.querySelectorAll('[data-detail-tab]').forEach(function (b) {
          b.classList.remove('is-active');
          b.setAttribute('aria-selected', 'false');
        });
        document.querySelectorAll('[data-detail-panel]').forEach(function (p) {
          p.classList.remove('is-active');
        });
        btn.classList.add('is-active');
        btn.setAttribute('aria-selected', 'true');
        const panel = document.querySelector('[data-detail-panel="' + target + '"]');
        if (panel) panel.classList.add('is-active');
      });
    });

    const editForm = document.querySelector('[data-detail-edit-form]');
    if (editForm) {
      editForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        if (!state.activeClientId) return;

        const updated = await Store.updateClient(state.activeClientId, {
          firstName: editForm.elements.firstName.value,
          lastName: editForm.elements.lastName.value,
          age: editForm.elements.age.value,
          heightCm: editForm.elements.height.value,
          weightKg: editForm.elements.weight.value,
          dietType: editForm.elements.dietType.value,
          status: editForm.elements.status.value,
        });

        if (updated) {
          await renderTable();
          await openDetailModal(updated.id);
          showArchiveToast('Danışan bilgileri güncellendi.');
        }
      });
    }

    const toggleArchiveBtn = document.querySelector('[data-detail-toggle-archive]');
    if (toggleArchiveBtn) {
      toggleArchiveBtn.addEventListener('click', async function () {
        if (!state.activeClientId) return;
        const updated = await Store.toggleArchiveStatus(state.activeClientId);
        if (updated) {
          await renderTable();
          await openDetailModal(updated.id);
          showArchiveToast(updated.status === 'archived' ? 'Danışan arşivlendi.' : 'Danışan tekrar aktifleştirildi.');
        }
      });
    }

    const softDeleteBtn = document.querySelector('[data-detail-soft-delete]');
    if (softDeleteBtn) {
      softDeleteBtn.addEventListener('click', async function () {
        if (!state.activeClientId) return;
        const confirmed = window.confirm(
          'Bu danışan kaydını arşiv görünümünden kaldırmak istediğinize emin misiniz? (Veriler soft-delete ile korunur.)'
        );
        if (!confirmed) return;

        if (await Store.softDeleteClient(state.activeClientId)) {
          closeDetailModal();
          await renderTable();
          showArchiveToast('Danışan kaydı arşiv görünümünden kaldırıldı.');
        }
      });
    }

    const newDietForm = document.querySelector('[data-new-diet-form]');
    if (newDietForm) {
      newDietForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        if (!state.activeClientId) return;
        if (!newDietForm.elements.content.value.trim()) return;

        const updated = await Store.addDietEntry(state.activeClientId, {
          dietType: newDietForm.elements.dietType.value,
          weightKg: newDietForm.elements.weightKg.value,
          content: newDietForm.elements.content.value,
          notes: newDietForm.elements.notes.value,
        });

        if (updated) {
          await renderTable();
          await openDetailModal(updated.id);
          showArchiveToast('Yeni diyet listesi danışan geçmişine eklendi.');
        }
      });
    }

    const exportBtn = document.querySelector('[data-export-json]');
    if (exportBtn) {
      exportBtn.addEventListener('click', async function () {
        const json = await Store.exportBackupJson();
        const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'vitanora-danisan-arsivi-' + new Date().toISOString().slice(0, 10) + '.json';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showArchiveToast('Danışan arşivi yedeği indirildi.');
      });
    }

    window.addEventListener('vitanora:clients-updated', function () {
      renderTable();
    });
  }

  document.addEventListener('DOMContentLoaded', async function () {
    await renderTable();
    initArchiveEvents();
  });
})();
