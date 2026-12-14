/**
 * 座席案内Webアプリ 設定ファイル
 *
 * 全 iPad 端末で統一された挙動になるよう、標準設定はすべてここで管理します。
 * 座席配置そのものは data/layout.json（単一データソース）で管理します。
 */

window.APP_CONFIG = {
  // =========================================================================
  // 1. 座席レイアウトデータ（全iPad共通ソース）
  // =========================================================================
  LAYOUT_JSON_PATH: 'data/layout.json',
  SEAT_NUMBER_MIN: 100,
  SEAT_NUMBER_MAX: 299,

  // =========================================================================
  // 2. 無印iPad 画面・UI・運用機能設定
  // =========================================================================
  UI: {
    // 画像テスト・二値化表示・カメラON/OFFボタンをデフォルトで表示するか（運用時は false）
    SHOW_DEBUG_CONTROLS_BY_DEFAULT: false,

    // iPad（第10世代以降）のフロントカメラ物理位置を画面の向きに合わせて自動強調表示するか
    SHOW_CAMERA_BEZEL_BEACON: true,

    // iPadOS Safari で横向きの上下判定（90°/270°）が実機と逆になる場合のみ true に変更
    INVERT_AUTO_CAMERA_ORIENTATION: false,

    // 番号確定時に、開いている引き出し（テンキー・カメラ）を自動で閉じるか
    AUTO_CLOSE_DRAWER_ON_CONFIRM: true,

    // 番号確定時に短い確認音（ピッ）を鳴らすか
    ENABLE_SOUND_ON_CONFIRM: true,

    // 画面スリープ防止（Wake Lock API）を有効にするか
    ENABLE_WAKE_LOCK: true,
  },

  // =========================================================================
  // 3. マップ拡大・スクロール（自動フォーカス）設定
  // =========================================================================
  MAP_ZOOM: {
    FOCUS_SCALE: 2.15,
    MIN_SCALE: 1.0,
    MAX_SCALE: 3.5,
    TRANSITION_MS: 480,
    AUTO_RESET_SECONDS: 0,
  },

  // =========================================================================
  // 4. オーダー表 OCR 認識精度調整パラメータ（実物サーマルレシート最適化）
  // =========================================================================
  OCR: {
    AUTO_START_CAMERA: true,
    CAMERA_FACING_MODE: 'user',
    MIRROR_PREVIEW: true,

    // 多方向スキャン角度（度）
    // [0, 180, 90, 270] = 上下左右すべて対応
    SCAN_ANGLES: [0, 180, 90, 270],

    // OCR 解析を実行する間隔（ミリ秒）
    INTERVAL_MS: 450,

    // 自動確定に必要な一致回数（直近 VOTE_WINDOW_FRAMES フレーム中でこの回数一致したら確定）
    REQUIRED_CONSECUTIVE_FRAMES: 2,
    VOTE_WINDOW_FRAMES: 4,

    // 一度自動確定したあとのクールダウン時間（ミリ秒）
    COOLDOWN_MS: 2500,

    // 単語単位の信頼度（confidence）の最低しきい値（0〜100）
    // ※ページ全体ではなく「座席番号の単語単体」の信頼度で判定します
    MIN_CONFIDENCE: 45,

    // 座席番号として採用する最小文字高さ（解析画像の短辺に対する比率）
    // ORDER番号(7141)や日付(2026/12/14)などの小さい数字を除外し、特大の TABLE 番号だけを狙います
    MIN_DIGIT_HEIGHT_RATIO: 0.055,

    // カメラ映像から切り抜く領域（0.0〜1.0）
    ROI: {
      x: 0.12,
      y: 0.12,
      width: 0.76,
      height: 0.76,
    },

    // 画像前処理パラメータ（実物サーマルレシート・影・縦スジ対策）
    PREPROCESS: {
      // 解析用の最大辺ピクセル数
      MAX_SIDE_PX: 720,

      // コントラスト強調係数（1.0 = 変化なし）
      CONTRAST: 1.4,

      // モアレ・感熱ドット文字の途切れを埋めるための軽い平滑化
      SMOOTH_BEFORE_BINARIZE: true,

      // 二値化を行うか
      BINARIZE: true,

      // 二値化方式:
      // 'adaptive' = 局所適応的二値化（斜めの影・照明ムラに非常に強い・推奨）
      // 'otsu'     = 大津の二値化（背景が均一な場合向け）
      // 'fixed'    = 固定しきい値
      BINARIZE_METHOD: 'adaptive',

      // adaptive 時の局所ウィンドウ半径（太字の座席番号が中抜けしないよう大きめの 28 を推奨）
      ADAPTIVE_RADIUS: 28,
      ADAPTIVE_OFFSET: 14,

      // サーマル拡大文字特有の「縦方向の細かい白スジ」を埋める横方向ギャップ補完
      FILL_THERMAL_GAPS: true,

      // fixed 時のしきい値（0〜255）
      FIXED_THRESHOLD: 135,

      // 白黒反転（黒背景に白文字の場合のみ true）
      INVERT: false,

      // OCR前処理後の二値化画像を画面上にデバッグ表示するか
      SHOW_DEBUG_CANVAS: false,
    },

    // Tesseract.js のページセグメンテーションモード（PSM）
    // '11' = 疎なテキスト（レシート内のどこに番号があっても拾いやすい）
    TESSERACT_PSM: '11',
  },
};
