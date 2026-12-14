/**
 * リアルタイム多方向 OCR エンジン（実物サーマルレシート最適化版）
 *
 * 実物レシート（TABLE 直下の極太3桁番号）の特徴に合わせて以下を実装:
 * 1. 大きめウィンドウの局所適応的二値化（手やスマホの影＋太字の中抜け防止）
 * 2. サーマル拡大文字特有の「縦方向の細かい白スジ」を埋める横方向ギャップ補完
 * 3. ページ全体ではなく「単語単位の信頼度＋文字高さ（bbox）」で特大の席番だけを採用
 *    （ORDER 7141 や日付・数量などの小さい数字、7141の部分一致 141 を確実に除外）
 * 4. 分断された数字トークン（例: "2" "1" "1"）の同一行結合
 * 5. 直近フレームの多数決（Voting）判定＆直前成功角度の優先スキャン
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

    this.stream = null;
    this.worker = null;
    this.isRunning = false;
    this.isProcessing = false;
    this.timerId = null;

    this.recentMatches = [];
    this.lastSuccessAngle = 0;
    this.cooldownUntil = 0;
  }

  async start() {
    if (this.isRunning) return;
    const cfg = window.APP_CONFIG.OCR;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.onStatus('カメラ非対応（HTTPSまたはlocalhostで開いてください）', 'error');
      return;
    }

    try {
      this.onStatus('カメラ起動中...', 'loading');
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: cfg.CAMERA_FACING_MODE },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();
    } catch (err) {
      console.error('Camera start failed:', err);
      const msg =
        err.name === 'NotAllowedError'
          ? 'カメラ許可が必要です（テンキーは利用可能）'
          : 'カメラ未接続（テンキーは利用可能）';
      this.onStatus(msg, 'error');
      return;
    }

    this.isRunning = true;

    try {
      await this.ensureWorker();
      this.onStatus('スキャン待機中（向き自由・かざすだけ）', 'ready');
      this.scheduleNextTick();
    } catch (err) {
      console.error('OCR worker init failed:', err);
      this.onStatus('OCRエンジンの読み込みに失敗しました', 'error');
    }
  }

  stop() {
    this.isRunning = false;
    if (this.timerId) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.videoEl.srcObject = null;
    this.resetConsecutive();
    this.onStatus('カメラ停止中', 'idle');
  }

  resetConsecutive() {
    this.recentMatches = [];
    this.onCandidate(null, 0);
  }

  async ensureWorker() {
    if (this.worker) return this.worker;
    if (typeof window.Tesseract === 'undefined') {
      throw new Error('Tesseract.js が読み込まれていません');
    }

    this.onStatus('OCRエンジン準備中...', 'loading');
    const worker = await window.Tesseract.createWorker('eng');
    await worker.setParameters({
      tessedit_char_whitelist: '0123456789',
      tessedit_pageseg_mode: window.APP_CONFIG.OCR.TESSERACT_PSM,
    });
    this.worker = worker;
    return worker;
  }

  getOrderedAngles() {
    const cfgAngles = window.APP_CONFIG.OCR.SCAN_ANGLES;
    const base = Array.isArray(cfgAngles) && cfgAngles.length ? cfgAngles : [0];
    if (!base.includes(this.lastSuccessAngle)) return base;
    return [this.lastSuccessAngle, ...base.filter((a) => a !== this.lastSuccessAngle)];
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
    if (this.videoEl.readyState < 2 || !this.videoEl.videoWidth) return;
    if (Date.now() < this.cooldownUntil) return;

    this.isProcessing = true;
    try {
      const cfg = window.APP_CONFIG.OCR;
      const vw = this.videoEl.videoWidth;
      const vh = this.videoEl.videoHeight;

      const sx = Math.floor(vw * cfg.ROI.x);
      const sy = Math.floor(vh * cfg.ROI.y);
      const sw = Math.floor(vw * cfg.ROI.width);
      const sh = Math.floor(vh * cfg.ROI.height);

      const angles = this.getOrderedAngles();
      let found = null;

      for (const angle of angles) {
        if (!this.isRunning) break;
        const canvas = this.preprocessSource(this.videoEl, sx, sy, sw, sh, angle);
        const res = await this.recognizeCanvasOnly(canvas);
        if (res.matchedSeat) {
          this.lastSuccessAngle = angle;
          this.drawDebugCanvas(canvas, res.bbox, angle);
          found = res;
          break;
        }
        if (angle === angles[0]) {
          this.drawDebugCanvas(canvas, null, angle);
        }
      }

      this.handleFrameMatch(found);
    } catch (err) {
      console.warn('OCR frame error:', err);
    } finally {
      this.isProcessing = false;
    }
  }

  async recognizeStaticImage(imgEl) {
    try {
      await this.ensureWorker();
      this.onStatus('テスト画像を多方向解析中...', 'loading');
      const angles = window.APP_CONFIG.OCR.SCAN_ANGLES || [0, 180, 90, 270];
      let lastRes = { matchedSeat: null, rawText: '', confidence: 0, angle: 0 };

      for (const angle of angles) {
        const canvas = this.preprocessSource(imgEl, 0, 0, imgEl.naturalWidth, imgEl.naturalHeight, angle);
        const res = await this.recognizeCanvasOnly(canvas);
        lastRes = { ...res, angle };
        if (res.matchedSeat) {
          this.drawDebugCanvas(canvas, res.bbox, angle);
          this.onStatus(
            `テスト認識成功: ${res.matchedSeat}番 (${angle}°, 信頼度 ${Math.round(res.confidence)}%)`,
            'confirmed'
          );
          this.onConfirm(res.matchedSeat, 'ocr');
          return lastRes;
        }
        if (angle === angles[0]) {
          this.drawDebugCanvas(canvas, null, angle);
        }
      }

      this.onStatus(`テスト認識: 該当なし（読取: "${lastRes.rawText || '-'}"）`, 'ready');
      return lastRes;
    } catch (err) {
      console.error('Static image OCR failed:', err);
      this.onStatus('テスト画像の解析に失敗しました', 'error');
      return { matchedSeat: null, rawText: '', confidence: 0 };
    }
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
   * Canvas 前処理:
   * 1. サイズ正規化＆回転(0/90/180/270)
   * 2. グレースケール＋コントラスト強調
   * 3. 3x3平滑化（モアレ・感熱ドット軽減）
   * 4. 大きめウィンドウの局所適応的二値化（斜めの影＋極太文字の中抜け防止）
   * 5. サーマル縦スジ補完（横方向の1〜2px白ギャップを黒埋め）
   */
  preprocessSource(sourceEl, sx, sy, sw, sh, angleDeg = 0) {
    const pre = window.APP_CONFIG.OCR.PREPROCESS;
    const maxSide = pre.MAX_SIDE_PX || 720;
    const scaleFactor = Math.min(1.5, maxSide / Math.max(sw, sh));
    const rw = Math.max(1, Math.round(sw * scaleFactor));
    const rh = Math.max(1, Math.round(sh * scaleFactor));
    const rotated90 = angleDeg === 90 || angleDeg === 270;

    const cw = rotated90 ? rh : rw;
    const ch = rotated90 ? rw : rh;

    this.workCanvas.width = cw;
    this.workCanvas.height = ch;

    this.workCtx.save();
    this.workCtx.translate(cw / 2, ch / 2);
    if (angleDeg) {
      this.workCtx.rotate((angleDeg * Math.PI) / 180);
    }
    this.workCtx.drawImage(sourceEl, sx, sy, sw, sh, -rw / 2, -rh / 2, rw, rh);
    this.workCtx.restore();

    const imgData = this.workCtx.getImageData(0, 0, cw, ch);
    const data = imgData.data;
    const total = cw * ch;
    const gray = new Uint8Array(total);
    const contrast = pre.CONTRAST || 1.4;

    for (let i = 0, p = 0; p < total; i += 4, p++) {
      let g = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      g = (g - 128) * contrast + 128;
      if (g < 0) g = 0;
      else if (g > 255) g = 255;
      gray[p] = g;
    }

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
      const method = pre.BINARIZE_METHOD || 'adaptive';
      if (method === 'adaptive') {
        this.applyAdaptiveThreshold(srcGray, cw, ch, pre.ADAPTIVE_RADIUS || 28, pre.ADAPTIVE_OFFSET || 14);
      } else {
        const threshold =
          method === 'otsu' ? this.computeOtsuThreshold(srcGray) : (pre.FIXED_THRESHOLD || 135);
        for (let p = 0; p < total; p++) {
          srcGray[p] = srcGray[p] >= threshold ? 255 : 0;
        }
      }

      // サーマル拡大文字の「縦方向かすれ（1〜2pxの白スジ）」を横方向で埋める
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
    return this.workCanvas;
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
    const minDigitHeight = minSide * (cfg.MIN_DIGIT_HEIGHT_RATIO || 0.055);
    const words = Array.isArray(data.words) ? data.words : [];

    // 1. 単語単位で数字トークンを抽出（位置・高さ・信頼度つき）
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

    // 2. 単独でちょうど3桁（100〜299かつ登録済み）の単語を候補に追加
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

    // 3. 文字間が広くて "2" "1" "1" や "21" "1" に分断されたケースを同一行結合で復元
    const shortTokens = digitTokens
      .filter((t) => t.digits.length <= 2 && t.confidence >= Math.max(30, cfg.MIN_CONFIDENCE - 12))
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
        const sameRow = Math.abs(cur.cy - first.cy) <= first.height * 0.4;
        const similarHeight = Math.abs(cur.height - first.height) <= first.height * 0.4;
        const gap = cur.bbox.x0 - prev.bbox.x1;
        const closeHoriz = gap >= -first.height * 0.15 && gap <= first.height * 0.9;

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

    // 4. 文字高さ＆信頼度が最も高い候補を採用（特大の TABLE 番号を最優先）
    if (candidates.length > 0) {
      candidates.sort((a, b) => b.score - a.score);
      const best = candidates[0];
      return {
        matchedSeat: best.seatId,
        rawText: rawDigits,
        confidence: best.confidence,
        bbox: best.bbox,
      };
    }

    // 5. フォールバック：単語配列が空の場合のみ厳密な単語境界(\b[12]\d{2}\b)でチェック
    const pageConf = typeof data.confidence === 'number' ? data.confidence : 0;
    if (words.length === 0 && pageConf >= cfg.MIN_CONFIDENCE) {
      const exactMatches = rawStr.match(/\b[12]\d{2}\b/g) || [];
      for (const cand of exactMatches) {
        if (this.isValidSeatCandidate(cand)) {
          return { matchedSeat: cand, rawText: rawDigits, confidence: pageConf, bbox: null };
        }
      }
    }

    return { matchedSeat: null, rawText: rawDigits, confidence: pageConf, bbox: null };
  }

  /**
   * 直近 VOTE_WINDOW_FRAMES 回のうち REQUIRED_CONSECUTIVE_FRAMES 回一致したら自動確定
   */
  handleFrameMatch(found) {
    const cfg = window.APP_CONFIG.OCR;
    const windowSize = cfg.VOTE_WINDOW_FRAMES || 4;
    const required = cfg.REQUIRED_CONSECUTIVE_FRAMES || 2;

    this.recentMatches.push(found && found.matchedSeat ? found.matchedSeat : null);
    if (this.recentMatches.length > windowSize) {
      this.recentMatches.shift();
    }

    const counts = {};
    let bestSeat = null;
    let bestCount = 0;

    for (const s of this.recentMatches) {
      if (!s) continue;
      counts[s] = (counts[s] || 0) + 1;
      if (counts[s] > bestCount) {
        bestCount = counts[s];
        bestSeat = s;
      }
    }

    if (!bestSeat) {
      this.onCandidate(null, 0);
      return;
    }

    this.onCandidate(bestSeat, bestCount);

    if (bestCount >= required) {
      this.cooldownUntil = Date.now() + cfg.COOLDOWN_MS;
      this.resetConsecutive();
      this.onStatus(`自動確定: ${bestSeat}番`, 'confirmed');
      this.onConfirm(bestSeat, 'ocr');
      setTimeout(() => {
        if (this.isRunning) {
          this.onStatus('スキャン待機中（向き自由・かざすだけ）', 'ready');
        }
      }, cfg.COOLDOWN_MS);
    }
  }
}

window.SeatOcrEngine = SeatOcrEngine;
