/* ==========================================================================
   Vitanora - Çocuk Beslenmesi Veri Katmanı
   İzinli besin listeleri, porsiyon/kalori tablosu, 14 örnek plan,
   IOM/DRI EER sabitleri ve WHO BKİ-yaş LMS veri yapısı.
   ========================================================================== */

(function (global) {
  'use strict';

  /* --------------------------------------------------------------------------
     1. İZİNLİ YİYECEK LİSTELERİ (Tek kaynak - başka yiyecek adı kullanılmaz)
     -------------------------------------------------------------------------- */
  const KAHVALTI_SECENEKLERI = Object.freeze([
    'peynir',
    'yumurta',
    'zeytin',
    'ceviz',
    'tahin-pekmez',
    'tam buğday ekmeği',
    'açık bitki çayı veya süt',
  ]);

  const OGLE_AKSAM_SECENEKLERI = Object.freeze([
    'kurubaklagil',
    'etli sebze yemeği',
    'ızgara',
    'tavuk',
    'balık',
    'salata',
    'yoğurt/ayran/cacık',
    'çorba',
    'pilav/makarna',
    'tam buğday ekmeği',
  ]);

  const ARA_OGUN_IKILILERI = Object.freeze([
    'süt grubu + meyve grubu',
    'kuruyemiş + meyve grubu',
    'galeta + peynir',
    'leblebi + ayran',
  ]);

  /* --------------------------------------------------------------------------
     2. PORSİYON VE KALORİ TABLOSU (Kaynak: TürKomp & USDA)
     -------------------------------------------------------------------------- */
  const FOOD_CALORIES = Object.freeze({
    // Kahvaltı (TürKomp / USDA)
    'peynir': { unit: 'dilim (30 g)', kcal: 90, source: 'TürKomp — Beyaz peynir (30 g)' },
    'yumurta': { unit: 'adet (50 g)', kcal: 75, source: 'USDA — Haşlanmış yumurta (50 g)' },
    'zeytin': { unit: 'adet (5 g)', kcal: 8, source: 'TürKomp — Siyah zeytin (1 adet ~5 g)' },
    'ceviz': { unit: 'tam adet (5 g)', kcal: 33, source: 'USDA — Ceviz içi (1 tam adet ~5 g)' },
    'tahin-pekmez': { unit: 'yemek kaşığı (20 g)', kcal: 95, source: 'TürKomp — Tahin-pekmez karışımı (20 g)' },
    'tam buğday ekmeği': { unit: 'ince dilim (25 g)', kcal: 62, source: 'TürKomp — Tam buğday ekmeği (25 g)' },
    'açık bitki çayı veya süt': { unit: 'su bardağı (200 ml)', kcal: 120, source: 'TürKomp — Süt (200 ml; açık bitki çayı ~0 kcal)' },

    // Öğle ve Akşam (TürKomp / USDA)
    'kurubaklagil': { unit: 'porsiyon (160 g)', kcal: 210, source: 'TürKomp — Pişmiş kurubaklagil yemeği' },
    'etli sebze yemeği': { unit: 'porsiyon (200 g)', kcal: 220, source: 'TürKomp — Etli sebze yemeği' },
    'ızgara': { unit: 'porsiyon (100 g)', kcal: 210, source: 'USDA — Yağsız ızgara et/köfte (100 g)' },
    'tavuk': { unit: 'porsiyon (100 g)', kcal: 165, source: 'USDA — Izgara tavuk (100 g)' },
    'balık': { unit: 'porsiyon (120 g)', kcal: 185, source: 'USDA — Fırın/ızgara balık (120 g)' },
    'salata': { unit: 'kase (150 g)', kcal: 45, source: 'TürKomp — Az zeytinyağlı mevsim salata' },
    'yoğurt/ayran/cacık': { unit: 'kase/bardak (200 ml)', kcal: 115, source: 'TürKomp — Yoğurt / ayran / cacık' },
    'çorba': { unit: 'kase (200 ml)', kcal: 110, source: 'TürKomp — Mercimek / sebze çorbası' },
    'pilav/makarna': { unit: 'yemek kaşığı (30 g)', kcal: 45, source: 'TürKomp — Pişmiş pilav veya makarna' },

    // Ara Öğün İkilileri (TürKomp / USDA)
    'süt grubu + meyve grubu': { unit: 'porsiyon', kcal: 180, source: 'TürKomp — 1 su bardağı süt/yoğurt + 1 porsiyon meyve' },
    'kuruyemiş + meyve grubu': { unit: 'porsiyon', kcal: 155, source: 'USDA / TürKomp — 15 g kuruyemiş + 1 porsiyon meyve' },
    'galeta + peynir': { unit: 'porsiyon', kcal: 160, source: 'TürKomp — 2 adet galeta + 1 dilim peynir' },
    'leblebi + ayran': { unit: 'porsiyon', kcal: 150, source: 'TürKomp — 1 avuç leblebi + 1 bardak ayran' },
  });

  // 4 yaş altı çocuklarda boğulma riski taşıyan besinler
  const CHOKING_RISK_FOODS = Object.freeze([
    'ceviz',
    'kuruyemiş + meyve grubu',
    'leblebi + ayran',
  ]);

  /* --------------------------------------------------------------------------
     3. 14 HAZIR ÖRNEK PLAN (1200 - 2500 kcal, 100 kcal aralıklarla)
     Dağılım: Kahvaltı ~%25, Öğle ~%25-30, Akşam ~%20-25, Ara öğünler ~%20-25
     -------------------------------------------------------------------------- */
  const SAMPLE_PLANS = Object.freeze({
    1200: {
      targetKcal: 1200,
      meals: {
        kahvalti: [
          { food: 'peynir', qty: 1, note: '' },
          { food: 'yumurta', qty: 1, note: 'Haşlanmış' },
          { food: 'zeytin', qty: 4, note: 'Az tuzlu' },
          { food: 'tam buğday ekmeği', qty: 1, note: '' },
          { food: 'açık bitki çayı veya süt', qty: 0.5, note: 'Yarım bardak süt' },
        ],
        kusluk: [{ food: 'süt grubu + meyve grubu', qty: 0.5, note: 'Yarım porsiyon' }],
        ogle: [
          { food: 'etli sebze yemeği', qty: 0.75, note: '' },
          { food: 'yoğurt/ayran/cacık', qty: 0.75, note: '' },
          { food: 'tam buğday ekmeği', qty: 1, note: '' },
        ],
        ikindi: [{ food: 'galeta + peynir', qty: 0.5, note: '' }],
        aksam: [
          { food: 'çorba', qty: 1, note: '' },
          { food: 'tavuk', qty: 0.75, note: '' },
          { food: 'salata', qty: 1, note: '' },
        ],
        gece: [{ food: 'süt grubu + meyve grubu', qty: 0.5, note: '' }],
      },
    },
    1300: {
      targetKcal: 1300,
      meals: {
        kahvalti: [
          { food: 'peynir', qty: 1, note: '' },
          { food: 'yumurta', qty: 1, note: '' },
          { food: 'ceviz', qty: 1, note: '' },
          { food: 'tam buğday ekmeği', qty: 1, note: '' },
          { food: 'açık bitki çayı veya süt', qty: 0.75, note: '' },
        ],
        kusluk: [{ food: 'kuruyemiş + meyve grubu', qty: 0.75, note: '' }],
        ogle: [
          { food: 'kurubaklagil', qty: 1, note: '' },
          { food: 'yoğurt/ayran/cacık', qty: 1, note: '' },
          { food: 'salata', qty: 1, note: '' },
        ],
        ikindi: [{ food: 'leblebi + ayran', qty: 0.75, note: '' }],
        aksam: [
          { food: 'çorba', qty: 1, note: '' },
          { food: 'balık', qty: 0.75, note: '' },
          { food: 'tam buğday ekmeği', qty: 1, note: '' },
        ],
        gece: [{ food: 'süt grubu + meyve grubu', qty: 0.5, note: '' }],
      },
    },
    1400: {
      targetKcal: 1400,
      meals: {
        kahvalti: [
          { food: 'peynir', qty: 1, note: '' },
          { food: 'yumurta', qty: 1, note: '' },
          { food: 'zeytin', qty: 5, note: '' },
          { food: 'tam buğday ekmeği', qty: 1.5, note: '' },
          { food: 'açık bitki çayı veya süt', qty: 0.75, note: '' },
        ],
        kusluk: [{ food: 'süt grubu + meyve grubu', qty: 0.75, note: '' }],
        ogle: [
          { food: 'ızgara', qty: 1, note: '' },
          { food: 'pilav/makarna', qty: 1, note: '' },
          { food: 'yoğurt/ayran/cacık', qty: 1, note: '' },
        ],
        ikindi: [{ food: 'galeta + peynir', qty: 0.75, note: '' }],
        aksam: [
          { food: 'etli sebze yemeği', qty: 1, note: '' },
          { food: 'salata', qty: 1, note: '' },
          { food: 'tam buğday ekmeği', qty: 1, note: '' },
        ],
        gece: [{ food: 'süt grubu + meyve grubu', qty: 0.5, note: '' }],
      },
    },
    1500: {
      targetKcal: 1500,
      meals: {
        kahvalti: [
          { food: 'peynir', qty: 1, note: '' },
          { food: 'yumurta', qty: 1, note: '' },
          { food: 'tahin-pekmez', qty: 0.5, note: '' },
          { food: 'tam buğday ekmeği', qty: 1.5, note: '' },
          { food: 'açık bitki çayı veya süt', qty: 0.75, note: '' },
        ],
        kusluk: [{ food: 'kuruyemiş + meyve grubu', qty: 0.75, note: '' }],
        ogle: [
          { food: 'tavuk', qty: 1, note: '' },
          { food: 'çorba', qty: 1, note: '' },
          { food: 'pilav/makarna', qty: 2, note: '' },
          { food: 'salata', qty: 1, note: '' },
        ],
        ikindi: [{ food: 'galeta + peynir', qty: 1, note: '' }],
        aksam: [
          { food: 'kurubaklagil', qty: 1, note: '' },
          { food: 'yoğurt/ayran/cacık', qty: 1, note: '' },
        ],
        gece: [{ food: 'süt grubu + meyve grubu', qty: 0.5, note: '' }],
      },
    },
    1600: {
      targetKcal: 1600,
      meals: {
        kahvalti: [
          { food: 'peynir', qty: 1.5, note: '' },
          { food: 'yumurta', qty: 1, note: '' },
          { food: 'ceviz', qty: 2, note: '' },
          { food: 'tam buğday ekmeği', qty: 1.5, note: '' },
          { food: 'açık bitki çayı veya süt', qty: 0.75, note: '' },
        ],
        kusluk: [{ food: 'süt grubu + meyve grubu', qty: 1, note: '' }],
        ogle: [
          { food: 'etli sebze yemeği', qty: 1, note: '' },
          { food: 'pilav/makarna', qty: 2, note: '' },
          { food: 'yoğurt/ayran/cacık', qty: 1, note: '' },
        ],
        ikindi: [{ food: 'leblebi + ayran', qty: 0.75, note: '' }],
        aksam: [
          { food: 'balık', qty: 1, note: '' },
          { food: 'salata', qty: 1, note: '' },
          { food: 'tam buğday ekmeği', qty: 1.5, note: '' },
        ],
        gece: [{ food: 'süt grubu + meyve grubu', qty: 0.5, note: '' }],
      },
    },
    1700: {
      targetKcal: 1700,
      meals: {
        kahvalti: [
          { food: 'peynir', qty: 1.5, note: '' },
          { food: 'yumurta', qty: 1, note: '' },
          { food: 'zeytin', qty: 5, note: '' },
          { food: 'tahin-pekmez', qty: 0.5, note: '' },
          { food: 'tam buğday ekmeği', qty: 1.5, note: '' },
          { food: 'açık bitki çayı veya süt', qty: 1, note: '' },
        ],
        kusluk: [{ food: 'kuruyemiş + meyve grubu', qty: 1, note: '' }],
        ogle: [
          { food: 'ızgara', qty: 1, note: '' },
          { food: 'çorba', qty: 1, note: '' },
          { food: 'yoğurt/ayran/cacık', qty: 1, note: '' },
          { food: 'salata', qty: 1, note: '' },
        ],
        ikindi: [{ food: 'galeta + peynir', qty: 1, note: '' }],
        aksam: [
          { food: 'etli sebze yemeği', qty: 1, note: '' },
          { food: 'pilav/makarna', qty: 1, note: '' },
          { food: 'tam buğday ekmeği', qty: 1, note: '' },
        ],
        gece: [{ food: 'süt grubu + meyve grubu', qty: 0.5, note: '' }],
      },
    },
    1800: {
      targetKcal: 1800,
      meals: {
        kahvalti: [
          { food: 'peynir', qty: 1.5, note: '' },
          { food: 'yumurta', qty: 1, note: '' },
          { food: 'ceviz', qty: 2, note: '' },
          { food: 'tam buğday ekmeği', qty: 2, note: '' },
          { food: 'açık bitki çayı veya süt', qty: 1, note: '' },
        ],
        kusluk: [{ food: 'süt grubu + meyve grubu', qty: 1, note: '' }],
        ogle: [
          { food: 'kurubaklagil', qty: 1.25, note: '' },
          { food: 'pilav/makarna', qty: 3, note: '' },
          { food: 'yoğurt/ayran/cacık', qty: 1, note: '' },
        ],
        ikindi: [{ food: 'kuruyemiş + meyve grubu', qty: 1, note: '' }],
        aksam: [
          { food: 'tavuk', qty: 1, note: '' },
          { food: 'çorba', qty: 1, note: '' },
          { food: 'salata', qty: 1, note: '' },
          { food: 'tam buğday ekmeği', qty: 1, note: '' },
        ],
        gece: [{ food: 'leblebi + ayran', qty: 0.75, note: '' }],
      },
    },
    1900: {
      targetKcal: 1900,
      meals: {
        kahvalti: [
          { food: 'peynir', qty: 1.5, note: '' },
          { food: 'yumurta', qty: 1, note: '' },
          { food: 'zeytin', qty: 5, note: '' },
          { food: 'tahin-pekmez', qty: 1, note: '' },
          { food: 'tam buğday ekmeği', qty: 2, note: '' },
          { food: 'açık bitki çayı veya süt', qty: 1, note: '' },
        ],
        kusluk: [{ food: 'galeta + peynir', qty: 1, note: '' }],
        ogle: [
          { food: 'ızgara', qty: 1.25, note: '' },
          { food: 'pilav/makarna', qty: 3, note: '' },
          { food: 'yoğurt/ayran/cacık', qty: 1, note: '' },
          { food: 'salata', qty: 1, note: '' },
        ],
        ikindi: [{ food: 'kuruyemiş + meyve grubu', qty: 1, note: '' }],
        aksam: [
          { food: 'etli sebze yemeği', qty: 1, note: '' },
          { food: 'çorba', qty: 1, note: '' },
          { food: 'tam buğday ekmeği', qty: 1, note: '' },
        ],
        gece: [{ food: 'süt grubu + meyve grubu', qty: 0.75, note: '' }],
      },
    },
    2000: {
      targetKcal: 2000,
      meals: {
        kahvalti: [
          { food: 'peynir', qty: 2, note: '' },
          { food: 'yumurta', qty: 1, note: '' },
          { food: 'ceviz', qty: 3, note: '' },
          { food: 'tam buğday ekmeği', qty: 2, note: '' },
          { food: 'açık bitki çayı veya süt', qty: 1, note: '' },
        ],
        kusluk: [{ food: 'süt grubu + meyve grubu', qty: 1, note: '' }],
        ogle: [
          { food: 'tavuk', qty: 1.5, note: '' },
          { food: 'çorba', qty: 1, note: '' },
          { food: 'pilav/makarna', qty: 3, note: '' },
          { food: 'salata', qty: 1, note: '' },
        ],
        ikindi: [{ food: 'galeta + peynir', qty: 1, note: '' }],
        aksam: [
          { food: 'kurubaklagil', qty: 1.25, note: '' },
          { food: 'yoğurt/ayran/cacık', qty: 1, note: '' },
          { food: 'tam buğday ekmeği', qty: 1, note: '' },
        ],
        gece: [{ food: 'kuruyemiş + meyve grubu', qty: 0.5, note: '' }],
      },
    },
    2100: {
      targetKcal: 2100,
      meals: {
        kahvalti: [
          { food: 'peynir', qty: 2, note: '' },
          { food: 'yumurta', qty: 1, note: '' },
          { food: 'zeytin', qty: 6, note: '' },
          { food: 'tahin-pekmez', qty: 1, note: '' },
          { food: 'tam buğday ekmeği', qty: 2, note: '' },
          { food: 'açık bitki çayı veya süt', qty: 1, note: '' },
        ],
        kusluk: [{ food: 'kuruyemiş + meyve grubu', qty: 1, note: '' }],
        ogle: [
          { food: 'ızgara', qty: 1.5, note: '' },
          { food: 'pilav/makarna', qty: 2, note: '' },
          { food: 'yoğurt/ayran/cacık', qty: 1, note: '' },
          { food: 'salata', qty: 1, note: '' },
        ],
        ikindi: [{ food: 'leblebi + ayran', qty: 1, note: '' }],
        aksam: [
          { food: 'balık', qty: 1.25, note: '' },
          { food: 'çorba', qty: 1, note: '' },
          { food: 'tam buğday ekmeği', qty: 1.5, note: '' },
        ],
        gece: [{ food: 'süt grubu + meyve grubu', qty: 1, note: '' }],
      },
    },
    2200: {
      targetKcal: 2200,
      meals: {
        kahvalti: [
          { food: 'peynir', qty: 2, note: '' },
          { food: 'yumurta', qty: 1.5, note: '' },
          { food: 'ceviz', qty: 3, note: '' },
          { food: 'tam buğday ekmeği', qty: 2.5, note: '' },
          { food: 'açık bitki çayı veya süt', qty: 1, note: '' },
        ],
        kusluk: [{ food: 'süt grubu + meyve grubu', qty: 1, note: '' }],
        ogle: [
          { food: 'etli sebze yemeği', qty: 1.5, note: '' },
          { food: 'pilav/makarna', qty: 4, note: '' },
          { food: 'yoğurt/ayran/cacık', qty: 1, note: '' },
        ],
        ikindi: [{ food: 'galeta + peynir', qty: 1, note: '' }],
        aksam: [
          { food: 'tavuk', qty: 1.25, note: '' },
          { food: 'çorba', qty: 1, note: '' },
          { food: 'salata', qty: 1, note: '' },
          { food: 'tam buğday ekmeği', qty: 1.5, note: '' },
        ],
        gece: [{ food: 'kuruyemiş + meyve grubu', qty: 1, note: '' }],
      },
    },
    2300: {
      targetKcal: 2300,
      meals: {
        kahvalti: [
          { food: 'peynir', qty: 2, note: '' },
          { food: 'yumurta', qty: 2, note: '' },
          { food: 'tahin-pekmez', qty: 1, note: '' },
          { food: 'tam buğday ekmeği', qty: 2.5, note: '' },
          { food: 'açık bitki çayı veya süt', qty: 1, note: '' },
        ],
        kusluk: [{ food: 'kuruyemiş + meyve grubu', qty: 1, note: '' }],
        ogle: [
          { food: 'ızgara', qty: 1.5, note: '' },
          { food: 'çorba', qty: 1, note: '' },
          { food: 'pilav/makarna', qty: 4, note: '' },
          { food: 'yoğurt/ayran/cacık', qty: 1, note: '' },
        ],
        ikindi: [{ food: 'galeta + peynir', qty: 1, note: '' }],
        aksam: [
          { food: 'kurubaklagil', qty: 1.25, note: '' },
          { food: 'salata', qty: 1, note: '' },
          { food: 'tam buğday ekmeği', qty: 2, note: '' },
        ],
        gece: [{ food: 'süt grubu + meyve grubu', qty: 1, note: '' }],
      },
    },
    2400: {
      targetKcal: 2400,
      meals: {
        kahvalti: [
          { food: 'peynir', qty: 2, note: '' },
          { food: 'yumurta', qty: 2, note: '' },
          { food: 'zeytin', qty: 6, note: '' },
          { food: 'ceviz', qty: 3, note: '' },
          { food: 'tam buğday ekmeği', qty: 2.5, note: '' },
          { food: 'açık bitki çayı veya süt', qty: 1, note: '' },
        ],
        kusluk: [{ food: 'süt grubu + meyve grubu', qty: 1, note: '' }],
        ogle: [
          { food: 'etli sebze yemeği', qty: 1.5, note: '' },
          { food: 'pilav/makarna', qty: 4, note: '' },
          { food: 'yoğurt/ayran/cacık', qty: 1.5, note: '' },
        ],
        ikindi: [{ food: 'leblebi + ayran', qty: 1, note: '' }],
        aksam: [
          { food: 'balık', qty: 1.5, note: '' },
          { food: 'çorba', qty: 1, note: '' },
          { food: 'salata', qty: 1, note: '' },
          { food: 'tam buğday ekmeği', qty: 2, note: '' },
        ],
        gece: [{ food: 'kuruyemiş + meyve grubu', qty: 1, note: '' }],
      },
    },
    2500: {
      targetKcal: 2500,
      meals: {
        kahvalti: [
          { food: 'peynir', qty: 2, note: '' },
          { food: 'yumurta', qty: 2, note: '' },
          { food: 'ceviz', qty: 3, note: '' },
          { food: 'tahin-pekmez', qty: 1, note: '' },
          { food: 'tam buğday ekmeği', qty: 2.5, note: '' },
          { food: 'açık bitki çayı veya süt', qty: 1, note: '' },
        ],
        kusluk: [{ food: 'süt grubu + meyve grubu', qty: 1, note: '' }],
        ogle: [
          { food: 'ızgara', qty: 1.5, note: '' },
          { food: 'çorba', qty: 1, note: '' },
          { food: 'pilav/makarna', qty: 5, note: '' },
          { food: 'yoğurt/ayran/cacık', qty: 1, note: '' },
        ],
        ikindi: [{ food: 'galeta + peynir', qty: 1, note: '' }],
        aksam: [
          { food: 'tavuk', qty: 1.5, note: '' },
          { food: 'salata', qty: 1, note: '' },
          { food: 'pilav/makarna', qty: 3, note: '' },
          { food: 'tam buğday ekmeği', qty: 1.5, note: '' },
        ],
        gece: [{ food: 'kuruyemiş + meyve grubu', qty: 1.25, note: '' }],
      },
    },
  });

  /* --------------------------------------------------------------------------
     4. IOM / DRI ÇOCUK EER DENKLEMLERİ (3 - 18 YAŞ)
     -------------------------------------------------------------------------- */
  const IOM_EER_PA = Object.freeze({
    male: {
      hareketsiz: { label: 'Hareketsiz', pa: 1.0 },
      az_aktif: { label: 'Az Aktif', pa: 1.13 },
      aktif: { label: 'Aktif', pa: 1.26 },
      cok_aktif: { label: 'Çok Aktif', pa: 1.42 },
    },
    female: {
      hareketsiz: { label: 'Hareketsiz', pa: 1.0 },
      az_aktif: { label: 'Az Aktif', pa: 1.16 },
      aktif: { label: 'Aktif', pa: 1.31 },
      cok_aktif: { label: 'Çok Aktif', pa: 1.56 },
    },
  });

  /* --------------------------------------------------------------------------
     5. WHO BKİ-YAŞ LMS REFERANS TABLOSU (0-5 yaş 2006 / 5-19 yaş 2007)
     - 36-60 ay: WHO 2006 (0-5 yaş) -> Zayıf < -2 SD, Fazla kilolu > +2 SD, Obez > +3 SD
     - 61-227 ay: WHO 2007 (5-19 yaş) -> Zayıf < -2 SD, Fazla kilolu > +1 SD, Obez > +2 SD
     NOT: Resmi WHO aylık LMS katsayıları doğrulamadan hafızadan yazılmamıştır.
     Eksik aylar TODO bırakılmıştır; resmi WHO tablosu eklendiğinde
     LMS Z-skoru, persentil ve medyan/aralık hesabı otomatik çalışır.
     -------------------------------------------------------------------------- */
  const WHO_LMS_BMI = Object.freeze({
    // TODO: WHO 2006 (36-60 ay) ve WHO 2007 (61-227 ay) resmi L, M, S tablolarını ekleyin.
    // Yapı: { [ay]: { L: number, M: number, S: number } }
    male: {
      // TODO: 36..227 ay erkek WHO LMS değerleri eklenecek
    },
    female: {
      // TODO: 36..227 ay kız WHO LMS değerleri eklenecek
    },
  });

  /**
   * 14 örnek planın hedef vs. hesaplanan kalori toplamlarını doğrular (±%5).
   */
  function validateAllPlans() {
    const results = [];
    Object.keys(SAMPLE_PLANS).forEach(function (key) {
      const plan = SAMPLE_PLANS[key];
      let total = 0;
      const mealTotals = {};
      Object.keys(plan.meals).forEach(function (mealKey) {
        let sum = 0;
        plan.meals[mealKey].forEach(function (row) {
          const info = FOOD_CALORIES[row.food];
          sum += (info ? info.kcal : 0) * Number(row.qty || 0);
        });
        mealTotals[mealKey] = Math.round(sum);
        total += sum;
      });
      const roundedTotal = Math.round(total);
      const diffPct = ((roundedTotal - plan.targetKcal) / plan.targetKcal) * 100;
      results.push({
        target: plan.targetKcal,
        calculated: roundedTotal,
        diffPct: Number(diffPct.toFixed(2)),
        within5Pct: Math.abs(diffPct) <= 5,
        mealTotals: mealTotals,
      });
    });
    return results;
  }

  global.VitanoraChildDietData = {
    KAHVALTI_SECENEKLERI: KAHVALTI_SECENEKLERI,
    OGLE_AKSAM_SECENEKLERI: OGLE_AKSAM_SECENEKLERI,
    ARA_OGUN_IKILILERI: ARA_OGUN_IKILILERI,
    FOOD_CALORIES: FOOD_CALORIES,
    CHOKING_RISK_FOODS: CHOKING_RISK_FOODS,
    SAMPLE_PLANS: SAMPLE_PLANS,
    IOM_EER_PA: IOM_EER_PA,
    WHO_LMS_BMI: WHO_LMS_BMI,
    validateAllPlans: validateAllPlans,
  };
})(window);
