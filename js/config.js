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
  // 4. オーダー表 OCR 認識精度調整パラメータ（オンデマンド本気スキャン仕様）
  // =========================================================================
  OCR: {
    // 省電力・発熱対策のため起動時はOFFにし、「カメラ」を開いたときだけ自動起動します
    AUTO_START_CAMERA: false,
    // アプリ起動直後にカメラはOFFのまま OCR エンジンだけ裏で事前準備しておく（起動待ちゼロ化）
    WARMUP_WORKER_ON_IDLE: true,

    CAMERA_FACING_MODE: 'user',
    MIRROR_PREVIEW: true,

    // オンデマンド稼働のため高頻度（180ms）で解析を実行
    INTERVAL_MS: 180,

    // 自動確定に必要な一致回数と有効時間（ミリ秒）
    REQUIRED_CONSECUTIVE_FRAMES: 2,
    VOTE_WINDOW_MS: 3500,

    // 大きく鮮明に読めた場合（信頼度・文字サイズともに十分）は1回で即確定するしきい値
    HIGH_CONFIDENCE_INSTANT_CONFIRM: 78,
    INSTANT_CONFIRM_MIN_HEIGHT_RATIO: 0.075,

    // 一度自動確定したあとのクールダウン時間（ミリ秒）
    COOLDOWN_MS: 2500,

    // 単語単位の信頼度（confidence）の最低しきい値（0〜100）
    MIN_CONFIDENCE: 38,

    // 座席番号として採用する最小文字高さ（解析画像の短辺に対する比率）
    MIN_DIGIT_HEIGHT_RATIO: 0.05,

    // カメラ映像から切り抜く領域（0.0〜1.0）
    ROI: {
      x: 0.12,
      y: 0.12,
      width: 0.76,
      height: 0.76,
    },

    // 画像前処理パラメータ（本気スキャンモード）
    PREPROCESS: {
      // 高解像度解析（オンデマンド動作のため 960px まで引き上げ）
      MAX_SIDE_PX: 960,

      // コントラスト強調係数（1.0 = 変化なし）
      CONTRAST: 1.45,

      // ピンボケ・手ブレフレームの自動スキップ（エッジ強度がこの値未満ならスキップ、0で無効）
      MIN_SHARPNESS_SCORE: 14,

      // モアレ・感熱ドット文字の途切れを埋めるための軽い平滑化
      SMOOTH_BEFORE_BINARIZE: true,

      // 二値化を行うか
      BINARIZE: true,

      // 1次二値化方式 ('adaptive' = 影・照明ムラに強い)
      BINARIZE_METHOD: 'adaptive',

      // 1回目で見つからない場合、大津の二値化('otsu')で同フレームを2段階リトライするか
      ENABLE_DUAL_PASS_OTSU: true,

      // 特大3桁の数字ブロックを自動切り抜きして単一行モード(PSM 7)で優先認識するか
      ENABLE_DIGIT_CROP_PSM7: true,

      // adaptive 時の局所ウィンドウ半径（太字の座席番号が中抜けしないよう大きめ）
      ADAPTIVE_RADIUS: 34,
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
