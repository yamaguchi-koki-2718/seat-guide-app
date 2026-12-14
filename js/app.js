/**
 * 座席案内Webアプリ メインコントローラ
 * - 全面フロアマップ（iPad 4:3画面を100%活用）
 * - 分離オーバーレイ引き出し（テンキー／カメラ／設定）＆確定時の自動収納
 * - カメラ引き出しを閉じた状態でも裏で多方向リアルタイムOCRを継続
 * - data/layout.json による全iPad同期
 */

(() => {
  const DRAFT_STORAGE_KEY = 'seat_guide_layout_draft_v3';
  const UI_PREFS_STORAGE_KEY = 'seat_guide_ui_prefs_v1';

  function readUiPrefs() {
    try {
      const raw = localStorage.getItem(UI_PREFS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  const savedPrefs = readUiPrefs();

  const state = {
    openDrawer: null, // null | 'numpad' | 'camera' | 'setup'
    setupTool: 'seat', // 'seat' | 'counter'
    layout: null,
    seats: {},
    isLocalDraft: false,

    showDebugControls:
      typeof savedPrefs.showDebugControls === 'boolean'
        ? savedPrefs.showDebugControls
        : Boolean(window.APP_CONFIG.UI.SHOW_DEBUG_CONTROLS_BY_DEFAULT),
    enableSound:
      typeof savedPrefs.enableSound === 'boolean'
        ? savedPrefs.enableSound
        : Boolean(window.APP_CONFIG.UI.ENABLE_SOUND_ON_CONFIRM),
    enableWakeLock:
      typeof savedPrefs.enableWakeLock === 'boolean'
        ? savedPrefs.enableWakeLock
        : Boolean(window.APP_CONFIG.UI.ENABLE_WAKE_LOCK),
    showCameraBeacon:
      typeof savedPrefs.showCameraBeacon === 'boolean'
        ? savedPrefs.showCameraBeacon
        : window.APP_CONFIG.UI.SHOW_CAMERA_BEZEL_BEACON !== false,

    inputBuffer: '',
    activeSeat: null,
    autoResetTimer: null,

    transform: { scale: 1, tx: 0, ty: 0 },
    activePointers: new Map(),
    isDragging: false,
    isPinching: false,
    dragStart: { x: 0, y: 0, tx: 0, ty: 0 },
    pinchStart: null,
    hasMovedDuringDrag: false,
  };

  let audioCtx = null;
  let wakeLockSentinel = null;

  const els = {
    appRoot: document.getElementById('app-root'),
    cameraBezelBeacon: document.getElementById('camera-bezel-beacon'),

    modeToggleBtn: document.getElementById('mode-toggle-btn'),
    iconSettings: document.getElementById('icon-settings'),
    iconSettingsClose: document.getElementById('icon-settings-close'),
    fullscreenBtn: document.getElementById('fullscreen-btn'),
    iconFsEnter: document.getElementById('icon-fs-enter'),
    iconFsExit: document.getElementById('icon-fs-exit'),
    syncBadge: document.getElementById('sync-badge'),
    helpBtn: document.getElementById('help-btn'),
    helpModal: document.getElementById('help-modal'),
    closeHelpModal: document.getElementById('close-help-modal'),
    closeHelpModalBtn: document.getElementById('close-help-modal-btn'),
    idleHintPill: document.getElementById('idle-hint-pill'),
    fullscreenHelpModal: document.getElementById('fullscreen-help-modal'),
    closeFullscreenModal: document.getElementById('close-fullscreen-modal'),

    mapViewport: document.getElementById('map-viewport'),
    mapStage: document.getElementById('map-stage'),
    floorMapSvg: document.getElementById('floor-map-svg'),
    guideSvg: document.getElementById('guide-svg'),
    markersLayer: document.getElementById('markers-layer'),
    activeSeatBanner: document.getElementById('active-seat-banner'),
    activeSeatNumber: document.getElementById('active-seat-number'),
    activeSeatSource: document.getElementById('active-seat-source'),
    clearSelectionBtn: document.getElementById('clear-selection-btn'),
    zoomInBtn: document.getElementById('zoom-in-btn'),
    zoomOutBtn: document.getElementById('zoom-out-btn'),
    zoomResetBtn: document.getElementById('zoom-reset-btn'),

    // 引き出しタブ＆本体
    drawerTabs: document.getElementById('drawer-tabs'),
    tabNumpad: document.getElementById('tab-numpad'),
    tabCamera: document.getElementById('tab-camera'),
    cameraLiveDot: document.getElementById('camera-live-dot'),
    drawerNumpad: document.getElementById('drawer-numpad'),
    drawerCamera: document.getElementById('drawer-camera'),
    drawerSetup: document.getElementById('drawer-setup'),
    closeDrawerBtns: Array.from(document.querySelectorAll('[data-close-drawer]')),

    // カメラ関連
    cameraDebugBar: document.getElementById('camera-debug-bar'),
    cameraVideo: document.getElementById('camera-video'),
    roiBox: document.getElementById('roi-box'),
    ocrStatusBadge: document.getElementById('ocr-status-badge'),
    ocrCandidateBadge: document.getElementById('ocr-candidate-badge'),
    cameraToggleBtn: document.getElementById('camera-toggle-btn'),
    debugToggleBtn: document.getElementById('debug-toggle-btn'),
    debugCanvasWrap: document.getElementById('debug-canvas-wrap'),
    debugCanvas: document.getElementById('ocr-debug-canvas'),
    testOrderInput: document.getElementById('test-order-input'),

    // テンキー関連
    digitSlots: [
      document.getElementById('digit-slot-0'),
      document.getElementById('digit-slot-1'),
      document.getElementById('digit-slot-2'),
    ],
    inputHint: document.getElementById('input-hint'),
    numpadButtons: Array.from(document.querySelectorAll('.numpad-btn[data-digit]')),
    clearBtn: document.getElementById('numpad-clear'),
    backspaceBtn: document.getElementById('numpad-backspace'),

    // 設定関連
    toggleDebugControls: document.getElementById('toggle-debug-controls'),
    toggleSoundConfirm: document.getElementById('toggle-sound-confirm'),
    toggleWakeLock: document.getElementById('toggle-wake-lock'),
    toggleCameraBeacon: document.getElementById('toggle-camera-beacon'),
    toolSeatBtn: document.getElementById('tool-seat-btn'),
    toolCounterBtn: document.getElementById('tool-counter-btn'),
    seatCountLabel: document.getElementById('seat-count-label'),
    layoutVersionLabel: document.getElementById('layout-version-label'),
    registeredSeatList: document.getElementById('registered-seat-list'),
    copyJsonBtn: document.getElementById('copy-json-btn'),
    downloadJsonBtn: document.getElementById('download-json-btn'),
    importJsonInput: document.getElementById('import-json-input'),
    syncRemoteBtn: document.getElementById('sync-remote-btn'),

    toast: document.getElementById('toast'),
  };

  let ocrEngine = null;
  let toastTimer = null;

  // =========================================================================
  // 初期化
  // =========================================================================
  async function init() {
    if (window.APP_CONFIG.OCR.MIRROR_PREVIEW) {
      els.cameraVideo.classList.add('mirrored');
    }
    applyRoiBoxStyle();
    applyDebugControlsVisibility();
    updateAutoCameraBeacon();

    els.toggleDebugControls.checked = state.showDebugControls;
    els.toggleSoundConfirm.checked = state.enableSound;
    els.toggleWakeLock.checked = state.enableWakeLock;
    els.toggleCameraBeacon.checked = state.showCameraBeacon;

    await loadLatestLayout(false);

    ocrEngine = new window.SeatOcrEngine({
      videoEl: els.cameraVideo,
      debugCanvasEl: els.debugCanvas,
      isRegisteredSeat: (seatId) => Boolean(state.seats[seatId]),
      onStatus: updateOcrStatus,
      onCandidate: updateOcrCandidate,
      onConfirm: (seatId, source) => confirmSeat(seatId, source),
    });

    bindEvents();
    updateNumpadUI();
    updateFullscreenIcon();

    if (state.enableWakeLock) {
      requestWakeLock();
    }

    if (window.APP_CONFIG.OCR.AUTO_START_CAMERA) {
      ocrEngine.start();
    } else {
      updateOcrStatus('カメラ停止中', 'idle');
      syncCameraToggleButton(false);
      if (window.APP_CONFIG.OCR.WARMUP_WORKER_ON_IDLE) {
        setTimeout(() => ocrEngine.warmup(), 600);
      }
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        if (ocrEngine && ocrEngine.isRunning) {
          ocrEngine.stop();
          syncCameraToggleButton(false);
        }
        if (state.openDrawer === 'camera') {
          setOpenDrawer(null);
        }
      } else if (document.visibilityState === 'visible') {
        if (!state.isLocalDraft) {
          loadLatestLayout(false);
        }
        if (state.enableWakeLock) {
          requestWakeLock();
        }
      }
    });

    if (screen.orientation && typeof screen.orientation.addEventListener === 'function') {
      screen.orientation.addEventListener('change', updateAutoCameraBeacon);
    }
    window.addEventListener('orientationchange', updateAutoCameraBeacon);

    window.addEventListener('resize', () => {
      updateAutoCameraBeacon();
      syncMapStageSize();
      if (state.activeSeat) {
        focusOnSeat(state.activeSeat, false);
      } else {
        resetMapTransform(false);
      }
    });
  }

  // =========================================================================
  // レイアウト取得（全iPad同期）
  // =========================================================================
  async function loadLatestLayout(forceRemote = false) {
    let remoteLayout = null;
    try {
      const url = `${window.APP_CONFIG.LAYOUT_JSON_PATH}?t=${Date.now()}`;
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) remoteLayout = await res.json();
    } catch (e) {
      console.warn('layout.json fetch fallback:', e);
    }

    const baseLayout = remoteLayout || deepClone(window.DEFAULT_LAYOUT_DATA);

    if (forceRemote) {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      state.layout = baseLayout;
      state.isLocalDraft = false;
    } else {
      const draft = readLocalDraft();
      if (draft && draft.baseVersion === baseLayout.version && draft.layout) {
        state.layout = draft.layout;
        state.isLocalDraft = true;
      } else {
        if (draft) localStorage.removeItem(DRAFT_STORAGE_KEY);
        state.layout = baseLayout;
        state.isLocalDraft = false;
      }
    }

    els.syncBadge.classList.toggle('hidden', !state.isLocalDraft);
    renderLayoutAndMap();
  }

  function readLocalDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveLocalDraft() {
    state.isLocalDraft = true;
    els.syncBadge.classList.remove('hidden');
    try {
      localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({ baseVersion: state.layout.version, layout: state.layout })
      );
    } catch (e) {
      console.warn('local draft save failed:', e);
    }
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function renderLayoutAndMap() {
    if (!state.layout) return;
    state.seats = window.FloorMapRenderer.render(els.floorMapSvg, state.layout);
    syncMapStageSize();
    renderMarkersAndGuide();
    renderSetupList();
  }

  // =========================================================================
  // 引き出し開閉管理（テンキー / カメラ / 設定）
  // =========================================================================
  function syncCameraToggleButton(running) {
    if (!els.cameraToggleBtn) return;
    els.cameraToggleBtn.textContent = running ? 'カメラOFF' : 'カメラON';
    els.cameraToggleBtn.classList.toggle('is-active', running);
  }

  function setOpenDrawer(name) {
    const next = state.openDrawer === name ? null : name;
    state.openDrawer = next;

    const isSetup = next === 'setup';
    els.appRoot.classList.toggle('mode-setup', isSetup);

    els.drawerNumpad.classList.toggle('is-open', next === 'numpad');
    els.drawerCamera.classList.toggle('is-open', next === 'camera');
    els.drawerSetup.classList.toggle('is-open', isSetup);

    els.tabNumpad.classList.toggle('is-open', next === 'numpad');
    els.tabCamera.classList.toggle('is-open', next === 'camera');
    els.drawerTabs.classList.toggle('hidden', isSetup);

    els.iconSettings.classList.toggle('hidden', isSetup);
    els.iconSettingsClose.classList.toggle('hidden', !isSetup);

    // バッテリー・発熱対策：カメラ引き出しを開いている間だけカメラをONにする
    if (ocrEngine) {
      if (next === 'camera') {
        ocrEngine.start();
        syncCameraToggleButton(true);
      } else if (ocrEngine.isRunning) {
        ocrEngine.stop();
        syncCameraToggleButton(false);
      }
    }

    // テンキーを開いたときは常に前回の入力履歴をリセットしてまっさらな状態にする
    if (next === 'numpad') {
      state.inputBuffer = '';
      updateNumpadUI();
    }

    if (isSetup) {
      clearActiveSeat();
      resetMapTransform(true);
    }
    updateAutoCameraBeacon();
    updateIdleHintVisibility();
    renderMarkersAndGuide();
    renderSetupList();
  }

  function closeAllDrawers() {
    if (state.openDrawer !== null) {
      setOpenDrawer(null);
    }
  }

  // =========================================================================
  // イベント登録
  // =========================================================================
  function bindEvents() {
    window.addEventListener('pointerdown', unlockAudioContext, { once: true, passive: true });

    els.tabNumpad.addEventListener('click', () => setOpenDrawer('numpad'));
    els.tabCamera.addEventListener('click', () => setOpenDrawer('camera'));
    els.modeToggleBtn.addEventListener('click', () => setOpenDrawer('setup'));
    els.closeDrawerBtns.forEach((btn) => btn.addEventListener('click', closeAllDrawers));

    // 使い方ガイドモーダル
    const closeHelp = () => els.helpModal.classList.add('hidden');
    els.helpBtn.addEventListener('click', () => els.helpModal.classList.remove('hidden'));
    els.closeHelpModal.addEventListener('click', closeHelp);
    els.closeHelpModalBtn.addEventListener('click', closeHelp);
    els.helpModal.addEventListener('click', (e) => {
      if (e.target === els.helpModal) closeHelp();
    });

    // 全画面
    els.fullscreenBtn.addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', updateFullscreenIcon);
    document.addEventListener('webkitfullscreenchange', updateFullscreenIcon);
    els.closeFullscreenModal.addEventListener('click', () => {
      els.fullscreenHelpModal.classList.add('hidden');
    });

    // テンキー
    els.numpadButtons.forEach((btn) => {
      btn.addEventListener('click', () => handleDigitInput(btn.dataset.digit));
    });
    els.clearBtn.addEventListener('click', clearInputAndSelection);
    els.backspaceBtn.addEventListener('click', handleBackspace);

    window.addEventListener('keydown', (e) => {
      if (state.openDrawer === 'setup') return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
      if (e.key >= '0' && e.key <= '9') {
        handleDigitInput(e.key);
      } else if (e.key === 'Backspace') {
        handleBackspace();
      } else if (e.key === 'Escape') {
        clearInputAndSelection();
      }
    });

    els.clearSelectionBtn.addEventListener('click', clearActiveSeat);
    els.zoomInBtn.addEventListener('click', () => zoomBy(1.3));
    els.zoomOutBtn.addEventListener('click', () => zoomBy(1 / 1.3));
    els.zoomResetBtn.addEventListener('click', () => resetMapTransform(true));

    // デバッグ・カメラ操作
    els.cameraToggleBtn.addEventListener('click', () => {
      if (ocrEngine.isRunning) {
        ocrEngine.stop();
        els.cameraToggleBtn.textContent = 'カメラON';
        els.cameraToggleBtn.classList.remove('is-active');
      } else {
        ocrEngine.start();
        els.cameraToggleBtn.textContent = 'カメラOFF';
        els.cameraToggleBtn.classList.add('is-active');
      }
    });

    els.debugToggleBtn.addEventListener('click', () => {
      const pre = window.APP_CONFIG.OCR.PREPROCESS;
      pre.SHOW_DEBUG_CANVAS = !pre.SHOW_DEBUG_CANVAS;
      els.debugCanvasWrap.classList.toggle('hidden', !pre.SHOW_DEBUG_CANVAS);
      els.debugToggleBtn.classList.toggle('is-active', pre.SHOW_DEBUG_CANVAS);
    });

    els.testOrderInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const img = new Image();
      img.onload = async () => {
        await ocrEngine.recognizeStaticImage(img);
        URL.revokeObjectURL(img.src);
      };
      img.src = URL.createObjectURL(file);
      e.target.value = '';
    });

    // マップ操作（ドラッグ・2本指ピンチイン／アウト）
    els.mapViewport.addEventListener('pointerdown', onMapPointerDown);
    window.addEventListener('pointermove', onMapPointerMove);
    window.addEventListener('pointerup', onMapPointerUp);
    window.addEventListener('pointercancel', onMapPointerUp);
    // iPad Safariのページ全体ピンチズームを抑止
    els.mapViewport.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
    els.mapViewport.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });
    els.mapViewport.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15);
      },
      { passive: false }
    );

    // 設定パネル（端末ごとの設定を localStorage に永続化）
    const saveUiPrefs = () => {
      try {
        localStorage.setItem(
          UI_PREFS_STORAGE_KEY,
          JSON.stringify({
            showDebugControls: state.showDebugControls,
            enableSound: state.enableSound,
            enableWakeLock: state.enableWakeLock,
            showCameraBeacon: state.showCameraBeacon,
          })
        );
      } catch (e) {
        console.warn('UI prefs save failed:', e);
      }
    };

    els.toggleDebugControls.addEventListener('change', () => {
      state.showDebugControls = els.toggleDebugControls.checked;
      saveUiPrefs();
      applyDebugControlsVisibility();
    });

    els.toggleSoundConfirm.addEventListener('change', () => {
      state.enableSound = els.toggleSoundConfirm.checked;
      saveUiPrefs();
      if (state.enableSound) unlockAudioContext();
    });

    els.toggleWakeLock.addEventListener('change', () => {
      state.enableWakeLock = els.toggleWakeLock.checked;
      saveUiPrefs();
      if (state.enableWakeLock) {
        requestWakeLock();
      } else {
        releaseWakeLock();
      }
    });

    els.toggleCameraBeacon.addEventListener('change', () => {
      state.showCameraBeacon = els.toggleCameraBeacon.checked;
      saveUiPrefs();
      updateAutoCameraBeacon();
    });

    els.toolSeatBtn.addEventListener('click', () => setSetupTool('seat'));
    els.toolCounterBtn.addEventListener('click', () => setSetupTool('counter'));

    els.copyJsonBtn.addEventListener('click', copyLayoutJson);
    els.downloadJsonBtn.addEventListener('click', downloadLayoutJson);
    els.importJsonInput.addEventListener('change', handleImportJson);
    els.syncRemoteBtn.addEventListener('click', async () => {
      await loadLatestLayout(true);
      clearActiveSeat();
      showToast('公開中の最新 layout.json に同期しました', 'info');
    });
  }

  // =========================================================================
  // Safari対応 全画面表示
  // =========================================================================
  function isFullscreenActive() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function updateFullscreenIcon() {
    const isStandalone =
      window.navigator.standalone === true ||
      window.matchMedia('(display-mode: standalone)').matches;
    if (isStandalone) {
      els.fullscreenBtn.classList.add('hidden');
      return;
    }
    els.fullscreenBtn.classList.remove('hidden');
    const active = isFullscreenActive();
    els.iconFsEnter.classList.toggle('hidden', active);
    els.iconFsExit.classList.toggle('hidden', !active);
  }

  async function toggleFullscreen() {
    const docEl = document.documentElement;
    if (isFullscreenActive()) {
      try {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      } catch {
        // ignore
      }
      return;
    }

    try {
      if (docEl.requestFullscreen) {
        await docEl.requestFullscreen();
        return;
      }
      if (docEl.webkitRequestFullscreen) {
        docEl.webkitRequestFullscreen();
        return;
      }
    } catch (err) {
      console.warn('Fullscreen API failed:', err);
    }

    els.fullscreenHelpModal.classList.remove('hidden');
  }

  // =========================================================================
  // カメラ方向強調・デバッグ表示切替
  // =========================================================================
  function applyDebugControlsVisibility() {
    els.cameraDebugBar.classList.toggle('hidden', !state.showDebugControls);
    if (!state.showDebugControls) {
      window.APP_CONFIG.OCR.PREPROCESS.SHOW_DEBUG_CANVAS = false;
      els.debugCanvasWrap.classList.add('hidden');
      els.debugToggleBtn.classList.remove('is-active');
    }
  }

  /**
   * iPad（第10世代以降・長辺フロントカメラ）の現在向きからカメラ位置を自動特定
   * - 通常横向き (90°): 上辺中央 (top)
   * - 逆さ横向き (270° / -90°): 下辺中央 (bottom)
   * - 通常縦向き (0°): 右辺中央 (right) ※PC等横長画面は top
   * - 逆さ縦向き (180°): 左辺中央 (left)
   */
  function detectIpad10CameraPosition() {
    const invert = Boolean(window.APP_CONFIG.UI.INVERT_AUTO_CAMERA_ORIENTATION);
    let angle = null;

    if (screen.orientation && typeof screen.orientation.angle === 'number') {
      angle = ((screen.orientation.angle % 360) + 360) % 360;
    } else if (typeof window.orientation === 'number') {
      angle = ((window.orientation % 360) + 360) % 360;
    }

    if (angle === 90) {
      return invert ? 'bottom' : 'top';
    }
    if (angle === 270) {
      return invert ? 'top' : 'bottom';
    }
    if (angle === 180) {
      return 'left';
    }
    // angle === 0 または未取得時：縦長なら右辺、横長（デスクトップ等）なら上辺
    return window.innerHeight > window.innerWidth ? 'right' : 'top';
  }

  function updateAutoCameraBeacon() {
    if (!state.showCameraBeacon || state.openDrawer !== 'camera') {
      applyCameraBezelPosition('none');
      return;
    }
    applyCameraBezelPosition(detectIpad10CameraPosition());
  }

  function applyCameraBezelPosition(pos) {
    els.cameraBezelBeacon.className = `camera-bezel-beacon pos-${pos}`;
    const arrows = els.cameraBezelBeacon.querySelectorAll('.beacon-arrow');
    const labelEl = els.cameraBezelBeacon.querySelector('.beacon-label');
    const textEl = els.cameraBezelBeacon.querySelector('.beacon-text');

    if (pos === 'top') {
      arrows.forEach((a) => (a.textContent = '▲'));
      if (labelEl) labelEl.textContent = 'フロントカメラ';
      if (textEl) textEl.textContent = 'この向きでまっすぐかざす';
    } else if (pos === 'bottom') {
      arrows.forEach((a) => (a.textContent = '▼'));
      if (labelEl) labelEl.textContent = 'フロントカメラ';
      if (textEl) textEl.textContent = 'この向きでまっすぐかざす';
    } else if (pos === 'left') {
      arrows.forEach((a) => (a.textContent = '◀'));
      if (labelEl) labelEl.textContent = 'カメラ';
      if (textEl) textEl.textContent = '';
    } else if (pos === 'right') {
      arrows.forEach((a) => (a.textContent = '▶'));
      if (labelEl) labelEl.textContent = 'カメラ';
      if (textEl) textEl.textContent = '';
    }
  }

  function setSetupTool(tool) {
    state.setupTool = tool;
    els.toolSeatBtn.classList.toggle('is-active', tool === 'seat');
    els.toolCounterBtn.classList.toggle('is-active', tool === 'counter');
  }

  // =========================================================================
  // テンキー入力（1桁目・確定済み状態は1・2のみ、3桁目で即確定）
  // =========================================================================
  function handleDigitInput(digit) {
    if (state.openDrawer === 'setup') return;
    if (state.inputBuffer.length === 0 || state.inputBuffer.length >= 3) {
      if (digit !== '1' && digit !== '2') return;
      state.inputBuffer = '';
    }

    state.inputBuffer += digit;
    updateNumpadUI();

    if (state.inputBuffer.length === 3) {
      confirmSeat(state.inputBuffer, 'numpad');
    }
  }

  function handleBackspace() {
    if (state.inputBuffer.length > 0) {
      state.inputBuffer = state.inputBuffer.slice(0, -1);
      updateNumpadUI();
    }
  }

  function clearInputAndSelection() {
    state.inputBuffer = '';
    updateNumpadUI();
    clearActiveSeat();
  }

  function updateNumpadUI() {
    const len = state.inputBuffer.length;
    els.digitSlots.forEach((slot, idx) => {
      const char = state.inputBuffer[idx] || '';
      slot.textContent = char;
      slot.classList.toggle('filled', Boolean(char));
      slot.classList.toggle('current', idx === len);
    });

    const restrictToOneTwo = len === 0 || len >= 3;
    els.numpadButtons.forEach((btn) => {
      const d = btn.dataset.digit;
      btn.disabled = restrictToOneTwo && d !== '1' && d !== '2';
    });

    if (len === 0) {
      els.inputHint.textContent = '1桁目は「1」または「2」をタップ';
    } else if (len === 1) {
      els.inputHint.textContent = '残り2桁（3桁目で即確定）';
    } else if (len === 2) {
      els.inputHint.textContent = 'あと1桁タップで自動確定';
    } else {
      els.inputHint.textContent = '確定済み（次の番号は「1」または「2」から入力）';
    }
  }

  // =========================================================================
  // 座席確定処理（確定時に引き出しを自動で閉じる）
  // =========================================================================
  function confirmSeat(seatId, source) {
    const num = Number(seatId);
    const min = window.APP_CONFIG.SEAT_NUMBER_MIN;
    const max = window.APP_CONFIG.SEAT_NUMBER_MAX;

    if (!Number.isInteger(num) || num < min || num > max) {
      showToast(`座席番号は ${min}〜${max} のみ有効です`, 'error');
      state.inputBuffer = '';
      updateNumpadUI();
      return;
    }

    if (!state.seats[seatId]) {
      showToast(`座席番号 ${seatId} は未登録です`, 'error');
      setTimeout(() => {
        if (state.inputBuffer === seatId) {
          state.inputBuffer = '';
          updateNumpadUI();
        }
      }, 650);
      return;
    }

    state.activeSeat = seatId;
    state.inputBuffer = seatId;
    updateNumpadUI();

    els.activeSeatNumber.textContent = `${seatId}番`;
    els.activeSeatSource.textContent = source === 'ocr' ? 'カメラ認識' : 'テンキー';
    els.activeSeatBanner.classList.remove('hidden');

    if (state.enableSound) {
      playConfirmBeep();
    }

    // スキャン完了（または確定）時にカメラを即停止し、引き出しを閉じてマップを全面表示
    if (ocrEngine && ocrEngine.isRunning) {
      ocrEngine.stop();
      syncCameraToggleButton(false);
    }
    if (window.APP_CONFIG.UI.AUTO_CLOSE_DRAWER_ON_CONFIRM && state.openDrawer !== 'setup') {
      closeAllDrawers();
    }

    updateIdleHintVisibility();
    renderMarkersAndGuide();
    focusOnSeat(seatId, true);

    const autoResetSec = window.APP_CONFIG.MAP_ZOOM.AUTO_RESET_SECONDS;
    if (state.autoResetTimer) clearTimeout(state.autoResetTimer);
    if (autoResetSec > 0) {
      state.autoResetTimer = setTimeout(clearActiveSeat, autoResetSec * 1000);
    }
  }

  function clearActiveSeat() {
    state.activeSeat = null;
    state.inputBuffer = '';
    updateNumpadUI();
    if (state.autoResetTimer) {
      clearTimeout(state.autoResetTimer);
      state.autoResetTimer = null;
    }
    els.activeSeatBanner.classList.add('hidden');
    updateIdleHintVisibility();
    renderMarkersAndGuide();
    resetMapTransform(true);
  }

  function updateIdleHintVisibility() {
    if (!els.idleHintPill) return;
    const hide = Boolean(state.activeSeat || state.openDrawer !== null);
    els.idleHintPill.classList.toggle('hidden', hide);
  }

  // =========================================================================
  // フロアマップ表示・ガイド・パン＆ズーム
  // =========================================================================
  function syncMapStageSize() {
    if (!state.layout) return;
    const vpRect = els.mapViewport.getBoundingClientRect();
    const imgW = state.layout.viewBox.width;
    const imgH = state.layout.viewBox.height;
    if (!vpRect.width || !vpRect.height) return;

    const imgRatio = imgW / imgH;
    const vpRatio = vpRect.width / vpRect.height;

    let stageW, stageH;
    if (vpRatio > imgRatio) {
      stageH = vpRect.height;
      stageW = stageH * imgRatio;
    } else {
      stageW = vpRect.width;
      stageH = stageW / imgRatio;
    }

    els.mapStage.style.width = `${stageW}px`;
    els.mapStage.style.height = `${stageH}px`;
    els.mapStage.style.left = `${(vpRect.width - stageW) / 2}px`;
    els.mapStage.style.top = `${(vpRect.height - stageH) / 2}px`;
  }

  function renderMarkersAndGuide() {
    els.markersLayer.innerHTML = '';
    els.guideSvg.innerHTML = '';
    if (!state.layout) return;

    const counter = state.layout.counter;
    const isSetup = state.openDrawer === 'setup';

    // 設定モードのみ現在地ドットを表示（運用時はマップ上の★位置からガイド線が出る）
    if (isSetup && counter) {
      const counterPin = document.createElement('div');
      counterPin.className = 'map-pin counter-pin';
      counterPin.style.left = `${counter.x}%`;
      counterPin.style.top = `${counter.y}%`;
      counterPin.innerHTML = `<span class="counter-dot"></span>`;
      els.markersLayer.appendChild(counterPin);
    }

    if (isSetup) {
      Object.entries(state.seats).forEach(([seatId, pos]) => {
        const pin = document.createElement('button');
        pin.type = 'button';
        pin.className = 'map-pin setup-seat-pin';
        pin.style.left = `${pos.x}%`;
        pin.style.top = `${pos.y}%`;
        pin.textContent = seatId;
        pin.title = `座席 ${seatId}（クリックで編集・削除）`;
        pin.addEventListener('click', (e) => {
          e.stopPropagation();
          editOrDeleteSeatPin(seatId);
        });
        els.markersLayer.appendChild(pin);
      });
      return;
    }

    if (state.activeSeat && state.seats[state.activeSeat]) {
      const target = state.seats[state.activeSeat];

      if (counter) {
        const svgNS = 'http://www.w3.org/2000/svg';
        const defs = document.createElementNS(svgNS, 'defs');
        const marker = document.createElementNS(svgNS, 'marker');
        marker.setAttribute('id', 'guide-arrow');
        marker.setAttribute('viewBox', '0 0 10 10');
        marker.setAttribute('refX', '7');
        marker.setAttribute('refY', '5');
        marker.setAttribute('markerWidth', '6');
        marker.setAttribute('markerHeight', '6');
        marker.setAttribute('orient', 'auto-start-reverse');

        const arrowPath = document.createElementNS(svgNS, 'path');
        arrowPath.setAttribute('d', 'M 0 1 L 10 5 L 0 9 z');
        arrowPath.setAttribute('fill', '#da291c');
        marker.appendChild(arrowPath);
        defs.appendChild(marker);
        els.guideSvg.appendChild(defs);

        const bgLine = document.createElementNS(svgNS, 'line');
        bgLine.setAttribute('x1', `${counter.x}%`);
        bgLine.setAttribute('y1', `${counter.y}%`);
        bgLine.setAttribute('x2', `${target.x}%`);
        bgLine.setAttribute('y2', `${target.y}%`);
        bgLine.setAttribute('class', 'guide-line-outline');
        els.guideSvg.appendChild(bgLine);

        const line = document.createElementNS(svgNS, 'line');
        line.setAttribute('x1', `${counter.x}%`);
        line.setAttribute('y1', `${counter.y}%`);
        line.setAttribute('x2', `${target.x}%`);
        line.setAttribute('y2', `${target.y}%`);
        line.setAttribute('class', 'guide-line-main');
        line.setAttribute('marker-end', 'url(#guide-arrow)');
        els.guideSvg.appendChild(line);
      }

      const activePin = document.createElement('div');
      activePin.className = 'map-pin active-seat-pin';
      activePin.style.left = `${target.x}%`;
      activePin.style.top = `${target.y}%`;
      activePin.innerHTML = `
        <span class="pulse-ring ring-1"></span>
        <span class="pulse-ring ring-2"></span>
        <span class="active-seat-core">${state.activeSeat}</span>
      `;
      els.markersLayer.appendChild(activePin);
    }
  }

  function applyTransform(animate = true) {
    const { scale, tx, ty } = state.transform;
    const ms = animate ? window.APP_CONFIG.MAP_ZOOM.TRANSITION_MS : 0;
    els.mapStage.style.transition = ms ? `transform ${ms}ms cubic-bezier(0.22, 1, 0.36, 1)` : 'none';
    els.mapStage.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
  }

  function resetMapTransform(animate = true) {
    state.transform = { scale: 1, tx: 0, ty: 0 };
    applyTransform(animate);
  }

  function focusOnSeat(seatId, animate = true) {
    const pos = state.seats[seatId];
    if (!pos) return;
    const stageW = els.mapStage.offsetWidth;
    const stageH = els.mapStage.offsetHeight;
    if (!stageW || !stageH) return;

    const scale = window.APP_CONFIG.MAP_ZOOM.FOCUS_SCALE;
    const offsetX = (0.5 - pos.x / 100) * stageW * scale;
    const offsetY = (0.5 - pos.y / 100) * stageH * scale;

    state.transform = clampTransform({ scale, tx: offsetX, ty: offsetY });
    applyTransform(animate);
  }

  function zoomBy(factor) {
    const { MIN_SCALE, MAX_SCALE } = window.APP_CONFIG.MAP_ZOOM;
    const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, state.transform.scale * factor));
    const ratio = nextScale / state.transform.scale;
    state.transform = clampTransform({
      scale: nextScale,
      tx: state.transform.tx * ratio,
      ty: state.transform.ty * ratio,
    });
    applyTransform(true);
  }

  function clampTransform({ scale, tx, ty }) {
    const vpW = els.mapViewport.clientWidth;
    const vpH = els.mapViewport.clientHeight;
    const stageW = els.mapStage.offsetWidth * scale;
    const stageH = els.mapStage.offsetHeight * scale;
    const maxTx = Math.max(0, (stageW - vpW) / 2 + 30);
    const maxTy = Math.max(0, (stageH - vpH) / 2 + 30);
    return {
      scale,
      tx: scale <= 1 ? 0 : Math.max(-maxTx, Math.min(maxTx, tx)),
      ty: scale <= 1 ? 0 : Math.max(-maxTy, Math.min(maxTy, ty)),
    };
  }

  // =========================================================================
  // マップ操作（1本指ドラッグ・2本指ピンチイン／アウト・設定モードクリック）
  // =========================================================================
  function getPinchMetrics() {
    const pts = Array.from(state.activePointers.values());
    const p1 = pts[0];
    const p2 = pts[1];
    return {
      dist: Math.hypot(p2.x - p1.x, p2.y - p1.y),
      cx: (p1.x + p2.x) / 2,
      cy: (p1.y + p2.y) / 2,
    };
  }

  function beginPinch() {
    const { dist, cx, cy } = getPinchMetrics();
    state.isPinching = true;
    state.isDragging = false;
    state.hasMovedDuringDrag = true;
    state.pinchStart = {
      dist: Math.max(10, dist),
      cx,
      cy,
      transform: { ...state.transform },
    };
  }

  function onMapPointerDown(e) {
    if (
      e.target.closest('.map-pin') ||
      e.target.closest('.map-controls') ||
      e.target.closest('.map-top-actions') ||
      e.target.closest('.active-seat-banner')
    ) {
      return;
    }

    state.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (state.activePointers.size === 1) {
      state.isDragging = true;
      state.isPinching = false;
      state.hasMovedDuringDrag = false;
      state.dragStart = {
        x: e.clientX,
        y: e.clientY,
        tx: state.transform.tx,
        ty: state.transform.ty,
      };
    } else if (state.activePointers.size === 2) {
      beginPinch();
    }
  }

  function onMapPointerMove(e) {
    if (!state.activePointers.has(e.pointerId)) return;
    state.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (state.isPinching && state.activePointers.size >= 2 && state.pinchStart) {
      const { dist, cx, cy } = getPinchMetrics();
      const { MIN_SCALE, MAX_SCALE } = window.APP_CONFIG.MAP_ZOOM;
      const base = state.pinchStart.transform;
      const nextScale = Math.min(
        MAX_SCALE,
        Math.max(MIN_SCALE, base.scale * (dist / state.pinchStart.dist))
      );
      const ratio = nextScale / base.scale;

      const vpRect = els.mapViewport.getBoundingClientRect();
      const vpCenterX = vpRect.left + vpRect.width / 2;
      const vpCenterY = vpRect.top + vpRect.height / 2;
      const rx0 = state.pinchStart.cx - vpCenterX;
      const ry0 = state.pinchStart.cy - vpCenterY;
      const rx1 = cx - vpCenterX;
      const ry1 = cy - vpCenterY;

      state.transform = clampTransform({
        scale: nextScale,
        tx: rx1 - (rx0 - base.tx) * ratio,
        ty: ry1 - (ry0 - base.ty) * ratio,
      });
      applyTransform(false);
      return;
    }

    if (!state.isDragging || state.activePointers.size !== 1) return;
    const dx = e.clientX - state.dragStart.x;
    const dy = e.clientY - state.dragStart.y;
    if (Math.hypot(dx, dy) > 5) state.hasMovedDuringDrag = true;
    if (state.transform.scale > 1 && state.hasMovedDuringDrag) {
      state.transform = clampTransform({
        scale: state.transform.scale,
        tx: state.dragStart.tx + dx,
        ty: state.dragStart.ty + dy,
      });
      applyTransform(false);
    }
  }

  function onMapPointerUp(e) {
    if (!state.activePointers.has(e.pointerId)) return;
    state.activePointers.delete(e.pointerId);

    if (state.activePointers.size >= 2) {
      beginPinch();
      return;
    }

    if (state.activePointers.size === 1) {
      const remaining = Array.from(state.activePointers.values())[0];
      state.isPinching = false;
      state.pinchStart = null;
      state.isDragging = true;
      state.hasMovedDuringDrag = true;
      state.dragStart = {
        x: remaining.x,
        y: remaining.y,
        tx: state.transform.tx,
        ty: state.transform.ty,
      };
      return;
    }

    const wasTap = !state.hasMovedDuringDrag && e.type === 'pointerup';
    state.isDragging = false;
    state.isPinching = false;
    state.pinchStart = null;

    if (wasTap) {
      if (state.openDrawer === 'setup') {
        handleSetupMapClick(e);
      } else if (state.openDrawer === 'numpad' || state.openDrawer === 'camera') {
        // マップの空き部分をタップしたら引き出しを閉じる
        closeAllDrawers();
      }
    }
  }

  function handleSetupMapClick(e) {
    const rect = els.mapStage.getBoundingClientRect();
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;
    if (xPct < 0 || xPct > 100 || yPct < 0 || yPct > 100) return;

    const x = Math.round(xPct * 100) / 100;
    const y = Math.round(yPct * 100) / 100;

    if (state.setupTool === 'counter') {
      state.layout.counter = { ...(state.layout.counter || {}), x, y };
      saveLocalDraft();
      renderLayoutAndMap();
      showToast(`現在地を (${x}%, ${y}%) に更新しました`, 'info');
      return;
    }

    const input = prompt('登録する座席番号（100〜299の3桁整数）:');
    if (input === null) return;
    const trimmed = input.trim();
    const num = Number(trimmed);
    const min = window.APP_CONFIG.SEAT_NUMBER_MIN;
    const max = window.APP_CONFIG.SEAT_NUMBER_MAX;
    if (!/^\d{3}$/.test(trimmed) || num < min || num > max) {
      alert(`${min}〜${max} の3桁整数を入力してください。`);
      return;
    }

    if (!state.layout.customSeats) state.layout.customSeats = {};
    state.layout.customSeats[trimmed] = { x, y };
    saveLocalDraft();
    renderLayoutAndMap();
    showToast(`座席 ${trimmed} の座標を更新しました`, 'info');
  }

  function editOrDeleteSeatPin(seatId) {
    const action = prompt(
      `座席 ${seatId} の編集\n・番号を変更する場合：新しい番号（100〜299）\n・削除する場合：空欄のまま OK`,
      seatId
    );
    if (action === null) return;
    const trimmed = action.trim();
    if (!state.layout.customSeats) state.layout.customSeats = {};

    if (trimmed === '') {
      state.layout.customSeats[seatId] = null;
      saveLocalDraft();
      renderLayoutAndMap();
      showToast(`座席 ${seatId} を削除しました`, 'info');
      return;
    }

    const num = Number(trimmed);
    if (!/^\d{3}$/.test(trimmed) || num < 100 || num > 299) {
      alert('100〜299 の3桁整数を入力してください。');
      return;
    }

    const pos = state.seats[seatId];
    state.layout.customSeats[seatId] = null;
    state.layout.customSeats[trimmed] = pos;
    saveLocalDraft();
    renderLayoutAndMap();
    showToast(`座席 ${seatId} を ${trimmed} に変更しました`, 'info');
  }

  // =========================================================================
  // 設定パネル（一覧・JSON出力）
  // =========================================================================
  function renderSetupList() {
    if (!state.layout) return;
    const keys = Object.keys(state.seats).sort((a, b) => Number(a) - Number(b));
    els.seatCountLabel.textContent = `${keys.length} 席`;
    els.layoutVersionLabel.textContent = state.layout.version || '-';

    els.registeredSeatList.innerHTML = '';
    keys.forEach((seatId) => {
      const pos = state.seats[seatId];
      const li = document.createElement('li');
      li.className = 'seat-list-item';
      li.innerHTML = `
        <span class="seat-list-num">${seatId}番</span>
        <span class="seat-list-coord">${pos.x}%, ${pos.y}%</span>
        <button type="button" class="seat-delete-btn">削除</button>
      `;
      li.querySelector('.seat-delete-btn').addEventListener('click', () => {
        if (!state.layout.customSeats) state.layout.customSeats = {};
        state.layout.customSeats[seatId] = null;
        saveLocalDraft();
        renderLayoutAndMap();
        showToast(`座席 ${seatId} を削除しました`, 'info');
      });
      els.registeredSeatList.appendChild(li);
    });
  }

  function buildExportLayoutJson() {
    const out = deepClone(state.layout);
    const now = new Date();
    const stamp = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    out.version = stamp;
    out.updatedAt = stamp.slice(0, 10).replace(/\./g, '-');
    return JSON.stringify(out, null, 2);
  }

  async function copyLayoutJson() {
    const json = buildExportLayoutJson();
    try {
      await navigator.clipboard.writeText(json);
      showToast('layout.json をコピーしました', 'info');
    } catch {
      prompt('data/layout.json に貼り付けてください:', json);
    }
  }

  function downloadLayoutJson() {
    const json = buildExportLayoutJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'layout.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('layout.json をダウンロードしました', 'info');
  }

  function handleImportJson(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !parsed.viewBox || !parsed.tables) throw new Error('Invalid');
        state.layout = parsed;
        saveLocalDraft();
        renderLayoutAndMap();
        showToast('layout.json を読み込みました', 'info');
      } catch {
        alert('layout.json の形式が正しくありません。');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  // =========================================================================
  // 効果音（Web Audio API）・画面スリープ防止（Wake Lock API）
  // =========================================================================
  function unlockAudioContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) {
      audioCtx = new AudioCtx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }

  function playConfirmBeep() {
    try {
      unlockAudioContext();
      if (!audioCtx) return;
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1174.66, now);
      osc.frequency.setValueAtTime(1567.98, now + 0.065);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.18);
    } catch (e) {
      console.warn('Audio beep failed:', e);
    }
  }

  async function requestWakeLock() {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try {
      if (wakeLockSentinel && !wakeLockSentinel.released) return;
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockSentinel.addEventListener('release', () => {
        wakeLockSentinel = null;
      });
    } catch (e) {
      console.warn('Wake Lock request failed:', e);
    }
  }

  async function releaseWakeLock() {
    if (wakeLockSentinel) {
      try {
        await wakeLockSentinel.release();
      } catch {
        // ignore
      }
      wakeLockSentinel = null;
    }
  }

  // =========================================================================
  // UI ヘルパー
  // =========================================================================
  function applyRoiBoxStyle() {
    const roi = window.APP_CONFIG.OCR.ROI;
    els.roiBox.style.left = `${roi.x * 100}%`;
    els.roiBox.style.top = `${roi.y * 100}%`;
    els.roiBox.style.width = `${roi.width * 100}%`;
    els.roiBox.style.height = `${roi.height * 100}%`;
  }

  function updateOcrStatus(text, type) {
    els.ocrStatusBadge.textContent = text;
    els.ocrStatusBadge.dataset.status = type || 'idle';
    els.cameraLiveDot.dataset.status = type || 'idle';
  }

  function updateOcrCandidate(seatId, count) {
    if (!seatId) {
      els.ocrCandidateBadge.classList.add('hidden');
      return;
    }
    const required = window.APP_CONFIG.OCR.REQUIRED_CONSECUTIVE_FRAMES;
    els.ocrCandidateBadge.textContent = `候補 ${seatId} (${count}/${required})`;
    els.ocrCandidateBadge.classList.remove('hidden');
  }

  function showToast(message, type = 'info') {
    els.toast.textContent = message;
    els.toast.dataset.type = type;
    els.toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2600);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
