/* ==========================================================================
   Vitanora Beslenme Danışmanlığı - Ana Uygulama Betiği
   Mobil menü, Danışan Modalı, Bulut Senkronizasyonu ve Tekil Giriş Sistemi
   ========================================================================== */

(function () {
  'use strict';

  function getStore() {
    return window.VitanoraStore || null;
  }

  function showToast(message) {
    const toast = document.querySelector('[data-toast]');
    const toastMsg = document.querySelector('[data-toast-message]');
    if (!toast || !toastMsg) return;

    toastMsg.textContent = message;
    toast.classList.add('is-visible');

    window.clearTimeout(toast._hideTimer);
    toast._hideTimer = window.setTimeout(function () {
      toast.classList.remove('is-visible');
    }, 3800);
  }

  /**
   * Ana sayfadaki sayaçları ve bulut bağlantı/oturum durumunu günceller.
   */
  async function syncDashboardUI() {
    const store = getStore();
    if (!store) return;

    const mode = await store.getMode();
    const stats = await store.getStats();

    const countEl = document.querySelector('[data-client-count]');
    const archivedEl = document.querySelector('[data-archived-count]');
    if (countEl) countEl.textContent = mode === 'cloud-unauthenticated' ? '—' : String(stats.active);
    if (archivedEl) archivedEl.textContent = mode === 'cloud-unauthenticated' ? '—' : String(stats.archived);

    const statusBadge = document.querySelector('[data-sync-status]');
    if (statusBadge) {
      if (mode === 'cloud-authenticated') {
        statusBadge.textContent = 'Bulut Senkronize (Supabase)';
        statusBadge.className = 'status-badge status-badge--active';
      } else if (mode === 'cloud-unauthenticated') {
        statusBadge.textContent = 'Giriş Gerekli';
        statusBadge.className = 'status-badge status-badge--archived';
      } else {
        statusBadge.textContent = 'Yerel Mod (Bulut Ayarı Bekliyor)';
        statusBadge.className = 'status-badge status-badge--archived';
      }
    }

    const authBtn = document.querySelector('[data-auth-action]');
    if (authBtn) {
      if (!store.isCloudConfigured()) {
        authBtn.hidden = true;
      } else if (mode === 'cloud-authenticated') {
        authBtn.hidden = false;
        authBtn.textContent = 'Çıkış Yap';
        authBtn.setAttribute('data-auth-state', 'signed-in');
      } else {
        authBtn.hidden = false;
        authBtn.textContent = 'Diyetisyen Girişi';
        authBtn.setAttribute('data-auth-state', 'signed-out');
      }
    }
  }

  /**
   * Mobil navigasyon menüsünü yönetir.
   */
  function initMobileMenu() {
    const toggleBtn = document.querySelector('[data-menu-toggle]');
    const nav = document.querySelector('[data-nav]');
    if (!toggleBtn || !nav) return;

    function closeMenu() {
      nav.classList.remove('is-open');
      toggleBtn.setAttribute('aria-expanded', 'false');
    }

    function openMenu() {
      nav.classList.add('is-open');
      toggleBtn.setAttribute('aria-expanded', 'true');
    }

    toggleBtn.addEventListener('click', function () {
      const isExpanded = toggleBtn.getAttribute('aria-expanded') === 'true';
      if (isExpanded) closeMenu();
      else openMenu();
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && nav.classList.contains('is-open')) {
        closeMenu();
        toggleBtn.focus();
      }
    });

    document.addEventListener('click', function (event) {
      if (nav.classList.contains('is-open') && !nav.contains(event.target) && !toggleBtn.contains(event.target)) {
        closeMenu();
      }
    });
  }

  /**
   * Site genelinde tekil Supabase Authentication modalını yönetir.
   */
  function initAuthModal() {
    const store = getStore();
    const authModal = document.querySelector('[data-auth-modal]');
    const authForm = document.querySelector('[data-auth-form]');
    const authBtn = document.querySelector('[data-auth-action]');
    const closeBtns = document.querySelectorAll('[data-close-auth-modal]');

    function openAuthModal() {
      if (!authModal) return;
      authModal.classList.add('is-open');
      authModal.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      const emailInput = authModal.querySelector('input[type="email"]');
      if (emailInput) {
        window.setTimeout(function () {
          emailInput.focus();
        }, 60);
      }
    }

    function closeAuthModal() {
      if (!authModal) return;
      authModal.classList.remove('is-open');
      authModal.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
    }

    window.VitanoraOpenAuthModal = openAuthModal;

    document.querySelectorAll('[data-open-auth-modal]').forEach(function (el) {
      el.addEventListener('click', openAuthModal);
    });

    if (authBtn && store) {
      authBtn.addEventListener('click', async function () {
        const currentState = authBtn.getAttribute('data-auth-state');
        if (currentState === 'signed-in') {
          await store.signOut();
          await syncDashboardUI();
          window.dispatchEvent(new CustomEvent('vitanora:clients-updated'));
          showToast('Oturum güvenli şekilde kapatıldı.');
        } else {
          openAuthModal();
        }
      });
    }

    closeBtns.forEach(function (btn) {
      btn.addEventListener('click', closeAuthModal);
    });

    if (authModal) {
      authModal.addEventListener('click', function (event) {
        if (event.target === authModal) closeAuthModal();
      });
    }

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && authModal && authModal.classList.contains('is-open')) {
        closeAuthModal();
      }
    });

    if (authForm && store) {
      authForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        const email = authForm.elements.email.value.trim();
        const password = authForm.elements.password.value;
        const errEl = authForm.querySelector('[data-auth-error]');
        if (errEl) errEl.textContent = '';

        const res = await store.signIn(email, password);
        if (!res.ok) {
          if (errEl) errEl.textContent = res.error || 'Giriş başarısız.';
          return;
        }

        authForm.reset();
        closeAuthModal();

        if (store.hasPendingLocalMigration()) {
          const mig = await store.migrateLocalToCloud();
          if (mig.ok && mig.migratedCount > 0) {
            showToast(mig.migratedCount + ' yerel danışan kaydı bulut veritabanına aktarıldı.');
          } else {
            showToast('Diyetisyen oturumu açıldı. Veriler bulut ile senkronize.');
          }
        } else {
          showToast('Diyetisyen oturumu açıldı. Veriler bulut ile senkronize.');
        }

        await syncDashboardUI();
        window.dispatchEvent(new CustomEvent('vitanora:clients-updated'));
      });
    }
  }

  /**
   * Danışan Bilgileri Modalını ve form doğrulamasını yönetir.
   */
  function initClientModal() {
    const modal = document.querySelector('[data-client-modal]');
    const form = document.querySelector('[data-client-form]');
    const openTriggers = document.querySelectorAll('[data-open-client-modal]');
    const closeTriggers = document.querySelectorAll('[data-close-client-modal]');
    const nav = document.querySelector('[data-nav]');
    const toggleBtn = document.querySelector('[data-menu-toggle]');

    if (!modal || !form) return;

    let lastFocusedElement = null;

    function clearErrors() {
      form.querySelectorAll('.form-error').forEach(function (el) {
        el.textContent = '';
      });
      form.querySelectorAll('.is-invalid').forEach(function (el) {
        el.classList.remove('is-invalid');
      });
    }

    function setFieldError(fieldName, message) {
      const input = form.elements[fieldName];
      const errorEl = form.querySelector('[data-error-for="' + fieldName + '"]');
      if (input) input.classList.add('is-invalid');
      if (errorEl) errorEl.textContent = message;
    }

    async function openModal() {
      const store = getStore();
      if (store) {
        const mode = await store.getMode();
        if (mode === 'cloud-unauthenticated') {
          showToast('Danışan eklemek için önce diyetisyen hesabınızla giriş yapın.');
          if (typeof window.VitanoraOpenAuthModal === 'function') window.VitanoraOpenAuthModal();
          return;
        }
      }

      lastFocusedElement = document.activeElement;
      if (nav && nav.classList.contains('is-open')) {
        nav.classList.remove('is-open');
        if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
      }

      modal.classList.add('is-open');
      modal.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';

      const firstInput = form.querySelector('input, select, textarea');
      if (firstInput) {
        window.setTimeout(function () {
          firstInput.focus();
        }, 60);
      }
    }

    function closeModal() {
      modal.classList.remove('is-open');
      modal.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
      if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
        lastFocusedElement.focus();
      }
    }

    openTriggers.forEach(function (btn) {
      btn.addEventListener('click', openModal);
    });

    closeTriggers.forEach(function (btn) {
      btn.addEventListener('click', closeModal);
    });

    modal.addEventListener('click', function (event) {
      if (event.target === modal) closeModal();
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && modal.classList.contains('is-open')) {
        closeModal();
      }
    });

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      clearErrors();

      const firstName = form.elements.firstName.value.trim();
      const lastName = form.elements.lastName.value.trim();
      const age = Number(form.elements.age.value);
      const height = Number(form.elements.height.value);
      const weight = Number(form.elements.weight.value);
      const dietType = form.elements.dietType.value;
      const dietContent = form.elements.dietContent.value.trim();

      let isValid = true;
      if (!firstName) { setFieldError('firstName', 'Lütfen danışanın ismini giriniz.'); isValid = false; }
      if (!lastName) { setFieldError('lastName', 'Lütfen danışanın soyismini giriniz.'); isValid = false; }
      if (!form.elements.age.value || Number.isNaN(age) || age < 1 || age > 120) {
        setFieldError('age', 'Geçerli bir yaş giriniz (1 - 120).'); isValid = false;
      }
      if (!form.elements.height.value || Number.isNaN(height) || height < 40 || height > 250) {
        setFieldError('height', 'Geçerli bir boy giriniz (40 - 250 cm).'); isValid = false;
      }
      if (!form.elements.weight.value || Number.isNaN(weight) || weight < 5 || weight > 350) {
        setFieldError('weight', 'Geçerli bir kilo giriniz (5 - 350 kg).'); isValid = false;
      }
      if (!dietType) { setFieldError('dietType', 'Lütfen diyet türünü seçiniz.'); isValid = false; }
      if (!dietContent) { setFieldError('dietContent', 'Lütfen diyet içeriğini giriniz.'); isValid = false; }

      if (!isValid) return;

      const store = getStore();
      if (store) {
        const result = await store.createClient({
          firstName: firstName,
          lastName: lastName,
          age: age,
          heightCm: height,
          weightKg: weight,
          dietType: dietType,
          dietContent: dietContent,
        });

        if (!result.ok) {
          if (result.reason === 'duplicate') {
            setFieldError('firstName', 'Bu isim, soyisim ve yaşta bir danışan kaydı zaten arşivde mevcut.');
          } else if (result.reason === 'auth-required') {
            closeModal();
            if (typeof window.VitanoraOpenAuthModal === 'function') window.VitanoraOpenAuthModal();
          } else {
            setFieldError('firstName', result.error || 'Kayıt sırasında bir hata oluştu.');
          }
          return;
        }
      }

      await syncDashboardUI();
      window.dispatchEvent(new CustomEvent('vitanora:clients-updated'));
      form.reset();
      closeModal();
      showToast(firstName + ' ' + lastName + ' kaydedildi ve Danışan Arşivi’ne eklendi.');
    });
  }

  function init3DTiltCards() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    document.querySelectorAll('.tilt-card').forEach(function (card) {
      card.addEventListener('mousemove', function (event) {
        const rect = card.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width - 0.5;
        const y = (event.clientY - rect.top) / rect.height - 0.5;
        card.style.transform =
          'perspective(1000px) rotateX(' + (-y * 4.5).toFixed(2) + 'deg) rotateY(' + (x * 4.5).toFixed(2) + 'deg) translateY(-3px)';
      });
      card.addEventListener('mouseleave', function () {
        card.style.transform = '';
      });
    });
  }

  function initFooterYear() {
    const yearEl = document.querySelector('[data-year]');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());
  }

  function initBuilderContext() {
    const titleEl = document.querySelector('[data-builder-title]');
    const descEl = document.querySelector('[data-builder-desc]');
    const badgeEl = document.querySelector('[data-builder-badge]');
    if (!titleEl || !descEl || !badgeEl) return;

    const params = new URLSearchParams(window.location.search);
    const tip = params.get('tip');
    const gorunum = params.get('gorunum');
    const views = {
      yetiskin: {
        badge: 'Yetişkin Kategorisi',
        title: 'Yetişkin Diyet Listesi Oluştur',
        desc: 'Yetişkin danışanlar için yaş, cinsiyet, boy, kilo ve beslenme hedeflerine uygun öğün planı oluşturma modülü bir sonraki aşamada buraya eklenecektir.',
        navKey: 'yetiskin',
      },
      cocuk: {
        badge: 'Çocuk Kategorisi',
        title: 'Çocuk Diyet Listesi Oluştur',
        desc: 'Çocuk danışanlar için büyüme ve gelişim dönemine uygun, dengeli öğün planı oluşturma modülü bir sonraki aşamada buraya eklenecektir.',
        navKey: 'cocuk',
      },
      listeler: {
        badge: 'Kayıtlı Planlar',
        title: 'Diyet Listeleri',
        desc: 'Oluşturulan yetişkin ve çocuk diyet listelerini görüntüleme, düzenleme ve PDF olarak dışa aktarma modülü burada yer alacaktır.',
        navKey: 'listeler',
      },
    };
    const selected = views[tip] || views[gorunum] || views.yetiskin;
    badgeEl.textContent = selected.badge;
    titleEl.textContent = selected.title;
    descEl.textContent = selected.desc;
    document.title = selected.title + " | Vitanora — Saadet Erkuş'la Sağlıklı Hayat";
    const activeNav = document.querySelector('[data-nav-key="' + selected.navKey + '"]');
    if (activeNav) {
      activeNav.classList.add('is-active');
      activeNav.setAttribute('aria-current', 'page');
    }
  }

  document.addEventListener('DOMContentLoaded', async function () {
    initMobileMenu();
    initFooterYear();
    initAuthModal();
    initClientModal();
    init3DTiltCards();
    initBuilderContext();
    await syncDashboardUI();

    const store = getStore();
    if (store && typeof store.onAuthChange === 'function') {
      store.onAuthChange(function () {
        syncDashboardUI();
        window.dispatchEvent(new CustomEvent('vitanora:clients-updated'));
      });
    }
  });
})();
