/* ==========================================================================
   おうちレシピ帳 — Unified App (Local + Encrypted GitHub Pages Edition)
   - Cooked Photos + Saved Photos + YouTube + Dish Art
   - Inline Editable Free-Text Recipe Field & 1-Tap Family Preference Recorder
   - Keep Paste Bulk Import + Weekly Meal & Shopping Memo Workspace
   - Browser-side AES-256-GCM Re-Encryption & GitHub Contents API Cloud Sync
   ========================================================================== */

(function () {
  'use strict';

  const SYNC = window.RecipeBookSync;

  const LS_FAVS = 'ouchi_recipe_favs_v1';
  const LS_NOTES = 'ouchi_recipe_notes_v1';
  const LS_FAMILY = 'ouchi_recipe_family_v1';
  const LS_COVERS = 'ouchi_recipe_covers_v1';
  const LS_HIDDEN_COOKED = 'ouchi_recipe_hidden_cooked_v1';
  const LS_ADDED_RECIPES = 'ouchi_recipe_added_v1';
  const LS_MERGED_DATES = 'ouchi_recipe_merged_dates_v1';
  const LS_PATCHES = 'ouchi_recipe_patches_v1';
  const LS_DELETED = 'ouchi_recipe_deleted_v1';
  const LS_MEAL_WS = 'ouchi_recipe_meal_ws_v1';
  const LS_GH_CFG = 'ouchi_recipe_gh_cfg_v1';
  const LS_DIRTY = 'ouchi_recipe_dirty_v1';
  const LS_REMEMBER_PW = 'ouchi_recipe_pass_v1';

  const VOTE_CYCLE = ['', '◎', '◯', '△', '×'];

  const CATEGORY_OPTIONS = [
    '主菜・肉料理',
    '魚介・シーフード',
    '副菜・サラダ・おつまみ',
    'ご飯・丼・カレー',
    '麺・パスタ',
    '鍋・スープ・汁物',
    'スイーツ・おやつ',
  ];

  const SEASON_OPTIONS = ['', '通年', '春', '夏', '秋', '冬', '春・夏', '夏・秋', '秋・冬', '冬・春'];

  const PLATFORM_OPTIONS = [
    ['instagram', 'Instagram'],
    ['threads', 'Threads'],
    ['x', 'X (Twitter)'],
    ['youtube', 'YouTube'],
    ['tiktok', 'TikTok'],
    ['recipe_site', 'レシピサイト'],
    ['sheet', 'レシピ集シート'],
    ['photo', '写真メモ'],
    ['memo', 'メモ・マイレシピ'],
  ];

  const SOURCE_TYPE_OPTIONS = [
    ['daily_meal', '日々の献立メモ'],
    ['saved_recipe', '保存レシピ'],
    ['photo_memo', '写真・手書きメモ'],
    ['sheet_repertoire', 'レシピ集シート'],
  ];

  const SOURCE_TAG_OPTIONS = [
    ['keep_daily', 'Keep献立メモ'],
    ['keep_saved', 'Keep保存メモ'],
    ['keep_photo', 'Keep写真メモ'],
    ['sheet', 'レシピ集シート'],
    ['keep_paste', 'Keep貼り付け'],
    ['web_add', 'Web追加'],
  ];

  const DEFAULT_GENRES = [
    '家庭料理', '和食', '中華料理', '韓国料理', 'イタリアン', 'フランス料理',
    'タイ料理', '台湾料理', 'インド料理', 'メキシカン', '鍋料理', 'エスニック',
    '洋食', 'シンガポール料理', 'ハワイ料理', 'トルコ料理', 'ポルトガル料理',
    'ジャマイカ料理', 'ロシア料理',
  ];

  const PATCH_FIELDS = [
    'title', 'auto_titled', 'url', 'extra_urls', 'original_url',
    'platform', 'site_label', 'creator', 'category', 'cuisine_genre',
    'season', 'rating', 'ingredients', 'raw_ingredients',
    'ingredients_detail', 'steps', 'user_memo', 'sns_caption',
    'source_type', 'sources', 'has_sheet_data', 'cooked_dates',
    'created_date', 'sort_date', 'cook_count', 'dish_photo',
    'cooked_photos', 'keep_photos', 'youtube_id', 'instagram_embed',
  ];

  const loadJson = (key, fallback) => {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch { return fallback; }
  };
  const saveJson = (key, val) => {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  };

  let RECIPES = [];
  let META = { stats: {}, ingredient_groups: [], top_ingredients: [], family_members: [] };
  let activeAesKey = null;
  let activeCryptoParams = null; // { salt: Uint8Array, iterations: number }
  let isEncryptedMode = !window.RECIPE_BOOK_DATA;
  let encPhotoCache = new Map();
  let createdBlobUrls = [];
  let pendingPhotoUploads = []; // [{ repoPath, bytes }]
  let appEventsBound = false;

  let favSet = new Set(loadJson(LS_FAVS, []));
  let customNotes = loadJson(LS_NOTES, {});
  let customFamily = loadJson(LS_FAMILY, {});
  let customCovers = loadJson(LS_COVERS, {});
  let hiddenCooked = loadJson(LS_HIDDEN_COOKED, {});
  let addedRecipes = loadJson(LS_ADDED_RECIPES, []);
  let mergedDatesMap = loadJson(LS_MERGED_DATES, {});
  let customPatches = loadJson(LS_PATCHES, {});
  let deletedIds = new Set(loadJson(LS_DELETED, []));
  let mealWorkspace = loadJson(LS_MEAL_WS, null) || { shopping: [], plan: [], scratchpad: '' };
  let isDirty = Boolean(loadJson(LS_DIRTY, false));
  let activeModalRecipeId = null;
  let activeModalMode = 'view';
  let activeEditDirty = false;
  let toastTimer = null;

  let ghConfig = Object.assign({ owner: '', repo: '', branch: 'main', token: '' }, loadJson(LS_GH_CFG, {}));
  if (!ghConfig.owner || !ghConfig.repo) {
    const det = SYNC ? SYNC.detectGitHubRepoFromLocation() : { owner: '', repo: '' };
    if (det.owner && !ghConfig.owner) ghConfig.owner = det.owner;
    if (det.repo && !ghConfig.repo) ghConfig.repo = det.repo;
  }

  const state = {
    query: '',
    category: 'all',
    sourceFilter: 'all',
    selectedIngredients: new Set(),
    season: '',
    family: '',
    favOnly: false,
    sort: 'recent',
    view: 'cards', // 'cards' | 'list' | 'log' | 'memo'
    pageSize: 48,
    visibleCount: 48,
  };

  const el = {
    lockScreen: document.getElementById('lockScreen'),
    lockCard: document.getElementById('lockCard'),
    unlockForm: document.getElementById('unlockForm'),
    lockPasswordInput: document.getElementById('lockPasswordInput'),
    lockEyeBtn: document.getElementById('lockEyeBtn'),
    lockRememberCheck: document.getElementById('lockRememberCheck'),
    unlockSubmitBtn: document.getElementById('unlockSubmitBtn'),
    lockError: document.getElementById('lockError'),
    appShell: document.getElementById('appShell'),
    btnLockNow: document.getElementById('btnLockNow'),

    mastheadStats: document.getElementById('mastheadStats'),
    searchConsole: document.getElementById('searchConsole'),
    resultsBar: document.getElementById('resultsBar'),
    searchInput: document.getElementById('searchInput'),
    searchClearBtn: document.getElementById('searchClearBtn'),
    btnFridgeDrawer: document.getElementById('btnFridgeDrawer'),
    selectedIngCount: document.getElementById('selectedIngCount'),
    fridgeDrawer: document.getElementById('fridgeDrawer'),
    fridgeGroups: document.getElementById('fridgeGroups'),
    btnClearIngs: document.getElementById('btnClearIngs'),
    btnCloseFridge: document.getElementById('btnCloseFridge'),
    seasonSelect: document.getElementById('seasonSelect'),
    familySelect: document.getElementById('familySelect'),
    sortSelect: document.getElementById('sortSelect'),
    categoryStrip: document.getElementById('categoryStrip'),
    sourceStrip: document.getElementById('sourceStrip'),
    quickIngStrip: document.getElementById('quickIngStrip'),
    resultsCount: document.getElementById('resultsCount'),
    activeFilters: document.getElementById('activeFilters'),
    contentRoot: document.getElementById('contentRoot'),
    loadMoreWrap: document.getElementById('loadMoreWrap'),
    btnLoadMore: document.getElementById('btnLoadMore'),
    btnFavToggle: document.getElementById('btnFavToggle'),
    favToggleIcon: document.getElementById('favToggleIcon'),
    favCountBadge: document.getElementById('favCountBadge'),
    btnOpenImport: document.getElementById('btnOpenImport'),
    btnQuickPush: document.getElementById('btnQuickPush'),
    btnSyncModal: document.getElementById('btnSyncModal'),
    editsCountBadge: document.getElementById('editsCountBadge'),
    btnDinnerGacha: document.getElementById('btnDinnerGacha'),

    detailModal: document.getElementById('detailModal'),
    modalMetaRow: document.getElementById('modalMetaRow'),
    modalTitle: document.getElementById('modalTitle'),
    modalToolbar: document.getElementById('modalToolbar'),
    modalBody: document.getElementById('modalBody'),
    modalCloseBtn: document.getElementById('modalCloseBtn'),

    importModal: document.getElementById('importModal'),
    importCloseBtn: document.getElementById('importCloseBtn'),
    tabKeepPaste: document.getElementById('tabKeepPaste'),
    tabSingleAdd: document.getElementById('tabSingleAdd'),
    importPanePaste: document.getElementById('importPanePaste'),
    importPaneSingle: document.getElementById('importPaneSingle'),
    keepPasteInput: document.getElementById('keepPasteInput'),
    chkAlsoAddShopping: document.getElementById('chkAlsoAddShopping'),
    btnParseKeep: document.getElementById('btnParseKeep'),
    keepPreviewSection: document.getElementById('keepPreviewSection'),
    keepPreviewSummary: document.getElementById('keepPreviewSummary'),
    keepPreviewList: document.getElementById('keepPreviewList'),
    btnCommitImport: document.getElementById('btnCommitImport'),
    importStatusMsg: document.getElementById('importStatusMsg'),
    newTitle: document.getElementById('newTitle'),
    newUrl: document.getElementById('newUrl'),
    newIngredients: document.getElementById('newIngredients'),
    newCategory: document.getElementById('newCategory'),
    newDate: document.getElementById('newDate'),
    newMeal: document.getElementById('newMeal'),
    newMemo: document.getElementById('newMemo'),

    gachaModal: document.getElementById('gachaModal'),
    gachaScopeNote: document.getElementById('gachaScopeNote'),
    gachaGrid: document.getElementById('gachaGrid'),
    gachaCloseBtn: document.getElementById('gachaCloseBtn'),
    btnRerollGacha: document.getElementById('btnRerollGacha'),

    syncModal: document.getElementById('syncModal'),
    syncStatsGrid: document.getElementById('syncStatsGrid'),
    syncCloseBtn: document.getElementById('syncCloseBtn'),
    ghSyncSection: document.getElementById('ghSyncSection'),
    ghOwnerInput: document.getElementById('ghOwnerInput'),
    ghRepoInput: document.getElementById('ghRepoInput'),
    ghBranchInput: document.getElementById('ghBranchInput'),
    ghTokenInput: document.getElementById('ghTokenInput'),
    btnPushToGitHub: document.getElementById('btnPushToGitHub'),
    btnSaveGhConfig: document.getElementById('btnSaveGhConfig'),
    btnClearGhToken: document.getElementById('btnClearGhToken'),
    ghSyncStatus: document.getElementById('ghSyncStatus'),
    btnExportEdits: document.getElementById('btnExportEdits'),
    importEditsFile: document.getElementById('importEditsFile'),
    syncStatusMsg: document.getElementById('syncStatusMsg'),

    photoLightbox: document.getElementById('photoLightbox'),
    lightboxImg: document.getElementById('lightboxImg'),
    saveToast: document.getElementById('saveToast'),
  };

  // ---------- Web Crypto AES-256-GCM Unlock & Photo Decryption ----------
  let cachedEncBuffer = null;

  async function fetchEncryptedBundle() {
    if (cachedEncBuffer) return cachedEncBuffer;
    const res = await fetch('./data/recipes.enc?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('暗号化データ (data/recipes.enc) の読み込みに失敗しました。');
    cachedEncBuffer = await res.arrayBuffer();
    return cachedEncBuffer;
  }

  async function gunzipToString(uint8) {
    if (typeof DecompressionStream !== 'undefined') {
      const ds = new DecompressionStream('gzip');
      const stream = new Blob([uint8]).stream().pipeThrough(ds);
      return await new Response(stream).text();
    }
    throw new Error('お使いのブラウザは Gzip 展開に対応していません。最新のブラウザでお試しください。');
  }

  async function unlockWithPassword(password) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('Web Crypto API は HTTPS（GitHub Pages）または localhost 環境で利用できます。');
    }
    const buf = await fetchEncryptedBundle();
    const bytes = new Uint8Array(buf);
    if (bytes.length < 53) throw new Error('暗号化ファイルの形式が不正です。');

    const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
    if (magic !== 'ORBK') throw new Error('データヘッダが一致しません。');
    if (bytes[4] !== 1) throw new Error('未対応の暗号化バージョンです。');

    const view = new DataView(buf);
    const iterations = view.getUint32(5, false);
    const salt = bytes.slice(9, 25);
    const iv = bytes.slice(25, 37);
    const ciphertext = bytes.slice(37);

    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveKey']
    );

    const aesKey = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );

    let decryptedBuf;
    try {
      decryptedBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, ciphertext);
    } catch {
      throw new Error('BAD_PASSWORD');
    }

    const jsonText = await gunzipToString(new Uint8Array(decryptedBuf));
    const payload = JSON.parse(jsonText);
    return { aesKey, cryptoParams: { salt, iterations }, payload };
  }

  function decryptPhotoAsset(encPath) {
    if (!encPath) return Promise.resolve(null);
    if (encPath.startsWith('blob:')) return Promise.resolve(encPath);
    if (!encPath.endsWith('.enc')) return Promise.resolve('./' + encPath);
    if (encPhotoCache.has(encPath)) return encPhotoCache.get(encPath);
    if (!activeAesKey) return Promise.resolve(null);

    const p = (async () => {
      try {
        const res = await fetch('./' + encPath);
        if (!res.ok) return null;
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const iv = bytes.slice(0, 12);
        const ct = bytes.slice(12);
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, activeAesKey, ct);
        const blobUrl = URL.createObjectURL(new Blob([plain], { type: 'image/jpeg' }));
        createdBlobUrls.push(blobUrl);
        return blobUrl;
      } catch {
        return null;
      }
    })();

    encPhotoCache.set(encPath, p);
    return p;
  }

  const imgObserver = typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const imgEl = entry.target;
          imgObserver.unobserve(imgEl);
          const encPath = imgEl.dataset.encSrc;
          if (!encPath) continue;
          decryptPhotoAsset(encPath).then((url) => {
            if (url && imgEl.dataset.encSrc === encPath) {
              imgEl.src = url;
              imgEl.classList.remove('is-decrypting');
            }
          });
        }
      }, { rootMargin: '280px 0px' })
    : null;

  function hydrateEncryptedImages(container) {
    if (!container) return;
    container.querySelectorAll('img[data-enc-src]').forEach((imgEl) => {
      const encPath = imgEl.dataset.encSrc;
      if (!encPath) return;
      if (encPhotoCache.has(encPath)) {
        encPhotoCache.get(encPath).then((url) => {
          if (url && imgEl.dataset.encSrc === encPath) {
            imgEl.src = url;
            imgEl.classList.remove('is-decrypting');
          }
        });
      } else if (imgObserver) {
        imgObserver.observe(imgEl);
      } else {
        decryptPhotoAsset(encPath).then((url) => {
          if (url) {
            imgEl.src = url;
            imgEl.classList.remove('is-decrypting');
          }
        });
      }
    });
  }

  function lockApp() {
    try { localStorage.removeItem(LS_REMEMBER_PW); } catch {}
    activeAesKey = null;
    activeCryptoParams = null;
    cachedEncBuffer = null;
    RECIPES = [];
    META = { stats: {}, ingredient_groups: [], top_ingredients: [], family_members: [] };
    lastFiltered = [];
    encPhotoCache.clear();
    createdBlobUrls.forEach((u) => { try { URL.revokeObjectURL(u); } catch {} });
    createdBlobUrls = [];
    el.contentRoot.innerHTML = '';
    el.mastheadStats.textContent = '';
    activeModalRecipeId = null;
    activeModalMode = 'view';
    activeEditDirty = false;
    if (el.modalToolbar) { el.modalToolbar.hidden = true; el.modalToolbar.innerHTML = ''; }
    [el.detailModal, el.importModal, el.gachaModal, el.syncModal, el.photoLightbox].forEach((m) => m && m.classList.remove('is-open'));
    document.body.style.overflow = '';
    el.appShell.hidden = true;
    el.lockScreen.hidden = false;
    document.body.classList.add('is-locked');
    el.lockPasswordInput.value = '';
    el.lockRememberCheck.checked = false;
    el.lockError.textContent = '';
    el.lockPasswordInput.focus();
  }

  // ---------- Dirty State & Cloud Sync ----------
  function markDirty() {
    isDirty = true;
    saveJson(LS_DIRTY, true);
    updateSyncIndicators();
  }

  function updateSyncIndicators() {
    const editCount = Object.keys(customNotes).length
      + Object.keys(customFamily).length
      + Object.keys(customPatches).length
      + deletedIds.size
      + addedRecipes.length
      + pendingPhotoUploads.length
      + Object.keys(customCovers).length
      + Object.keys(hiddenCooked).length;

    if (el.editsCountBadge) {
      el.editsCountBadge.style.display = editCount > 0 ? 'inline' : 'none';
      el.editsCountBadge.textContent = String(editCount);
    }
    if (el.btnSyncModal) {
      el.btnSyncModal.classList.toggle('btn-sync-dirty', isDirty);
    }
    if (el.btnQuickPush) {
      const canQuickPush = isEncryptedMode && isDirty && Boolean(ghConfig.owner && ghConfig.repo && ghConfig.token);
      el.btnQuickPush.style.display = canQuickPush ? 'inline-flex' : 'none';
      el.btnQuickPush.classList.toggle('btn-sync-dirty', canQuickPush);
    }
  }

  function recomputeMetaStats() {
    const ingCounts = {};
    for (const r of RECIPES) {
      for (const ing of (r.ingredients || [])) {
        ingCounts[ing] = (ingCounts[ing] || 0) + 1;
      }
    }
    META.total = RECIPES.length;
    META.stats = {
      total: RECIPES.length,
      daily_meal: RECIPES.filter((r) => r.source_type === 'daily_meal').length,
      saved_recipe: RECIPES.filter((r) => r.source_type === 'saved_recipe').length,
      photo_memo: RECIPES.filter((r) => r.source_type === 'photo_memo').length,
      sheet_repertoire: RECIPES.filter((r) => r.source_type === 'sheet_repertoire').length,
      with_keep_photos: RECIPES.filter((r) => r.keep_photos && r.keep_photos.length > 0).length,
      with_cooked_photos: RECIPES.filter((r) => getVisibleCookedPhotos(r).length > 0).length,
      instagram: RECIPES.filter((r) => r.platform === 'instagram').length,
      threads: RECIPES.filter((r) => r.platform === 'threads').length,
      x: RECIPES.filter((r) => r.platform === 'x').length,
      youtube: RECIPES.filter((r) => r.platform === 'youtube').length,
      recipe_site: RECIPES.filter((r) => r.platform === 'recipe_site').length,
      sheet_merged: RECIPES.filter((r) => r.has_sheet_data).length,
      repeat_cooked: RECIPES.filter((r) => (r.cook_count || 0) >= 2).length,
    };
    META.top_ingredients = Object.entries(ingCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 24)
      .map(([name, count]) => ({ name, count }));
    if (META.ingredient_groups) {
      for (const g of META.ingredient_groups) {
        for (const it of g.items) it.count = ingCounts[it.name] || 0;
      }
    }
  }

  function buildUnifiedPayloadForSync() {
    // Bake all edits cleanly into recipe copies so any device gets the exact latest truth
    const bakedRecipes = RECIPES
      .filter((r) => !deletedIds.has(r.id))
      .map((r) => {
        const copy = Object.assign({}, r);
        copy.family = getEffectiveFamily(r);
        if (Object.prototype.hasOwnProperty.call(customNotes, r.id)) {
          copy.user_memo = customNotes[r.id];
          copy.ingredients_detail = '';
          copy.steps = '';
        }
        if (SYNC) SYNC.rebuildSearchIndex(copy);
        return copy;
      });

    const cleanCovers = {};
    for (const [k, v] of Object.entries(customCovers)) {
      if (!deletedIds.has(k)) cleanCovers[k] = v;
    }
    const cleanHidden = {};
    for (const [k, v] of Object.entries(hiddenCooked)) {
      if (!deletedIds.has(k)) cleanHidden[k] = v;
    }

    recomputeMetaStats();
    return {
      meta: Object.assign({}, META, { updated_at: new Date().toISOString() }),
      recipes: bakedRecipes,
      user_state: {
        favs: Array.from(favSet).filter((id) => !deletedIds.has(id)),
        covers: cleanCovers,
        hiddenCooked: cleanHidden,
        mealWorkspace: mealWorkspace,
      },
    };
  }

  async function pushAllToGitHub(statusEl, triggerBtn) {
    if (!isEncryptedMode || !activeAesKey || !activeCryptoParams) {
      if (statusEl) {
        statusEl.style.color = 'hsl(6, 72%, 44%)';
        statusEl.textContent = '※ GitHub 直接暗号化保存はパスワード保護版（GitHub Pages）で利用できます。ローカル版では JSON エクスポートをご利用ください。';
      }
      return;
    }
    const cfg = {
      owner: (el.ghOwnerInput ? el.ghOwnerInput.value.trim() : '') || ghConfig.owner,
      repo: (el.ghRepoInput ? el.ghRepoInput.value.trim() : '') || ghConfig.repo,
      branch: (el.ghBranchInput ? el.ghBranchInput.value.trim() : '') || ghConfig.branch || 'main',
      token: (el.ghTokenInput ? el.ghTokenInput.value.trim() : '') || ghConfig.token,
    };
    if (!cfg.owner || !cfg.repo || !cfg.token) {
      openSyncModal();
      if (el.ghSyncStatus) {
        el.ghSyncStatus.style.color = 'hsl(6, 72%, 44%)';
        el.ghSyncStatus.textContent = 'ユーザー名・リポジトリ名・GitHub Token を入力してください。';
      }
      return;
    }
    ghConfig = cfg;
    saveJson(LS_GH_CFG, ghConfig);

    const origBtnTxt = triggerBtn ? triggerBtn.textContent : '';
    if (triggerBtn) { triggerBtn.disabled = true; triggerBtn.textContent = '暗号化＆保存中...'; }
    if (statusEl) { statusEl.style.color = 'var(--text-secondary)'; statusEl.textContent = '暗号化して GitHub へ送信しています...'; }

    try {
      // 1. Upload any newly added encrypted photos first
      while (pendingPhotoUploads.length > 0) {
        const up = pendingPhotoUploads[0];
        if (statusEl) statusEl.textContent = `暗号化写真をアップロード中 (${up.repoPath})...`;
        await SYNC.githubPutBinaryFile(cfg, up.repoPath, up.bytes, `Add encrypted recipe photo ${up.repoPath}`);
        pendingPhotoUploads.shift();
      }

      // 2. Re-encrypt full unified payload with fresh random 12B IV
      const unifiedPayload = buildUnifiedPayloadForSync();
      const encBytes = await SYNC.encryptPayloadToBytes(unifiedPayload, activeAesKey, activeCryptoParams);
      if (statusEl) statusEl.textContent = `data/recipes.enc (${(encBytes.length / 1024).toFixed(1)} KB) を保存中...`;

      await SYNC.githubPutBinaryFile(
        cfg,
        'data/recipes.enc',
        encBytes,
        `Update encrypted recipes (${unifiedPayload.recipes.length} items, ${new Date().toISOString().slice(0, 16)})`
      );

      // Commit baked state into in-memory RECIPES and clear local diff queues
      RECIPES = unifiedPayload.recipes;
      customNotes = {};
      customFamily = {};
      customPatches = {};
      deletedIds = new Set();
      addedRecipes = [];
      mergedDatesMap = {};
      saveJson(LS_NOTES, customNotes);
      saveJson(LS_FAMILY, customFamily);
      saveJson(LS_PATCHES, customPatches);
      saveJson(LS_DELETED, []);
      saveJson(LS_ADDED_RECIPES, addedRecipes);
      saveJson(LS_MERGED_DATES, mergedDatesMap);
      isDirty = false;
      saveJson(LS_DIRTY, false);
      cachedEncBuffer = encBytes.buffer;

      updateSyncIndicators();
      initMasthead();
      if (statusEl) {
        statusEl.style.color = 'var(--accent-kombu)';
        statusEl.textContent = `GitHub (${cfg.owner}/${cfg.repo}) に暗号化保存しました ✓（約1〜2分で公開サイトにも反映されます）`;
      }
      if (triggerBtn === el.btnQuickPush) {
        triggerBtn.textContent = '保存済み ✓';
        setTimeout(() => { triggerBtn.textContent = origBtnTxt; updateSyncIndicators(); }, 1800);
      }
    } catch (err) {
      if (statusEl) {
        statusEl.style.color = 'hsl(6, 72%, 44%)';
        statusEl.textContent = (err && err.message) ? err.message : 'GitHub への保存に失敗しました。';
      } else {
        openSyncModal();
        if (el.ghSyncStatus) {
          el.ghSyncStatus.style.color = 'hsl(6, 72%, 44%)';
          el.ghSyncStatus.textContent = (err && err.message) ? err.message : 'GitHub への保存に失敗しました。';
        }
      }
    } finally {
      if (triggerBtn && triggerBtn !== el.btnQuickPush) {
        triggerBtn.disabled = false;
        triggerBtn.textContent = origBtnTxt;
      } else if (triggerBtn) {
        triggerBtn.disabled = false;
      }
    }
  }

  // ---------- Helpers & Editable Data Accessors ----------
  const esc = (s) => String(s || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  function safeHttpUrl(u) {
    const s = String(u || '').trim();
    return /^https?:\/\//i.test(s) ? s : '';
  }

  function showToast(msg) {
    if (!el.saveToast) return;
    el.saveToast.textContent = msg;
    el.saveToast.hidden = false;
    clearTimeout(toastTimer);
    requestAnimationFrame(() => {
      if (el.saveToast) el.saveToast.classList.add('is-visible');
    });
    toastTimer = setTimeout(() => {
      if (!el.saveToast) return;
      el.saveToast.classList.remove('is-visible');
      toastTimer = setTimeout(() => {
        if (el.saveToast) el.saveToast.hidden = true;
      }, 200);
    }, 2400);
  }

  const kataToHira = (str) =>
    str.replace(/[\u30A1-\u30F6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));

  function getFamilyMembers() {
    return (META.family_members && META.family_members.length) ? META.family_members : ['家族1', '家族2', '家族3'];
  }

  function getEffectiveFamily(r) {
    const base = Object.assign({}, r.family || {});
    const overrides = customFamily[r.id];
    if (overrides) {
      for (const [m, v] of Object.entries(overrides)) {
        if (v) base[m] = v;
        else delete base[m];
      }
    }
    return base;
  }

  function getEffectiveRecipeText(r) {
    if (Object.prototype.hasOwnProperty.call(customNotes, r.id)) {
      return customNotes[r.id];
    }
    const parts = [];
    if (r.ingredients_detail) parts.push(r.ingredients_detail);
    if (r.steps) parts.push(r.steps);
    if (r.user_memo) parts.push(r.user_memo);
    return parts.join('\n\n').trim();
  }

  function hasCustomNote(r) {
    return Object.prototype.hasOwnProperty.call(customNotes, r.id);
  }

  function isRecipeEdited(r) {
    return hasCustomNote(r) || Boolean(customFamily[r.id]) || Boolean(customPatches[r.id]);
  }

  function ensureIngredientInGroups(ing) {
    if (!ing) return;
    if (!Array.isArray(META.ingredient_groups)) META.ingredient_groups = [];
    for (const g of META.ingredient_groups) {
      if ((g.items || []).some((it) => it.name === ing)) return;
    }
    let fallback = META.ingredient_groups.find((g) => g.group && g.group.includes('その他'))
      || META.ingredient_groups[META.ingredient_groups.length - 1];
    if (!fallback) {
      fallback = { group: 'その他', items: [] };
      META.ingredient_groups.push(fallback);
    }
    fallback.items.push({ name: ing, count: 0 });
  }

  function getAllKnownIngredients() {
    const set = new Set();
    for (const g of (META.ingredient_groups || [])) {
      for (const it of (g.items || [])) {
        if (it.name) set.add(it.name);
      }
    }
    for (const r of RECIPES) {
      for (const ing of (r.ingredients || [])) {
        if (ing) set.add(ing);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ja'));
  }

  function getAllKnownGenres() {
    const set = new Set(DEFAULT_GENRES);
    for (const r of RECIPES) {
      if (r.cuisine_genre) set.add(r.cuisine_genre);
    }
    return Array.from(set);
  }

  function applyPatchToRecipe(target, patch) {
    if (!target || !patch || typeof patch !== 'object') return;
    for (const key of PATCH_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(patch, key)) {
        const val = patch[key];
        if (Array.isArray(val)) {
          target[key] = val.map((item) => (item && typeof item === 'object' ? Object.assign({}, item) : item));
        } else {
          target[key] = val;
        }
      }
    }
    if (Array.isArray(target.cooked_dates)) {
      target.cook_count = target.cooked_dates.length;
    }
    for (const ing of (target.ingredients || [])) {
      ensureIngredientInGroups(ing);
    }
    if (SYNC) SYNC.rebuildSearchIndex(target);
  }

  function deleteRecipeById(id) {
    const idx = RECIPES.findIndex((x) => x.id === id);
    if (idx < 0) return false;
    const r = RECIPES[idx];
    const ok = confirm(`「${r.title}」を削除しますか？\n\n※ この操作は元に戻せません。公開サイトへ反映するには上部の「GitHubへ保存」を押してください。`);
    if (!ok) return false;

    const wasUnsyncedAdded = addedRecipes.some((x) => x.id === id);
    RECIPES.splice(idx, 1);

    if (wasUnsyncedAdded) {
      addedRecipes = addedRecipes.filter((x) => x.id !== id);
      saveJson(LS_ADDED_RECIPES, addedRecipes);
    } else {
      deletedIds.add(id);
      saveJson(LS_DELETED, Array.from(deletedIds));
    }

    if (favSet.delete(id)) saveJson(LS_FAVS, Array.from(favSet));
    if (Object.prototype.hasOwnProperty.call(customNotes, id)) {
      delete customNotes[id];
      saveJson(LS_NOTES, customNotes);
    }
    if (Object.prototype.hasOwnProperty.call(customFamily, id)) {
      delete customFamily[id];
      saveJson(LS_FAMILY, customFamily);
    }
    if (Object.prototype.hasOwnProperty.call(customCovers, id)) {
      delete customCovers[id];
      saveJson(LS_COVERS, customCovers);
    }
    if (Object.prototype.hasOwnProperty.call(hiddenCooked, id)) {
      delete hiddenCooked[id];
      saveJson(LS_HIDDEN_COOKED, hiddenCooked);
    }
    if (Object.prototype.hasOwnProperty.call(customPatches, id)) {
      delete customPatches[id];
      saveJson(LS_PATCHES, customPatches);
    }
    if (Object.prototype.hasOwnProperty.call(mergedDatesMap, id)) {
      delete mergedDatesMap[id];
      saveJson(LS_MERGED_DATES, mergedDatesMap);
    }

    let planChanged = false;
    for (const item of (mealWorkspace.plan || [])) {
      if (item.recipeId === id) {
        item.recipeId = null;
        planChanged = true;
      }
    }
    if (planChanged) saveJson(LS_MEAL_WS, mealWorkspace);

    markDirty();
    initMasthead();
    refreshAll(false);
    activeEditDirty = false;
    closeModal(el.detailModal, true);
    showToast(`「${r.title}」を削除しました`);
    return true;
  }

  function getVisibleCookedPhotos(r) {
    const hidden = new Set(hiddenCooked[r.id] || []);
    return (r.cooked_photos || []).filter((cp) => !hidden.has(cp.path));
  }

  function getAllGalleryPhotos(r) {
    const list = [];
    for (const cp of getVisibleCookedPhotos(r)) {
      list.push({
        path: cp.path,
        origin: 'cooked',
        label: `🍳 ${cp.taken ? cp.taken.slice(5) : '自炊'}`,
        taken: cp.taken || '',
        meal: cp.meal || '',
        gphotos_url: cp.gphotos_url || '',
      });
    }
    for (const kp of (r.keep_photos || [])) {
      list.push({ path: kp, origin: 'keep', label: '📷 Keep', taken: '', meal: '', gphotos_url: '' });
    }
    return list;
  }

  function getCardImage(r) {
    const gallery = getAllGalleryPhotos(r);
    const pinned = customCovers[r.id];
    const pickEntry = (pinned && gallery.find((g) => g.path === pinned)) || gallery[0] || null;
    if (pickEntry) {
      const isEnc = pickEntry.path.endsWith('.enc');
      const isBlob = pickEntry.path.startsWith('blob:');
      return {
        src: isBlob ? pickEntry.path : (isEnc ? './' + r.dish_photo : './' + pickEntry.path),
        encSrc: isEnc ? pickEntry.path : '',
        fallback: './' + r.dish_photo,
        origin: pickEntry.origin,
        count: gallery.length,
        taken: pickEntry.taken,
      };
    }
    if (r.youtube_id) {
      return {
        src: `https://i.ytimg.com/vi/${encodeURIComponent(r.youtube_id)}/hqdefault.jpg`,
        encSrc: '',
        fallback: './' + r.dish_photo,
        origin: 'youtube',
        count: 0,
        taken: '',
      };
    }
    return { src: './' + r.dish_photo, encSrc: '', fallback: './' + r.dish_photo, origin: 'dish', count: 0, taken: '' };
  }

  const SEARCH_SYNONYMS = {
    'なす': ['なす', '茄子'], '茄子': ['なす', '茄子'],
    'きゅうり': ['きゅうり', '胡瓜'], 'にんじん': ['にんじん', '人参'],
    'たまねぎ': ['たまねぎ', '玉ねぎ', '玉葱'], 'ねぎ': ['ねぎ', '葱'],
    'じゃがいも': ['じゃがいも', 'じゃが'], 'だいこん': ['だいこん', '大根'],
    'はくさい': ['はくさい', '白菜'], 'ほうれんそう': ['ほうれんそう', 'ほうれん草'],
    'こまつな': ['こまつな', '小松菜'], 'しゅんぎく': ['しゅんぎく', '春菊'],
    'れんこん': ['れんこん', '蓮根'], 'たけのこ': ['たけのこ', '筍'],
    'さつまいも': ['さつまいも', '薩摩芋'], 'かぼちゃ': ['かぼちゃ', '南瓜'],
    'ぶたばら': ['豚ばら', '豚バラ'], 'ぶた': ['ぶた', '豚'],
    'とりもも': ['鶏もも', 'とりもも', 'もも肉'], 'とりむね': ['鶏むね', 'とりむね', '鶏胸'],
    'とりにく': ['鶏肉', 'とり肉', 'チキン', '鶏'], 'とり': ['鶏', 'とり', 'チキン'],
    'ぎゅうにく': ['牛肉', '牛'], 'ひきにく': ['ひき肉', '挽き肉', 'ミンチ'],
    'さけ': ['鮭', 'サーモン', 'しゃけ'], 'さば': ['鯖', 'さば'],
    'さんま': ['秋刀魚', 'さんま'], 'いわし': ['鰯', 'いわし'],
    'たい': ['鯛', '金目鯛'], 'えび': ['えび', '海老'],
    'いか': ['いか', '烏賊', 'ホタルイカ'], 'とうふ': ['豆腐', 'とうふ'],
    'たまご': ['卵', 'たまご', '玉子'], 'おおば': ['大葉', 'しそ', '紫蘇'],
    'しそ': ['大葉', 'しそ', '紫蘇'], 'みょうが': ['みょうが', '茗荷'],
    'しょうが': ['しょうが', '生姜'], 'ぎょうざ': ['餃子', 'ぎょうざ'],
    'はるまき': ['春巻', '春巻き'], 'からあげ': ['唐揚げ', 'からあげ', 'から揚げ'],
    'まーぼー': ['麻婆', 'まーぼー'], 'とんじる': ['豚汁', 'とんじる'],
    'にくじゃが': ['肉じゃが'], 'たんたん': ['担々', '坦々'],
  };

  function matchesQuery(recipe, tokens) {
    if (!tokens.length) return true;
    const hay = recipe._q || '';
    const noteLive = kataToHira((customNotes[recipe.id] || '').toLowerCase());
    const famLive = Object.entries(getEffectiveFamily(recipe)).map(([k, v]) => `${k}${v}`).join(' ').toLowerCase();
    for (const rawTok of tokens) {
      const tok = kataToHira(rawTok.toLowerCase());
      const alts = SEARCH_SYNONYMS[tok] || [tok];
      let matched = false;
      for (const alt of alts) {
        const a = kataToHira(alt.toLowerCase());
        if (hay.includes(a) || hay.includes(alt.toLowerCase()) || (noteLive && noteLive.includes(a)) || (famLive && famLive.includes(a))) {
          matched = true;
          break;
        }
      }
      if (!matched) return false;
    }
    return true;
  }

  function platformIcon(plat) {
    switch (plat) {
      case 'instagram': return 'IG';
      case 'threads': return '@';
      case 'x': return '𝕏';
      case 'youtube': return '▶';
      case 'sheet': return '表';
      case 'photo': return '📷';
      case 'memo': return '✎';
      default: return '↗';
    }
  }

  function formatDateJa(iso) {
    if (!iso) return '';
    const parts = iso.split('-');
    if (parts.length !== 3) return iso;
    return `${parts[0]}/${parseInt(parts[1], 10)}/${parseInt(parts[2], 10)}`;
  }

  function todayIsoStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function voteClass(val) {
    if (val === '◎') return 'v-double';
    if (val === '◯' || val === '○') return 'v-circle';
    if (val === '△') return 'v-tri';
    if (val === '×' || val === 'x') return 'v-cross';
    return 'v-none';
  }

  function renderInteractiveFamilyBar(r) {
    const members = getFamilyMembers();
    const fam = getEffectiveFamily(r);
    return `
      <div class="card-family-editor" data-fam-bar="${esc(r.id)}">
        <span class="card-section-label">家族の好み</span>
        <div class="fam-btn-row">
          ${members.map((m) => {
            const val = fam[m] || '';
            return `<button type="button" class="fam-vote-btn ${voteClass(val)}" data-fam-rid="${esc(r.id)}" data-fam-member="${esc(m)}" title="タップで切替（− → ◎ → ◯ → △ → ×）"><span class="fam-name">${esc(m)}</span><span class="fam-mark">${val ? esc(val) : '−'}</span></button>`;
          }).join('')}
        </div>
      </div>`;
  }

  function cycleFamilyVote(rid, member) {
    const r = RECIPES.find((x) => x.id === rid);
    if (!r) return;
    const fam = getEffectiveFamily(r);
    const cur = fam[member] === '○' ? '◯' : (fam[member] || '');
    const idx = VOTE_CYCLE.indexOf(cur);
    const next = VOTE_CYCLE[(idx + 1) % VOTE_CYCLE.length];

    if (!customFamily[rid]) customFamily[rid] = {};
    customFamily[rid][member] = next;
    saveJson(LS_FAMILY, customFamily);
    markDirty();

    document.querySelectorAll(`[data-fam-rid="${rid}"][data-fam-member="${CSS.escape(member)}"]`).forEach((btn) => {
      btn.className = `fam-vote-btn ${voteClass(next)}`;
      const mark = btn.querySelector('.fam-mark');
      if (mark) mark.textContent = next || '−';
    });
  }

  function saveRecipeText(rid, text) {
    customNotes[rid] = text;
    saveJson(LS_NOTES, customNotes);
    markDirty();

    const box = document.querySelector(`[data-note-box="${rid}"]`);
    if (box) {
      const prev = box.querySelector('.card-recipe-preview');
      if (prev) {
        const trimmed = text.trim();
        prev.textContent = trimmed || '＋ 材料・手順・アレンジを記入...';
        prev.classList.toggle('is-empty', !trimmed);
      }
      const hint = box.querySelector('.save-hint');
      if (hint) hint.textContent = '自動保存済み ✓';
    }
  }

  // ---------- Add / Merge Recipes Helper ----------
  function addOrMergeRecipe(newRecipe, mergeTargetId) {
    if (mergeTargetId) {
      const target = RECIPES.find((x) => x.id === mergeTargetId);
      if (target) {
        for (const cd of (newRecipe.cooked_dates || [])) {
          if (!(target.cooked_dates || []).some((x) => x.date === cd.date && x.meal === cd.meal)) {
            target.cooked_dates = [cd, ...(target.cooked_dates || [])];
            target.cook_count = target.cooked_dates.length;
            if (!target.sort_date || cd.date > target.sort_date) target.sort_date = cd.date;
          }
        }
        for (const ing of (newRecipe.ingredients || [])) {
          if (!target.ingredients.includes(ing)) target.ingredients.push(ing);
        }
        for (const ri of (newRecipe.raw_ingredients || [])) {
          if (!target.raw_ingredients.includes(ri)) target.raw_ingredients.push(ri);
        }
        if (newRecipe.user_memo) {
          const curTxt = getEffectiveRecipeText(target);
          if (!curTxt.includes(newRecipe.user_memo)) {
            saveRecipeText(target.id, (curTxt ? curTxt + '\n' : '') + newRecipe.user_memo);
          }
        }
        if (SYNC) SYNC.rebuildSearchIndex(target);
        mergedDatesMap[target.id] = {
          cooked_dates: target.cooked_dates,
          ingredients: target.ingredients,
          raw_ingredients: target.raw_ingredients,
        };
        saveJson(LS_MERGED_DATES, mergedDatesMap);
        markDirty();
        return target;
      }
    }
    RECIPES.unshift(newRecipe);
    addedRecipes.unshift(newRecipe);
    saveJson(LS_ADDED_RECIPES, addedRecipes);
    recomputeMetaStats();
    markDirty();
    return newRecipe;
  }

  function addShoppingItems(items) {
    let added = 0;
    const existing = new Set(mealWorkspace.shopping.map((x) => x.text));
    for (const raw of items) {
      const txt = String(raw || '').trim();
      if (!txt || existing.has(txt)) continue;
      mealWorkspace.shopping.unshift({ id: 's_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), text: txt, done: false });
      existing.add(txt);
      added++;
    }
    if (added > 0) {
      saveJson(LS_MEAL_WS, mealWorkspace);
      markDirty();
    }
    return added;
  }

  // ---------- Filtering & Sorting ----------
  let lastFiltered = [];

  function getFilteredRecipes() {
    const tokens = state.query.trim().split(/[\s　、,]+/).filter(Boolean);
    const reqIngs = Array.from(state.selectedIngredients);

    const out = RECIPES.filter((r) => {
      if (state.favOnly && !favSet.has(r.id)) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;

      if (state.sourceFilter !== 'all') {
        const sf = state.sourceFilter;
        if (sf === 'cooked_photo' && getVisibleCookedPhotos(r).length === 0) return false;
        if (sf === 'daily_meal' && r.source_type !== 'daily_meal') return false;
        if (sf === 'sheet' && !r.has_sheet_data) return false;
        if (sf === 'keep_photo' && !(r.keep_photos && r.keep_photos.length > 0)) return false;
        if (sf === 'repeat' && (r.cook_count || 0) < 2) return false;
        if (sf === 'edited' && !isRecipeEdited(r)) return false;
        if (['instagram', 'threads', 'x', 'youtube', 'recipe_site'].includes(sf) && r.platform !== sf) return false;
      }

      if (state.season) {
        if (!r.season || !r.season.includes(state.season)) return false;
      }

      if (state.family) {
        const fam = getEffectiveFamily(r);
        if (state.family === 'rated') {
          if (r.rating === null || r.rating === undefined) return false;
        } else if (state.family === 'any_good') {
          const vals = Object.values(fam);
          if (!vals.some((v) => v === '◎' || v === '◯' || v === '○')) return false;
        } else {
          const v = fam[state.family];
          if (v !== '◎' && v !== '◯' && v !== '○') return false;
        }
      }

      if (reqIngs.length) {
        const rIngs = r.ingredients || [];
        for (const req of reqIngs) {
          if (!rIngs.includes(req)) return false;
        }
      }

      if (tokens.length && !matchesQuery(r, tokens)) return false;
      return true;
    });

    out.sort((a, b) => {
      if (state.sort === 'repeat') {
        return (b.cook_count || 0) - (a.cook_count || 0)
          || (b.rating || 0) - (a.rating || 0)
          || (b.sort_date || '').localeCompare(a.sort_date || '');
      }
      if (state.sort === 'rating') {
        const ra = a.rating ?? -1;
        const rb = b.rating ?? -1;
        return rb - ra
          || Object.keys(getEffectiveFamily(b)).length - Object.keys(getEffectiveFamily(a)).length
          || (b.cook_count || 0) - (a.cook_count || 0);
      }
      if (state.sort === 'photos') {
        const score = (x) => getVisibleCookedPhotos(x).length ? 3 : ((x.keep_photos && x.keep_photos.length) ? 2 : (x.youtube_id ? 1 : 0));
        return score(b) - score(a) || (b.sort_date || '').localeCompare(a.sort_date || '');
      }
      if (state.sort === 'title') {
        return a.title.localeCompare(b.title, 'ja');
      }
      return (b.sort_date || '0000-00-00').localeCompare(a.sort_date || '0000-00-00')
        || (getVisibleCookedPhotos(b).length > 0 ? 1 : 0) - (getVisibleCookedPhotos(a).length > 0 ? 1 : 0)
        || (b.rating || 0) - (a.rating || 0);
    });

    return out;
  }

  // ---------- Rendering Masthead & Filter Strips ----------
  function populateFamilyDropdown() {
    const members = getFamilyMembers();
    el.familySelect.innerHTML = [
      `<option value="">家族の好み：すべて</option>`,
      `<option value="any_good">家族に好評（◎・◯）</option>`,
      ...members.map((m) => `<option value="${esc(m)}">${esc(m)} ◎・◯</option>`),
      `<option value="rated">評価あり（★スコア）</option>`,
    ].join('');
    el.familySelect.value = state.family;
  }

  function initMasthead() {
    recomputeMetaStats();
    const st = META.stats || {};
    el.mastheadStats.innerHTML = [
      `全 <strong>${RECIPES.length.toLocaleString()}</strong> レシピ`,
      `自炊写真 <strong>${st.with_cooked_photos || 0}</strong>`,
      `献立メモ <strong>${(st.daily_meal || 0).toLocaleString()}</strong>`,
      `Instagram <strong>${st.instagram || 0}</strong>`,
      `保存写真 <strong>${st.with_keep_photos || 0}</strong>`,
      `シート統合 <strong>${st.sheet_merged || 0}</strong>`,
    ].join('<span class="dot">·</span>');
    populateFamilyDropdown();
    updateFavBadge();
    updateSyncIndicators();
    if (el.btnLockNow) {
      el.btnLockNow.style.display = isEncryptedMode ? 'inline-flex' : 'none';
    }
  }

  function updateFavBadge() {
    el.favCountBadge.textContent = String(favSet.size);
    el.btnFavToggle.classList.toggle('is-active', state.favOnly);
    el.btnFavToggle.setAttribute('aria-pressed', String(state.favOnly));
    el.favToggleIcon.textContent = state.favOnly ? '♥' : '♡';
  }

  function renderCategoryStrip() {
    const counts = { all: RECIPES.length };
    for (const r of RECIPES) counts[r.category] = (counts[r.category] || 0) + 1;
    const cats = [
      ['all', 'すべて'],
      ['主菜・肉料理', '主菜・肉'],
      ['魚介・シーフード', '魚介'],
      ['副菜・サラダ・おつまみ', '副菜・おつまみ'],
      ['ご飯・丼・カレー', 'ご飯・カレー'],
      ['麺・パスタ', '麺・パスタ'],
      ['鍋・スープ・汁物', '鍋・汁物'],
      ['スイーツ・おやつ', 'スイーツ'],
    ];
    el.categoryStrip.innerHTML = `<span class="strip-label">分類</span>` + cats.map(([val, label]) => `
      <button type="button" class="chip ${state.category === val ? 'is-active' : ''}" data-cat="${esc(val)}">
        ${esc(label)} <span class="chip-num">${counts[val] || 0}</span>
      </button>
    `).join('');
  }

  function renderSourceStrip() {
    const st = META.stats || {};
    const editedCnt = RECIPES.filter((r) => isRecipeEdited(r)).length;
    const items = [
      ['all', 'すべて', RECIPES.length, false],
      ['cooked_photo', '🍳 自炊写真あり', st.with_cooked_photos || 0, true],
      ['daily_meal', '日々の献立メモ', st.daily_meal || 0, false],
      ['instagram', 'Instagram', st.instagram || 0, false],
      ['threads', 'Threads', st.threads || 0, false],
      ['x', 'X (Twitter)', st.x || 0, false],
      ['youtube', 'YouTube', st.youtube || 0, false],
      ['recipe_site', 'レシピサイト', st.recipe_site || 0, false],
      ['sheet', 'レシピ集シート', st.sheet_merged || 0, false],
      ['keep_photo', '📷 保存写真あり', st.with_keep_photos || 0, false],
      ['repeat', '🔄 リピート料理', st.repeat_cooked || 0, false],
    ];
    if (editedCnt > 0) items.push(['edited', '✎ 編集済み', editedCnt, true]);
    el.sourceStrip.innerHTML = `<span class="strip-label">出典</span>` + items.map(([val, label, cnt, special]) => `
      <button type="button" class="chip ${special ? 'chip-special' : ''} ${state.sourceFilter === val ? 'is-active' : ''}" data-src="${esc(val)}">
        ${esc(label)} <span class="chip-num">${cnt}</span>
      </button>
    `).join('');
  }

  function renderQuickIngredients() {
    const top = (META.top_ingredients || []).slice(0, 18);
    el.quickIngStrip.innerHTML = `<span class="strip-label">食材</span>` + top.map((item) => `
      <button type="button" class="chip chip-ing ${state.selectedIngredients.has(item.name) ? 'is-active' : ''}" data-ing="${esc(item.name)}">
        ${esc(item.name)} <span class="chip-num">${item.count}</span>
      </button>
    `).join('');
  }

  function renderFridgeDrawer() {
    const groups = META.ingredient_groups || [];
    el.fridgeGroups.innerHTML = groups.map((g) => `
      <div class="fridge-group">
        <h4>${esc(g.group)}</h4>
        <div class="fridge-chips">
          ${g.items.filter((it) => it.count > 0).map((it) => `
            <button type="button" class="chip chip-ing ${state.selectedIngredients.has(it.name) ? 'is-active' : ''}" data-ing="${esc(it.name)}">
              ${esc(it.name)} <span class="chip-num">${it.count}</span>
            </button>
          `).join('')}
        </div>
      </div>
    `).join('');

    const n = state.selectedIngredients.size;
    el.selectedIngCount.style.display = n ? 'inline' : 'none';
    el.selectedIngCount.textContent = String(n);
    el.btnFridgeDrawer.classList.toggle('is-active', n > 0 || el.fridgeDrawer.classList.contains('is-open'));
  }

  function renderActiveFilterTags() {
    const tags = [];
    if (state.query.trim()) {
      tags.push({ label: `検索: ${state.query.trim()}`, clear: () => { state.query = ''; el.searchInput.value = ''; el.searchClearBtn.classList.remove('is-visible'); } });
    }
    if (state.category !== 'all') {
      tags.push({ label: `分類: ${state.category}`, clear: () => { state.category = 'all'; } });
    }
    if (state.sourceFilter !== 'all') {
      const map = { cooked_photo: '自炊写真あり', daily_meal: '日々の献立メモ', instagram: 'Instagram', threads: 'Threads', x: 'X', youtube: 'YouTube', recipe_site: 'レシピサイト', sheet: 'レシピ集シート', keep_photo: '保存写真あり', repeat: 'リピート料理', edited: '編集済み' };
      tags.push({ label: `出典: ${map[state.sourceFilter] || state.sourceFilter}`, clear: () => { state.sourceFilter = 'all'; } });
    }
    for (const ing of state.selectedIngredients) {
      tags.push({ label: `食材: ${ing}`, clear: () => { state.selectedIngredients.delete(ing); } });
    }
    if (state.season) {
      tags.push({ label: `季節: ${state.season}`, clear: () => { state.season = ''; el.seasonSelect.value = ''; el.seasonSelect.classList.remove('has-value'); } });
    }
    if (state.family) {
      const fmap = { any_good: '家族好評', rated: '評価あり' };
      tags.push({ label: `家族: ${fmap[state.family] || state.family + ' ◎◯'}`, clear: () => { state.family = ''; el.familySelect.value = ''; el.familySelect.classList.remove('has-value'); } });
    }
    if (state.favOnly) {
      tags.push({ label: 'お気に入りのみ', clear: () => { state.favOnly = false; } });
    }

    el.activeFilters.innerHTML = '';
    if (!tags.length) return;

    tags.forEach((t) => {
      const span = document.createElement('span');
      span.className = 'active-tag';
      span.innerHTML = `${esc(t.label)} <button type="button" aria-label="解除">×</button>`;
      span.querySelector('button').addEventListener('click', () => { t.clear(); refreshAll(true); });
      el.activeFilters.appendChild(span);
    });

    if (tags.length >= 2) {
      const reset = document.createElement('button');
      reset.type = 'button';
      reset.className = 'reset-link';
      reset.textContent = 'すべてクリア';
      reset.addEventListener('click', resetAllFilters);
      el.activeFilters.appendChild(reset);
    }
  }

  function resetAllFilters() {
    state.query = '';
    state.category = 'all';
    state.sourceFilter = 'all';
    state.selectedIngredients.clear();
    state.season = '';
    state.family = '';
    state.favOnly = false;
    el.searchInput.value = '';
    el.searchClearBtn.classList.remove('is-visible');
    el.seasonSelect.value = '';
    el.seasonSelect.classList.remove('has-value');
    el.familySelect.value = '';
    el.familySelect.classList.remove('has-value');
    refreshAll(true);
  }

  // ---------- Card / List / Log / Memo Workspace Rendering ----------
  function renderCardHtml(r) {
    const img = getCardImage(r);
    const isFav = favSet.has(r.id);
    const latestCook = r.cooked_dates && r.cooked_dates.length ? r.cooked_dates[0] : null;
    const dateBadge = latestCook
      ? `${formatDateJa(latestCook.date)}${latestCook.meal ? ' ' + latestCook.meal : ''}`
      : (r.created_date ? formatDateJa(r.created_date) : '');

    const ings = r.ingredients || [];
    const maxIngs = 5;
    const ingHtml = ings.slice(0, maxIngs).map((ing) => `
      <button type="button" class="ing-tag ${state.selectedIngredients.has(ing) ? 'is-matched' : ''}" data-card-ing="${esc(ing)}">${esc(ing)}</button>
    `).join('') + (ings.length > maxIngs ? `<span class="ing-more">+${ings.length - maxIngs}</span>` : '');

    const recipeText = getEffectiveRecipeText(r);
    const cardHref = safeHttpUrl(r.url);
    const linkAction = cardHref
      ? `<a class="card-link-btn" href="${esc(cardHref)}" target="_blank" rel="noopener noreferrer">${esc(r.site_label)}で開く ↗</a>`
      : `<button type="button" class="card-link-btn" data-open-id="${esc(r.id)}">${img.count > 0 ? '写真・詳細を見る' : '詳細を見る'}</button>`;

    const encAttr = img.encSrc ? `data-enc-src="${esc(img.encSrc)}" class="is-decrypting"` : '';
    let originBadge = '';
    if (img.origin === 'cooked') {
      originBadge = `<span class="photo-origin-pill is-cooked">🍳 自炊写真${img.count > 1 ? ' ×' + img.count : ''}</span>`;
    } else if (img.origin === 'keep') {
      originBadge = `<span class="photo-origin-pill">📷 保存写真${img.count > 1 ? ' ×' + img.count : ''}</span>`;
    }

    return `
      <article class="recipe-card" data-id="${esc(r.id)}">
        <div class="card-media ${img.origin === 'keep' ? 'is-keep-photo' : ''}" data-open-id="${esc(r.id)}">
          <img src="${esc(img.src)}" ${encAttr} alt="${esc(r.title)}" loading="lazy" onerror="this.onerror=null;this.src='${esc(img.fallback)}';">
          <div class="media-badges-top">
            <span class="platform-pill plat-${esc(r.platform)}">${platformIcon(r.platform)} ${esc(r.site_label)}</span>
            ${originBadge}
          </div>
          <button type="button" class="fav-btn ${isFav ? 'is-fav' : ''}" data-fav-id="${esc(r.id)}" aria-label="お気に入り切替" title="お気に入り">${isFav ? '♥' : '♡'}</button>
          <div class="media-badges-bottom">
            <span>${dateBadge ? `<span class="date-chip">${esc(dateBadge)}</span>` : ''}</span>
            <span>${r.rating !== null && r.rating !== undefined ? `<span class="rating-chip">★ ${r.rating}/10</span>` : ''}</span>
          </div>
        </div>
        <div class="card-body">
          <div class="card-meta-row">
            <span class="meta-cat">${esc(r.category)}</span>
            ${r.cuisine_genre && r.cuisine_genre !== '家庭料理' ? `<span class="meta-pill">${esc(r.cuisine_genre)}</span>` : ''}
            ${r.season && r.season !== '通年' ? `<span class="meta-pill">${esc(r.season)}</span>` : ''}
            ${(r.cook_count || 0) >= 2 ? `<span class="meta-pill meta-repeat">🔄 ${r.cook_count}回</span>` : ''}
            ${r.has_sheet_data && r.source_type !== 'sheet_repertoire' ? `<span class="meta-pill meta-sheet">シート統合</span>` : ''}
          </div>
          <h3 class="card-title" data-open-id="${esc(r.id)}">${esc(r.title)}</h3>
          ${r.creator ? `<div class="card-creator">${esc(r.creator)}</div>` : ''}
          ${ingHtml ? `<div class="card-ings">${ingHtml}</div>` : ''}

          <div class="card-recipe-box" data-note-box="${esc(r.id)}">
            <div class="card-recipe-head">
              <span class="card-section-label">マイレシピ・メモ</span>
              <button type="button" class="card-edit-toggle" data-edit-rid="${esc(r.id)}">✎ 編集</button>
            </div>
            <div class="card-recipe-preview ${recipeText ? '' : 'is-empty'}" data-edit-rid="${esc(r.id)}">${recipeText ? esc(recipeText) : '＋ 材料・手順・アレンジを記入...'}</div>
            <div class="card-recipe-editor" hidden>
              <textarea class="card-recipe-textarea" data-textarea-rid="${esc(r.id)}" rows="4" placeholder="分量・作り方・コツ・アレンジメモを自由に記入...">${esc(recipeText)}</textarea>
              <div class="card-editor-bar">
                <span class="save-hint">入力すると自動保存されます</span>
                <button type="button" class="card-done-btn" data-done-rid="${esc(r.id)}">完了</button>
              </div>
            </div>
          </div>

          ${renderInteractiveFamilyBar(r)}
        </div>
        <div class="card-footer">
          ${linkAction}
          <div class="card-footer-actions">
            <button type="button" class="card-detail-btn" data-edit-full-id="${esc(r.id)}" title="このレシピの全項目を編集">✎ 修正</button>
            <button type="button" class="card-detail-btn" data-open-id="${esc(r.id)}">詳細</button>
          </div>
        </div>
      </article>
    `;
  }

  function renderListRowHtml(r) {
    const img = getCardImage(r);
    const isFav = favSet.has(r.id);
    const latestCook = r.cooked_dates && r.cooked_dates.length ? r.cooked_dates[0] : null;
    const ings = (r.ingredients || []).slice(0, 4).map((i) =>
      `<button type="button" class="ing-tag ${state.selectedIngredients.has(i) ? 'is-matched' : ''}" data-card-ing="${esc(i)}">${esc(i)}</button>`
    ).join('');
    const encAttr = img.encSrc ? `data-enc-src="${esc(img.encSrc)}"` : '';

    return `
      <div class="list-row" data-id="${esc(r.id)}">
        <img class="list-thumb" src="${esc(img.src)}" ${encAttr} alt="${esc(r.title)}" loading="lazy" data-open-id="${esc(r.id)}" onerror="this.onerror=null;this.src='${esc(img.fallback)}';">
        <div class="list-main">
          <div class="list-title" data-open-id="${esc(r.id)}">${esc(r.title)}</div>
          <div class="list-sub">
            <span class="meta-cat">${esc(r.category)}</span>
            <span>${esc(r.site_label)}</span>
            ${img.origin === 'cooked' ? `<span style="color:var(--accent-terracotta);font-weight:700;">🍳自炊写真</span>` : ''}
            ${latestCook ? `<span>${esc(formatDateJa(latestCook.date))} ${esc(latestCook.meal)}</span>` : ''}
            ${r.rating !== null && r.rating !== undefined ? `<strong style="color:var(--accent-yuzu)">★${r.rating}</strong>` : ''}
          </div>
        </div>
        <div class="list-ings">${ings}</div>
        <div style="display:flex;align-items:center;gap:6px;">
          ${safeHttpUrl(r.url) ? `<a class="card-link-btn" style="max-width:none" href="${esc(safeHttpUrl(r.url))}" target="_blank" rel="noopener noreferrer">${esc(r.site_label)} ↗</a>` : ''}
          <button type="button" class="card-detail-btn" data-edit-full-id="${esc(r.id)}" title="このレシピの全項目を編集">✎ 修正</button>
          <button type="button" class="card-detail-btn" data-open-id="${esc(r.id)}">詳細</button>
        </div>
        <button type="button" class="btn btn-ghost" style="padding:4px 8px;color:${isFav ? 'hsl(6,76%,50%)' : 'var(--text-muted)'}" data-fav-id="${esc(r.id)}" aria-label="お気に入り">${isFav ? '♥' : '♡'}</button>
      </div>
    `;
  }

  function renderTimelineView(filtered) {
    const entries = [];
    for (const r of filtered) {
      if (r.cooked_dates && r.cooked_dates.length) {
        for (const cd of r.cooked_dates) entries.push({ date: cd.date, meal: cd.meal, recipe: r });
      }
    }
    if (!entries.length) {
      el.contentRoot.innerHTML = `
        <div class="empty-state">
          <h3>条件に合う献立ログがありません</h3>
          <p>日付付きの献立メモに該当するレシピが見つかりませんでした。</p>
          <button type="button" class="btn btn-primary" id="btnBackToCards">カード表示に戻る</button>
        </div>`;
      const btn = document.getElementById('btnBackToCards');
      if (btn) btn.addEventListener('click', () => setView('cards'));
      el.loadMoreWrap.style.display = 'none';
      return;
    }

    entries.sort((a, b) => b.date.localeCompare(a.date) || (a.meal === '夜' ? -1 : 1));
    const shown = entries.slice(0, state.visibleCount);

    const months = new Map();
    for (const item of shown) {
      const ym = item.date.slice(0, 7);
      if (!months.has(ym)) months.set(ym, new Map());
      const days = months.get(ym);
      if (!days.has(item.date)) days.set(item.date, []);
      days.get(item.date).push(item);
    }

    let html = '<div class="timeline-wrap">';
    for (const [ym, days] of months.entries()) {
      const [y, m] = ym.split('-');
      const monthTotal = Array.from(days.values()).reduce((acc, arr) => acc + arr.length, 0);
      html += `<section><h3 class="timeline-month-head">${esc(y)}年${parseInt(m, 10)}月 <span class="timeline-month-count">${monthTotal}品</span></h3>`;
      for (const [dateStr, items] of days.entries()) {
        const [, dm, dd] = dateStr.split('-');
        html += `<div class="timeline-day">
          <div class="timeline-date-col">${parseInt(dm, 10)}/${parseInt(dd, 10)}</div>
          <div class="timeline-cards">
            ${items.map(({ meal, recipe: r }) => {
              const img = getCardImage(r);
              const encAttr = img.encSrc ? `data-enc-src="${esc(img.encSrc)}"` : '';
              return `
                <div class="timeline-item" data-open-id="${esc(r.id)}">
                  <img class="timeline-thumb" src="${esc(img.src)}" ${encAttr} alt="${esc(r.title)}" loading="lazy" onerror="this.onerror=null;this.src='${esc(img.fallback)}';">
                  <div class="timeline-info">
                    <div class="timeline-title">${meal ? `<span class="timeline-meal-badge">${esc(meal)}</span>` : ''}${esc(r.title)}</div>
                    <div class="timeline-ings">${esc((r.raw_ingredients.length ? r.raw_ingredients : r.ingredients).slice(0, 5).join('・') || r.site_label)}</div>
                    <div style="margin-top:4px;font-size:0.72rem;color:var(--accent-terracotta);font-weight:600;">${img.origin === 'cooked' ? '🍳 自炊写真 · ' : ''}${esc(r.site_label)}${r.url ? ' ↗' : ''}</div>
                  </div>
                </div>`;
            }).join('')}
          </div>
        </div>`;
      }
      html += '</section>';
    }
    html += '</div>';
    el.contentRoot.innerHTML = html;
    hydrateEncryptedImages(el.contentRoot);

    if (entries.length > state.visibleCount) {
      el.loadMoreWrap.style.display = 'flex';
      el.btnLoadMore.textContent = `さらに表示する（残り ${entries.length - state.visibleCount} 件）`;
    } else {
      el.loadMoreWrap.style.display = 'none';
    }
  }

  // ---------- Tab 4: Weekly Meal & Shopping Memo Workspace ----------
  function renderMemoWorkspace() {
    el.loadMoreWrap.style.display = 'none';

    const sortedShop = [
      ...mealWorkspace.shopping.filter((s) => !s.done),
      ...mealWorkspace.shopping.filter((s) => s.done),
    ];
    const remainingCount = mealWorkspace.shopping.filter((s) => !s.done).length;

    // Group meal plan by date (descending or ascending starting today)
    const planSorted = [...mealWorkspace.plan].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (a.meal === '昼' ? -1 : 1));
    const planByDate = new Map();
    for (const entry of planSorted) {
      const dk = entry.date || todayIsoStr();
      if (!planByDate.has(dk)) planByDate.set(dk, []);
      planByDate.get(dk).push(entry);
    }

    let planHtml = '';
    if (!planByDate.size) {
      planHtml = `<p style="margin:4px 0;font-size:0.84rem;color:var(--text-muted);">まだ献立メモがありません。上のフォームから既存レシピを選ぶか、料理名とSNSリンクを追加してください。</p>`;
    } else {
      for (const [dk, entries] of planByDate.entries()) {
        planHtml += `
          <div class="meal-day-card">
            <div class="meal-day-header">
              <span>${esc(formatDateJa(dk))}</span>
              <span style="font-weight:500;color:var(--text-secondary)">${entries.length}品</span>
            </div>
            ${entries.map((item) => `
              <div class="meal-entry-row">
                <div class="meal-entry-info">
                  <div class="meal-entry-title">
                    ${item.meal ? `<span class="timeline-meal-badge">${esc(item.meal)}</span>` : ''}
                    ${item.recipeId ? `<span style="cursor:pointer;text-decoration:underline;text-underline-offset:3px;" data-open-id="${esc(item.recipeId)}">${esc(item.title)}</span>` : esc(item.title)}
                    ${item.url ? `<a class="btn btn-xs" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">リンク ↗</a>` : ''}
                  </div>
                  ${item.ingredients ? `<div class="meal-entry-sub">材料: ${esc(item.ingredients)}</div>` : ''}
                </div>
                <button type="button" class="shop-del" data-del-plan="${esc(item.id)}" title="削除">×</button>
              </div>
            `).join('')}
          </div>`;
      }
    }

    el.contentRoot.innerHTML = `
      <div class="memo-workspace">
        <!-- Left Panel: Shopping Checklist -->
        <section class="memo-panel" aria-label="買い物リスト">
          <div class="memo-panel-head">
            <h2>🛒 買い物リスト <span class="chip-num" style="margin-left:4px;">残り${remainingCount}</span></h2>
            <div style="display:flex;gap:4px;">
              <button type="button" class="btn btn-xs" id="btnCopyShop" title="未購入リストをコピー">コピー</button>
              <button type="button" class="btn btn-xs" id="btnClearDoneShop" title="チェック済み項目を削除">完了削除</button>
            </div>
          </div>
          <form id="shopAddForm" class="shopping-add-row">
            <input class="text-input" id="shopAddInput" type="text" placeholder="材料を追加（例: 豚バラ、キャベツ、麦茶）" autocomplete="off">
            <button type="submit" class="btn btn-ink" style="padding:0 14px;height:40px;">追加</button>
          </form>
          <div class="shopping-list" id="shoppingListEl">
            ${sortedShop.length ? sortedShop.map((s) => `
              <label class="shop-item ${s.done ? 'is-done' : ''}" data-shop-row="${esc(s.id)}">
                <input type="checkbox" data-toggle-shop="${esc(s.id)}" ${s.done ? 'checked' : ''}>
                <span class="shop-label">${esc(s.text)}</span>
                <button type="button" class="shop-del" data-del-shop="${esc(s.id)}" aria-label="削除">×</button>
              </label>
            `).join('') : `<p style="margin:6px 0;font-size:0.83rem;color:var(--text-muted);">買い物リストは空です。上の入力欄または献立追加から自動で入ります。</p>`}
          </div>
        </section>

        <!-- Right Panel: Weekly Meal Plan + Keep-Style Scratchpad -->
        <div style="display:flex;flex-direction:column;gap:20px;">
          <section class="memo-panel" aria-label="今週の献立メモ">
            <div class="memo-panel-head">
              <h2>🍽 今週の献立メモ</h2>
              <button type="button" class="btn btn-xs" id="btnMemoOpenImport">Keepメモを貼り付け</button>
            </div>

            <div class="planner-add-box">
              <div class="field-group">
                <label for="pickerSearchInput">既存のレシピ帳から選んで献立に追加</label>
                <input class="text-input" id="pickerSearchInput" type="search" placeholder="レシピ名・食材で検索（例：タッカンマリ、麻婆豆腐、なす）" autocomplete="off">
                <div class="recipe-picker-results" id="pickerResults" hidden></div>
              </div>

              <form id="planAddForm" style="display:flex;flex-direction:column;gap:8px;border-top:1px dashed var(--border-hairline);padding-top:10px;">
                <div class="form-grid-2">
                  <div class="field-group">
                    <label for="planDateInput">日付</label>
                    <input class="text-input" id="planDateInput" type="date" value="${todayIsoStr()}">
                  </div>
                  <div class="field-group">
                    <label for="planMealInput">時間帯</label>
                    <select class="text-input" id="planMealInput">
                      <option value="夜">夜</option>
                      <option value="昼">昼</option>
                      <option value="朝">朝</option>
                    </select>
                  </div>
                </div>
                <div class="form-grid-2">
                  <div class="field-group">
                    <label for="planTitleInput">料理名</label>
                    <input class="text-input" id="planTitleInput" type="text" required placeholder="例：豚バラ大根の煮物">
                  </div>
                  <div class="field-group">
                    <label for="planUrlInput">SNS / レシピリンク（任意）</label>
                    <input class="text-input" id="planUrlInput" type="url" placeholder="https://www.instagram.com/reel/...">
                  </div>
                </div>
                <div class="field-group">
                  <label for="planIngsInput">必要な材料（読点区切り・買い物リストにも連動）</label>
                  <input class="text-input" id="planIngsInput" type="text" placeholder="豚バラ、大根、長ねぎ、しょうが">
                </div>
                <input type="hidden" id="planLinkedRecipeId" value="">
                <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">
                  <div style="display:flex;flex-wrap:wrap;gap:12px;font-size:0.79rem;color:var(--text-secondary);">
                    <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;">
                      <input type="checkbox" id="chkPlanToShop" checked style="accent-color:var(--accent-kombu);">材料を買い物リストに追加
                    </label>
                    <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;">
                      <input type="checkbox" id="chkPlanToBook" checked style="accent-color:var(--accent-terracotta);">レシピ帳にも登録
                    </label>
                  </div>
                  <button type="submit" class="btn btn-primary">献立に追加</button>
                </div>
              </form>
            </div>

            <div class="meal-plan-list">${planHtml}</div>
          </section>

          <!-- Keep-compatible Free Scratchpad -->
          <section class="memo-panel" aria-label="Keep互換フリーメモ">
            <div class="memo-panel-head">
              <h2>📝 Keep互換フリーメモ（下書き・一括取り込み）</h2>
              <button type="button" class="btn btn-xs btn-ink" id="btnParseScratchpad">このメモからレシピを一括取り込み</button>
            </div>
            <textarea class="scratchpad-area" id="memoScratchpad" placeholder="Google Keep と同じ感覚で自由にメモできます。SNSリンクや材料を貼っておき、上のボタンでまとめてレシピカード化できます。">${esc(mealWorkspace.scratchpad || '')}</textarea>
          </section>
        </div>
      </div>
    `;

    // Wire Shopping List events
    const shopForm = document.getElementById('shopAddForm');
    const shopInput = document.getElementById('shopAddInput');
    if (shopForm && shopInput) {
      shopForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const toks = shopInput.value.split(/[、,，\n]+/).map((x) => x.trim()).filter(Boolean);
        if (toks.length) {
          addShoppingItems(toks);
          renderMemoWorkspace();
        }
      });
    }
    const shopListEl = document.getElementById('shoppingListEl');
    if (shopListEl) {
      shopListEl.addEventListener('change', (e) => {
        const cb = e.target.closest('[data-toggle-shop]');
        if (!cb) return;
        const item = mealWorkspace.shopping.find((x) => x.id === cb.dataset.toggleShop);
        if (item) {
          item.done = cb.checked;
          saveJson(LS_MEAL_WS, mealWorkspace);
          markDirty();
          renderMemoWorkspace();
        }
      });
      shopListEl.addEventListener('click', (e) => {
        const del = e.target.closest('[data-del-shop]');
        if (!del) return;
        e.preventDefault();
        e.stopPropagation();
        mealWorkspace.shopping = mealWorkspace.shopping.filter((x) => x.id !== del.dataset.delShop);
        saveJson(LS_MEAL_WS, mealWorkspace);
        markDirty();
        renderMemoWorkspace();
      });
    }
    const clearDoneBtn = document.getElementById('btnClearDoneShop');
    if (clearDoneBtn) {
      clearDoneBtn.addEventListener('click', () => {
        mealWorkspace.shopping = mealWorkspace.shopping.filter((x) => !x.done);
        saveJson(LS_MEAL_WS, mealWorkspace);
        markDirty();
        renderMemoWorkspace();
      });
    }
    const copyShopBtn = document.getElementById('btnCopyShop');
    if (copyShopBtn) {
      copyShopBtn.addEventListener('click', () => {
        const txt = mealWorkspace.shopping.filter((x) => !x.done).map((x) => x.text).join('、');
        if (txt && navigator.clipboard) {
          navigator.clipboard.writeText(txt).then(() => {
            copyShopBtn.textContent = 'コピー済み ✓';
            setTimeout(() => { copyShopBtn.textContent = 'コピー'; }, 1400);
          });
        }
      });
    }

    // Wire Recipe Picker search inside Meal Memo
    const pickerInput = document.getElementById('pickerSearchInput');
    const pickerRes = document.getElementById('pickerResults');
    const planTitle = document.getElementById('planTitleInput');
    const planUrl = document.getElementById('planUrlInput');
    const planIngs = document.getElementById('planIngsInput');
    const planLinkedId = document.getElementById('planLinkedRecipeId');

    if (pickerInput && pickerRes) {
      pickerInput.addEventListener('input', () => {
        const q = pickerInput.value.trim();
        if (!q) { pickerRes.hidden = true; return; }
        const toks = q.split(/[\s　、,]+/).filter(Boolean);
        const hits = RECIPES.filter((r) => matchesQuery(r, toks)).slice(0, 8);
        if (!hits.length) {
          pickerRes.innerHTML = `<div style="padding:8px;font-size:0.8rem;color:var(--text-muted);">該当レシピなし</div>`;
        } else {
          pickerRes.innerHTML = hits.map((r) => `
            <button type="button" class="picker-option" data-pick-rid="${esc(r.id)}">
              <span><strong>${esc(r.title)}</strong> <span style="color:var(--text-muted);font-size:0.75rem;">(${esc(r.site_label)})</span></span>
              <span style="color:var(--accent-terracotta);font-size:0.75rem;font-weight:700;">選択 ＋</span>
            </button>
          `).join('');
        }
        pickerRes.hidden = false;
      });
      pickerRes.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-pick-rid]');
        if (!btn) return;
        const r = RECIPES.find((x) => x.id === btn.dataset.pickRid);
        if (!r) return;
        planTitle.value = r.title;
        planUrl.value = r.url || '';
        planIngs.value = (r.raw_ingredients && r.raw_ingredients.length ? r.raw_ingredients : r.ingredients).slice(0, 8).join('、');
        planLinkedId.value = r.id;
        pickerInput.value = '';
        pickerRes.hidden = true;
      });
    }

    // Wire Add to Weekly Plan form
    const planForm = document.getElementById('planAddForm');
    if (planForm) {
      planForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const title = planTitle.value.trim();
        if (!title) return;
        const date = document.getElementById('planDateInput').value || todayIsoStr();
        const meal = document.getElementById('planMealInput').value || '';
        const url = planUrl.value.trim();
        const ingsStr = planIngs.value.trim();
        let linkedId = planLinkedId.value.trim();

        if (document.getElementById('chkPlanToShop').checked && ingsStr) {
          addShoppingItems(ingsStr.split(/[、,，]+/).map((x) => x.trim()).filter(Boolean));
        }

        if (document.getElementById('chkPlanToBook').checked && SYNC) {
          if (linkedId) {
            const target = RECIPES.find((x) => x.id === linkedId);
            if (target) {
              addOrMergeRecipe({
                cooked_dates: [{ date, meal }],
                ingredients: SYNC.extractIngredients(ingsStr),
                raw_ingredients: ingsStr.split(/[、,，]+/).map((x) => x.trim()).filter(Boolean),
                user_memo: '',
              }, linkedId);
            }
          } else {
            const newRec = SYNC.buildSingleRecipe({ title, url, ingredientsText: ingsStr, category: 'auto', date, meal, memo: '' });
            const existing = newRec.url ? RECIPES.find((x) => x.url && SYNC.canonicalizeUrl(x.url) === newRec.url) : null;
            const saved = addOrMergeRecipe(newRec, existing ? existing.id : null);
            linkedId = saved.id;
          }
        }

        mealWorkspace.plan.unshift({
          id: 'p_' + Date.now().toString(36),
          date,
          meal,
          title,
          url: url ? SYNC.canonicalizeUrl(url) : '',
          ingredients: ingsStr,
          recipeId: linkedId,
        });
        saveJson(LS_MEAL_WS, mealWorkspace);
        markDirty();
        initMasthead();
        renderMemoWorkspace();
      });
    }

    el.contentRoot.querySelectorAll('[data-del-plan]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mealWorkspace.plan = mealWorkspace.plan.filter((x) => x.id !== btn.dataset.delPlan);
        saveJson(LS_MEAL_WS, mealWorkspace);
        markDirty();
        renderMemoWorkspace();
      });
    });

    const scratch = document.getElementById('memoScratchpad');
    if (scratch) {
      scratch.addEventListener('input', () => {
        mealWorkspace.scratchpad = scratch.value;
        saveJson(LS_MEAL_WS, mealWorkspace);
        markDirty();
      });
    }
    const openImp = document.getElementById('btnMemoOpenImport');
    if (openImp) openImp.addEventListener('click', () => openImportModal('paste', ''));
    const parseScr = document.getElementById('btnParseScratchpad');
    if (parseScr) {
      parseScr.addEventListener('click', () => {
        openImportModal('paste', mealWorkspace.scratchpad || '');
        if ((mealWorkspace.scratchpad || '').trim()) runKeepPastePreview();
      });
    }
  }

  function renderMainContent() {
    const isMemo = state.view === 'memo';
    if (el.searchConsole) el.searchConsole.style.display = isMemo ? 'none' : '';
    if (el.resultsBar) el.resultsBar.style.display = isMemo ? 'none' : '';

    if (isMemo) {
      renderMemoWorkspace();
      return;
    }

    lastFiltered = getFilteredRecipes();
    const total = lastFiltered.length;
    el.resultsCount.innerHTML = `<strong>${total.toLocaleString()}</strong> 件のレシピが見つかりました <span style="opacity:.6">（全${RECIPES.length.toLocaleString()}件中）</span>`;

    if (!total) {
      el.contentRoot.innerHTML = `
        <div class="empty-state">
          <h3>条件に一致するレシピが見つかりませんでした</h3>
          <p>検索キーワードや食材の組み合わせを変えてみてください。</p>
          <button type="button" class="btn btn-primary" id="btnEmptyReset">絞り込みをリセット</button>
        </div>`;
      const rb = document.getElementById('btnEmptyReset');
      if (rb) rb.addEventListener('click', resetAllFilters);
      el.loadMoreWrap.style.display = 'none';
      return;
    }

    if (state.view === 'log') {
      renderTimelineView(lastFiltered);
      return;
    }

    const slice = lastFiltered.slice(0, state.visibleCount);
    if (state.view === 'list') {
      el.contentRoot.innerHTML = `<div class="recipe-list">${slice.map(renderListRowHtml).join('')}</div>`;
    } else {
      el.contentRoot.innerHTML = `<div class="recipe-grid">${slice.map(renderCardHtml).join('')}</div>`;
    }
    hydrateEncryptedImages(el.contentRoot);

    if (total > state.visibleCount) {
      el.loadMoreWrap.style.display = 'flex';
      el.btnLoadMore.textContent = `さらに表示する（残り ${(total - state.visibleCount).toLocaleString()} 件）`;
    } else {
      el.loadMoreWrap.style.display = 'none';
    }
  }

  function refreshAll(resetPagination) {
    if (resetPagination) state.visibleCount = state.pageSize;
    updateFavBadge();
    updateSyncIndicators();
    renderCategoryStrip();
    renderSourceStrip();
    renderQuickIngredients();
    renderFridgeDrawer();
    renderActiveFilterTags();
    renderMainContent();
  }

  // ---------- Keep Paste Import & Quick Add Modal ----------
  let lastKeepParse = { items: [], uncheckedShopping: [] };

  function setImportTab(tab) {
    const isPaste = tab === 'paste';
    el.tabKeepPaste.classList.toggle('is-active', isPaste);
    el.tabSingleAdd.classList.toggle('is-active', !isPaste);
    el.importPanePaste.hidden = !isPaste;
    el.importPanePaste.style.display = isPaste ? 'flex' : 'none';
    el.importPaneSingle.hidden = isPaste;
    el.importPaneSingle.style.display = isPaste ? 'none' : 'flex';
  }

  function openImportModal(tab, prefillText) {
    setImportTab(tab || 'paste');
    el.importStatusMsg.textContent = '';
    el.keepPreviewSection.hidden = true;
    el.keepPreviewSection.style.display = 'none';
    if (typeof prefillText === 'string') el.keepPasteInput.value = prefillText;
    if (el.newDate && !el.newDate.value) el.newDate.value = todayIsoStr();
    el.importModal.classList.add('is-open');
    document.body.style.overflow = 'hidden';
  }

  function runKeepPastePreview() {
    if (!SYNC) return;
    const raw = el.keepPasteInput.value;
    if (!raw.trim()) {
      el.importStatusMsg.textContent = '取り込みたいメモを貼り付けてください。';
      return;
    }
    lastKeepParse = SYNC.parseKeepText(raw, RECIPES);
    const items = lastKeepParse.items;
    if (!items.length) {
      el.keepPreviewSection.hidden = true;
      el.keepPreviewSection.style.display = 'none';
      el.importStatusMsg.textContent = 'レシピとして取り込める行が見つかりませんでした（料理名やURLを含むブロックを貼ってください）。';
      return;
    }
    el.importStatusMsg.textContent = '';
    el.keepPreviewSummary.textContent = `${items.length} 件のレシピ候補を検出しました${lastKeepParse.uncheckedShopping.length ? `（未購入の材料候補: ${lastKeepParse.uncheckedShopping.length}件）` : ''}`;
    el.keepPreviewList.innerHTML = items.map((entry, i) => {
      const r = entry.recipe;
      const badge = entry.mergeTarget
        ? `<span class="meta-pill meta-repeat">🔄 既存「${esc(entry.mergeTarget.title)}」へ統合</span>`
        : `<span class="meta-pill meta-sheet">🆕 新規カード</span>`;
      const dateLbl = r.cooked_dates[0] ? `${formatDateJa(r.cooked_dates[0].date)} ${r.cooked_dates[0].meal}` : '';
      return `
        <div class="import-preview-item">
          <input type="checkbox" data-imp-check="${i}" checked>
          <div class="import-preview-main">
            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
              ${badge}
              <span class="meta-pill">${esc(r.site_label)}</span>
              ${dateLbl ? `<span class="meta-pill">${esc(dateLbl)}</span>` : ''}
            </div>
            <input type="text" class="import-title-input" data-imp-title="${i}" value="${esc(r.title)}">
            <div style="font-size:0.75rem;color:var(--text-secondary);">
              ${r.ingredients.length ? '材料: ' + esc(r.ingredients.join('・')) : (r.raw_ingredients.length ? 'メモ材料: ' + esc(r.raw_ingredients.join('・')) : 'URL / メモのみ')}
            </div>
          </div>
        </div>`;
    }).join('');
    el.keepPreviewSection.hidden = false;
    el.keepPreviewSection.style.display = 'flex';
  }

  function commitKeepPasteImport() {
    let count = 0;
    lastKeepParse.items.forEach((entry, i) => {
      const cb = el.keepPreviewList.querySelector(`[data-imp-check="${i}"]`);
      if (!cb || !cb.checked) return;
      const titleInput = el.keepPreviewList.querySelector(`[data-imp-title="${i}"]`);
      if (titleInput && titleInput.value.trim()) {
        entry.recipe.title = titleInput.value.trim();
        SYNC.rebuildSearchIndex(entry.recipe);
      }
      addOrMergeRecipe(entry.recipe, entry.mergeTarget ? entry.mergeTarget.id : null);
      count++;
    });

    let shopAdded = 0;
    if (el.chkAlsoAddShopping.checked && lastKeepParse.uncheckedShopping.length) {
      shopAdded = addShoppingItems(lastKeepParse.uncheckedShopping);
    }

    initMasthead();
    refreshAll(true);
    el.keepPasteInput.value = '';
    el.keepPreviewSection.hidden = true;
    el.keepPreviewSection.style.display = 'none';
    el.importStatusMsg.textContent = `${count} 件のレシピを取り込みました ✓${shopAdded ? `（買い物リストにも ${shopAdded} 件追加）` : ''} — 上部の「GitHubへ保存」で全端末に反映できます。`;
  }

  function renderModalToolbar(mode) {
    if (!el.modalToolbar) return;
    el.modalToolbar.hidden = false;
    if (mode === 'edit') {
      el.modalToolbar.innerHTML = `
        <button type="button" class="btn btn-xs is-active modal-edit-toggle-btn" id="modalEditToggleBtn" aria-pressed="true">← 閲覧に戻る</button>
        <span class="modal-toolbar-hint">編集中 · 下部から保存・削除できます</span>
      `;
    } else {
      el.modalToolbar.innerHTML = `
        <button type="button" class="btn btn-xs modal-edit-toggle-btn" id="modalEditToggleBtn" aria-pressed="false">✎ 全項目を編集</button>
        <span class="modal-toolbar-hint">登録内容の修正・削除</span>
      `;
    }
  }

  // ---------- Recipe Detail Modal (View + Full-Field Edit + Encrypted Photo Upload) ----------
  function openRecipeModal(id, startInEditMode = false) {
    const r = RECIPES.find((x) => x.id === id);
    if (!r) return;

    if (startInEditMode) {
      openRecipeEditMode(id);
      return;
    }

    activeModalRecipeId = r.id;
    activeModalMode = 'view';
    activeEditDirty = false;
    renderModalToolbar('view');

    const img = getCardImage(r);
    const gallery = getAllGalleryPhotos(r);
    const isFav = favSet.has(r.id);

    let currentGalleryIdx = 0;
    if (customCovers[r.id]) {
      const foundIdx = gallery.findIndex((g) => g.path === customCovers[r.id]);
      if (foundIdx >= 0) currentGalleryIdx = foundIdx;
    }

    el.modalMetaRow.innerHTML = `
      <span class="platform-pill plat-${esc(r.platform)}">${platformIcon(r.platform)} ${esc(r.site_label)}</span>
      <span class="meta-cat">${esc(r.category)}</span>
      ${r.cuisine_genre ? `<span class="meta-pill">${esc(r.cuisine_genre)}</span>` : ''}
      ${r.season ? `<span class="meta-pill">${esc(r.season)}</span>` : ''}
      ${r.rating !== null && r.rating !== undefined ? `<span class="rating-chip">★ ${r.rating}/10</span>` : ''}
      ${(r.cook_count || 0) >= 2 ? `<span class="meta-pill meta-repeat">🔄 ${r.cook_count}回調理</span>` : ''}
    `;
    el.modalTitle.textContent = r.title;

    const thumbsHtml = gallery.length > 1
      ? `<div class="modal-thumbs">${gallery.map((g, i) => `
          <div class="modal-thumb-wrap">
            <img src="./${esc(r.dish_photo)}" data-thumb-idx="${i}" data-thumb-path="${esc(g.path)}" alt="写真 ${i + 1}" class="${i === currentGalleryIdx ? 'is-selected' : ''}">
            <span class="modal-thumb-tag">${esc(g.origin === 'cooked' ? '🍳' : '📷')}</span>
          </div>
        `).join('')}</div>`
      : '';

    const checkItems = (r.raw_ingredients && r.raw_ingredients.length) ? r.raw_ingredients : (r.ingredients || []);
    const extraCanon = (r.ingredients || []).filter((c) => !checkItems.some((raw) => raw.includes(c)));
    const allCheckItems = [...checkItems, ...extraCanon];

    const cookedHistoryHtml = r.cooked_dates && r.cooked_dates.length
      ? `<div class="modal-section">
          <h4>作った記録（献立メモ）</h4>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${r.cooked_dates.map((cd) => `<span class="meta-pill">${esc(formatDateJa(cd.date))}${cd.meal ? ' ' + esc(cd.meal) : ''}</span>`).join('')}
          </div>
        </div>`
      : '';

    const extraLinksHtml = (r.extra_urls && r.extra_urls.length)
      ? r.extra_urls
          .map((u, idx) => ({ href: safeHttpUrl(u), idx }))
          .filter((x) => x.href)
          .map((x) => `<a class="btn" href="${esc(x.href)}" target="_blank" rel="noopener noreferrer">関連リンク ${x.idx + 2} ↗</a>`)
          .join('')
      : '';

    const mainHref = safeHttpUrl(r.url);
    const origHref = (r.original_url && r.original_url !== r.url) ? safeHttpUrl(r.original_url) : '';
    const origUrlHtml = (r.original_url && r.original_url !== r.url)
      ? `<div class="orig-url-note">元のリンク: ${origHref ? `<a href="${esc(origHref)}" target="_blank" rel="noopener noreferrer">${esc(r.original_url)}</a>` : esc(r.original_url)}</div>`
      : '';

    const embedTriggerHtml = r.youtube_id
      ? `<button type="button" class="btn" id="btnShowEmbed">▶ YouTube動画をここで再生</button>`
      : (r.instagram_embed ? `<button type="button" class="btn" id="btnShowEmbed">Instagram投稿をここでプレビュー</button>` : '');

    const hiddenCnt = (hiddenCooked[r.id] || []).length;

    el.modalBody.innerHTML = `
      <div class="modal-hero-grid">
        <div>
          <div class="modal-photo-box ${gallery[currentGalleryIdx]?.origin === 'keep' ? 'is-keep' : ''}" id="modalPhotoBox">
            <img id="modalMainImg" src="${esc(img.src)}" alt="${esc(r.title)}" onerror="this.onerror=null;this.src='${esc(img.fallback)}';">
            <span class="photo-zoom-hint">クリックで拡大表示</span>
          </div>
          <div class="modal-photo-meta" id="modalPhotoMeta"></div>
          ${thumbsHtml}
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">
            <label class="btn btn-xs" style="cursor:pointer;" title="スマホやPCから作った料理の写真を追加（暗号化して保存）">
              📸 自炊写真を追加
              <input type="file" id="modalAddPhotoInput" accept="image/*" hidden>
            </label>
            ${hiddenCnt > 0 ? `<button type="button" class="btn btn-xs" id="btnRestoreHiddenPhotos">非表示の写真（${hiddenCnt}枚）を戻す</button>` : ''}
          </div>
        </div>

        <div class="modal-action-stack">
          ${r.creator ? `<div style="font-size:0.86rem;color:var(--text-secondary);">出典・クリエイター：<strong>${esc(r.creator)}</strong></div>` : ''}

          <div class="modal-section" style="padding:10px 12px;">
            ${renderInteractiveFamilyBar(r)}
          </div>

          <div class="sns-cta-row">
            ${mainHref ? `<a class="btn btn-primary" href="${esc(mainHref)}" target="_blank" rel="noopener noreferrer">${esc(r.site_label)}で元のレシピを開く ↗</a>` : ''}
            ${extraLinksHtml}
            <button type="button" class="btn ${isFav ? 'is-active' : ''}" id="modalFavBtn">${isFav ? '♥ お気に入り済み' : '♡ お気に入りに追加'}</button>
          </div>
          ${origUrlHtml}
          ${embedTriggerHtml ? `<div class="sns-cta-row">${embedTriggerHtml}</div>` : ''}
          <div id="modalEmbedHost"></div>

          ${allCheckItems.length ? `
            <div class="modal-section">
              <h4>材料チェックリスト（タップでチェック）</h4>
              <div class="checklist">
                ${allCheckItems.map((it) => `
                  <label class="check-pill"><input type="checkbox"><span>${esc(it)}</span></label>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </div>
      </div>

      <div class="modal-section">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
          <h4 style="margin:0;">マイレシピ・フリーテキスト編集欄（カードと自動同期）</h4>
          <span class="save-hint" id="modalNoteSavedHint">自動保存</span>
        </div>
        <textarea class="personal-note-input" id="modalPersonalNote" rows="5" placeholder="材料・分量・作り方・アレンジ・家族の反応などを自由に記録...">${esc(getEffectiveRecipeText(r))}</textarea>
      </div>

      ${r.sns_caption ? `
        <div class="modal-section">
          <h4>SNS / 記事キャプション</h4>
          <pre class="pre-text">${esc(r.sns_caption)}</pre>
        </div>` : ''}

      ${cookedHistoryHtml}
    `;

    const mainImg = document.getElementById('modalMainImg');
    const photoBox = document.getElementById('modalPhotoBox');
    const photoMetaEl = document.getElementById('modalPhotoMeta');

    function renderPhotoMetaForIndex(idx) {
      const g = gallery[idx];
      if (!g) { photoMetaEl.innerHTML = ''; return; }
      const isPinned = customCovers[r.id] === g.path || (!customCovers[r.id] && idx === 0);
      photoMetaEl.innerHTML = `
        <span>${g.origin === 'cooked' ? `🍳 自炊写真（${esc(g.taken)} ${esc(g.meal)}）` : '📷 保存写真'}</span>
        <div class="modal-photo-actions">
          ${safeHttpUrl(g.gphotos_url) ? `<a class="btn btn-xs" href="${esc(safeHttpUrl(g.gphotos_url))}" target="_blank" rel="noopener noreferrer">Google Photos ↗</a>` : ''}
          ${gallery.length > 1 ? `<button type="button" class="btn btn-xs ${isPinned ? 'is-active' : ''}" id="btnPinCover">${isPinned ? '★ カバー設定中' : '☆ カバーにする'}</button>` : ''}
          ${g.origin === 'cooked' ? `<button type="button" class="btn btn-xs" id="btnHideCookedPhoto" title="別料理の写真だった場合に外せます">写真を外す</button>` : ''}
        </div>`;

      const pinBtn = document.getElementById('btnPinCover');
      if (pinBtn) {
        pinBtn.addEventListener('click', () => {
          customCovers[r.id] = g.path;
          saveJson(LS_COVERS, customCovers);
          markDirty();
          renderPhotoMetaForIndex(idx);
          renderMainContent();
        });
      }
      const hideBtn = document.getElementById('btnHideCookedPhoto');
      if (hideBtn) {
        hideBtn.addEventListener('click', () => {
          if (!hiddenCooked[r.id]) hiddenCooked[r.id] = [];
          if (!hiddenCooked[r.id].includes(g.path)) hiddenCooked[r.id].push(g.path);
          saveJson(LS_HIDDEN_COOKED, hiddenCooked);
          if (customCovers[r.id] === g.path) {
            delete customCovers[r.id];
            saveJson(LS_COVERS, customCovers);
          }
          markDirty();
          refreshAll(false);
          openRecipeModal(r.id);
        });
      }
    }

    function showGalleryPhoto(idx) {
      currentGalleryIdx = idx;
      const g = gallery[idx];
      if (!g || !mainImg) return;
      photoBox.classList.toggle('is-keep', g.origin === 'keep');
      if (g.path.endsWith('.enc')) {
        mainImg.classList.add('is-decrypting');
        decryptPhotoAsset(g.path).then((url) => {
          if (url) { mainImg.src = url; mainImg.classList.remove('is-decrypting'); }
        });
      } else {
        mainImg.src = g.path.startsWith('blob:') ? g.path : './' + g.path;
      }
      el.modalBody.querySelectorAll('[data-thumb-idx]').forEach((t) => {
        t.classList.toggle('is-selected', Number(t.dataset.thumbIdx) === idx);
      });
      renderPhotoMetaForIndex(idx);
    }

    if (gallery.length > 0) showGalleryPhoto(currentGalleryIdx);
    if (mainImg) mainImg.addEventListener('click', () => openLightbox(mainImg.src));

    el.modalBody.querySelectorAll('[data-thumb-path]').forEach((thumb) => {
      const p = thumb.dataset.thumbPath;
      decryptPhotoAsset(p).then((url) => { if (url) thumb.src = url; });
      thumb.addEventListener('click', () => showGalleryPhoto(Number(thumb.dataset.thumbIdx)));
    });

    // Wire Encrypted Photo Upload right from modal
    const addPhotoInput = document.getElementById('modalAddPhotoInput');
    if (addPhotoInput && SYNC) {
      addPhotoInput.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        try {
          const { previewUrl, encBytes } = await SYNC.resizeAndEncryptPhoto(file, activeAesKey);
          createdBlobUrls.push(previewUrl);
          const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) + '_' + Math.random().toString(36).slice(2, 5);
          const photoPath = encBytes ? `assets/cooked_enc/u_${stamp}.enc` : previewUrl;
          if (encBytes) {
            encPhotoCache.set(photoPath, Promise.resolve(previewUrl));
            pendingPhotoUploads.push({ repoPath: photoPath, bytes: encBytes });
          }
          if (!r.cooked_photos) r.cooked_photos = [];
          r.cooked_photos.unshift({
            path: photoPath,
            taken: `${todayIsoStr()} ${new Date().toTimeString().slice(0, 5)}`,
            meal: new Date().getHours() < 16 ? '昼' : '夜',
            gphotos_url: '',
          });
          customCovers[r.id] = photoPath;
          saveJson(LS_COVERS, customCovers);
          markDirty();
          refreshAll(false);
          openRecipeModal(r.id);
        } catch (err) {
          alert('写真の読み込みに失敗しました: ' + (err && err.message ? err.message : err));
        }
      });
    }

    const restoreBtn = document.getElementById('btnRestoreHiddenPhotos');
    if (restoreBtn) {
      restoreBtn.addEventListener('click', () => {
        delete hiddenCooked[r.id];
        saveJson(LS_HIDDEN_COOKED, hiddenCooked);
        markDirty();
        refreshAll(false);
        openRecipeModal(r.id);
      });
    }

    el.modalBody.querySelectorAll('[data-fam-rid]').forEach((btn) => {
      btn.addEventListener('click', () => cycleFamilyVote(btn.dataset.famRid, btn.dataset.famMember));
    });

    el.modalBody.querySelectorAll('.check-pill input').forEach((cb) => {
      cb.addEventListener('change', () => cb.closest('.check-pill').classList.toggle('is-checked', cb.checked));
    });

    const mFav = document.getElementById('modalFavBtn');
    if (mFav) {
      mFav.addEventListener('click', () => {
        toggleFav(r.id);
        const nowFav = favSet.has(r.id);
        mFav.classList.toggle('is-active', nowFav);
        mFav.textContent = nowFav ? '♥ お気に入り済み' : '♡ お気に入りに追加';
      });
    }

    const embedBtn = document.getElementById('btnShowEmbed');
    const embedHost = document.getElementById('modalEmbedHost');
    if (embedBtn && embedHost) {
      embedBtn.addEventListener('click', () => {
        if (embedHost.innerHTML) { embedHost.innerHTML = ''; return; }
        if (r.youtube_id) {
          embedHost.innerHTML = `<div class="embed-box"><iframe class="embed-youtube" src="https://www.youtube.com/embed/${encodeURIComponent(r.youtube_id)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`;
        } else if (safeHttpUrl(r.instagram_embed)) {
          embedHost.innerHTML = `<div class="embed-box"><iframe class="embed-instagram" src="${esc(safeHttpUrl(r.instagram_embed))}" allowtransparency="true" frameborder="0" scrolling="yes"></iframe></div><p style="margin:6px 0 0;font-size:0.74rem;color:var(--text-muted);">※ブラウザのプライバシー設定により表示されない場合は上の「Instagramで開く」からご覧ください。</p>`;
        }
      });
    }

    const noteInput = document.getElementById('modalPersonalNote');
    const noteHint = document.getElementById('modalNoteSavedHint');
    if (noteInput) {
      noteInput.addEventListener('input', () => {
        saveRecipeText(r.id, noteInput.value);
        if (noteHint) noteHint.textContent = '保存済み ✓';
      });
    }

    el.modalBody.scrollTop = 0;
    el.detailModal.classList.add('is-open');
    document.body.style.overflow = 'hidden';
  }

  function deriveUrlFields(rawUrl) {
    const canon = (SYNC && typeof SYNC.canonicalizeUrl === 'function' && rawUrl)
      ? SYNC.canonicalizeUrl(rawUrl)
      : String(rawUrl || '').trim();
    if (!canon) {
      return { platform: 'memo', site_label: 'マイレシピ', youtube_id: '', instagram_embed: '' };
    }
    if (SYNC && typeof SYNC.getPlatform === 'function' && typeof SYNC.getSiteLabel === 'function') {
      return {
        platform: SYNC.getPlatform(canon),
        site_label: SYNC.getSiteLabel(canon),
        youtube_id: typeof SYNC.getYoutubeId === 'function' ? (SYNC.getYoutubeId(canon) || '') : '',
        instagram_embed: typeof SYNC.getInstagramEmbed === 'function' ? (SYNC.getInstagramEmbed(canon) || '') : '',
      };
    }
    return { platform: 'recipe_site', site_label: 'レシピリンク', youtube_id: '', instagram_embed: '' };
  }

  function openRecipeEditMode(id) {
    const r = RECIPES.find((x) => x.id === id);
    if (!r) return;

    activeModalRecipeId = r.id;
    activeModalMode = 'edit';
    activeEditDirty = false;
    renderModalToolbar('edit');

    el.modalMetaRow.innerHTML = `
      <span class="meta-cat">✎ 全項目編集モード</span>
      ${r.auto_titled ? '<span class="meta-pill">自動生成タイトル</span>' : ''}
      <span class="meta-pill" style="font-family:var(--font-mono);">${esc(r.id)}</span>
    `;
    el.modalTitle.textContent = r.title || 'レシピを編集';

    const markFormDirty = () => { activeEditDirty = true; };

    let draftIngredients = (r.ingredients || []).slice();
    const draftDates = (r.cooked_dates || []).map((cd) => ({ date: cd.date || '', meal: cd.meal || '' }));
    const draftCookedPhotos = (r.cooked_photos || []).map((cp) => ({
      path: cp.path || '',
      taken: cp.taken || '',
      meal: cp.meal || '',
      gphotos_url: cp.gphotos_url || '',
    }));
    const draftKeepPhotos = (r.keep_photos || []).slice();
    let draftCover = customCovers[r.id] || '';
    const draftHidden = new Set(hiddenCooked[r.id] || []);
    let draftDishPhoto = r.dish_photo || 'assets/dishes/salad_side.jpg';
    const draftPendingUploads = [];

    const hadInlineNote = hasCustomNote(r);
    const hadStructuredText = Boolean((r.ingredients_detail || '').trim() || (r.steps || '').trim());
    const initDetail = hadInlineNote ? '' : (r.ingredients_detail || '');
    const initSteps = hadInlineNote ? '' : (r.steps || '');
    const initMemo = hadInlineNote ? customNotes[r.id] : (r.user_memo || '');
    const origSortDate = r.sort_date || '';

    const catOpts = CATEGORY_OPTIONS.slice();
    if (r.category && !catOpts.includes(r.category)) catOpts.push(r.category);
    const seasonOpts = SEASON_OPTIONS.slice();
    if (r.season && !seasonOpts.includes(r.season)) seasonOpts.push(r.season);
    const platOpts = PLATFORM_OPTIONS.slice();
    if (r.platform && !platOpts.some(([v]) => v === r.platform)) platOpts.push([r.platform, r.platform]);
    const srcTypeOpts = SOURCE_TYPE_OPTIONS.slice();
    if (r.source_type && !srcTypeOpts.some(([v]) => v === r.source_type)) srcTypeOpts.push([r.source_type, r.source_type]);

    const ratingVals = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
    const hasRating = r.rating !== null && r.rating !== undefined && r.rating !== '';
    const ratingStr = hasRating ? String(r.rating) : '';
    const extraRatingOpt = (hasRating && !ratingVals.includes(Number(r.rating)))
      ? `<option value="${esc(ratingStr)}" selected>★ ${esc(ratingStr)} / 10</option>`
      : '';

    const knownGenres = getAllKnownGenres();
    const knownIngs = getAllKnownIngredients();
    const knownSourceTags = new Set(SOURCE_TAG_OPTIONS.map(([v]) => v));
    const currentSources = new Set(r.sources || []);
    const preservedUnknownSources = (r.sources || []).filter((s) => s && !knownSourceTags.has(s));

    const dishOptions = (SYNC && Array.isArray(SYNC.DISH_PHOTO_OPTIONS) && SYNC.DISH_PHOTO_OPTIONS.length)
      ? SYNC.DISH_PHOTO_OPTIONS
      : [];
    const origUrlHref = safeHttpUrl(r.original_url);

    el.modalBody.innerHTML = `
      <form class="edit-form" id="recipeEditForm" novalidate>
        <!-- 1. 基本情報 -->
        <section class="edit-section">
          <div class="edit-section-head">
            <h4>1. 基本情報</h4>
            ${r.auto_titled ? '<span class="edit-hint">※ 取り込み時に自動設定されたタイトルです</span>' : ''}
          </div>
          <div class="field-group">
            <label for="editTitle">料理名（必須）</label>
            <input class="text-input" id="editTitle" type="text" required value="${esc(r.title || '')}" placeholder="例：豚バラと白菜のミルフィーユ鍋">
          </div>
          <div class="edit-grid-3">
            <div class="field-group">
              <label for="editCategory">分類（カテゴリ）</label>
              <select class="text-input" id="editCategory">
                ${catOpts.map((c) => `<option value="${esc(c)}" ${r.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
              </select>
            </div>
            <div class="field-group">
              <label for="editGenre">料理ジャンル（自由入力可）</label>
              <input class="text-input" id="editGenre" type="text" list="editGenreDatalist" value="${esc(r.cuisine_genre || '')}" placeholder="例：韓国料理、家庭料理">
              <datalist id="editGenreDatalist">
                ${knownGenres.map((g) => `<option value="${esc(g)}"></option>`).join('')}
              </datalist>
            </div>
            <div class="field-group">
              <label for="editSeason">季節</label>
              <select class="text-input" id="editSeason">
                ${seasonOpts.map((s) => `<option value="${esc(s)}" ${(r.season || '') === s ? 'selected' : ''}>${s ? esc(s) : '未設定'}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="edit-grid-3">
            <div class="field-group">
              <label for="editRating">評価（★スコア）</label>
              <select class="text-input" id="editRating">
                <option value="" ${!hasRating ? 'selected' : ''}>未評価</option>
                ${extraRatingOpt}
                ${ratingVals.map((n) => `<option value="${n}" ${ratingStr === String(n) ? 'selected' : ''}>★ ${n} / 10</option>`).join('')}
              </select>
            </div>
            <div class="field-group">
              <label for="editSourceType">レシピ種別</label>
              <select class="text-input" id="editSourceType">
                ${srcTypeOpts.map(([v, label]) => `<option value="${esc(v)}" ${r.source_type === v ? 'selected' : ''}>${esc(label)}</option>`).join('')}
              </select>
            </div>
            <div class="field-group">
              <label for="editCreatedDate">登録日（作成日）</label>
              <input class="text-input" id="editCreatedDate" type="date" value="${esc(r.created_date || '')}">
            </div>
          </div>
          <div class="edit-checkbox-row">
            <label class="edit-checkbox-label">
              <input type="checkbox" id="editHasSheetData" ${r.has_sheet_data ? 'checked' : ''}>
              <span>レシピ集シート統合バッジを表示する</span>
            </label>
          </div>
        </section>

        <!-- 2. リンク・出典 -->
        <section class="edit-section">
          <div class="edit-section-head">
            <h4>2. リンク・出典</h4>
          </div>
          <div class="field-group">
            <label for="editUrl">メイン URL（SNS / レシピサイト）</label>
            <div class="edit-input-row">
              <input class="text-input" id="editUrl" type="url" value="${esc(r.url || '')}" placeholder="https://www.instagram.com/reel/...">
              <button type="button" class="btn btn-xs" id="btnAutoDetectUrl" title="URLからプラットフォーム・サイト名・動画埋め込みを自動反映">URLから自動反映</button>
            </div>
          </div>
          <div class="field-group">
            <label for="editOriginalUrl">元の URL（短縮リンク・展開前など）</label>
            <div class="edit-input-row">
              <input class="text-input" id="editOriginalUrl" type="url" value="${esc(r.original_url || '')}" placeholder="https://share.google/...">
              <a class="btn btn-xs" id="editOrigOpenLink" href="${esc(origUrlHref || '#')}" target="_blank" rel="noopener noreferrer" ${origUrlHref ? '' : 'hidden'}>開く ↗</a>
              <button type="button" class="btn btn-xs" id="btnRestoreOrigUrl" ${(r.original_url || '').trim() ? '' : 'hidden'}>メインURLに戻す</button>
            </div>
            ${r.original_url && r.original_url !== r.url ? '<p class="edit-hint">※ 別の記事に誤って展開されている場合は「開く」で確認し、「メインURLに戻す」で差し替えられます。</p>' : ''}
          </div>
          <div class="edit-grid-3">
            <div class="field-group">
              <label for="editPlatform">プラットフォーム</label>
              <select class="text-input" id="editPlatform">
                ${platOpts.map(([v, label]) => `<option value="${esc(v)}" ${r.platform === v ? 'selected' : ''}>${esc(label)}</option>`).join('')}
              </select>
            </div>
            <div class="field-group">
              <label for="editSiteLabel">サイト表示名</label>
              <input class="text-input" id="editSiteLabel" type="text" value="${esc(r.site_label || '')}" placeholder="例：Instagram、クックパッド">
            </div>
            <div class="field-group">
              <label for="editCreator">クリエイター・投稿者</label>
              <input class="text-input" id="editCreator" type="text" value="${esc(r.creator || '')}" placeholder="例：@account、料理家名">
            </div>
          </div>
          <div class="field-group">
            <label for="editExtraUrls">関連 URL（2件目以降・1行に1つ）</label>
            <textarea class="edit-textarea is-compact" id="editExtraUrls" rows="2" placeholder="https://...">${esc((r.extra_urls || []).join('\n'))}</textarea>
          </div>
        </section>

        <!-- 3. 材料（検索タグ & チェックリスト） -->
        <section class="edit-section">
          <div class="edit-section-head">
            <h4>3. 材料（検索タグ・チェックリスト）</h4>
            <button type="button" class="btn btn-xs" id="btnReextractIngs" title="入力中の料理名・材料・本文から検索タグを再抽出します">料理名・本文から自動再抽出</button>
          </div>
          <div class="field-group">
            <label for="editIngInput">検索・絞り込み用タグ（冷蔵庫フィルタ連動）</label>
            <div class="edit-tag-list" id="editIngTags"></div>
            <div class="edit-input-row">
              <input class="text-input" id="editIngInput" type="text" list="editIngDatalist" placeholder="食材を追加（読点区切り可・Enterで追加）" autocomplete="off">
              <datalist id="editIngDatalist">
                ${knownIngs.map((ing) => `<option value="${esc(ing)}"></option>`).join('')}
              </datalist>
              <button type="button" class="btn btn-xs" id="btnAddIngTag">＋ 追加</button>
            </div>
            <p class="edit-hint" id="editIngStatus"></p>
          </div>
          <div class="field-group">
            <label for="editRawIngredients">買い物メモ・チェックリスト用（読点・カンマ・改行区切り）</label>
            <textarea class="edit-textarea is-compact" id="editRawIngredients" rows="2" placeholder="豚バラ、白菜、しょうが、ポン酢">${esc((r.raw_ingredients || []).join('、'))}</textarea>
          </div>
        </section>

        <!-- 4. レシピ本文・メモ・キャプション -->
        <section class="edit-section">
          <div class="edit-section-head">
            <h4>4. レシピ本文・メモ・キャプション</h4>
          </div>
          ${hadInlineNote && hadStructuredText ? '<p class="edit-hint is-warn">※ カード/詳細画面で直接編集した内容が「自分のメモ」に入っています（重複防止のため分量・手順は空欄にしています。必要なら振り分けて保存してください）。</p>' : ''}
          <div class="field-group">
            <label for="editIngredientsDetail">分量・詳細食材</label>
            <textarea class="edit-textarea" id="editIngredientsDetail" rows="3" placeholder="豚バラ 200g、白菜 1/4玉...">${esc(initDetail)}</textarea>
          </div>
          <div class="field-group">
            <label for="editSteps">作り方・手順</label>
            <textarea class="edit-textarea" id="editSteps" rows="4" placeholder="1. 材料を切る...">${esc(initSteps)}</textarea>
          </div>
          <div class="field-group">
            <label for="editUserMemo">自分のメモ・フリーテキスト</label>
            <textarea class="edit-textarea" id="editUserMemo" rows="4" placeholder="コツ・アレンジ・味メモなど...">${esc(initMemo)}</textarea>
          </div>
          <div class="field-group">
            <div class="edit-field-head">
              <label for="editSnsCaption">SNS / 記事キャプション（自動取得テキスト）</label>
              <button type="button" class="edit-link-btn" id="btnClearCaption">クリア</button>
            </div>
            <textarea class="edit-textarea is-compact" id="editSnsCaption" rows="3" placeholder="誤った記事の説明が入っている場合はクリアできます">${esc(r.sns_caption || '')}</textarea>
          </div>
        </section>

        <!-- 5. 家族の好み -->
        <section class="edit-section">
          <div class="edit-section-head">
            <h4>5. 家族の好み</h4>
            <span class="edit-hint">※ タップで切替（即座に反映されます）</span>
          </div>
          <div id="editFamilyHost">${renderInteractiveFamilyBar(r)}</div>
        </section>

        <!-- 6. 作った日（献立ログ履歴） -->
        <section class="edit-section">
          <div class="edit-section-head">
            <h4>6. 作った日（献立ログ） <span class="chip-num" id="editCookCountBadge">${draftDates.length}回</span></h4>
            <button type="button" class="btn btn-xs" id="btnAddCookedDate">＋ 作った日を追加</button>
          </div>
          <div class="edit-date-list" id="editDateList"></div>
          <p class="edit-hint">※ 保存時に日付の新しい順へ並び替え、調理回数と並び替え日付を自動更新します。</p>
        </section>

        <!-- 7. 写真・カバー・デフォルト画像 -->
        <section class="edit-section">
          <div class="edit-section-head">
            <h4>7. 写真・カバー・デフォルト画像</h4>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              <label class="btn btn-xs" style="cursor:pointer;">
                📸 自炊写真を追加
                <input type="file" id="editAddPhotoInput" accept="image/*" hidden>
              </label>
              <button type="button" class="btn btn-xs" id="btnResetDraftCover" ${draftCover ? '' : 'hidden'}>カバー指定を自動に戻す</button>
            </div>
          </div>
          <div id="editPhotosContainer"></div>
          <p class="edit-hint">※ 追加した写真は保存後に上部の「GitHubへ保存」を押すと暗号化アップロードされます。</p>
          <div class="field-group" style="margin-top:4px;">
            <label>実写真がないときのデフォルト料理画像</label>
            <div class="edit-dish-picker" id="editDishPicker">
              ${dishOptions.map((opt) => `
                <button type="button" class="edit-dish-opt ${draftDishPhoto === opt.path ? 'is-selected' : ''}" data-dish-path="${esc(opt.path)}" title="${esc(opt.label)}">
                  <img src="./${esc(opt.path)}" alt="${esc(opt.label)}" loading="lazy">
                  <span>${esc(opt.label)}</span>
                </button>
              `).join('')}
            </div>
          </div>
        </section>

        <!-- 8. 詳細・管理項目（折りたたみ） -->
        <details class="edit-advanced">
          <summary>詳細・管理項目（埋め込みID・出典タグ・並び替え日付）</summary>
          <div class="edit-advanced-body">
            <div class="edit-grid-3">
              <div class="field-group">
                <label for="editYoutubeId">YouTube 動画 ID</label>
                <input class="text-input" id="editYoutubeId" type="text" value="${esc(r.youtube_id || '')}" placeholder="例：dQw4w9WgXcQ">
              </div>
              <div class="field-group">
                <label for="editSortDate">並び替え基準日</label>
                <input class="text-input" id="editSortDate" type="date" value="${esc(origSortDate)}">
              </div>
            </div>
            <div class="field-group">
              <label for="editInstagramEmbed">Instagram 埋め込み URL</label>
              <input class="text-input" id="editInstagramEmbed" type="url" value="${esc(r.instagram_embed || '')}" placeholder="https://www.instagram.com/reel/.../embed/">
            </div>
            <div class="field-group">
              <label>出典タグ（内部メタデータ）</label>
              <div class="edit-checkbox-row" id="editSourcesRow">
                ${SOURCE_TAG_OPTIONS.map(([val, label]) => `
                  <label class="edit-checkbox-label">
                    <input type="checkbox" data-source-tag="${esc(val)}" ${currentSources.has(val) ? 'checked' : ''}>
                    <span>${esc(label)}</span>
                  </label>
                `).join('')}
              </div>
              ${preservedUnknownSources.length ? `<p class="edit-hint">その他のタグ（保持）: ${esc(preservedUnknownSources.join(', '))}</p>` : ''}
            </div>
            <p class="edit-hint">並び替え基準日を変更しない場合は、最新の「作った日」（なければ登録日）から自動更新されます。</p>
          </div>
        </details>

        <!-- Sticky Action Bar -->
        <div class="edit-sticky-bar">
          <button type="button" class="btn btn-danger" id="btnDeleteRecipe">🗑 このレシピを削除</button>
          <div class="edit-sticky-right">
            <span class="edit-error-msg" id="editErrorMsg" role="alert"></span>
            <button type="button" class="btn" id="btnCancelEdit">キャンセル</button>
            <button type="submit" class="btn btn-primary" id="btnSaveEdit">変更を保存する</button>
          </div>
        </div>
      </form>
    `;

    const form = document.getElementById('recipeEditForm');
    const titleInput = document.getElementById('editTitle');
    const urlInput = document.getElementById('editUrl');
    const origUrlInput = document.getElementById('editOriginalUrl');
    const origOpenLink = document.getElementById('editOrigOpenLink');
    const restoreOrigBtn = document.getElementById('btnRestoreOrigUrl');
    const platformSelect = document.getElementById('editPlatform');
    const siteLabelInput = document.getElementById('editSiteLabel');
    const youtubeIdInput = document.getElementById('editYoutubeId');
    const igEmbedInput = document.getElementById('editInstagramEmbed');
    const rawIngInput = document.getElementById('editRawIngredients');
    const detailInput = document.getElementById('editIngredientsDetail');
    const stepsInput = document.getElementById('editSteps');
    const memoInput = document.getElementById('editUserMemo');
    const captionInput = document.getElementById('editSnsCaption');
    const ingTagsEl = document.getElementById('editIngTags');
    const ingInput = document.getElementById('editIngInput');
    const ingStatusEl = document.getElementById('editIngStatus');
    const dateListEl = document.getElementById('editDateList');
    const cookCountBadge = document.getElementById('editCookCountBadge');
    const photosContainer = document.getElementById('editPhotosContainer');
    const resetCoverBtn = document.getElementById('btnResetDraftCover');
    const dishPickerEl = document.getElementById('editDishPicker');
    const errorMsgEl = document.getElementById('editErrorMsg');

    form.addEventListener('input', markFormDirty);
    form.addEventListener('change', markFormDirty);

    // URL auto-detection (respects manual overrides unless forced via button)
    let lastAuto = deriveUrlFields(r.url || '');
    function applyUrlAutoDetect(force) {
      const next = deriveUrlFields(urlInput.value.trim());
      if (force || platformSelect.value === lastAuto.platform) {
        if (!Array.from(platformSelect.options).some((o) => o.value === next.platform)) {
          const opt = document.createElement('option');
          opt.value = next.platform;
          opt.textContent = next.platform;
          platformSelect.appendChild(opt);
        }
        platformSelect.value = next.platform;
      }
      if (force || !siteLabelInput.value.trim() || siteLabelInput.value.trim() === lastAuto.site_label) {
        siteLabelInput.value = next.site_label;
      }
      if (force || youtubeIdInput.value.trim() === lastAuto.youtube_id) {
        youtubeIdInput.value = next.youtube_id;
      }
      if (force || igEmbedInput.value.trim() === lastAuto.instagram_embed) {
        igEmbedInput.value = next.instagram_embed;
      }
      lastAuto = next;
    }

    urlInput.addEventListener('change', () => applyUrlAutoDetect(false));
    document.getElementById('btnAutoDetectUrl').addEventListener('click', () => {
      if (SYNC && urlInput.value.trim()) {
        urlInput.value = SYNC.canonicalizeUrl(urlInput.value.trim());
      }
      applyUrlAutoDetect(true);
      markFormDirty();
    });

    function syncOrigUrlButtons() {
      const raw = origUrlInput.value.trim();
      const href = safeHttpUrl(raw);
      origOpenLink.hidden = !href;
      if (href) origOpenLink.href = href;
      restoreOrigBtn.hidden = !raw;
    }
    origUrlInput.addEventListener('input', syncOrigUrlButtons);
    restoreOrigBtn.addEventListener('click', () => {
      const raw = origUrlInput.value.trim();
      if (!raw) return;
      urlInput.value = SYNC ? SYNC.canonicalizeUrl(raw) : raw;
      applyUrlAutoDetect(true);
      markFormDirty();
      showToast('元のURLをメインURLにセットしました');
    });

    document.getElementById('btnClearCaption').addEventListener('click', () => {
      if (!captionInput.value) return;
      captionInput.value = '';
      markFormDirty();
    });

    // Ingredient tag chips
    function renderEditIngTags() {
      if (!draftIngredients.length) {
        ingTagsEl.innerHTML = '<span class="edit-hint">タグ未設定</span>';
        return;
      }
      ingTagsEl.innerHTML = draftIngredients.map((ing, i) => `
        <span class="edit-tag-chip">${esc(ing)}<button type="button" data-rm-ing-idx="${i}" aria-label="${esc(ing)}を削除">×</button></span>
      `).join('');
    }
    renderEditIngTags();

    ingTagsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rm-ing-idx]');
      if (!btn) return;
      draftIngredients.splice(Number(btn.dataset.rmIngIdx), 1);
      markFormDirty();
      renderEditIngTags();
    });

    function addIngFromInput(refocus = true) {
      const raw = ingInput.value.trim();
      if (!raw) return;
      const tokens = raw.split(/[、,，\n]+/).map((s) => s.trim()).filter(Boolean);
      let added = 0;
      for (const tok of tokens) {
        if (!draftIngredients.includes(tok)) {
          draftIngredients.push(tok);
          added++;
        }
      }
      ingInput.value = '';
      if (added > 0) {
        markFormDirty();
        renderEditIngTags();
      }
      if (refocus) ingInput.focus();
    }

    document.getElementById('btnAddIngTag').addEventListener('click', addIngFromInput);
    ingInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        addIngFromInput();
      }
    });

    document.getElementById('btnReextractIngs').addEventListener('click', () => {
      if (!SYNC) return;
      const combined = [
        titleInput.value,
        rawIngInput.value,
        detailInput.value,
        stepsInput.value,
        memoInput.value,
      ].join('\n');
      draftIngredients = SYNC.extractIngredients(combined);
      markFormDirty();
      renderEditIngTags();
      ingStatusEl.textContent = `${draftIngredients.length}件の食材タグを自動抽出しました（不要なものは×で外せます）`;
    });

    // Family buttons inside edit form
    el.modalBody.querySelectorAll('#editFamilyHost [data-fam-rid]').forEach((btn) => {
      btn.addEventListener('click', () => cycleFamilyVote(btn.dataset.famRid, btn.dataset.famMember));
    });

    // Cooked dates dynamic rows
    function renderEditDates() {
      cookCountBadge.textContent = `${draftDates.filter((d) => d.date).length}回`;
      if (!draftDates.length) {
        dateListEl.innerHTML = '<p class="edit-hint">まだ作った日の記録がありません。</p>';
        return;
      }
      dateListEl.innerHTML = draftDates.map((d, i) => `
        <div class="edit-date-row" data-date-idx="${i}">
          <input class="text-input" type="date" data-cd-date="${i}" value="${esc(d.date)}">
          <select class="text-input" data-cd-meal="${i}">
            <option value="" ${!d.meal ? 'selected' : ''}>指定なし</option>
            <option value="朝" ${d.meal === '朝' ? 'selected' : ''}>朝</option>
            <option value="昼" ${d.meal === '昼' ? 'selected' : ''}>昼</option>
            <option value="夜" ${d.meal === '夜' ? 'selected' : ''}>夜</option>
            ${d.meal && !['朝', '昼', '夜'].includes(d.meal) ? `<option value="${esc(d.meal)}" selected>${esc(d.meal)}</option>` : ''}
          </select>
          <button type="button" class="btn btn-xs" data-rm-date="${i}" aria-label="削除">×</button>
        </div>
      `).join('');
    }
    renderEditDates();

    dateListEl.addEventListener('change', (e) => {
      const di = e.target.closest('[data-cd-date]');
      if (di) {
        draftDates[Number(di.dataset.cdDate)].date = di.value;
        cookCountBadge.textContent = `${draftDates.filter((d) => d.date).length}回`;
        return;
      }
      const mi = e.target.closest('[data-cd-meal]');
      if (mi) {
        draftDates[Number(mi.dataset.cdMeal)].meal = mi.value;
      }
    });

    dateListEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rm-date]');
      if (!btn) return;
      draftDates.splice(Number(btn.dataset.rmDate), 1);
      markFormDirty();
      renderEditDates();
    });

    document.getElementById('btnAddCookedDate').addEventListener('click', () => {
      draftDates.unshift({ date: todayIsoStr(), meal: '夜' });
      markFormDirty();
      renderEditDates();
    });

    // Photos editor
    function renderEditPhotos() {
      resetCoverBtn.hidden = !draftCover;
      if (!draftCookedPhotos.length && !draftKeepPhotos.length) {
        photosContainer.innerHTML = '<p class="edit-hint">登録されている自炊写真・保存写真はありません。</p>';
        return;
      }
      const rows = [];
      draftCookedPhotos.forEach((cp, i) => {
        const isHidden = draftHidden.has(cp.path);
        const isCover = !isHidden && draftCover === cp.path;
        const mealVal = cp.meal || '';
        rows.push(`
          <div class="edit-photo-row ${isHidden ? 'is-hidden' : ''} ${isCover ? 'is-cover' : ''}">
            <img class="edit-photo-thumb" src="./${esc(draftDishPhoto)}" data-edit-thumb-path="${esc(cp.path)}" alt="自炊写真 ${i + 1}">
            <div class="edit-photo-fields">
              <div class="edit-photo-label">🍳 自炊写真 #${i + 1}${isHidden ? '（非表示中）' : ''}${isCover ? ' · ★カバー' : ''}</div>
              <div class="edit-photo-meta-grid">
                <input class="text-input" type="text" data-cp-taken="${i}" value="${esc(cp.taken)}" placeholder="撮影日時（例: 2026-12-01 19:30）">
                <select class="text-input" data-cp-meal="${i}">
                  <option value="" ${!mealVal ? 'selected' : ''}>指定なし</option>
                  <option value="朝" ${mealVal === '朝' ? 'selected' : ''}>朝</option>
                  <option value="昼" ${mealVal === '昼' ? 'selected' : ''}>昼</option>
                  <option value="夜" ${mealVal === '夜' ? 'selected' : ''}>夜</option>
                  ${mealVal && !['朝', '昼', '夜'].includes(mealVal) ? `<option value="${esc(mealVal)}" selected>${esc(mealVal)}</option>` : ''}
                </select>
              </div>
              <input class="text-input" type="url" data-cp-url="${i}" value="${esc(cp.gphotos_url)}" placeholder="Google Photos リンク（任意）">
              <div class="edit-photo-btns">
                ${!isHidden ? `<button type="button" class="btn btn-xs ${isCover ? 'is-active' : ''}" data-cp-cover="${i}">${isCover ? '★ カバー中' : '☆ カバーにする'}</button>` : ''}
                <button type="button" class="btn btn-xs" data-cp-toggle-hide="${i}">${isHidden ? '再表示する' : '非表示にする'}</button>
                <button type="button" class="btn btn-xs" data-cp-del="${i}">削除</button>
              </div>
            </div>
          </div>
        `);
      });

      draftKeepPhotos.forEach((kp, i) => {
        const isCover = draftCover === kp;
        const shortName = kp.split('/').pop() || kp;
        rows.push(`
          <div class="edit-photo-row ${isCover ? 'is-cover' : ''}">
            <img class="edit-photo-thumb" src="./${esc(draftDishPhoto)}" data-edit-thumb-path="${esc(kp)}" alt="保存写真 ${i + 1}">
            <div class="edit-photo-fields">
              <div class="edit-photo-label">📷 Keep保存写真 #${i + 1}（${esc(shortName)}）${isCover ? ' · ★カバー' : ''}</div>
              <div class="edit-photo-btns">
                <button type="button" class="btn btn-xs ${isCover ? 'is-active' : ''}" data-kp-cover="${i}">${isCover ? '★ カバー中' : '☆ カバーにする'}</button>
                <button type="button" class="btn btn-xs" data-kp-del="${i}">削除</button>
              </div>
            </div>
          </div>
        `);
      });

      photosContainer.innerHTML = `<div class="edit-photo-list">${rows.join('')}</div>`;
      photosContainer.querySelectorAll('[data-edit-thumb-path]').forEach((imgEl) => {
        const p = imgEl.dataset.editThumbPath;
        decryptPhotoAsset(p).then((url) => {
          if (url && imgEl.dataset.editThumbPath === p) imgEl.src = url;
        });
      });
    }
    renderEditPhotos();

    photosContainer.addEventListener('input', (e) => {
      const t = e.target.closest('[data-cp-taken]');
      if (t) { draftCookedPhotos[Number(t.dataset.cpTaken)].taken = t.value; return; }
      const u = e.target.closest('[data-cp-url]');
      if (u) { draftCookedPhotos[Number(u.dataset.cpUrl)].gphotos_url = u.value; }
    });
    photosContainer.addEventListener('change', (e) => {
      const m = e.target.closest('[data-cp-meal]');
      if (m) { draftCookedPhotos[Number(m.dataset.cpMeal)].meal = m.value; }
    });
    photosContainer.addEventListener('click', (e) => {
      const thumb = e.target.closest('.edit-photo-thumb');
      if (thumb) { openLightbox(thumb.src); return; }

      const cpCover = e.target.closest('[data-cp-cover]');
      if (cpCover) {
        const cp = draftCookedPhotos[Number(cpCover.dataset.cpCover)];
        if (cp) { draftCover = cp.path; markFormDirty(); renderEditPhotos(); }
        return;
      }
      const cpHide = e.target.closest('[data-cp-toggle-hide]');
      if (cpHide) {
        const cp = draftCookedPhotos[Number(cpHide.dataset.cpToggleHide)];
        if (cp) {
          if (draftHidden.has(cp.path)) draftHidden.delete(cp.path);
          else {
            draftHidden.add(cp.path);
            if (draftCover === cp.path) draftCover = '';
          }
          markFormDirty();
          renderEditPhotos();
        }
        return;
      }
      const cpDel = e.target.closest('[data-cp-del]');
      if (cpDel) {
        const [removed] = draftCookedPhotos.splice(Number(cpDel.dataset.cpDel), 1);
        if (removed) {
          draftHidden.delete(removed.path);
          if (draftCover === removed.path) draftCover = '';
        }
        markFormDirty();
        renderEditPhotos();
        return;
      }
      const kpCover = e.target.closest('[data-kp-cover]');
      if (kpCover) {
        const kp = draftKeepPhotos[Number(kpCover.dataset.kpCover)];
        if (kp) { draftCover = kp; markFormDirty(); renderEditPhotos(); }
        return;
      }
      const kpDel = e.target.closest('[data-kp-del]');
      if (kpDel) {
        const [removed] = draftKeepPhotos.splice(Number(kpDel.dataset.kpDel), 1);
        if (removed && draftCover === removed) draftCover = '';
        markFormDirty();
        renderEditPhotos();
      }
    });

    resetCoverBtn.addEventListener('click', () => {
      draftCover = '';
      markFormDirty();
      renderEditPhotos();
    });

    const editAddPhotoInput = document.getElementById('editAddPhotoInput');
    if (editAddPhotoInput && SYNC) {
      editAddPhotoInput.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        try {
          const { previewUrl, encBytes } = await SYNC.resizeAndEncryptPhoto(file, activeAesKey);
          createdBlobUrls.push(previewUrl);
          const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) + '_' + Math.random().toString(36).slice(2, 5);
          const photoPath = encBytes ? `assets/cooked_enc/u_${stamp}.enc` : previewUrl;
          if (encBytes) {
            encPhotoCache.set(photoPath, Promise.resolve(previewUrl));
            draftPendingUploads.push({ repoPath: photoPath, bytes: encBytes });
          }
          draftCookedPhotos.unshift({
            path: photoPath,
            taken: `${todayIsoStr()} ${new Date().toTimeString().slice(0, 5)}`,
            meal: new Date().getHours() < 16 ? '昼' : '夜',
            gphotos_url: '',
          });
          draftCover = photoPath;
          markFormDirty();
          renderEditPhotos();
        } catch (err) {
          alert('写真の読み込みに失敗しました: ' + (err && err.message ? err.message : err));
        } finally {
          e.target.value = '';
        }
      });
    }

    // Dish photo picker
    dishPickerEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-dish-path]');
      if (!btn) return;
      draftDishPhoto = btn.dataset.dishPath;
      dishPickerEl.querySelectorAll('.edit-dish-opt').forEach((b) => {
        b.classList.toggle('is-selected', b.dataset.dishPath === draftDishPhoto);
      });
      markFormDirty();
    });

    // Cancel & Delete
    document.getElementById('btnCancelEdit').addEventListener('click', () => {
      if (activeEditDirty && !confirm('未保存の変更があります。破棄して閲覧に戻りますか？')) return;
      openRecipeModal(r.id, false);
    });
    document.getElementById('btnDeleteRecipe').addEventListener('click', () => {
      deleteRecipeById(r.id);
    });

    // Save handler (also Ctrl/Cmd + Enter)
    form.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        if (typeof form.requestSubmit === 'function') {
          form.requestSubmit();
        } else {
          form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
        }
      }
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      errorMsgEl.textContent = '';

      if (ingInput.value.trim()) addIngFromInput(false);

      const newTitle = titleInput.value.trim();
      if (!newTitle) {
        errorMsgEl.textContent = '料理名を入力してください。';
        titleInput.focus();
        return;
      }

      const rawUrl = urlInput.value.trim();
      const cleanUrl = (rawUrl && SYNC) ? SYNC.canonicalizeUrl(rawUrl) : rawUrl;
      const cleanOrigUrl = origUrlInput.value.trim();
      const extraUrls = Array.from(new Set(
        document.getElementById('editExtraUrls').value
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean)
      ));

      const rawIngs = Array.from(new Set(
        rawIngInput.value
          .split(/[、,，\r\n]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      ));

      const ratingRaw = document.getElementById('editRating').value.trim();
      const parsedRating = ratingRaw === '' ? null : Number(ratingRaw);
      const cleanRating = (parsedRating !== null && Number.isFinite(parsedRating)) ? parsedRating : null;

      const cleanDates = draftDates
        .map((d) => ({ date: (d.date || '').trim(), meal: (d.meal || '').trim() }))
        .filter((d) => d.date)
        .sort((a, b) => b.date.localeCompare(a.date));

      const createdDate = document.getElementById('editCreatedDate').value.trim();
      const sortDateVal = document.getElementById('editSortDate').value.trim();
      const finalSortDate = (sortDateVal && sortDateVal !== origSortDate)
        ? sortDateVal
        : ((cleanDates[0] && cleanDates[0].date) || createdDate || '');

      const checkedSources = Array.from(form.querySelectorAll('[data-source-tag]:checked'))
        .map((cb) => cb.dataset.sourceTag);
      const finalSources = Array.from(new Set([...checkedSources, ...preservedUnknownSources]));

      const cleanCookedPhotos = draftCookedPhotos.map((cp) => ({
        path: cp.path,
        taken: (cp.taken || '').trim(),
        meal: (cp.meal || '').trim(),
        gphotos_url: (cp.gphotos_url || '').trim(),
      }));
      const cleanKeepPhotos = draftKeepPhotos.slice();

      const ytId = youtubeIdInput.value.trim() || null;
      const igEmb = igEmbedInput.value.trim() || null;

      // Flush newly uploaded encrypted photos only for kept paths
      const keptCookedSet = new Set(cleanCookedPhotos.map((cp) => cp.path));
      for (const up of draftPendingUploads) {
        if (keptCookedSet.has(up.repoPath)) {
          pendingPhotoUploads.push(up);
        }
      }

      const patchObj = {
        title: newTitle,
        auto_titled: false,
        url: cleanUrl,
        extra_urls: extraUrls,
        original_url: cleanOrigUrl,
        platform: platformSelect.value,
        site_label: siteLabelInput.value.trim()
          || (SYNC && typeof SYNC.getSiteLabel === 'function' ? SYNC.getSiteLabel(cleanUrl) : 'マイレシピ'),
        creator: document.getElementById('editCreator').value.trim(),
        category: document.getElementById('editCategory').value,
        cuisine_genre: document.getElementById('editGenre').value.trim(),
        season: document.getElementById('editSeason').value,
        rating: cleanRating,
        ingredients: draftIngredients.slice(),
        raw_ingredients: rawIngs,
        ingredients_detail: detailInput.value.trim(),
        steps: stepsInput.value.trim(),
        user_memo: memoInput.value.trim(),
        sns_caption: captionInput.value.trim(),
        source_type: document.getElementById('editSourceType').value,
        sources: finalSources,
        has_sheet_data: document.getElementById('editHasSheetData').checked,
        cooked_dates: cleanDates,
        created_date: createdDate,
        sort_date: finalSortDate,
        cook_count: cleanDates.length,
        dish_photo: draftDishPhoto,
        cooked_photos: cleanCookedPhotos,
        keep_photos: cleanKeepPhotos,
        youtube_id: ytId,
        instagram_embed: igEmb,
      };

      applyPatchToRecipe(r, patchObj);

      // Clear inline note & mergedDatesMap since structured fields and cooked_dates are now authoritative
      if (Object.prototype.hasOwnProperty.call(customNotes, r.id)) {
        delete customNotes[r.id];
        saveJson(LS_NOTES, customNotes);
      }
      if (Object.prototype.hasOwnProperty.call(mergedDatesMap, r.id)) {
        delete mergedDatesMap[r.id];
        saveJson(LS_MERGED_DATES, mergedDatesMap);
      }

      // Sync cover & hidden cooked photo flags
      const remainingHidden = Array.from(draftHidden).filter((p) => keptCookedSet.has(p));
      if (remainingHidden.length) hiddenCooked[r.id] = remainingHidden;
      else delete hiddenCooked[r.id];
      saveJson(LS_HIDDEN_COOKED, hiddenCooked);

      const visiblePaths = new Set([
        ...cleanCookedPhotos.filter((cp) => !draftHidden.has(cp.path)).map((cp) => cp.path),
        ...cleanKeepPhotos,
      ]);
      if (draftCover && visiblePaths.has(draftCover)) customCovers[r.id] = draftCover;
      else delete customCovers[r.id];
      saveJson(LS_COVERS, customCovers);

      const addedIdx = addedRecipes.findIndex((x) => x.id === r.id);
      if (addedIdx >= 0) {
        addedRecipes[addedIdx] = Object.assign({}, r);
        saveJson(LS_ADDED_RECIPES, addedRecipes);
        if (Object.prototype.hasOwnProperty.call(customPatches, r.id)) {
          delete customPatches[r.id];
          saveJson(LS_PATCHES, customPatches);
        }
      } else {
        customPatches[r.id] = patchObj;
        saveJson(LS_PATCHES, customPatches);
      }

      markDirty();
      initMasthead();
      refreshAll(false);
      activeEditDirty = false;
      openRecipeModal(r.id, false);
      showToast('変更を保存しました ✓');
    });

    el.modalBody.scrollTop = 0;
    el.detailModal.classList.add('is-open');
    document.body.style.overflow = 'hidden';
  }

  function closeModal(modalEl, force = false) {
    if (!modalEl) return;
    if (modalEl === el.detailModal && !force && activeModalMode === 'edit' && activeEditDirty) {
      if (!confirm('未保存の変更があります。破棄して閉じますか？')) return;
    }
    modalEl.classList.remove('is-open');
    if (modalEl === el.detailModal) {
      const host = document.getElementById('modalEmbedHost');
      if (host) host.innerHTML = '';
      if (el.modalToolbar) {
        el.modalToolbar.hidden = true;
        el.modalToolbar.innerHTML = '';
      }
      activeModalRecipeId = null;
      activeModalMode = 'view';
      activeEditDirty = false;
    }
    const anyOpen = [el.detailModal, el.importModal, el.gachaModal, el.syncModal].some((m) => m && m.classList.contains('is-open'));
    if (!anyOpen) document.body.style.overflow = '';
  }

  function openLightbox(src) {
    el.lightboxImg.src = src;
    el.photoLightbox.classList.add('is-open');
  }

  // ---------- Cloud Sync & Backup Modal ----------
  function openSyncModal() {
    el.syncStatusMsg.textContent = '';
    el.ghSyncStatus.textContent = '';
    el.ghOwnerInput.value = ghConfig.owner || '';
    el.ghRepoInput.value = ghConfig.repo || '';
    el.ghBranchInput.value = ghConfig.branch || 'main';
    el.ghTokenInput.value = ghConfig.token || '';

    el.syncStatsGrid.innerHTML = `
      <div class="sync-stat-card"><div class="sync-stat-num">${addedRecipes.length}</div><div class="sync-stat-label">追加レシピ</div></div>
      <div class="sync-stat-card"><div class="sync-stat-num">${Object.keys(customPatches).length}</div><div class="sync-stat-label">項目修正</div></div>
      <div class="sync-stat-card"><div class="sync-stat-num">${deletedIds.size}</div><div class="sync-stat-label">削除</div></div>
      <div class="sync-stat-card"><div class="sync-stat-num">${Object.keys(customNotes).length}</div><div class="sync-stat-label">編集メモ</div></div>
      <div class="sync-stat-card"><div class="sync-stat-num">${Object.keys(customFamily).length}</div><div class="sync-stat-label">家族の好み</div></div>
      <div class="sync-stat-card"><div class="sync-stat-num">${mealWorkspace.shopping.length}</div><div class="sync-stat-label">買い物項目</div></div>
    `;
    el.syncModal.classList.add('is-open');
    document.body.style.overflow = 'hidden';
  }

  function exportEditsJson() {
    const bundle = {
      version: 3,
      exported_at: new Date().toISOString(),
      notes: customNotes,
      family: customFamily,
      patches: customPatches,
      deletedIds: Array.from(deletedIds),
      favs: Array.from(favSet),
      covers: customCovers,
      hiddenCooked: hiddenCooked,
      addedRecipes: addedRecipes,
      mealWorkspace: mealWorkspace,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ouchi-recipe-edits-${todayIsoStr()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    el.syncStatusMsg.textContent = 'バックアップ JSON をダウンロードしました ✓';
  }

  function importEditsJson(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        if (Array.isArray(parsed.deletedIds)) {
          parsed.deletedIds.forEach((id) => {
            if (id) deletedIds.add(id);
          });
          RECIPES = RECIPES.filter((r) => !deletedIds.has(r.id));
          addedRecipes = addedRecipes.filter((r) => !deletedIds.has(r.id));
          for (const id of deletedIds) {
            favSet.delete(id);
            delete customPatches[id];
            delete customNotes[id];
            delete customFamily[id];
          }
          saveJson(LS_DELETED, Array.from(deletedIds));
          saveJson(LS_ADDED_RECIPES, addedRecipes);
          saveJson(LS_FAVS, Array.from(favSet));
        }
        if (Array.isArray(parsed.addedRecipes)) {
          const existingIds = new Set(RECIPES.map((x) => x.id));
          for (const nr of parsed.addedRecipes) {
            if (!nr || !nr.id || deletedIds.has(nr.id)) continue;
            if (!existingIds.has(nr.id)) {
              if (SYNC) SYNC.rebuildSearchIndex(nr);
              RECIPES.unshift(nr);
              addedRecipes.unshift(nr);
              existingIds.add(nr.id);
            }
          }
          saveJson(LS_ADDED_RECIPES, addedRecipes);
        }
        if (parsed.patches && typeof parsed.patches === 'object') {
          for (const [rid, patch] of Object.entries(parsed.patches)) {
            if (deletedIds.has(rid) || !patch || typeof patch !== 'object') continue;
            customPatches[rid] = Object.assign({}, customPatches[rid] || {}, patch);
            const target = RECIPES.find((x) => x.id === rid);
            if (target) applyPatchToRecipe(target, customPatches[rid]);
          }
          saveJson(LS_PATCHES, customPatches);
        }
        if (parsed.notes) {
          for (const [rid, txt] of Object.entries(parsed.notes)) {
            if (!deletedIds.has(rid)) customNotes[rid] = txt;
          }
          saveJson(LS_NOTES, customNotes);
        }
        if (parsed.family) {
          for (const [rid, fobj] of Object.entries(parsed.family)) {
            if (!deletedIds.has(rid)) customFamily[rid] = Object.assign({}, customFamily[rid] || {}, fobj);
          }
          saveJson(LS_FAMILY, customFamily);
        }
        if (Array.isArray(parsed.favs)) {
          parsed.favs.forEach((id) => { if (!deletedIds.has(id)) favSet.add(id); });
          saveJson(LS_FAVS, Array.from(favSet));
        }
        if (parsed.covers) { Object.assign(customCovers, parsed.covers); saveJson(LS_COVERS, customCovers); }
        if (parsed.hiddenCooked) { Object.assign(hiddenCooked, parsed.hiddenCooked); saveJson(LS_HIDDEN_COOKED, hiddenCooked); }
        if (parsed.mealWorkspace) {
          mealWorkspace = parsed.mealWorkspace;
          saveJson(LS_MEAL_WS, mealWorkspace);
        }
        markDirty();
        initMasthead();
        refreshAll(false);
        openSyncModal();
        el.syncStatusMsg.textContent = '編集データを読み込み・統合しました ✓';
      } catch {
        el.syncStatusMsg.textContent = 'JSON ファイルの形式が正しくありません。';
      }
    };
    reader.readAsText(file);
  }

  // ---------- Dinner Gacha ----------
  function rollDinnerGacha() {
    const pool = lastFiltered.length >= 6 ? lastFiltered : RECIPES;
    const pick = (arr) => arr.length ? arr[Math.floor(Math.random() * arr.length)] : null;
    const mains = pool.filter((r) => r.category === '主菜・肉料理' || r.category === '魚介・シーフード');
    const sides = pool.filter((r) => r.category === '副菜・サラダ・おつまみ');
    const carbs = pool.filter((r) => r.category === '鍋・スープ・汁物' || r.category === 'ご飯・丼・カレー' || r.category === '麺・パスタ');

    const chosen = [
      { role: '主菜（メイン）', recipe: pick(mains) || pick(pool) },
      { role: '副菜・サラダ', recipe: pick(sides) || pick(pool) },
      { role: '汁物・ご飯・麺', recipe: pick(carbs) || pick(pool) },
    ].filter((x) => x.recipe);

    el.gachaScopeNote.textContent = pool === lastFiltered && lastFiltered.length < RECIPES.length
      ? `現在の絞り込み結果（${lastFiltered.length}件）から提案`
      : `全${RECIPES.length.toLocaleString()}件のレシピから提案`;

    el.gachaGrid.innerHTML = chosen.map(({ role, recipe: r }) => {
      const img = getCardImage(r);
      const encAttr = img.encSrc ? `data-enc-src="${esc(img.encSrc)}"` : '';
      return `
        <div class="gacha-card" data-gacha-open="${esc(r.id)}">
          <div class="gacha-role">${esc(role)}</div>
          <img src="${esc(img.src)}" ${encAttr} alt="${esc(r.title)}" onerror="this.onerror=null;this.src='${esc(img.fallback)}';">
          <div class="gacha-body">
            <div class="gacha-title">${esc(r.title)}</div>
            <div style="font-size:0.74rem;color:var(--text-secondary);">${esc(r.site_label)} · ${esc((r.ingredients || []).slice(0, 3).join('・') || r.category)}</div>
          </div>
        </div>`;
    }).join('');
    hydrateEncryptedImages(el.gachaGrid);

    el.gachaGrid.querySelectorAll('[data-gacha-open]').forEach((card) => {
      card.addEventListener('click', () => { closeModal(el.gachaModal); openRecipeModal(card.dataset.gachaOpen); });
    });

    el.gachaModal.classList.add('is-open');
    document.body.style.overflow = 'hidden';
  }

  function toggleFav(id) {
    if (favSet.has(id)) favSet.delete(id);
    else favSet.add(id);
    saveJson(LS_FAVS, Array.from(favSet));
    markDirty();
    updateFavBadge();
    if (state.favOnly) {
      renderMainContent();
    } else {
      document.querySelectorAll(`[data-fav-id="${id}"]`).forEach((btn) => {
        const isFav = favSet.has(id);
        btn.classList.toggle('is-fav', isFav);
        btn.textContent = isFav ? '♥' : '♡';
      });
    }
  }

  function setView(v) {
    state.view = v;
    document.querySelectorAll('.view-btn').forEach((b) => {
      const active = b.dataset.view === v;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });
    state.visibleCount = state.pageSize;
    renderMainContent();
  }

  // ---------- Bind Main App Events ----------
  function bindAppEventsOnce() {
    if (appEventsBound) return;
    appEventsBound = true;

    if (el.btnLockNow) el.btnLockNow.addEventListener('click', lockApp);

    // Import Modal events
    if (el.btnOpenImport) el.btnOpenImport.addEventListener('click', () => openImportModal('paste'));
    if (el.importCloseBtn) el.importCloseBtn.addEventListener('click', () => closeModal(el.importModal));
    if (el.importModal) el.importModal.addEventListener('click', (e) => { if (e.target === el.importModal) closeModal(el.importModal); });
    if (el.tabKeepPaste) el.tabKeepPaste.addEventListener('click', () => setImportTab('paste'));
    if (el.tabSingleAdd) el.tabSingleAdd.addEventListener('click', () => setImportTab('single'));
    if (el.btnParseKeep) el.btnParseKeep.addEventListener('click', runKeepPastePreview);
    if (el.btnCommitImport) el.btnCommitImport.addEventListener('click', commitKeepPasteImport);
    if (el.importPaneSingle) {
      el.importPaneSingle.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!SYNC || !el.newTitle.value.trim()) return;
        const newRec = SYNC.buildSingleRecipe({
          title: el.newTitle.value.trim(),
          url: el.newUrl.value.trim(),
          ingredientsText: el.newIngredients.value.trim(),
          category: el.newCategory.value,
          date: el.newDate.value,
          meal: el.newMeal.value,
          memo: el.newMemo.value.trim(),
        });
        const existing = newRec.url ? RECIPES.find((x) => x.url && SYNC.canonicalizeUrl(x.url) === newRec.url) : null;
        addOrMergeRecipe(newRec, existing ? existing.id : null);
        el.importPaneSingle.reset();
        el.newDate.value = todayIsoStr();
        initMasthead();
        refreshAll(true);
        closeModal(el.importModal);
      });
    }

    // Quick GitHub Push & Sync Modal
    if (el.btnQuickPush) el.btnQuickPush.addEventListener('click', () => pushAllToGitHub(null, el.btnQuickPush));
    if (el.btnSyncModal) el.btnSyncModal.addEventListener('click', openSyncModal);
    if (el.syncCloseBtn) el.syncCloseBtn.addEventListener('click', () => closeModal(el.syncModal));
    if (el.syncModal) el.syncModal.addEventListener('click', (e) => { if (e.target === el.syncModal) closeModal(el.syncModal); });
    if (el.btnPushToGitHub) el.btnPushToGitHub.addEventListener('click', () => pushAllToGitHub(el.ghSyncStatus, el.btnPushToGitHub));
    if (el.btnSaveGhConfig) {
      el.btnSaveGhConfig.addEventListener('click', () => {
        ghConfig = {
          owner: el.ghOwnerInput.value.trim(),
          repo: el.ghRepoInput.value.trim(),
          branch: el.ghBranchInput.value.trim() || 'main',
          token: el.ghTokenInput.value.trim(),
        };
        saveJson(LS_GH_CFG, ghConfig);
        updateSyncIndicators();
        el.ghSyncStatus.style.color = 'var(--accent-kombu)';
        el.ghSyncStatus.textContent = 'GitHub 設定をこのブラウザに保存しました ✓';
      });
    }
    if (el.btnClearGhToken) {
      el.btnClearGhToken.addEventListener('click', () => {
        ghConfig.token = '';
        el.ghTokenInput.value = '';
        saveJson(LS_GH_CFG, ghConfig);
        updateSyncIndicators();
        el.ghSyncStatus.style.color = 'var(--text-secondary)';
        el.ghSyncStatus.textContent = 'トークンをこのブラウザから消去しました。';
      });
    }
    if (el.btnExportEdits) el.btnExportEdits.addEventListener('click', exportEditsJson);
    if (el.importEditsFile) {
      el.importEditsFile.addEventListener('change', (e) => {
        const f = e.target.files && e.target.files[0];
        if (f) importEditsJson(f);
        e.target.value = '';
      });
    }

    // Search & Filters
    let searchTimer = null;
    el.searchInput.addEventListener('input', () => {
      const val = el.searchInput.value;
      el.searchClearBtn.classList.toggle('is-visible', val.length > 0);
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { state.query = val; refreshAll(true); }, 90);
    });

    el.searchClearBtn.addEventListener('click', () => {
      el.searchInput.value = '';
      el.searchClearBtn.classList.remove('is-visible');
      state.query = '';
      refreshAll(true);
      el.searchInput.focus();
    });

    el.categoryStrip.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cat]');
      if (!btn) return;
      state.category = btn.dataset.cat;
      refreshAll(true);
    });

    el.sourceStrip.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-src]');
      if (!btn) return;
      state.sourceFilter = btn.dataset.src;
      refreshAll(true);
    });

    const handleIngClick = (e) => {
      const btn = e.target.closest('[data-ing]');
      if (!btn) return;
      const ing = btn.dataset.ing;
      if (state.selectedIngredients.has(ing)) state.selectedIngredients.delete(ing);
      else state.selectedIngredients.add(ing);
      refreshAll(true);
    };
    el.quickIngStrip.addEventListener('click', handleIngClick);
    el.fridgeGroups.addEventListener('click', handleIngClick);

    el.btnFridgeDrawer.addEventListener('click', () => {
      const open = el.fridgeDrawer.classList.toggle('is-open');
      el.btnFridgeDrawer.setAttribute('aria-expanded', String(open));
      el.btnFridgeDrawer.classList.toggle('is-active', open || state.selectedIngredients.size > 0);
    });

    el.btnCloseFridge.addEventListener('click', () => {
      el.fridgeDrawer.classList.remove('is-open');
      el.btnFridgeDrawer.setAttribute('aria-expanded', 'false');
      el.btnFridgeDrawer.classList.toggle('is-active', state.selectedIngredients.size > 0);
    });

    el.btnClearIngs.addEventListener('click', () => { state.selectedIngredients.clear(); refreshAll(true); });

    el.seasonSelect.addEventListener('change', () => {
      state.season = el.seasonSelect.value;
      el.seasonSelect.classList.toggle('has-value', Boolean(state.season));
      refreshAll(true);
    });

    el.familySelect.addEventListener('change', () => {
      state.family = el.familySelect.value;
      el.familySelect.classList.toggle('has-value', Boolean(state.family));
      refreshAll(true);
    });

    el.sortSelect.addEventListener('change', () => { state.sort = el.sortSelect.value; refreshAll(true); });

    el.btnFavToggle.addEventListener('click', () => {
      state.favOnly = !state.favOnly;
      if (state.view === 'memo') setView('cards');
      else refreshAll(true);
    });

    document.querySelectorAll('.view-btn').forEach((btn) => {
      btn.addEventListener('click', () => setView(btn.dataset.view));
    });

    el.btnLoadMore.addEventListener('click', () => {
      state.visibleCount += state.pageSize;
      renderMainContent();
    });

    // Delegated Card/List/Timeline/Memo clicks
    el.contentRoot.addEventListener('click', (e) => {
      const famBtn = e.target.closest('[data-fam-rid]');
      if (famBtn) { e.stopPropagation(); cycleFamilyVote(famBtn.dataset.famRid, famBtn.dataset.famMember); return; }

      const editBtn = e.target.closest('[data-edit-rid]');
      if (editBtn) {
        e.stopPropagation();
        const rid = editBtn.dataset.editRid;
        const box = el.contentRoot.querySelector(`[data-note-box="${rid}"]`);
        if (box) {
          const prev = box.querySelector('.card-recipe-preview');
          const ed = box.querySelector('.card-recipe-editor');
          const ta = box.querySelector('.card-recipe-textarea');
          const opening = ed.hidden;
          box.classList.toggle('is-editing', opening);
          prev.hidden = opening;
          ed.hidden = !opening;
          if (opening && ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
        }
        return;
      }

      const doneBtn = e.target.closest('[data-done-rid]');
      if (doneBtn) {
        e.stopPropagation();
        const rid = doneBtn.dataset.doneRid;
        const box = el.contentRoot.querySelector(`[data-note-box="${rid}"]`);
        if (box) {
          box.classList.remove('is-editing');
          box.querySelector('.card-recipe-preview').hidden = false;
          box.querySelector('.card-recipe-editor').hidden = true;
        }
        return;
      }

      if (e.target.closest('.card-recipe-editor')) return;

      const favBtn = e.target.closest('[data-fav-id]');
      if (favBtn) { e.stopPropagation(); toggleFav(favBtn.dataset.favId); return; }

      const ingBtn = e.target.closest('[data-card-ing]');
      if (ingBtn) {
        e.stopPropagation();
        const ing = ingBtn.dataset.cardIng;
        if (state.selectedIngredients.has(ing)) state.selectedIngredients.delete(ing);
        else state.selectedIngredients.add(ing);
        refreshAll(true);
        return;
      }

      const editFullBtn = e.target.closest('[data-edit-full-id]');
      if (editFullBtn) {
        e.stopPropagation();
        openRecipeModal(editFullBtn.dataset.editFullId, true);
        return;
      }

      if (e.target.closest('a[href]')) return;

      const openEl = e.target.closest('[data-open-id]');
      if (openEl) openRecipeModal(openEl.dataset.openId);
    });

    el.contentRoot.addEventListener('input', (e) => {
      const ta = e.target.closest('[data-textarea-rid]');
      if (!ta) return;
      saveRecipeText(ta.dataset.textareaRid, ta.value);
    });

    el.contentRoot.addEventListener('keydown', (e) => {
      const ta = e.target.closest('[data-textarea-rid]');
      if (!ta) return;
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        const box = el.contentRoot.querySelector(`[data-note-box="${ta.dataset.textareaRid}"]`);
        if (box) {
          box.classList.remove('is-editing');
          box.querySelector('.card-recipe-preview').hidden = false;
          box.querySelector('.card-recipe-editor').hidden = true;
        }
      }
    });

    if (el.modalToolbar) {
      el.modalToolbar.addEventListener('click', (e) => {
        const btn = e.target.closest('#modalEditToggleBtn');
        if (!btn || !activeModalRecipeId) return;
        if (activeModalMode === 'view') {
          openRecipeModal(activeModalRecipeId, true);
        } else {
          if (activeEditDirty && !confirm('未保存の変更があります。破棄して閲覧に戻りますか？')) return;
          openRecipeModal(activeModalRecipeId, false);
        }
      });
    }
    el.modalCloseBtn.addEventListener('click', () => closeModal(el.detailModal));
    el.detailModal.addEventListener('click', (e) => { if (e.target === el.detailModal) closeModal(el.detailModal); });

    el.btnDinnerGacha.addEventListener('click', rollDinnerGacha);
    el.btnRerollGacha.addEventListener('click', rollDinnerGacha);
    el.gachaCloseBtn.addEventListener('click', () => closeModal(el.gachaModal));
    el.gachaModal.addEventListener('click', (e) => { if (e.target === el.gachaModal) closeModal(el.gachaModal); });

    el.photoLightbox.addEventListener('click', () => el.photoLightbox.classList.remove('is-open'));

    document.addEventListener('keydown', (e) => {
      if (document.body.classList.contains('is-locked')) return;
      if (e.key === 'Escape') {
        if (el.photoLightbox.classList.contains('is-open')) el.photoLightbox.classList.remove('is-open');
        else if (el.detailModal.classList.contains('is-open')) closeModal(el.detailModal);
        else if (el.importModal.classList.contains('is-open')) closeModal(el.importModal);
        else if (el.gachaModal.classList.contains('is-open')) closeModal(el.gachaModal);
        else if (el.syncModal.classList.contains('is-open')) closeModal(el.syncModal);
      }
      if (e.key === '/' && document.activeElement !== el.searchInput && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
        e.preventDefault();
        el.searchInput.focus();
      }
    });

    window.addEventListener('scroll', () => {
      if (!document.body.classList.contains('is-locked')) {
        el.searchConsole.classList.toggle('is-stuck', window.scrollY > 70);
      }
    }, { passive: true });
  }

  function hydrateCloudAndLocalState(payload) {
    RECIPES = (payload.recipes || []).slice();
    META = payload.meta || { stats: {}, ingredient_groups: [], top_ingredients: [], family_members: [] };

    // Merge cloud-saved user_state (if any) with local state
    const us = payload.user_state || {};
    if (Array.isArray(us.favs)) {
      us.favs.forEach((id) => { if (!deletedIds.has(id)) favSet.add(id); });
    }
    if (us.covers) {
      customCovers = Object.assign({}, us.covers, customCovers);
    }
    if (us.hiddenCooked) {
      hiddenCooked = Object.assign({}, us.hiddenCooked, hiddenCooked);
    }
    if (us.mealWorkspace && !loadJson(LS_MEAL_WS, null)) {
      mealWorkspace = us.mealWorkspace;
    }

    // Re-apply locally added recipes not yet synced to cloud
    const existingIds = new Set(RECIPES.map((x) => x.id));
    for (const nr of addedRecipes) {
      if (!deletedIds.has(nr.id) && !existingIds.has(nr.id)) {
        RECIPES.unshift(nr);
        existingIds.add(nr.id);
      }
    }
    // Re-apply locally merged dates
    for (const [rid, patch] of Object.entries(mergedDatesMap)) {
      const t = RECIPES.find((x) => x.id === rid);
      if (t) {
        if (patch.cooked_dates) { t.cooked_dates = patch.cooked_dates; t.cook_count = t.cooked_dates.length; }
        if (patch.ingredients) t.ingredients = patch.ingredients;
        if (patch.raw_ingredients) t.raw_ingredients = patch.raw_ingredients;
        if (SYNC) SYNC.rebuildSearchIndex(t);
      }
    }
    // Re-apply full-field patches not yet synced to cloud
    for (const [rid, patch] of Object.entries(customPatches)) {
      if (deletedIds.has(rid)) continue;
      const t = RECIPES.find((x) => x.id === rid);
      if (t) applyPatchToRecipe(t, patch);
    }
    // Remove locally deleted recipes not yet synced to cloud
    if (deletedIds.size > 0) {
      RECIPES = RECIPES.filter((r) => !deletedIds.has(r.id));
      for (const id of deletedIds) {
        delete customCovers[id];
        delete hiddenCooked[id];
      }
    }
  }

  function enterApp(aesKey, cryptoParams, payload) {
    activeAesKey = aesKey;
    activeCryptoParams = cryptoParams;
    hydrateCloudAndLocalState(payload);

    bindAppEventsOnce();
    initMasthead();
    refreshAll(true);

    document.body.classList.remove('is-locked');
    if (el.lockScreen) el.lockScreen.hidden = true;
    if (el.appShell) el.appShell.hidden = false;
  }

  // ---------- Boot: Local Plain Mode vs Encrypted GitHub Pages Mode ----------
  if (window.RECIPE_BOOK_DATA) {
    isEncryptedMode = false;
    enterApp(null, null, window.RECIPE_BOOK_DATA);
    return;
  }

  el.lockEyeBtn.addEventListener('click', () => {
    el.lockPasswordInput.type = el.lockPasswordInput.type === 'password' ? 'text' : 'password';
  });

  async function handleUnlockAttempt(pw, saveRemember) {
    el.lockError.textContent = '';
    el.unlockSubmitBtn.disabled = true;
    el.unlockSubmitBtn.textContent = '復号しています...';

    try {
      const { aesKey, cryptoParams, payload } = await unlockWithPassword(pw);
      if (saveRemember) {
        try { localStorage.setItem(LS_REMEMBER_PW, pw); } catch {}
      }
      enterApp(aesKey, cryptoParams, payload);
    } catch (err) {
      if (err && err.message === 'BAD_PASSWORD') {
        el.lockError.textContent = 'パスワードが正しくありません。';
        el.lockCard.classList.remove('is-shake');
        void el.lockCard.offsetWidth;
        el.lockCard.classList.add('is-shake');
      } else {
        el.lockError.textContent = (err && err.message) ? err.message : '復号中にエラーが発生しました。';
      }
      try { localStorage.removeItem(LS_REMEMBER_PW); } catch {}
      el.lockPasswordInput.focus();
      el.lockPasswordInput.select();
    } finally {
      el.unlockSubmitBtn.disabled = false;
      el.unlockSubmitBtn.textContent = 'ロックを解除する';
    }
  }

  el.unlockForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const pw = el.lockPasswordInput.value;
    if (!pw) return;
    handleUnlockAttempt(pw, el.lockRememberCheck.checked);
  });

  (function autoBoot() {
    let saved = '';
    try { saved = localStorage.getItem(LS_REMEMBER_PW) || ''; } catch {}
    if (saved) {
      el.lockPasswordInput.value = saved;
      el.lockRememberCheck.checked = true;
      handleUnlockAttempt(saved, true);
    }
  })();
})();
