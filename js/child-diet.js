/* ==========================================================================
   Vitanora - Çocuk Beslenmesi Değerlendirme, Örnek Diyetler, Editör & Yazdırma
   ========================================================================== */

(function () {
  'use strict';

  const Data = window.VitanoraChildDietData;
  const Store = window.VitanoraStore;
  if (!Data) return;

  const EMPTY_PROMPT_TEXT = "Sonuçlar için bilgileri girip Hesapla'ya basın";

  const MEAL_META = [
    { key: 'kahvalti', label: 'Kahvaltı', options: Data.KAHVALTI_SECENEKLERI },
    { key: 'kusluk', label: 'Kuşluk (Ara Öğün 1)', options: Data.ARA_OGUN_IKILILERI },
    { key: 'ogle', label: 'Öğle Yemeği', options: Data.OGLE_AKSAM_SECENEKLERI },
    { key: 'ikindi', label: 'İkindi (Ara Öğün 2)', options: Data.ARA_OGUN_IKILILERI },
    { key: 'aksam', label: 'Akşam Yemeği', options: Data.OGLE_AKSAM_SECENEKLERI },
    { key: 'gece', label: 'Gece / Yatmadan Önce (Ara Öğün 3)', options: Data.ARA_OGUN_IKILILERI },
  ];

  const state = {
    activeTab: 'assessment',
    hasCalculated: false,
    isStale: false,
    hasLoadedDiet: false,
    currentPresetKcal: 1500,
    targetKcal: 1500,
    isDirty: false,
    ageYears: null,
    ageMonths: null,
    sex: '',
    heightCm: null,
    weightKg: null,
    activity: '',
    meals: cloneMeals(Data.SAMPLE_PLANS[1500].meals),
  };

  function cloneMeals(mealsObj) {
    const copy = {};
    MEAL_META.forEach(function (m) {
      copy[m.key] = (mealsObj[m.key] || []).map(function (row) {
        return { food: row.food, qty: Number(row.qty), note: row.note || '' };
      });
    });
    return copy;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function parseDecimal(raw) {
    if (raw === null || raw === undefined) return NaN;
    const cleaned = String(raw).trim().replace(',', '.');
    if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) return NaN;
    return Number(cleaned);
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
    }, 3600);
  }

  /* --------------------------------------------------------------------------
     IOM / DRI Çocuk EER Hesabı (3 - 18 Yaş, yaş = toplam ay / 12)
     -------------------------------------------------------------------------- */
  function calculateIOMChildEER(ageDecimal, sex, heightCm, weightKg, activityKey) {
    const heightM = heightCm / 100;
    const paInfo = (Data.IOM_EER_PA[sex] || Data.IOM_EER_PA.female)[activityKey];
    const pa = paInfo ? paInfo.pa : 1.0;
    const growthTerm = ageDecimal < 9 ? 20 : 25;

    if (sex === 'male') {
      return 88.5 - 61.9 * ageDecimal + pa * (26.7 * weightKg + 903 * heightM) + growthTerm;
    }
    return 135.3 - 30.8 * ageDecimal + pa * (10.0 * weightKg + 934 * heightM) + growthTerm;
  }

  function roundTo5(val) {
    return Math.round(val / 5) * 5;
  }

  /* --------------------------------------------------------------------------
     WHO BKİ-Yaş LMS Z-Skoru, Persentil ve Ters Dönüşüm (İdeal Kilo)
     - 36-60 ay: WHO 2006 (0-5 yaş): Fazla kilolu > +2 SD, Obez > +3 SD, Zayıf < -2 SD
     - 61-227 ay: WHO 2007 (5-19 yaş): Fazla kilolu > +1 SD, Obez > +2 SD, Zayıf < -2 SD
     -------------------------------------------------------------------------- */
  function computeLMSZScore(bmi, lms) {
    if (!lms || !lms.M || !lms.S) return null;
    if (lms.L === 0) return Math.log(bmi / lms.M) / lms.S;
    return (Math.pow(bmi / lms.M, lms.L) - 1) / (lms.L * lms.S);
  }

  function inverseLMSBMI(z, lms) {
    if (!lms || !lms.M || !lms.S) return null;
    if (lms.L === 0) return lms.M * Math.exp(lms.S * z);
    return lms.M * Math.pow(1 + lms.L * lms.S * z, 1 / lms.L);
  }

  function normalCDF(z) {
    // Abramowitz & Stegun 7.1.26 yaklaşımı
    const t = 1 / (1 + 0.2316419 * Math.abs(z));
    const d = 0.3989422804014327 * Math.exp((-z * z) / 2);
    const p =
      d *
      t *
      (0.31938153 +
        t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return z > 0 ? 1 - p : p;
  }

  function classifyWHOStatus(zScore, totalMonths) {
    if (zScore === null) return 'WHO LMS verisi eksik (TODO)';
    if (totalMonths <= 60) {
      if (zScore < -2) return 'Zayıf';
      if (zScore <= 2) return 'Normal';
      if (zScore <= 3) return 'Fazla kilolu';
      return 'Obez';
    }
    if (zScore < -2) return 'Zayıf';
    if (zScore <= 1) return 'Normal';
    if (zScore <= 2) return 'Fazla kilolu';
    return 'Obez';
  }

  function clampPresetKcal(kcal) {
    const rounded = Math.round(kcal / 100) * 100;
    return Math.max(1200, Math.min(2500, rounded));
  }

  function calculateTotalDietKcal() {
    let total = 0;
    MEAL_META.forEach(function (m) {
      (state.meals[m.key] || []).forEach(function (row) {
        const info = Data.FOOD_CALORIES[row.food];
        total += (info ? info.kcal : 0) * Number(row.qty || 0);
      });
    });
    return Math.round(total);
  }

  function syncDietEditorVisibility() {
    const emptyHint = document.querySelector('[data-diet-empty-hint]');
    const editorCard = document.querySelector('[data-diet-editor-card]');
    const shouldShow = state.activeTab === 'presets' || state.hasLoadedDiet;
    if (emptyHint) emptyHint.hidden = shouldShow;
    if (editorCard) editorCard.hidden = !shouldShow;
  }

  function loadPreset(kcal, askIfDirty) {
    if (askIfDirty && state.isDirty) {
      const ok = window.confirm('Elle yaptığınız değişiklikler silinecek, devam edilsin mi?');
      if (!ok) return false;
    }

    const plan = Data.SAMPLE_PLANS[kcal];
    if (!plan) return false;
    state.currentPresetKcal = kcal;
    state.meals = cloneMeals(plan.meals);
    state.isDirty = false;
    state.hasLoadedDiet = true;
    renderPresetButtons();
    renderMeals();
    syncDietEditorVisibility();
    return true;
  }

  function clearFormErrors(form) {
    form.querySelectorAll('[data-child-err]').forEach(function (el) {
      el.textContent = '';
    });
    form.querySelectorAll('[aria-invalid]').forEach(function (el) {
      el.removeAttribute('aria-invalid');
      el.classList.remove('is-invalid');
    });
    const summary = document.querySelector('[data-validation-summary]');
    if (summary) {
      summary.hidden = true;
      summary.textContent = '';
    }
  }

  function setFieldError(form, name, message) {
    const input = form.elements[name];
    const errEl = form.querySelector('[data-child-err="' + name + '"]');
    if (input) {
      input.setAttribute('aria-invalid', 'true');
      input.classList.add('is-invalid');
    }
    if (errEl) errEl.textContent = message;
  }

  function validateAssessmentForm(form) {
    clearFormErrors(form);
    const errors = [];

    const rawYears = form.elements.ageYears.value.trim();
    const rawMonths = form.elements.ageMonths.value.trim();
    const sex = form.elements.sex.value;
    const activity = form.elements.activity.value;
    const rawHeight = form.elements.heightCm.value.trim();
    const rawWeight = form.elements.weightKg.value.trim();

    const years = rawYears === '' ? NaN : Number(rawYears);
    const months = rawMonths === '' ? NaN : Number(rawMonths);
    const heightCm = parseDecimal(rawHeight);
    const weightKg = parseDecimal(rawWeight);

    if (rawYears === '' || !Number.isInteger(years) || years < 3 || years > 18) {
      const msg = 'Yaş (yıl) 3 ile 18 arasında tam sayı olmalıdır.';
      setFieldError(form, 'ageYears', msg);
      errors.push({ field: form.elements.ageYears, msg: msg });
    }

    if (rawMonths === '' || !Number.isInteger(months) || months < 0 || months > 11) {
      const msg = 'Ay 0 ile 11 arasında tam sayı olmalıdır.';
      setFieldError(form, 'ageMonths', msg);
      errors.push({ field: form.elements.ageMonths, msg: msg });
    }

    if (errors.length === 0) {
      const totalMonths = years * 12 + months;
      if (totalMonths < 36 || totalMonths > 227) {
        const msg = 'Desteklenen yaş aralığı 36 ay (3 yıl) ile 227 ay (18 yıl 11 ay) arasıdır.';
        setFieldError(form, 'ageYears', msg);
        errors.push({ field: form.elements.ageYears, msg: msg });
      }
    }

    if (!sex) {
      const msg = 'Lütfen cinsiyet seçiniz.';
      setFieldError(form, 'sex', msg);
      errors.push({ field: form.elements.sex, msg: msg });
    }

    if (!activity) {
      const msg = 'Lütfen aktivite düzeyini seçiniz.';
      setFieldError(form, 'activity', msg);
      errors.push({ field: form.elements.activity, msg: msg });
    }

    if (Number.isNaN(heightCm) || heightCm < 40 || heightCm > 250) {
      const msg = 'Boy 40 ile 250 cm arasında geçerli bir sayı olmalıdır.';
      setFieldError(form, 'heightCm', msg);
      errors.push({ field: form.elements.heightCm, msg: msg });
    }

    if (Number.isNaN(weightKg) || weightKg < 5 || weightKg > 350) {
      const msg = 'Kilo 5 ile 350 kg arasında geçerli bir sayı olmalıdır.';
      setFieldError(form, 'weightKg', msg);
      errors.push({ field: form.elements.weightKg, msg: msg });
    }

    if (errors.length > 0) {
      const summary = document.querySelector('[data-validation-summary]');
      if (summary) {
        summary.textContent = 'Lütfen formdaki ' + errors.length + ' hatayı düzeltin: ' + errors[0].msg;
        summary.hidden = false;
      }
      if (errors[0].field && typeof errors[0].field.focus === 'function') {
        errors[0].field.focus();
      }
      return null;
    }

    return {
      ageYears: years,
      ageMonths: months,
      totalMonths: years * 12 + months,
      sex: sex,
      activity: activity,
      heightCm: heightCm,
      weightKg: weightKg,
    };
  }

  function setStaleState(isStale) {
    state.isStale = isStale;
    const staleEl = document.querySelector('[data-stale-warning]');
    const resultsPanel = document.querySelector('[data-results-panel]');
    const calorieBar = document.querySelector('[data-calorie-summary-bar]');
    if (staleEl) staleEl.hidden = !isStale;
    if (resultsPanel) resultsPanel.classList.toggle('is-stale', isStale);
    if (calorieBar) calorieBar.classList.toggle('is-stale', isStale);
  }

  function resetResultsToEmpty() {
    state.hasCalculated = false;
    state.hasLoadedDiet = false;
    state.isDirty = false;
    setStaleState(false);

    const bmiEl = document.getElementById('out-bmi');
    const statusEl = document.getElementById('out-status');
    const zNoteEl = document.querySelector('[data-zscore-note]');
    const idealEl = document.getElementById('out-ideal-weight');
    const idealRangeEl = document.querySelector('[data-ideal-range-note]');
    const recKcalEl = document.getElementById('out-recommended-kcal');
    const closestEl = document.querySelector('[data-closest-plan-note]');
    const formulaNoteEl = document.querySelector('[data-eer-formula-note]');
    const outlierEl = document.querySelector('[data-outlier-warning]');

    if (bmiEl) bmiEl.value = EMPTY_PROMPT_TEXT;
    if (statusEl) statusEl.value = EMPTY_PROMPT_TEXT;
    if (zNoteEl) zNoteEl.textContent = '';
    if (idealEl) idealEl.value = EMPTY_PROMPT_TEXT;
    if (idealRangeEl) idealRangeEl.textContent = '';
    if (recKcalEl) recKcalEl.value = '';
    if (closestEl) closestEl.textContent = '';
    if (formulaNoteEl) formulaNoteEl.textContent = EMPTY_PROMPT_TEXT;
    if (outlierEl) outlierEl.hidden = true;

    syncDietEditorVisibility();
  }

  function computeAssessmentMetrics(input) {
    const heightM = input.heightCm / 100;
    const bmi = input.weightKg / (heightM * heightM);
    const ageDecimal = input.totalMonths / 12;

    const lmsTable = Data.WHO_LMS_BMI[input.sex] || {};
    const lms = lmsTable[input.totalMonths] || null;
    const zScore = computeLMSZScore(bmi, lms);
    const percentile = zScore !== null ? normalCDF(zScore) * 100 : null;
    const status = classifyWHOStatus(zScore, input.totalMonths);

    let idealKg = null;
    let minKg = null;
    let maxKg = null;
    if (lms) {
      const medianBMI = inverseLMSBMI(0, lms);
      const minBMI = inverseLMSBMI(-2, lms);
      const maxBMI = inverseLMSBMI(input.totalMonths <= 60 ? 2 : 1, lms);
      idealKg = medianBMI * heightM * heightM;
      minKg = minBMI * heightM * heightM;
      maxKg = maxBMI * heightM * heightM;
    }

    const rawEer = calculateIOMChildEER(ageDecimal, input.sex, input.heightCm, input.weightKg, input.activity);
    const eer = roundTo5(rawEer);

    return {
      bmi: bmi,
      zScore: zScore,
      percentile: percentile,
      status: status,
      idealKg: idealKg,
      minKg: minKg,
      maxKg: maxKg,
      eer: eer,
      hasLms: Boolean(lms),
      isOutlier: zScore !== null && Math.abs(zScore) > 5,
    };
  }

  function applyAssessmentResults(input, metrics) {
    state.ageYears = input.ageYears;
    state.ageMonths = input.ageMonths;
    state.sex = input.sex;
    state.heightCm = input.heightCm;
    state.weightKg = input.weightKg;
    state.activity = input.activity;
    state.hasCalculated = true;
    setStaleState(false);

    const bmiEl = document.getElementById('out-bmi');
    const statusEl = document.getElementById('out-status');
    const zNoteEl = document.querySelector('[data-zscore-note]');
    const idealEl = document.getElementById('out-ideal-weight');
    const idealRangeEl = document.querySelector('[data-ideal-range-note]');
    const recKcalEl = document.getElementById('out-recommended-kcal');
    const closestEl = document.querySelector('[data-closest-plan-note]');
    const formulaNoteEl = document.querySelector('[data-eer-formula-note]');
    const outlierEl = document.querySelector('[data-outlier-warning]');

    if (bmiEl) bmiEl.value = metrics.bmi.toFixed(1) + ' kg/m²';
    if (statusEl) statusEl.value = metrics.status;
    if (zNoteEl) {
      zNoteEl.textContent =
        metrics.zScore !== null
          ? 'Z-skoru: ' +
            (metrics.zScore >= 0 ? '+' : '') +
            metrics.zScore.toFixed(2) +
            ' • Persentil: %' +
            metrics.percentile.toFixed(1)
          : 'WHO 2006/2007 aylık LMS tablosu eklendiğinde Z-skoru ve persentil hesaplanır.';
    }

    if (outlierEl) outlierEl.hidden = !metrics.isOutlier;

    if (metrics.hasLms) {
      if (idealEl) idealEl.value = metrics.idealKg.toFixed(1) + ' kg';
      if (idealRangeEl) {
        idealRangeEl.textContent =
          'Sağlıklı aralık: ' + metrics.minKg.toFixed(1) + ' - ' + metrics.maxKg.toFixed(1) + ' kg';
      }
    } else {
      if (idealEl) idealEl.value = 'WHO LMS verisi eksik (TODO)';
      if (idealRangeEl) {
        idealRangeEl.textContent = 'Resmî WHO 2006/2007 LMS tablosu child-diet-data.js dosyasına eklenmelidir.';
      }
    }

    if (recKcalEl) recKcalEl.value = String(metrics.eer);
    state.targetKcal = metrics.eer;

    const nearestPreset = clampPresetKcal(metrics.eer);
    if (closestEl) {
      closestEl.textContent =
        metrics.eer < 1200 || metrics.eer > 2500
          ? 'En yakın örnek plan: ' + nearestPreset + ' kcal (1200 - 2500 aralığı)'
          : 'Seçilen örnek plan: ' + nearestPreset + ' kcal';
    }

    if (formulaNoteEl) {
      const ageDecimal = input.totalMonths / 12;
      const paVal = Data.IOM_EER_PA[input.sex][input.activity].pa;
      const growthTerm = ageDecimal < 9 ? 20 : 25;
      formulaNoteEl.textContent =
        input.sex === 'male'
          ? 'IOM/DRI Erkek (' +
            (ageDecimal < 9 ? '3-8 yaş' : '9-18 yaş') +
            '): 88.5 - (61.9 × ' +
            ageDecimal.toFixed(2) +
            ') + ' +
            paVal +
            ' × (26.7 × ' +
            input.weightKg +
            ' + 903 × ' +
            (input.heightCm / 100).toFixed(2) +
            ') + ' +
            growthTerm +
            ' (5 kcal yuvarlama)'
          : 'IOM/DRI Kız (' +
            (ageDecimal < 9 ? '3-8 yaş' : '9-18 yaş') +
            '): 135.3 - (30.8 × ' +
            ageDecimal.toFixed(2) +
            ') + ' +
            paVal +
            ' × (10.0 × ' +
            input.weightKg +
            ' + 934 × ' +
            (input.heightCm / 100).toFixed(2) +
            ') + ' +
            growthTerm +
            ' (5 kcal yuvarlama)';
    }

    if (!state.hasLoadedDiet) {
      loadPreset(nearestPreset, false);
    } else if (state.isDirty) {
      const overwrite = window.confirm('Elle yaptığınız değişiklikler silinecek, devam edilsin mi?');
      if (overwrite) {
        loadPreset(nearestPreset, false);
      } else {
        updateKcalDisplay();
      }
    } else {
      loadPreset(nearestPreset, false);
    }
  }

  function updateKcalDisplay() {
    const total = calculateTotalDietKcal();
    const diff = total - state.targetKcal;
    const totalEl = document.querySelector('[data-live-total-kcal]');
    const targetEl = document.querySelector('[data-live-target-kcal]');
    const diffEl = document.querySelector('[data-live-diff-kcal]');
    const printTotalEl = document.querySelector('[data-print-total-kcal]');

    if (totalEl) totalEl.textContent = total + ' kcal';
    if (targetEl) targetEl.textContent = state.targetKcal + ' kcal';
    if (diffEl) diffEl.textContent = (diff > 0 ? '+' : '') + diff + ' kcal';
    if (printTotalEl) printTotalEl.textContent = total + ' kcal';
  }

  function renderPresetButtons() {
    const container = document.querySelector('[data-preset-pills]');
    if (!container) return;
    container.innerHTML = Object.keys(Data.SAMPLE_PLANS)
      .map(function (kcal) {
        const activeClass = Number(kcal) === state.currentPresetKcal ? ' is-active' : '';
        return (
          '<button type="button" class="calorie-pill-btn' +
          activeClass +
          '" data-select-preset="' +
          kcal +
          '">' +
          kcal +
          ' kcal</button>'
        );
      })
      .join('');
  }

  function renderMeals() {
    const container = document.querySelector('[data-meals-container]');
    if (!container) return;

    const isUnder4 = state.ageYears !== null && state.ageYears * 12 + (state.ageMonths || 0) < 48;

    container.innerHTML = MEAL_META.map(function (meal) {
      const rows = state.meals[meal.key] || [];
      let mealSum = 0;

      const rowsHtml = rows
        .map(function (row, idx) {
          const info = Data.FOOD_CALORIES[row.food] || { unit: 'porsiyon', kcal: 0 };
          const rowKcal = Math.round(info.kcal * Number(row.qty || 0));
          mealSum += rowKcal;

          const optionsHtml = meal.options
            .map(function (opt) {
              const selected = opt === row.food ? ' selected' : '';
              return '<option value="' + escapeHtml(opt) + '"' + selected + '>' + escapeHtml(opt) + '</option>';
            })
            .join('');

          const showChoking = isUnder4 && Data.CHOKING_RISK_FOODS.indexOf(row.food) !== -1;

          return (
            '<div class="meal-item-row" data-meal="' +
            meal.key +
            '" data-index="' +
            idx +
            '">' +
            '<select class="form-control" aria-label="' +
            escapeHtml(meal.label) +
            ' besin seçimi" data-row-food>' +
            optionsHtml +
            '</select>' +
            '<input type="number" class="form-control" min="0.25" max="20" step="0.25" value="' +
            escapeHtml(row.qty) +
            '" aria-label="Porsiyon miktarı" data-row-qty />' +
            '<span class="result-subnote">' +
            escapeHtml(info.unit) +
            '</span>' +
            '<input type="text" class="form-control" placeholder="Not (isteğe bağlı)" value="' +
            escapeHtml(row.note) +
            '" aria-label="Öğün notu" data-row-note />' +
            '<div style="display:flex;align-items:center;gap:8px;">' +
            '<span class="meal-item-kcal">' +
            rowKcal +
            ' kcal</span>' +
            '<button type="button" class="btn btn-outline btn-sm meal-remove-btn" data-remove-row aria-label="Satırı sil">Sil</button>' +
            '</div>' +
            '<span class="print-only-text"><strong>' +
            escapeHtml(row.food) +
            '</strong> — ' +
            escapeHtml(row.qty) +
            ' ' +
            escapeHtml(info.unit) +
            (row.note ? ' (' + escapeHtml(row.note) + ')' : '') +
            ' (' +
            rowKcal +
            ' kcal)</span>' +
            (showChoking
              ? '<div class="choking-warning">Uyarı (4 yaş altı): Bütün halde verilmemeli, boğulma riski.</div>'
              : '') +
            '</div>'
          );
        })
        .join('');

      return (
        '<section class="meal-block" aria-label="' +
        escapeHtml(meal.label) +
        '">' +
        '<div class="meal-block-head">' +
        '<h3 class="meal-block-title">' +
        escapeHtml(meal.label) +
        '</h3>' +
        '<div style="display:flex;align-items:center;gap:10px;">' +
        '<span class="meal-block-kcal">' +
        Math.round(mealSum) +
        ' kcal</span>' +
        '<button type="button" class="btn btn-outline btn-sm meal-add-btn" data-add-row="' +
        meal.key +
        '">+ Ekle</button>' +
        '</div>' +
        '</div>' +
        '<div class="meal-rows">' +
        rowsHtml +
        '</div>' +
        '</section>'
      );
    }).join('');

    updateKcalDisplay();
  }

  function formatDietAsPlainText() {
    const lines = [];
    lines.push('Vitanora — Çocuk Beslenme Planı (' + calculateTotalDietKcal() + ' kcal)');
    lines.push('');
    MEAL_META.forEach(function (meal) {
      lines.push(meal.label + ':');
      (state.meals[meal.key] || []).forEach(function (row) {
        const info = Data.FOOD_CALORIES[row.food] || { unit: 'porsiyon', kcal: 0 };
        const kcal = Math.round(info.kcal * Number(row.qty || 0));
        lines.push(
          ' - ' +
            row.food +
            ': ' +
            row.qty +
            ' ' +
            info.unit +
            ' (' +
            kcal +
            ' kcal)' +
            (row.note ? ' [' + row.note + ']' : '')
        );
      });
      lines.push('');
    });
    return lines.join('\n').trim();
  }

  async function populateClientSelect() {
    const select = document.querySelector('[data-save-client-select]');
    if (!select || !Store) return;

    const clients = await Store.getClients();
    const active = clients.filter(function (c) {
      return c.status !== 'archived';
    });

    if (active.length === 0) {
      select.innerHTML = '<option value="">Aktif danışan bulunamadı</option>';
      return;
    }

    select.innerHTML =
      '<option value="">Danışan seçiniz...</option>' +
      active
        .map(function (c) {
          return (
            '<option value="' +
            escapeHtml(c.id) +
            '">' +
            escapeHtml(c.firstName + ' ' + c.lastName) +
            ' (' +
            escapeHtml(c.age) +
            ' yaş)</option>'
          );
        })
        .join('');
  }

  function switchTab(tabKey) {
    state.activeTab = tabKey;
    document.querySelectorAll('[data-child-tab]').forEach(function (btn) {
      const isActive = btn.getAttribute('data-child-tab') === tabKey;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });

    const assessmentCard = document.querySelector('[data-tab-panel="assessment"]');
    const presetsToolbar = document.querySelector('[data-tab-panel="presets"]');
    if (assessmentCard) assessmentCard.hidden = tabKey !== 'assessment';
    if (presetsToolbar) presetsToolbar.hidden = tabKey !== 'presets';

    if (tabKey === 'presets' && !state.hasLoadedDiet) {
      loadPreset(state.currentPresetKcal, false);
    } else {
      syncDietEditorVisibility();
    }
  }

  function initEvents() {
    document.querySelectorAll('[data-child-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchTab(btn.getAttribute('data-child-tab'));
      });
    });

    const form = document.querySelector('[data-assessment-form]');
    if (form) {
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        const validated = validateAssessmentForm(form);
        if (!validated) return;
        const metrics = computeAssessmentMetrics(validated);
        applyAssessmentResults(validated, metrics);
      });

      form.addEventListener('input', function () {
        if (state.hasCalculated) {
          setStaleState(true);
        }
      });

      const clearBtn = document.querySelector('[data-clear-assessment-btn]');
      if (clearBtn) {
        clearBtn.addEventListener('click', function () {
          form.reset();
          clearFormErrors(form);
          resetResultsToEmpty();
        });
      }
    }

    const recKcalEl = document.getElementById('out-recommended-kcal');
    if (recKcalEl) {
      recKcalEl.addEventListener('change', function () {
        const val = Number(recKcalEl.value);
        if (!val || val < 600) return;
        state.targetKcal = val;
        const nearest = clampPresetKcal(val);
        const closestEl = document.querySelector('[data-closest-plan-note]');
        if (closestEl) {
          closestEl.textContent =
            val < 1200 || val > 2500
              ? 'En yakın örnek plan: ' + nearest + ' kcal (1200 - 2500 aralığı)'
              : 'Seçilen örnek plan: ' + nearest + ' kcal';
        }
        if (nearest !== state.currentPresetKcal || !state.hasLoadedDiet) {
          loadPreset(nearest, true);
        } else {
          updateKcalDisplay();
        }
      });
    }

    const presetPills = document.querySelector('[data-preset-pills]');
    if (presetPills) {
      presetPills.addEventListener('click', function (event) {
        const btn = event.target.closest('[data-select-preset]');
        if (!btn) return;
        const kcal = Number(btn.getAttribute('data-select-preset'));
        state.targetKcal = kcal;
        loadPreset(kcal, true);
      });
    }

    const mealsContainer = document.querySelector('[data-meals-container]');
    if (mealsContainer) {
      mealsContainer.addEventListener('change', function (event) {
        const rowEl = event.target.closest('.meal-item-row');
        if (!rowEl) return;
        const mealKey = rowEl.getAttribute('data-meal');
        const idx = Number(rowEl.getAttribute('data-index'));
        const row = state.meals[mealKey][idx];
        if (!row) return;

        if (event.target.matches('[data-row-food]')) {
          row.food = event.target.value;
          state.isDirty = true;
          renderMeals();
        } else if (event.target.matches('[data-row-qty]')) {
          row.qty = Math.max(0.25, Number(event.target.value) || 0.25);
          state.isDirty = true;
          renderMeals();
        } else if (event.target.matches('[data-row-note]')) {
          row.note = event.target.value;
          state.isDirty = true;
          renderMeals();
        }
      });

      mealsContainer.addEventListener('click', function (event) {
        const addBtn = event.target.closest('[data-add-row]');
        if (addBtn) {
          const mealKey = addBtn.getAttribute('data-add-row');
          const meta = MEAL_META.find(function (m) {
            return m.key === mealKey;
          });
          if (!meta) return;
          state.meals[mealKey].push({ food: meta.options[0], qty: 1, note: '' });
          state.isDirty = true;
          renderMeals();
          return;
        }

        const removeBtn = event.target.closest('[data-remove-row]');
        if (removeBtn) {
          const rowEl = removeBtn.closest('.meal-item-row');
          if (!rowEl) return;
          const mealKey = rowEl.getAttribute('data-meal');
          const idx = Number(rowEl.getAttribute('data-index'));
          state.meals[mealKey].splice(idx, 1);
          state.isDirty = true;
          renderMeals();
        }
      });
    }

    const resetBtn = document.querySelector('[data-reset-preset]');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        loadPreset(state.currentPresetKcal, false);
        showToast(state.currentPresetKcal + ' kcal varsayılan planına dönüldü.');
      });
    }

    const printBtn = document.querySelector('[data-print-diet]');
    if (printBtn) {
      printBtn.addEventListener('click', function () {
        const clientNameInput = document.querySelector('[data-print-client-input]');
        const printNameOut = document.querySelector('[data-print-client-name]');
        const printDateOut = document.querySelector('[data-print-date]');
        if (printNameOut) {
          printNameOut.textContent =
            clientNameInput && clientNameInput.value.trim()
              ? 'Danışan: ' + clientNameInput.value.trim()
              : '';
        }
        if (printDateOut) {
          printDateOut.textContent = new Intl.DateTimeFormat('tr-TR').format(new Date());
        }
        window.print();
      });
    }

    const saveBtn = document.querySelector('[data-save-to-client-btn]');
    if (saveBtn) {
      saveBtn.addEventListener('click', async function () {
        if (!Store) {
          showToast('Hata: Veri deposu yüklenemedi.');
          return;
        }
        const select = document.querySelector('[data-save-client-select]');
        const clientId = select ? select.value : '';
        if (!clientId) {
          showToast('Lütfen kayıt yapılacak aktif bir danışan seçin.');
          return;
        }

        const updated = await Store.addDietEntry(clientId, {
          dietType: 'cocuk-saglikli-beslenme',
          weightKg: state.weightKg || 0,
          content: formatDietAsPlainText(),
          notes: 'Çocuk beslenme modülünden oluşturuldu (' + calculateTotalDietKcal() + ' kcal).',
        });

        if (!updated) {
          showToast('Hata: Diyet listesi danışana kaydedilemedi.');
          return;
        }
        showToast(updated.firstName + ' ' + updated.lastName + ' diyet geçmişine kaydedildi.');
      });
    }

    window.addEventListener('vitanora:clients-updated', populateClientSelect);
  }

  /* --------------------------------------------------------------------------
     Kendi Kendini Test Eden Konsol Fonksiyonu (8 Örnek Çocuk)
     Kullanım: window.VitanoraChildDietTest()
     -------------------------------------------------------------------------- */
  function runSelfTest() {
    const cases = [
      { label: '1. 3y 6m Kız (Zayıf adayı)', ageYears: 3, ageMonths: 6, sex: 'female', activity: 'az_aktif', heightCm: 99, weightKg: 12.2 },
      { label: '2. 5y 0m Erkek (60 ay sınırı - Normal)', ageYears: 5, ageMonths: 0, sex: 'male', activity: 'aktif', heightCm: 110, weightKg: 18.5 },
      { label: '3. 5y 1m Kız (61 ay sınırı - Normal)', ageYears: 5, ageMonths: 1, sex: 'female', activity: 'az_aktif', heightCm: 110, weightKg: 18.4 },
      { label: '4. 8y 0m Erkek (Fazla kilolu adayı)', ageYears: 8, ageMonths: 0, sex: 'male', activity: 'hareketsiz', heightCm: 128, weightKg: 31.5 },
      { label: '5. 10y 4m Kız (Obez adayı)', ageYears: 10, ageMonths: 4, sex: 'female', activity: 'hareketsiz', heightCm: 140, weightKg: 49.0 },
      { label: '6. 12y 6m Erkek (Çok aktif - Normal)', ageYears: 12, ageMonths: 6, sex: 'male', activity: 'cok_aktif', heightCm: 154, weightKg: 43.0 },
      { label: '7. 15y 2m Kız (Aktif - Normal)', ageYears: 15, ageMonths: 2, sex: 'female', activity: 'aktif', heightCm: 163, weightKg: 54.0 },
      { label: '8. 18y 11m Erkek (Üst sınır - Fazla kilolu)', ageYears: 18, ageMonths: 11, sex: 'male', activity: 'az_aktif', heightCm: 177, weightKg: 84.0 },
    ];

    const rows = cases.map(function (c) {
      const totalMonths = c.ageYears * 12 + c.ageMonths;
      const metrics = computeAssessmentMetrics({
        ageYears: c.ageYears,
        ageMonths: c.ageMonths,
        totalMonths: totalMonths,
        sex: c.sex,
        activity: c.activity,
        heightCm: c.heightCm,
        weightKg: c.weightKg,
      });
      return {
        Ornek: c.label,
        Ay: totalMonths,
        BKI: metrics.bmi.toFixed(1),
        ZSkoru: metrics.zScore !== null ? metrics.zScore.toFixed(2) : 'TODO (LMS eksik)',
        Durum: metrics.status,
        IdealKilo: metrics.idealKg !== null ? metrics.idealKg.toFixed(1) + ' kg' : 'TODO',
        SaglikliAralik:
          metrics.minKg !== null ? metrics.minKg.toFixed(1) + ' - ' + metrics.maxKg.toFixed(1) + ' kg' : 'TODO',
        OnerilenKalori: metrics.eer + ' kcal',
      };
    });

    if (console && typeof console.table === 'function') {
      console.table(rows);
    }
    return rows;
  }

  window.VitanoraChildDietTest = runSelfTest;

  document.addEventListener('DOMContentLoaded', async function () {
    const params = new URLSearchParams(window.location.search);
    if (params.get('tip') !== 'cocuk') return;

    const placeholderView = document.querySelector('[data-placeholder-view]');
    const childApp = document.querySelector('[data-child-diet-app]');
    if (placeholderView) placeholderView.hidden = true;
    if (childApp) childApp.hidden = false;

    renderPresetButtons();
    initEvents();
    resetResultsToEmpty();
    await populateClientSelect();
  });
})();
