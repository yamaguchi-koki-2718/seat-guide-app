/**
 * リアルタイム OCR エンジン（オンデマンド本気スキャン仕様／正位置専用）
 *
 * カメラ起動中（数秒間）のみ全力処理する4つの高精度最適化:
 * 1. 高解像度入力（1080p）＋960px解析＋ピンボケ／手ブレ自動スキップ
 * 2. 二値化画像から「横に並んだ特大3桁の黒文字塊」を自動切り抜きして単一行モード(PSM 7)で優先認識
 * 3. adaptive（影に強い）で未検出時は同一フレームを otsu（均一・薄印字に強い）で2段階リトライ
 * 4. カメラOFFのまま裏でワーカーを事前ウォームアップ（warmup）して起動待ちゼロ化
 */

class SeatOcrEngine {
  constructor({ videoEl, debugCanvasEl, isRegisteredSeat, onStatus, onCandidate, onConfirm }) {
    this.videoEl = videoEl;
    this.debugCanvasEl = debugCanvasEl;
    this.isRegisteredSeat = isRegisteredSeat;
    this.onStatus = onStatus || (() => {});
    this.onCandidate = onCandidate || (() => {});
    this.onConfirm = onConfirm || (() => {});

    this.workCanvas = document.createElement('canvas');
    this.workCtx = this.workCanvas.getContext('2d', { willReadFrequently: true });

    this.cropCanvas = document.createElement('canvas');
    this.cropCtx = this.cropCanvas.getContext('2d');

    // Safari でカメラ引き出しの開閉アニメーション中も映像デコードが止まらない専用動画要素
    this.captureVideo = document.createElement('video');
    this.captureVideo.setAttribute('playsinline', '');
    this.captureVideo.playsInline = true;
    this.captureVideo.muted = true;
    this.captureVideo.autoplay = true;
    this.captureVideo.setAttribute('aria-hidden', 'true');
    Object.assign(this.captureVideo.style, {
      position: 'fixed',
      left: '0px',
      top: '0px',
      width: '2px',
      height: '2px',
      opacity: '0.01',
      pointerEvents: 'none',
      zIndex: '-1',
    });
    document.body.appendChild(this.captureVideo);

    this.stream = null;
    this.worker = null;
    this.workerPromise = null;
    this.currentPsm = null;
    this.isRunning = false;
    this.isProcessing = false;
    this.timerId = null;
    this.sessionId = 0;

    this.recentMatches = [];
    this.cooldownUntil = 0;
    this.blurSkipCount = 0;
  }

  /**
   * カメラを起動せず、裏で Tesseract ワーカーのみ事前準備する
   */
  async warmup() {
    try {
      await this.ensureWorker(false);
    } catch (err) {
      console.warn('OCR warmup skipped:', err);
    }
  }

  async start() {
    if (this.isRunning) return;
    const cfg = window.APP_CONFIG.OCR;
    const mySession = ++this.sessionId;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.onStatus('カメラ非対応（HTTPSまたはlocalhostで開いてください）', 'error');
      return;
    }

    let acquiredStream = null;
    try {
      this.onStatus('カメラ起動中...', 'loading');
      acquiredStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: cfg.CAMERA_FACING_MODE },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });

      // 起動待ち中に stop() された場合は取得したストリームを即座に解放する
      if (mySession !== this.sessionId) {
        acquiredStream.getTracks().forEach((t) => t.stop());
        return;
      }

      this.stream = acquiredStream;
      this.videoEl.srcObject = this.stream;
      this.captureVideo.srcObject = this.stream;
      await Promise.allSettled([this.videoEl.play(), this.captureVideo.play()]);
      if (mySession !== this.sessionId) return;
    } catch (err) {
      if (acquiredStream) {
        acquiredStream.getTracks().forEach((t) => t.stop());
      }
      if (mySession !== this.sessionId) return;
      console.error('Camera start failed:', err);
      const msg =
        err.name === 'NotAllowedError'
          ? 'カメラ許可が必要です（テンキーは利用可能）'
          : 'カメラ未接続（テンキーは利用可能）';
      this.onStatus(msg, 'error');
      return;
    }

    this.isRunning = true;
    this.blurSkipCount = 0;

    try {
      await this.ensureWorker(true);
      if (!this.isRunning || mySession !== this.sessionId) return;
      this.onStatus('スキャン中（まっすぐ上向きにかざす）', 'ready');
      this.scheduleNextTick();
    } catch (err) {
      if (mySession !== this.sessionId) return;
      console.error('OCR worker init failed:', err);
      this.onStatus('OCRエンジンの読み込みに失敗しました', 'error');
    }
  }

  stop() {
    this.sessionId += 1;
    this.isRunning = false;
    this.isProcessing = false;
    if (this.timerId) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.videoEl.srcObject = null;
    this.captureVideo.srcObject = null;
    this.resetConsecutive();
    this.onStatus('カメラ停止中', 'idle');
  }

  resetConsecutive() {
    this.recentMatches = [];
    this.onCandidate(null, 0);
  }

  async ensureWorker(showStatus = true) {
    if (this.worker) return this.worker;
    if (this.workerPromise) return this.workerPromise;

    if (typeof window.Tesseract === 'undefined') {
      throw new Error('Tesseract.js が読み込まれていません');
    }

    if (showStatus) {
      this.onStatus('OCRエンジン準備中...', 'loading');
    }

    this.workerPromise = (async () => {
      const worker = await window.Tesseract.createWorker('eng');
      const defaultPsm = window.APP_CONFIG.OCR.TESSERACT_PSM || '11';
      await worker.setParameters({
        tessedit_char_whitelist: '0123456789',
        tessedit_pageseg_mode: defaultPsm,
        // 背景や手ブレのノイズを誤学習して精度が落ちるのを防ぐ
        classify_enable_learning: '0',
        classify_enable_adaptive_matcher: '0',
      });
      this.currentPsm = defaultPsm;
      this.worker = worker;
      return worker;
    })();

    try {
      return await this.workerPromise;
    } finally {
      this.workerPromise = null;
    }
  }

  async setWorkerPsm(psm) {
    if (!this.worker || this.currentPsm === psm) return;
    await this.worker.setParameters({ tessedit_pageseg_mode: psm });
    this.currentPsm = psm;
  }

  scheduleNextTick() {
    if (!this.isRunning) return;
    this.timerId = setTimeout(async () => {
      await this.processVideoFrame();
      this.scheduleNextTick();
    }, window.APP_CONFIG.OCR.INTERVAL_MS);
  }

  async processVideoFrame() {
    if (!this.isRunning || this.isProcessing) return;
    if (Date.now() < this.cooldownUntil) return;

    const srcVideo =
      this.captureVideo && this.captureVideo.readyState >= 2 && this.captureVideo.videoWidth
        ? this.captureVideo
        : this.videoEl;

    if (!srcVideo || srcVideo.readyState < 2 || !srcVideo.videoWidth) return;
    if (srcVideo.paused) {
      srcVideo.play().catch(() => {});
    }

    this.isProcessing = true;
    try {
      const cfg = window.APP_CONFIG.OCR;
      const pre = cfg.PREPROCESS;
      const vw = srcVideo.videoWidth;
      const vh = srcVideo.videoHeight;

      const sx = Math.floor(vw * cfg.ROI.x);
      const sy = Math.floor(vh * cfg.ROI.y);
      const sw = Math.floor(vw * cfg.ROI.width);
      const sh = Math.floor(vh * cfg.ROI.height);

      // 1次パス：影・斜め照明に強い adaptive 二値化
      const pass1 = this.preprocessSource(srcVideo, sx, sy, sw, sh, {
        method: pre.BINARIZE_METHOD || 'adaptive',
        contrast: pre.CONTRAST || 1.45,
        checkSharpness: true,
      });

      // ピンボケ・激しい手ブレのフレームはスキップ（3回連続スキップ時は安全のため強制解析）
      const minSharpness = pre.MIN_SHARPNESS_SCORE || 0;
      if (minSharpness > 0 && pass1.sharpness < minSharpness && this.blurSkipCount < 3) {
        this.blurSkipCount += 1;
        this.drawDebugCanvas(pass1.canvas, null);
        return;
      }
      this.blurSkipCount = 0;

      const frameSession = this.sessionId;
      const isAborted = () => !this.isRunning || frameSession !== this.sessionId;

      let res = await this.recognizeWithCropPriority(pass1, isAborted);
      if (isAborted()) return;
      if (res.matchedSeat) {
        this.drawDebugCanvas(pass1.canvas, res.bbox);
        this.handleFrameMatch(res);
        return;
      }

      // 2次パス：均一照明・薄印字に強い大津の二値化(otsu)で同一フレームをリトライ
      if (!isAborted() && pre.ENABLE_DUAL_PASS_OTSU && (pre.BINARIZE_METHOD || 'adaptive') === 'adaptive') {
        const pass2 = this.preprocessSource(srcVideo, sx, sy, sw, sh, {
          method: 'otsu',
          contrast: (pre.CONTRAST || 1.45) + 0.15,
          checkSharpness: false,
        });
        res = await this.recognizeWithCropPriority(pass2, isAborted);
        if (isAborted()) return;
        if (res.matchedSeat) {
          this.drawDebugCanvas(pass2.canvas, res.bbox);
          this.handleFrameMatch(res);
          return;
        }
      }

      this.drawDebugCanvas(pass1.canvas, null);
      this.handleFrameMatch(null);
    } catch (err) {
      console.warn('OCR frame error:', err);
    } finally {
      this.isProcessing = false;
    }
  }

  async recognizeStaticImage(imgEl) {
    try {
      await this.ensureWorker(true);
      this.onStatus('テスト画像を解析中...', 'loading');
      const pre = window.APP_CONFIG.OCR.PREPROCESS;

      const pass1 = this.preprocessSource(imgEl, 0, 0, imgEl.naturalWidth, imgEl.naturalHeight, {
        method: pre.BINARIZE_METHOD || 'adaptive',
        contrast: pre.CONTRAST || 1.45,
        checkSharpness: false,
      });
      let res = await this.recognizeWithCropPriority(pass1);

      if (!res.matchedSeat && pre.ENABLE_DUAL_PASS_OTSU) {
        const pass2 = this.preprocessSource(imgEl, 0, 0, imgEl.naturalWidth, imgEl.naturalHeight, {
          method: 'otsu',
          contrast: (pre.CONTRAST || 1.45) + 0.15,
          checkSharpness: false,
        });
        const res2 = await this.recognizeWithCropPriority(pass2);
        if (res2.matchedSeat) res = res2;
      }

      this.drawDebugCanvas(pass1.canvas, res.matchedSeat ? res.bbox : null);

      if (res.matchedSeat) {
        this.onStatus(
          `テスト認識成功: ${res.matchedSeat}番 (信頼度 ${Math.round(res.confidence)}%)`,
          'confirmed'
        );
        this.onConfirm(res.matchedSeat, 'ocr');
        return res;
      }

      this.onStatus(`テスト認識: 該当なし（読取: "${res.rawText || '-'}"）`, 'ready');
      return res;
    } catch (err) {
      console.error('Static image OCR failed:', err);
      this.onStatus('テスト画像の解析に失敗しました', 'error');
      return { matchedSeat: null, rawText: '', confidence: 0 };
    }
  }

  /**
   * 1. 特大3桁の数字ブロブを自動切り抜きし、単一行モード(PSM 7)で優先認識
   * 2. 取れない場合のみ、ROI全体(PSM 11)でフォールバック認識
   */
  async recognizeWithCropPriority({ canvas, binary, width, height }, isAborted = null) {
    const cfg = window.APP_CONFIG.OCR;
    const pre = cfg.PREPROCESS;

    if (pre.ENABLE_DIGIT_CROP_PSM7 && binary) {
      const candidateBoxes = this.findThreeDigitGroups(binary, width, height);
      for (const box of candidateBoxes.slice(0, 2)) {
        if (isAborted && isAborted()) return { matchedSeat: null, rawText: '', confidence: 0, heightRatio: 0, bbox: null };
        const pad = Math.max(12, Math.round(box.height * 0.32));
        const cx0 = Math.max(0, box.x0 - pad);
        const cy0 = Math.max(0, box.y0 - pad);
        const cx1 = Math.min(width, box.x1 + pad);
        const cy1 = Math.min(height, box.y1 + pad);
        const cw = cx1 - cx0;
        const ch = cy1 - cy0;
        if (cw < 20 || ch < 16) continue;

        this.cropCanvas.width = cw + 24;
        this.cropCanvas.height = ch + 24;
        this.cropCtx.fillStyle = '#ffffff';
        this.cropCtx.fillRect(0, 0, this.cropCanvas.width, this.cropCanvas.height);
        this.cropCtx.drawImage(canvas, cx0, cy0, cw, ch, 12, 12, cw, ch);

        await this.setWorkerPsm('7');
        const { data } = await this.worker.recognize(this.cropCanvas);
        const digits = (data.text || '').replace(/[^0-9]/g, '');
        const conf = typeof data.confidence === 'number' ? data.confidence : 0;

        if (digits.length === 3 && conf >= cfg.MIN_CONFIDENCE && this.isValidSeatCandidate(digits)) {
          const minSide = Math.min(width, height);
          return {
            matchedSeat: digits,
            rawText: digits,
            confidence: conf,
            heightRatio: minSide > 0 ? box.height / minSide : 0,
            bbox: { x0: box.x0, y0: box.y0, x1: box.x1, y1: box.y1 },
          };
        }
      }
    }

    await this.setWorkerPsm(cfg.TESSERACT_PSM || '11');
    return this.recognizeCanvasOnly(canvas);
  }

  /**
   * 二値化画像（黒=0, 白=255）から「横に並んだ特大3桁数字」の矩形候補を抽出
   */
  findThreeDigitGroups(bin, w, h) {
    const minSide = Math.min(w, h);
    const minH = minSide * (window.APP_CONFIG.OCR.MIN_DIGIT_HEIGHT_RATIO || 0.05);
    const maxH = minSide * 0.62;
    const visited = new Uint8Array(w * h);
    const blobs = [];

    // 高速スキャン用の整数スタック（最大ピクセル数制限で安全）
    const stack = [];

    for (let y = 2; y < h - 2; y += 2) {
      const row = y * w;
      for (let x = 2; x < w - 2; x += 2) {
        const startIdx = row + x;
        if (bin[startIdx] !== 0 || visited[startIdx]) continue;

        let minX = x, maxX = x, minY = y, maxY = y, area = 0;
        visited[startIdx] = 1;
        stack.push(startIdx);

        while (stack.length > 0) {
          const idx = stack.pop();
          const py = (idx / w) | 0;
          const px = idx - py * w;
          area += 1;
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;

          if (px > 0 && bin[idx - 1] === 0 && !visited[idx - 1]) {
            visited[idx - 1] = 1;
            stack.push(idx - 1);
          }
          if (px < w - 1 && bin[idx + 1] === 0 && !visited[idx + 1]) {
            visited[idx + 1] = 1;
            stack.push(idx + 1);
          }
          if (py > 0 && bin[idx - w] === 0 && !visited[idx - w]) {
            visited[idx - w] = 1;
            stack.push(idx - w);
          }
          if (py < h - 1 && bin[idx + w] === 0 && !visited[idx + w]) {
            visited[idx + w] = 1;
            stack.push(idx + w);
          }
        }

        const bw = maxX - minX + 1;
        const bh = maxY - minY + 1;
        if (bh < minH || bh > maxH) continue;
        const aspect = bw / bh;
        if (aspect < 0.14 || aspect > 1.3) continue;
        const fill = area / (bw * bh);
        if (fill < 0.14 || fill > 0.92) continue;

        blobs.push({
          x0: minX,
          y0: minY,
          x1: maxX,
          y1: maxY,
          width: bw,
          height: bh,
          cy: (minY + maxY) / 2,
        });
      }
    }

    if (blobs.length < 3) return [];
    blobs.sort((a, b) => a.x0 - b.x0);

    const groups = [];
    for (let i = 0; i < blobs.length - 2; i++) {
      const b0 = blobs[i];
      for (let j = i + 1; j < blobs.length - 1; j++) {
        const b1 = blobs[j];
        const gap01 = b1.x0 - b0.x1;
        if (gap01 < -b0.height * 0.15 || gap01 > b0.height * 0.9) continue;
        if (Math.abs(b1.cy - b0.cy) > b0.height * 0.35) continue;
        if (Math.abs(b1.height - b0.height) > b0.height * 0.35) continue;

        for (let k = j + 1; k < blobs.length; k++) {
          const b2 = blobs[k];
          const gap12 = b2.x0 - b1.x1;
          if (gap12 < -b1.height * 0.15 || gap12 > b1.height * 0.9) continue;
          if (Math.abs(b2.cy - b0.cy) > b0.height * 0.35) continue;
          if (Math.abs(b2.height - b0.height) > b0.height * 0.35) continue;

          const avgH = (b0.height + b1.height + b2.height) / 3;
          groups.push({
            x0: Math.min(b0.x0, b1.x0, b2.x0),
            y0: Math.min(b0.y0, b1.y0, b2.y0),
            x1: Math.max(b0.x1, b1.x1, b2.x1),
            y1: Math.max(b0.y1, b1.y1, b2.y1),
            height: avgH,
          });
        }
      }
    }

    // 最も大きい3桁数字グループ（TABLE番号）を先頭に並べる
    groups.sort((a, b) => b.height - a.height);
    return groups;
  }

  drawDebugCanvas(canvas, bbox) {
    const pre = window.APP_CONFIG.OCR.PREPROCESS;
    if (!this.debugCanvasEl || !pre.SHOW_DEBUG_CANVAS) return;
    this.debugCanvasEl.width = canvas.width;
    this.debugCanvasEl.height = canvas.height;
    const dCtx = this.debugCanvasEl.getContext('2d');
    dCtx.drawImage(canvas, 0, 0);
    if (bbox) {
      dCtx.strokeStyle = '#22c55e';
      dCtx.lineWidth = Math.max(3, Math.round(canvas.width / 180));
      dCtx.strokeRect(bbox.x0, bbox.y0, bbox.x1 - bbox.x0, bbox.y1 - bbox.y0);
    }
  }

  /**
   * Canvas 前処理（正位置0°専用）
   */
  preprocessSource(sourceEl, sx, sy, sw, sh, opts = {}) {
    const pre = window.APP_CONFIG.OCR.PREPROCESS;
    const maxSide = pre.MAX_SIDE_PX || 960;
    const scaleFactor = Math.min(1.5, maxSide / Math.max(sw, sh));
    const cw = Math.max(1, Math.round(sw * scaleFactor));
    const ch = Math.max(1, Math.round(sh * scaleFactor));

    this.workCanvas.width = cw;
    this.workCanvas.height = ch;
    this.workCtx.drawImage(sourceEl, sx, sy, sw, sh, 0, 0, cw, ch);

    const imgData = this.workCtx.getImageData(0, 0, cw, ch);
    const data = imgData.data;
    const total = cw * ch;
    const gray = new Uint8Array(total);
    const contrast = opts.contrast || pre.CONTRAST || 1.45;

    for (let i = 0, p = 0; p < total; i += 4, p++) {
      let g = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      g = (g - 128) * contrast + 128;
      if (g < 0) g = 0;
      else if (g > 255) g = 255;
      gray[p] = g;
    }

    // 中央領域の隣接差分平均でピンボケ／手ブレを高速判定
    const sharpness = opts.checkSharpness ? this.computeCenterSharpness(gray, cw, ch) : 999;

    // 軽い3x3ボックス平滑化
    let srcGray = gray;
    if (pre.SMOOTH_BEFORE_BINARIZE) {
      const smoothed = new Uint8Array(total);
      for (let y = 0; y < ch; y++) {
        const y0 = y > 0 ? y - 1 : 0;
        const y2 = y < ch - 1 ? y + 1 : ch - 1;
        for (let x = 0; x < cw; x++) {
          const x0 = x > 0 ? x - 1 : 0;
          const x2 = x < cw - 1 ? x + 1 : cw - 1;
          const sum =
            gray[y0 * cw + x0] + gray[y0 * cw + x] + gray[y0 * cw + x2] +
            gray[y * cw + x0]  + gray[y * cw + x]  + gray[y * cw + x2] +
            gray[y2 * cw + x0] + gray[y2 * cw + x] + gray[y2 * cw + x2];
          smoothed[y * cw + x] = (sum / 9) | 0;
        }
      }
      srcGray = smoothed;
    }

    if (pre.BINARIZE) {
      const method = opts.method || pre.BINARIZE_METHOD || 'adaptive';
      if (method === 'adaptive') {
        this.applyAdaptiveThreshold(srcGray, cw, ch, pre.ADAPTIVE_RADIUS || 34, pre.ADAPTIVE_OFFSET || 14);
      } else {
        const threshold =
          method === 'otsu' ? this.computeOtsuThreshold(srcGray) : (pre.FIXED_THRESHOLD || 135);
        for (let p = 0; p < total; p++) {
          srcGray[p] = srcGray[p] >= threshold ? 255 : 0;
        }
      }

      if (pre.FILL_THERMAL_GAPS) {
        this.fillHorizontalWhiteGaps(srcGray, cw, ch);
      }
    }

    for (let i = 0, p = 0; p < total; i += 4, p++) {
      let v = srcGray[p];
      if (pre.INVERT) v = 255 - v;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }

    this.workCtx.putImageData(imgData, 0, 0);
    return {
      canvas: this.workCanvas,
      binary: pre.BINARIZE ? srcGray : null,
      width: cw,
      height: ch,
      sharpness,
    };
  }

  computeCenterSharpness(gray, w, h) {
    const xStart = Math.floor(w * 0.2);
    const xEnd = Math.floor(w * 0.8);
    const yStart = Math.floor(h * 0.2);
    const yEnd = Math.floor(h * 0.8);
    let sum = 0;
    let count = 0;
    for (let y = yStart; y < yEnd; y += 3) {
      const row = y * w;
      for (let x = xStart; x < xEnd - 1; x += 3) {
        sum += Math.abs(gray[row + x] - gray[row + x + 1]);
        count += 1;
      }
    }
    return count > 0 ? sum / count : 0;
  }

  /**
   * サーマルプリンタ拡大文字特有の「縦方向の1〜2pxの白スジ」を黒で補完
   */
  fillHorizontalWhiteGaps(bin, w, h) {
    const copy = new Uint8Array(bin);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 2; x < w - 2; x++) {
        if (copy[row + x] === 255) {
          const leftBlack = copy[row + x - 1] === 0 || copy[row + x - 2] === 0;
          const rightBlack = copy[row + x + 1] === 0 || copy[row + x + 2] === 0;
          if (leftBlack && rightBlack) {
            bin[row + x] = 0;
          }
        }
      }
    }
  }

  /**
   * 積分画像（Integral Image）を用いた高速な局所適応的二値化
   */
  applyAdaptiveThreshold(gray, w, h, radius, offset) {
    const integral = new Int32Array((w + 1) * (h + 1));
    const stride = w + 1;

    for (let y = 1; y <= h; y++) {
      let rowSum = 0;
      const srcRow = (y - 1) * w;
      const curRow = y * stride;
      const prevRow = (y - 1) * stride;
      for (let x = 1; x <= w; x++) {
        rowSum += gray[srcRow + (x - 1)];
        integral[curRow + x] = integral[prevRow + x] + rowSum;
      }
    }

    for (let y = 0; y < h; y++) {
      const y1 = Math.max(0, y - radius);
      const y2 = Math.min(h - 1, y + radius);
      const rowOffset = y * w;
      for (let x = 0; x < w; x++) {
        const x1 = Math.max(0, x - radius);
        const x2 = Math.min(w - 1, x + radius);
        const count = (x2 - x1 + 1) * (y2 - y1 + 1);
        const sum =
          integral[(y2 + 1) * stride + (x2 + 1)] -
          integral[y1 * stride + (x2 + 1)] -
          integral[(y2 + 1) * stride + x1] +
          integral[y1 * stride + x1];
        const localMean = sum / count;
        gray[rowOffset + x] = gray[rowOffset + x] < localMean - offset ? 0 : 255;
      }
    }
  }

  computeOtsuThreshold(grayValues) {
    const histogram = new Int32Array(256);
    for (let i = 0; i < grayValues.length; i++) histogram[grayValues[i]]++;

    const total = grayValues.length;
    let sum = 0;
    for (let t = 0; t < 256; t++) sum += t * histogram[t];

    let sumB = 0;
    let wB = 0;
    let maxVariance = 0;
    let threshold = 128;

    for (let t = 0; t < 256; t++) {
      wB += histogram[t];
      if (wB === 0) continue;
      const wF = total - wB;
      if (wF === 0) break;

      sumB += t * histogram[t];
      const mB = sumB / wB;
      const mF = (sum - sumB) / wF;
      const variance = wB * wF * (mB - mF) * (mB - mF);
      if (variance > maxVariance) {
        maxVariance = variance;
        threshold = t;
      }
    }
    return threshold;
  }

  isValidSeatCandidate(str) {
    if (!/^[12]\d{2}$/.test(str)) return false;
    const num = Number(str);
    return (
      Number.isInteger(num) &&
      num >= window.APP_CONFIG.SEAT_NUMBER_MIN &&
      num <= window.APP_CONFIG.SEAT_NUMBER_MAX &&
      this.isRegisteredSeat(str)
    );
  }

  async recognizeCanvasOnly(canvas) {
    const cfg = window.APP_CONFIG.OCR;
    const { data } = await this.worker.recognize(canvas);
    const rawStr = data.text || '';
    const rawDigits = rawStr.replace(/[^0-9]/g, '');

    const minSide = Math.min(canvas.width, canvas.height);
    const minDigitHeight = minSide * (cfg.MIN_DIGIT_HEIGHT_RATIO || 0.05);
    const words = Array.isArray(data.words) ? data.words : [];

    const digitTokens = words
      .map((w) => {
        const digits = (w.text || '').replace(/[^0-9]/g, '');
        const b = w.bbox || { x0: 0, y0: 0, x1: 0, y1: 0 };
        const height = Math.max(0, b.y1 - b.y0);
        const width = Math.max(0, b.x1 - b.x0);
        return {
          digits,
          confidence: typeof w.confidence === 'number' ? w.confidence : 0,
          bbox: b,
          height,
          width,
          cy: (b.y0 + b.y1) / 2,
        };
      })
      .filter((t) => t.digits.length >= 1 && t.digits.length <= 3 && t.height >= minDigitHeight);

    const candidates = [];

    for (const t of digitTokens) {
      if (t.digits.length === 3 && t.confidence >= cfg.MIN_CONFIDENCE && this.isValidSeatCandidate(t.digits)) {
        candidates.push({
          seatId: t.digits,
          confidence: t.confidence,
          height: t.height,
          bbox: t.bbox,
          score: t.height * 2 + t.confidence,
        });
      }
    }

    const shortTokens = digitTokens
      .filter((t) => t.digits.length <= 2 && t.confidence >= Math.max(28, cfg.MIN_CONFIDENCE - 10))
      .sort((a, b) => a.bbox.x0 - b.bbox.x0);

    for (let i = 0; i < shortTokens.length; i++) {
      const first = shortTokens[i];
      let combinedDigits = first.digits;
      let minConf = first.confidence;
      let maxH = first.height;
      let bbox = { ...first.bbox };
      let prev = first;

      for (let j = i + 1; j < shortTokens.length && combinedDigits.length < 3; j++) {
        const cur = shortTokens[j];
        const sameRow = Math.abs(cur.cy - first.cy) <= first.height * 0.45;
        const similarHeight = Math.abs(cur.height - first.height) <= first.height * 0.45;
        const gap = cur.bbox.x0 - prev.bbox.x1;
        const closeHoriz = gap >= -first.height * 0.15 && gap <= first.height * 0.95;

        if (sameRow && similarHeight && closeHoriz) {
          combinedDigits += cur.digits;
          minConf = Math.min(minConf, cur.confidence);
          maxH = Math.max(maxH, cur.height);
          bbox = {
            x0: Math.min(bbox.x0, cur.bbox.x0),
            y0: Math.min(bbox.y0, cur.bbox.y0),
            x1: Math.max(bbox.x1, cur.bbox.x1),
            y1: Math.max(bbox.y1, cur.bbox.y1),
          };
          prev = cur;

          if (combinedDigits.length === 3 && this.isValidSeatCandidate(combinedDigits)) {
            candidates.push({
              seatId: combinedDigits,
              confidence: minConf,
              height: maxH,
              bbox,
              score: maxH * 1.9 + minConf,
            });
            break;
          }
        }
      }
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => b.score - a.score);
      const best = candidates[0];
      return {
        matchedSeat: best.seatId,
        rawText: rawDigits,
        confidence: best.confidence,
        heightRatio: minSide > 0 ? best.height / minSide : 0,
        bbox: best.bbox,
      };
    }

    const pageConf = typeof data.confidence === 'number' ? data.confidence : 0;
    if (words.length === 0 && pageConf >= cfg.MIN_CONFIDENCE) {
      const exactMatches = rawStr.match(/\b[12]\d{2}\b/g) || [];
      for (const cand of exactMatches) {
        if (this.isValidSeatCandidate(cand)) {
          return { matchedSeat: cand, rawText: rawDigits, confidence: pageConf, heightRatio: 0, bbox: null };
        }
      }
    }

    return { matchedSeat: null, rawText: rawDigits, confidence: pageConf, heightRatio: 0, bbox: null };
  }

  handleFrameMatch(found) {
    const cfg = window.APP_CONFIG.OCR;
    const now = Date.now();
    const windowMs = cfg.VOTE_WINDOW_MS || 3500;
    const required = cfg.REQUIRED_CONSECUTIVE_FRAMES || 2;
    const instantConf = cfg.HIGH_CONFIDENCE_INSTANT_CONFIRM || 78;
    const instantMinH = cfg.INSTANT_CONFIRM_MIN_HEIGHT_RATIO || 0.075;

    this.recentMatches = this.recentMatches.filter((m) => now - m.ts <= windowMs);

    if (found && found.matchedSeat) {
      if (found.confidence >= instantConf && found.heightRatio >= instantMinH) {
        this.triggerConfirm(found.matchedSeat);
        return;
      }
      this.recentMatches.push({ seatId: found.matchedSeat, ts: now });
    }

    if (this.recentMatches.length === 0) {
      this.onCandidate(null, 0);
      return;
    }

    const stats = {};
    for (const m of this.recentMatches) {
      if (!stats[m.seatId]) stats[m.seatId] = { count: 0, lastTs: 0 };
      stats[m.seatId].count += 1;
      stats[m.seatId].lastTs = Math.max(stats[m.seatId].lastTs, m.ts);
    }

    let bestSeat = null;
    let bestCount = 0;
    let bestTs = 0;
    for (const [seatId, info] of Object.entries(stats)) {
      if (info.count > bestCount || (info.count === bestCount && info.lastTs > bestTs)) {
        bestSeat = seatId;
        bestCount = info.count;
        bestTs = info.lastTs;
      }
    }

    this.onCandidate(bestSeat, bestCount);

    if (bestCount >= required) {
      this.triggerConfirm(bestSeat);
    }
  }

  triggerConfirm(seatId) {
    const cfg = window.APP_CONFIG.OCR;
    this.cooldownUntil = Date.now() + cfg.COOLDOWN_MS;
    this.resetConsecutive();
    this.onStatus(`自動確定: ${seatId}番`, 'confirmed');
    this.onConfirm(seatId, 'ocr');
    setTimeout(() => {
      if (this.isRunning) {
        this.onStatus('スキャン中（まっすぐ上向きにかざす）', 'ready');
      }
    }, cfg.COOLDOWN_MS);
  }
}

window.SeatOcrEngine = SeatOcrEngine;
